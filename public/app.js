const map = L.map("map").setView([36.5, 127.8], 7);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "© OpenStreetMap contributors",
}).addTo(map);

const form = document.querySelector("#search-form");
const typeInput = document.querySelector("#search-type");
const queryInput = document.querySelector("#search-query");
const status = document.querySelector("#status");
const list = document.querySelector("#result-list");
const resultCount = document.querySelector("#result-count");
let markers = [];
let activeSearch = null;
let currentItems = [];
let currentPage = 0;

function escapeHtml(value) {
  return String(value ?? "정보 없음").replace(/[&<>'"]/g, (character) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" })[character]);
}
function text(value) { return value ? escapeHtml(value) : "정보 없음"; }
function formatDate(value) { return /^\d{8}$/.test(String(value)) ? `${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6,8)}` : text(value); }
function gradeClass(grade) { const value = String(grade || "").toUpperCase(); if (value.startsWith("A")) return "a"; if (value.startsWith("B")) return "b"; if (value.startsWith("C")) return "c"; if (value.startsWith("D") || value.startsWith("E")) return "danger"; return "unknown"; }
function validLocation(item) {
  const lng = Number(item.gisX), lat = Number(item.gisY);
  // 공공시설물 데이터에 간혹 잘못 입력된 해외 좌표가 있어 대한민국 범위만 지도에 표시합니다.
  return Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= 33 && lat <= 39.5 && lng >= 124 && lng <= 132;
}
function popupHtml(item) { return `<h3 class="popup-title">${text(item.facilNm)}</h3><dl class="popup-details"><dt>안전등급</dt><dd>${text(item.sfGrade)}</dd><dt>주소</dt><dd>${text(item.facilAddr)}</dd><dt>시설물 종류</dt><dd>${text(item.facilKind)}</dd><dt>준공일</dt><dd>${formatDate(item.cplYmd)}</dd><dt>최근 안전진단일</dt><dd>${formatDate(item.lastChckDignYmd)}</dd><dt>다음 점검 예정일</dt><dd>${formatDate(item.nextPcchkArrvlYmd)}</dd></dl>`; }
function setStatus(message, isError = false) { status.textContent = message; status.classList.toggle("error", isError); }
function clearResults() { markers.forEach(({ marker }) => map.removeLayer(marker)); markers = []; list.innerHTML = ""; }
function focusFacility(index) { const entry = markers.find((marker) => marker.index === index); if (!entry) { setStatus("이 시설물은 지도 위치 정보가 없습니다.", true); return; } map.flyTo(entry.marker.getLatLng(), 16, { duration: 0.8 }); entry.marker.openPopup(); }
function renderResults(items, totalCount, hasMore) {
  clearResults(); resultCount.textContent = `${totalCount}건`;
  if (!items.length) { list.innerHTML = '<p class="empty-message">검색 조건에 맞는 공공시설물 안전정보가 없습니다.</p>'; return; }
  const bounds = [];
  items.forEach((item, index) => {
    const hasLocation = validLocation(item);
    const locationMessage = hasLocation ? text(item.facilAddr) : `${text(item.facilAddr)} · 지도 위치 정보 없음`;
    const card = document.createElement("button"); card.type = "button"; card.className = "result-card";
    card.innerHTML = `<strong class="facility-name"><span class="badge ${gradeClass(item.sfGrade)}">${text(item.sfGrade)}</span>${text(item.facilNm)}</strong><span class="facility-meta">${locationMessage}<br>${text(item.facilKind)} · 시설물 번호 ${text(item.facilNo)}</span>`;
    card.addEventListener("click", () => focusFacility(index)); list.appendChild(card);
    if (hasLocation) {
      const latLng = [Number(item.gisY), Number(item.gisX)];
      const icon = L.divIcon({ className:"", html:`<div class="marker ${gradeClass(item.sfGrade)}"></div>`, iconSize:[26,26], iconAnchor:[13,26], popupAnchor:[0,-25] });
      const marker = L.marker(latLng, { icon }).addTo(map).bindPopup(popupHtml(item));
      markers.push({ index, marker }); bounds.push(latLng);
    }
  });
  if (bounds.length === 1) map.setView(bounds[0], 16);
  else if (bounds.length > 1) map.fitBounds(bounds, { padding:[35,35], maxZoom:16 });
  if (hasMore) {
    const moreButton = document.createElement("button");
    moreButton.type = "button";
    moreButton.className = "more-button";
    moreButton.textContent = "다음 20건 더 보기";
    moreButton.addEventListener("click", () => loadPage(currentPage + 1, true));
    list.appendChild(moreButton);
  }
  setStatus(hasMore ? `총 ${totalCount}건 중 ${items.length}건을 보여 줍니다.` : `총 ${totalCount}건을 모두 보여 줍니다.`);
}

async function loadPage(page, append) {
  setStatus(append ? "다음 결과를 불러오는 중입니다." : "정보를 불러오는 중입니다.");
  if (!append) { list.innerHTML = '<p class="empty-message">정보를 불러오는 중입니다.</p>'; resultCount.textContent = ""; }
  try {
    const params = new URLSearchParams({ type: activeSearch.type, query: activeSearch.query, page: String(page) });
    const response = await fetch(`/api/facilities?${params}`); const data = await response.json();
    if (!response.ok) throw new Error(data.message || "검색 중 문제가 생겼습니다.");
    currentItems = append ? [...currentItems, ...(data.items || [])] : (data.items || []);
    currentPage = data.pageNo || page;
    renderResults(currentItems, data.totalCount || 0, data.hasMore);
  } catch (error) { clearResults(); resultCount.textContent = "0건"; list.innerHTML = `<p class="empty-message">${escapeHtml(error.message || "검색 중 문제가 생겼습니다.")}</p>`; setStatus(error.message || "검색 중 문제가 생겼습니다.", true); }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault(); const query = queryInput.value.trim();
  if (!query) { setStatus("검색어를 입력해 주세요.", true); queryInput.focus(); return; }
  activeSearch = { type: typeInput.value, query };
  currentItems = [];
  currentPage = 0;
  await loadPage(1, false);
});
