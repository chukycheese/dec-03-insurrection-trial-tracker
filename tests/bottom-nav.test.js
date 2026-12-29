// 모바일(≤768px) 하단 네비게이션 바 회귀 검증
//   · index.html: 5칸 바(타임라인·사건별·인물·관계도·더보기) + 더보기 시트(재판부·형량비교)
//   · styles.css: 데스크톱 숨김, ≤768px 고정 바·상단 .tabs 숨김·safe-area 여백
//   · app.js: 상단 탭과 같은 switchView 경로, render() 에서의 비활성 동기화
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const publicDir = join(__dirname, "..", "public");
const readPublic = (path) => readFileSync(join(publicDir, path), "utf8");

const html = readPublic("index.html");
const css = readPublic("styles.css");
const app = readPublic("app.js");

const block = (source, startRe, endToken) => {
  const m = source.match(startRe);
  assert.ok(m, `${startRe} 를 찾지 못했습니다`);
  const from = m.index;
  const to = source.indexOf(endToken, from);
  assert.ok(to > from, `${endToken} 를 찾지 못했습니다`);
  return source.slice(from, to + endToken.length);
};

test("index.html: 하단 바에 4개 직접 보기 + 더보기 5칸이 있다", () => {
  const nav = block(html, /<nav id="bottom-nav"/, "</nav>");
  assert.match(nav, /aria-label="보기 전환"/);
  const bar = block(nav, /<div class="bn-bar">/, "</div>");
  const buttons = [...bar.matchAll(/<button\b([^>]*)>/g)].map((m) => m[1]);
  assert.equal(buttons.length, 5, "하단 바는 5칸이어야 합니다");
  const views = buttons.map((attrs) => (attrs.match(/data-view="([^"]+)"/) || [])[1]);
  assert.deepEqual(views, ["timeline", "cases", "people", "graph", undefined]);
  const more = buttons[4];
  assert.match(more, /data-nav-more/);
  assert.match(more, /aria-haspopup="true"/);
  assert.match(more, /aria-expanded="false"/);
  assert.match(more, /aria-controls="bn-sheet"/);
});

test("index.html: 더보기 시트에 재판부·형량비교가 있고 인라인 SVG 아이콘만 쓴다", () => {
  const sheet = block(html, /<div id="bn-sheet"/, "</div>");
  assert.match(sheet, /role="menu"/);
  const sheetViews = [...sheet.matchAll(/data-view="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sheetViews, ["judges", "charts"]);
  const nav = block(html, /<nav id="bottom-nav"/, "</nav>");
  const svgs = nav.match(/<svg\b/g) || [];
  assert.equal(svgs.length, 7, "바 5칸 + 시트 2항목 모두 인라인 SVG 아이콘");
  assert.ok(!/<img\b/.test(nav), "외부 이미지 아이콘을 쓰지 않습니다");
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(nav), "외부 CDN 참조가 없습니다");
});

test("styles.css: 데스크톱 숨김 · ≤768px 고정 바 · 상단 탭 숨김 · safe-area 여백", () => {
  assert.match(css, /\.bottom-nav\{display:none\}/);
  const mq = block(css, /@media \(max-width:768px\)\{\n  \.bottom-nav\{display:block;position:fixed;/, "}\n}");
  assert.match(mq, /left:0;right:0;bottom:0/);
  assert.match(mq, /\.controls \.tabs,\.controls \.tabs\[hidden\]\{display:none\}/);
  assert.match(mq, /body\{padding-bottom:calc\(76px \+ env\(safe-area-inset-bottom,0px\)\)\}/);
  assert.match(css, /\.bn-bar\{[^}]*padding-bottom:env\(safe-area-inset-bottom,0px\)/);
  assert.match(css, /\.tl-today-btn\{bottom:calc\(70px \+ env\(safe-area-inset-bottom,0px\)\)\}/);
});

test("app.js: 하단 바는 상단 탭과 같은 switchView 를 쓰고 render() 에서 동기화한다", () => {
  assert.match(app, /function switchView\(view\)/);
  assert.match(app, /document\.querySelectorAll\("\.tabs button"\)\.forEach\(b=>b\.onclick=\(\)=>switchView\(b\.dataset\.view\)\)/);
  assert.match(app, /syncBottomNav\(\);/);
  assert.match(app, /function syncBottomNav\(\)/);
  assert.match(app, /const BN_MORE=\["judges","charts"\]/);
  // 탄핵 표결처럼 상단 탭 바가 감춰지는 기록부에서는 하단 바도 감춘다.
  assert.match(app, /state\.dataset==="impeachment"/);
  // 비활성(숨김·disabled) 보기를 하단 바·시트에서도 같이 비활성화한다.
  assert.match(app, /const ok=avail\(btn\.dataset\.view\);\s*btn\.hidden=!ok;\s*btn\.disabled=!ok;/);
  // 더보기 active: judges/charts 일 때 더보기 버튼에 aria-current="page"
  assert.match(app, /const moreOn=anyMore&&BN_MORE\.includes\(state\.view\);/);
  // 시트 닫기: 바깥 클릭·Escape
  assert.match(app, /bottomNavOpenMore\(false\)/);
  assert.match(app, /e\.key==="Escape"\|\|e\.key==="Esc"/);
});
