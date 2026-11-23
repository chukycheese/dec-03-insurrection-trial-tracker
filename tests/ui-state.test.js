// CKCZ-41 UI 개선 단위 테스트
//   · 검색어 하이라이트(highlightSpans)
//   · URL 쿼리 파라미터 ↔ 상태 동기화(parseQueryState / buildQueryString)
//   · 사건번호 미확인 추적 목록(missingCaseNoList)
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  highlightSpans, parseQueryState, buildQueryString, missingCaseNoList,
} = require("../public/core.js");

// ===== highlightSpans =====

test("highlightSpans: 완성형 질의가 걸린 구간만 hit으로 나눈다", () => {
  const spans = highlightSpans("김용현 경호처장", "경호");
  assert.deepEqual(spans, [
    { text: "김용현 ", hit: false },
    { text: "경호", hit: true },
    { text: "처장", hit: false },
  ]);
});

test("highlightSpans: 여러 번 나오면 모두 표시한다", () => {
  const spans = highlightSpans("야한 더하기 야한", "야한");
  assert.deepEqual(spans.filter(s => s.hit).map(s => s.text), ["야한", "야한"]);
});

test("highlightSpans: 질의가 없으면 원문 그대로 한 조각", () => {
  assert.deepEqual(highlightSpans("김용현", ""), [{ text: "김용현", hit: false }]);
  assert.deepEqual(highlightSpans("김용현", "   "), [{ text: "김용현", hit: false }]);
  assert.deepEqual(highlightSpans("김용현", null), [{ text: "김용현", hit: false }]);
});

test("highlightSpans: 빈 대상 문자열 안전 처리", () => {
  assert.deepEqual(highlightSpans("", "김"), [{ text: "", hit: false }]);
  assert.deepEqual(highlightSpans(null, "김"), [{ text: "", hit: false }]);
});

test("highlightSpans: 대소문자 무시", () => {
  const spans = highlightSpans("Kim Yong-hyun", "kim");
  assert.equal(spans.filter(s => s.hit).length, 1);
  assert.equal(spans.find(s => s.hit).text, "Kim");
});

test("highlightSpans: 완성형이 없으면 초성 위치를 찾는다", () => {
  const spans = highlightSpans("김용현 경호처장", "ㄱㅇㅎ");
  assert.deepEqual(spans.filter(s => s.hit).map(s => s.text), ["김용현"]);
});

test("highlightSpans: 완성형·초성 혼합 질의도 위치가 맞는다", () => {
  const spans = highlightSpans("김용현 경호처장", "김ㅇㅎ");
  assert.deepEqual(spans.filter(s => s.hit).map(s => s.text), ["김용현"]);
});

test("highlightSpans: 조각을 이어 붙이면 원문이 그대로 복원된다", () => {
  const text = "서울중앙지법 2026. 11. 19. 무기징역";
  const joined = highlightSpans(text, "징역").map(s => s.text).join("");
  assert.equal(joined, text);
});

test("highlightSpans: 질의가 대상에 없으면 hit 조각이 없다", () => {
  const spans = highlightSpans("김용현", "박정훈");
  assert.equal(spans.length, 1);
  assert.equal(spans[0].hit, false);
});

// ===== parseQueryState =====

test("parseQueryState: 검색어·상태 필터를 읽는다", () => {
  const s = parseQueryState("?q=김용현&status=trial&outcome=innocent&sched=1");
  assert.equal(s.q, "김용현");
  assert.equal(s.status, "trial");
  assert.equal(s.outcomeFilter, "innocent");
  assert.equal(s.tlSched, true);
});

test("parseQueryState: 앞의 ? 가 없어도 동작한다", () => {
  assert.equal(parseQueryState("q=윤석열").q, "윤석열");
});

test("parseQueryState: 알 수 없는 값은 기본값으로 되돌린다", () => {
  const s = parseQueryState("?status=bogus&outcome=weird&sort=nope&csort=nope&cfilter=nope");
  assert.equal(s.status, null);
  assert.equal(s.outcomeFilter, null);
  assert.equal(s.personSort, "cases");
  assert.equal(s.chartSort, "reduction");
  assert.equal(s.chartFilter, "all");
});

test("parseQueryState: 파라미터가 없으면 기본 상태", () => {
  const s = parseQueryState("");
  assert.equal(s.q, "");
  assert.equal(s.status, null);
  assert.equal(s.outcomeFilter, null);
  assert.equal(s.tlSched, false);
  assert.equal(s.personCat, "all");
  assert.equal(s.judgeCat, "all");
  assert.equal(s.personSort, "cases");
  assert.equal(s.chartSort, "reduction");
  assert.equal(s.chartFilter, "all");
});

test("parseQueryState: 검색어 앞뒤 공백을 정리한다", () => {
  assert.equal(parseQueryState("?q=%20김용현%20").q, "김용현");
});

test("parseQueryState: 한글·특수문자가 깨지지 않는다(퍼센트 인코딩)", () => {
  assert.equal(parseQueryState("?q=%EA%B9%80%EC%9A%A9%ED%98%84").q, "김용현");
});

// ===== buildQueryString =====

test("buildQueryString: 기본값은 빼고 값이 있는 것만 담는다", () => {
  assert.equal(buildQueryString({}), "");
  assert.equal(buildQueryString({
    q: "", status: null, outcomeFilter: null, tlSched: false,
    personCat: "all", judgeCat: "all", personSort: "cases",
    chartSort: "reduction", chartFilter: "all",
  }), "");
});

test("buildQueryString: 필터를 쿼리 파라미터로 만든다", () => {
  const s = buildQueryString({ q: "김용현", status: "trial", tlSched: true });
  assert.equal(s, "?q=%EA%B9%80%EC%9A%A9%ED%98%84&status=trial&sched=1");
});

test("buildQueryString: 파라미터 순서는 고정(링크 비교 안정)", () => {
  const a = buildQueryString({ q: "a", status: "final", outcomeFilter: "innocent", tlSched: true });
  const b = buildQueryString({ tlSched: true, outcomeFilter: "innocent", status: "final", q: "a" });
  assert.equal(a, b);
});

test("buildQueryString → parseQueryState: 왕복이 값을 보존한다", () => {
  const state = {
    q: "김용현 경호처", status: "app", outcomeFilter: "mitigated", tlSched: true,
    personCat: "군 지휘부", judgeCat: "서울고법", personSort: "name",
    chartSort: "severity", chartFilter: "acq",
  };
  const round = parseQueryState(buildQueryString(state));
  assert.equal(round.q, state.q);
  assert.equal(round.status, state.status);
  assert.equal(round.outcomeFilter, state.outcomeFilter);
  assert.equal(round.tlSched, state.tlSched);
  assert.equal(round.personCat, state.personCat);
  assert.equal(round.judgeCat, state.judgeCat);
  assert.equal(round.personSort, state.personSort);
  assert.equal(round.chartSort, state.chartSort);
  assert.equal(round.chartFilter, state.chartFilter);
});

test("buildQueryString: 빈 문자열 쿼리는 URL 뒤에 붙이지 않는다", () => {
  assert.ok(!buildQueryString({ q: "" }).startsWith("?"));
});

// ===== missingCaseNoList =====

const CASES = [
  {
    id: "c1", title: "김건희tampering 사건",
    rulings: [
      { id: "r1", kind: "ruling", level: 1, court: "서울중앙지법", date: "2026-11-19", caseNo: "2026고합123" },
      { id: "r2", kind: "ruling", level: 2, court: "서울고법", date: "2026-12-10", caseNo: "" },
    ],
  },
  {
    id: "c2", title: "두 번째 사건",
    rulings: [
      { id: "r3", kind: "pending", level: 1, court: "서울중앙지법", date: "2026-12-24", caseNo: "" },
      { id: "r4", kind: "ruling", level: 3, court: "대법원", date: "2027-01-26", caseNo: "" },
    ],
  },
];

test("missingCaseNoList: 선고됐지만 사건번호가 없는 판결만 모은다", () => {
  const list = missingCaseNoList(CASES);
  assert.deepEqual(list.map(x => x.rulingId), ["r2", "r4"]);
});

test("missingCaseNoList: 예정(pending) 항목은 제외한다", () => {
  const list = missingCaseNoList(CASES);
  assert.equal(list.some(x => x.rulingId === "r3"), false);
});

test("missingCaseNoList: 심급·법원·선고일 정보를 함께 준다", () => {
  const first = missingCaseNoList(CASES)[0];
  assert.equal(first.caseId, "c1");
  assert.equal(first.level, 2);
  assert.equal(first.court, "서울고법");
  assert.equal(first.date, "2026-12-10");
});

test("missingCaseNoList: 입력이 비어 있으면 빈 배열", () => {
  assert.deepEqual(missingCaseNoList([]), []);
  assert.deepEqual(missingCaseNoList(null), []);
  assert.deepEqual(missingCaseNoList(undefined), []);
});
