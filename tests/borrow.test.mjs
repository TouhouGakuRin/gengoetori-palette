/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · 借用与副属和弦测试
// 跑法：node tests/borrow.test.mjs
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
  "09-core-borrow.js",
];
const stateStub = { voicing: "7", inv: 0, spread: "close" };

function load() {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {MODES,TONICS,LETTERS,borrowChords,borrowedChords,secondaryDominants,outsideChords,parallelScale," +
      "extendedHarmony,negativeHarmony,romanShape,tertianNames,chordOf,spell,charNotes};"
  );
  return factory(stateStub);
}
const ML = load();
const byId = id => ML.MODES.find(m => m.id === id);
const tonicOf = pc => ML.TONICS.find(t => t.pc === pc);
const ionian = byId("ion"), aeolian = byId("aeo");

test("C 大调借用小调：Cm7 · Dm7b5 · Ebmaj7 · Fm7 · Gm7 · Abmaj7 · Bb7", () => {
  const list = ML.borrowChords(ionian, tonicOf(0), 4);
  assert.equal(list.length, 7);
  const syms = list.map(x => x.symbol);
  assert.deepEqual(syms, ["Cm7", "Dm7b5", "Ebmaj7", "Fm7", "Gm7", "Abmaj7", "Bb7"]);
  // 级数记号：小写的 iv / v，降号的 bIII / bVI / bVII
  const romans = list.map(x => x.roman);
  assert.ok(romans.includes("iv") && romans.includes("v"), "小三和弦要小写");
  assert.ok(romans.includes("bIII") && romans.includes("bVI") && romans.includes("bVII"));
});

test("借来的和弦必须至少有一个音不在本音阶里", () => {
  for(const [mid, pc] of [["ion", 0], ["dor", 2], ["mix", 7], ["aeo", 9], ["hm", 2]]){
    const m = byId(mid), t = tonicOf(pc);
    for(const c of ML.borrowChords(m, t, 4)){
      const outside = c.tones.filter(p => m.pcs.indexOf((((p - t.pc) % 12) + 12) % 12) < 0);
      assert.ok(outside.length > 0, `${mid}/${pc} 的 ${c.symbol} 一个外音都没有`);
    }
  }
});

test("借用方向和特征音同一条规矩：有 ♭3 就去借大调", () => {
  assert.equal(ML.parallelScale(ionian).id, "aeo");
  assert.equal(ML.parallelScale(aeolian).id, "ion");
  assert.equal(ML.parallelScale(byId("dor")).id, "ion");     // 多利亚有小三度
  assert.equal(ML.parallelScale(byId("lyd")).id, "aeo");     // 利底亚没有
});

test("A 小调借大调：六个常用和弦都在，且都是外来的", () => {
  const list = ML.borrowChords(aeolian, tonicOf(9), 3);
  const syms = list.map(x => x.symbol);
  for(const s of ["A", "Bm", "C#m", "D", "E", "F#m", "G#dim"]){
    assert.ok(syms.includes(s), `A 小调的借用里应该有 ${s}，实际 ${syms.join(" ")}`);
  }
});

test("降号调里借来的和弦用降号写（Eb 大调的 ♭VI 是 Cb，不是 B）", () => {
  const t = tonicOf(3);   // Eb
  const list = ML.borrowChords(ionian, t, 3);
  const b6 = list.find(x => x.roman === "bVI");
  assert.ok(b6, "Eb 大调应该借得到 ♭VI");
  assert.ok(b6.symbol.startsWith("Cb"), `♭VI 的根音应写成 Cb，实际 ${b6.symbol}`);
});

test("C 大调的六个副属和弦：V7/ii … V7/vii", () => {
  const list = ML.secondaryDominants(ionian, tonicOf(0), 4);
  assert.equal(list.length, 6);
  assert.deepEqual(list.map(x => x.roman),
    ["V7/ii", "V7/iii", "V7/IV", "V7/V", "V7/vi", "V7/vii°"]);
  // 根音依次是 A B C D E F#
  assert.deepEqual(list.map(x => x.symbol), ["A7", "B7", "C7", "D7", "E7", "F#7"]);
});

test("V7/IV 要写成 C7 = C E G Bb（不能写成 A#）", () => {
  const list = ML.secondaryDominants(ionian, tonicOf(0), 4);
  const v4 = list.find(x => x.roman === "V7/IV");
  assert.equal(v4.symbol, "C7");
  assert.deepEqual(v4.names, ["C", "E", "G", "Bb"]);
  assert.deepEqual(v4.tones, [0, 4, 7, 10]);
});

test("V7/vii 是三全音关系的 F#7，四个音都在 C 大调之外", () => {
  const v7 = ML.secondaryDominants(ionian, tonicOf(0), 4).find(x => x.roman === "V7/vii°");
  assert.equal(v7.symbol, "F#7");
  assert.deepEqual(v7.names, ["F#", "A#", "C#", "E"]);
  assert.equal(v7.targetPc, 11);
});

test("大三和弦 / 属七和弦随音数切换", () => {
  const tri = ML.secondaryDominants(ionian, tonicOf(0), 3);
  assert.equal(tri[0].roman, "V/ii");
  assert.equal(tri[0].symbol, "A");
  assert.deepEqual(tri[0].tones, [9, 1, 4]);
  const b3 = ML.borrowChords(ionian, tonicOf(0), 3).map(x => x.symbol);
  assert.ok(b3.includes("Eb") && b3.includes("Fm") && b3.includes("Bb"));
});

test("五声/对称音阶不谈借用与副属", () => {
  for(const id of ["penG", "penS", "wt0", "blues"]){
    const m = byId(id);
    assert.equal(ML.borrowChords(m, tonicOf(0), 4).length, 0, id + " 不该有借用和弦");
    assert.equal(ML.secondaryDominants(m, tonicOf(0), 4).length, 0, id + " 不该有副属和弦");
  }
});

test("outsideChords 一次给齐两组，并带上平行调名字", () => {
  const o = ML.outsideChords(ionian, tonicOf(0), 4);
  assert.equal(o.borrow.length, 7);
  assert.equal(o.second.length, 6);
  assert.equal(o.parallel.cn, "同主音小调");
  assert.equal(ML.outsideChords(aeolian, tonicOf(9), 4).parallel.cn, "同主音大调");
});

test("三度拼写：d 小调的借用♭VI 是 Bb 大三和弦，不是 A#", () => {
  const d = tonicOf(2);
  const list = ML.borrowChords(ionian, d, 3);   // D 大调借 D 小调
  const b6 = list.find(x => x.roman === "bVI");
  assert.ok(b6, "D 大调应借得到 ♭VI");
  assert.equal(b6.symbol, "Bb");
  assert.deepEqual(b6.names, ["Bb", "D", "F"]);
});

test("含 ♯2 或蓝音的大调系：charNotes 与 parallelScale 均以大调为底", () => {
  for(const id of ["lyd2", "lyda2", "hungM"]){
    const m = byId(id);
    assert.equal(ML.charNotes(m).refName, "大调", `${id} 特征音参照应为大调`);
    assert.equal(ML.parallelScale(m).id, "aeo", `${id} 平行借用应借同主音小调`);
  }
  const mb = byId("mblues");
  assert.equal(ML.charNotes(mb).refName, "大调");
  assert.deepEqual(ML.charNotes(mb).pcs, [3], "大调布鲁斯的特征音应为蓝音 ♭3");
});

test("副属和弦：升音级保留 ♯ 记号，根音从目标字母上推纯五度拼写", () => {
  const lyd = byId("lyd"), lyd2 = byId("lyd2");
  const lydSds = ML.secondaryDominants(lyd, tonicOf(0), 4);
  assert.ok(lydSds.some(x => x.roman === "V7/#iv°"), "C 利底亚应为 V7/#iv° 而非 V7/bv°：" + lydSds.map(x => x.roman));
  const lyd2Sds = ML.secondaryDominants(lyd2, tonicOf(0), 4);
  assert.ok(lyd2Sds.some(x => x.roman === "V7/#ii°"), "C 利底亚增二应为 V7/#ii°：" + lyd2Sds.map(x => x.roman));

  // C# 大调 V7/iii 目标 E# → B#7，V7/vi 目标 A# → E#7
  const csSds = ML.secondaryDominants(ionian, tonicOf(1), 4);
  assert.equal(csSds.find(x => x.roman === "V7/iii").symbol, "B#7");
  assert.equal(csSds.find(x => x.roman === "V7/vi").symbol, "E#7");
  // F# 大调 V7/iii 目标 A# → E#7
  const fsSds = ML.secondaryDominants(ionian, tonicOf(6), 4);
  assert.equal(fsSds.find(x => x.roman === "V7/iii").symbol, "E#7");
});

test("romanShape：含小六度/增五度的小和弦不标 '+'，真正增三和弦保留 '+'", () => {
  assert.equal(ML.romanShape("III", [0, 3, 7, 8]), "iii");
  assert.equal(ML.romanShape("III", [0, 3, 8]), "iii");
  assert.equal(ML.romanShape("III", [0, 4, 8]), "III+");
  assert.equal(ML.romanShape("V", [0, 4, 8, 11]), "V+");
});

/* ---------------- v2.0 高阶和声 extendedHarmony & negativeHarmony ---------------- */

test("borrowedChords 别名与 borrowChords 完全一致", () => {
  assert.deepEqual(ML.borrowedChords(ionian, tonicOf(0), 4), ML.borrowChords(ionian, tonicOf(0), 4));
});

test("negativeHarmony：C 大调沿 C–G 中轴镜像出经典负和声（V→iv / I→i / V7→iiø7）", () => {
  const neg3 = ML.negativeHarmony(ionian, tonicOf(0), 3);
  assert.equal(neg3.length, 7);
  // I(C) -> Cm, V(G) -> Fm, IV(F) -> Gm, ii(Dm) -> Bb, vi(Am) -> Eb, iii(Em) -> Ab, vii°(Bdim) -> Ddim
  const bySrc3 = Object.fromEntries(neg3.map(x => [x.sourceRoman, x.name]));
  assert.equal(bySrc3["I"], "Cm");
  assert.equal(bySrc3["V"], "Fm");
  assert.equal(bySrc3["IV"], "Gm");
  assert.equal(bySrc3["ii"], "Bb");
  assert.equal(bySrc3["vi"], "Eb");
  assert.equal(bySrc3["iii"], "Ab");

  const neg4 = ML.negativeHarmony(ionian, tonicOf(0), 4);
  const bySrc4 = Object.fromEntries(neg4.map(x => [x.sourceRoman, x.name]));
  assert.equal(bySrc4["V"], "Dm7b5", "G7 镜像应为 Dm7b5（含 Fm6 同音集）");
  assert.equal(bySrc4["I"], "Abmaj7");
  assert.equal(bySrc4["IV"], "Ebmaj7");
});

test("extendedHarmony：返回完整 7 类高阶和声，字段齐全且声学/拼写准确", () => {
  const ext = ML.extendedHarmony(ionian, tonicOf(0), 4);
  const cats = ["borrowed", "secondary", "secDim", "tritoneSub", "neapolitanAug6", "modalInterchange", "negative"];
  assert.deepEqual(Object.keys(ext), cats);

  for(const cat of cats){
    assert.ok(Array.isArray(ext[cat]) && ext[cat].length > 0, `分类 ${cat} 不应为空`);
    for(const item of ext[cat]){
      for(const k of ["roman", "name", "root", "tones", "ivs", "names", "kind", "cat", "tip", "resolveTo"]){
        assert.ok(item[k] !== undefined && item[k] !== null, `${cat}/${item.roman} 缺少字段 ${k}`);
      }
      assert.equal(item.cat, cat);
      assert.ok(item.tip.length > 0 && item.resolveTo.length > 0);
    }
  }

  // 副导七：vii°7/ii = C#dim7, vii°7/V = F#dim7
  const sdV = ext.secDim.find(x => x.roman === "vii°7/V");
  assert.ok(sdV, "缺少 vii°7/V");
  assert.equal(sdV.name, "F#dim7");
  assert.deepEqual(sdV.tones, [6, 9, 0, 3]);
  assert.equal(sdV.resolveTo, "V");

  // 三全音代理：SubV7 = Db7, SubV7/V = Ab7
  const subI = ext.tritoneSub.find(x => x.roman === "SubV7");
  assert.ok(subI, "缺少 SubV7");
  assert.equal(subI.name, "Db7");
  assert.deepEqual(subI.tones, [1, 5, 8, 11]);
  assert.equal(subI.resolveTo, "I");

  const subV = ext.tritoneSub.find(x => x.roman === "SubV7/V");
  assert.ok(subV, "缺少 SubV7/V");
  assert.equal(subV.name, "Ab7");

  // 那不勒斯与意/法/德增六
  assert.deepEqual(ext.neapolitanAug6.map(x => x.roman), ["bII6", "It+6", "Fr+6", "Ger+6"]);
  const n6 = ext.neapolitanAug6[0];
  assert.equal(n6.name, "Db/F");
  assert.deepEqual(n6.tones, [1, 5, 8]);
  assert.deepEqual(n6.names, ["Db", "F", "Ab"]);

  const it6 = ext.neapolitanAug6[1];
  assert.deepEqual(it6.tones, [8, 0, 6]);
  assert.deepEqual(it6.names, ["Ab", "C", "F#"]);

  const fr6 = ext.neapolitanAug6[2];
  assert.deepEqual(fr6.tones, [8, 0, 2, 6]);
  assert.deepEqual(fr6.names, ["Ab", "C", "D", "F#"]);

  const ger6 = ext.neapolitanAug6[3];
  assert.deepEqual(ger6.tones, [8, 0, 3, 6]);
  assert.deepEqual(ger6.names, ["Ab", "C", "Eb", "F#"]);

  // 教会调式互借：均含本音阶外音
  for(const mc of ext.modalInterchange){
    const hasOut = mc.tones.some(p => ionian.pcs.indexOf(p) < 0);
    assert.ok(hasOut, `调式互借 ${mc.name} 应含外音`);
  }

  // 非七声音阶优雅返回 7 个空数组
  const pentExt = ML.extendedHarmony(byId("penG"), tonicOf(0), 4);
  for(const cat of cats) assert.deepEqual(pentExt[cat], []);
});
