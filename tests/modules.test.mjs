/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 模块外壳的一致性检查：导航按钮、模块清单、目标区块与 stage/deck 路由行为
// 跑法：node tests/modules.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "..", "src", "shell.html"), "utf8");
const modJs = readFileSync(join(here, "..", "src", "js", "06-ui-modules.js"), "utf8");
const regJs = readFileSync(join(here, "..", "src", "js", "06-ui-registry.js"), "utf8");

const declared = [...modJs.matchAll(/\{ id:\s*"([a-z]+)",\s*label:/g)].map(m => m[1]);
const targets = [...modJs.matchAll(/targets:\s*\[([^\]]*)\]/g)]
  .flatMap(m => [...m[1].matchAll(/"([A-Za-z]+)"/g)].map(x => x[1]));
const navs = [...html.matchAll(/data-mod="([a-z]+)"/g)].map(m => m[1]);
const isV2Shell = navs.includes("stage");

test("模块清单包含 6 大主视图（含 stage）且 id 不重复", () => {
  assert.deepEqual(declared, ["scale", "compare", "morph", "map", "quiz", "stage"]);
  assert.equal(new Set(declared).size, declared.length, "id 有重复");
});

test("导航按钮与模块清单在 shell.html 中一致", () => {
  if(isV2Shell){
    assert.ok(navs.length >= 6, "导航按钮太少: " + navs.length);
    for(const n of navs) assert.ok(declared.includes(n), "导航按钮没有对应模块: " + n);
    for(const id of declared) assert.ok(navs.includes(id), "模块没有入口: " + id);
  } else {
    // 并行构建窗口：shell.html 尚未切换至 v2 时仍校验既有核心导航存在
    for(const id of ["scale", "compare", "morph", "map", "quiz"]){
      assert.ok(navs.includes(id), "缺少基础导航按钮: " + id);
    }
  }
});

test("目标区块存在于 shell.html 且落在 main.detail 内", () => {
  const a = html.indexOf('<main class="detail">');
  const b = html.indexOf("</main>");
  assert.ok(a > 0 && b > a, "找不到 main.detail");
  const checkTargets = isV2Shell ? targets : targets.filter(t => t !== "secStage");
  assert.ok(checkTargets.length >= 4, "目标区块太少: " + checkTargets.length);
  for(const t of checkTargets){
    const i = html.indexOf('id="' + t + '"');
    assert.ok(i > a && i < b, "区块不在 detail 内: " + t);
  }
});

test("视图切换样式与默认视图都在，UI_ORDER 顺序正确", () => {
  assert.ok(/<body[^>]*data-view="scale"/.test(html), "body 少了默认视图");
  assert.ok(html.includes(".detail>section.on") || html.includes(".detail > section.on"), "缺 .detail>section.on 规则");
  assert.ok(/id:\s*"scale"[^}]*targets:\s*\[\]/.test(modJs), "scale 不该有 targets");
  assert.ok(regJs.indexOf('"selects"') < regJs.indexOf('"compare"'), "selects 应排在 compare 之前");
  assert.ok(regJs.includes('"stage"'), "UI_ORDER 应包含 stage");
});

test("stage 路由进入自动折叠左侧栏、离开调用 allLiveNotesOff 并恢复 libCollapsed；兼容 showModule('deck')", () => {
  const mkCls = () => {
    const set = new Set();
    return {
      add: c => set.add(c),
      remove: c => set.delete(c),
      toggle: (c, f) => (f === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (f ? set.add(c) : set.delete(c))),
      contains: c => set.has(c),
    };
  };
  const lib = { classList: mkCls() };
  const dock = { classList: mkCls() };
  const secStage = { classList: mkCls() };
  const bodyAttrs = {};
  const els = { libPanel: lib, deckDock: dock, secStage };
  let liveOffCalls = 0;
  let stageRenders = 0;
  let deckExpandCalls = 0;
  const timers = [];

  const env = new Function(
    "document", "window", "localStorage", "setTimeout", "clearTimeout",
    "state", "allLiveNotesOff", "renderPianoStage", "deckExpand",
    modJs + "\nreturn { MODULES, showModule, savedModule };"
  )(
    {
      body: { setAttribute(k, v){ bodyAttrs[k] = v; } },
      getElementById: id => els[id] || null,
      querySelectorAll: () => [],
    },
    { scrollTo(){} },
    { getItem: () => null, setItem(){} },
    fn => { timers.push(fn); return timers.length; },
    () => {},
    { libCollapsed: false },
    () => { liveOffCalls++; },
    () => { stageRenders++; },
    open => { if(open) deckExpandCalls++; }
  );

  // 进入 stage：自动折叠 libPanel 并触发 renderPianoStage
  env.showModule("stage");
  assert.equal(bodyAttrs["data-view"], "stage");
  assert.equal(secStage.classList.contains("on"), true);
  timers.forEach(fn => fn());
  assert.equal(lib.classList.contains("is-collapsed"), true, "进入 stage 应自动折叠左侧栏");
  assert.equal(stageRenders, 1, "进入 stage 应调用 renderPianoStage");

  // 离开 stage：调用 allLiveNotesOff 并恢复 state.libCollapsed (false)
  env.showModule("scale");
  assert.equal(liveOffCalls, 1, "离开 stage 应调用 allLiveNotesOff()");
  assert.equal(lib.classList.contains("is-collapsed"), false, "离开 stage 应恢复 state.libCollapsed");

  // 兼容旧 showModule("deck")：触发展开 #deckDock
  env.showModule("deck");
  assert.equal(deckExpandCalls, 1, 'showModule("deck") 应调用 deckExpand(true)');
});

test("stage 离开时若 stagePinned 为真，仍会同步刷新底部常驻演奏台并恢复侧栏状态", () => {
  const mkCls = () => {
    const set = new Set();
    return {
      add: c => set.add(c),
      remove: c => set.delete(c),
      toggle: (c, f) => (f === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (f ? set.add(c) : set.delete(c))),
      contains: c => set.has(c),
    };
  };
  const lib = { classList: mkCls() };
  const secStage = { classList: mkCls() };
  let stageOffCalls = 0;
  let stageRenders = 0;
  const timers = [];

  const env = new Function(
    "document", "window", "localStorage", "setTimeout", "clearTimeout",
    "state", "stageAllNotesOff", "renderPianoStage",
    modJs + "\nreturn { showModule };"
  )(
    {
      body: { setAttribute(){} },
      getElementById: id => ({ libPanel: lib, secStage }[id] || null),
      querySelectorAll: () => [],
    },
    { scrollTo(){} },
    { getItem: () => null, setItem(){} },
    fn => { timers.push(fn); return timers.length; },
    () => {},
    { libCollapsed: true, stagePinned: true },
    () => { stageOffCalls++; },
    () => { stageRenders++; }
  );

  env.showModule("stage");
  timers.forEach(fn => fn());
  assert.equal(stageRenders, 1);

  env.showModule("scale");
  assert.equal(stageOffCalls, 1, "离开 stage 应调用 stageAllNotesOff");
  assert.equal(lib.classList.contains("is-collapsed"), true, "离开 stage 应恢复 state.libCollapsed=true");
  assert.equal(stageRenders, 2, "stagePinned=true 离开 stage 后应刷新底部常驻演奏台");
});
