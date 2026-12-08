// 타임라인 '오늘' 기준선 위치 계산 단위 테스트
//   npm test  (node --test tests/)
const test = require("node:test");
const assert = require("node:assert/strict");
const { timelineTodayCut } = require("../public/core.js");

const TODAY = "2026-12-08";

test("timelineTodayCut: 미래 일정이 없으면 목록 맨 위(0)", () => {
  assert.equal(timelineTodayCut(["2026-12-07", "2026-12-04", "2026-11-30"], TODAY), 0);
});

test("timelineTodayCut: 전부 미래면 목록 맨 아래(length)", () => {
  assert.equal(timelineTodayCut(["2027-01-28", "2027-01-26", "2026-12-15"], TODAY), 3);
});

test("timelineTodayCut: 오늘 이후와 오늘 사이의 정확한 경계", () => {
  // 2027-01 → 2026-12-15 는 앞(예정), 2026-12-07 이하는 뒤(진행·선고)
  const dates = ["2027-01-28", "2027-01-26", "2026-12-15", "2026-12-07", "2026-12-04"];
  assert.equal(timelineTodayCut(dates, TODAY), 3);
});

test("timelineTodayCut: 오늘 날짜 이벤트가 있으면 그 이벤트 바로 위", () => {
  const dates = ["2026-12-15", "2026-12-08", "2026-12-07"];
  assert.equal(timelineTodayCut(dates, TODAY), 1);
});

test("timelineTodayCut: 같은 날짜(오늘) 이벤트가 여러 건이어도 경계는 그 묶음 앞", () => {
  const dates = ["2026-12-20", "2026-12-08", "2026-12-08", "2026-12-01"];
  assert.equal(timelineTodayCut(dates, TODAY), 1);
});

test("timelineTodayCut: 오늘 날짜 이벤트가 없어도 가장 가까운 최근 기록 앞에 놓인다", () => {
  const dates = ["2026-12-15", "2026-12-07", "2026-12-01"];
  assert.equal(timelineTodayCut(dates, TODAY), 1);
});

test("timelineTodayCut: 빈 목록·잘못된 입력은 0", () => {
  assert.equal(timelineTodayCut([], TODAY), 0);
  assert.equal(timelineTodayCut(null, TODAY), 0);
  assert.equal(timelineTodayCut(undefined, TODAY), 0);
});

test("timelineTodayCut: 경곗값은 양쪽 모두 '오늘 이하' 쪽에 남는다", () => {
  // 정확히 오늘인 날짜는 미래 쪽으로 새지 않는다
  assert.equal(timelineTodayCut(["2026-12-09", TODAY], TODAY), 1);
  assert.equal(timelineTodayCut([TODAY], TODAY), 0);
});
