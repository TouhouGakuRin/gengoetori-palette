/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · 和声功能引擎穷举自动化测试
// 跑法：node tests/harmony-func.test.mjs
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
  "03b-core-harmony-func.js",
];

function loadBundle() {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {TONICS,identifyChord,spellChordCollection,analyzeChordFunction,formatHarmonyFuncShort};"
  );
  return factory({ voicing: "7", inv: 0, spread: "close" });
}

function loadStandalone() {
  const code = readFileSync(join(jsDir, "03b-core-harmony-func.js"), "utf8");
  const factory = new Function(
    code + "\nreturn {analyzeChordFunction,formatHarmonyFuncShort};"
  );
  return factory();
}

const ML = loadBundle();
const SA = loadStandalone();

function mkChord(tonic, relOffsets, octBase = 4) {
  return relOffsets.map(off => 12 * (octBase + 1) + tonic + off);
}

function hasAny(res, pred) {
  return Boolean(res && Array.isArray(res.all) && res.all.some(pred));
}

const VALID_GROUPS = new Set(["T", "S", "D", "DD", "SEC", "N", "AUG6", "MI", "CT", "CHR"]);
const BANNED_RE = /[\u{1F300}-\u{1FAFF}\u25B6\u25A0\u25BE\u2726\u26A0]/gu;

function assertValidResult(res, expectedTonic, expectedMode, expectedNotation) {
  assert.ok(res && typeof res === "object", "分析结果不能为空");
  assert.equal(res.tonicPc, expectedTonic);
  assert.equal(res.keyMode, expectedMode);
  assert.equal(res.notation, expectedNotation);
  assert.ok(typeof res.keyLabel === "string" && res.keyLabel.length > 0);
  assert.ok(res.primary && typeof res.primary === "object");
  assert.ok(Array.isArray(res.secondary));
  assert.ok(Array.isArray(res.all));
  assert.equal(res.all[0], res.primary);
  assert.equal(res.all.length, 1 + res.secondary.length);
  for(const item of res.all){
    assert.ok(VALID_GROUPS.has(item.group), `非法 group: ${item.group}`);
    for(const k of ["tsd", "tsdHtml", "roman", "romanHtml", "display", "displayHtml", "cnName", "resolveHint"]){
      assert.equal(typeof item[k], "string", `缺少字段 ${k}`);
      assert.ok(!BANNED_RE.test(item[k]), `${k} 含禁止字符: ${item[k]}`);
    }
    assert.ok(!/<script/i.test(item.tsdHtml) && !/<script/i.test(item.romanHtml));
    assert.equal(item.display, expectedNotation === "roman" ? item.roman : item.tsd);
    assert.equal(item.displayHtml, expectedNotation === "roman" ? item.romanHtml : item.tsdHtml);
  }
  const shortStr = ML.formatHarmonyFuncShort(res, expectedNotation);
  assert.equal(shortStr, res.primary.display);
}

test("边界与无效输入：单音/非三度双音/null 返回 null；支持 TONICS 对象与独立加载", () => {
  assert.equal(ML.analyzeChordFunction(null, 0), null);
  assert.equal(ML.analyzeChordFunction([], 0), null);
  assert.equal(ML.analyzeChordFunction([60], 0), null);
  assert.equal(ML.analyzeChordFunction([60, 64], 0), null);
  assert.equal(ML.analyzeChordFunction([60, 64, 67], null), null);
  assert.equal(ML.formatHarmonyFuncShort(null, "tsd"), "");

  // TONICS 对象作为 tonicPc
  const ebTonic = ML.TONICS.find(t => t.pc === 3);
  const resObj = ML.analyzeChordFunction([63, 67, 70], ebTonic, { keyMode: "major", notation: "tsd" });
  assertValidResult(resObj, 3, "major", "tsd");
  assert.equal(resObj.primary.tsd, "T");
  assert.ok(resObj.keyLabel.startsWith("Eb"));

  // 独立加载（不依赖 identifyChord）仍可正常工作
  const saRes = SA.analyzeChordFunction([56, 60, 63, 66], 0, { keyMode: "major", notation: "roman" });
  assertValidResult(saRes, 0, "major", "roman");
  assert.equal(saRes.primary.roman, "Ger+6");
});

test("全 12 主音 × 大调 × TSD/级数：自然七级（三和弦与七和弦）及全部转位 6, 6/4, 6/5, 4/3, 2", () => {
  const diatonicTriads = [
    { ivs: [0, 4, 7], tsd: "T",     roman: "I",    group: "T" },
    { ivs: [2, 5, 9], tsd: "SII",   roman: "ii",   group: "S" },
    { ivs: [4, 7, 11],tsd: "DTIII", roman: "iii",  group: "D" },
    { ivs: [5, 9, 12],tsd: "S",     roman: "IV",   group: "S" },
    { ivs: [7, 11, 14],tsd: "D",    roman: "V",    group: "D" },
    { ivs: [9, 12, 16],tsd: "TSVI", roman: "vi",   group: "T" },
    { ivs: [11, 14, 17],tsd: "DVII",roman: "vii°", group: "D" },
  ];
  const diatonicSevenths = [
    { ivs: [0, 4, 7, 11],  tsd: "Tmaj7",  roman: "Imaj7",  group: "T" },
    { ivs: [2, 5, 9, 12],  tsd: "SII7",   roman: "ii7",    group: "S" },
    { ivs: [4, 7, 11, 14], tsd: "DTIII7", roman: "iii7",   group: "D" },
    { ivs: [5, 9, 12, 16], tsd: "Smaj7",  roman: "IVmaj7", group: "S" },
    { ivs: [7, 11, 14, 17],tsd: "D7",     roman: "V7",     group: "D" },
    { ivs: [9, 12, 16, 19],tsd: "TSVI7",  roman: "vi7",    group: "T" },
    { ivs: [11, 14, 17, 21],tsd: "DVIIø7",roman: "viiø7",  group: "D" },
  ];

  for(let t = 0; t < 12; t++){
    for(const notation of ["tsd", "roman"]){
      for(const d of diatonicTriads){
        const r = ML.analyzeChordFunction(mkChord(t, d.ivs), t, { keyMode: "major", notation });
        assertValidResult(r, t, "major", notation);
        assert.equal(r.primary.tsd, d.tsd, `t=${t} ${d.tsd}`);
        assert.equal(r.primary.roman, d.roman, `t=${t} ${d.roman}`);
        assert.equal(r.primary.group, d.group);
      }
      for(const d of diatonicSevenths){
        const r = ML.analyzeChordFunction(mkChord(t, d.ivs), t, { keyMode: "major", notation });
        assertValidResult(r, t, "major", notation);
        assert.equal(r.primary.tsd, d.tsd, `t=${t} ${d.tsd}`);
        assert.equal(r.primary.roman, d.roman, `t=${t} ${d.roman}`);
      }
      // 三和弦转位：I6 ([4, 7, 12])、V6/4 ([2, 7, 11])
      const i6 = ML.analyzeChordFunction(mkChord(t, [4, 7, 12]), t, { keyMode: "major", notation });
      assert.equal(i6.primary.tsd, "T6");
      assert.equal(i6.primary.roman, "I6");
      const v64 = ML.analyzeChordFunction(mkChord(t, [2, 7, 11]), t, { keyMode: "major", notation });
      assert.equal(v64.primary.tsd, "D6/4");
      assert.equal(v64.primary.roman, "V6/4");

      // 七和弦转位：V6/5, V4/3, V2
      const v65 = ML.analyzeChordFunction(mkChord(t, [11, 14, 17, 19]), t, { keyMode: "major", notation });
      assert.equal(v65.primary.tsd, "D6/5");
      assert.equal(v65.primary.roman, "V6/5");
      const v43 = ML.analyzeChordFunction(mkChord(t, [2, 5, 7, 11]), t, { keyMode: "major", notation });
      assert.equal(v43.primary.tsd, "D4/3");
      assert.equal(v43.primary.roman, "V4/3");
      const v2 = ML.analyzeChordFunction(mkChord(t, [5, 7, 11, 14]), t, { keyMode: "major", notation });
      assert.equal(v2.primary.tsd, "D2");
      assert.equal(v2.primary.roman, "V2");
    }
  }
});

test("全 12 主音 × 大小调：K6/4 终止四六与 T6/4(I6/4) / t6/4(i6/4) 并列及前序切换", () => {
  for(let t = 0; t < 12; t++){
    // 大调 5̂ 在低音的主四六 [7, 12, 16]
    const majK = ML.analyzeChordFunction(mkChord(t, [7, 12, 16]), t, { keyMode: "major", notation: "tsd" });
    assertValidResult(majK, t, "major", "tsd");
    assert.equal(majK.primary.tsd, "K6/4");
    assert.equal(majK.primary.roman, "K6/4");
    assert.ok(hasAny(majK, x => x.tsd === "T6/4" && x.roman === "I6/4"), "大调 K6/4 须并列 T6/4 / I6/4");

    // 小调 5̂ 在低音的小主四六 [7, 12, 15]：K6/4 必须大写，并列 t6/4 / i6/4
    const minK = ML.analyzeChordFunction(mkChord(t, [7, 12, 15]), t, { keyMode: "minor", notation: "tsd" });
    assertValidResult(minK, t, "minor", "tsd");
    assert.equal(minK.primary.tsd, "K6/4");
    assert.equal(minK.primary.roman, "K6/4");
    assert.ok(hasAny(minK, x => x.tsd === "t6/4" && x.roman === "i6/4"), "小调 K6/4 须并列 t6/4 / i6/4");

    // 前序为主功能时，经过/辅助四六优先
    const prevT = ML.analyzeChordFunction(mkChord(t, [0, 4, 7]), t, { keyMode: "major" });
    const passing = ML.analyzeChordFunction(mkChord(t, [7, 12, 16]), t, { keyMode: "major", prevChord: prevT });
    assert.equal(passing.primary.tsd, "T6/4");
    assert.ok(hasAny(passing, x => x.tsd === "K6/4"));
  }
});

test("全 12 主音 × 大调：重属、全部各级副属/副导/副二（含减三无副属禁则）", () => {
  for(let t = 0; t < 12; t++){
    // 重属：V/V, V7/V, V9/V, V13/V, V7sus4/V, #iv°, #iv°7, #ivø7
    const dd7 = ML.analyzeChordFunction(mkChord(t, [2, 6, 9, 12]), t, { keyMode: "major" });
    assert.equal(dd7.primary.tsd, "DD7");
    assert.equal(dd7.primary.roman, "V7/V");
    assert.equal(dd7.primary.group, "DD");

    const dd9 = ML.analyzeChordFunction(mkChord(t, [2, 6, 9, 12, 16]), t, { keyMode: "major", notation: "roman" });
    assert.equal(dd9.primary.tsd, "DD9");
    assert.equal(dd9.primary.roman, "V9/V");

    const ddSus = ML.analyzeChordFunction(mkChord(t, [2, 7, 9, 12]), t, { keyMode: "major" });
    assert.equal(ddSus.primary.tsd, "DD7sus4");
    assert.equal(ddSus.primary.roman, "V7sus4/V");

    const s4dim = ML.analyzeChordFunction(mkChord(t, [6, 9, 12]), t, { keyMode: "major" });
    assert.equal(s4dim.primary.tsd, "DDVII");
    assert.equal(s4dim.primary.roman, "vii°/V");

    const s4dim7 = ML.analyzeChordFunction(mkChord(t, [6, 9, 12, 15]), t, { keyMode: "major" });
    assert.equal(s4dim7.primary.tsd, "DDVII7");
    assert.equal(s4dim7.primary.roman, "vii°7/V");
    assert.ok(hasAny(s4dim7, x => x.group === "CT" && x.roman === "(ct°7)"));

    const s4hdim = ML.analyzeChordFunction(mkChord(t, [6, 9, 12, 16]), t, { keyMode: "major" });
    assert.equal(s4hdim.primary.tsd, "DDVIIø7");
    assert.equal(s4hdim.primary.roman, "viiø7/V");
    assert.ok(hasAny(s4hdim, x => x.roman === "iiø7/iii"), "#ivø7 兼 iiø7/iii");

    // 全部各级副属：6级大(V/ii), 3级大(V/vi), 7级大(V/iii), 1级属七(V7/IV 兼 I7)
    const v2 = ML.analyzeChordFunction(mkChord(t, [9, 13, 16]), t, { keyMode: "major" });
    assert.equal(v2.primary.tsd, "D/SII");
    assert.equal(v2.primary.roman, "V/ii");

    const v6 = ML.analyzeChordFunction(mkChord(t, [4, 8, 11, 14]), t, { keyMode: "major" });
    assert.equal(v6.primary.tsd, "D7/TSVI");
    assert.equal(v6.primary.roman, "V7/vi");

    const v3 = ML.analyzeChordFunction(mkChord(t, [11, 15, 18, 21]), t, { keyMode: "major" });
    assert.equal(v3.primary.tsd, "D7/DTIII");
    assert.equal(v3.primary.roman, "V7/iii");

    const v4 = ML.analyzeChordFunction(mkChord(t, [0, 4, 7, 10]), t, { keyMode: "major" });
    assert.equal(v4.primary.tsd, "D7/S");
    assert.equal(v4.primary.roman, "V7/IV");
    assert.ok(hasAny(v4, x => x.roman === "I7"), "I7 必须兼显布鲁斯 I7");

    // 全部副导：#i°7=vii°7/ii, #ii°7=vii°7/iii, iii°7=vii°7/IV, #v°7=vii°7/vi
    const d1 = ML.analyzeChordFunction(mkChord(t, [1, 4, 7, 10]), t, { keyMode: "major" });
    assert.equal(d1.primary.roman, "vii°7/ii");
    assert.equal(d1.primary.tsd, "DVII7/SII");

    const d2 = ML.analyzeChordFunction(mkChord(t, [3, 6, 9, 12]), t, { keyMode: "major" });
    assert.ok(hasAny(d2, x => x.roman === "vii°7/iii" && x.tsd === "DVII7/DTIII"));

    const d3 = ML.analyzeChordFunction(mkChord(t, [4, 7, 10, 13]), t, { keyMode: "major" });
    assert.equal(d3.primary.roman, "vii°7/IV");
    assert.equal(d3.primary.tsd, "DVII7/S");

    const d5 = ML.analyzeChordFunction(mkChord(t, [8, 11, 14, 17]), t, { keyMode: "major" });
    assert.equal(d5.primary.roman, "vii°7/vi");
    assert.equal(d5.primary.tsd, "DVII7/TSVI");

    // 副二级：ii7/V, ii7/ii, ii7/IV (v7 兼), iiø7/vi
    const vi7 = ML.analyzeChordFunction(mkChord(t, [9, 12, 16, 19]), t, { keyMode: "major" });
    assert.ok(hasAny(vi7, x => x.roman === "ii7/V"));

    const iii7 = ML.analyzeChordFunction(mkChord(t, [4, 7, 11, 14]), t, { keyMode: "major" });
    assert.ok(hasAny(iii7, x => x.roman === "ii7/ii"));

    const v7m = ML.analyzeChordFunction(mkChord(t, [7, 10, 14, 17]), t, { keyMode: "major" });
    assert.equal(v7m.primary.tsd, "d7");
    assert.equal(v7m.primary.roman, "v7");
    assert.ok(hasAny(v7m, x => x.roman === "ii7/IV"));

    const s5h = ML.analyzeChordFunction(mkChord(t, [8, 11, 14, 18]), t, { keyMode: "major" });
    assert.equal(s5h.primary.roman, "iiø7/vi");

    // 减三无副属禁则：bV7 (F#7 in C) 绝不标 V7/vii°
    const bv7 = ML.analyzeChordFunction(mkChord(t, [6, 10, 13, 16]), t, { keyMode: "major" });
    assert.equal(bv7.primary.roman, "subV7/IV");
    assert.ok(!bv7.all.some(x => /vii°|DVII/.test(x.roman + x.tsd)), "严禁生成 V/vii° 或 D/DVII");
  }
});

test("全 12 主音 × 大小调：拿波里原位/六和弦/大七、全部增六 It+6/Fr+6/Ger+6/Sw+6 与减三度转位", () => {
  for(let t = 0; t < 12; t++){
    for(const keyMode of ["major", "minor"]){
      // 拿波里原位 b1sII / N，六和弦 b1sII6 / N6，大七 N(maj7)
      const nRoot = ML.analyzeChordFunction(mkChord(t, [1, 5, 8]), t, { keyMode });
      assert.equal(nRoot.primary.tsd, "b1sII");
      assert.equal(nRoot.primary.roman, "N");
      assert.equal(nRoot.primary.group, "N");

      const n6 = ML.analyzeChordFunction(mkChord(t, [5, 8, 13]), t, { keyMode });
      assert.equal(n6.primary.tsd, "b1sII6");
      assert.equal(n6.primary.roman, "N6");

      const nmaj7 = ML.analyzeChordFunction(mkChord(t, [1, 5, 8, 12]), t, { keyMode });
      assert.equal(nmaj7.primary.tsd, "b1sII7");
      assert.equal(nmaj7.primary.roman, "N(maj7)");

      // It+6 {8, 0, 6}：原位与减三度转位 (#4̂ 在低音)
      const it6 = ML.analyzeChordFunction(mkChord(t, [8, 12, 18]), t, { keyMode });
      assert.equal(it6.primary.tsd, "b3DDVII6");
      assert.equal(it6.primary.roman, "It+6");
      assert.equal(it6.primary.group, "AUG6");

      const it6Dim3 = ML.analyzeChordFunction(mkChord(t, [6, 8, 12]), t, { keyMode });
      assert.equal(it6Dim3.primary.roman, "It+6");
      assert.ok(it6Dim3.primary.cnName.includes("减三度转位"));

      // Fr+6 {8, 0, 2, 6}：兼 V7(b5)/V，含低音 C/F# 等各种排列
      const fr6 = ML.analyzeChordFunction(mkChord(t, [8, 12, 14, 18]), t, { keyMode });
      assert.equal(fr6.primary.tsd, "b5DD4/3");
      assert.equal(fr6.primary.roman, "Fr+6");
      assert.ok(hasAny(fr6, x => x.roman === "V7(b5)/V"));

      const fr6Inv = ML.analyzeChordFunction(mkChord(t, [6, 8, 12, 14]), t, { keyMode });
      assert.equal(fr6Inv.primary.roman, "Fr+6");
      assert.ok(fr6Inv.primary.cnName.includes("减三度转位"));

      // Ger+6 {8, 0, 3, 6}：兼 subV7/V，大调备注等音 Sw+6
      const ger6 = ML.analyzeChordFunction(mkChord(t, [8, 12, 15, 18]), t, { keyMode });
      assert.equal(ger6.primary.tsd, "b3DDVII6/5");
      assert.equal(ger6.primary.roman, "Ger+6");
      assert.ok(hasAny(ger6, x => x.roman === "subV7/V"));
      if(keyMode === "major"){
        assert.ok(ger6.primary.systemNote.includes("Sw+6"));
        assert.ok(ger6.primary.cnName.includes("Sw+6"));
        assert.ok(!hasAny(ger6, x => x.roman === "Sw+6"), "未显式拼写 #2 时 Sw+6 不应单列次级胶囊");
      } else {
        assert.ok(!hasAny(ger6, x => x.tsd === "t6/4" || x.roman === "i6/4"), "小调 Ger+6 不得冒出 t6/4");
      }
    }
  }
  // 大调显式拼出 #2 (D#) 时单列 Sw+6 且格式为 DD倍增4/3
  const swExplicit = ML.analyzeChordFunction({
    id: { rootPc: 8, bassPc: 8, quality: "dom7", symbol: "Ab7", inversion: 0 },
    notes: [
      { midi: 56, nacc: -1 },
      { midi: 60, nacc: 0 },
      { midi: 63, nacc: 1 },
      { midi: 66, nacc: 1 }
    ]
  }, 0, { keyMode: "major" });
  assert.ok(hasAny(swExplicit, x => x.roman === "Sw+6" && x.tsd === "DD倍增4/3"));
});

test("全 12 主音 × 大调：全部三全音替代、同音减七、调式交替与属变和弦", () => {
  for(let t = 0; t < 12; t++){
    // 三全音替代：subV7/I(bII7), subV7/ii(bIII7), subV7/iii(IV7), subV7/IV(bV7), subV7/V(bVI9), subV7/vi(bVII7 兼后门)
    assert.equal(ML.analyzeChordFunction(mkChord(t, [1, 5, 8, 11]), t, { keyMode: "major" }).primary.roman, "subV7/I");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [3, 7, 10, 13]), t, { keyMode: "major" }).primary.roman, "subV7/ii");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [5, 9, 12, 15]), t, { keyMode: "major" }).primary.roman, "subV7/iii");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [6, 10, 13, 16]), t, { keyMode: "major" }).primary.roman, "subV7/IV");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [8, 12, 15, 18, 22]), t, { keyMode: "major" }).primary.roman, "subV9/V");
    const b7Dom = ML.analyzeChordFunction(mkChord(t, [10, 14, 17, 20]), t, { keyMode: "major" });
    assert.equal(b7Dom.primary.roman, "subV7/vi");
    assert.ok(hasAny(b7Dom, x => x.tsd === "dVII7" && x.roman === "bVII7"), "bVII7 须兼后门属七");

    // 同音减七 (ct°7)：C°7 兼 vii°7/V
    const ct0 = ML.analyzeChordFunction(mkChord(t, [0, 3, 6, 9]), t, { keyMode: "major" });
    assert.equal(ct0.primary.roman, "(ct°7)");
    assert.equal(ct0.primary.group, "CT");
    assert.ok(hasAny(ct0, x => x.roman === "vii°7/V" && x.tsd === "DDVII7"));

    // 调式交替保留来源大小写：iv/s, ii°/sII, iiø7/sII7, bVI/tsVI, v/d, bIII/dtIII, bVII/dVII, i/t, vii°7/DVII7
    assert.equal(ML.analyzeChordFunction(mkChord(t, [5, 8, 12]), t, { keyMode: "major" }).primary.tsd, "s");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [2, 5, 8]), t, { keyMode: "major" }).primary.tsd, "sII");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [2, 5, 8, 12]), t, { keyMode: "major" }).primary.tsd, "sII7");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [8, 12, 15]), t, { keyMode: "major" }).primary.tsd, "tsVI");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [7, 10, 14]), t, { keyMode: "major" }).primary.tsd, "d");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [3, 7, 10]), t, { keyMode: "major" }).primary.tsd, "dtIII");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [10, 14, 17]), t, { keyMode: "major" }).primary.tsd, "dVII");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [0, 3, 7]), t, { keyMode: "major" }).primary.tsd, "t");
    const borD7 = ML.analyzeChordFunction(mkChord(t, [11, 14, 17, 20]), t, { keyMode: "major" });
    assert.equal(borD7.primary.tsd, "DVII7");
    assert.equal(borD7.primary.roman, "vii°7");

    // 属变和弦 #5D / #5D7 / b5D7
    const augD = ML.analyzeChordFunction(mkChord(t, [7, 11, 15]), t, { keyMode: "major" });
    assert.equal(augD.primary.tsd, "#5D");
    assert.equal(augD.primary.roman, "V+");
    const augD7 = ML.analyzeChordFunction(mkChord(t, [7, 11, 15, 17]), t, { keyMode: "major" });
    assert.equal(augD7.primary.tsd, "#5D7");
    assert.equal(augD7.primary.roman, "V+7");
    const b5D7 = ML.analyzeChordFunction(mkChord(t, [7, 11, 13, 17]), t, { keyMode: "major" });
    assert.equal(b5D7.primary.tsd, "b5D7");
    assert.equal(b5D7.primary.roman, "V7(b5)");
  }
});

test("全 12 主音 × 小调：自然/和声/旋律三层基准、皮卡迪、副属/副导/三全音及规则禁区", () => {
  for(let t = 0; t < 12; t++){
    // t/i, sII/ii°, sII7/iiø7, SII/ii, dtIII/bIII, DtIII+/bIII+ (含转位), s/iv, S/IV(IV7兼V7/bVII)
    assert.equal(ML.analyzeChordFunction(mkChord(t, [0, 3, 7]), t, { keyMode: "minor" }).primary.tsd, "t");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [2, 5, 8]), t, { keyMode: "minor" }).primary.tsd, "sII");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [2, 5, 8, 12]), t, { keyMode: "minor" }).primary.tsd, "sII7");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [2, 5, 9]), t, { keyMode: "minor" }).primary.tsd, "SII");

    const dt3 = ML.analyzeChordFunction(mkChord(t, [3, 7, 10]), t, { keyMode: "minor" });
    assert.equal(dt3.primary.tsd, "dtIII");
    assert.equal(dt3.primary.roman, "bIII");

    const dt3Aug = ML.analyzeChordFunction(mkChord(t, [3, 7, 11]), t, { keyMode: "minor" });
    assert.equal(dt3Aug.primary.tsd, "DtIII+");
    assert.equal(dt3Aug.primary.roman, "bIII+");
    // 对称增三第一转位 [7, 11, 15] 在小调仍为 DtIII+6
    const dt3Aug6 = ML.analyzeChordFunction(mkChord(t, [7, 11, 15]), t, { keyMode: "minor" });
    assert.equal(dt3Aug6.primary.tsd, "DtIII+6");
    assert.equal(dt3Aug6.primary.roman, "bIII+6");

    assert.equal(ML.analyzeChordFunction(mkChord(t, [5, 8, 12]), t, { keyMode: "minor" }).primary.tsd, "s");
    const melIV7 = ML.analyzeChordFunction(mkChord(t, [5, 9, 12, 15]), t, { keyMode: "minor" });
    assert.equal(melIV7.primary.roman, "IV7");
    assert.ok(hasAny(melIV7, x => x.roman === "V7/bVII" && x.tsd === "D7/dVII"));

    // d/v 兼 ii7/iv；和声大属必须大写 D/V
    const minV7 = ML.analyzeChordFunction(mkChord(t, [7, 10, 14, 17]), t, { keyMode: "minor" });
    assert.equal(minV7.primary.tsd, "d7");
    assert.ok(hasAny(minV7, x => x.roman === "ii7/iv"));

    const harmV = ML.analyzeChordFunction(mkChord(t, [7, 11, 14]), t, { keyMode: "minor" });
    assert.equal(harmV.primary.tsd, "D");
    assert.equal(harmV.primary.roman, "V");

    // tsVI/bVI 必须全小写 tsVI
    const ts6 = ML.analyzeChordFunction(mkChord(t, [8, 12, 15]), t, { keyMode: "minor" });
    assert.equal(ts6.primary.tsd, "tsVI");
    assert.equal(ts6.primary.roman, "bVI");

    // 旋律升六半减 #viø7
    const melVi = ML.analyzeChordFunction(mkChord(t, [9, 12, 15, 19]), t, { keyMode: "minor" });
    assert.equal(melVi.primary.roman, "#viø7");

    // 自然七级 dVII/bVII 必须并列 D/dtIII / V/bIII
    const nat7 = ML.analyzeChordFunction(mkChord(t, [10, 14, 17]), t, { keyMode: "minor" });
    assert.equal(nat7.primary.tsd, "dVII");
    assert.equal(nat7.primary.roman, "bVII");
    assert.ok(hasAny(nat7, x => x.tsd === "D/dtIII" && x.roman === "V/bIII"), "小调 dVII 须并列 V/bIII");

    // 和声导 DVII / vii° / vii°7 与旋律导半减 viiø7
    const harm7 = ML.analyzeChordFunction(mkChord(t, [11, 14, 17]), t, { keyMode: "minor" });
    assert.equal(harm7.primary.tsd, "DVII");
    assert.equal(harm7.primary.roman, "vii°");

    const mel7 = ML.analyzeChordFunction(mkChord(t, [11, 14, 17, 21]), t, { keyMode: "minor" });
    assert.equal(mel7.primary.tsd, "DVIIø7");
    assert.equal(mel7.primary.roman, "viiø7");

    // 皮卡迪大主 T/I（三和弦兼 V/iv；属七 I7 主为 D7/s / V7/iv）
    const picardy = ML.analyzeChordFunction(mkChord(t, [0, 4, 7]), t, { keyMode: "minor" });
    assert.equal(picardy.primary.tsd, "T");
    assert.equal(picardy.primary.roman, "I");
    assert.ok(hasAny(picardy, x => x.tsd === "D/s" && x.roman === "V/iv"));

    const minI7 = ML.analyzeChordFunction(mkChord(t, [0, 4, 7, 10]), t, { keyMode: "minor" });
    assert.equal(minI7.primary.tsd, "D7/s");
    assert.equal(minI7.primary.roman, "V7/iv");

    // 小调重属 DD / V/V & DDVII7 / vii°7/V，以及严守无 viiø7/V 规则
    assert.equal(ML.analyzeChordFunction(mkChord(t, [2, 6, 9, 12]), t, { keyMode: "minor" }).primary.roman, "V7/V");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [6, 9, 12, 15]), t, { keyMode: "minor" }).primary.roman, "vii°7/V");
    const minS4h = ML.analyzeChordFunction(mkChord(t, [6, 9, 12, 16]), t, { keyMode: "minor" });
    assert.ok(!minS4h.all.some(x => x.roman.includes("viiø7/V")), "小调严禁出现 viiø7/V");

    // 小调副属 V/bVI, V/iv, V/bIII, V/V, V/bVII & 副导 vii°7/iv, vii°7/V, vii°7/bVI, vii°7/bVII
    assert.equal(ML.analyzeChordFunction(mkChord(t, [3, 7, 10, 13]), t, { keyMode: "minor" }).primary.roman, "V7/bVI");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [4, 7, 10, 13]), t, { keyMode: "minor" }).primary.roman, "vii°7/iv");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [7, 10, 13, 16]), t, { keyMode: "minor" }).primary.roman, "vii°7/bVI");
    assert.ok(hasAny(ML.analyzeChordFunction(mkChord(t, [9, 12, 15, 18]), t, { keyMode: "minor" }), x => x.roman === "vii°7/bVII"));
    // 小大调交替借用：iii/DTIII, vi/TSVI
    assert.equal(ML.analyzeChordFunction(mkChord(t, [4, 7, 11]), t, { keyMode: "minor" }).primary.tsd, "DTIII");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [9, 12, 16, 19]), t, { keyMode: "minor" }).all.some(x => x.tsd === "TSVI7"), true);
    // 全部小调三全音替代 subV7/i, subV7/V, subV7/iv, subV7/bIII
    assert.equal(ML.analyzeChordFunction(mkChord(t, [1, 5, 8, 11]), t, { keyMode: "minor" }).primary.roman, "subV7/i");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [6, 10, 13, 16]), t, { keyMode: "minor" }).primary.roman, "subV7/iv");
    assert.equal(ML.analyzeChordFunction(mkChord(t, [4, 8, 11, 14]), t, { keyMode: "minor" }).primary.roman, "subV7/bIII");
    assert.ok(hasAny(ML.analyzeChordFunction(mkChord(t, [8, 12, 15, 18]), t, { keyMode: "minor" }), x => x.roman === "subV7/V"));
  }
});

test("高叠和弦、omit3、sus4、7alt 与斜杠转位保留及对象直传兼容", () => {
  // C13sus4 在 F 大调作属挂四 V13sus4
  const c13susInF = ML.analyzeChordFunction([48, 55, 58, 62, 65, 69], 5, { keyMode: "major" });
  assertValidResult(c13susInF, 5, "major", "tsd");
  assert.equal(c13susInF.primary.group, "D");
  assert.ok(c13susInF.primary.tsd.includes("13sus4") || c13susInF.primary.tsd.includes("D"));

  // G13(omit3) 在 C 大调作属功能 D13(omit3) / V13(omit3)
  const g13omit3 = ML.analyzeChordFunction(
    { rootPc: 7, bassPc: 7, quality: "13(omit3)", symbol: "G13(omit3)", inversion: 0 },
    0,
    { keyMode: "major", notation: "roman" }
  );
  assertValidResult(g13omit3, 0, "major", "roman");
  assert.equal(g13omit3.primary.group, "D");
  assert.equal(g13omit3.primary.roman, "V13(omit3)");

  // C5 omit3 五度力量和弦
  const c5 = ML.analyzeChordFunction([60, 67], 0, { keyMode: "major" });
  assertValidResult(c5, 0, "major", "tsd");
  assert.equal(c5.primary.group, "T");
  assert.equal(c5.primary.tsd, "T(omit3)");
  assert.equal(c5.primary.roman, "I(omit3)");

  // 高叠转位保留数字：G9/B -> 6/5, G13sus4/F -> 2
  const g9Inv1 = ML.analyzeChordFunction(
    { rootPc: 7, bassPc: 11, quality: "dom9", symbol: "G9/B", inversion: 1 },
    0,
    { keyMode: "major" }
  );
  assert.equal(g9Inv1.primary.tsd, "D9(6/5)");
  assert.equal(g9Inv1.primary.roman, "V9(6/5)");

  const g13susInv3 = ML.analyzeChordFunction(
    { rootPc: 7, bassPc: 5, quality: "13sus4", symbol: "G13sus4/F", inversion: 3 },
    0,
    { keyMode: "major" }
  );
  assert.equal(g13susInv3.primary.tsd, "D13sus4(2)");
  assert.equal(g13susInv3.primary.roman, "V13sus4(2)");

  // G7alt 在 C 大调
  const g7alt = ML.analyzeChordFunction(
    { rootPc: 7, bassPc: 7, quality: "dom7alt", symbol: "G7alt", inversion: 0 },
    0,
    { keyMode: "major" }
  );
  assert.equal(g7alt.primary.group, "D");
  assert.equal(g7alt.primary.tsd, "D7alt");
  assert.equal(g7alt.primary.roman, "V7alt");

  // 透传 spellChordCollection 结果对象（含 It+6 / Fr+6 / Ger+6 还原）
  const spIt = ML.spellChordCollection([56, 60, 66], { tonicPc: 0, accPref: "flat" });
  const fnIt = ML.analyzeChordFunction(spIt, 0, { keyMode: "major" });
  assert.equal(fnIt.primary.roman, "It+6");
  assert.equal(fnIt.primary.tsd, "b3DDVII6");

  const spGer = ML.spellChordCollection([56, 60, 63, 66], { tonicPc: 0, accPref: "flat" });
  const fnGer = ML.analyzeChordFunction(spGer, 0, { keyMode: "major" });
  assert.equal(fnGer.primary.roman, "Ger+6");
  assert.equal(fnGer.primary.tsd, "b3DDVII6/5");

  // maxSecondary 截断与双模式 formatHarmonyFuncShort
  const fnMax0 = ML.analyzeChordFunction([56, 60, 63, 66], 0, { keyMode: "major", maxSecondary: 0 });
  assert.equal(fnMax0.secondary.length, 0);
  assert.equal(fnMax0.all.length, 1);
  assert.equal(ML.formatHarmonyFuncShort(fnGer, "tsd"), "b3DDVII6/5");
  assert.equal(ML.formatHarmonyFuncShort(fnGer, "roman"), "Ger+6");

  // alternates 备选联动：C13sus4 附带 Gm11/C 备选
  const fnWithAlt = ML.analyzeChordFunction({
    rootPc: 0, bassPc: 0, quality: "13sus4", symbol: "C13sus4", inversion: 0,
    alternates: [{ rootPc: 7, bassPc: 0, quality: "m11", symbol: "Gm11/C", inversion: -1 }]
  }, 5, { keyMode: "major" });
  assert.equal(fnWithAlt.primary.tsd, "D13sus4");
  assert.ok(hasAny(fnWithAlt, x => x.tsd.startsWith("SII11") && x.roman.startsWith("ii11")));
});

test("审查回归：maj7 禁入 DD/副属/subV、纯大三禁入 subV、dim/half-dim 禁吞噬、零噪声 alternates 与 P2 细节", () => {
  // 1) maj7 严禁进入 DD / V/x / subV7/x（大小调）
  for(const [ivs, forbidden] of [
    [[2, 6, 9, 13], /DD|V\/V/],
    [[4, 8, 11, 15], /D.*\/TSVI|V.*\/vi/],
    [[6, 10, 13, 17], /subV/],
    [[9, 13, 16, 20], /D.*\/SII|V.*\/ii/],
    [[10, 14, 17, 21], /D.*\/dtIII|V.*\/bIII/],
    [[11, 15, 18, 22], /D.*\/DTIII|V.*\/iii/],
  ]){
    const r = ML.analyzeChordFunction(mkChord(0, ivs), 0, { keyMode: "major" });
    assert.ok(!r.all.some(x => forbidden.test(x.tsd) || forbidden.test(x.roman)), `大调 maj7 不应出现 ${forbidden}: ${JSON.stringify(r.all.map(x=>x.tsd+"/"+x.roman))}`);
  }
  for(const [ivs, forbidden] of [
    [[0, 4, 7, 11], /D.*\/s|V.*\/iv/],
    [[2, 6, 9, 13], /DD|V\/V/],
    [[3, 7, 10, 14], /D.*\/tsVI|V.*\/bVI/],
    [[5, 9, 12, 16], /D.*\/dVII|V.*\/bVII/],
    [[6, 10, 13, 17], /subV/],
    [[9, 13, 16, 20], /subV|V.*\/ii/],
    [[10, 14, 17, 21], /D.*\/dtIII|V.*\/bIII/],
  ]){
    const r = ML.analyzeChordFunction(mkChord(0, ivs), 0, { keyMode: "minor" });
    assert.ok(!r.all.some(x => forbidden.test(x.tsd) || forbidden.test(x.roman)), `小调 maj7 不应出现 ${forbidden}: ${JSON.stringify(r.all.map(x=>x.tsd+"/"+x.roman))}`);
  }

  // 2) 纯大三和弦（无 b7）不入 subV7/x
  const pureGbMaj = ML.analyzeChordFunction([54, 58, 61], 0, { keyMode: "major" });
  assert.ok(!hasAny(pureGbMaj, x => /subV/.test(x.roman)));
  const pureAMinFsharp = ML.analyzeChordFunction([54, 58, 61], 9, { keyMode: "minor" });
  assert.ok(!hasAny(pureAMinFsharp, x => /subV/.test(x.roman)));

  // 3) dim / half-dim7 不被 else 吞噬，且无虚假 6/4
  const cDim = ML.analyzeChordFunction([48, 51, 54], 0, { keyMode: "major" });
  assert.equal(cDim.primary.group, "CHR");
  assert.equal(cDim.primary.roman, "i°");
  assert.ok(!hasAny(cDim, x => x.tsd === "T" || x.roman === "I"));

  const fDim = ML.analyzeChordFunction([53, 56, 59], 0, { keyMode: "major" });
  assert.equal(fDim.primary.group, "CHR");
  assert.ok(!hasAny(fDim, x => x.tsd === "S" || x.roman === "IV"));

  const gDim = ML.analyzeChordFunction([55, 58, 61], 0, { keyMode: "major" });
  assert.equal(gDim.primary.group, "CHR");
  assert.ok(!hasAny(gDim, x => x.tsd === "D" || x.roman === "V"));

  const cm7b5 = ML.analyzeChordFunction([48, 51, 54, 58], 0, { keyMode: "major" });
  assert.equal(cm7b5.primary.group, "CHR");
  assert.equal(cm7b5.primary.roman, "iø7");

  const cm7b5Min = ML.analyzeChordFunction([48, 51, 54, 58], 0, { keyMode: "minor" });
  assert.equal(cm7b5Min.primary.group, "CHR");
  assert.equal(cm7b5Min.primary.roman, "iø7");

  // 非和弦音低音（如 C 大三叠 Ab 低音，off === 8）不可伪造 6/4
  const cOverAb = ML.analyzeChordFunction({ rootPc: 0, bassPc: 8, quality: "major", symbol: "C/Ab" }, 0, { keyMode: "major" });
  assert.equal(cOverAb.primary.tsd, "T");
  assert.equal(cOverAb.primary.roman, "I");

  // 4) 噪声 alternates 不得注入常规四音/原位和弦的 secondary[]
  const db7 = ML.analyzeChordFunction([49, 53, 56, 59], 0, { keyMode: "major" });
  assert.ok(!hasAny(db7, x => /S6\/4|IV6\/4/.test(x.tsd + x.roman)));

  const g7Root = ML.analyzeChordFunction([43, 47, 50, 53], 0, { keyMode: "major" });
  assert.ok(!hasAny(g7Root, x => /DVII|vii°/.test(x.tsd + x.roman)));

  const cmaj7Root = ML.analyzeChordFunction([48, 52, 55, 59], 0, { keyMode: "major" });
  assert.ok(!hasAny(cmaj7Root, x => /DTIII|iii/.test(x.tsd + x.roman)));

  // 5) P2 细节：V13sus4 备选对齐 Berklee II-7/5；小调 {2,5,8,11} 注释修正
  const g13susInC = ML.analyzeChordFunction({ rootPc: 7, bassPc: 7, quality: "13sus4", symbol: "G13sus4" }, 0, { keyMode: "major" });
  assert.ok(hasAny(g13susInC, x => x.roman === "II-7/5" && x.tsd.includes("II-7/5")));

  const minDim7B = ML.analyzeChordFunction(mkChord(9, [2, 5, 8, 11]), 9, { keyMode: "minor" });
  assert.ok(minDim7B.primary.systemNote.includes("iiø7 = viiø7/III"));
  assert.ok(!minDim7B.primary.systemNote.includes("ii°7"));
});

test("模块卫生：全部私有顶层声明严格 HF_/hf 前缀，且零 Emoji 与禁止字符", () => {
  const code = readFileSync(join(jsDir, "03b-core-harmony-func.js"), "utf8");
  const cleaned = code
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, "");
  const declRe = /^(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|(?:const|let|class)\s+([A-Za-z_$][\w$]*))/gm;
  const bad = [];
  let m;
  while((m = declRe.exec(cleaned)) !== null){
    const id = m[1] || m[2];
    if(id !== "analyzeChordFunction" && id !== "formatHarmonyFuncShort" && !/^(HF_|hf)/.test(id)){
      bad.push(id);
    }
  }
  assert.deepEqual(bad, [], "存在未加 HF_/hf 前缀的顶层声明: " + bad.join(", "));
  assert.equal(code.match(BANNED_RE), null, "发现禁止的 emoji 或装饰符号");
});
