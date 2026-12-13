/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 状态仓库 + 音频计划 的测试
// 跑法：node tests/state.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const jsDir = join(here, "..", "src", "js");

// --- 把 localStorage 换成内存版，测试才能检查“写了什么” ---
const LS = {
  d: {},
  getItem(k){ return Object.prototype.hasOwnProperty.call(this.d, k) ? this.d[k] : null; },
  setItem(k, v){ this.d[k] = String(v); },
  removeItem(k){ delete this.d[k]; },
  clear(){ this.d = {}; },
};
globalThis.localStorage = LS;

const FILES = [
  "00-core-pitch.js",
  "01-core-scales.js",
  "02-core-chords.js",
  "03-core-theory.js",
  "04-core-midi.js",
  "05-store.js",
  "10-audio-engine.js",
];

function load(stateStub) {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {createStore,planScale,planChord,planDegree,freqOf,A4_DEFAULT,chordVoicing,spell,MODES,TONICS,PERSIST_KEY};"
  );
  return factory(stateStub || { voicing: "7", oct: 0, a4: 440, inv: 0, spread: "close" });
}
const ML = load();

/* ---------------- store ---------------- */

test("store：set 改值并通知一次，同值不通知", () => {
  const s = ML.createStore({ a: 1 });
  let n = 0;
  s.subscribe(() => n++);
  s.set("a", 2);
  s.set("a", 2);
  assert.equal(s.get("a"), 2);
  assert.equal(n, 1, "同值不应该再通知");
  s.set("a", 3);
  assert.equal(n, 2);
});

test("store：all() 返回的就是 state 本体（老代码直接改也能读回来）", () => {
  const s = ML.createStore({ a: 1 });
  const data = s.all();
  data.a = 9;
  assert.equal(s.get("a"), 9);
});

test("store：按表持久化，键名与类型都对", () => {
  LS.clear();
  const s = ML.createStore({ oct: 0, a4: 440, voicing: "7" });
  s.set("oct", 1);
  s.set("a4", 442.5);
  s.set("voicing", "3");
  assert.equal(LS.getItem("mlab-oct"), "1");
  assert.equal(LS.getItem("mlab-a4"), "442.5");
  assert.equal(LS.getItem("mlab-voicing"), "3");
});

test("store：范围与枚举守卫生效", () => {
  const s = ML.createStore({ oct: 0, a4: 440, inv: 0, voicing: "7", spread: "close", theme: "dark" });
  s.set("oct", 9);   assert.equal(s.get("oct"), 2);
  s.set("oct", -9);  assert.equal(s.get("oct"), -2);
  s.set("a4", 999);  assert.equal(s.get("a4"), 480);
  s.set("a4", 100);  assert.equal(s.get("a4"), 400);
  s.set("inv", 7);   assert.equal(s.get("inv"), 3);
  s.set("voicing", "5"); assert.equal(s.get("voicing"), "7", "非法枚举应被忽略");
  s.set("spread", "wide"); assert.equal(s.get("spread"), "close");
});

test("store：load 只接受合法值", () => {
  LS.clear();
  const s1 = ML.createStore({ oct: 0, a4: 440, voicing: "7", spread: "close", inv: 0, theme: "dark" });
  s1.set("oct", 2); s1.set("a4", 432); s1.set("voicing", "3");
  const s2 = ML.createStore({ oct: 0, a4: 440, voicing: "7", spread: "close", inv: 0, theme: "dark" });
  s2.load();
  assert.deepEqual([s2.get("oct"), s2.get("a4"), s2.get("voicing")], [2, 432, "3"]);

  LS.clear();
  LS.setItem("mlab-oct", "9");        // 越界
  LS.setItem("mlab-a4", "abc");       // 非数字
  LS.setItem("mlab-voicing", "5");    // 非法枚举
  LS.setItem("mlab-theme", "light");  // 合法
  const s3 = ML.createStore({ oct: 0, a4: 440, voicing: "7", spread: "close", inv: 0, theme: "dark" });
  s3.load();
  assert.deepEqual([s3.get("oct"), s3.get("a4"), s3.get("voicing")], [0, 440, "7"]);
  assert.equal(s3.get("theme"), "light");
});

test("store：五声偏音 b4/b7 纳入持久化并做枚举守卫", () => {
  LS.clear();
  const s1 = ML.createStore({ b4: 0, b7: 0 });
  s1.set("b4", 5);
  s1.set("b7", 11);
  assert.equal(LS.getItem("mlab-b4"), "5");
  assert.equal(LS.getItem("mlab-b7"), "11");
  s1.set("b4", 99);
  s1.set("b7", 7);
  assert.equal(s1.get("b4"), 5, "非法 b4 应被忽略");
  assert.equal(s1.get("b7"), 11, "非法 b7 应被忽略");

  const s2 = ML.createStore({ b4: 0, b7: 0 });
  s2.load();
  assert.equal(s2.get("b4"), 5);
  assert.equal(s2.get("b7"), 11);
});

test("store：suspendSessionSave 阻止 saveSession 覆写已清空的 localStorage", () => {
  LS.clear();
  const s = ML.createStore({ A: "dor", tone: 2, B: "ion", chord: 3, pentaChord: "tertian", b4: 5, b7: 0 });
  s.saveSession();
  assert.equal(LS.getItem("mlab-A"), "dor");
  LS.clear();
  s.suspendSessionSave();
  s.saveSession();
  assert.equal(LS.getItem("mlab-A"), null, "暂停后不得再写回旧会话键");
  assert.equal(LS.getItem("mlab-tone"), null);
});

test("store：v2.0 四主题、旧主色平滑迁移与 8 音色枚举校验", () => {
  LS.clear();
  const s = ML.createStore({ theme: "dark", accent: "cobalt", timbre: "tri" });
  for(const th of ["light", "dark", "slate", "carbon"]){
    s.set("theme", th);
    assert.equal(s.get("theme"), th);
    assert.equal(LS.getItem("mlab-theme"), th);
  }
  s.set("theme", "neon");
  assert.equal(s.get("theme"), "carbon", "非法主题应被忽略");

  // 旧主色 set() 迁移
  s.set("accent", "blue");   assert.equal(s.get("accent"), "cobalt");
  s.set("accent", "mint");   assert.equal(s.get("accent"), "celadon");
  s.set("accent", "amber");  assert.equal(s.get("accent"), "ochre");
  s.set("accent", "violet"); assert.equal(s.get("accent"), "cobalt");
  s.set("accent", "vermilion"); assert.equal(s.get("accent"), "vermilion");
  s.set("accent", "invalid"); assert.equal(s.get("accent"), "vermilion", "非法主色应被忽略");

  // 旧主色 localStorage load() 迁移
  for(const [oldVal, expected] of [["blue", "cobalt"], ["mint", "celadon"], ["amber", "ochre"], ["violet", "cobalt"]]){
    LS.clear();
    LS.setItem("mlab-accent", oldVal);
    const s2 = ML.createStore({ accent: "vermilion" });
    s2.load();
    assert.equal(s2.get("accent"), expected, `旧主色 ${oldVal} 应迁移为 ${expected}`);
  }

  // 8 音色支持
  for(const tb of ["grand", "ep", "harpsi", "organ", "pad", "tri", "piano", "sine"]){
    s.set("timbre", tb);
    assert.equal(s.get("timbre"), tb);
  }
});

test("store：v2.0 新增键 instView / reverb / libCollapsed / stage* / quizFixedTonic 持久化与边界", () => {
  LS.clear();
  const s1 = ML.createStore({
    instView: "piano", reverb: 0.2, libCollapsed: false,
    stageSpan: 61, stageGuide: true, stageKeys: true, quizFixedTonic: false,
  });
  s1.set("instView", "guitar");
  s1.set("reverb", 0.45);
  s1.set("libCollapsed", true);
  s1.set("stageSpan", 88);
  s1.set("stageGuide", false);
  s1.set("stageKeys", false);
  s1.set("quizFixedTonic", true);

  assert.equal(LS.getItem("mlab-inst"), "guitar");
  assert.equal(LS.getItem("mlab-reverb"), "0.45");
  assert.equal(LS.getItem("mlab-lib-col"), "1");
  assert.equal(LS.getItem("mlab-stage-span"), "88");
  assert.equal(LS.getItem("mlab-stage-guide"), "0");
  assert.equal(LS.getItem("mlab-stage-keys"), "0");
  assert.equal(LS.getItem("mlab-quiz-fixed"), "1");

  // 范围与枚举夹取
  s1.set("reverb", 1.5); assert.equal(s1.get("reverb"), 0.6);
  s1.set("reverb", -1);  assert.equal(s1.get("reverb"), 0);
  s1.set("reverb", 0.35);
  s1.set("instView", "violin"); assert.equal(s1.get("instView"), "guitar");
  s1.set("stageSpan", 76);      assert.equal(s1.get("stageSpan"), 88);

  const s2 = ML.createStore({
    instView: "piano", reverb: 0.2, libCollapsed: false,
    stageSpan: 61, stageGuide: true, stageKeys: true, quizFixedTonic: false,
  });
  s2.load();
  assert.equal(s2.get("instView"), "guitar");
  assert.equal(s2.get("reverb"), 0.35);
  assert.equal(s2.get("libCollapsed"), true);
  assert.equal(s2.get("stageSpan"), 88);
  assert.equal(s2.get("stageGuide"), false);
  assert.equal(s2.get("stageKeys"), false);
  assert.equal(s2.get("quizFixedTonic"), true);
});

test("store：attackMs 与 releaseMs 持久化与范围钳制", () => {
  LS.clear();
  const s1 = ML.createStore({ attackMs: 15, releaseMs: 320 });
  s1.set("attackMs", 42);
  s1.set("releaseMs", 650);
  assert.equal(LS.getItem("mlab-attack"), "42");
  assert.equal(LS.getItem("mlab-release"), "650");

  // 越界与小数整数钳制
  s1.set("attackMs", 1);    assert.equal(s1.get("attackMs"), 5);
  s1.set("attackMs", 999);  assert.equal(s1.get("attackMs"), 250);
  s1.set("attackMs", 24.6); assert.equal(s1.get("attackMs"), 25);
  s1.set("releaseMs", 10);  assert.equal(s1.get("releaseMs"), 60);
  s1.set("releaseMs", 5000); assert.equal(s1.get("releaseMs"), 2000);
  s1.set("releaseMs", 480.4); assert.equal(s1.get("releaseMs"), 480);

  const s2 = ML.createStore({ attackMs: 15, releaseMs: 320 });
  s2.load();
  assert.equal(s2.get("attackMs"), 25);
  assert.equal(s2.get("releaseMs"), 480);

  // 非法/越界持久化值回落默认
  LS.setItem("mlab-attack", "2");
  LS.setItem("mlab-release", "9999");
  const s3 = ML.createStore({ attackMs: 15, releaseMs: 320 });
  s3.load();
  assert.equal(s3.get("attackMs"), 15);
  assert.equal(s3.get("releaseMs"), 320);
});

test("store：v2.1 全部 10 档主音色 + 2 兼容音色与 volume/muted/stagePinned 持久化", () => {
  LS.clear();
  const s1 = ML.createStore({ timbre: "grand", volume: 100, muted: false, stagePinned: false });
  for(const tb of ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine", "piano", "tri"]){
    s1.set("timbre", tb);
    assert.equal(s1.get("timbre"), tb, `音色 ${tb} 应被接受`);
  }
  s1.set("timbre", "unknown_synth");
  assert.equal(s1.get("timbre"), "tri", "非法音色应被忽略");

  s1.set("volume", 135);
  s1.set("muted", true);
  s1.set("stagePinned", true);
  assert.equal(LS.getItem("mlab-volume"), "135");
  assert.equal(LS.getItem("mlab-muted"), "1");
  assert.equal(LS.getItem("mlab-stage-pinned"), "1");

  // 音量钳制 0..150
  s1.set("volume", 300); assert.equal(s1.get("volume"), 150);
  s1.set("volume", -20); assert.equal(s1.get("volume"), 0);
  s1.set("volume", 85);

  const s2 = ML.createStore({ timbre: "grand", volume: 100, muted: false, stagePinned: false });
  s2.load();
  assert.equal(s2.get("timbre"), "tri");
  assert.equal(s2.get("volume"), 85);
  assert.equal(s2.get("muted"), true);
  assert.equal(s2.get("stagePinned"), true);
});

test("store：accPref 临时升降倾向默认 flat，支持 sharp/flat 持久化与非法值回退", () => {
  LS.clear();
  const s1 = ML.createStore({});
  assert.equal(s1.get("accPref"), "flat", "缺省应默认为 flat");

  s1.set("accPref", "sharp");
  assert.equal(s1.get("accPref"), "sharp");
  assert.equal(LS.getItem("mlab-acc-pref"), "sharp");

  s1.set("accPref", "invalid");
  assert.equal(s1.get("accPref"), "sharp", "非法值应被忽略");

  const s2 = ML.createStore({});
  s2.load();
  assert.equal(s2.get("accPref"), "sharp");

  LS.setItem("mlab-acc-pref", "bad");
  const s3 = ML.createStore({});
  s3.load();
  assert.equal(s3.get("accPref"), "flat", "localStorage 非法值应回退默认 flat");
});

test("store：v2.2 新增 6 键默认/切换/setState通知/持久化/非法值回退", () => {
  LS.clear();
  assert.equal(ML.PERSIST_KEY.chordShowSymbol, "mlab-chord-show-symbol");
  assert.equal(ML.PERSIST_KEY.chordShowFunc, "mlab-chord-show-func");
  assert.equal(ML.PERSIST_KEY.funcKeyMode, "mlab-func-key-mode");
  assert.equal(ML.PERSIST_KEY.funcNotation, "mlab-func-notation");
  assert.equal(ML.PERSIST_KEY.trailMinNotes, "mlab-trail-min-notes");
  assert.equal(ML.PERSIST_KEY.dockHidden, "mlab-dock-hidden");

  const s1 = ML.createStore({});
  assert.equal(s1.get("chordShowSymbol"), true);
  assert.equal(s1.get("chordShowFunc"), true);
  assert.equal(s1.get("funcKeyMode"), "major");
  assert.equal(s1.get("funcNotation"), "tsd");
  assert.equal(s1.get("trailMinNotes"), 1);
  assert.equal(s1.get("dockHidden"), false);

  const events = [];
  s1.subscribe((k, v, prev) => events.push([k, v, prev]));

  s1.set("chordShowSymbol", false);
  // 禁止双关：当 chordShowSymbol 已为 false 时，试图关闭 chordShowFunc 必须被拒绝
  s1.set("chordShowFunc", false);
  assert.equal(s1.get("chordShowFunc"), true, "chordShowSymbol 与 chordShowFunc 不得同时为 false");
  assert.equal(LS.getItem("mlab-chord-show-func"), null);

  s1.setState("funcKeyMode", "minor");
  s1.setState({ funcNotation: "roman", trailMinNotes: 3, dockHidden: true });
  // 同值不重复通知
  s1.set("funcKeyMode", "minor");

  assert.equal(events.length, 5);
  assert.equal(s1.get("chordShowSymbol"), false);
  assert.equal(s1.get("chordShowFunc"), true);
  assert.equal(s1.get("funcKeyMode"), "minor");
  assert.equal(s1.get("funcNotation"), "roman");
  assert.equal(s1.get("trailMinNotes"), 3);
  assert.equal(s1.get("dockHidden"), true);

  assert.equal(LS.getItem("mlab-chord-show-symbol"), "0");
  assert.equal(LS.getItem("mlab-func-key-mode"), "minor");
  assert.equal(LS.getItem("mlab-func-notation"), "roman");
  assert.equal(LS.getItem("mlab-trail-min-notes"), "3");
  assert.equal(LS.getItem("mlab-dock-hidden"), "1");

  // 反向：先恢复 symbol=true，再关 func=false，此时再尝试关 symbol=false 也必须被拒绝
  s1.set("chordShowSymbol", true);
  s1.set("chordShowFunc", false);
  assert.equal(s1.get("chordShowFunc"), false);
  assert.equal(LS.getItem("mlab-chord-show-func"), "0");
  s1.set("chordShowSymbol", false);
  assert.equal(s1.get("chordShowSymbol"), true, "最后一项显示不得被关闭");
  // 再切回 symbol=false, func=true 以便校验后续 load()
  s1.set("chordShowFunc", true);
  s1.set("chordShowSymbol", false);

  // 非法值不得覆盖当前有效值，也不得触发订阅通知
  const beforeLen = events.length;
  s1.set("chordShowSymbol", "invalid-bool");
  s1.set("chordShowFunc", 99);
  s1.set("funcKeyMode", "dorian");
  s1.set("funcNotation", "nashville");
  s1.set("trailMinNotes", 2);
  s1.set("trailMinNotes", 1.5);
  s1.set("trailMinNotes", true);
  s1.set("dockHidden", null);
  assert.equal(events.length, beforeLen, "非法值不应触发订阅通知");
  assert.equal(s1.get("chordShowSymbol"), false);
  assert.equal(s1.get("chordShowFunc"), true);
  assert.equal(s1.get("funcKeyMode"), "minor");
  assert.equal(s1.get("funcNotation"), "roman");
  assert.equal(s1.get("trailMinNotes"), 3);
  assert.equal(s1.get("dockHidden"), true);

  // load() 正常读回
  const s2 = ML.createStore({});
  s2.load();
  assert.equal(s2.get("chordShowSymbol"), false);
  assert.equal(s2.get("chordShowFunc"), true);
  assert.equal(s2.get("funcKeyMode"), "minor");
  assert.equal(s2.get("funcNotation"), "roman");
  assert.equal(s2.get("trailMinNotes"), 3);
  assert.equal(s2.get("dockHidden"), true);

  // localStorage 双 "0" 加载时自动回正 chordShowSymbol=true 并回写
  LS.clear();
  LS.setItem("mlab-chord-show-symbol", "0");
  LS.setItem("mlab-chord-show-func", "0");
  const sDoubleFalse = ML.createStore({});
  sDoubleFalse.load();
  assert.equal(sDoubleFalse.get("chordShowSymbol"), true, "双 false 加载应强制恢复 chordShowSymbol=true");
  assert.equal(sDoubleFalse.get("chordShowFunc"), false);
  assert.equal(LS.getItem("mlab-chord-show-symbol"), "1");

  // 初始化传入双 false 亦强制回正
  const sInitBothFalse = ML.createStore({ chordShowSymbol: false, chordShowFunc: false });
  assert.equal(sInitBothFalse.get("chordShowSymbol"), true);
  assert.equal(sInitBothFalse.get("chordShowFunc"), false);

  // localStorage 非法值在 load() 时回退默认
  LS.clear();
  LS.setItem("mlab-chord-show-symbol", "not-bool");
  LS.setItem("mlab-chord-show-func", "maybe");
  LS.setItem("mlab-func-key-mode", "phrygian");
  LS.setItem("mlab-func-notation", "solfege");
  LS.setItem("mlab-trail-min-notes", "2");
  LS.setItem("mlab-dock-hidden", "oops");
  const s3 = ML.createStore({});
  s3.load();
  assert.equal(s3.get("chordShowSymbol"), true);
  assert.equal(s3.get("chordShowFunc"), true);
  assert.equal(s3.get("funcKeyMode"), "major");
  assert.equal(s3.get("funcNotation"), "tsd");
  assert.equal(s3.get("trailMinNotes"), 1);
  assert.equal(s3.get("dockHidden"), false);

  // _reset() 恢复默认
  s3.setState({ chordShowSymbol: false, trailMinNotes: 3, dockHidden: true });
  s3._reset();
  assert.equal(s3.get("chordShowSymbol"), true);
  assert.equal(s3.get("trailMinNotes"), 1);
  assert.equal(s3.get("dockHidden"), false);
});

/* ---------------- 音频计划 ---------------- */

test("freqOf：十二平均律，A4=440 与自定义参考都正确", () => {
  assert.equal(ML.freqOf(69, 440), 440);
  assert.equal(ML.freqOf(81, 440), 880);
  assert.equal(ML.freqOf(57, 440), 220);
  assert.ok(Math.abs(ML.freqOf(60, 440) - 261.6256) < 0.001);
  assert.equal(ML.freqOf(69, 442), 442);
  // 同一个音，A4 换成 442 时整条曲线上移同等比例
  assert.ok(Math.abs(ML.freqOf(69, 442) / ML.freqOf(69, 432) - 442 / 432) < 1e-12);
  assert.ok(Math.abs(ML.freqOf(60, 442) / ML.freqOf(60, 440) - 442 / 440) < 1e-12);
});

test("planScale：七级 + 高八度，严格递增，八度参数生效", () => {
  const ion = ML.MODES.find(m => m.id === "ion");
  const c = ML.TONICS[0];
  for (const oct of [-2, 0, 1]) {
    const ev = ML.planScale(ion, c, { oct });
    assert.equal(ev.length, 8);
    for (let i = 1; i < ev.length; i++) {
      assert.ok(ev[i].midi > ev[i - 1].midi, `oct=${oct} 第${i}个音没递增`);
      assert.ok(ev[i].at > ev[i - 1].at);
    }
    assert.equal(ev[0].midi, 48 + oct * 12);
    assert.equal(ev[7].midi, ev[0].midi + 12);
  }
});

test("planScale：跨小节的小调式也不乱（B 开始的和声小调）", () => {
  const hm = ML.MODES.find(m => m.id === "hm");
  const b = ML.TONICS.find(t => t.pc === 11);
  const ev = ML.planScale(hm, b, { oct: 0 });
  assert.equal(ev.length, 8);
  assert.equal(ev[0].midi % 12, 11);
  assert.equal(ev[7].midi, ev[0].midi + 12);
  for (let i = 1; i < ev.length; i++) assert.ok(ev[i].midi > ev[i - 1].midi);
});

test("planChord：根音是最低音，arp 只改时间不改音高", () => {
  const flat = ML.planChord(0, [0, 4, 7, 11], { oct: 0 });
  assert.equal(flat.length, 4);
  assert.equal(flat[0].midi, 48);
  assert.deepEqual(flat.map(e => e.midi), [48, 52, 55, 59]);
  assert.equal(new Set(flat.map(e => e.at)).size, 1, "不分解时应同时发声");

  const arp = ML.planChord(0, [0, 4, 7, 11], { oct: 0, arp: true, gap: 0.1 });
  assert.deepEqual(arp.map(e => e.midi), [48, 52, 55, 59]);
  assert.deepEqual(arp.map(e => +e.at.toFixed(3)), [0, 0.1, 0.2, 0.3]);
});

test("planChord：转位的根音会被抬到自身之上", () => {
  // 以 A(9) 为根，和弦音 C(0) 应在根音之上
  const ev = ML.planChord(9, [9, 0, 4], { oct: 0 });
  assert.equal(ev[0].midi, 57);            // A3
  assert.ok(ev.every(e => e.midi >= 57));
});

test("planDegree：voiced 与 chordVoicing 完全对应", () => {
  const dor = ML.MODES.find(m => m.id === "dor");
  const c = ML.TONICS[0];
  for (const inv of [0, 1, 2, 3]) {
    for (const spread of ["close", "open"]) {
      const v = ML.chordVoicing(dor, 3, { inv, spread, voicing: "7" });
      const ev = ML.planDegree(dor, 3, c, { voiced: true, inv, spread, oct: 0 });
      assert.deepEqual(ev.map(e => e.midi), v.off.map(o => 48 + ((c.pc + dor.pcs[3]) % 12) + o));
    }
  }
});

test("planDegree：非 voiced 时走密集叠三度，音高类与 chordOf 一致", () => {
  const ion = ML.MODES.find(m => m.id === "ion");
  const c = ML.TONICS[0];
  const ev = ML.planDegree(ion, 4, c, { oct: 0, voicing: "7" });
  assert.equal(ev.length, 4);
  assert.equal(ev[0].midi % 12, 7);                  // G
  const pcs = ev.map(e => e.midi % 12).sort((a, b) => a - b);
  assert.deepEqual(pcs, [2, 5, 7, 11]);              // G B D F
});

/* ---------------- 音频总线：多批次播放不得互相掐断 ---------------- */

// 假 AudioContext：记录每个振荡器的 start 与全部 stop。
// Web Audio 规范：stop 时刻早于 start 时刻的振荡器一个音都不会响。
function makeFakeAudio(){
  const oscs = [];
  class Param {
    constructor(v){ this.value = v; }
    setValueAtTime(v){ this.value = v; }
    linearRampToValueAtTime(v){ this.value = v; }
    exponentialRampToValueAtTime(v){ this.value = v; }
    cancelScheduledValues(){}
  }
  class Osc {
    constructor(){
      this.frequency = new Param(440);
      this.startT = undefined;
      this.stops = [];
      oscs.push(this);
    }
    connect(){}
    start(t){ this.startT = t; }
    stop(t){ this.stops.push(t); }
  }
  class Gain { constructor(){ this.gain = new Param(1); } connect(){} }
  class Filt { constructor(){ this.frequency = new Param(1000); this.type = "lowpass"; } connect(){} }
  class FakeAC {
    constructor(){ this.currentTime = 0; this.destination = {}; this.state = "running"; }
    resume(){}
    createGain(){ return new Gain(); }
    createOscillator(){ return new Osc(); }
    createBiquadFilter(){ return new Filt(); }
  }
  return { FakeAC, oscs };
}

// 装载 06-ui-registry + 48-ui-quiz（playQuiz 走的就是用户会踩的那条路）
function loadAudio(){
  const extra = ["06-ui-registry.js", "48-ui-quiz.js"];
  const code = FILES.concat(extra).map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {MODES,TONICS,quiz,playQuiz,playEvents,planScale,planDegree,planChord};"
  );
  return factory({ voicing: "7", oct: 0, a4: 440, inv: 0, spread: "close",
    tuning: "et", timbre: "tri", drone: false, chord: 0, pentaChord: "tertian", A: "ion", tone: 0 });
}

test("playQuiz：音阶与主和弦在同一条时间线上全部出声（后来者不得掐断先来者）", () => {
  const { FakeAC, oscs } = makeFakeAudio();
  globalThis.window = { AudioContext: FakeAC, addEventListener(){} };
  const M = loadAudio();
  const ion = M.MODES.find(m => m.id === "ion");
  M.quiz.m = ion; M.quiz.to = 0;
  M.playQuiz();

  assert.ok(oscs.length >= 20, `应排布音阶(8音×2分音)+主和弦(4音×2分音)，实际 ${oscs.length}`);
  const recs = oscs.map(o => ({
    start: o.startT,
    lastStop: o.stops.length ? o.stops[o.stops.length - 1] : Infinity,   // 规范：最后一次 stop 生效
    origEnd: o.stops.length ? Math.max(...o.stops) : Infinity,
  }));
  const firstScale = Math.min(...recs.map(r => r.start));
  assert.ok(firstScale < 0.1, `音阶第一音应立刻起振，实际 ${firstScale}`);
  const chordStarts = recs.filter(r => r.start > 2.3 && r.start < 2.8);
  assert.ok(chordStarts.length >= 8, "主和弦应在音阶结束后(2.3~2.8s)完整排布 8 个分音振荡器");
  for(const r of recs){
    assert.ok(r.lastStop > r.start,
      `振荡器 start=${r.start?.toFixed(2)} 被提前掐到 ${r.lastStop?.toFixed(2)} —— 多批次播放被 stopVoices 误杀`);
  }
  // 音阶的音都应活到自己的自然 Release 尾音结束，且主和弦起音不早于音阶末音门限结束
  const scaleRecs = recs.filter(r => r.start <= 2.3);
  const lastScaleStart = Math.max(...scaleRecs.map(r => r.start));
  const lastScaleEnd = Math.max(...scaleRecs.map(r => r.origEnd));
  const firstChordStart = Math.min(...chordStarts.map(r => r.start));
  assert.ok(firstChordStart >= lastScaleStart + 0.62 + 0.20,
    `主和弦起音(${firstChordStart.toFixed(3)})不应早于音阶末音门限结束(${(lastScaleStart + 0.62 + 0.20).toFixed(3)})`);
  assert.ok(lastScaleEnd >= lastScaleStart + 0.62,
    `音阶末音停振(${lastScaleEnd.toFixed(3)})应保留完整自然 Release 尾音`);
  for(const r of scaleRecs){
    assert.ok(r.lastStop >= r.origEnd - 1e-9,
      `start=${r.start.toFixed(2)} 的音被剪短：原定 ${r.origEnd.toFixed(2)}，实际 ${r.lastStop.toFixed(2)}`);
  }
});

test("音频总线：多段计划拼成一份 events 一次 playEvents，全部完整出声（btnProg 的正确形态）", () => {
  const { FakeAC, oscs } = makeFakeAudio();
  globalThis.window = { AudioContext: FakeAC, addEventListener(){} };
  const M = loadAudio();
  const ion = M.MODES.find(m => m.id === "ion");
  const c = M.TONICS[0];
  let plan = [];
  for(let i = 0; i < 7; i++){
    plan = plan.concat(M.planDegree(ion, i, c, { when: i * 0.62, dur: 0.4, vel: 0.85, voiced: true }));
  }
  M.playEvents(plan, 440);
  assert.ok(oscs.length >= 7 * 4 && oscs.length % (7 * 4) === 0,
    `七和弦 × 4 音应完整排布整倍分音振荡器，实际 ${oscs.length}`);
  for(const o of oscs){
    const lastStop = o.stops[o.stops.length - 1];
    assert.ok(lastStop > o.startT, `振荡器 start=${o.startT?.toFixed(2)} 被掐到 ${lastStop?.toFixed(2)}`);
  }
});

/* ---------------- 偏音：baseMode 要把清角/变宫真正接到音集上 ---------------- */

function loadPipeline(){
  const extra = ["06-ui-registry.js", "40-ui-pipeline.js"];
  const code = FILES.concat(extra).map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  // 不传 state：40-ui-pipeline 自己 const state = store.all()，并给全工厂作用域
  const factory = new Function(code + "\nreturn {MODES,state,baseMode,activeMode};");
  return factory();
}

test("baseMode：五声的偏音选项真的生效（penS + 清角 + 变宫 = 清乐商调七声）", () => {
  const P = loadPipeline();
  P.state.A = "penS";
  assert.equal(P.baseMode().pcs.length, 5, "无偏音时应是原本的五声");
  P.state.b4 = 5; P.state.b7 = 11;
  const m = P.baseMode();
  assert.deepEqual(m.pcs, [0, 2, 3, 5, 7, 9, 10], "应为 C D Eb F G A Bb（清乐商调）");
  assert.equal(m.degNames.join(""), "商角清角徵羽变宫宫");
  assert.equal(m.pentRot, 1, "pentRot 要跟着继承，调号/色彩才判得对");
  P.state.b4 = 6; P.state.b7 = 0;
  assert.deepEqual(P.baseMode().pcs, [0, 2, 4, 5, 7, 10], "变徵一侧：C D E F G Bb");
  P.state.b4 = 0; P.state.b7 = 10;
  assert.deepEqual(P.baseMode().pcs, [0, 2, 5, 7, 8, 10], "闰一侧：C D F G Ab Bb");
});
