/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · 图标库、可拖调数值控件与双向乐器可视化单测
// 跑法：node --test tests/instruments.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const jsDir = join(here, "..", "src", "js");

const FILES = [
  "00-core-pitch.js",
  "01-core-scales.js",
  "02-core-chords.js",
  "03-core-theory.js",
  "06b-ui-icons.js",
  "35-ui-instruments.js",
];

const stateStub = { accPref: "flat" };

function loadModules() {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {MODES,TONICS,IONIAN,spell,charNotes,identifyChord,ICONS,icon,bindScrubNumber," +
      "GUITAR_STANDARD_TUNING,GUITAR_STRING_NAMES,GUITAR_FRET_COUNT,GUITAR_INLAY_FRETS," +
      "buildInstrumentModel,buildPianoLayout,buildGuitarMatrix,renderInstrumentStrip," +
      "highlightInstrumentMidi,highlightMidi,setInstrumentLiveMidis,bindStaffInstrumentBridge};"
  );
  return factory(stateStub);
}

const M = loadModules();

// 轻量事件目标与最小 DOM 桩（零外部依赖，支持事件派发、classList、dataset、querySelectorAll）
function createMockElement(tag = "div", attrs = {}) {
  const listeners = new Map();
  const classes = new Set((attrs.class || "").split(/\s+/).filter(Boolean));
  const dataset = Object.assign({}, attrs.dataset || {});
  const attrMap = new Map(Object.entries(attrs.attrs || {}));
  let inner = "";
  let nodes = [];

  const el = {
    tagName: tag.toUpperCase(),
    value: attrs.value != null ? String(attrs.value) : "",
    min: attrs.min != null ? String(attrs.min) : "",
    max: attrs.max != null ? String(attrs.max) : "",
    step: attrs.step != null ? String(attrs.step) : "",
    style: {},
    dataset,
    isConnected: true,
    classList: {
      add(...cs) { cs.forEach(c => classes.add(c)); },
      remove(...cs) { cs.forEach(c => classes.delete(c)); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) { classes.delete(c); return false; }
          classes.add(c); return true;
        }
        if (force) classes.add(c); else classes.delete(c);
        return !!force;
      },
      contains(c) { return classes.has(c); },
    },
    get innerHTML() { return inner; },
    set innerHTML(val) {
      inner = String(val);
      nodes = parseInteractiveNodes(inner);
    },
    setAttribute(k, v) { attrMap.set(k, String(v)); },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    removeAttribute(k) { attrMap.delete(k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    dispatchEvent(ev) {
      const e = typeof ev === "string" ? { type: ev } : ev;
      const set = listeners.get(e.type);
      if (set) {
        for (const fn of Array.from(set)) fn(e);
      }
      return true;
    },
    closest(sel) {
      if (matchesSimple(el, sel)) return el;
      return null;
    },
    querySelectorAll(sel) {
      return nodes.filter(n => matchesSimple(n, sel));
    },
    querySelector(sel) {
      return nodes.find(n => matchesSimple(n, sel)) || null;
    },
    blur() { el._blurred = true; },
    _getParsedNodes() { return nodes; },
    _listenerCount(type) { return listeners.has(type) ? listeners.get(type).size : 0; },
  };
  return el;
}

function matchesSimple(el, sel) {
  const parts = String(sel).split(",").map(s => s.trim()).filter(Boolean);
  return parts.some(part => {
    const classMatches = [...part.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map(m => m[1]);
    for (const c of classMatches) {
      if (!el.classList.contains(c)) return false;
    }
    const attrMatches = [...part.matchAll(/\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g)];
    for (const [, name, expected] of attrMatches) {
      const key = name.startsWith("data-") ? name.slice(5) : name;
      const val = name.startsWith("data-") ? el.dataset[key] : el.getAttribute(name);
      if (val == null || val === "") return false;
      if (expected !== undefined && String(val) !== expected) return false;
    }
    return classMatches.length > 0 || attrMatches.length > 0;
  });
}

// 解析渲染出的带 data-midi 或 data-gi 的元素，用于交互与高亮断言
function parseInteractiveNodes(html) {
  const out = [];
  const re = /<(div|g)\s+([^>]*?(?:data-midi|data-gi)="[^"]*"[^>]*)>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const tag = m[1];
    const rawAttrs = m[2];
    const clsM = rawAttrs.match(/\bclass="([^"]*)"/);
    const dataset = {};
    for (const dm of rawAttrs.matchAll(/\bdata-([a-zA-Z0-9_-]+)="([^"]*)"/g)) {
      dataset[dm[1]] = dm[2];
    }
    out.push(createMockElement(tag, { class: clsM ? clsM[1] : "", dataset }));
  }
  return out;
}

const REQUIRED_ICONS = [
  "play", "pause", "stop", "loop", "metronome",
  "piano", "guitar", "strip", "scale", "compare",
  "morph", "map", "quiz", "stage", "deck",
  "midi", "export", "settings", "sun", "moon",
  "plus", "close", "trash", "lock", "unlock",
  "fix", "up", "down", "volume", "volume-mute", "pin", "keyboard",
  "link", "backup", "info", "search", "check",
  "warning", "chevron-right", "capture", "sliders",
];

// Unicode 表情与装饰象形符检测（允许合法乐理符号 ♯ ♭ ♮ ° ø 与常规中文/ASCII）
const EMOJI_OR_PICTO_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u25B6\u25A0\u2726\uFE0F]/u;

test("图标库：41 个必需图标（含 volume-mute / pin）齐全、合法 SVG、零 emoji", () => {
  for (const name of REQUIRED_ICONS) {
    assert.ok(M.ICONS[name], `缺少图标: ${name}`);
    const svg = M.icon(name, "sm");
    assert.ok(svg.startsWith('<svg class="ico sm"'), `${name} 应以 <svg class="ico sm" 开头`);
    assert.ok(svg.endsWith("</svg>"), `${name} 应以 </svg> 结尾`);
    assert.ok(svg.includes('viewBox="0 0 16 16"'), `${name} 缺少 viewBox`);
    assert.ok(svg.includes('fill="none"'), `${name} 缺少 fill="none"`);
    assert.ok(svg.includes('stroke="currentColor"'), `${name} 缺少 stroke="currentColor"`);
    assert.ok(svg.includes('stroke-width="1.5"'), `${name} 缺少 stroke-width="1.5"`);
    assert.ok(svg.includes('stroke-linecap="round"'), `${name} 缺少 stroke-linecap="round"`);
    assert.ok(svg.includes('stroke-linejoin="round"'), `${name} 缺少 stroke-linejoin="round"`);
    assert.ok(svg.includes('aria-hidden="true"'), `${name} 缺少 aria-hidden="true"`);
    assert.ok(svg.includes('focusable="false"'), `${name} 缺少 focusable="false"`);
    assert.equal(EMOJI_OR_PICTO_RE.test(svg), false, `${name} 含非法 emoji/象形符`);
  }

  // 未知图标安全返回空串；自定义类名做属性转义
  assert.equal(M.icon("nonexistent-icon"), "");
  const escaped = M.icon("play", 'x" onclick="alert(1)');
  assert.ok(!escaped.includes('onclick="alert(1)"'));

  // 源码级零 emoji 红线检查
  const srcIcons = readFileSync(join(jsDir, "06b-ui-icons.js"), "utf8");
  const srcInst = readFileSync(join(jsDir, "35-ui-instruments.js"), "utf8");
  assert.equal(EMOJI_OR_PICTO_RE.test(srcIcons), false, "06b-ui-icons.js 不得含 emoji");
  assert.equal(EMOJI_OR_PICTO_RE.test(srcInst), false, "35-ui-instruments.js 不得含 emoji");
});

test("bindScrubNumber：3px 阈值、边界夹取、Shift 精细步进、双击复位与 Escape 回滚", () => {
  const input = createMockElement("input", { value: "120", min: "30", max: "240", step: "1" });
  const changes = [];
  const commits = [];
  const ctrl = M.bindScrubNumber(input, {
    min: 30,
    max: 240,
    step: 1,
    fineStep: 0.5,
    defaultVal: 108,
    pxPerStep: 4,
    onChange: (v, meta) => changes.push({ v, source: meta.source }),
    onCommit: (v, meta) => commits.push({ v, source: meta.source }),
  });

  assert.equal(input.style.cursor, "ns-resize");
  assert.equal(input.style.fontVariantNumeric, "tabular-nums");

  // 1. 小于 3px 阈值移动不触发拖调
  input.dispatchEvent({ type: "pointerdown", button: 0, clientX: 100, clientY: 100, pointerId: 1 });
  input.dispatchEvent({ type: "pointermove", clientX: 101, clientY: 98, shiftKey: false });
  assert.equal(input.value, "120");

  // 2. 向上拖动 40px（10 步 × 1）-> 130
  input.dispatchEvent({ type: "pointermove", clientX: 100, clientY: 60, shiftKey: false });
  assert.equal(input.value, "130");

  // 3. 超过上界自动夹取到 240
  input.dispatchEvent({ type: "pointermove", clientX: 100, clientY: -2000, shiftKey: false });
  assert.equal(input.value, "240");

  // 4. 超过下界自动夹取到 30
  input.dispatchEvent({ type: "pointermove", clientX: 100, clientY: 3000, shiftKey: false });
  assert.equal(input.value, "30");

  // 5. Shift 精细步进（fineStep=0.5）：向上 12px = 3 步 -> 120 + 1.5 = 121.5
  input.dispatchEvent({ type: "pointermove", clientX: 100, clientY: 88, shiftKey: true });
  assert.equal(input.value, "121.5");
  input.dispatchEvent({ type: "pointerup" });
  assert.equal(commits[commits.length - 1].v, 121.5);

  // 6. 双击恢复 defaultVal (108)
  input.dispatchEvent({ type: "dblclick" });
  assert.equal(input.value, "108");
  assert.equal(commits[commits.length - 1].source, "reset");

  // 7. 编辑中按 Escape 回滚至聚焦前值
  input.dispatchEvent({ type: "focus" });
  input.value = "199";
  input.dispatchEvent({ type: "keydown", key: "Escape" });
  assert.equal(input.value, "108");

  // 8. 手动输入越界值在 blur 时自动夹取
  input.value = "999";
  input.dispatchEvent({ type: "blur" });
  assert.equal(input.value, "240");

  ctrl.destroy();
  assert.equal(input._listenerCount("pointerdown"), 0);
});

test("吉他指板：6 弦 × 15 品音高映射精确性与 SVG 标记完整性", () => {
  assert.deepEqual([...M.GUITAR_STANDARD_TUNING], [64, 59, 55, 50, 45, 40]);
  assert.deepEqual([...M.GUITAR_STRING_NAMES], ["e", "B", "G", "D", "A", "E"]);

  const matrix = M.buildGuitarMatrix();
  assert.equal(matrix.length, 6);
  for (let s = 0; s < 6; s++) {
    assert.equal(matrix[s].frets.length, 16); // 0..15 品
    for (let f = 0; f <= 15; f++) {
      const cell = matrix[s].frets[f];
      assert.equal(cell.midi, M.GUITAR_STANDARD_TUNING[s] + f);
      assert.equal(cell.pc, (M.GUITAR_STANDARD_TUNING[s] + f) % 12);
    }
  }
  // 关键弦品交叉验证：6 弦 5 品 = 5 弦空弦 A2(45)；1 弦 12 品 = E5(76)；1 弦 15 品 = G5(79)
  assert.equal(matrix[5].frets[5].midi, matrix[4].frets[0].midi);
  assert.equal(matrix[0].frets[12].midi, 76);
  assert.equal(matrix[0].frets[15].midi, 79);

  // 渲染 C Lydian（特征音 #4 = F#, pc 6），C 大三和弦 [0, 4, 7]
  const lydian = M.MODES.find(m => m.id === "lyd");
  assert.ok(lydian, "应找到 lyd 调式");
  const container = createMockElement("div");
  const played = [];
  M.renderInstrumentStrip(container, {
    mode: "guitar",
    modeObj: lydian,
    tonic: { pc: 0, li: 0, acc: 0 },
    chordPcs: [0, 4, 7],
    onPlayMidi: (midi, meta) => played.push({ midi, stringIndex: meta.stringIndex, fret: meta.fret }),
  });

  assert.ok(container.innerHTML.includes("<svg "));
  assert.ok(container.innerHTML.includes('class="gf-nut"'));
  // 品记点：3,5,7,9,15 各 1 点 + 12 品双点 = 7 个 inlay 圆点
  const inlays = container.innerHTML.match(/class="gf-inlay"/g) || [];
  assert.equal(inlays.length, 7);

  // 总共 6 × 16 = 96 个可交互品位节点
  const allNotes = container.querySelectorAll(".gf-note");
  assert.equal(allNotes.length, 96);

  // 检查 1 弦 2 品为 F#4 (midi=66)：在 C Lydian 中应为调内特征音 (.in.char)
  const fSharp = allNotes.find(n => n.dataset.string === "0" && n.dataset.fret === "2");
  assert.ok(fSharp);
  assert.equal(fSharp.dataset.midi, "66");
  assert.ok(fSharp.classList.contains("in"));
  assert.ok(fSharp.classList.contains("char"));

  // 检查 2 弦 1 品为 C4 (midi=60)：应为主音且和弦音 (.in.tonic.chord)
  const c4 = allNotes.find(n => n.dataset.string === "1" && n.dataset.fret === "1");
  assert.ok(c4);
  assert.equal(c4.dataset.midi, "60");
  assert.ok(c4.classList.contains("tonic"));
  assert.ok(c4.classList.contains("chord"));

  // 点击任意品位（含调外音，如 6 弦 1 品 F2=41 在 C Lydian 中为调外音）都能精准试听实际 MIDI
  const outFret = allNotes.find(n => n.dataset.string === "5" && n.dataset.fret === "1");
  assert.ok(outFret && outFret.classList.contains("out"));
  container.dispatchEvent({ type: "pointerdown", button: 0, target: outFret });
  assert.deepEqual(played[0], { midi: 41, stringIndex: 5, fret: 1 });
});

test("钢琴键盘：2 个八度白黑键比例排布、特征音/和弦音标记与滑奏交互", () => {
  const layout = M.buildPianoLayout(48, 72);
  assert.equal(layout.length, 25); // C3..C5
  const whites = layout.filter(k => !k.isBlack);
  const blacks = layout.filter(k => k.isBlack);
  assert.equal(whites.length, 15);
  assert.equal(blacks.length, 10);

  // 白键总宽精确拼满 100%，黑键宽为白键 60% 且互不重叠
  const totalWhiteW = whites.reduce((s, k) => s + k.widthPct, 0);
  assert.ok(Math.abs(totalWhiteW - 100) < 1e-6);
  for (let i = 0; i < blacks.length; i++) {
    assert.ok(Math.abs(blacks[i].widthPct - whites[0].widthPct * 0.6) < 1e-6);
    assert.ok(blacks[i].leftPct > 0 && blacks[i].leftPct + blacks[i].widthPct < 100);
    if (i > 0) {
      assert.ok(blacks[i].leftPct > blacks[i - 1].leftPct + blacks[i - 1].widthPct, "相邻黑键不得重叠");
    }
  }

  // 渲染 D Dorian（主音 D=2，特征音大六度 B=11，和弦 D minor = [2, 5, 9]）
  const dorian = M.MODES.find(m => m.id === "dor");
  assert.ok(dorian, "应找到 dor 调式");
  const container = createMockElement("div");
  const played = [];
  M.renderInstrumentStrip(container, {
    mode: "piano",
    modeObj: dorian,
    tonic: { pc: 2, li: 1, acc: 0 },
    chordPcs: [2, 5, 9],
    activeMidis: [62],
    onPlayMidi: midi => played.push(midi),
  });

  const keys = container.querySelectorAll(".pk");
  assert.equal(keys.length, 25);

  // D4 (62): tonic + chord + active
  const d4 = keys.find(k => k.dataset.midi === "62");
  assert.ok(d4.classList.contains("tonic"));
  assert.ok(d4.classList.contains("chord"));
  assert.ok(d4.classList.contains("active"));
  assert.ok(container.innerHTML.includes("k-badge-tonic") && container.innerHTML.includes("pk-badge"));

  // B3 (59) & B4 (71): D Dorian 特征音（大六度）
  const b3 = keys.find(k => k.dataset.midi === "59");
  assert.ok(b3.classList.contains("in"));
  assert.ok(b3.classList.contains("char"));
  assert.ok(container.innerHTML.includes("k-badge-char") && container.innerHTML.includes("pk-char-dot"));

  // 按住鼠标滑奏：pointerdown D4 -> pointerover E4 -> pointerup -> pointerover F4（松开后不再触发）
  const e4 = keys.find(k => k.dataset.midi === "64");
  const f4 = keys.find(k => k.dataset.midi === "65");
  container.dispatchEvent({ type: "pointerdown", button: 0, target: d4 });
  container.dispatchEvent({ type: "pointerover", target: e4 });
  container.dispatchEvent({ type: "pointerup" });
  container.dispatchEvent({ type: "pointerover", target: f4 });
  assert.deepEqual(played, [62, 64]);

  // 键盘无障碍触发
  container.dispatchEvent({ type: "keydown", key: "Enter", target: f4 });
  assert.deepEqual(played, [62, 64, 65]);
});

test("半音条与五线谱双向高亮桥接", () => {
  const ionian = M.MODES.find(m => m.id === "ion");
  assert.ok(ionian, "应找到 ion 调式");
  const container = createMockElement("div");
  const staff = createMockElement("svg");
  staff.innerHTML = [0, 1, 2, 3, 4, 5, 6, 7]
    .map(gi => `<g class="ch" data-gi="${gi}"></g>`).join("");

  const hovers = [];
  // G 大调（非 C 调主音 pc=7）半音条应严格递增 55..67
  M.renderInstrumentStrip(container, {
    mode: "strip",
    modeObj: ionian,
    tonic: { pc: 7, li: 4, acc: 0 },
    staffEl: staff,
    onHoverMidi: (midi, on) => hovers.push({ midi, on }),
  });

  const cells = container.querySelectorAll(".cell");
  assert.equal(cells.length, 13);
  for (let i = 0; i <= 12; i++) {
    assert.equal(Number(cells[i].dataset.midi), 48 + 7 + i);
  }

  // 直接 API 高亮：highlightInstrumentMidi
  const matched = M.highlightInstrumentMidi(container, 55, true);
  assert.equal(matched, 1);
  assert.ok(cells[0].classList.contains("hl"));
  M.highlightInstrumentMidi(container, 55, false);
  assert.ok(!cells[0].classList.contains("hl"));

  // 乐器悬停 -> 通知五线谱高亮对应音级（G 大调第 5 级 D = midi 62 -> data-gi="4"）
  const dCell = cells.find(c => c.dataset.midi === "62");
  container.dispatchEvent({ type: "pointerover", target: dCell });
  const staffGi4 = staff.querySelector('.ch[data-gi="4"]');
  assert.ok(staffGi4.classList.contains("hl"));
  assert.deepEqual(hovers[0], { midi: 62, on: true });

  // 五线谱悬停 -> 反向高亮乐器对应格（data-gi="2" 为 G 大调第 3 级 B = 48+7+4 = 59）
  const staffGi2 = staff.querySelector('.ch[data-gi="2"]');
  staff.dispatchEvent({ type: "pointerover", target: staffGi2 });
  const bCell = cells.find(c => c.dataset.midi === "59");
  assert.ok(bCell.classList.contains("hl"));
  staff.dispatchEvent({ type: "pointerout", target: staffGi2 });
  assert.ok(!bCell.classList.contains("hl"));
});

test("v2.1 强提示真材质钢琴：毡条、三层大字标注（主/特征/属/下属 + 根/3音/5音/7音）与调内外分离", () => {
  // C Dorian：主音 C(0)、下属 F(5)、属 G(7)、特征音大六度 A(9)；选中和弦 Cm7 [0, 3, 7, 10]
  const dorian = M.MODES.find(m => m.id === "dor");
  assert.ok(dorian);
  const container = createMockElement("div");
  M.renderInstrumentStrip(container, {
    mode: "piano",
    modeObj: dorian,
    tonic: { pc: 0, li: 0, acc: 0 },
    chordPcs: [0, 3, 7, 10],
  });

  const html = container.innerHTML;
  assert.ok(html.includes('class="inst-felt"'), "应包含顶部暗酒红毡条 .inst-felt");
  assert.equal(container.querySelectorAll(".inst-wk").length, 15, "应有 15 颗白键 .inst-wk");
  assert.equal(container.querySelectorAll(".inst-bk").length, 10, "应有 10 颗黑键 .inst-bk");
  assert.ok(container.querySelectorAll(".pk.in").length > 0, "应标注调内键 .in");
  assert.ok(container.querySelectorAll(".pk.out").length > 0, "应标注调外键 .out");

  // 三层信息结构：.k-badge + .k-deg + .k-note + .k-bar
  assert.ok(html.includes("k-badge-tonic") && html.includes(">主<"), "应标主音角标");
  assert.ok(html.includes("k-badge-char") && html.includes(">特征<"), "应标特征音角标");
  assert.ok(html.includes("k-badge-dom") && html.includes(">属<"), "应标属音角标");
  assert.ok(html.includes("k-badge-sub") && html.includes(">下属<"), "应标下属音角标");
  assert.ok(html.includes(">根<"), "应标和弦根音");
  assert.ok(html.includes(">3音<"), "应标和弦3音");
  assert.ok(html.includes(">5音<"), "应标和弦5音");
  assert.ok(html.includes(">7音<"), "应标和弦7音");
  assert.ok(html.includes('class="k-deg"'), "应包含 .k-deg");
  assert.ok(html.includes('class="k-note"'), "应包含 .k-note");
  assert.ok(html.includes('class="k-bar"'), "应包含 .k-bar");

  // 显式 chordMap 覆盖和弦角标
  const container2 = createMockElement("div");
  M.renderInstrumentStrip(container2, {
    mode: "piano",
    modeObj: dorian,
    tonic: { pc: 0, li: 0, acc: 0 },
    chordMap: { 0: "根", 3: "3音", 7: "5音", 10: "7音" },
  });
  assert.ok(container2.innerHTML.includes(">根<") && container2.innerHTML.includes(">7音<"));
});

test("v2.1 setInstrumentLiveMidis：同音高精确点亮、跨八度折返点亮与 #instLivePill 实时单音/和弦反馈", () => {
  const ionian = M.MODES.find(m => m.id === "ion");
  assert.ok(ionian);
  const pill = createMockElement("div");
  pill.textContent = "图例";

  // 1. piano 模式（可见范围 C3=48..C5=72）
  const pianoBox = createMockElement("div");
  M.renderInstrumentStrip(pianoBox, {
    mode: "piano",
    modeObj: ionian,
    tonic: { pc: 0, li: 0, acc: 0 },
    livePillEl: pill,
  });

  // 同音高精准点亮 C4 (60)
  const r1 = M.setInstrumentLiveMidis(pianoBox, [60], { livePillEl: pill });
  assert.equal(r1.exactMatched, 1);
  assert.equal(r1.wrappedMatched, 0);
  const c4 = pianoBox.querySelector('[data-midi="60"]');
  assert.ok(c4.classList.contains("is-pressed"));
  assert.ok(!c4.classList.contains("is-oct-wrap"));
  assert.ok(pill.classList.contains("is-live"));
  assert.ok(pill.textContent.includes("C4") && pill.textContent.includes("主音"));

  // 跨八度折返点亮 C2 (36 < 48)：点亮所有 pc=0 琴键并打 .is-oct-wrap，同时胶囊显示真实八度 C2
  const r2 = M.setInstrumentLiveMidis(pianoBox, [36], { livePillEl: pill });
  assert.equal(r2.exactMatched, 0);
  assert.equal(r2.wrappedMatched, 3); // C3, C4, C5
  assert.ok(c4.classList.contains("is-pressed"));
  assert.ok(c4.classList.contains("is-oct-wrap"));
  assert.ok(pill.textContent.includes("C2"), `胶囊应显示真实八度 C2，实得: ${pill.textContent}`);

  // 多音实时和弦识别：F4 A4 C5 Eb5 -> F7
  const r3 = M.setInstrumentLiveMidis(pianoBox, [65, 69, 72, 75], { livePillEl: pill });
  assert.equal(r3.exactMatched, 3); // 65, 69, 72 在 48..72 内
  assert.equal(r3.wrappedMatched, 2); // 75 (Eb5) 折返点亮 Eb3, Eb4
  assert.ok(pill.textContent.includes("实时和弦："), `应显示实时和弦，实得: ${pill.textContent}`);
  assert.ok(pill.textContent.includes("F7"), `应识别出 F7，实得: ${pill.textContent}`);

  // 松键清空（immediate 立即恢复默认文案）
  M.setInstrumentLiveMidis(pianoBox, [], { livePillEl: pill, immediate: true });
  assert.ok(!c4.classList.contains("is-pressed"));
  assert.ok(!c4.classList.contains("is-oct-wrap"));
  assert.ok(!pill.classList.contains("is-live"));
  assert.equal(pill.textContent, "图例");

  // 2. guitar 模式与 strip 模式同样支持 setInstrumentLiveMidis（含跨八度折返）
  const guitarBox = createMockElement("div");
  M.renderInstrumentStrip(guitarBox, {
    mode: "guitar",
    modeObj: ionian,
    tonic: { pc: 0, li: 0, acc: 0 },
  });
  const rg = M.setInstrumentLiveMidis(guitarBox, [60], { livePillEl: pill });
  assert.ok(rg.exactMatched >= 2, "吉他指板上 C4(60) 至少出现在 2 个品位");
  assert.ok(guitarBox.querySelector('[data-midi="60"]').classList.contains("is-pressed"));

  const stripBox = createMockElement("div");
  M.renderInstrumentStrip(stripBox, {
    mode: "strip",
    modeObj: ionian,
    tonic: { pc: 0, li: 0, acc: 0 },
  });
  const rs = M.setInstrumentLiveMidis(stripBox, [24], { livePillEl: pill }); // C1 跨八度折返
  assert.equal(rs.exactMatched, 0);
  assert.equal(rs.wrappedMatched, 2); // 48(C3) 与 60(C4)
  assert.ok(stripBox.querySelector('[data-midi="48"]').classList.contains("is-oct-wrap"));
});

test("实时发声胶囊接入 state.accPref：调外单音与多音和弦遵循升降号倾向，调内音保留调式真实拼写", () => {
  const lydian = M.MODES.find(m => m.id === "lyd");
  assert.ok(lydian);
  const pill = createMockElement("div");
  const pianoBox = createMockElement("div");
  M.renderInstrumentStrip(pianoBox, {
    mode: "piano",
    modeObj: lydian,
    tonic: { pc: 0, li: 0, acc: 0 },
    livePillEl: pill,
  });

  // 默认 flat 倾向：C Lydian 调外单音 pc=1 (61) 显示 Db4，调内特征音 F#4 (66) 仍保留调式真实拼写 F#4
  stateStub.accPref = "flat";
  M.setInstrumentLiveMidis(pianoBox, [61], { livePillEl: pill });
  assert.ok(pill.textContent.includes("Db4（调外音）"), `flat 下调外单音应为 Db4，实得: ${pill.textContent}`);

  M.setInstrumentLiveMidis(pianoBox, [66], { livePillEl: pill });
  assert.ok(pill.textContent.includes("F#4") && pill.textContent.includes("特征音"), `调内音应保留真实拼写 F#4，实得: ${pill.textContent}`);

  // flat 下多音和弦 [61, 65, 68] -> Db
  M.setInstrumentLiveMidis(pianoBox, [61, 65, 68], { livePillEl: pill });
  assert.ok(pill.textContent.includes("实时和弦：Db"), `flat 下应识别为 Db 和弦，实得: ${pill.textContent}`);

  // 切为 sharp 倾向：调外单音 61 显示 C#4，多音和弦 [61, 65, 68] -> C#
  stateStub.accPref = "sharp";
  M.setInstrumentLiveMidis(pianoBox, [61], { livePillEl: pill });
  assert.ok(pill.textContent.includes("C#4（调外音）"), `sharp 下调外单音应为 C#4，实得: ${pill.textContent}`);

  M.setInstrumentLiveMidis(pianoBox, [61, 65, 68], { livePillEl: pill });
  assert.ok(pill.textContent.includes("实时和弦：C#"), `sharp 下应识别为 C# 和弦，实得: ${pill.textContent}`);

  stateStub.accPref = "flat";
});
