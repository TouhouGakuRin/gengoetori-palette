/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · 全局设置的纯函数测试（音色表 / 新持久化键）
// 跑法：node tests/settings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const jsDir = join(here, "..", "src", "js");
const FILES = ["00-core-pitch.js", "01-core-scales.js", "05-store.js", "10-audio-engine.js"];

// localStorage 桩：只记内存，读写都过一遍
const LS = new Map();
const localStorageStub = {
  getItem: k => (LS.has(k) ? LS.get(k) : null),
  setItem: (k, v) => { LS.set(k, String(v)); },
  removeItem: k => { LS.delete(k); },
};

function load() {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state", "localStorage",
    code +
      "\nreturn {TIMBRES,timbreOf,setTimbre,timbreName,createStore,PERSIST_ENUM,PERSIST_KEY,read};"
  );
  return factory({ voicing: "7", inv: 0, spread: "close", oct: 0, a4: 440 }, localStorageStub);
}
const ML = load();

/* ---------- 音色表 ---------- */

test("音色表：十档主音色与两档兼容音色都在，且每种的字段齐全", () => {
  for(const k of ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine", "piano", "tri"]){
    const T = ML.TIMBRES[k];
    assert.ok(T, `缺音色 ${k}`);
    assert.ok(T.cn && T.en && T.hint, `${k} 缺名字或说明`);
    assert.ok(T.oscs.length >= 1, `${k} 至少一个分音`);
    assert.ok(T.attack >= 0 && T.decay > 0 && T.release > 0, `${k} 包络参数不合法`);
    assert.ok(T.hold >= 0 && T.hold <= 1, `${k} 的 hold 应在 0..1`);
    assert.ok(T.gain > 0 && T.gain <= 0.3, `${k} 的 gain 应在 (0, 0.3]`);
  }
});

test("音色表：分音从基频开始、倍频合法、幅度在 (0, 1]", () => {
  for(const k in ML.TIMBRES){
    const oscs = ML.TIMBRES[k].oscs;
    assert.equal(oscs[0][0], 1, `${k} 第一个分音必须是基频`);
    for(const [ratio, amp, type] of oscs){
      assert.ok(ratio > 0, `${k} 的分音倍频要大于 0`);
      assert.ok(amp > 0 && amp <= 1, `${k} 的幅度应在 (0, 1]`);
      const validType = ["sine", "triangle", "square", "sawtooth"].includes(type) || String(type).startsWith("wt:");
      assert.ok(validType, `${k} 波形不认识：${type}`);
    }
  }
});

test("音色：未知名字回落到音乐会三角钢琴，setTimbre 也只认表里的", () => {
  assert.equal(ML.timbreOf("nope").cn, ML.TIMBRES.grand.cn);
  assert.equal(ML.timbreName("grand"), ML.TIMBRES.grand.cn);
  ML.setTimbre("analog");
  assert.equal(ML.timbreName("analog"), ML.TIMBRES.analog.cn);
  ML.setTimbre("没有这个");
  assert.equal(ML.timbreOf("grand").cn, ML.TIMBRES.grand.cn);
});

/* ---------- 持久化键 ---------- */

test("持久化：timbre / accent 两个新键的枚举与存储名", () => {
  for(const k of ["tri", "piano", "ep", "organ", "sine"]){
    assert.ok(ML.PERSIST_ENUM.timbre.includes(k), `PERSIST_ENUM.timbre 应包含 ${k}`);
  }
  assert.ok(Array.isArray(ML.PERSIST_ENUM.accent) && ML.PERSIST_ENUM.accent.length >= 4);
  assert.equal(ML.PERSIST_KEY.timbre, "mlab-timbre");
  assert.equal(ML.PERSIST_KEY.accent, "mlab-accent");
});

test("持久化：写进去能读回来，非法的值读回来是 undefined", () => {
  const validAccent = ML.PERSIST_ENUM.accent[1] || ML.PERSIST_ENUM.accent[0];
  const st = ML.createStore({ timbre: "tri", accent: ML.PERSIST_ENUM.accent[0], a4: 440 });
  st.set("timbre", "organ");
  st.set("accent", validAccent);
  assert.equal(LS.get("mlab-timbre"), "organ");
  assert.equal(LS.get("mlab-accent"), validAccent);
  assert.equal(ML.read("timbre"), "organ");
  assert.equal(ML.read("accent"), validAccent);

  LS.set("mlab-timbre", "guitar");
  assert.equal(ML.read("timbre"), undefined, "枚举外的音色要当没存过");
});

test("持久化：load() 把两个键读回来，越界的值被忽略", () => {
  const validAccent = ML.PERSIST_ENUM.accent[ML.PERSIST_ENUM.accent.length - 1];
  LS.set("mlab-timbre", "ep");
  LS.set("mlab-accent", validAccent);
  LS.set("mlab-a4", "999");
  const st = ML.createStore({ timbre: "tri", accent: ML.PERSIST_ENUM.accent[0], a4: 440 });
  st.load();
  assert.equal(st.get("timbre"), "ep");
  assert.equal(st.get("accent"), validAccent);
  assert.equal(st.get("a4"), 440, "A4 超出 400..480 应保持默认");
});

test("设置面板：renderSettings 刷新数据面板，#setA4 空串回退原值不误钳 400", () => {
  const settingsCode = readFileSync(join(jsDir, "51-ui-settings.js"), "utf8");
  let refreshed = 0;
  const a4El = { value: "440", onchange: null };
  const els = { "#setA4": a4El };
  const state = { a4: 442, timbre: "tri", tuning: "et", drone: false, theme: "dark", accent: "ice" };
  const st = ML.createStore(state);
  const api = new Function(
    "$", "document", "state", "store", "timbreName", "timbreOf", "setTimbre",
    "setTuning", "droneOn", "droneOff", "tonicObj", "renderAll", "uiRegister", "refreshDataPanel",
    settingsCode + "\nreturn { renderSettings };"
  )(
    sel => els[sel] || null,
    { documentElement: { dataset: {} }, activeElement: null, querySelector: () => null },
    st.all(), st,
    k => k, () => ({ hint: "" }), () => {}, () => {}, () => {}, () => {},
    () => ({ pc: 0 }), () => {}, () => {},
    () => { refreshed++; }
  );

  api.renderSettings();
  assert.equal(refreshed, 1, "renderSettings 应调用 refreshDataPanel()");
  assert.equal(a4El.value, 442);

  a4El.value = "   ";
  a4El.onchange();
  assert.equal(st.get("a4"), 442, "空串不应把 A4 钳到 400");
  assert.equal(a4El.value, 442);
});

test("MIDI BPM：curBpm/setBpm 双向同步 #midiBpm/#deckBpm 并持久化 mlab-bpm", () => {
  LS.clear();
  const midiCode = readFileSync(join(jsDir, "49-ui-midi.js"), "utf8");
  const midiIn = { value: "96", onchange: null };
  const deckIn = { value: "96", onchange: null };
  const els = { "#midiBpm": midiIn, "#deckBpm": deckIn };
  const api = new Function(
    "$", "document", "localStorage", "state", "TPQ", "byId", "activeMode", "tonicObj",
    "noteName", "chordVoicing", "buildMidi", "spell", "accStr", "IONIAN", "uiRegister",
    midiCode + "\nreturn { curBpm, setBpm };"
  )(
    sel => els[sel] || null,
    { activeElement: null, createElement: () => ({}), body: { appendChild(){} } },
    localStorageStub,
    { A: "ion", oct: 0 }, 480,
    () => ({ id: "ion", cn: "伊奥尼亚", n: "Ionian", pcs: [0,2,4,5,7,9,11] }),
    () => ({ id: "ion", cn: "伊奥尼亚", n: "Ionian", pcs: [0,2,4,5,7,9,11] }),
    () => ({ pc: 0, li: 0, acc: 0 }), () => "C", () => ({ off: [0,4,7] }),
    () => new Uint8Array(), () => [], () => "", [0,2,4,5,7,9,11], () => {}
  );

  assert.equal(api.setBpm(128), 128);
  assert.equal(midiIn.value, "128");
  assert.equal(deckIn.value, "128");
  assert.equal(LS.get("mlab-bpm"), "128");

  assert.equal(api.setBpm(999), 240);
  assert.equal(api.curBpm(), 240);
  assert.equal(deckIn.value, "240");
});

test("设置面板 v2.0：4 主题、旧主色迁移、syncMap/syncPianoStageTheme 与 reverb 同步", () => {
  LS.clear();
  const settingsCode = readFileSync(join(jsDir, "51-ui-settings.js"), "utf8");
  const revEl = { value: "20", oninput: null, onchange: null };
  const ptqRevEl = { value: "20" };
  const els = { "#setReverb": revEl, "#ptqReverb": ptqRevEl };
  const docEl = { dataset: {} };
  let mapSynced = 0;
  let stageTheme = "";
  let engineMix = -1;
  const state = { a4: 440, timbre: "grand", tuning: "et", drone: false, theme: "slate", accent: "violet", reverb: 0.2 };
  const st = ML.createStore(state);

  const api = new Function(
    "$", "document", "localStorage", "state", "store", "timbreName", "timbreOf", "setTimbre",
    "setTuning", "setReverbMix", "getReverbMix", "droneOn", "droneOff", "tonicObj",
    "renderAll", "uiRegister", "refreshDataPanel", "syncMap", "syncPianoStageTheme",
    settingsCode + "\nreturn { applySkin, renderSettings, applyReverbMix, normalizeTheme, normalizeAccent, THEME_OPTS, ACCENTS, TIMBRE_ORDER };"
  )(
    sel => els[sel] || null,
    { documentElement: docEl, activeElement: null, querySelector: () => null },
    localStorageStub,
    st.all(), st,
    k => k, () => ({ hint: "" }), () => {}, () => {},
    v => { engineMix = v; return v; }, () => 0.2,
    () => {}, () => {}, () => ({ pc: 0 }), () => {}, () => {}, () => {},
    () => { mapSynced++; },
    t => { stageTheme = t; }
  );

  // 1) 4 主题与 10 档主音色清单
  assert.deepEqual(api.THEME_OPTS.map(x => x.id), ["light", "dark", "slate", "carbon"]);
  assert.deepEqual(api.ACCENTS.map(x => x.id), ["cobalt", "vermilion", "celadon", "ochre"]);
  assert.equal(api.ACCENTS[0].swatch, "#789ab8");
  assert.equal(api.TIMBRE_ORDER.length, 10);
  for(const k of ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine"]){
    assert.ok(api.TIMBRE_ORDER.includes(k), `TIMBRE_ORDER 应包含 ${k}`);
  }

  // 2) 旧主色迁移
  assert.equal(api.normalizeAccent("ice"), "cobalt");
  assert.equal(api.normalizeAccent("blue"), "cobalt");
  assert.equal(api.normalizeAccent("violet"), "cobalt");
  assert.equal(api.normalizeAccent("mint"), "celadon");
  assert.equal(api.normalizeAccent("amber"), "ochre");
  assert.equal(api.normalizeAccent("rose"), "vermilion");

  // 3) applySkin 落 4 主题 + 迁移主色 + 同步星图和钢琴台主题
  api.applySkin();
  assert.equal(docEl.dataset.theme, "slate");
  assert.equal(docEl.dataset.accent, "cobalt");
  assert.equal(mapSynced, 1);
  assert.equal(stageTheme, "slate");

  st.all().theme = "carbon";
  api.applySkin();
  assert.equal(docEl.dataset.theme, "carbon");
  assert.equal(stageTheme, "carbon");

  // 4) #setReverb 拖调/输入联动 setReverbMix 与 #ptqReverb，并夹取 0..60%
  api.renderSettings();
  assert.equal(revEl.value, "20");
  revEl.value = "45";
  revEl.onchange();
  assert.equal(engineMix, 0.45);
  assert.equal(LS.get("mlab-reverb"), "0.45");
  assert.equal(ptqRevEl.value, "45");

  revEl.value = "95";
  revEl.onchange();
  assert.equal(engineMix, 0.6);
  assert.equal(revEl.value, "60");
});

test("MIDI 导出：#btnMidiDeck 与 7 拍号 opts.meter 传入 buildMidi", () => {
  LS.clear();
  const midiCode = readFileSync(join(jsDir, "49-ui-midi.js"), "utf8");
  const btnDeck = { onclick: null };
  const els = { "#btnMidiDeck": btnDeck };
  const calls = [];
  const deck = { meter: "7/8" };

  new Function(
    "$", "document", "localStorage", "state", "deck", "TPQ", "byId", "activeMode", "baseMode",
    "tonicObj", "noteName", "chordVoicing", "buildMidi", "meterOf", "deckSeq", "midiDeckNotes",
    "saveBlob", "spell", "accStr", "IONIAN", "uiRegister", "toast",
    midiCode
  )(
    sel => els[sel] || null,
    { activeElement: null, createElement: () => ({}), body: { appendChild(){} } },
    localStorageStub,
    { A: "ion", oct: 0 }, deck, 480,
    () => ({ id: "ion", cn: "伊奥尼亚", n: "Ionian", pcs: [0,2,4,5,7,9,11] }),
    () => ({ id: "ion", cn: "伊奥尼亚", n: "Ionian", pcs: [0,2,4,5,7,9,11] }),
    () => ({ id: "ion", cn: "伊奥尼亚", n: "Ionian", pcs: [0,2,4,5,7,9,11] }),
    () => ({ pc: 0, li: 0, acc: 0 }), () => "C", () => ({ off: [0,4,7] }),
    (notes, bpm, name, opts) => { calls.push({ notes, bpm, name, opts }); return new Uint8Array([1, 2]); },
    id => ({ id, beats: id === "7/8" ? 7 : 6, unit: 8 }),
    () => [{ d: 0 }],
    () => [{ t: 0, d: 480, m: 60, v: 88 }],
    () => {},
    () => [], () => "", [0,2,4,5,7,9,11], () => {}, () => {}
  );

  assert.equal(typeof btnDeck.onclick, "function");
  btnDeck.onclick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.meter.id, "7/8");
  assert.equal(calls[0].opts.meter.beats, 7);
  assert.equal(calls[0].opts.meter.unit, 8);

  deck.meter = "6/8";
  btnDeck.onclick();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].opts.meter.id, "6/8");
  assert.equal(calls[1].opts.meter.beats, 6);
});

test("05-store + 51-ui-settings 合并作用域零重名冲突，syncThemeBtn 完整渲染四主题中文名", () => {
  LS.clear();
  const storeCode = readFileSync(join(jsDir, "05-store.js"), "utf8");
  const settingsCode = readFileSync(join(jsDir, "51-ui-settings.js"), "utf8");
  const btnTheme = { innerHTML: "", textContent: "" };
  const docEl = { dataset: {} };
  const state = { a4: 440, timbre: "tri", tuning: "et", drone: false, theme: "dark", accent: "cobalt", reverb: 0.2 };

  const api = new Function(
    "$", "document", "localStorage", "state", "icon",
    "timbreName", "timbreOf", "setTimbre", "setTuning", "setReverbMix", "getReverbMix",
    "droneOn", "droneOff", "tonicObj", "renderAll", "uiRegister", "refreshDataPanel",
    storeCode + "\n" + settingsCode + "\nreturn { applySkin, normalizeAccent };"
  )(
    () => null,
    {
      documentElement: docEl,
      activeElement: null,
      querySelector: sel => (sel === "#btnTheme" ? btnTheme : null),
    },
    localStorageStub,
    state,
    name => `<svg data-ico="${name}"/>`,
    k => k, () => ({ hint: "" }), () => {}, () => {}, () => 0.2, () => 0.2,
    () => {}, () => {}, () => ({ pc: 0 }), () => {}, () => {}, () => {}
  );

  // 合并作用域下旧主色迁移仍正常
  assert.equal(api.normalizeAccent("violet"), "cobalt");
  assert.equal(api.normalizeAccent("mint"), "celadon");

  // 四主题按钮分别渲染对应中文名与 sun/moon 图标
  const expected = [
    ["light",  "暖纸", "moon"],
    ["dark",   "墨岩", "sun"],
    ["slate",  "青石", "sun"],
    ["carbon", "炭黑", "sun"],
  ];
  for(const [themeId, cn, icoName] of expected){
    state.theme = themeId;
    api.applySkin();
    assert.equal(docEl.dataset.theme, themeId);
    assert.ok(btnTheme.innerHTML.includes(cn), `主题 ${themeId} 按钮应包含「${cn}」`);
    assert.ok(btnTheme.innerHTML.includes(`data-ico="${icoName}"`), `主题 ${themeId} 应使用 ${icoName} 图标`);
  }
});

test("设置面板 Attack/Release：#setAttack/#setRelease 双向同步 #ptqAttack/#ptqRelease、store 与引擎包络", () => {
  LS.clear();
  const settingsCode = readFileSync(join(jsDir, "51-ui-settings.js"), "utf8");
  const setAtk = { value: "15", oninput: null, onchange: null, addEventListener(){} };
  const setRel = { value: "320", oninput: null, onchange: null, addEventListener(){} };
  const ptqAtk = { value: "15" };
  const ptqRel = { value: "320" };
  const els = {
    "#setAttack": setAtk,
    "#setRelease": setRel,
    "#ptqAttack": ptqAtk,
    "#ptqRelease": ptqRel,
  };
  const scrubCalls = [];
  let envAtk = 15;
  let envRel = 320;
  const state = {
    a4: 440, timbre: "tri", tuning: "et", drone: false,
    theme: "dark", accent: "cobalt", reverb: 0.2,
    attackMs: 15, releaseMs: 320,
  };
  const storeCalls = [];
  const storeStub = {
    set(k, v){ state[k] = v; storeCalls.push([k, v]); return v; },
    get(k){ return state[k]; },
  };

  const api = new Function(
    "$", "document", "localStorage", "state", "store",
    "timbreName", "timbreOf", "setTimbre", "setTuning",
    "setReverbMix", "getReverbMix", "setEnvAttack", "getEnvAttack", "setEnvRelease", "getEnvRelease",
    "bindScrubNumber", "droneOn", "droneOff", "tonicObj", "renderAll", "uiRegister", "refreshDataPanel",
    settingsCode + "\nreturn { renderSettings, resetSettings };"
  )(
    sel => els[sel] || null,
    { documentElement: { dataset: {} }, activeElement: null, querySelector: () => null },
    localStorageStub,
    state, storeStub,
    k => k, () => ({ hint: "" }), () => {}, () => {},
    () => 0.2, () => 0.2,
    v => { envAtk = v; return v; }, () => envAtk,
    v => { envRel = v; return v; }, () => envRel,
    (el, opts) => { scrubCalls.push({ el, opts }); },
    () => {}, () => {}, () => ({ pc: 0 }), () => {}, () => {}, () => {}
  );

  api.renderSettings();
  assert.equal(setAtk.value, "15");
  assert.equal(setRel.value, "320");
  assert.equal(scrubCalls.length, 2, "#setAttack 与 #setRelease 应接入 bindScrubNumber");
  assert.equal(scrubCalls[0].opts.min, 5);
  assert.equal(scrubCalls[0].opts.max, 250);
  assert.equal(scrubCalls[0].opts.step, 1);
  assert.equal(scrubCalls[0].opts.defaultVal, 15);
  assert.equal(scrubCalls[1].opts.min, 60);
  assert.equal(scrubCalls[1].opts.max, 2000);
  assert.equal(scrubCalls[1].opts.step, 10);
  assert.equal(scrubCalls[1].opts.defaultVal, 320);

  // 正常修改 + 同步 #ptqAttack/#ptqRelease + store + localStorage + audio engine
  setAtk.value = "42";
  setAtk.onchange();
  assert.equal(envAtk, 42);
  assert.equal(state.attackMs, 42);
  assert.equal(ptqAtk.value, "42");
  assert.equal(LS.get("mlab-attack"), "42");
  assert.ok(storeCalls.some(([k, v]) => k === "attackMs" && v === 42));

  setRel.value = "680";
  setRel.onchange();
  assert.equal(envRel, 680);
  assert.equal(state.releaseMs, 680);
  assert.equal(ptqRel.value, "680");
  assert.equal(LS.get("mlab-release"), "680");
  assert.ok(storeCalls.some(([k, v]) => k === "releaseMs" && v === 680));

  // 越界钳制
  setAtk.value = "999";
  setAtk.onchange();
  assert.equal(envAtk, 250);
  assert.equal(setAtk.value, "250");
  setRel.value = "10";
  setRel.onchange();
  assert.equal(envRel, 60);
  assert.equal(setRel.value, "60");

  // 恢复默认
  api.resetSettings();
  assert.equal(envAtk, 15);
  assert.equal(envRel, 320);
  assert.equal(ptqAtk.value, "15");
  assert.equal(ptqRel.value, "320");
});

test("全局主音量与 10 档音色：applyMasterVolume 三处联动、静音图标切换、#setVol 双击复位与默认音色 grand", () => {
  LS.clear();
  const settingsCode = readFileSync(join(jsDir, "51-ui-settings.js"), "utf8");
  const mkClassList = () => {
    const s = new Set();
    return { toggle(c, on){ if(on) s.add(c); else s.delete(c); }, has: c => s.has(c) };
  };
  const topWrap = { classList: mkClassList() };
  const masterVol = { value: "100", style: { setProperty(){} } };
  const masterVolVal = { textContent: "100%" };
  const btnMute = { innerHTML: "", title: "", classList: mkClassList(), attrs: {}, setAttribute(k, v){ this.attrs[k] = v; } };
  const setVol = { value: "100", type: "range", oninput: null, onchange: null, ondblclick: null, style: { setProperty(){} } };
  const setVolVal = { textContent: "100%" };
  const ptqVol = { value: "100" };
  const ptqTimbre = { value: "grand" };
  const els = {
    "#topVolWrap": topWrap,
    "#masterVol": masterVol,
    "#masterVolVal": masterVolVal,
    "#btnMute": btnMute,
    "#setVol": setVol,
    "#setVolVal": setVolVal,
    "#ptqVol": ptqVol,
    "#ptqTimbre": ptqTimbre,
  };
  let engVol = 100, engMuted = false, engTimbre = "grand";
  const storeLog = [];
  const state = {
    a4: 440, timbre: "analog", tuning: "et", drone: false,
    theme: "dark", accent: "cobalt", reverb: 0.2,
    attackMs: 15, releaseMs: 320, volume: 100, muted: false,
  };
  const storeStub = {
    set(k, v){ state[k] = v; storeLog.push([k, v]); return v; },
    get(k){ return state[k]; },
  };

  const api = new Function(
    "$", "document", "localStorage", "state", "store", "icon",
    "timbreName", "timbreOf", "setTimbre", "setTuning",
    "setMasterVolume", "getMasterVolume", "setMuted", "isMuted",
    "setReverbMix", "getReverbMix", "setEnvAttack", "getEnvAttack", "setEnvRelease", "getEnvRelease",
    "droneOn", "droneOff", "tonicObj", "renderAll", "uiRegister", "refreshDataPanel",
    settingsCode + "\nreturn { applyMasterVolume, renderSettings, resetSettings, TIMBRE_GROUPS, TIMBRE_ORDER };"
  )(
    sel => els[sel] || null,
    { documentElement: { dataset: {} }, activeElement: null, querySelector: () => null },
    localStorageStub,
    state, storeStub,
    name => `<svg data-ico="${name}"/>`,
    k => k, () => ({ hint: "" }), v => { engTimbre = v; }, () => {},
    v => { engVol = v; return v; }, () => engVol,
    m => { engMuted = !!m; return engMuted; }, () => engMuted,
    () => 0.2, () => 0.2, () => 15, () => 15, () => 320, () => 320,
    () => {}, () => {}, () => ({ pc: 0 }), () => {}, () => {}, () => {}
  );

  // 1) 10 档主音色分组完整
  assert.equal(api.TIMBRE_GROUPS.length, 2);
  assert.deepEqual(api.TIMBRE_GROUPS[0].ids, ["grand", "ep", "harpsi", "organ", "pad"]);
  assert.deepEqual(api.TIMBRE_GROUPS[1].ids, ["analog", "fm_ep", "strings", "lead", "sine"]);

  // 2) applyMasterVolume 钳制 0..150 并同步顶栏/设置/演奏台
  api.applyMasterVolume(180, false);
  assert.equal(engVol, 150);
  assert.equal(engMuted, false);
  assert.equal(masterVol.value, "150");
  assert.equal(setVol.value, "150");
  assert.equal(ptqVol.value, "150");
  assert.equal(masterVolVal.textContent, "150%");
  assert.equal(setVolVal.textContent, "150%");
  assert.ok(btnMute.innerHTML.includes('data-ico="volume"'));
  assert.equal(LS.get("mlab-volume"), "150");
  assert.equal(LS.get("mlab-muted"), "0");

  // 3) 静音切换：图标切 volume-mute，#btnMute 挂 .is-muted，读数显示「静音」
  api.applyMasterVolume(null, true);
  assert.equal(engMuted, true);
  assert.equal(masterVolVal.textContent, "静音");
  assert.equal(setVolVal.textContent, "静音");
  assert.ok(btnMute.innerHTML.includes('data-ico="volume-mute"'));
  assert.equal(btnMute.attrs["aria-pressed"], "true");
  assert.equal(btnMute.classList.has("is-muted"), true);
  assert.equal(topWrap.classList.has("is-muted"), true);
  assert.equal(LS.get("mlab-muted"), "1");

  // 4) #setVol 双击复位 100% 且取消静音，移除 .is-muted
  api.renderSettings();
  setVol.ondblclick();
  assert.equal(engVol, 100);
  assert.equal(engMuted, false);
  assert.equal(btnMute.classList.has("is-muted"), false);
  assert.equal(masterVolVal.textContent, "100%");

  // 5) resetSettings 恢复默认音色 grand 与音量 100%
  api.applyMasterVolume(60, true);
  api.resetSettings();
  assert.equal(engTimbre, "grand");
  assert.equal(state.timbre, "grand");
  assert.equal(engVol, 100);
  assert.equal(engMuted, false);
  assert.ok(storeLog.some(([k, v]) => k === "volume" && v === 100));
});

test("v2.2 新增 6 个持久化键枚举/读取校验与设置页 #setAboutSec 版本同步", () => {
  LS.clear();
  assert.deepEqual(ML.PERSIST_ENUM.funcKeyMode, ["major", "minor"]);
  assert.deepEqual(ML.PERSIST_ENUM.funcNotation, ["tsd", "roman"]);
  assert.deepEqual(ML.PERSIST_ENUM.trailMinNotes, [1, 3]);
  assert.equal(ML.PERSIST_KEY.chordShowSymbol, "mlab-chord-show-symbol");
  assert.equal(ML.PERSIST_KEY.chordShowFunc, "mlab-chord-show-func");
  assert.equal(ML.PERSIST_KEY.funcKeyMode, "mlab-func-key-mode");
  assert.equal(ML.PERSIST_KEY.funcNotation, "mlab-func-notation");
  assert.equal(ML.PERSIST_KEY.trailMinNotes, "mlab-trail-min-notes");
  assert.equal(ML.PERSIST_KEY.dockHidden, "mlab-dock-hidden");

  const st = ML.createStore({});
  st.set("chordShowSymbol", false);
  // 禁止双关：symbol 已为 false 时再关 func 应被拒绝
  st.set("chordShowFunc", false);
  assert.equal(st.get("chordShowFunc"), true);
  st.set("chordShowSymbol", true);
  st.set("chordShowFunc", false);
  st.set("funcKeyMode", "minor");
  st.set("funcNotation", "roman");
  st.set("trailMinNotes", 3);
  st.set("dockHidden", true);
  assert.equal(ML.read("chordShowSymbol"), true);
  assert.equal(ML.read("chordShowFunc"), false);
  assert.equal(ML.read("funcKeyMode"), "minor");
  assert.equal(ML.read("funcNotation"), "roman");
  assert.equal(ML.read("trailMinNotes"), 3);
  assert.equal(ML.read("dockHidden"), true);

  LS.set("mlab-chord-show-symbol", "invalid");
  LS.set("mlab-func-key-mode", "lydian");
  LS.set("mlab-func-notation", "num");
  LS.set("mlab-trail-min-notes", "4");
  LS.set("mlab-dock-hidden", "bad");
  assert.equal(ML.read("chordShowSymbol"), undefined);
  assert.equal(ML.read("funcKeyMode"), undefined);
  assert.equal(ML.read("funcNotation"), undefined);
  assert.equal(ML.read("trailMinNotes"), undefined);
  assert.equal(ML.read("dockHidden"), undefined);

  // 设置页 #setAboutSec 版本号动态同步兼容
  const settingsCode = readFileSync(join(jsDir, "51-ui-settings.js"), "utf8");
  const verSpan = { textContent: "v__VERSION__" };
  const aboutSec = {
    dataset: {},
    textContent: "幻歌鸟调色盘 · © 2026 TouhouGakurin · 代码 MIT · v__VERSION__",
    innerHTML: "<span>幻歌鸟调色盘 · 代码 MIT</span><span class=\"setver\">v__VERSION__</span>",
    querySelectorAll: () => [verSpan],
  };
  const aboutVer = { textContent: "" };
  const els = { "#setAboutSec": aboutSec, "#setAboutVer": aboutVer };
  const s = { a4: 440, timbre: "grand", tuning: "et", drone: false, theme: "dark", accent: "cobalt", reverb: 0.2 };
  const sStore = ML.createStore(s);

  const api = new Function(
    "$", "document", "localStorage", "state", "store", "APP_VERSION",
    "timbreName", "timbreOf", "setTimbre", "setTuning", "droneOn", "droneOff", "tonicObj",
    "renderAll", "uiRegister", "refreshDataPanel",
    settingsCode + "\nreturn { renderSettings, syncAboutSection };"
  )(
    sel => els[sel] || null,
    { documentElement: { dataset: {} }, activeElement: null, querySelector: () => null },
    localStorageStub,
    sStore.all(), sStore, "2.2.0",
    k => k, () => ({ hint: "" }), () => {}, () => {}, () => {}, () => {},
    () => ({ pc: 0 }), () => {}, () => {}, () => {}
  );

  api.renderSettings();
  assert.equal(aboutSec.dataset.version, "2.2.0");
  assert.equal(verSpan.textContent, "v2.2.0");
  assert.equal(aboutVer.textContent, "v2.2.0");
  assert.ok(aboutSec.innerHTML.includes("v2.2.0"));
  assert.ok(!aboutSec.innerHTML.includes("__VERSION__"));
});
