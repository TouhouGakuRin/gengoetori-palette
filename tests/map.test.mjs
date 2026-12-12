/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 调式地图：60 个节点的布局与标签避让 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { test } from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "src", "js");
const FILES = ["00-core-pitch.js", "01-core-scales.js", "02-core-chords.js", "03-core-theory.js", "06-ui-registry.js", "30-render-map.js"];
const code = FILES.map(f => readFileSync(join(src, f), "utf8")).join("\n");
// distance() 会顺着 chordOf() 读到界面的和弦设置，这里给一份最小 state 顶住
const ML = new Function("state", code + "\nreturn {layoutMap, mapSVG, mapMDS, mapClamp, mapState, getCachedMapLayout, setMapColorMode, getMapColorMode, findMapPath, setMapPath, mapNodeColor, bindMapGestures, MODES, MAP_ABBR, MAP_PAD, MAP_FAM, MAP_FAM_LIGHT, MAP_FAM_THEMES, MAP_VIEW, MAP_ZOOM_MIN};")(
  { voicing: "7", oct: 0, inv: 0, spread: "close" });

// 从 mapSVG 的标记里把每个节点的圆与标签盒挖出来（世界坐标）
function readNodes(markup, k){
  const out = [];
  const re = /<g class="node[^"]*" data-id="([^"]+)" transform="translate\(([-\d.]+),([-\d.]+)\) scale\(([\d.]+)\)"[^>]*>[\s\S]*?<text x="([-\d.]+)" y="([-\d.]+)">([^<]*)<\/text>/g;
  let m;
  while((m = re.exec(markup))){
    const [, id, tx, ty, sc, lx, ly, label] = m;
    const K = +sc;
    const w = (label.length * 5.4 + 6) * K, h = 12 * K;
    out.push({
      id,
      x: +tx, y: +ty,
      r: 6 * K,                            // 节点圆半径（世界单位）
      box: { x: +tx + +lx * K, y: +ty + +ly * K - h / 2, w, h },
    });
  }
  return out;
}

const hitBox = (a, b) =>
  Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2) > 0.5 &&
  Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2) > 0.5;

test("60 个调式都排进画布，坐标是有限数", () => {
  const L = ML.layoutMap(ML.MODES);
  assert.equal(L.nodes.length, ML.MODES.length);
  assert.ok(L.nodes.length >= 60, "应该至少 60 个节点，实际 " + L.nodes.length);
  for(const n of L.nodes){
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), n.id + " 坐标不是有限数");
    assert.ok(n.x >= 0 && n.x <= L.W, n.id + " 跑出画布 x=" + n.x);
    assert.ok(n.y >= 0 && n.y <= L.H, n.id + " 跑出画布 y=" + n.y);
  }
});

test("节点之间至少隔开 30（挤在一起的两对会被推开）", () => {
  const L = ML.layoutMap(ML.MODES);
  let min = Infinity, pair = "";
  for(let i = 0; i < L.nodes.length; i++){
    for(let j = i + 1; j < L.nodes.length; j++){
      const d = Math.hypot(L.nodes[i].x - L.nodes[j].x, L.nodes[i].y - L.nodes[j].y);
      if(d < min){ min = d; pair = L.nodes[i].id + "×" + L.nodes[j].id; }
    }
  }
  assert.ok(min >= 29.5, `最近的两个节点只隔 ${min.toFixed(1)}（${pair}）`);
});

test("标签在常用缩放级下都不重叠、也不压住任何节点圆", () => {
  const L = ML.layoutMap(ML.MODES);
  for(const zoom of [0.65, 0.8, 1, 1.5, 2.2, 3.4]){
    const k = 1 / zoom;
    const markup = ML.mapSVG(L, { sel: L.nodes[0].id, k });
    const nodes = readNodes(markup, k);
    assert.equal(nodes.length, L.nodes.length, `zoom ${zoom} 下标签数量不对（解析到 ${nodes.length}）`);
    for(let i = 0; i < nodes.length; i++){
      for(let j = i + 1; j < nodes.length; j++){
        assert.equal(hitBox(nodes[i].box, nodes[j].box), false,
          `zoom ${zoom}：${nodes[i].id} 与 ${nodes[j].id} 的标签叠在一起`);
      }
      for(const other of nodes){
        const c = { x: other.x, y: other.y, w: other.r * 2, h: other.r * 2 };
        assert.equal(hitBox(nodes[i].box, c), false,
          `zoom ${zoom}：${nodes[i].id} 的标签压住了 ${other.id} 的节点圆`);
      }
    }
  }
});

test("选中节点的标签优先拿到默认位（正下方）且绘制在最顶层", () => {
  const L = ML.layoutMap(ML.MODES);
  const selId = L.nodes[0].id;
  const markup = ML.mapSVG(L, { sel: selId, k: 1 });
  const nodes = readNodes(markup, 1);
  assert.equal(nodes.length, L.nodes.length);
  assert.ok(nodes.every(n => n.box.w > 0 && n.box.h > 0));
  // 选中节点被绘制在最后一个（最高点击命中层级）
  assert.equal(nodes[nodes.length - 1].id, selId, "选中节点应在最后渲染置顶");
  // 验证选中节点的文本拿到默认位 (0, 19)
  const reSel = new RegExp(`<g class="node sel" data-id="${selId}"[^>]*>[\\s\\S]*?<text x="([-\\d.]+)" y="([-\\d.]+)">`);
  const m = markup.match(reSel);
  assert.ok(m, "应存在选中的节点标记");
  assert.equal(+m[1], 0, "选中节点标签应水平居中 x=0");
  assert.equal(+m[2], 19, "选中节点标签应拿到默认正下方位 y=19");
});

test("mapClamp 在 zoom=0.65（视口宽于画布）时不反转上下界，而是居中", () => {
  const L = ML.layoutMap(ML.MODES);
  ML.mapState.pos = L;
  ML.mapState.zoom = ML.MAP_ZOOM_MIN;
  ML.mapState.cx = 0;
  ML.mapState.cy = 0;
  ML.mapClamp();
  if (L.W <= ML.MAP_VIEW.w / ML.MAP_ZOOM_MIN) {
    assert.equal(ML.mapState.cx, L.W / 2, "画布窄于视口时 cx 应居中在 L.W / 2");
  }
  assert.ok(Number.isFinite(ML.mapState.cx) && Number.isFinite(ML.mapState.cy));
});

test("距离环与向量标签使用内联 style font-size 抵消缩放，且支持浅色高对比配色", () => {
  const L = ML.layoutMap(ML.MODES);
  const m2 = ML.mapSVG(L, { sel: "ion", k: 0.5, light: true });
  assert.ok(m2.includes('class="ringlab" style="font-size:5.00px"'), "ringlab 应使用内联 style font-size");
  assert.ok(m2.includes('class="veclab" style="font-size:5.00px"'), "veclab 应使用内联 style font-size");
  assert.ok(m2.includes(ML.MAP_FAM_LIGHT.church), "浅色模式应使用高对比 MAP_FAM_LIGHT 配色");
});

test("mapMDS 对单节点不除零，getCachedMapLayout 缓存命中", () => {
  const single = ML.mapMDS([[0]]);
  assert.deepEqual(single, { x: [0], y: [0] });
  const a = ML.getCachedMapLayout(ML.MODES);
  const b = ML.getCachedMapLayout(ML.MODES);
  assert.equal(a, b, "同一 voicing 应复用缓存布局不重算 SMACOF");
});

test("3 维色彩编码模式（family / brightness / tension）与 4 套主题（dark / slate / carbon / light）", () => {
  const L = ML.layoutMap(ML.MODES);
  assert.equal(ML.getMapColorMode(), "family", "默认应为 family 配色模式");
  assert.equal(ML.setMapColorMode("brightness"), "brightness");
  assert.equal(ML.getMapColorMode(), "brightness");
  assert.equal(ML.setMapColorMode("invalid-mode"), "brightness", "非法模式名不得覆写状态");
  assert.equal(ML.setMapColorMode("tension"), "tension");
  assert.equal(ML.setMapColorMode("family"), "family");

  const lyd = L.nodes.find(n => n.id === "lyd");
  const loc = L.nodes.find(n => n.id === "loc");
  const penG = L.nodes.find(n => n.id === "penG");
  const chrom = L.nodes.find(n => n.id === "chrom");

  for (const theme of ["dark", "slate", "carbon", "light"]) {
    for (const colorMode of ["family", "brightness", "tension"]) {
      const svg = ML.mapSVG(L, { sel: "ion", k: 1, theme, colorMode });
      assert.ok(!svg.includes("undefined") && !svg.includes("NaN"), `${theme}/${colorMode} 不得产出 undefined/NaN`);
      const cLyd = ML.mapNodeColor(lyd, L, colorMode, theme);
      const cLoc = ML.mapNodeColor(loc, L, colorMode, theme);
      assert.match(cLyd, /^#[0-9a-f]{6}$/i, `${theme}/${colorMode} 应产出合法十六进制色值`);
      if (colorMode === "brightness") {
        assert.notEqual(cLyd, cLoc, `${theme} 亮度模式下 Lydian 与 Locrian 颜色必须不同`);
      }
      if (colorMode === "tension") {
        const cPen = ML.mapNodeColor(penG, L, colorMode, theme);
        const cChr = ML.mapNodeColor(chrom, L, colorMode, theme);
        assert.notEqual(cPen, cChr, `${theme} 张力模式下五声(0三全音)与半音阶(6三全音)颜色必须不同`);
      }
    }
  }
  // 4 套主题在 family 模式下应各自具备区分度
  const churchColors = new Set(["dark", "slate", "carbon", "light"].map(t => ML.MAP_FAM_THEMES[t].church));
  assert.equal(churchColors.size, 4, "4 套主题的教会调式主色应各具区分度");
});

test("findMapPath 最短半音演进路径与 setMapPath 地图高亮", () => {
  const L = ML.layoutMap(ML.MODES);
  const byId = Object.fromEntries(L.nodes.map((n, i) => [n.id, i]));

  const p1 = ML.findMapPath("lyd", "loc", { layout: L });
  assert.equal(p1[0], "lyd");
  assert.equal(p1[p1.length - 1], "loc");
  assert.ok(p1.length >= 3, "Lydian 到 Locrian 应经过中间调式逐步演进");
  for (let i = 0; i < p1.length - 1; i++) {
    const d = L.D[byId[p1[i]]][byId[p1[i + 1]]];
    assert.ok(d <= 4, `路径相邻边 ${p1[i]}->${p1[i + 1]} 距离 ${d} 应 <= 4`);
  }

  // 任意跨家族起止均可连通
  for (const [a, b] of [["ion", "phr"], ["ion", "chrom"], ["penG", "sloc"]]) {
    const p = ML.findMapPath(a, b, { layout: L });
    assert.equal(p[0], a);
    assert.equal(p[p.length - 1], b);
    assert.ok(p.length >= 2);
  }
  assert.deepEqual(ML.findMapPath("ion", "ion", { layout: L }), ["ion"]);
  assert.deepEqual(ML.findMapPath("ion", "nonexistent", { layout: L }), []);

  // setMapPath 高亮渲染：连线、箭头与步序徽章
  const saved = ML.setMapPath(p1);
  assert.deepEqual(saved, p1);
  const svg = ML.mapSVG(L, { sel: "lyd", k: 1 });
  assert.ok(svg.includes('class="map-path"'), "应渲染路径高亮图层");
  assert.equal((svg.match(/class="path-edge"/g) || []).length, p1.length - 1, "路径连线数 = 节点数 - 1");
  assert.equal((svg.match(/class="path-arrow"/g) || []).length, p1.length - 1, "路径箭头数 = 节点数 - 1");
  assert.equal((svg.match(/class="path-step"/g) || []).length, p1.length, "每个路径节点应带步序序号");
  assert.ok(svg.includes(`data-step="1"`) && svg.includes(`data-step="${p1.length}"`), "步序序号应从 1 连续至终点");

  // 清空路径
  ML.setMapPath([]);
  const svgClean = ML.mapSVG(L, { sel: "lyd", k: 1 });
  assert.ok(!svgClean.includes('class="map-path"'), "清空路径后不应再渲染路径层");
});

test("地图节点键盘无障碍：tabindex、role、aria-label 与 Enter/Space 选择", () => {
  const L = ML.layoutMap(ML.MODES);
  const svg = ML.mapSVG(L, { sel: "dor", k: 1 });
  const nodeTags = [...svg.matchAll(/<g class="node[^"]*"[^>]*>/g)].map(m => m[0]);
  assert.equal(nodeTags.length, L.nodes.length, "全部 60 个节点都应匹配");
  for (const tag of nodeTags) {
    assert.ok(tag.includes('tabindex="0"'), "节点缺少 tabindex=0");
    assert.ok(tag.includes('role="button"'), "节点缺少 role=button");
    assert.ok(/aria-label="[^"]+"/.test(tag), "节点缺少 aria-label");
  }
  const dorTag = nodeTags.find(t => t.includes('data-id="dor"'));
  assert.ok(dorTag && dorTag.includes('aria-pressed="true"'), "选中节点应标 aria-pressed=true");

  // 验证 bindMapGestures 的 Enter / Space 键盘委派
  const listeners = {};
  const fakeSvg = {
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    classList: { add() {}, remove() {} },
  };
  const switched = [];
  const harness = new Function(
    "state", "$", "switchMode",
    code + "\nreturn {mapState, bindMapGestures};"
  )({ voicing: "7" }, sel => (sel === "#map" ? fakeSvg : null), id => switched.push(id));
  harness.bindMapGestures();
  assert.equal(typeof listeners.keydown, "function", "应绑定 keydown 键盘事件");

  const nodeEl = { dataset: { id: "lyd" }, closest: () => nodeEl };
  let prevented = 0;
  listeners.keydown({ key: "Enter", target: nodeEl, preventDefault: () => { prevented++; } });
  listeners.keydown({ key: " ", target: nodeEl, preventDefault: () => { prevented++; } });
  listeners.keydown({ key: "Escape", target: nodeEl, preventDefault: () => { prevented++; } });
  assert.deepEqual(switched, ["lyd", "lyd"], "Enter 与 Space 均应触发 switchMode");
  assert.equal(prevented, 2, "Enter 与 Space 均应 preventDefault，Escape 不触发");
});
