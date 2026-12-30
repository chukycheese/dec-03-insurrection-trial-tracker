// 데이터 무결성 규칙 단위 테스트
//   npm test  (node --test tests/)
// scripts/validate-rules.mjs 의 순수 규칙을 직접 검증한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const rules = import("../scripts/validate-rules.mjs");

const publicDir = join(__dirname, "..", "public");
const DATASETS = [
  "insurrection-trials-data.json",
  "kim-trials-data.json",
  "chae-trials-data.json",
];

function loadDataset(file) {
  return JSON.parse(readFileSync(join(publicDir, file), "utf8"));
}

// 검증기가 낸 문제 중 특정 문자열이 들어간 문제가 있는가.
function hasProblem(problems, needle) {
  return problems.some((item) => item.message.includes(needle));
}

// ── meta ──────────────────────────────────────────────────────────────────────
test("validateMeta: 기준일·갱신 시각·근거가 모두 있으면 문제가 없다", async () => {
  const { validateMeta } = await rules;
  const problems = validateMeta({
    info: { asOf: "2026-11-23", basis: "언론 보도 종합" },
    updated: "2026-11-23T17:12:00+09:00",
  });
  assert.deepEqual(problems, []);
});

test("validateMeta: 기준일 형식이 틀리면 오류", async () => {
  const { validateMeta } = await rules;
  const problems = validateMeta({ info: { asOf: "2026-13-45", basis: "언론" }, updated: "2026-11-23T17:12:00+09:00" });
  assert.ok(hasProblem(problems, "meta.info.asOf"));
});

test("validateMeta: 갱신 시각에 타임존이 없으면 오류", async () => {
  const { validateMeta } = await rules;
  const problems = validateMeta({ info: { asOf: "2026-11-23", basis: "언론" }, updated: "2026-11-23 17:12" });
  assert.ok(hasProblem(problems, "meta.updated"));
});

// ── cases ─────────────────────────────────────────────────────────────────────
const validCase = {
  "yoon-main": {
    order: 1,
    title: "윤석열 등 내란 우두머리",
    charge: "내란 우두머리",
    status: "app",
    note: "",
    defendantIds: ["yoon"],
  },
};
const validPeople = { yoon: { name: "윤석열", role: "전 대통령", category: "첫대", keyRole: "구두명", statusNote: "기소" } };

test("validateCases: 정상 데이터는 문제가 없다", async () => {
  const { validateCases } = await rules;
  assert.deepEqual(validateCases(validCase, validPeople), []);
});

test("validateCases: 알 수 없는 status 값은 오류", async () => {
  const { validateCases } = await rules;
  const cases = { x: { ...validCase["yoon-main"], status: "done" } };
  assert.ok(hasProblem(validateCases(cases, validPeople), "status 값이 올바르지 않습니다"));
});

test("validateCases: order 가 중복되면 오류", async () => {
  const { validateCases } = await rules;
  const cases = {
    a: { ...validCase["yoon-main"], order: 1 },
    b: { ...validCase["yoon-main"], order: 1 },
  };
  assert.ok(hasProblem(validateCases(cases, validPeople), "order 가 중복입니다"));
});

test("validateCases: 없는 인물을 참조하면 오류", async () => {
  const { validateCases } = await rules;
  const cases = { x: { ...validCase["yoon-main"], defendantIds: ["nobody"] } };
  assert.ok(hasProblem(validateCases(cases, validPeople), "없는 인물을 참조합니다"));
});

// ── rulings ───────────────────────────────────────────────────────────────────
const validRuling = {
  caseId: "yoon-main",
  level: 2,
  date: "2026-11-05",
  kind: "pending",
  court: "서울고법 형사12-1부",
  judgeIds: ["leesc"],
  result: "결심 변론 종결",
  summary: "변론을 종결했습니다.",
  requested: "",
  sources: [["연합뉴스", "https://www.yna.co.kr/view/AKR20261105173200004"]],
  caseNo: "",
  judgeNote: "",
};

test("validateRulings: 정상 데이터는 문제가 없다", async () => {
  const { validateRulings } = await rules;
  assert.deepEqual(validateRulings({ "yoon-main-2": validRuling }, { "yoon-main": {} }, { leesc: { name: "이승철" } }), []);
});

test("validateRulings: kind 값이 틀리면 오류", async () => {
  const { validateRulings } = await rules;
  const rulings = { r: { ...validRuling, kind: "scheduled" } };
  assert.ok(hasProblem(validateRulings(rulings, { "yoon-main": {} }, { leesc: {} }), "kind 값이 올바르지 않습니다"));
});

test("validateRulings: 확정 판결인데 날짜가 없으면 오류", async () => {
  const { validateRulings } = await rules;
  const rulings = { r: { ...validRuling, kind: "ruling", date: "" } };
  assert.ok(hasProblem(validateRulings(rulings, { "yoon-main": {} }, { leesc: {} }), "확정 판결인데 날짜가 올바르지 않습니다"));
});

test("validateRulings: 출처가 비어 있거나 URL 형식이 아니면 오류", async () => {
  const { validateRulings } = await rules;
  const empty = { r: { ...validRuling, sources: [] } };
  assert.ok(hasProblem(validateRulings(empty, { "yoon-main": {} }, { leesc: {} }), "sources 가 비어 있지 않은 배열"));
  const bad = { r: { ...validRuling, sources: [["연합뉴스", "yna.co.kr/x"]] } };
  assert.ok(hasProblem(validateRulings(bad, { "yoon-main": {} }, { leesc: {} }), "출처 URL 형식이 올바르지 않습니다"));
});

test("validateRulings: 없는 판사를 참조하면 오류", async () => {
  const { validateRulings } = await rules;
  const rulings = { r: { ...validRuling, judgeIds: ["ghost"] } };
  assert.ok(hasProblem(validateRulings(rulings, { "yoon-main": {} }, { leesc: {} }), "없는 판사를 참조합니다"));
});

// ── sentences ─────────────────────────────────────────────────────────────────
test("validateSentences: 같은 판결·피고인의 선고 문장이 중복되면 오류", async () => {
  const { validateSentences } = await rules;
  const rulings = { r1: { ...validRuling, kind: "ruling" } };
  const sentences = {
    s1: { rulingId: "r1", caseId: "yoon-main", personId: "yoon", outcome: "유죄", sentence: "징역 10년" },
    s2: { rulingId: "r1", caseId: "yoon-main", personId: "yoon", outcome: "유죄", sentence: "징역 12년" },
  };
  assert.ok(hasProblem(validateSentences(sentences, rulings, { "yoon-main": {} }, validPeople), "선고 문장이 중복됩니다"));
});

test("validateSentences: outcome 값이 정해진 목록에 없으면 오류", async () => {
  const { validateSentences } = await rules;
  const rulings = { r1: { ...validRuling, kind: "ruling" } };
  const sentences = {
    s1: { rulingId: "r1", caseId: "yoon-main", personId: "yoon", outcome: "광고", sentence: "광고" },
  };
  assert.ok(hasProblem(validateSentences(sentences, rulings, { "yoon-main": {} }, validPeople), "outcome 값이 올바르지 않습니다"));
});

test("validateSentences: 예정 항목에 선고 문장이 붙어 있으면 오류", async () => {
  const { validateSentences } = await rules;
  const rulings = { r1: { ...validRuling, kind: "pending" } };
  const sentences = {
    s1: { rulingId: "r1", caseId: "yoon-main", personId: "yoon", outcome: "유죄", sentence: "징역 10년" },
  };
  assert.ok(hasProblem(validateSentences(sentences, rulings, { "yoon-main": {} }, validPeople), "예정 항목"));
});

test("validateSentences: 판결과 사건이 다르면 오류", async () => {
  const { validateSentences } = await rules;
  const rulings = { r1: { ...validRuling, kind: "ruling" } };
  const sentences = {
    s1: { rulingId: "r1", caseId: "other", personId: "yoon", outcome: "유죄", sentence: "징역 10년" },
  };
  assert.ok(hasProblem(validateSentences(sentences, rulings, { "yoon-main": {}, other: {} }, validPeople), "판결의 사건"));
});

// ── 심급 진행 순서 ────────────────────────────────────────────────────────────
test("validateRulingOrder: 파기환송 없이 낮은 심급이 뒤따르면 오류", async () => {
  const { validateRulingOrder } = await rules;
  const rulings = {
    a: { caseId: "c", level: 1, date: "2026-01-01", kind: "ruling", result: "징역 5년" },
    b: { caseId: "c", level: 2, date: "2026-02-01", kind: "ruling", result: "징역 7년" },
    c: { caseId: "c", level: 1, date: "2026-03-01", kind: "pending", result: "재심 개시" },
  };
  assert.ok(hasProblem(validateRulingOrder(rulings), "심급 순서가 역전됩니다"));
});

test("validateRulingOrder: 파기환송 뒤에는 원심(낮은 심급) 기록이 와도 된다", async () => {
  const { validateRulingOrder } = await rules;
  const rulings = {
    a: { caseId: "han", level: 2, date: "2026-05-07", kind: "ruling", result: "징역 15년" },
    b: { caseId: "han", level: 3, date: "2026-11-19", kind: "ruling", result: "일부 무죄 취지 파기환송 · 원심 징역 15년 파기" },
    c: { caseId: "han", level: 2, date: "2026-11-20", kind: "pending", result: "파기환송심 배당" },
  };
  assert.deepEqual(validateRulingOrder(rulings), []);
});

test("validateRulingOrder: 1심 기록이 있는데 2심을 건너뛰면 오류", async () => {
  const { validateRulingOrder } = await rules;
  const rulings = {
    a: { caseId: "c", level: 1, date: "2026-01-01", kind: "ruling", result: "무죄" },
    b: { caseId: "c", level: 3, date: "2026-03-01", kind: "ruling", result: "무죄" },
  };
  assert.ok(hasProblem(validateRulingOrder(rulings), "심급 건너뛰기"));
});

test("validateRulingOrder: 1심 기록이 없는 사건(최종 판결만 수집)은 건너뛴다", async () => {
  const { validateRulingOrder } = await rules;
  const rulings = {
    a: { caseId: "c", level: 3, date: "2026-03-01", kind: "ruling", result: "무죄 확정" },
  };
  assert.deepEqual(validateRulingOrder(rulings), []);
});

// ── people / judges ───────────────────────────────────────────────────────────
test("validatePeople: 필수 표기 항목이 비면 오류", async () => {
  const { validatePeople } = await rules;
  const problems = validatePeople({ p: { name: "", role: "전 대통령", category: "첫대", keyRole: "구두명", statusNote: "기소" } });
  assert.ok(hasProblem(problems, "name 가 비어 있습니다"));
});

test("validatePeople: 사진 출처 표시가 없으면 오류", async () => {
  const { validatePeople } = await rules;
  const person = { name: "윤석열", role: "전 대통령", category: "첫대", keyRole: "구두명", statusNote: "기소", photo: "assets/photos/yoon" };
  assert.ok(hasProblem(validatePeople({ p: person }), "photoCredit 가 비어 있습니다"));
});

test("validatePeople: photoSource 는 URL 이어야 한다", async () => {
  const { validatePeople } = await rules;
  const person = {
    name: "윤석열",
    role: "전 대통령",
    category: "첫대",
    keyRole: "구두명",
    statusNote: "기소",
    photo: "assets/photos/yoon",
    photoAlt: "프로필",
    photoCredit: "사용자 제공",
    photoLicense: "사용자 제공",
    photoSource: "사용자 제공",
  };
  assert.ok(hasProblem(validatePeople({ p: person }), "photoSource 가 URL 형식이 아닙니다"));
});

test("validateJudges: 이름이 없거나 stance 가 틀리면 오류", async () => {
  const { validateJudges } = await rules;
  assert.ok(hasProblem(validateJudges({ j: { name: "" } }), "name 가 비어 있습니다"));
  assert.ok(hasProblem(validateJudges({ j: { name: "김민아", stance: "다수" } }), "stance 값이 올바르지 않습니다"));
});

test("validateJudges: order 중복과 history 출처 누락은 오류", async () => {
  const { validateJudges } = await rules;
  assert.ok(
    hasProblem(validateJudges({ a: { name: "가", order: 1 }, b: { name: "나", order: 1 } }), "order 가 중복입니다"),
  );
  assert.ok(
    hasProblem(
      validateJudges({ a: { name: "가", history: [{ case: "사건", year: "2020", conclusion: "무죄" }] } }),
      "sources 가 없습니다",
    ),
  );
});

// ── 일정 누락 ─────────────────────────────────────────────────────────────────
test("findUnscheduledDates: 본문에 적힌 예정 일정이 pending 항목으로 없으면 잡는다", async () => {
  const { findUnscheduledDates } = await rules;
  const rulings = {
    "kimthy-1": {
      caseId: "kimthy",
      kind: "pending",
      date: "2026-11-11",
      result: "1심 공판 진행",
      summary: "다음 공판은 11.25 예정.",
    },
  };
  const found = findUnscheduledDates(rulings, "2026-11-23");
  assert.equal(found.length, 1);
  assert.equal(found[0].date, "2026-11-25");
  assert.equal(found[0].caseId, "kimthy");
});

test("findUnscheduledDates: 같은 날짜의 pending 항목이 있으면 잡지 않는다", async () => {
  const { findUnscheduledDates } = await rules;
  const rulings = {
    "kimthy-1": {
      caseId: "kimthy",
      kind: "pending",
      date: "2026-11-11",
      result: "1심 공판 진행",
      summary: "다음 공판은 11.25 예정.",
    },
    "kimthy-2": {
      caseId: "kimthy",
      kind: "pending",
      date: "2026-11-25",
      result: "1심 다음 공판 예정 (11.25)",
      summary: "11.25 공판이 예정돼 있습니다.",
    },
  };
  assert.deepEqual(findUnscheduledDates(rulings, "2026-11-23"), []);
});

test("findUnscheduledDates: 지난 날짜와 일정 키워드가 없는 날짜는 무시한다", async () => {
  const { findUnscheduledDates } = await rules;
  const rulings = {
    r: {
      caseId: "han",
      kind: "pending",
      date: "2026-11-20",
      result: "파기환송심 배당",
      summary: "구속기간은 2027년 5월 20일까지 갱신될 수 있습니다.",
    },
  };
  assert.deepEqual(findUnscheduledDates(rulings, "2026-11-23"), []);
});

test("scheduleDates: 연도 표기·연도 없는 표기를 모두 읽는다", async () => {
  const { scheduleDates } = await rules;
  const hits = scheduleDates("2심 선고 예정: 2027.01.26 / 다음 기일 11.25 / 12월 31일 공판", "2026", "2026-11-23");
  const dates = hits.map((hit) => hit.date).sort();
  assert.deepEqual(dates, ["2026-11-25", "2026-12-31", "2027-01-26"]);
});

// ── 오프라인 사본 대조 ────────────────────────────────────────────────────────
test("compareOfflineSections: 사본에 없는 항목과 남는 항목을 모두 잡는다", async () => {
  const { compareOfflineSections } = await rules;
  const problems = compareOfflineSections(
    { rulings: { a: {}, b: {} } },
    { rulings: { b: {}, c: {} } },
    ["rulings"],
  );
  assert.equal(problems.length, 2);
  assert.ok(problems.every((item) => item.level === "warning"));
});

// ── 실제 데이터셋 회귀 가드 ──────────────────────────────────────────────────
test("공개 데이터셋 3종은 무결성 규칙을 모두 통과한다", async () => {
  const { validateMeta, validateCases, validateRulings, validateSentences, validateRulingOrder, validatePeople, validateJudges, findUnscheduledDates } =
    await rules;
  for (const file of DATASETS) {
    const data = loadDataset(file);
    const problems = [
      ...validateMeta(data.meta),
      ...validateCases(data.cases, data.people),
      ...validateRulings(data.rulings, data.cases, data.judges),
      ...validateSentences(data.sentences, data.rulings, data.cases, data.people),
      ...validateRulingOrder(data.rulings),
      ...validatePeople(data.people),
      ...validateJudges(data.judges),
    ];
    assert.deepEqual(problems, [], `${file} 무결성 규칙 위반`);
    const unscheduled = findUnscheduledDates(data.rulings, data.meta.info.asOf);
    assert.deepEqual(unscheduled, [], `${file} 에 pending 항목으로 분리되지 않은 예정 일정이 있습니다`);
  }
});

test("앞으로 예정된 기일·결심·선고는 pending 판결 항목으로 남아 있다", async () => {
  const { findUnscheduledDates } = await rules;
  const data = loadDataset("insurrection-trials-data.json");
  const asOf = data.meta.info.asOf;
  const scheduled = Object.values(data.rulings)
    .filter((ruling) => ruling.kind === "pending" && ruling.date > asOf)
    .map((ruling) => `${ruling.caseId}|${ruling.date}`)
    .sort();
  // 보도 미확인 정기 공판·단순 준비기일 카드는 정리했지만(이슈 #56), 앞으로의 기일·결심·선고는
  // 타임라인 '선고·공판 예정' 목록에 잡히도록 pending 항목으로 남긴다.
  for (const key of [
    "generals|2027-01-14",
    "han|2027-01-18",
    "chosh|2026-12-31",
    "kimthy|2027-01-20",
    "yoon-msg|2027-01-07",
    "yoon-msg|2027-01-28",
    "yoon-main|2027-01-26",
    "hwang|2027-01-28",
  ]) {
    assert.ok(scheduled.includes(key), `예정 항목이 없습니다: ${key}`);
  }
  assert.deepEqual(findUnscheduledDates(data.rulings, data.meta.info.asOf), []);
});
