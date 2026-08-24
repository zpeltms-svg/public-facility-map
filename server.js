import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import facilityHandler from "./api/facilities.js";

// 외부 라이브러리 없이 .env 파일을 읽습니다. 이 값은 브라우저로 보내지지 않습니다.
if (existsSync(".env")) {
  const envText = await readFile(".env", "utf8");
  for (const line of envText.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
  }
}

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const port = Number(process.env.PORT || 3000);

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data));
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (url.pathname === "/api/facilities") {
    const apiResponse = {
      statusCode: 200,
      headers: {},
      setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.statusCode = code; return this; },
      json(data) { sendJson(response, this.statusCode, data); return this; },
    };
    await facilityHandler({ method: request.method, query: Object.fromEntries(url.searchParams) }, apiResponse);
    return;
  }

  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const safePath = normalize(requestedPath).replace(/^([/\\])+/, "");
  const filePath = join("public", safePath);
  if (safePath.includes("..") || !existsSync(filePath)) {
    sendJson(response, 404, { message: "파일을 찾을 수 없습니다." });
    return;
  }

  try {
    const content = await readFile(filePath);
    response.writeHead(200, { "Content-Type": types[extname(filePath)] || "application/octet-stream" });
    response.end(content);
  } catch {
    sendJson(response, 500, { message: "파일을 불러오는 중 문제가 생겼습니다." });
  }
});

function startServer(listenPort) {
  server.once("error", (error) => {
    if (error.code === "EADDRINUSE" && listenPort < 3010) {
      const nextPort = listenPort + 1;
      console.log(`${listenPort}번 포트가 이미 사용 중입니다. ${nextPort}번 포트에서 실행합니다.`);
      startServer(nextPort);
      return;
    }
    throw error;
  });
  server.listen(listenPort);
}

server.once("listening", () => {
  const address = server.address();
  console.log(`\n서비스가 실행 중입니다: http://localhost:${address.port}`);
  console.log("끝내려면 이 터미널에서 Ctrl + C를 누르세요.\n");
});

startServer(port);
