const API_URL =
  "https://apis.data.go.kr/B552016/PublicFacilSafetyMngService/getPublicFacilSafetyMngList";
const SEARCH_FIELDS = {
  address: "facilAddr",
  name: "facilNm",
  number: "facilNo",
};
// 첫 화면에서는 20건만 보여 줘 지도와 목록을 빠르게 표시합니다.
const PAGE_SIZE = 20;

function messageFor(resultCode, resultMsg) {
  const messages = {
    "3": "검색 조건에 맞는 공공시설물 안전정보가 없습니다.",
    "10": "검색 조건이 올바르지 않습니다.",
    "11": "서비스 요청에 필요한 정보가 빠졌습니다.",
    "20": "공공데이터 서비스 접근이 허용되지 않았습니다.",
    "21": "인증키를 지금 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.",
    "22": "요청 횟수가 많습니다. 잠시 후 다시 시도해 주세요.",
    "30": "인증키를 확인해 주세요.",
    "31": "인증키의 사용 기간이 만료되었습니다.",
  };
  return messages[String(resultCode)] || resultMsg || "공공데이터를 불러오는 중 문제가 생겼습니다.";
}

function normalizeItems(items) {
  if (!items || !items.item) return [];
  return Array.isArray(items.item) ? items.item : [items.item];
}

async function requestPage(serviceKey, field, query, pageNo) {
  // 공공데이터포털에서 받은 인코딩 인증키가 다시 인코딩되지 않도록 그대로 붙입니다.
  const params = new URLSearchParams({
    numOfRows: String(PAGE_SIZE),
    pageNo: String(pageNo),
    type: "json",
    [field]: query,
  });
  const response = await fetch(`${API_URL}?serviceKey=${serviceKey}&${params.toString()}`, {
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  const header = data?.response?.header;
  const body = data?.response?.body;
  if (!header || String(header.resultCode) !== "0") {
    const error = new Error(messageFor(header?.resultCode, header?.resultMsg));
    error.resultCode = header?.resultCode;
    throw error;
  }

  return { items: normalizeItems(body?.items), totalCount: Number(body?.totalCount || 0) };
}

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ message: "GET 요청만 사용할 수 있습니다." });
  }

  const searchType = String(request.query.type || "");
  const query = String(request.query.query || "").trim();
  const pageNo = Number(request.query.page || "1");
  const field = SEARCH_FIELDS[searchType];

  if (!field) {
    return response.status(400).json({ message: "검색 종류를 올바르게 선택해 주세요." });
  }
  if (!query) {
    return response.status(400).json({ message: "검색어를 입력해 주세요." });
  }
  if (query.length > 100) {
    return response.status(400).json({ message: "검색어는 100자 이하로 입력해 주세요." });
  }
  if (!Number.isInteger(pageNo) || pageNo < 1 || pageNo > 500) {
    return response.status(400).json({ message: "페이지 번호가 올바르지 않습니다." });
  }
  if (!process.env.SERVICE_KEY) {
    console.error("SERVICE_KEY 환경변수가 설정되지 않았습니다.");
    return response.status(500).json({ message: "서비스 설정이 아직 완료되지 않았습니다." });
  }

  try {
    const page = await requestPage(process.env.SERVICE_KEY, field, query, pageNo);

    return response.status(200).json({
      items: page.items,
      totalCount: page.totalCount,
      pageNo,
      hasMore: pageNo * PAGE_SIZE < page.totalCount,
    });
  } catch (error) {
    console.error("공공시설물 API 호출 실패:", error.cause?.code || error.message);
    const message = error.message === "fetch failed" || error.name === "TimeoutError"
      ? "공공데이터 서버에 연결할 수 없습니다. 인터넷 연결 또는 공공데이터 서버 상태를 확인해 주세요."
      : error.message || "공공데이터를 불러오는 중 문제가 생겼습니다.";
    return response.status(502).json({
      message,
    });
  }
}
