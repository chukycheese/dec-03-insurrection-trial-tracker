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

// ===== 예정 일정 접기 =====
const { isTimelineFuture, timelineCollapsePlan, timelineToggleAllKeys } = require("../public/core.js");

test("isTimelineFuture: 오늘 이후만 예정, 오늘·과거는 아니다", () => {
  assert.equal(isTimelineFuture("2026-12-09", TODAY), true);
  assert.equal(isTimelineFuture("2027-01-28", TODAY), true);
  assert.equal(isTimelineFuture(TODAY, TODAY), false);
  assert.equal(isTimelineFuture("2026-12-07", TODAY), false);
  assert.equal(isTimelineFuture("", TODAY), false);
  assert.equal(isTimelineFuture(null, TODAY), false);
});

const FUTURE_DATES = ["2027-01-28", "2026-12-15", "2026-12-10", "2026-12-07", "2026-11-30"];
const FUTURE_KEYS = ["k0", "k1", "k2", "k3", "k4"];

test("timelineCollapsePlan: 기본은 예정 일정만 접고 오늘 이하 기록은 펼친 카드", () => {
  const plan = timelineCollapsePlan(FUTURE_DATES, TODAY, { keys: FUTURE_KEYS });
  assert.equal(plan.collapseEnabled, true);
  assert.equal(plan.futureCount, 3);
  assert.deepEqual(plan.futureKeys, ["k0", "k1", "k2"]);
  assert.deepEqual(plan.items.map(it => it.collapsible), [true, true, true, false, false]);
  assert.deepEqual(plan.items.map(it => it.expanded), [false, false, false, true, true]);
  assert.equal(plan.allExpanded, false);
});

test("timelineCollapsePlan: 오늘 날짜에 열린 일정이 있어도 접지 않는다", () => {
  const dates = ["2026-12-10", TODAY, "2026-12-07"];
  const plan = timelineCollapsePlan(dates, TODAY, { keys: ["a", "b", "c"] });
  assert.deepEqual(plan.items.map(it => it.collapsible), [true, false, false]);
  assert.equal(plan.futureCount, 1);
});

test("timelineCollapsePlan: 사용자가 펼친 항목은 펼침으로 계산된다", () => {
  const plan = timelineCollapsePlan(FUTURE_DATES, TODAY, { keys: FUTURE_KEYS, expandedKeys: new Set(["k1"]) });
  assert.deepEqual(plan.items.map(it => it.expanded), [false, true, false, true, true]);
  assert.equal(plan.allExpanded, false);
});

test("timelineCollapsePlan: 예정 일정을 모두 펼쳤으면 모두 접기 상태", () => {
  const plan = timelineCollapsePlan(FUTURE_DATES, TODAY, { keys: FUTURE_KEYS, expandedKeys: ["k0", "k1", "k2"] });
  assert.equal(plan.allExpanded, true);
});

test("timelineCollapsePlan: ?sched=1(예정만 보기)에서는 접지 않고 모두 펼친다", () => {
  const dates = ["2027-01-28", "2026-12-15", "2026-12-10"];
  const plan = timelineCollapsePlan(dates, TODAY, { keys: ["a", "b", "c"], schedOnly: true });
  assert.equal(plan.collapseEnabled, false);
  assert.equal(plan.futureCount, 0);
  assert.deepEqual(plan.items.map(it => it.collapsible), [false, false, false]);
  assert.deepEqual(plan.items.map(it => it.expanded), [true, true, true]);
  assert.equal(plan.allExpanded, false);
});

test("timelineCollapsePlan: 검색·필터로 목록이 줄어도 접힘 규칙은 그대로 적용된다", () => {
  // 인사이트·검색 필터로 예정 일정 한 건만 남은 목록
  const plan = timelineCollapsePlan(["2026-12-10"], TODAY, { keys: ["only"] });
  assert.equal(plan.futureCount, 1);
  assert.equal(plan.items[0].collapsible, true);
  assert.equal(plan.items[0].expanded, false);
});

test("timelineCollapsePlan: 예정 일정이 없으면 접힘 0건", () => {
  const plan = timelineCollapsePlan(["2026-12-07", "2026-11-30"], TODAY, { keys: ["a", "b"] });
  assert.equal(plan.futureCount, 0);
  assert.deepEqual(plan.futureKeys, []);
  assert.equal(plan.allExpanded, false);
  assert.deepEqual(plan.items.map(it => it.expanded), [true, true]);
});

test("timelineCollapsePlan: 키가 없으면 인덱스, 빈 목록은 빈 계획", () => {
  const plan = timelineCollapsePlan(["2026-12-10"], TODAY);
  assert.equal(plan.items[0].key, "0");
  const empty = timelineCollapsePlan([], TODAY, { keys: [] });
  assert.deepEqual(empty.items, []);
  assert.equal(empty.futureCount, 0);
  assert.equal(empty.allExpanded, false);
  assert.equal(timelineCollapsePlan(null, TODAY).futureCount, 0);
});

test("timelineToggleAllKeys: 한 건이라도 접혀 있으면 모두 펼치기", () => {
  const plan = timelineCollapsePlan(FUTURE_DATES, TODAY, { keys: FUTURE_KEYS, expandedKeys: ["k1"] });
  assert.deepEqual(timelineToggleAllKeys(plan, new Set(["k1"])).sort(), ["k0", "k1", "k2"]);
});

test("timelineToggleAllKeys: 모두 펼쳐 있으면 예정 키만 지우고 다른 키는 남긴다", () => {
  const plan = timelineCollapsePlan(FUTURE_DATES, TODAY, { keys: FUTURE_KEYS, expandedKeys: ["k0", "k1", "k2", "other"] });
  assert.equal(plan.allExpanded, true);
  assert.deepEqual(timelineToggleAllKeys(plan, ["k0", "k1", "k2", "other"]), ["other"]);
});
