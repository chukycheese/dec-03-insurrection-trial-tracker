// 데이터 무결성 규칙(순수 함수 모음).
// scripts/validate-data.mjs 가 출력용으로 호출하고, tests/validate-data.test.js 가 단위 검증한다.
// 파일을 읽고 출력하는 일은 하지 않는다 — 규칙만 반환한다.

export const CASE_STATUSES = ["final", "sup", "app", "trial", "sched"];
export const RULING_KINDS = ["ruling", "pending"];
export const SENTENCE_OUTCOMES = ["유죄", "무죄", "일부 유죄", "일부 무죄 취지 파기환송"];
export const JUDGE_STANCES = ["다수의견", "반대의견"];

// 본문에서 "앞으로 예정된 일정"으로 읽히는 날짜를 찾는 데 쓰는 키워드.
// 결과(result)·요약(summary)에 이 키워드와 붙어 있는 날짜만 일정에 센다.
// 구속기간 만료일 같은 courtroom 밖의 날짜는 키워드가 붙지 않아 걸러진다.
const SCHEDULE_KEYWORDS = ["예정", "기일", "공판", "선고", "증인신문", "속행", "결심", "심문", "개시"];
// 키워드가 날짜 바로 앞에서 나올 때 허용하는 거리, 뒤에서 나올 때 허용하는 거리.
const KEYWORD_BEFORE_WINDOW = 12;
const KEYWORD_AFTER_WINDOW = 6;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function isHttpUrl(value) {
  return /^https?:\/\/\S+$/.test(String(value || ""));
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function problem(level, message) {
  return { level, message };
}

// ── meta ──────────────────────────────────────────────────────────────────────
// 기준일(asOf)과 갱신 시각(updated) 형식을 확인한다.
export function validateMeta(meta) {
  const problems = [];
  if (!isObject(meta)) {
    problems.push(problem("error", "meta 가 객체가 아닙니다"));
    return problems;
  }
  const info = isObject(meta.info) ? meta.info : null;
  if (!info) {
    problems.push(problem("error", "meta.info 가 없습니다"));
  } else {
    if (!isIsoDate(info.asOf || "")) {
      problems.push(problem("error", `meta.info.asOf 날짜 형식이 올바르지 않습니다: ${JSON.stringify(info.asOf)}`));
    }
    if (!isNonEmptyString(info.basis)) {
      problems.push(problem("error", "meta.info.basis 가 비어 있습니다"));
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+-]\d{2}:\d{2}|Z)$/.test(String(meta.updated || ""))) {
    problems.push(
      problem("error", `meta.updated 가 ISO 8601 시각(타임존 포함) 형식이 아닙니다: ${JSON.stringify(meta.updated)}`),
    );
  }
  return problems;
}

// ── cases ─────────────────────────────────────────────────────────────────────
// status 값과 order(정렬 순번) 규칙을 확인한다.
export function validateCases(cases, people = {}) {
  const problems = [];
  if (!isObject(cases)) {
    problems.push(problem("error", "cases 가 객체가 아닙니다"));
    return problems;
  }
  const orders = new Map();
  for (const [caseId, item] of Object.entries(cases)) {
    if (!isObject(item)) {
      problems.push(problem("error", `cases.${caseId} 가 객체가 아닙니다`));
      continue;
    }
    for (const field of ["title", "charge", "status"]) {
      if (!isNonEmptyString(item[field])) {
        problems.push(problem("error", `cases.${caseId}.${field} 가 비어 있습니다`));
      }
    }
    if (!CASE_STATUSES.includes(item.status)) {
      problems.push(
        problem("error", `cases.${caseId}.status 값이 올바르지 않습니다: ${JSON.stringify(item.status)} (허용: ${CASE_STATUSES.join(", ")})`),
      );
    }
    if (!Number.isFinite(item.order)) {
      problems.push(problem("error", `cases.${caseId}.order 가 숫자가 아닙니다: ${JSON.stringify(item.order)}`));
    } else if (orders.has(item.order)) {
      problems.push(problem("error", `cases.${caseId}.order 가 중복입니다: ${item.order} (${orders.get(item.order)} 와 동일)`));
    } else {
      orders.set(item.order, caseId);
    }
    if (item.note !== undefined && typeof item.note !== "string") {
      problems.push(problem("error", `cases.${caseId}.note 는 문자열이어야 합니다`));
    }
    if (!Array.isArray(item.defendantIds) || !item.defendantIds.length) {
      problems.push(problem("error", `cases.${caseId}.defendantIds 가 비어 있지 않은 배열이어야 합니다`));
      continue;
    }
    const seen = new Set();
    for (const personId of item.defendantIds) {
      if (seen.has(personId)) {
        problems.push(problem("error", `cases.${caseId}.defendantIds 에 같은 피고인이 중복됩니다: ${personId}`));
      }
      seen.add(personId);
      if (!people[personId]) {
        problems.push(problem("error", `cases.${caseId} 가 없는 인물을 참조합니다: ${personId}`));
      }
    }
  }
  return problems;
}

// ── rulings ───────────────────────────────────────────────────────────────────
// 심급·종류·날짜·출처 배열과 참조 무결성을 확인한다.
export function validateRulings(rulings, cases = {}, judges = {}) {
  const problems = [];
  if (!isObject(rulings)) {
    problems.push(problem("error", "rulings 가 객체가 아닙니다"));
    return problems;
  }
  for (const [rulingId, ruling] of Object.entries(rulings)) {
    if (!isObject(ruling)) {
      problems.push(problem("error", `rulings.${rulingId} 가 객체가 아닙니다`));
      continue;
    }
    if (!cases[ruling.caseId]) {
      problems.push(problem("error", `rulings.${rulingId}.caseId 가 없는 사건을 참조합니다: ${ruling.caseId}`));
    }
    if (!RULING_KINDS.includes(ruling.kind)) {
      problems.push(
        problem("error", `rulings.${rulingId}.kind 값이 올바르지 않습니다: ${JSON.stringify(ruling.kind)} (허용: ${RULING_KINDS.join(", ")})`),
      );
    }
    if (![1, 2, 3].includes(ruling.level)) {
      problems.push(problem("error", `rulings.${rulingId}.level 은 1~3 이어야 합니다: ${ruling.level}`));
    }
    for (const field of ["court", "result"]) {
      if (!isNonEmptyString(ruling[field])) {
        problems.push(problem("error", `rulings.${rulingId}.${field} 가 비어 있습니다`));
      }
    }
    for (const field of ["summary", "requested", "caseNo", "judgeNote"]) {
      if (ruling[field] !== undefined && typeof ruling[field] !== "string") {
        problems.push(problem("error", `rulings.${rulingId}.${field} 는 문자열이어야 합니다`));
      }
    }
    if (ruling.kind === "ruling" && !isIsoDate(String(ruling.date || ""))) {
      problems.push(
        problem("error", `rulings.${rulingId} 는 확정 판결인데 날짜가 올바르지 않습니다: ${JSON.stringify(ruling.date)}`),
      );
    } else if (ruling.date && !isIsoDate(String(ruling.date))) {
      problems.push(problem("error", `rulings.${rulingId}.date 날짜 형식이 올바르지 않습니다: ${JSON.stringify(ruling.date)}`));
    }
    if (!Array.isArray(ruling.judgeIds)) {
      problems.push(problem("error", `rulings.${rulingId}.judgeIds 가 배열이 아닙니다`));
    } else {
      for (const judgeId of ruling.judgeIds) {
        if (!judges[judgeId]) {
          problems.push(problem("error", `rulings.${rulingId} 가 없는 판사를 참조합니다: ${judgeId}`));
        }
      }
    }
    if (!Array.isArray(ruling.sources) || !ruling.sources.length) {
      problems.push(problem("error", `rulings.${rulingId}.sources 가 비어 있지 않은 배열이어야 합니다`));
      continue;
    }
    for (const source of ruling.sources) {
      if (!Array.isArray(source) || source.length !== 2) {
        problems.push(problem("error", `rulings.${rulingId}.sources 형식이 올바르지 않습니다: ${JSON.stringify(source)}`));
        continue;
      }
      if (!isNonEmptyString(source[0])) {
        problems.push(problem("error", `rulings.${rulingId}.sources 매체명이 비어 있습니다: ${JSON.stringify(source)}`));
      }
      if (!isHttpUrl(source[1])) {
        problems.push(problem("error", `rulings.${rulingId}.sources 출처 URL 형식이 올바르지 않습니다: ${JSON.stringify(source)}`));
      }
    }
    if (ruling.quote !== undefined) {
      if (!isObject(ruling.quote)) {
        problems.push(problem("error", `rulings.${rulingId}.quote 가 객체가 아닙니다`));
      } else {
        for (const field of ["text", "speaker"]) {
          if (!isNonEmptyString(ruling.quote[field])) {
            problems.push(problem("error", `rulings.${rulingId}.quote.${field} 가 비어 있습니다`));
          }
        }
      }
    }
  }
  return problems;
}

// ── sentences ─────────────────────────────────────────────────────────────────
// 선고 문장의 참조 무결성·판결 결과 값·중복을 확인한다.
export function validateSentences(sentences, rulings = {}, cases = {}, people = {}) {
  const problems = [];
  if (!isObject(sentences)) {
    problems.push(problem("error", "sentences 가 객체가 아닙니다"));
    return problems;
  }
  const seen = new Map();
  const pendingWithSentence = new Set();
  for (const [sentenceId, sentence] of Object.entries(sentences)) {
    if (!isObject(sentence)) {
      problems.push(problem("error", `sentences.${sentenceId} 가 객체가 아닙니다`));
      continue;
    }
    const ruling = rulings[sentence.rulingId];
    if (!ruling) {
      problems.push(problem("error", `sentences.${sentenceId}.rulingId 가 없는 판결을 참조합니다: ${sentence.rulingId}`));
    } else {
      if (ruling.kind === "pending") pendingWithSentence.add(sentence.rulingId);
      if (sentence.caseId && ruling.caseId !== sentence.caseId) {
        problems.push(
          problem(
            "error",
            `sentences.${sentenceId}.caseId(${sentence.caseId})가 판결의 사건(${ruling.caseId})과 다릅니다`,
          ),
        );
      }
    }
    if (!cases[sentence.caseId]) {
      problems.push(problem("error", `sentences.${sentenceId}.caseId 가 없는 사건을 참조합니다: ${sentence.caseId}`));
    }
    if (!people[sentence.personId]) {
      problems.push(problem("error", `sentences.${sentenceId}.personId 가 없는 인물을 참조합니다: ${sentence.personId}`));
    }
    if (!isNonEmptyString(sentence.outcome)) {
      problems.push(problem("error", `sentences.${sentenceId}.outcome 가 비어 있습니다`));
    } else if (!SENTENCE_OUTCOMES.includes(sentence.outcome)) {
      problems.push(
        problem(
          "error",
          `sentences.${sentenceId}.outcome 값이 올바르지 않습니다: ${JSON.stringify(sentence.outcome)} (허용: ${SENTENCE_OUTCOMES.join(", ")})`,
        ),
      );
    }
    if (!isNonEmptyString(sentence.sentence)) {
      problems.push(problem("error", `sentences.${sentenceId}.sentence 가 비어 있습니다`));
    }
    if (sentence.requested !== undefined && typeof sentence.requested !== "string") {
      problems.push(problem("error", `sentences.${sentenceId}.requested 는 문자열이어야 합니다`));
    }
    // 한 판결에서 같은 피고인의 선고 문장은 한 건만 둔다.
    const pair = `${sentence.rulingId}|${sentence.personId}`;
    if (seen.has(pair)) {
      problems.push(
        problem("error", `sentences.${sentenceId} 가 같은 판결·피고인의 선고 문장이 중복됩니다: ${pair} (${seen.get(pair)} 와 동일)`),
      );
    } else {
      seen.set(pair, sentenceId);
    }
  }
  // 예정(pending) 항목에 이미 선고 문장이 붙어 있으면 선고가 끝난 항목과 예정 항목이 뒤섞인다.
  for (const rulingId of pendingWithSentence) {
    problems.push(
      problem("error", `rulings.${rulingId} 는 예정 항목(kind=pending)인데 선고 문장이 붙어 있습니다 (선고가 끝났다면 kind=ruling 로 바꾸세요)`),
    );
  }
  return problems;
}

// ── 심급 진행 순서 ────────────────────────────────────────────────────────────
// 같은 사건의 재판은 1심 → 2심 → 3심 순으로 진행한다.
// 예외는 대법원 파기환송(원심으로 환송) — 이때만 낮은 심급 기록이 뒤에 붙는다.
// 심급을 건너뛰어(1심 → 3심) 기록된 경우도 데이터 누락으로 본다.
export function validateRulingOrder(rulings) {
  const problems = [];
  if (!isObject(rulings)) return problems;
  const byCase = new Map();
  for (const [rulingId, ruling] of Object.entries(rulings)) {
    if (!isObject(ruling) || !isIsoDate(String(ruling.date || ""))) continue;
    if (!byCase.has(ruling.caseId)) byCase.set(ruling.caseId, []);
    byCase.get(ruling.caseId).push({
      id: rulingId,
      date: ruling.date,
      level: ruling.level,
      result: String(ruling.result || ""),
    });
  }
  for (const [caseId, list] of byCase) {
    const seq = list.slice().sort((a, b) => a.date.localeCompare(b.date) || a.level - b.level);
    // 심급 건너뛰기 확인: 1심 기록이 있는데 2심만 빠져 있다면 중간 단계가 누락된 것이다.
    // 1심 기록 자체가 없는 사건(최종 판결만 수집한 사건)은 부분 수집이므로 건너뛴다.
    const levels = [...new Set(seq.map((item) => item.level))].sort((a, b) => a - b);
    if (levels.includes(1)) {
      for (const level of levels) {
        if (level <= 1) continue;
        for (let lower = 1; lower < level; lower += 1) {
          if (!levels.includes(lower)) {
            problems.push(
              problem("error", `사건(${caseId})에 ${lower}심 기록이 없는데 ${level}심 기록이 있습니다 (심급 건너뛰기)`),
            );
          }
        }
      }
    }
    // 심급 역전 확인: 파기환송이 없는데 낮은 심급이 뒤따르면 순서가 뒤집힌 데이터다.
    for (let i = 1; i < seq.length; i += 1) {
      const prev = seq[i - 1];
      const cur = seq[i];
      if (cur.level >= prev.level) continue;
      if (prev.result.includes("파기환송")) continue;
      problems.push(
        problem(
          "error",
          `사건(${caseId})의 심급 순서가 역전됩니다: ${prev.id}(${prev.level}심 ${prev.date}) 다음에 ${cur.id}(${cur.level}심 ${cur.date}) — 파기환송 기록이 없으면 낮은 심급이 먼저 나올 수 없습니다`,
        ),
      );
    }
  }
  return problems;
}

// ── people / judges ───────────────────────────────────────────────────────────
// 인물·판사의 필수 표기 항목이 비어 있지 않은지 확인한다.
export function validatePeople(people) {
  const problems = [];
  if (!isObject(people)) {
    problems.push(problem("error", "people 가 객체가 아닙니다"));
    return problems;
  }
  for (const [personId, person] of Object.entries(people)) {
    if (!isObject(person)) {
      problems.push(problem("error", `people.${personId} 가 객체가 아닙니다`));
      continue;
    }
    for (const field of ["name", "role", "category", "keyRole", "statusNote"]) {
      if (!isNonEmptyString(person[field])) {
        problems.push(problem("error", `people.${personId}.${field} 가 비어 있습니다`));
      }
    }
    if (person.photo) {
      for (const field of ["photoAlt", "photoCredit", "photoLicense"]) {
        if (!isNonEmptyString(person[field])) {
          problems.push(problem("error", `people.${personId}.${field} 가 비어 있습니다 (사진 출처 표시를 함께 적어야 합니다)`));
        }
      }
      // photoSource 는 "원본 출처" 링크로 렌더링되므로 URL 이어야 한다.
      if (person.photoSource !== undefined && !isHttpUrl(person.photoSource)) {
        problems.push(
          problem("error", `people.${personId}.photoSource 가 URL 형식이 아닙니다: ${JSON.stringify(person.photoSource)}`),
        );
      }
    }
  }
  return problems;
}

// 판사 프로필: 이름 필수, 선택 항목(임명·의견·이전 판결) 형식 확인.
export function validateJudges(judges) {
  const problems = [];
  if (!isObject(judges)) {
    problems.push(problem("error", "judges 가 객체가 아닙니다"));
    return problems;
  }
  const orders = new Map();
  for (const [judgeId, judge] of Object.entries(judges)) {
    if (!isObject(judge)) {
      problems.push(problem("error", `judges.${judgeId} 가 객체가 아닙니다`));
      continue;
    }
    if (!isNonEmptyString(judge.name)) {
      problems.push(problem("error", `judges.${judgeId}.name 가 비어 있습니다`));
    }
    if (judge.stance !== undefined && !JUDGE_STANCES.includes(judge.stance)) {
      problems.push(
        problem("error", `judges.${judgeId}.stance 값이 올바르지 않습니다: ${JSON.stringify(judge.stance)} (허용: ${JUDGE_STANCES.join(", ")})`),
      );
    }
    for (const field of ["position", "appointed", "note", "opinion"]) {
      if (judge[field] !== undefined && !isNonEmptyString(judge[field])) {
        problems.push(problem("error", `judges.${judgeId}.${field} 는 비어 있지 않은 문자열이어야 합니다`));
      }
    }
    if (judge.order !== undefined) {
      if (!Number.isFinite(judge.order)) {
        problems.push(problem("error", `judges.${judgeId}.order 가 숫자가 아닙니다: ${JSON.stringify(judge.order)}`));
      } else if (orders.has(judge.order)) {
        problems.push(problem("error", `judges.${judgeId}.order 가 중복입니다: ${judge.order} (${orders.get(judge.order)} 와 동일)`));
      } else {
        orders.set(judge.order, judgeId);
      }
    }
    if (judge.history === undefined) continue;
    if (!Array.isArray(judge.history) || !judge.history.length) {
      problems.push(problem("error", `judges.${judgeId}.history 는 비어 있지 않은 배열이어야 합니다`));
      continue;
    }
    judge.history.forEach((item, index) => {
      const label = `judges.${judgeId}.history[${index}]`;
      if (!isObject(item)) {
        problems.push(problem("error", `${label} 가 객체가 아닙니다`));
        return;
      }
      for (const field of ["case", "year", "conclusion"]) {
        if (!isNonEmptyString(item[field])) {
          problems.push(problem("error", `${label}.${field} 가 비어 있습니다 (사건명·연도·결론을 함께 적어야 합니다)`));
        }
      }
      if (!Array.isArray(item.sources) || !item.sources.length) {
        problems.push(problem("error", `${label}.sources 가 없습니다 (정론지·대법원 보도자료 출처를 1건 이상 달아야 합니다)`));
        return;
      }
      for (const source of item.sources) {
        if (!Array.isArray(source) || source.length < 2 || !isHttpUrl(source[1])) {
          problems.push(problem("error", `${label}.sources 형식이 올바르지 않습니다: ${JSON.stringify(source)}`));
        }
      }
    });
  }
  return problems;
}

// ── 일정 누락 ─────────────────────────────────────────────────────────────────
// "앞으로 예정된 공판·선고"는 반드시 kind=pending 인 rulings 항목으로 한 건씩 남아 있어야 한다.
// 본문 텍스트에만 적힌 날짜는 타임라인의 "선고·공판 예정" 필터에 잡히지 않아 일정 관리 체계가 깨진다.
// 반환값: { caseId, date, rulingId, token } 목록(위반 항목).
export function findUnscheduledDates(rulings, asOf) {
  if (!isObject(rulings) || !isIsoDate(String(asOf || ""))) return [];
  const year = asOf.slice(0, 4);
  const pendingDates = new Set();
  for (const ruling of Object.values(rulings)) {
    if (isObject(ruling) && ruling.kind === "pending" && isIsoDate(String(ruling.date || ""))) {
      pendingDates.add(`${ruling.caseId}|${ruling.date}`);
    }
  }

  const found = [];
  for (const [rulingId, ruling] of Object.entries(rulings)) {
    if (!isObject(ruling) || ruling.kind !== "pending") continue;
    const text = `${ruling.result || ""} || ${ruling.summary || ""}`;
    const seen = new Set();
    for (const hit of scheduleDates(text, year, asOf)) {
      if (seen.has(hit.date)) continue;
      seen.add(hit.date);
      if (pendingDates.has(`${ruling.caseId}|${hit.date}`)) continue;
      found.push({ caseId: ruling.caseId, date: hit.date, rulingId, token: hit.token });
    }
  }
  return found;
}

// 본문에서 일정 날짜 후보를 뽑는다.
// - 연도가 붙은 표기(2027.01.26 / 2027년 1월 26일)는 그대로 쓴다.
// - 연도가 없는 표기(11.25 / 11월 25일)는 기준 연도로 해석한다(지난 날짜로 오인하지 않게 이월하지 않는다).
// - 일정 키워드가 바로 앞뒤에 붙어 있어야 한다(구속기간 만료일 등 courtroom 밖의 날짜 제외).
export function scheduleDates(text, year, asOf) {
  const source = String(text || "");
  const hits = [];
  const push = (date, token, index) => {
    if (!isIsoDate(date) || date <= asOf) return;
    const before = source.slice(Math.max(0, index - KEYWORD_BEFORE_WINDOW), index);
    const after = source.slice(index + token.length, index + token.length + KEYWORD_AFTER_WINDOW);
    const near = SCHEDULE_KEYWORDS.some((keyword) => before.includes(keyword) || after.includes(keyword));
    if (!near) return;
    hits.push({ date, token, index });
  };

  for (const match of source.matchAll(/(20\d{2})[.\-년]\s*(\d{1,2})[.\-월]\s*(\d{1,2})일?/g)) {
    push(`${match[1]}-${pad2(match[2])}-${pad2(match[3])}`, match[0], match.index);
  }
  for (const match of source.matchAll(/(?<![\d.])(\d{1,2})\.(\d{1,2})(?![\d.])/g)) {
    push(`${year}-${pad2(match[1])}-${pad2(match[2])}`, match[0], match.index);
  }
  for (const match of source.matchAll(/(?<![\d.])(\d{1,2})월\s*(\d{1,2})일/g)) {
    push(`${year}-${pad2(match[1])}-${pad2(match[2])}`, match[0], match.index);
  }
  return hits;
}

// ── 오프라인 사본 대조 ────────────────────────────────────────────────────────
// 오프라인 사본에 현재 데이터가 그대로 들어 있는지 항목 id 로 비교한다.
export function compareOfflineSections(embedded, current, sections) {
  const problems = [];
  for (const section of sections) {
    const embeddedIds = new Set(Object.keys((embedded && embedded[section]) || {}));
    const currentIds = new Set(Object.keys((current && current[section]) || {}));
    const missing = [...currentIds].filter((id) => !embeddedIds.has(id));
    const extra = [...embeddedIds].filter((id) => !currentIds.has(id));
    if (missing.length) {
      problems.push(
        problem("warning", `${section} 에 현재 데이터의 항목이 없습니다: ${missing.slice(0, 5).join(", ")}`),
      );
    }
    if (extra.length) {
      problems.push(
        problem("warning", `${section} 에 현재 데이터에 없는 항목이 있습니다: ${extra.slice(0, 5).join(", ")}`),
      );
    }
  }
  return problems;
}
