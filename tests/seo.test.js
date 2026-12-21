// SEO/AEO 정적 산출물 테스트
//   npm test  (node --test tests/)
// scripts/seo-build.mjs 가 만든 public/sitemap.xml · public/llms.txt · public/records/*.html 과
// index.html 의 canonical·요약 블록이 데이터와 어긋나지 않는지 확인한다.
// 생성물을 소스와 함께 커밋하는 구조라, 데이터나 스크립트를 고치고 다시 만들지 않으면 여기서 실패한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");

const seo = import("../scripts/seo-build.mjs");

const publicDir = join(__dirname, "..", "public");
const readPublic = (path) => readFileSync(join(publicDir, path), "utf8");
const ORIGIN = "https://dec-03-insurrection-trial-tracker.inkstone.workers.dev";

// 인용 금지 언론사(저장소 규칙). 생성물 어디에도 이름이 남아서는 안 된다.
const EXCLUDED_OUTLETS = ["위키트리", "허프포스트", "인사이트", "뉴데일리", "데일리안", "시사타파뉴스", "민들레"];
const EXCLUDED_DOMAINS = ["wikitree.co.kr", "huffingtonpost.kr", "insight.co.kr", "newdaily.co.kr", "dailian.co.kr", "sstpnews.com", "mindlenews.com"];

const loadJson = (file) => JSON.parse(readPublic(file));

test("index.html: canonical 이 사이트 루트를 가리키고 og:url 과 같다", () => {
  const html = readPublic("index.html");
  const canon = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((match) => match[1]);
  assert.deepEqual(canon, [`${ORIGIN}/`]);
  const ogUrl = html.match(/<meta property="og:url" content="([^"]+)">/);
  assert.ok(ogUrl, "og:url 메타태그가 없습니다");
  assert.equal(ogUrl[1], canon[0]);
});

test("index.html: 검색 로봇 메타와 요약 블록 마커가 한 번씩 있다", () => {
  const html = readPublic("index.html");
  assert.match(html, /<meta name="robots" content="index,follow[^"]*">/);
  assert.equal(html.split("<!-- SEO:STATIC:START -->").length - 1, 1);
  assert.equal(html.split("<!-- SEO:STATIC:END -->").length - 1, 1);
  const start = html.indexOf("<!-- SEO:STATIC:START -->");
  const end = html.indexOf("<!-- SEO:STATIC:END -->");
  const block = html.slice(start, end);
  assert.match(block, /<noscript>/, "요약 블록은 <noscript> 안에 있어야 합니다");
  assert.match(block, /<\/noscript>/);
});

test("index.html: 요약 블록에 네 기록부 제목과 정적 요약 링크가 모두 있다", async () => {
  const { RECORDS } = await seo;
  const html = readPublic("index.html");
  const block = html.slice(html.indexOf("<!-- SEO:STATIC:START -->"), html.indexOf("<!-- SEO:STATIC:END -->"));
  for (const record of RECORDS) {
    assert.ok(block.includes(record.title), `${record.title} 이 요약 블록에 없습니다`);
    assert.ok(block.includes(`href="/${record.route}"`), `${record.route} 링크가 요약 블록에 없습니다`);
  }
});

test("index.html: 푸터의 정적 요약 링크가 실제 생성 파일을 가리킨다", async () => {
  const { RECORDS } = await seo;
  const html = readPublic("index.html");
  for (const record of RECORDS) {
    const link = new RegExp(`<a href="/${record.route}">`);
    assert.match(html, link, `index.html 에 ${record.route} 링크가 없습니다`);
    assert.ok(existsSync(join(publicDir, record.page)), `${record.page} 파일이 없습니다`);
  }
});

// 확장자 없는 공개 주소: 파일은 .html 로 두고, 노출되는 주소는 전부 확장자 없이 하나만 쓴다.
// (Workers 기본 html_handling 이 *.html → 확장자 없음으로 307 을 걸어 정본이 둘로 갈리므로)
test("공개 주소: 기록부 route 는 파일 경로에서 .html 만 뗀 것이고, 문서 어디에도 .html 링크가 없다", async () => {
  const { RECORDS } = await seo;
  for (const record of RECORDS) {
    assert.equal(record.route, record.page.replace(/\.html$/, ""), `${record.key}: route 와 page 가 어긋납니다`);
    assert.ok(!record.route.endsWith(".html"), `${record.key}: route 에 확장자가 남았습니다`);
  }
  // index.html 의 내부 링크·canonical·사이트맵·llms.txt 어디에도 .html 이 남지 않는다.
  for (const file of ["index.html", "sitemap.xml", "llms.txt", ...RECORDS.map((record) => record.page)]) {
    const content = readPublic(file);
    const htmlLinks = [...content.matchAll(/(?:href|content)="([^"]+\.html[^"]*)"/g)].map((match) => match[1]);
    assert.deepEqual(htmlLinks, [], `${file} 에 .html 링크가 남아 있습니다: ${htmlLinks.join(", ")}`);
    assert.ok(!content.includes(".html:") && !content.includes(".html)"), `${file} 에 .html 주소가 남아 있습니다`);
  }
});

test("robots.txt: 검색·AI 크롤러를 열어 두고 sitemap 을 알린다", () => {
  const txt = readPublic("robots.txt");
  assert.match(txt, /^User-agent: \*\nAllow: \//m);
  for (const agent of ["Googlebot", "Yeti", "GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) {
    assert.ok(new RegExp(`User-agent: ${agent}\\nAllow: /`).test(txt), `${agent} 허용 규칙이 없습니다`);
  }
  assert.ok(txt.includes(`Sitemap: ${ORIGIN}/sitemap.xml`), "Sitemap 줄이 없습니다");
});

test("sitemap.xml: 홈과 네 기록부 페이지를 절대 주소로 담는다", async () => {
  const { RECORDS } = await seo;
  const xml = readPublic("sitemap.xml");
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml, /<\/urlset>\n$/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.equal(locs.length, RECORDS.length + 1);
  assert.equal(locs[0], `${ORIGIN}/`);
  for (const record of RECORDS) assert.ok(locs.includes(`${ORIGIN}/${record.route}`), `${record.route} 가 sitemap 에 없습니다`);
  for (const loc of locs) assert.match(loc, /^https:\/\//, `절대 주소가 아닙니다: ${loc}`);
  for (const [, lastmod] of xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) {
    assert.match(lastmod, /^\d{4}-\d{2}-\d{2}$/, `lastmod 형식 오류: ${lastmod}`);
  }
});

test("llms.txt: 사이트 요약·페이지·데이터·표기 정책을 담는다", async () => {
  const { RECORDS } = await seo;
  const txt = readPublic("llms.txt");
  assert.match(txt, /^# 12·3 재판기록부\n/);
  assert.match(txt, /^> .+/m, "한 줄 요약(blockquote)이 없습니다");
  for (const record of RECORDS) {
    assert.ok(txt.includes(`${ORIGIN}/${record.route}`), `${record.route} 링크가 없습니다`);
  }
  assert.ok(txt.includes(`[sitemap.xml](${ORIGIN}/sitemap.xml)`), "sitemap 링크가 없습니다");
  for (const file of ["insurrection-trials-data.json", "impeachment-assembly-data.json", "kim-trials-data.json", "chae-trials-data.json"]) {
    assert.ok(txt.includes(`${ORIGIN}/${file}`), `${file} 데이터 링크가 없습니다`);
  }
  assert.match(txt, /## 표기/);
  assert.match(txt, /## 인용할 때/);
  assert.match(txt, /공식 기록이 아닙니다/);
  // LLM 이 그대로 인용할 핵심 판결이 실제 데이터 값과 함께 있어야 한다.
  const dec03 = loadJson("insurrection-trials-data.json");
  const cho = dec03.rulings["cho-3"];
  assert.ok(cho && txt.includes(cho.result), "조태용 확정 판결 문구가 llms.txt 에 없습니다");
});

test("기록부 정적 페이지: 자기 canonical·제목·데이터 기반 본문을 갖는다", () => {
  const pages = [
    ["records/dec03", "insurrection-trials-data.json", "12·3 내란 재판 판결·형량 정리"],
    ["records/kim", "kim-trials-data.json", "김건희·명태균 특검 재판 판결·형량 정리"],
    ["records/chae", "chae-trials-data.json", "채상병 특검 재판 판결·형량 정리"],
  ];
  for (const [route, file, title] of pages) {
    const page = `${route}.html`;
    const html = readPublic(page);
    const data = loadJson(file);
    // canonical·og:url·JSON-LD url/@id 는 확장자 없는 주소 하나를 가리킨다.
    assert.equal([...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((match) => match[1]).join(), `${ORIGIN}/${route}`, `${page} canonical 이 다릅니다`);
    assert.equal(html.match(/<meta property="og:url" content="([^"]+)">/)?.[1], `${ORIGIN}/${route}`, `${page} og:url 이 다릅니다`);
    const jsonLd = JSON.parse(html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/)[1]);
    assert.equal(jsonLd.url, `${ORIGIN}/${route}`, `${page} JSON-LD url 이 다릅니다`);
    assert.equal(jsonLd["@id"], `${ORIGIN}/${route}`, `${page} JSON-LD @id 가 다릅니다`);
    assert.ok(html.includes(`<title>${title} — 12·3 재판기록부</title>`), `${page} 제목이 다릅니다`);
    assert.equal([...html.matchAll(/<h1>/g)].length, 1, `${page} 에 h1 이 하나가 아닙니다`);
    assert.match(html, /"@type": "CollectionPage"/);
    // 확정 판결 사건은 모두 표에 실린다.
    for (const [id, item] of Object.entries(data.cases)) {
      if (item.status !== "final") continue;
      assert.ok(html.includes(item.title), `${page} 에 확정 사건 ${id}(${item.title})가 없습니다`);
    }
    // 기준일이 페이지에 표시된다.
    assert.ok(html.includes(data.meta.info.asOf), `${page} 에 기준일(${data.meta.info.asOf})이 없습니다`);
  }
});

test("탄핵 표결 정적 페이지: 세 표결 집계와 의원 301명이 모두 실린다", () => {
  const html = readPublic("records/impeachment.html");
  const data = loadJson("impeachment-assembly-data.json");
  const { second, first, preliminary } = data.meta.votes;
  assert.ok(html.includes(String(second.yes)) && html.includes(String(second.no)), "2차 표결 찬반 수치가 없습니다");
  assert.ok(html.includes(String(first.present)), "1차 표결 재석 수치가 없습니다");
  assert.ok(html.includes(String(preliminary.yes)), "12.4 계엄해제 찬성 수치가 없습니다");
  assert.equal(data.members.length, 301);
  for (const member of data.members) {
    assert.ok(html.includes(`<td>${member.name}</td>`), `의원 ${member.name} 이 표에 없습니다`);
  }
});

test("생성물 최신 상태: 커밋된 파일이 스크립트 출력과 같다", async () => {
  const { buildSeoArtifacts } = await seo;
  const stale = buildSeoArtifacts().filter((file) => readPublic(file.path) !== file.content);
  assert.deepEqual(
    stale.map((file) => file.path),
    [],
    "SEO 산출물이 최신이 아닙니다 — `npm run build:seo` 로 다시 생성하세요",
  );
});

test("생성물에는 인용 금지 언론사 이름·도메인이 남지 않는다", async () => {
  const { buildSeoArtifacts } = await seo;
  // '판결 결과 인사이트' 는 사이트의 UI 라벨이라 그대로 둔다(매체 인사이트와 다름). 검사 전에 걷어낸다.
  const stripUiLabel = (text) => text.replaceAll("판결 결과 인사이트", "");
  for (const file of buildSeoArtifacts()) {
    const content = stripUiLabel(file.content);
    for (const outlet of EXCLUDED_OUTLETS) {
      assert.ok(!content.includes(outlet), `${file.path} 에 인용 금지 언론사(${outlet})가 있습니다`);
    }
    for (const domain of EXCLUDED_DOMAINS) {
      assert.ok(!content.includes(domain), `${file.path} 에 인용 금지 도메인(${domain})가 있습니다`);
    }
  }
});

test("기록부 제목·설명 문구가 앱(app.js)과 어긋나지 않는다", async () => {
  const { RECORDS } = await seo;
  const app = readPublic("app.js");
  for (const record of RECORDS) {
    assert.ok(app.includes(record.title), `app.js 에 ${record.title} 이 없습니다`);
    assert.ok(app.includes(record.lede), `app.js 의 설명 문구와 ${record.key} lede 가 다릅니다`);
  }
});

test("_headers: 보안 헤더와 정적 자산 캐시 규칙이 설정되어 있다", () => {
  assert.ok(existsSync(join(publicDir, "_headers")), "public/_headers 파일이 없습니다");
  const headers = readPublic("_headers");
  assert.match(headers, /^\/\*\n/m, "전역 /* 경로 블록이 없습니다");
  for (const required of [
    "X-Content-Type-Options: nosniff",
    "Referrer-Policy: strict-origin-when-cross-origin",
    "X-Frame-Options: DENY",
    "Permissions-Policy:",
    "Cache-Control:",
  ]) {
    assert.ok(headers.includes(required), `_headers 에 ${required} 헤더가 없습니다`);
  }
  assert.match(headers, /^\/assets\/photos\/\*/m, "WebP 인물 사진 캐시 규칙이 없습니다");
  assert.match(headers, /^\/\*\.json/m, "JSON 데이터 캐시 규칙이 없습니다");
});

test("index.html 마크업·JSON-LD·탭 ARIA 회귀 검증", () => {
  const html = readPublic("index.html");
  assert.ok(!html.includes("claude:viewport-fit-sides"), "임시 claude:viewport-fit-sides 메타가 남아 있습니다");
  assert.match(html, /<\/body>\s*<\/html>\s*$/, "</html> 앞에 닫는 </body> 태그가 없습니다");

  const jsonLd = JSON.parse(html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/)[1]);
  assert.equal(jsonLd["@type"], "WebSite", 'JSON-LD "@type" 은 "WebSite" 여야 합니다');

  const tabsMatch = html.match(/<div class="tabs"([^>]*)>([\s\S]*?)<\/div>/);
  assert.ok(tabsMatch, ".tabs 요소가 없습니다");
  assert.match(tabsMatch[1], /role="tablist"/);
  assert.match(tabsMatch[1], /aria-label="[^"]+"/);

  const tabButtons = [...tabsMatch[2].matchAll(/<button\b([^>]*)>/g)].map((m) => m[1]);
  assert.equal(tabButtons.length, 6, "탭 버튼 6개가 모두 있어야 합니다");
  for (const attrs of tabButtons) {
    assert.match(attrs, /role="tab"/);
    assert.match(attrs, /aria-selected="(?:true|false)"/);
    const ctrl = attrs.match(/aria-controls="([^"]+)"/);
    assert.ok(ctrl, `탭 버튼에 aria-controls 가 없습니다: ${attrs}`);
    assert.ok(html.includes(`id="${ctrl[1]}"`), `aria-controls="${ctrl[1]}" 대상 요소가 index.html 에 없습니다`);
  }

  const app = readPublic("app.js");
  for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
    assert.ok(app.includes(`"${key}"`), `app.js 탭 키보드 내비게이션에 ${key} 처리가 없습니다`);
  }
});
