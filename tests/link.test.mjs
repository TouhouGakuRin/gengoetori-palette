/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 分享链接编解码的测试（48-url-codec.js：不碰 DOM，直接 new Function 加载）
// 跑法：node tests/link.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const code = readFileSync(join(here, "..", "src", "js", "48-url-codec.js"), "utf8");
const API = new Function(
  code + "\nreturn {urlExToParam, urlExFromParam, urlDeckToParam, urlDeckFromParam, URL_CODEC_VERSION};"
)();

const isMode = id => id === "ion" || id === "dor";

const slot = (d, extra) => Object.assign(
  {m: null, d, n: null, inv: 0, spread: "close", beats: null, rest: false, ex: null}, extra);

test("编解码版本号是 2", () => {
  assert.equal(API.URL_CODEC_VERSION, 2);
});

test("普通槽位：级数 / 音数 / 转位 / 排列 / 拍数 原样回来", () => {
  const slots = [slot(0, {n: 4, inv: 2, spread: "open", beats: 3}), null, slot(5, {rest: true})];
  const back = API.urlDeckFromParam(API.urlDeckToParam(slots), isMode);
  assert.equal(back.length, 3);
  assert.deepEqual({d: back[0].d, n: back[0].n, inv: back[0].inv, sp: back[0].spread, b: back[0].beats},
    {d: 0, n: 4, inv: 2, sp: "open", b: 3});
  assert.equal(back[1], null);
  assert.equal(back[2].rest, true);
});

test("借来的和弦：根音 / 音高 / 拼写都保住，不会被还原成级数和弦", () => {
  const ex = {root: 1, tones: [1, 5, 8], ivs: [0, 4, 7], names: ["D♭", "F", "A♭"],
    kind: "borrow", roman: "♭II", symbol: ""};
  const back = API.urlDeckFromParam(API.urlDeckToParam([{...slot(0), ex}]), isMode);
  assert.equal(back[0].ex.root, 1);
  assert.deepEqual(back[0].ex.tones, [1, 5, 8]);
  assert.deepEqual(back[0].ex.ivs, [0, 4, 7]);
  assert.equal(back[0].ex.roman, "♭II");
  assert.equal(back[0].m, null, "ex 槽不能带级数，否则会被当成级数和弦读");
});

test("副属和弦的 kind 也能往返", () => {
  const ex = {root: 7, tones: [7, 11, 2], ivs: [0, 4, 7], names: [], kind: "secondary", roman: "V/V", symbol: "7"};
  const back = API.urlExFromParam(API.urlExToParam(ex));
  assert.equal(back.kind, "secondary");
  assert.equal(back.roman, "V/V");
});

test("坏数据丢掉那一格，不猜近似和弦", () => {
  assert.equal(API.urlDeckFromParam([{d: 99}], isMode)[0], null);
  assert.equal(API.urlDeckFromParam([{d: "x"}], isMode)[0], null);
  assert.equal(API.urlDeckFromParam([{x: {r: 0, t: []}}], isMode)[0], null);
  assert.equal(API.urlExFromParam({r: 0, t: []}), null);
});

test("不认识的调式 id 不写进槽位（否则渲染时找不到音阶）", () => {
  const back = API.urlDeckFromParam([{m: "no-such-mode", d: 0}], isMode);
  assert.equal(back[0].m, null);
  const ok = API.urlDeckFromParam([{m: "dor", d: 0}], isMode);
  assert.equal(ok[0].m, "dor");
});

test("借用与副属和弦：from / target / key 往返，且剔除危险字符", () => {
  const b = {root: 3, tones: [3, 7, 10], ivs: [0, 4, 7], names: ["E♭", "G", "B♭"],
    kind: "borrow", roman: "♭III", symbol: "E♭", from: "同主音小调<script>", key: "3,7,10"};
  const bBack = API.urlExFromParam(API.urlExToParam(b));
  assert.equal(bBack.from, "同主音小调script");
  assert.equal(bBack.key, "3,7,10");

  const s = {root: 2, tones: [2, 6, 9, 0], ivs: [0, 4, 7, 10], names: ["D", "F♯", "A", "C"],
    kind: "secondary", roman: "V7/V", symbol: "D7", target: "V", key: "0,2,6,9"};
  const sBack = API.urlExFromParam(API.urlExToParam(s));
  assert.equal(sBack.target, "V");
  assert.equal(sBack.key, "0,2,6,9");
});

test("缺 iv 时按 tones 兜底推导升序音程，极端 iv 被钳制", () => {
  const noIv = API.urlExFromParam({r: 0, t: [0, 4, 7]});
  assert.deepEqual(noIv.ivs, [0, 4, 7]);
  assert.equal(noIv.key, "0,4,7");

  const huge = API.urlExFromParam({r: 0, t: [0, 4, 7], iv: [-999, 4, 999999]});
  assert.deepEqual(huge.ivs, [-24, 4, 36]);
});

test("50-ui-export：applyHash 容错畸形 mt=、支持 b4/b7/pc/deck 标记、清除旧 chordEx、legacyDeckSlots 防 NaN", () => {
  const exportCode = readFileSync(join(here, "..", "src", "js", "50-ui-export.js"), "utf8");
  const MODES_MAP = {
    ion: { id: "ion", cn: "伊奥尼亚", pcs: [0,2,4,5,7,9,11] },
    penG: { id: "penG", cn: "宫调式", pcs: [0,2,4,7,9] },
  };
  const state = { A: "ion", tone: 0, voicing: "7", oct: 0, b4: 0, b7: 0, pentaChord: "tertian", chordEx: null };
  const deck = { slots: new Array(8).fill(null), meter: "4/4", satb: false, four: false, oct: 0 };
  const locationObj = { hash: "" };
  const env = new Function(
    "window", "document", "location", "history", "fetch", "state", "store", "deck",
    "DECK_N", "CHORD_MAX", "TONICS", "METERS", "byId", "clampDeg", "renderAll",
    code + "\n" + exportCode + "\nreturn { hashOfState, applyHash, legacyDeckSlots, getPending: () => chordExPending, escapeExportXml };"
  )(
    { addEventListener(){}, history: { replaceState(){} } },
    { addEventListener(){}, documentElement: { dataset: { theme: "dark" } }, querySelector(){ return null; } },
    locationObj,
    { replaceState(){} },
    () => Promise.reject(new Error("no-fetch")),
    state,
    { set(k, v){ state[k] = v; } },
    deck,
    8, 7,
    Array.from({ length: 12 }, (_, pc) => ({ pc, li: 0, acc: 0 })),
    [{ id: "4/4" }, { id: "3/4" }],
    id => MODES_MAP[id] || null,
    (d, m) => ((d % m.pcs.length) + m.pcs.length) % m.pcs.length,
    () => {}
  );

  // 1) 畸形 mt= 不抛 URIError
  locationObj.hash = "#m=ion&d2=[]&mt=%E0%A4%A";
  assert.doesNotThrow(() => env.applyHash());

  // 2) b4 / b7 / pentaChord / deck.satb / deck.four / deck.oct 往返
  state.A = "penG"; state.b4 = 5; state.b7 = 11; state.pentaChord = "quintal";
  deck.slots[0] = { m: "penG", d: 0, n: 3, inv: 0, spread: "close", beats: 2, rest: false, ex: null };
  deck.satb = true; deck.four = true; deck.oct = -1; deck.meter = "3/4";
  const h = env.hashOfState();
  assert.match(h, /b4=5/);
  assert.match(h, /b7=11/);
  assert.match(h, /pc=quintal/);
  assert.match(h, /ds=1/);
  assert.match(h, /df=1/);
  assert.match(h, /do=-1/);

  state.b4 = 0; state.b7 = 0; state.pentaChord = "tertian";
  deck.satb = false; deck.four = false; deck.oct = 0; deck.meter = "4/4";
  locationObj.hash = "#" + h;
  env.applyHash();
  assert.equal(state.b4, 5);
  assert.equal(state.b7, 11);
  assert.equal(state.pentaChord, "quintal");
  assert.equal(deck.satb, true);
  assert.equal(deck.four, true);
  assert.equal(deck.oct, -1);
  assert.equal(deck.meter, "3/4");

  // 3) 去掉 x= 后清除旧 state.chordEx 与 chordExPending
  state.chordEx = { root: 0, tones: [0, 4, 7], ivs: [0, 4, 7] };
  locationObj.hash = "#m=ion&t=0&v=7";
  assert.equal(env.applyHash(), true);
  assert.equal(state.chordEx, null);
  assert.equal(env.getPending(), false);

  // 4) legacyDeckSlots 收敛 d 且非数字字段不产生 NaN
  const leg = env.legacyDeckSlots("penG.9.abc.x.c.bad.0");
  assert.equal(leg[0].d, 4);
  assert.equal(leg[0].n, null);
  assert.equal(leg[0].inv, 0);
  assert.equal(leg[0].beats, null);

  // 5) SVG <title> XML 转义
  assert.equal(env.escapeExportXml('<A&B>"\''), "&lt;A&amp;B&gt;&quot;&#39;");

  // 6) 缺省省略参数反向往返：不含 b4/b7/pc/ds/df/do 的链接应复位默认值
  state.b4 = 6; state.b7 = 10; state.pentaChord = "quintal";
  deck.satb = true; deck.four = true; deck.oct = 2;
  const plainDeck = encodeURIComponent(JSON.stringify([{ m: "penG", d: 0 }]));
  locationObj.hash = `#m=penG&t=0&v=7&d2=${plainDeck}&mt=4%2F4`;
  env.applyHash();
  assert.equal(state.b4, 0);
  assert.equal(state.b7, 0);
  assert.equal(state.pentaChord, "tertian");
  assert.equal(deck.satb, false);
  assert.equal(deck.four, false);
  assert.equal(deck.oct, 0);

  // 7) d2 未知 o.m 回落 null 时按当前音阶（penG=5 音）长度收敛越界 o.d
  const badModeDeck = encodeURIComponent(JSON.stringify([{ m: "no-such-mode", d: 6 }, { m: "no-such-mode", d: 3 }]));
  locationObj.hash = `#m=penG&t=0&v=7&d2=${badModeDeck}`;
  env.applyHash();
  assert.equal(deck.slots[0], null, "未知 o.m 且 d=6 超出五声长度应被丢弃");
  assert.equal(deck.slots[1].m, null);
  assert.equal(deck.slots[1].d, 3);
});

test("v2.0 0.5 拍 / 1.5 拍与 6/8、12/8、5/4、7/8 拍号 URL 往返", () => {
  const halfSlots = [
    slot(0, { beats: 0.5 }),
    slot(3, { beats: 1.5 }),
    slot(4, { beats: 0.5, rest: true }),
    slot(0, { beats: 2 }),
  ];
  const decoded = API.urlDeckFromParam(API.urlDeckToParam(halfSlots), isMode);
  assert.equal(decoded[0].beats, 0.5);
  assert.equal(decoded[1].beats, 1.5);
  assert.equal(decoded[2].beats, 0.5);
  assert.equal(decoded[2].rest, true);
  assert.equal(decoded[3].beats, 2);

  const exportCode = readFileSync(join(here, "..", "src", "js", "50-ui-export.js"), "utf8");
  const MODES_MAP = { ion: { id: "ion", cn: "伊奥尼亚", pcs: [0,2,4,5,7,9,11] } };
  const state = { A: "ion", tone: 0, voicing: "7", oct: 0, b4: 0, b7: 0, pentaChord: "tertian", chordEx: null };
  const deck = { slots: new Array(8).fill(null), meter: "4/4", satb: false, four: false, oct: 0 };
  const locationObj = { hash: "" };
  const allMeters = [
    { id: "4/4" }, { id: "3/4" }, { id: "2/4" },
    { id: "6/8" }, { id: "12/8" }, { id: "5/4" }, { id: "7/8" },
  ];
  const env = new Function(
    "window", "document", "location", "history", "fetch", "state", "store", "deck",
    "DECK_N", "CHORD_MAX", "TONICS", "METERS", "byId", "clampDeg", "renderAll",
    code + "\n" + exportCode + "\nreturn { hashOfState, applyHash, MUSICXML_MIME, mimeForFilename };"
  )(
    { addEventListener(){}, history: { replaceState(){} } },
    { addEventListener(){}, documentElement: { dataset: { theme: "dark" } }, querySelector(){ return null; } },
    locationObj,
    { replaceState(){} },
    () => Promise.reject(new Error("no-fetch")),
    state,
    { set(k, v){ state[k] = v; } },
    deck,
    8, 7,
    Array.from({ length: 12 }, (_, pc) => ({ pc, li: 0, acc: 0 })),
    allMeters,
    id => MODES_MAP[id] || null,
    (d, m) => ((d % m.pcs.length) + m.pcs.length) % m.pcs.length,
    () => {}
  );

  for(const mt of ["6/8", "12/8", "5/4", "7/8"]){
    deck.slots = new Array(8).fill(null);
    deck.slots[0] = { m: "ion", d: 0, n: 4, inv: 0, spread: "close", beats: 0.5, rest: false, ex: null };
    deck.slots[1] = { m: "ion", d: 4, n: 4, inv: 0, spread: "close", beats: 1.5, rest: false, ex: null };
    deck.meter = mt;
    const h = env.hashOfState();
    deck.slots = new Array(8).fill(null);
    deck.meter = "4/4";
    locationObj.hash = "#" + h;
    env.applyHash();
    assert.equal(deck.meter, mt, `拍号 ${mt} 应完整往返`);
    assert.equal(deck.slots[0].beats, 0.5, `拍号 ${mt} 下 0.5 拍应完整往返`);
    assert.equal(deck.slots[1].beats, 1.5, `拍号 ${mt} 下 1.5 拍应完整往返`);
  }

  assert.equal(env.mimeForFilename("scale.musicxml"), "application/vnd.recordare.musicxml+xml;charset=utf-8");
  assert.equal(env.MUSICXML_MIME, "application/vnd.recordare.musicxml+xml;charset=utf-8");
});

test("外挂和弦：bassPc (bp) 与扩展和声 kind (neapolitanAug6/tritoneSub/negative 等) 往返且向后兼容", () => {
  const n6 = {
    root: 1,
    bassPc: 5,
    tones: [1, 5, 8],
    ivs: [0, 4, 7],
    names: ["D♭", "F", "A♭"],
    kind: "neapolitanAug6",
    roman: "♭II6",
    symbol: "D♭/F",
    from: "那不勒斯六和弦",
  };
  const param = API.urlExToParam(n6);
  assert.equal(param.bp, 5);
  assert.equal(param.k, "neapolitanAug6");
  const back = API.urlExFromParam(param);
  assert.equal(back.bassPc, 5);
  assert.equal(back.kind, "neapolitanAug6");
  assert.equal(back.roman, "♭II6");

  // 其他扩展和声类别也往返
  for(const kind of ["secDim", "tritoneSub", "modalInterchange", "negative"]){
    const p = API.urlExToParam({ root: 7, tones: [7, 11, 2], ivs: [0, 4, 7], kind, roman: "subV" });
    assert.equal(API.urlExFromParam(p).kind, kind);
  }

  // 旧链接无 bp、k 为数字 0/1 或非法字符串时向后兼容
  const legacy0 = API.urlExFromParam({ r: 0, t: [0, 4, 7], k: 0 });
  assert.equal(legacy0.kind, "borrow");
  assert.equal(legacy0.bassPc, undefined);
  const legacy1 = API.urlExFromParam({ r: 7, t: [7, 11, 2], k: 1 });
  assert.equal(legacy1.kind, "secondary");
  const unknownK = API.urlExFromParam({ r: 0, t: [0, 4, 7], k: "evil-kind" });
  assert.equal(unknownK.kind, "borrow");
});

test("50-ui-export：exportDeckMusicXml 透传 meter/bpm/layout/satb/four/oct/octOffset", () => {
  const exportCode = readFileSync(join(here, "..", "src", "js", "50-ui-export.js"), "utf8");
  const calls = [];
  const deck = {
    slots: [{ m: "ion", d: 0, n: 4, inv: 0, spread: "close", beats: 2, rest: false, ex: null }],
    meter: "6/8",
    satb: true,
    four: true,
    oct: -1,
  };
  const state = { A: "ion", tone: 0, oct: 1 };
  const meterObj = { id: "6/8", beats: 6, unit: 8, num: 6, den: 8, barLen: 3 };
  const env = new Function(
    "window", "document", "location", "history", "fetch", "state", "store", "deck",
    "byId", "baseMode", "tonicObj", "noteName", "deckMeter", "curBpm", "buildMusicXmlDeck",
    "URL", "Blob", "setTimeout", "clearTimeout",
    code + "\n" + exportCode + "\nreturn { exportDeckMusicXml };"
  )(
    { addEventListener(){}, history: { replaceState(){} } },
    {
      addEventListener(){},
      documentElement: { dataset: { theme: "dark" } },
      querySelector(){ return null; },
      getElementById(){ return null; },
      createElement(){ return { setAttribute(){}, classList: { add(){}, remove(){} }, click(){}, remove(){} }; },
      body: { appendChild(){} },
    },
    { hash: "" },
    { replaceState(){} },
    () => Promise.reject(new Error("no-fetch")),
    state,
    { set(){} },
    deck,
    () => ({ id: "ion", cn: "伊奥尼亚", pcs: [0,2,4,5,7,9,11] }),
    () => ({ id: "ion", cn: "伊奥尼亚", pcs: [0,2,4,5,7,9,11] }),
    () => ({ pc: 0, li: 0, acc: 0 }),
    () => "C",
    () => meterObj,
    () => 108,
    (slots, m, t, opts) => { calls.push(opts); return "<score-partwise version=\"4.0\"/>"; },
    { createObjectURL: () => "blob:mock", revokeObjectURL(){} },
    globalThis.Blob,
    () => 0,
    () => {}
  );

  env.exportDeckMusicXml();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].layout, "satb4");
  assert.equal(calls[0].satb, true);
  assert.equal(calls[0].four, true);
  assert.equal(calls[0].oct, 0);
  assert.equal(calls[0].octOffset, 0);
  assert.equal(calls[0].bpm, 108);
  assert.equal(calls[0].meter, meterObj);

  deck.four = false;
  deck.oct = 1;
  env.exportDeckMusicXml();
  assert.equal(calls[1].layout, "grand");
  assert.equal(calls[1].satb, true);
  assert.equal(calls[1].oct, 2);
  assert.equal(calls[1].octOffset, 2);
});
