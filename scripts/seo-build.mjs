#!/usr/bin/env node
// SEO/AEO 정적 산출물 빌더.
//
// public/index.html 은 브라우저에서 JSON 을 fetch 해 화면을 그리는 앱이라, 첫 HTML 만 받는
// 검색 봇·LLM 크롤러에게는 사건·판결 내용이 보이지 않는다(issue #48).
// 이 스크립트는 데이터 JSON 에서 아래 정적 산출물을 만들어 커밋한다. 배포는 public/ 을 그대로
// 올리므로, 생성물도 소스와 함께 저장소에 있어야 한다.
//
//   1. public/sitemap.xml                — 공개 라우트 목록(홈 + 기록부별 정적 요약)
//   2. public/llms.txt                   — 사이트 요약·핵심 판결·데이터 파일·표기 정책 (LLM/AEO 용)
//   3. public/records/<기록부>.html      — 기록부별 정적 요약 페이지(JS 없이 읽히는 본문)
//   4. public/index.html 의 요약 블록     — <!-- SEO:STATIC:START --> ~ <!-- SEO:STATIC:END -->
//                                          사이를 <noscript> 요약으로 채운다(나머지 HTML 은 손대지 않음)
//
//   npm run build:seo            생성물을 다시 쓴다
//   npm run build:seo -- --check 커밋된 파일과 비교만 한다(다르면 실패) — npm test 가 같은 함수로 검사한다
//
// index.html 의 나머지(헤드 메타·canonical·푸터 링크)는 손으로 관리한다. 이 스크립트는 마커 사이만 바꾼다.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PUBLIC_DIR = join(ROOT, "public");
export const INDEX_FILE = join(PUBLIC_DIR, "index.html");

// 마커: index.html 안에서 생성 블록의 경계. 마커가 없으면 빌드는 실패한다(조용히 덧붙이지 않는다).
export const STATIC_START = "<!-- SEO:STATIC:START -->";
export const STATIC_END = "<!-- SEO:STATIC:END -->";

export const SITE = {
  origin: "https://dec-03-insurrection-trial-tracker.inkstone.workers.dev",
  home: "https://dec-03-insurrection-trial-tracker.inkstone.workers.dev/",
  name: "12·3 재판기록부",
  subtitle: "12·3 내란 재판 · 3대 특검 · 2024.12 탄핵 표결 기록",
  disclaimer:
    "언론 보도와 법원 공고를 대조해 정리한 참고 자료이며 공식 기록이 아닙니다. 판결 요지는 판결문 원문이 아니라 보도로 확인된 판시 요지·양형 이유를 정리한 것입니다.",
};

// 기록부 정의. title·lede 는 public/app.js 의 DATASETS 와 같은 문자열이어야 한다
// (tests/seo.test.js 가 app.js 안에 그대로 있는지 확인한다).
//
// page  = 저장소 안의 생성 파일 경로(public/ 기준). 파일명은 .html 그대로 둔다.
// route = 공개 주소 경로(확장자 없음). Cloudflare Workers 정적 자산의 기본 html_handling 이
//         *.html 요청을 확장자 없는 경로로 307 리다이렉트하므로, canonical·og:url·사이트맵·내부
//         링크는 리다이렉트를 거치지 않는 이 주소를 가리킨다.
export const RECORDS = [
  {
    key: "dec03",
    kind: "trials",
    dataFile: "insurrection-trials-data.json",
    page: "records/dec03.html",
    route: "records/dec03",
    title: "12·3 내란 재판 기록부",
    pageTitle: "12·3 내란 재판 판결·형량 정리",
    lede: "12·3 비상계엄 관련 형사재판의 선고를 심급별로 정리했습니다. 사건번호·재판부·형량은 언론 보도를 대조해 적었고, 보도로 확인되지 않은 항목은 비워 두었습니다.",
    description:
      "12·3 비상계엄 내란 재판의 확정 판결과 형량, 사건별 심급 진행 상황, 예정 공판 기일을 사건번호·재판부와 함께 정리했습니다.",
  },
  {
    key: "impeachment",
    kind: "impeachment",
    dataFile: "impeachment-assembly-data.json",
    page: "records/impeachment.html",
    route: "records/impeachment",
    title: "22대 국회 윤석열 탄핵 표결 기록부",
    pageTitle: "22대 국회 윤석열 탄핵 표결 기록 (301명 찬반)",
    lede: "2024년 12월 비상계엄 선포 직후 국회에서 진행된 1·2차 윤석열 대통령 탄핵소추안 및 12·4 비상계엄해제 요구안 표결 기록입니다. 제22대 국회의원 301명의 찬반·퇴장·공개 발언을 전수 정리했습니다.",
    description:
      "2024년 12월 4일 비상계엄해제 요구안, 12월 7일 1차·12월 14일 2차 윤석열 대통령 탄핵소추안 표결 결과와 22대 국회의원 301명의 표결·입장을 정리했습니다.",
  },
  {
    key: "kim",
    kind: "trials",
    dataFile: "kim-trials-data.json",
    page: "records/kim.html",
    route: "records/kim",
    title: "김건희·명태균 특검 재판 기록부",
    pageTitle: "김건희·명태균 특검 재판 판결·형량 정리",
    lede: "민중기 특별검사팀 기소 사건 종합 · 도이치모터스 주가조작 · 명태균 여론조사 및 공천개입 · 건진법사 및 통일교 청탁 등 관련 형사재판의 선고를 심급별로 정리했습니다.",
    description:
      "민중기 특별검사팀이 기소한 김건희·명태균 관련 재판의 확정 판결과 형량, 사건별 심급 진행 상황, 예정 선고 기일을 정리했습니다.",
  },
  {
    key: "chae",
    kind: "trials",
    dataFile: "chae-trials-data.json",
    page: "records/chae.html",
    route: "records/chae",
    title: "채상병 순직 및 수사외압 특검 재판 기록부",
    pageTitle: "채상병 특검 재판 판결·형량 정리",
    lede: "이명현 특별검사팀 기소 사건 종합 · 박정훈 대령 항명 재판 · 임성근 사단장 업무상과실치사 및 구명 로비 · 이종섭 호주대사 도피 및 국방부·대통령실 수사외압 의혹 형사재판의 선고를 심급별로 정리했습니다.",
    description:
      "이명현 특별검사팀이 기소한 채상병 순직·수사외압 관련 재판의 확정 판결과 형량, 사건별 심급 진행 상황, 예정 공판 기일을 정리했습니다.",
  },
];

// public/app.js 의 STATUS·레벨 표기와 같은 뜻을 쓴다.
const STATUS_LABEL = {
  final: "확정",
  sup: "상고심 계류",
  app: "항소심 진행",
  trial: "1심 선고",
  sched: "1심 선고 예정",
};
const LEVEL_LABEL = { 1: "1심", 2: "2심", 3: "3심" };
const IMP_STANCE_SHORT = { support: "찬성", oppose: "반대", undisclosed: "비공개", none: "원외" };
const IMP_V0_SHORT = { 참석: "찬성", 불참: "불참", 미재임: "미재임" };
const IMP_V1_SHORT = { 참석: "참석", 불참: "퇴장", 미재임: "미재임" };
const IMP_PARTY_ORDER = ["더불어민주당", "국민의힘", "조국혁신당", "개혁신당", "진보당", "기본소득당", "사회민주당", "무소속"];

const read = (path) => readFileSync(path, "utf8");

// 기록부 페이지의 공개 주소. 정본 URL 은 확장자 없는 경로 하나만 쓴다.
export const pageUrl = (record) => `${SITE.origin}/${record.route}`;
// 사이트 안에서 쓰는 상대 링크(href).
export const pageHref = (record) => `/${record.route}`;

const esc = (value) =>
  String(value ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

const xmlEsc = (value) => String(value ?? "").replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]);

// 2026-12-08 → 2026.12.08
const fmtDate = (date) => (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.replace(/-/g, ".") : String(date || ""));

// 문장을 정해진 길이에서 자른다(표 칸이 터지지 않도록). 자를 때만 말줄임표를 붙인다.
function cut(text, limit) {
  const value = String(text ?? "").replace(/\s+/g, " ").trim();
  if (value.length <= limit) return value;
  return value.slice(0, limit).trimEnd() + "…";
}

// ── 데이터 읽기·요약 ────────────────────────────────────────────────────────────

function loadData(record) {
  return JSON.parse(read(join(PUBLIC_DIR, record.dataFile)));
}

// 재판 데이터에서 정적 페이지에 쓸 만한 것만 뽑는다.
function analyzeTrials(data) {
  const people = data.people || {};
  const rulings = Object.entries(data.rulings || {}).map(([id, ruling]) => ({ id, ...ruling }));
  const byCase = new Map();
  for (const ruling of rulings) {
    if (!byCase.has(ruling.caseId)) byCase.set(ruling.caseId, []);
    byCase.get(ruling.caseId).push(ruling);
  }
  for (const list of byCase.values()) {
    list.sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")) || (a.level || 0) - (b.level || 0));
  }
  const cases = Object.entries(data.cases || {})
    .map(([id, item]) => ({
      id,
      ...item,
      defendants: (item.defendantIds || []).map((personId) => ({ id: personId, ...(people[personId] || { name: personId }) })),
      rulings: byCase.get(id) || [],
    }))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  const asOf = (data.meta && data.meta.info && data.meta.info.asOf) || "";
  const basis = (data.meta && data.meta.info && data.meta.info.basis) || "";

  for (const item of cases) {
    // 마지막 판결(kind=ruling). 없으면 마지막 기록을 쓴다.
    const ruled = item.rulings.filter((ruling) => ruling.kind === "ruling");
    item.lastJudgment = ruled.length ? ruled[ruled.length - 1] : null;
    item.lastRuling = item.lastJudgment || item.rulings[item.rulings.length - 1] || null;
    // 예정 일정: 기준일 이후로 잡힌 pending 기록 중 가장 이른 것.
    item.next = item.rulings
      .filter((ruling) => ruling.kind === "pending" && ruling.date && (!asOf || ruling.date >= asOf))
      .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
  }

  const finalCases = cases.filter((item) => item.status === "final" && item.lastRuling);
  const schedule = cases
    .flatMap((item) =>
      item.rulings
        .filter((ruling) => ruling.kind === "pending" && ruling.date && (!asOf || ruling.date >= asOf))
        .map((ruling) => ({ caseTitle: item.title, caseId: item.id, ...ruling })),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.caseId.localeCompare(b.caseId));

  // 사건에 많이 등장하는 순서로 주요 인물을 고른다.
  const appearances = new Map();
  for (const item of cases) {
    for (const person of item.defendants) appearances.set(person.id, (appearances.get(person.id) || 0) + 1);
  }
  const keyPeople = Object.entries(people)
    .map(([id, person]) => ({ id, ...person, cases: appearances.get(id) || 0 }))
    .filter((person) => person.cases > 0)
    .sort((a, b) => b.cases - a.cases || String(a.name).localeCompare(String(b.name), "ko"))
    .slice(0, 12);

  return {
    asOf,
    basis,
    cases,
    finalCases,
    schedule,
    keyPeople,
    counts: {
      cases: cases.length,
      rulings: rulings.filter((ruling) => ruling.kind === "ruling").length,
      pending: rulings.filter((ruling) => ruling.kind === "pending").length,
      people: Object.keys(people).length,
      final: finalCases.length,
    },
  };
}

export function loadAll() {
  return RECORDS.map((record) => {
    const data = loadData(record);
    if (record.kind === "impeachment") return { record, data, summary: null };
    return { record, data, summary: analyzeTrials(data) };
  });
}

const defendantNames = (item, limit = 3) => {
  const names = item.defendants.map((person) => person.name);
  if (names.length <= limit) return names.join(" · ");
  return `${names.slice(0, limit).join(" · ")} 외 ${names.length - limit}명`;
};

const rulingLine = (ruling) =>
  [fmtDate(ruling.date), ruling.result].filter(Boolean).join(" ").trim() || "기록 없음";

// ── sitemap.xml ────────────────────────────────────────────────────────────────

export function buildSitemap(entries) {
  const lastmodOf = (entry) =>
    entry.record.kind === "impeachment"
      ? (entry.data.meta && entry.data.meta.asOf) || ""
      : (entry.data.meta && entry.data.meta.info && entry.data.meta.info.asOf) || "";
  const newest = entries.map(lastmodOf).filter(Boolean).sort().pop() || "";
  const url = (loc, lastmod, changefreq, priority) =>
    [
      "  <url>",
      `    <loc>${xmlEsc(loc)}</loc>`,
      lastmod ? `    <lastmod>${xmlEsc(lastmod)}</lastmod>` : "",
      `    <changefreq>${changefreq}</changefreq>`,
      `    <priority>${priority}</priority>`,
      "  </url>",
    ]
      .filter(Boolean)
      .join("\n");

  const blocks = [url(SITE.home, newest, "daily", "1.0")];
  for (const entry of entries) {
    blocks.push(url(pageUrl(entry.record), lastmodOf(entry), "weekly", "0.8"));
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...blocks,
    "</urlset>",
    "",
  ].join("\n");
}

// ── llms.txt ──────────────────────────────────────────────────────────────────

export function buildLlmsTxt(entries) {
  const newest = entries
    .map((entry) =>
      entry.record.kind === "impeachment"
        ? (entry.data.meta && entry.data.meta.asOf) || ""
        : (entry.data.meta && entry.data.meta.info && entry.data.meta.info.asOf) || "",
    )
    .filter(Boolean)
    .sort()
    .pop();

  const lines = [];
  lines.push(`# ${SITE.name}`);
  lines.push("");
  lines.push(
    `> ${SITE.subtitle}. 12·3 비상계엄 내란 재판, 김건희·명태균 특검 재판, 채상병 특검 재판, 2024년 12월 윤석열 대통령 탄핵 표결을 사건·피고인·판결 단위로 정리한 공개 기록부입니다. 기준일 ${newest}.`,
  );
  lines.push("");
  lines.push(SITE.disclaimer);
  lines.push("");
  lines.push("## 페이지");
  lines.push(`- [${SITE.name} (앱)](${SITE.home}): 네 기록부 전환, 타임라인·사건별·인물사전·관계도·재판부·형량비교, 초성 검색, 사건·인물 목록 CSV/JSON 내려받기. 본문은 자바스크립트로 데이터를 불러와 그립니다.`);
  for (const entry of entries) {
    lines.push(`- [${entry.record.pageTitle}](${pageUrl(entry.record)}): ${entry.record.description}`);
  }
  lines.push("");

  for (const entry of entries) {
    lines.push(`## ${entry.record.title}`);
    if (entry.record.kind === "impeachment") {
      const meta = entry.data.meta || {};
      const votes = meta.votes || {};
      lines.push(
        `2024년 12월 국회 표결 기록. 의원 ${meta.memberCount || 301}명의 12.4 비상계엄해제 요구안, 12.7 1차 탄핵소추안, 12.14 2차 탄핵소추안 표결·입장을 전수 정리했습니다(기준일 ${meta.asOf}).`,
      );
      lines.push("");
      for (const [key, label] of [
        ["preliminary", "12.4 비상계엄해제 요구안"],
        ["first", "12.7 1차 탄핵소추안"],
        ["second", "12.14 2차 탄핵소추안"],
      ]) {
        const vote = votes[key];
        if (!vote) continue;
        const tally =
          vote.yes || vote.no || vote.abstain
            ? `찬성 ${vote.yes} · 반대 ${vote.no} · 기권 ${vote.abstain}${vote.invalid ? ` · 무효 ${vote.invalid}` : ""}`
            : `재석 ${vote.present} · 불참 ${vote.absent ?? "-"}`;
        lines.push(`- ${label} (${fmtDate(vote.date)}): ${vote.result} — ${tally} (의안번호 ${vote.billNo})`);
      }
      lines.push("");
      continue;
    }

    const summary = entry.summary;
    lines.push(
      `사건 ${summary.counts.cases}건(확정 ${summary.counts.final}건), 판결 기록 ${summary.counts.rulings}건, 예정 기일 ${summary.counts.pending}건, 등장 인물 ${summary.counts.people}명. 기준일 ${summary.asOf} · 근거: ${summary.basis}.`,
    );
    lines.push("");
    lines.push("확정 판결:");
    for (const item of summary.finalCases) {
      const ruling = item.lastRuling;
      lines.push(
        `- ${item.title} — ${defendantNames(item, 4)} — ${ruling.result} (${fmtDate(ruling.date)}, ${ruling.court || "법원 미상"}${ruling.caseNo ? `, 사건번호 ${ruling.caseNo}` : ""})`,
      );
    }
    if (summary.schedule.length) {
      lines.push("");
      lines.push(`기준일(${summary.asOf}) 이후 일정:`);
      for (const item of summary.schedule.slice(0, 6)) {
        lines.push(`- ${fmtDate(item.date)} ${item.caseTitle} — ${item.result}${item.court ? ` (${item.court})` : ""}`);
      }
    }
    lines.push("");
  }

  lines.push("## 데이터 파일");
  for (const entry of entries) {
    if (entry.record.kind === "impeachment") {
      lines.push(
        `- [${entry.record.dataFile}](${SITE.origin}/${entry.record.dataFile}): meta(표결 집계·정당별 의석·기준일)와 members(의원 ${entry.data.members.length}명의 정당·지역구·표결·공개 발언)`,
      );
    } else {
      lines.push(
        `- [${entry.record.dataFile}](${SITE.origin}/${entry.record.dataFile}): cases(사건)·rulings(심급별 판결·예정 기일)·sentences(피고인별 선고)·people(인물)·judges(재판부)·meta(기준일·갱신 시각)`,
      );
    }
  }
  lines.push(`- [sitemap.xml](${SITE.origin}/sitemap.xml): 공개 페이지 목록`);
  lines.push("");
  lines.push("## 표기");
  lines.push("- 괄호 안의 형량은 특검 구형입니다. ‘상고심 계류’는 대법원 판단을 기다리는 상태입니다.");
  lines.push("- 사건번호·재판부·형량은 언론 보도와 법원 공고를 대조해 적었고, 보도로 확인되지 않은 항목은 비워 두었습니다.");
  lines.push("- 수치와 목록의 기준일은 각 데이터 파일의 meta.info.asOf(탄핵 표결은 meta.asOf)입니다.");
  lines.push("");
  lines.push("## 인용할 때");
  lines.push(`- 사이트 URL(${SITE.home})과 기준일을 함께 적어 주세요. 이 기록부는 공식 기록이 아니라 보도 대조 정리입니다.`);
  return lines.join("\n") + "\n";
}

// ── 정적 요약 페이지 ────────────────────────────────────────────────────────────

const PAGE_CSS = `
*,*::before,*::after{box-sizing:border-box}
:root{--bg:#EDF0F3;--surface:#fff;--ink:#16202B;--muted:#5A6572;--line:#D3D9E0;--accent:#1E3A5C;
  --f-display:"Gowun Batang","Nanum Myeongjo",serif;--f-body:"IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif;--f-mono:"IBM Plex Mono",ui-monospace,monospace}
@media (prefers-color-scheme: dark){:root{--bg:#0F141A;--surface:#161D25;--ink:#E5EAF0;--muted:#97A3B0;--line:#2A3542;--accent:#9DBCE3}}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--f-body);font-size:15px;line-height:1.65;
  padding:clamp(20px,4vw,36px) 16px 64px;word-break:keep-all;overflow-wrap:anywhere}
.wrap{max-width:920px;margin:0 auto}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
.crumb{font-family:var(--f-mono);font-size:12px;letter-spacing:.06em;color:var(--muted);margin:0 0 14px;text-transform:uppercase}
h1{font-family:var(--f-display);font-size:clamp(26px,5vw,38px);line-height:1.2;margin:0 0 10px}
h2{font-size:19px;margin:38px 0 12px;padding-bottom:6px;border-bottom:2px solid var(--ink)}
h3{font-size:16px;margin:22px 0 8px}
p{margin:0 0 10px}
.lede{color:var(--muted);max-width:64ch}
.meta{font-family:var(--f-mono);font-size:12.5px;color:var(--muted);margin:14px 0 0}
.nav{display:flex;flex-wrap:wrap;gap:8px 14px;font-size:13.5px;margin:18px 0 0;padding:0;list-style:none}
.nav a{display:inline-block}
.nav .here{font-weight:700;color:var(--ink)}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:0 0 8px}
table{width:100%;border-collapse:collapse;font-size:13.5px;background:var(--surface);min-width:560px}
th,td{border:1px solid var(--line);padding:7px 9px;text-align:left;vertical-align:top}
th{color:var(--muted);font-weight:600;white-space:nowrap}
td.num{font-family:var(--f-mono);white-space:nowrap}
ul.plain{margin:0 0 10px;padding-left:20px}
ul.plain li{margin:0 0 5px}
.tag{font-family:var(--f-mono);font-size:12px;color:var(--muted);white-space:nowrap}
footer{margin-top:44px;padding-top:16px;border-top:1px solid var(--line);font-family:var(--f-mono);font-size:12.5px;color:var(--muted)}
footer p{margin:0 0 6px}
`.trim();

function pageShell({ record, headline, bodyHtml, asOf, jsonLd }) {
  const canonical = pageUrl(record);
  const nav = RECORDS.map((item) =>
    item.key === record.key
      ? `<li><span class="here">${esc(item.title)}</span></li>`
      : `<li><a href="${pageHref(item)}">${esc(item.title)}</a></li>`,
  ).join("\n      ");
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(record.pageTitle)} — ${esc(SITE.name)}</title>
<meta name="description" content="${esc(record.description)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:title" content="${esc(record.pageTitle)}">
<meta property="og:description" content="${esc(record.description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(SITE.origin)}/og-image.png?v=2">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=IBM+Plex+Sans+KR:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap">
<script type="application/ld+json">
${JSON.stringify(jsonLd, null, 2)}
</script>
<style>
${PAGE_CSS}
</style>
</head>
<body>
<div class="wrap">
  <p class="crumb"><a href="/">${esc(SITE.name)}</a> / 정적 요약</p>
  <header>
    <h1>${esc(headline)}</h1>
    <p class="lede">${esc(record.lede)}</p>
    <p class="meta">기준일 ${esc(asOf)}</p>
    <ul class="nav">
      ${nav}
    </ul>
  </header>
  <main>
${bodyHtml}
  </main>
  <footer>
    <p><a href="/">앱에서 보기</a> · <a href="/sitemap.xml">sitemap.xml</a> · <a href="/llms.txt">llms.txt</a> · <a href="/${esc(record.dataFile)}">데이터 JSON 내려받기</a></p>
    <p>${esc(SITE.disclaimer)}</p>
  </footer>
</div>
</body>
</html>
`;
}

function trialsBody(record, summary) {
  const { counts } = summary;
  const parts = [];

  parts.push(`    <h2>기록 요약</h2>`);
  parts.push(
    `    <p>사건 ${counts.cases}건 중 확정 ${counts.final}건, 판결 기록 ${counts.rulings}건, 예정 기일 ${counts.pending}건, 등장 인물 ${counts.people}명. 근거: ${esc(summary.basis)}. 이 페이지는 자바스크립트 없이 읽히도록 데이터에서 바로 만든 정적 요약이며, 앱에서는 사건 카드·판결 요지·관계도·형량 비교를 볼 수 있습니다.</p>`,
  );

  parts.push(`    <h2>확정 판결</h2>`);
  parts.push(`    <div class="scroll"><table>
      <thead><tr><th>사건</th><th>피고인</th><th>선고일</th><th>법원</th><th>사건번호</th><th>결과</th></tr></thead>
      <tbody>`);
  for (const item of summary.finalCases) {
    const ruling = item.lastRuling;
    parts.push(
      `        <tr><td>${esc(item.title)}</td><td>${esc(defendantNames(item, 5))}</td><td class="num">${esc(fmtDate(ruling.date))}</td><td>${esc(ruling.court || "—")}</td><td class="num">${esc(ruling.caseNo || "—")}</td><td>${esc(ruling.result || "—")}</td></tr>`,
    );
  }
  parts.push(`      </tbody></table></div>`);

  const notes = summary.finalCases.filter((item) => item.lastRuling.summary);
  if (notes.length) {
    parts.push(`    <h3>확정 판결 요지</h3>`);
    parts.push(`    <ul class="plain">`);
    for (const item of notes) {
      parts.push(`      <li><strong>${esc(item.title)}</strong> — ${esc(cut(item.lastRuling.summary, 260))}</li>`);
    }
    parts.push(`    </ul>`);
  }

  parts.push(`    <h2>사건별 진행 상황</h2>`);
  parts.push(`    <div class="scroll"><table>
      <thead><tr><th>사건</th><th>피고인</th><th>단계</th><th>최근 판결</th><th>다음 일정</th></tr></thead>
      <tbody>`);
  for (const item of summary.cases) {
    const stage = STATUS_LABEL[item.status] || item.status || "—";
    const last = item.lastJudgment ? cut(rulingLine(item.lastJudgment), 70) : "선고 전";
    const next = item.next ? `${fmtDate(item.next.date)} ${cut(item.next.result, 50)}` : "—";
    parts.push(
      `        <tr><td>${esc(item.title)}</td><td>${esc(defendantNames(item))}</td><td class="tag">${esc(stage)}</td><td>${esc(last)}</td><td>${esc(next)}</td></tr>`,
    );
  }
  parts.push(`      </tbody></table></div>`);

  if (summary.schedule.length) {
    parts.push(`    <h2>기준일 이후 일정</h2>`);
    parts.push(`    <ul class="plain">`);
    for (const item of summary.schedule) {
      parts.push(
        `      <li><span class="tag">${esc(fmtDate(item.date))}</span> ${esc(item.caseTitle)} — ${esc(item.result)}${item.court ? ` (${esc(item.court)})` : ""}</li>`,
      );
    }
    parts.push(`    </ul>`);
    parts.push(`    <p class="meta">기준일(${esc(summary.asOf)}) 이후로 잡힌 공판·선고 기일만 싣습니다. 이후 변경된 기일은 앱에 반영됩니다.</p>`);
  }

  if (summary.keyPeople.length) {
    parts.push(`    <h2>주요 인물</h2>`);
    parts.push(`    <ul class="plain">`);
    for (const person of summary.keyPeople) {
      const tail = [person.role, person.statusNote ? cut(person.statusNote, 160) : ""].filter(Boolean).join(" · ");
      parts.push(`      <li>${esc(person.name)} — ${esc(tail || "—")}</li>`);
    }
    parts.push(`    </ul>`);
  }

  parts.push(`    <h2>자료와 표기</h2>`);
  parts.push(
    `    <p>사건번호·재판부·형량은 언론 보도와 법원 공고를 대조해 적었습니다. 괄호 안의 형량은 특검 구형이고, 심급 표기는 1심·2심·3심(상고심)입니다. 보도로 확인되지 않은 항목은 비워 두었습니다.</p>`,
  );
  parts.push(
    `    <p>원본 데이터: <a href="/${esc(record.dataFile)}">${esc(record.dataFile)}</a> (cases·rulings·sentences·people·judges·meta). 사건번호가 확인된 판결문은 <a href="https://portal.scourt.go.kr" target="_blank" rel="noopener">사법정보공개포털</a>에서 열람할 수 있습니다.</p>`,
  );
  return parts.join("\n");
}

function impeachmentBody(record, data) {
  const meta = data.meta || {};
  const votes = meta.votes || {};
  const members = data.members || [];
  const parts = [];

  parts.push(`    <h2>세 번의 표결</h2>`);
  parts.push(`    <div class="scroll"><table>
      <thead><tr><th>표결</th><th>일자</th><th>의안</th><th>재석</th><th>찬성</th><th>반대</th><th>기권</th><th>결과</th></tr></thead>
      <tbody>`);
  for (const [key, label] of [
    ["preliminary", "비상계엄해제 요구안"],
    ["first", "1차 탄핵소추안"],
    ["second", "2차 탄핵소추안"],
  ]) {
    const vote = votes[key];
    if (!vote) continue;
    const num = (value) => (value === null || value === undefined ? "—" : String(value));
    parts.push(
      `        <tr><td>${esc(label)}</td><td class="num">${esc(fmtDate(vote.date))}</td><td>${esc(vote.billTitle || "")}<br><span class="tag">의안 ${esc(vote.billNo || "—")}</span></td><td class="num">${num(vote.present)}</td><td class="num">${num(vote.yes)}</td><td class="num">${num(vote.no)}</td><td class="num">${num(vote.abstain)}</td><td>${esc(vote.result || "")}</td></tr>`,
    );
  }
  parts.push(`      </tbody></table></div>`);
  for (const [key, label] of [
    ["preliminary", "12.4 비상계엄해제 요구안"],
    ["first", "12.7 1차 탄핵소추안"],
    ["second", "12.14 2차 탄핵소추안"],
  ]) {
    const vote = votes[key];
    if (vote && vote.resultNote) parts.push(`    <p><strong>${esc(label)}</strong> — ${esc(vote.resultNote)}</p>`);
  }
  if (meta.rosterNote) parts.push(`    <p class="meta">${esc(meta.rosterNote)}</p>`);

  if (meta.partySeats) {
    parts.push(`    <h2>정당별 의석 (2차 표결 시점)</h2>`);
    parts.push(`    <div class="scroll"><table>
      <thead><tr><th>정당</th><th>의석</th></tr></thead>
      <tbody>`);
    for (const name of IMP_PARTY_ORDER) {
      if (meta.partySeats[name] === undefined) continue;
      parts.push(`        <tr><td>${esc(name)}</td><td class="num">${meta.partySeats[name]}</td></tr>`);
    }
    parts.push(`        <tr><td><strong>합계</strong></td><td class="num"><strong>${meta.partySeatsSum || ""}</strong></td></tr>`);
    parts.push(`      </tbody></table></div>`);
    if (meta.partySeatsBasis) parts.push(`    <p class="meta">${esc(meta.partySeatsBasis)}</p>`);
  }

  parts.push(`    <h2>의원 301명 표결 기록</h2>`);
  parts.push(
    `    <p>12.4는 명패 전자투표로 이름이 남았고, 12.7은 재석 195명에서 개표 없이 폐기됐으며, 12.14는 무기명 비밀투표여서 의원별 실제 표는 공식 기록으로 확인되지 않습니다. 12.14 칸은 공개적으로 밝힌 입장입니다.</p>`,
  );
  parts.push(`    <div class="scroll"><table>
      <thead><tr><th>이름</th><th>정당</th><th>지역구</th><th>12.4 계엄해제</th><th>12.7 1차</th><th>12.14 입장</th></tr></thead>
      <tbody>`);
  const ordered = [...members].sort((a, b) => {
    const pa = IMP_PARTY_ORDER.indexOf(a.party);
    const pb = IMP_PARTY_ORDER.indexOf(b.party);
    return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb) || String(a.constituency).localeCompare(String(b.constituency), "ko");
  });
  for (const member of ordered) {
    parts.push(
      `        <tr><td>${esc(member.name)}</td><td>${esc(member.party)}</td><td>${esc(member.constituency)}</td><td>${esc(IMP_V0_SHORT[member.vote0] || "—")}</td><td>${esc(IMP_V1_SHORT[member.vote1] || "—")}</td><td>${esc(IMP_STANCE_SHORT[member.stance2] || "—")}</td></tr>`,
    );
  }
  parts.push(`      </tbody></table></div>`);

  parts.push(`    <h2>자료와 표기</h2>`);
  parts.push(
    `    <p>근거: ${esc(meta.basis || "")}. 1·2차 표결은 국회 본회의 회의록과 의안정보시스템을 우선하고, 의원별 공개 발언은 보도로 확인된 것만 실었습니다. 무기명 비밀투표인 2차 표결의 의원별 실제 표는 공개되지 않습니다.</p>`,
  );
  parts.push(
    `    <p>원본 데이터: <a href="/${esc(record.dataFile)}">${esc(record.dataFile)}</a> (meta 표결·정당별 의석, members 의원별 표결·공개 발언).</p>`,
  );
  return parts.join("\n");
}

export function buildRecordsPage(entry) {
  const { record } = entry;
  const asOf = record.kind === "impeachment" ? (entry.data.meta && entry.data.meta.asOf) || "" : entry.summary.asOf;
  const body = record.kind === "impeachment" ? impeachmentBody(record, entry.data) : trialsBody(record, entry.summary);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": pageUrl(record),
    name: record.pageTitle,
    description: record.description,
    url: pageUrl(record),
    inLanguage: "ko",
    dateModified: asOf || undefined,
    isPartOf: { "@type": "WebSite", name: SITE.name, url: SITE.home },
    about:
      record.kind === "impeachment"
        ? ["윤석열 탄핵소추", "2024년 12월 비상계엄", "제22대 국회 표결"]
        : ["12·3 비상계엄", "내란 재판", "특별검사 기소 사건"],
    mainEntity:
      record.kind === "impeachment"
        ? {
            "@type": "ItemList",
            numberOfItems: (entry.data.members || []).length,
            name: "22대 국회의원 표결 기록",
          }
        : {
            "@type": "ItemList",
            numberOfItems: entry.summary.finalCases.length,
            name: `${record.title} 확정 판결`,
            itemListElement: entry.summary.finalCases.map((item, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: `${item.title} — ${item.lastRuling.result}`,
            })),
          },
  };

  return pageShell({
    record,
    headline: record.pageTitle,
    bodyHtml: body,
    asOf,
    jsonLd,
  });
}

// ── index.html 안의 <noscript> 요약 ─────────────────────────────────────────────

export function buildStaticSummary(entries) {
  const blocks = [];
  for (const entry of entries) {
    const { record } = entry;
    blocks.push(`    <section>`);
    blocks.push(`      <h3><a href="${pageHref(record)}">${esc(record.title)}</a></h3>`);
    blocks.push(`      <p>${esc(record.lede)}</p>`);
    if (record.kind === "impeachment") {
      const meta = entry.data.meta || {};
      const votes = meta.votes || {};
      blocks.push(`      <p class="seo-meta">의원 ${meta.memberCount || 301}명 · 기준일 ${esc(meta.asOf || "")} · 근거: ${esc(meta.basis || "")}</p>`);
      blocks.push(`      <ul>`);
      for (const [key, label] of [
        ["preliminary", "2024.12.4 비상계엄해제 요구안"],
        ["first", "2024.12.7 1차 탄핵소추안"],
        ["second", "2024.12.14 2차 탄핵소추안"],
      ]) {
        const vote = votes[key];
        if (!vote) continue;
        const tally = vote.yes || vote.no || vote.abstain ? `찬성 ${vote.yes} · 반대 ${vote.no} · 기권 ${vote.abstain}` : `재석 ${vote.present}`;
        blocks.push(`        <li>${esc(label)} — ${esc(vote.result)} (${esc(tally)})</li>`);
      }
      blocks.push(`      </ul>`);
    } else {
      const summary = entry.summary;
      blocks.push(
        `      <p class="seo-meta">사건 ${summary.counts.cases}건 · 판결 ${summary.counts.rulings}건 · 인물 ${summary.counts.people}명 · 기준일 ${esc(summary.asOf)}</p>`,
      );
      blocks.push(`      <ul>`);
      for (const item of summary.finalCases.slice(0, 6)) {
        const ruling = item.lastRuling;
        blocks.push(
          `        <li>${esc(item.title)} — ${esc(defendantNames(item))} — ${esc(ruling.result)} (${esc(fmtDate(ruling.date))}${ruling.court ? `, ${esc(ruling.court)}` : ""})</li>`,
        );
      }
      blocks.push(`      </ul>`);
      if (summary.schedule.length) {
        blocks.push(
          `      <p>기준일 이후 기일 ${summary.schedule.length}건. 가장 가까운 일정: ${esc(fmtDate(summary.schedule[0].date))} ${esc(summary.schedule[0].caseTitle)} — ${esc(cut(summary.schedule[0].result, 80))}</p>`,
        );
      }
    }
    blocks.push(`      <p><a href="${pageHref(record)}">${esc(record.title)} 전체 정리 보기</a></p>`);
    blocks.push(`    </section>`);
  }

  return [
    STATIC_START,
    `<noscript>`,
    `  <section class="seo-static" aria-labelledby="seo-static-title">`,
    `    <h2 id="seo-static-title">기록 요약 — 자바스크립트 없이 읽기</h2>`,
    `    <p>이 사이트는 브라우저에서 데이터를 불러와 화면을 그립니다. 자바스크립트를 켜면 기록부 전환·검색·관계도·형량 비교를 쓸 수 있고, 아래 요약은 주요 판결과 표결만 모은 것입니다. 판결·일정 전체는 기록부별 정적 요약 페이지에 있습니다.</p>`,
    ...blocks,
    `    <p class="seo-meta">전체 페이지 목록: <a href="/sitemap.xml">sitemap.xml</a> · 사이트 요약(LLM용): <a href="/llms.txt">llms.txt</a></p>`,
    `  </section>`,
    `</noscript>`,
    STATIC_END,
  ].join("\n");
}

// index.html 의 마커 사이를 요약으로 바꾼다. 마커가 없으면 실패한다.
export function applyStaticSummary(indexHtml, summaryHtml) {
  const start = indexHtml.indexOf(STATIC_START);
  const end = indexHtml.indexOf(STATIC_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`index.html 에서 SEO 요약 마커(${STATIC_START} … ${STATIC_END})를 찾지 못했습니다`);
  }
  if (indexHtml.indexOf(STATIC_START, start + STATIC_START.length) !== -1) {
    throw new Error(`index.html 에 ${STATIC_START} 마커가 여러 개 있습니다`);
  }
  const before = indexHtml.slice(0, start);
  const after = indexHtml.slice(end + STATIC_END.length);
  return before + summaryHtml + after;
}

// ── 산출물 모으기·쓰기 ─────────────────────────────────────────────────────────

/**
 * 만들어야 할 파일 전체(경로는 public/ 기준 상대 경로)를 만든다. 파일에는 쓰지 않는다.
 * @returns {{path: string, content: string}[]}
 */
export function buildSeoArtifacts({ indexHtml } = {}) {
  const entries = loadAll();
  const files = [
    { path: "sitemap.xml", content: buildSitemap(entries) },
    { path: "llms.txt", content: buildLlmsTxt(entries) },
  ];
  for (const entry of entries) {
    files.push({ path: entry.record.page, content: buildRecordsPage(entry) });
  }
  const source = indexHtml === undefined ? read(INDEX_FILE) : indexHtml;
  files.push({ path: "index.html", content: applyStaticSummary(source, buildStaticSummary(entries)) });
  return files;
}

function writeArtifacts(files) {
  for (const file of files) {
    const target = join(PUBLIC_DIR, file.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.content);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes("--check");
  const files = buildSeoArtifacts();
  if (check) {
    const stale = files.filter((file) => read(join(PUBLIC_DIR, file.path)) !== file.content);
    if (stale.length) {
      console.error(`SEO 산출물이 최신이 아닙니다: ${stale.map((file) => `public/${file.path}`).join(", ")}`);
      console.error("`npm run build:seo` 로 다시 생성하세요.");
      process.exit(1);
    }
    console.log(`SEO 산출물 최신 상태 확인: ${files.map((file) => `public/${file.path}`).join(", ")}`);
  } else {
    writeArtifacts(files);
    console.log(`SEO 산출물 생성: ${files.map((file) => `public/${file.path}`).join(", ")}`);
  }
}
