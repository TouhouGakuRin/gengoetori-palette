/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 进行台：和弦音高必须跟着主音走（回归测试）
// 跑法：node tests/deck.test.mjs
//
// 起因：v17 的 deckMidis() 用 base = 60 + oct 当根音，漏掉了主音音级，
// 结果只有 C 调是对的 —— 主音选 Eb 时，谱面和 .mid 全都整体低了三个半音
// （I 级 Eb 被画成 C，IV 级 Ab 被画成 F）。这个文件锁住这条。
//
// 47-ui-deck.js 在装载时会挂事件，所以给一个极简的 DOM 壳。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const jsDir = join(here, "..", "src", "js");

globalThis.localStorage = {
  d: {},
  getItem(k){ return Object.prototype.hasOwnProperty.call(this.d, k) ? this.d[k] : null; },
  setItem(k, v){ this.d[k] = String(v); },
  removeItem(k){ delete this.d[k]; },
  clear(){ this.d = {}; },
};

const FILES = [
  "00-core-pitch.js",
  "01-core-scales.js",
  "02-core-chords.js",
  "03-core-theory.js",
  "04-core-midi.js",
  "06b-ui-icons.js",
  "07-core-satb.js",
  "08-core-rhythm.js",
  "09b-core-musicxml.js",
  "20-render-staff.js",
  "47-ui-deck.js",
];

// 装载壳：\$ / document / uiRegister 都是桩；tonicObj 用参数里的主音
const SHIM = `
const __els = new Map();
function __makeEl(id){
  const cls = new Set();
  const attrs = {};
  return {
    id: id || "",
    classList: {
      add(c){ cls.add(c); },
      remove(c){ cls.delete(c); },
      toggle(c, f){ if(f === undefined){ if(cls.has(c)) cls.delete(c); else cls.add(c); } else if(f) cls.add(c); else cls.delete(c); },
      contains(c){ return cls.has(c); },
    },
    style: {},
    dataset: {},
    innerHTML: "",
    textContent: "",
    value: "",
    hidden: false,
    disabled: false,
    clientWidth: 900,
    setAttribute(k, v){ attrs[k] = String(v); },
    getAttribute(k){ return attrs[k]; },
    addEventListener(){},
    querySelectorAll(){ return []; },
    getBoundingClientRect(){ return {top:0,left:0,width:900,height:200}; },
  };
}
function __getEl(id){
  if(!__els.has(id)) __els.set(id, __makeEl(id));
  return __els.get(id);
}
const $ = (sel) => __getEl(String(sel || "").replace(/^#/, ""));
const __bodyCls = new Set();
const document = {
  body: {
    classList: {
      add(c){ __bodyCls.add(c); },
      remove(c){ __bodyCls.delete(c); },
      toggle(c, f){
        if(f === undefined){ if(__bodyCls.has(c)) __bodyCls.delete(c); else __bodyCls.add(c); }
        else if(f) __bodyCls.add(c); else __bodyCls.delete(c);
      },
      contains(c){ return __bodyCls.has(c); },
    },
  },
  getElementById: (id) => __getEl(id),
  querySelectorAll: () => [],
};
const uiRegister = () => {};
let staffView = "scale";
const byId = (id) => MODES.find(m => m.id === id);
const baseMode = () => {
  const m = byId(state.A);
  if(m && m.pentRot != null && typeof pentaMode === "function"){
    return pentaMode(m, { rot: m.pentRot || 0, b4: state.b4 || 0, b7: state.b7 || 0 });
  }
  return m;
};
const tonicObj = () => TONICS[__TONIC__];
const curTonicName = () => TONICS[__TONIC__].li === 3 ? "Eb" : "C";
let __bpm = 96;
const curBpm = () => __bpm;
const setBpm = (v) => { __bpm = Math.max(40, Math.min(240, Math.round(Number(v) || 96))); return __bpm; };
const activeMode = () => MODES[0];
`;

function load(tonicIdx, stateStub, extraCode){
  const code = SHIM.replaceAll("__TONIC__", String(tonicIdx))
    + (extraCode || "")
    + FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n")
    + "\nreturn {deck, deckMidis, deckTimeline, slotDur, slotMode, slotVoicing, deckStaffGroups, deckSatbAudit, buildDeckSatbLinks, renderSatbFixes, applySatbFix, toggleSlotLock, loadDeck, saveDeck, renderDeck, deckAddEx, deckAddDeg, deckCaptureMidis, deckExpand, setDockHidden, playDeck, pauseDeck, resumeDeck, stopDeck, toggleDeckMetronome, setDeckBpmLive, buildMusicXmlDeck, __getEl, document, TONICS, LETTERS};";
  const factory = new Function("state", code);
  return factory(stateStub || { voicing: "7", oct: 0, a4: 440, inv: 0, spread: "close", A: "ion", tone: tonicIdx });
}

const EL = load(0).TONICS.findIndex(t => t.pc === 3);   // Eb
const CI = load(0).TONICS.findIndex(t => t.pc === 0);   // C

const slot = (d, extra) => Object.assign(
  { m: "ion", d: d, n: 4, inv: 0, spread: "close", beats: 4, rest: false }, extra || {});

const pcs = arr => arr.map(x => ((Math.round(x) % 12) + 12) % 12);

test("进行台：主音 Eb 上的 I–IV–V–VI 音高跟着主音走", () => {
  const ML = load(EL);
  ML.deck.slots = [slot(0), slot(3), slot(4), slot(5), null, null, null, null];
  const mid = ML.deckMidis();
  assert.deepEqual(pcs(mid[0]), [3, 7, 10, 2], "I 级应该是 Eb G Bb D");
  assert.deepEqual(pcs(mid[1]), [8, 0, 3, 7], "IV 级应该是 Ab C Eb G");
  assert.deepEqual(pcs(mid[2]), [10, 2, 5, 8], "V 级应该是 Bb D F Ab");
  assert.deepEqual(pcs(mid[3]), [0, 3, 7, 10], "VI 级应该是 C Eb G Bb");
});

test("进行台：C 调仍然对（别为了修 Eb 把 C 弄坏）", () => {
  const ML = load(CI);
  ML.deck.slots = [slot(0), slot(3), slot(4), null, null, null, null, null];
  const mid = ML.deckMidis();
  assert.deepEqual(pcs(mid[0]), [0, 4, 7, 11]);
  assert.deepEqual(pcs(mid[1]), [5, 9, 0, 4]);
  assert.deepEqual(pcs(mid[2]), [7, 11, 2, 5]);
});

test("进行台：谱面音名与和弦名对得上（Eb 的 I 级画成 Eb G Bb D）", () => {
  const ML = load(EL);
  ML.deck.slots = [slot(0), slot(3), null, null, null, null, null, null];
  const g = ML.deckStaffGroups();
  const name = n => "CDEFGAB"[n.li] + (n.nacc > 0 ? "#".repeat(n.nacc) : n.nacc < 0 ? "b".repeat(-n.nacc) : "");
  assert.equal(g.tre[0].notes.map(name).join(" "), "Eb G Bb D", "右手是 Ebmaj7");
  assert.equal(g.bas[0].notes.map(name).join(" "), "Eb", "左手是根音 Eb");
});

test("进行台：休止槽位不发音，其余槽位序号不变", () => {
  const ML = load(EL);
  ML.deck.slots = [slot(0), slot(0, { rest: true }), slot(4), null, null, null, null, null];
  const mid = ML.deckMidis();
  assert.equal(mid[1], null, "休止槽位应该是 null");
  assert.deepEqual(pcs(mid[2]), [10, 2, 5, 8], "休止后面的槽位不能错位");
});

test("进行台：一条进行共用一个八度位置，不许逐个和弦上下跳", () => {
  // 以前每个和弦各自按「中点在 G4」挪八度：Eb 上 I 在 63–74、IV 掉到 56–67，
  // 听着就是音区乱跳。现在整条只挪一次。
  const ML = load(EL);
  ML.deck.slots = [slot(0), slot(3), slot(4), slot(5), null, null, null, null];
  const mid = ML.deckMidis().filter(Boolean);
  const all = mid.flat();
  assert.ok(Math.max(...all) - Math.min(...all) < 24,
    `整条进行的音域应该在一个八度左右，实测 ${Math.min(...all)}–${Math.max(...all)}`);
  // 相邻两个和弦之间，任何一个声部都不许跳出 ±12（同和弦内本来就跨到 11）
  for(let i = 1; i < mid.length; i++){
    const a = mid[i-1], b = mid[i];
    for(const x of a) for(const y of b){
      assert.ok(Math.abs(x - y) <= 17, `槽 ${i} → ${i+1} 有 ${x}→${y} 的跳进`);
    }
  }
});

test("进行台：八度开关整体 ±12，且不影响和弦本身", () => {
  const ML = load(EL);
  ML.deck.slots = [slot(0), slot(3), slot(4), null, null, null, null, null];
  ML.deck.oct = 0;
  const base = ML.deckMidis().filter(Boolean);
  ML.deck.oct = 1;
  const up = ML.deckMidis().filter(Boolean);
  ML.deck.oct = -2;
  const down = ML.deckMidis().filter(Boolean);
  ML.deck.oct = 0;
  for(let i = 0; i < base.length; i++){
    assert.deepEqual(up[i].map(v => v - 12), base[i], "升八度要整体 +12");
    assert.deepEqual(down[i].map(v => v + 24), base[i], "降两个八度要整体 −24");
  }
});

/* v18.5：借来的和弦 / 副属和弦可以进进行台 —— 槽位带 ex 字段，
   音高来自它自己带的 pcs，谱面按它自己的根音拼写 */
const exSlot = (root, tones, names, roman, symbol, kind) => ({
  m: null, d: 0, n: tones.length, inv: 0, spread: "close", beats: 4, rest: false,
  ex: { root: root, tones: tones, ivs: tones.map(t => ((t - root) % 12 + 12) % 12),
    names: names, roman: roman, symbol: symbol, kind: kind || "borrow" } });

test("进行台：借来的 bVII 按它自己的根音发声（C 调 ♭VII = Bb7）", () => {
  const ML = load(CI);
  ML.deck.oct = 0;
  ML.deck.slots = [exSlot(10, [10, 2, 5, 8], ["Bb", "D", "F", "Ab"], "bVII", "Bb7"),
    null, null, null, null, null, null, null];
  const mid = ML.deckMidis()[0];
  assert.deepEqual(pcs(mid), [10, 2, 5, 8], "应该是 Bb D F Ab");
});

test("进行台：副属和弦 V7/V 与邻槽连起来仍是同一套音高位置", () => {
  const ML = load(CI);
  ML.deck.oct = 0;
  ML.deck.slots = [exSlot(2, [2, 6, 9, 0], ["D", "F#", "A", "C"], "V7/V", "D7", "secondary"),
    slot(4), null, null, null, null, null, null];
  const mid = ML.deckMidis();
  assert.deepEqual(pcs(mid[0]), [2, 6, 9, 0], "V7/V = D F# A C");
  assert.deepEqual(pcs(mid[1]), [7, 11, 2, 5], "V 级仍是 G B D F");
  const all = mid.filter(Boolean).flat();
  assert.ok(Math.max(...all) - Math.min(...all) < 24, "两个和弦应该落在同一个八度里");
});

test("进行台：借来的和弦在谱面上按自己的根音拼写（Bb 不写成 A#）", () => {
  const ML = load(CI);
  ML.deck.oct = 0;
  ML.deck.slots = [exSlot(10, [10, 2, 5, 8], ["Bb", "D", "F", "Ab"], "bVII", "Bb7"),
    null, null, null, null, null, null, null];
  const g = ML.deckStaffGroups({});
  const ups = g.tre[0].notes.map(n => ML.LETTERS[n.li] + (n.nacc < 0 ? "b" : n.nacc > 0 ? "#" : ""));
  assert.deepEqual(ups.sort(), ["Ab", "Bb", "D", "F"], `拼写应该是 Bb D F Ab，实测 ${ups}`);
});

test("进行台：四行谱把 S/A/T/B 拆成四条单音声部", () => {
  const ML = load(CI);
  ML.deck.oct = 0;
  ML.deck.satb = true;
  ML.deck.slots = [slot(0), slot(3), slot(4), slot(0), null, null, null, null];
  const g = ML.deckStaffGroups({});
  for(const v of ["S", "A", "T", "B"]){
    assert.equal(g[v].length, 4, `${v} 应该有 4 列`);
    assert.ok(g[v].every(x => x.notes.length === 1), `${v} 每列只有一个音`);
  }
  // 四行合起来必须等于原来的两行谱：S/A 在高音行，T/B 在低音行
  for(let i = 0; i < 4; i++){
    assert.deepEqual(g.S[i].notes[0], g.tre[i].notes[0]);
    assert.deepEqual(g.A[i].notes[0], g.tre[i].notes[1]);
    assert.deepEqual(g.T[i].notes[0], g.bas[i].notes[0]);
    assert.deepEqual(g.B[i].notes[0], g.bas[i].notes[1]);
  }
  ML.deck.satb = false;
});

test("进行台：非 C 调（D / Eb）借用与副属和弦不重复叠加主音偏移", () => {
  const DI = load(0).TONICS.findIndex(t => t.pc === 2);   // D
  const MLd = load(DI);
  MLd.deck.oct = 0;
  // D 大调借用 bVII = C7 (root=0, tones=[0,4,7,10])
  MLd.deck.slots = [exSlot(0, [0, 4, 7, 10], ["C", "E", "G", "Bb"], "bVII", "C7"),
    null, null, null, null, null, null, null];
  assert.deepEqual(pcs(MLd.deckMidis()[0]), [0, 4, 7, 10], "D 调 bVII 应为 C E G Bb，不得移成 D7");

  const MLe = load(EL);
  MLe.deck.oct = 0;
  // Eb 大调副属 V7/V = F7 (root=5, tones=[5,9,0,3])
  MLe.deck.slots = [exSlot(5, [5, 9, 0, 3], ["F", "A", "C", "Eb"], "V7/V", "F7", "secondary"),
    null, null, null, null, null, null, null];
  assert.deepEqual(pcs(MLe.deckMidis()[0]), [5, 9, 0, 3], "Eb 调 V7/V 应为 F A C Eb，不得再 +3");
});

test("进行台：四行谱模式下休止槽位同步写入 S/A/T/B 四行", () => {
  const ML = load(CI);
  ML.deck.oct = 0;
  ML.deck.satb = true;
  ML.deck.four = true;
  ML.deck.slots = [slot(0, { beats: 2 }), slot(0, { rest: true, beats: 2 }), slot(4, { beats: 4 }),
    null, null, null, null, null];
  const g = ML.deckStaffGroups({});
  for(const v of ["S", "A", "T", "B"]){
    assert.equal(g[v].length, 3, `${v} 应包含休止共 3 列`);
    assert.equal(g[v][1].rest, true, `${v} 第 2 列应为休止`);
    assert.equal(g[v][1].dur, 2, `${v} 休止时值应为 2 拍`);
  }
  ML.deck.satb = false;
  ML.deck.four = false;
});

test("进行台：C 旋律小调 III 级等和弦在谱面上不掉到 C0（防 alt.step=0 爆炸）", () => {
  const ML = load(CI);
  ML.deck.oct = 0;
  ML.deck.slots = [slot(2, { m: "mm" }), null, null, null, null, null, null, null];
  const g = ML.deckStaffGroups({});
  for(const n of g.tre[0].notes){
    assert.ok(n.step >= 20 && n.step <= 50, `高音谱音符 step=${n.step} 异常偏移`);
  }
  for(const n of g.bas[0].notes){
    assert.ok(n.step >= 10 && n.step <= 35, `低音谱音符 step=${n.step} 异常偏移`);
  }
});

test("进行台：loadDeck 过滤无效 s.m、畸形 ex.ivs 与非字符串 ex.names", () => {
  const ML = load(CI);
  globalThis.localStorage.setItem("mlab-deck", JSON.stringify({
    v: 2, t: 0,
    s: [
      { m: "nonexistent-mode", d: 2, n: 4 },
      { ex: { root: 10, tones: [10, 2, 5], ivs: ["bad", null], names: [123, null], roman: "bVII", symbol: "Bb" } },
    ],
  }));
  ML.loadDeck();
  assert.equal(ML.deck.slots[0].m, null, "不存在的调式 id 应回退为 null");
  const mids = ML.deckMidis();
  assert.ok(mids[1].every(Number.isFinite), "畸形 ex.ivs 不应产出 NaN");
  assert.deepEqual(pcs(mids[1]), [10, 2, 5], "应由 tones 与 root 自动推导音程");
  assert.equal(typeof ML.deck.slots[1].ex.names[0], "string");
  globalThis.localStorage.clear();
});

test("进行台：满 8 格时 deckAddEx 与 deckAddDeg 不静默覆写第 8 格", () => {
  const ML = load(CI);
  ML.deck.slots = [slot(0), slot(1), slot(2), slot(3), slot(4), slot(5), slot(6), slot(4)];
  const r1 = ML.deckAddEx({ root: 10, tones: [10, 2, 5], ivs: [0, 4, 7], names: ["Bb","D","F"], roman: "bVII", symbol: "Bb", kind: "borrow" });
  const r2 = ML.deckAddDeg(0);
  assert.equal(r1, false);
  assert.equal(r2, false);
  assert.equal(ML.deck.slots[7].d, 4, "第 8 格原有和弦不应被覆写");
  assert.equal(ML.deck.slots[7].ex, undefined);
});

test("进行台：五声加偏音(b4/b7)后 slotMode 与 deckAddDeg 统一跟随 baseMode", () => {
  const ML = load(CI, { voicing: "7", oct: 0, a4: 440, inv: 0, spread: "close", A: "penS", tone: CI, b4: 5, b7: 11 });
  ML.deck.slots = new Array(8).fill(null);
  assert.equal(ML.deckAddDeg(6), true);
  assert.equal(ML.deck.slots[0].d, 6, "七声清乐商调第 7 级(d=6)不应被截断到 4");
  const m = ML.slotMode(ML.deck.slots[0]);
  assert.equal(m.pcs.length, 7, "slotMode 应返回带偏音的 7 声 baseMode");
  const g = ML.deckStaffGroups({});
  assert.equal(g.tre.length, 1);
  assert.ok(g.tre[0].notes.every(n => Number.isFinite(n.step) && n.li >= 0 && n.li < 7));
});

test("进行台：畸形 ex.names（空数组或非法数字串）不产出 NaN 或五重降号", () => {
  const ML = load(CI);
  ML.deck.oct = 0;
  for(const badNames of [[], ["123"], [""]]){
    ML.deck.slots = [exSlot(10, [10, 2, 5, 8], badNames, "bVII", "Bb7"),
      null, null, null, null, null, null, null];
    const g = ML.deckStaffGroups({});
    assert.equal(g.tre.length, 1);
    for(const n of g.tre[0].notes){
      assert.ok(Number.isFinite(n.step) && n.li >= 0 && n.li < 7, `非法音符坐标: ${JSON.stringify(n)}`);
      assert.ok(Math.abs(n.nacc) <= 2, `异常多重升降号: ${JSON.stringify(n)}`);
    }
  }
});


test("进行台：0.5 拍与 1.5 拍时值在 6/8 与 7/8 拍号下精确计拍与持久化", () => {
  const ML = load(CI);
  ML.deck.meter = "6/8";
  ML.deck.slots = [
    slot(0, { beats: 1.5 }),
    slot(3, { beats: 0.5 }),
    slot(4, { beats: 1 }),
    null, null, null, null, null,
  ];
  const tl = ML.deckTimeline();
  assert.equal(tl.total, 3, "1.5 + 0.5 + 1 = 3 拍（6/8 恰为 1 小节）");
  assert.equal(tl.bars, 1);
  assert.equal(tl.items[1].at, 1.5);
  assert.equal(tl.items[2].at, 2);

  // 持久化回读不得把 0.5 / 1.5 截断成整数
  ML.saveDeck();
  const ML2 = load(CI);
  ML2.loadDeck();
  assert.equal(ML2.deck.meter, "6/8");
  assert.equal(ML2.slotDur(ML2.deck.slots[0]), 1.5);
  assert.equal(ML2.slotDur(ML2.deck.slots[1]), 0.5);
  globalThis.localStorage.clear();
});

test("进行台：SATB 声部锁定 (lockS/lockB) 透传给 satbSequence 且一键修复能消除违规", () => {
  const ML = load(CI);
  ML.deck.satb = true;
  ML.deck.oct = 0;
  // C 大调 I (C E G) -> II (D F A) 锁定女高音 G5(79) -> A5(81) 与低音 C3(48) -> D3(50) 构造明确平行五度
  ML.deck.slots = [
    slot(0, { n: 3, lockS: 79, lockB: 48 }),
    slot(1, { n: 3, lockS: 81, lockB: 50 }),
    null, null, null, null, null, null,
  ];
  const mids = ML.deckMidis();
  assert.equal(mids[0][0], 79, "槽 1 女高音应锁定在 G5(79)");
  assert.equal(mids[0][3], 48, "槽 1 低音应锁定在 C3(48)");
  assert.equal(mids[1][0], 81, "槽 2 女高音应锁定在 A5(81)");
  assert.equal(mids[1][3], 50, "槽 2 低音应锁定在 D3(50)");

  const aud = ML.deckSatbAudit();
  assert.ok(aud.bad.length > 0, "强制外声部平行五度应检出违规");
  const links = ML.buildDeckSatbLinks(aud);
  assert.ok(links.length > 0 && Array.isArray(links[0].pair) && links[0].msg, "应生成带 pair/msg 的红弧数据");

  // 解锁槽 2 并调用一键修复建议，采纳后违规数应下降或清零
  ML.deck.slots[1].lockS = null;
  ML.deck.slots[1].lockB = null;
  // 人为保留旧违规配声以触发建议栏
  ML.deck.slots[1].satbFix = { S: 81, A: 65, T: 62, B: 50 };
  const beforeBad = ML.deckSatbAudit().bad.length;
  const fixes = ML.renderSatbFixes();
  assert.ok(fixes.length >= 1 && fixes.length <= 3, "应生成 1–3 个替代配声方案");
  assert.equal(ML.applySatbFix(1, fixes[0]), true);
  const afterBad = ML.deckSatbAudit().bad.length;
  assert.ok(afterBad < beforeBad, `采纳修复后违规应减少（${beforeBad} -> ${afterBad}）`);
});

test("进行台：deckCaptureMidis 精准识别和弦写入空槽并更新 #deckBadge", () => {
  const ML = load(CI);
  ML.deck.slots = new Array(8).fill(null);
  // 捕获 G7/B (B3=59, D4=62, F4=65, G4=67)
  const ok = ML.deckCaptureMidis([59, 62, 65, 67]);
  assert.equal(ok, true);
  assert.ok(ML.deck.slots[0] && ML.deck.slots[0].ex);
  assert.equal(ML.deck.slots[0].ex.symbol, "G7/B");
  assert.equal(ML.deck.slots[0].ex.kind, "capture");
  assert.equal(ML.__getEl("deckBadge").textContent, "1");

  // 满 8 格时拒绝覆写
  for(let i = 1; i < 8; i++) ML.deck.slots[i] = slot(0);
  assert.equal(ML.deckCaptureMidis([60, 64, 67]), false);
});

test("进行台：deckExpand 切换折叠态 Dock、#deckEdit 展开与 #dockMiniSlots 类名对齐", () => {
  const ML = load(CI);
  assert.equal(ML.deckExpand(true), true);
  assert.equal(ML.__getEl("deckDock").classList.contains("is-expanded"), true);
  assert.equal(ML.document.body.classList.contains("deck-expanded"), true, "展开进行台应同步 body.deck-expanded");
  assert.equal(ML.__getEl("btnDockExpand").getAttribute("aria-expanded"), "true");
  assert.equal(ML.deckExpand(false), false);
  assert.equal(ML.__getEl("deckDock").classList.contains("is-expanded"), false);
  assert.equal(ML.document.body.classList.contains("deck-expanded"), false, "收起进行台应移除 body.deck-expanded");

  ML.deck.slots = [slot(0, { beats: 2 }), exSlot(10, [10, 2, 5, 8], ["Bb", "D", "F", "Ab"], "bVII", "Bb7", "tritoneSub"),
    null, null, null, null, null, null];
  ML.deck.sel = 0;
  ML.renderDeck();
  assert.equal(ML.__getEl("deckEdit").classList.contains("hidden"), false, "选中槽位应展开外层 #deckEdit");
  assert.equal(ML.__getEl("deckEdit").classList.contains("exmode"), false);
  assert.ok(ML.__getEl("deck").innerHTML.includes("slot filled"), "8 槽应写入内层 #deck");
  assert.ok(ML.__getEl("dockMiniSlots").innerHTML.includes("dock-mslot"), "迷你槽位应使用 .dock-mslot");
  assert.ok(ML.__getEl("dockMiniSlots").innerHTML.includes("mnum"), "空迷你槽应含 .mnum");
  assert.ok(ML.__getEl("dockMiniSlots").innerHTML.includes("mdeg"), "已填迷你槽应含 .mdeg");
  assert.ok(ML.__getEl("dockMiniSlots").innerHTML.includes("mch"), "已填迷你槽应含 .mch");

  ML.deck.sel = 1;
  ML.renderDeck();
  assert.equal(ML.__getEl("deckEdit").classList.contains("exmode"), true, "选中 ex 槽应切换 #deckEdit.exmode");

  ML.deck.sel = -1;
  ML.renderDeck();
  assert.equal(ML.__getEl("deckEdit").classList.contains("hidden"), true, "取消选中应隐藏 #deckEdit");
});

test("进行台：satbFix 持久化与移调自动失效，且保留 7 类扩展和声 kind", () => {
  const ML = load(CI);
  ML.deck.satb = true;
  ML.deck.slots = [
    slot(0, { n: 3, satbFix: { S: 76, A: 67, T: 60, B: 48 } }), // C E G
    exSlot(1, [1, 5, 8, 11], ["Db", "F", "Ab", "Cb"], "subV7", "Db7", "tritoneSub"),
    null, null, null, null, null, null,
  ];
  ML.saveDeck();

  // 同调 C 回读：satbFix 与 tritoneSub kind 均保留
  const MLc = load(CI);
  MLc.loadDeck();
  MLc.deck.satb = true;
  assert.deepEqual(MLc.deck.slots[0].satbFix, { S: 76, A: 67, T: 60, B: 48 });
  assert.equal(MLc.deck.slots[1].ex.kind, "tritoneSub", "扩展和声 kind 不应被归并为 borrow");
  assert.deepEqual(MLc.deckMidis()[0], [76, 67, 60, 48]);

  // 移调至 Eb 回读：原 C 大三 satbFix 音高不再属于 Eb 大三，应自动失效重排
  const MLe = load(EL);
  MLe.loadDeck();
  MLe.deck.satb = true;
  const ebMidis = MLe.deckMidis()[0];
  const ebPcs = new Set(pcs(ebMidis));
  assert.ok(ebPcs.has(3) && ebPcs.has(7) && ebPcs.has(10), "移调 Eb 后旧 C 调 satbFix 应自动失效并重排为 Eb G Bb");
  assert.equal(MLe.deck.slots[0].satbFix, null);
  globalThis.localStorage.clear();
});

test("进行台：Lookahead 播放/暂停/续播、实时调速与节拍器 LED 闪烁", () => {
  const mockPlayerShim = `
    let __lastPlayerOpts = null;
    let __mockPlayer = null;
    function createLookaheadPlayer(opts){
      __lastPlayerOpts = opts;
      let playing = false, paused = false, bpm = opts.bpm, metro = !!opts.metronome, loop = !!opts.loop;
      __mockPlayer = {
        start(){
          playing = true; paused = false;
          if(opts.onBeat){
            opts.onBeat({beatIndex:0, bar:0, beatInBar:0, accent:2, time:0, beat:0});
            opts.onBeat({beatIndex:1, bar:0, beatInBar:1, accent:0, time:0, beat:1});
          }
          return true;
        },
        pause(){ if(!playing) return false; playing = false; paused = true; return true; },
        resume(){ if(!paused) return false; playing = true; paused = false; return true; },
        stop(){ playing = false; paused = false; },
        setBpm(v){ bpm = v; return bpm; },
        getBpm(){ return bpm; },
        setMetronome(v){ metro = !!v; return metro; },
        getMetronome(){ return metro; },
        setLoop(v){ loop = !!v; return loop; },
        isPlaying(){ return playing; },
        isPaused(){ return paused; },
      };
      return __mockPlayer;
    }
    const AUDIO_CTX = { currentTime: 0 };
  `;
  const ML = load(CI, null, mockPlayerShim);
  ML.deck.slots = [slot(0, { beats: 2 }), slot(4, { beats: 2 }), null, null, null, null, null, null];
  ML.toggleDeckMetronome(true);
  assert.equal(ML.deck.metronome, true);

  assert.equal(ML.playDeck(), true);
  assert.equal(ML.deck.playing, true);
  assert.equal(ML.deck.paused, false);
  assert.equal(ML.__getEl("metroLed").classList.contains("on"), true, "节拍器 onBeat 应点亮 #metroLed");
  assert.equal(ML.__getEl("metroLed").classList.contains("weak"), true, "弱拍应点亮 #metroLed.weak");

  // 播放中实时拖调 BPM
  ML.setDeckBpmLive(132);
  assert.equal(ML.deck.player.getBpm(), 132);

  // 暂停与续播
  assert.equal(ML.pauseDeck(), true);
  assert.equal(ML.deck.playing, false);
  assert.equal(ML.deck.paused, true);
  assert.equal(ML.resumeDeck(), true);
  assert.equal(ML.deck.playing, true);
  assert.equal(ML.deck.paused, false);

  // 暂停态修改槽位应自动作废旧 player
  assert.equal(ML.pauseDeck(), true);
  ML.deckAddDeg(2);
  assert.equal(ML.deck.paused, false, "暂停态改槽后应退出暂停态");
  assert.equal(ML.deck.player, null, "暂停态改槽后应作废旧 player");

  ML.stopDeck();
  assert.equal(ML.deck.playing, false);
  assert.equal(ML.deck.player, null);
});


test("进行台：#btnDockStagePin 联动 setStagePinned 并同步激活态", () => {
  let pinnedState = false;
  const pinShim = `
    function setStagePinned(v){
      state.stagePinned = !!v;
      document.body.classList.toggle("stage-pinned", state.stagePinned);
      return state.stagePinned;
    }
  `;
  const st = { voicing: "7", oct: 0, a4: 440, inv: 0, spread: "close", A: "ion", tone: CI, stagePinned: false };
  const ML = load(CI, st, pinShim);
  const btn = ML.__getEl("btnDockStagePin");
  assert.equal(typeof btn.onclick, "function", "#btnDockStagePin 应绑定点击事件");
  btn.onclick();
  assert.equal(st.stagePinned, true);
  ML.renderDeck();
  assert.equal(btn.classList.contains("on"), true);
  assert.equal(btn.getAttribute("aria-pressed"), "true");
  btn.onclick();
  assert.equal(st.stagePinned, false);
  ML.renderDeck();
  assert.equal(btn.classList.contains("on"), false);
  assert.equal(btn.getAttribute("aria-pressed"), "false");
  void pinnedState;
});

test("进行台：setDockHidden 彻底隐藏、自动收起抽屉、联动指标与隐藏态捕获角标刷新", () => {
  const metricsShim = `
    let __metricsCalls = 0;
    function syncPinnedStageMetrics(){ __metricsCalls++; return __metricsCalls; }
  `;
  const st = { voicing: "7", oct: 0, a4: 440, inv: 0, spread: "close", A: "ion", tone: CI, dockHidden: false };
  const ML = load(CI, st, metricsShim);

  // 先展开抽屉，再彻底隐藏：应自动收起抽屉并同步 body.dock-hidden / #btnTopDock / #dockRecallFab
  ML.deckExpand(true);
  assert.equal(ML.deck.expanded, true);
  assert.equal(ML.setDockHidden(true), true);
  assert.equal(ML.deck.expanded, false, "隐藏进行台应自动收起已展开的抽屉");
  assert.equal(ML.document.body.classList.contains("deck-expanded"), false);
  assert.equal(ML.document.body.classList.contains("dock-hidden"), true);
  assert.equal(st.dockHidden, true);
  assert.equal(ML.__getEl("btnTopDock").getAttribute("aria-pressed"), "false");
  assert.equal(ML.__getEl("btnTopDock").classList.contains("on"), false);
  assert.equal(ML.__getEl("dockRecallFab").hidden, false, "隐藏态应显示右下角召回浮标");
  assert.equal(ML.__getEl("deckDock").getAttribute("aria-hidden"), "true");

  // 隐藏态捕获和弦：正常写入并同步刷新 #deckBadge / #topDockCnt / #fabDockCnt
  ML.deck.slots = new Array(8).fill(null);
  assert.equal(ML.deckCaptureMidis([60, 64, 67]), true);
  assert.equal(ML.__getEl("deckBadge").textContent, "1");
  assert.equal(ML.__getEl("topDockCnt").textContent, "1");
  assert.equal(ML.__getEl("topDockCnt").hidden, false);
  assert.equal(ML.__getEl("fabDockCnt").textContent, "1");
  assert.equal(ML.__getEl("fabDockCnt").hidden, false);

  // 召回进行台
  assert.equal(ML.setDockHidden(false), false);
  assert.equal(ML.document.body.classList.contains("dock-hidden"), false);
  assert.equal(st.dockHidden, false);
  assert.equal(ML.__getEl("btnTopDock").getAttribute("aria-pressed"), "true");
  assert.equal(ML.__getEl("btnTopDock").classList.contains("on"), true);
  assert.equal(ML.__getEl("dockRecallFab").hidden, true, "恢复显示后应隐藏右下角召回浮标");

  // #btnDockHide 点击应触发隐藏
  const hideBtn = ML.__getEl("btnDockHide");
  assert.equal(typeof hideBtn.onclick, "function", "#btnDockHide 应绑定点击事件");
  hideBtn.onclick();
  assert.equal(ML.deck.hidden, true);
  assert.equal(ML.document.body.classList.contains("dock-hidden"), true);

  // 隐藏态直接调用 deckExpand(true) 应自动取消隐藏并展开
  assert.equal(ML.deckExpand(true), true);
  assert.equal(ML.deck.hidden, false);
  assert.equal(ML.document.body.classList.contains("dock-hidden"), false);
});
