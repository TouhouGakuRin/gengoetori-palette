/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · MusicXML 4.0 导出引擎测试
// 跑法：node --test tests/musicxml.test.mjs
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
  "07-core-satb.js",
  "08-core-rhythm.js",
  "09-core-borrow.js",
  "09b-core-musicxml.js",
];

function load() {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    code +
      "\nreturn {MODES,TONICS,METERS,meterOf,barBeats,extendedHarmony," +
      "buildMusicXmlScale,buildMusicXmlDeck,MXML_DIVISIONS};"
  );
  return factory();
}

const ML = load();
const byId = id => ML.MODES.find(m => m.id === id);
const tonicOf = pc => ML.TONICS.find(t => t.pc === pc);

// 极简严格 XML 标签配对与头校验（不依赖外部 XML 解析器）
function assertValidMusicXml(xml) {
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), "缺少 UTF-8 XML 声明");
  assert.ok(xml.includes("MusicXML 4.0 Partwise"), "缺少 MusicXML 4.0 DOCTYPE");
  assert.ok(xml.includes('<score-partwise version="4.0">'), "缺少 score-partwise version 4.0");
  assert.ok(xml.trimEnd().endsWith("</score-partwise>"), "未以 </score-partwise> 结束");
  // 不允许裸 &（非实体）
  assert.equal(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/.test(xml), false, "存在未转义 & 字符");

  // 剥离声明与 DOCTYPE 后做标签栈平衡检查
  const body = xml.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!DOCTYPE[\s\S]*?>/g, "");
  const stack = [];
  const re = /<\/?([a-zA-Z0-9_-]+)(?:\s+[^<>]*?)?(\/?)>/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const raw = m[0], tag = m[1], selfClose = m[2] === "/";
    if (selfClose) continue;
    if (raw.startsWith("</")) {
      const top = stack.pop();
      assert.equal(top, tag, `XML 标签不匹配：期望 </${top}>，实际 </${tag}>`);
    } else {
      stack.push(tag);
    }
  }
  assert.deepEqual(stack, [], "XML 存在未闭合标签：" + stack.join(", "));
}

// 校验每个 <measure> 里第一声部（主音符非 <chord/>）与 <backup> 的总时值精准等于 barDiv
function assertMeasureDurations(xml, expectedBarDiv) {
  const measures = xml.match(/<measure\b[\s\S]*?<\/measure>/g) || [];
  assert.ok(measures.length >= 1, "至少应有 1 个小节");
  for (const meas of measures) {
    // 统计每个 voice 的非 chord note duration 之和
    const voiceTotals = {};
    const notes = meas.match(/<note>[\s\S]*?<\/note>/g) || [];
    for (const n of notes) {
      if (n.includes("<chord/>")) continue;
      const dM = n.match(/<duration>(\d+)<\/duration>/);
      const vM = n.match(/<voice>(\d+)<\/voice>/);
      assert.ok(dM && vM, "音符缺少 duration 或 voice");
      const v = vM[1];
      voiceTotals[v] = (voiceTotals[v] || 0) + Number(dM[1]);
    }
    for (const [v, tot] of Object.entries(voiceTotals)) {
      assert.equal(tot, expectedBarDiv, `声部 ${v} 小节时值应为 ${expectedBarDiv}，实际 ${tot}`);
    }
  }
}

test("buildMusicXmlScale：基础大调/小调音阶输出合法 MusicXML 4.0 与正确调号", () => {
  const xmlG = ML.buildMusicXmlScale(byId("ion"), tonicOf(7), { meter: "4/4", bpm: 108 });
  assertValidMusicXml(xmlG);
  assert.ok(xmlG.includes("<fifths>1</fifths>"), "G 大调应为 1 个升号");
  assert.ok(xmlG.includes("<mode>major</mode>"));
  assert.ok(xmlG.includes("<beats>4</beats>") && xmlG.includes("<beat-type>4</beat-type>"));
  assert.ok(xmlG.includes('tempo="108"'));
  assertMeasureDurations(xmlG, 8);

  const xmlEb = ML.buildMusicXmlScale(byId("ion"), tonicOf(3), { meter: "3/4" });
  assertValidMusicXml(xmlEb);
  assert.ok(xmlEb.includes("<fifths>-3</fifths>"), "Eb 大调应为 3 个降号");
  assert.ok(xmlEb.includes("<beats>3</beats>") && xmlEb.includes("<beat-type>4</beat-type>"));
  assertMeasureDurations(xmlEb, 6);

  // 本位自然大小调调号：C 利底亚 0 调号 + 显式 F#，D 多利亚 -1 调号 + 显式 B 还原
  const xmlCLyd = ML.buildMusicXmlScale(byId("lyd"), tonicOf(0), { meter: "4/4" });
  assertValidMusicXml(xmlCLyd);
  assert.ok(xmlCLyd.includes("<fifths>0</fifths>"), "C 利底亚 MusicXML 应为 0 调号");
  assert.ok(xmlCLyd.includes("<accidental>sharp</accidental>"), "C 利底亚应显式写出 F# 临时升号");

  const xmlDDor = ML.buildMusicXmlScale(byId("dor"), tonicOf(2), { meter: "4/4" });
  assertValidMusicXml(xmlDDor);
  assert.ok(xmlDDor.includes("<fifths>-1</fifths>"), "D 多利亚 MusicXML 应为 1 个降号");
  assert.ok(xmlDDor.includes("<accidental>natural</accidental>"), "D 多利亚应显式写出 B 临时还原号");
});

test("buildMusicXmlScale：完整支持全部 7 种拍号与八分符杠 <beam>", () => {
  for (const mt of ML.METERS) {
    const xml = ML.buildMusicXmlScale(byId("ion"), tonicOf(0), { meter: mt.id, noteDur: 0.5 });
    assertValidMusicXml(xml);
    assert.ok(xml.includes(`<beats>${mt.num}</beats>`), `${mt.id} 缺少 beats`);
    assert.ok(xml.includes(`<beat-type>${mt.den}</beat-type>`), `${mt.id} 缺少 beat-type`);
    assert.ok(xml.includes('<beam number="1">begin</beam>'), `${mt.id} 八分音阶缺少 beam begin`);
    assert.ok(xml.includes('<beam number="1">end</beam>'), `${mt.id} 八分音阶缺少 beam end`);
    assertMeasureDurations(xml, Math.round(ML.barBeats(mt) * ML.MXML_DIVISIONS));
  }
});

test("buildMusicXmlScale：重升号（double-sharp）与重降号（flat-flat）准确写出", () => {
  // C# 和声小调第 7 级为 B#（+1），但 F# 利底亚增二 / C# 匈牙利大调等会出现重升；直接测 C# 和声小调的 G# 和声小调等
  // C# 利底亚增二(lyd2): 第 2 级 D## (+2), 第 4 级 F## (+2)
  const xmlSharp = ML.buildMusicXmlScale(byId("lyd2"), tonicOf(1), { meter: "4/4" });
  assertValidMusicXml(xmlSharp);
  assert.ok(xmlSharp.includes("<alter>2</alter>"), "应输出 <alter>2</alter>");
  assert.ok(xmlSharp.includes("<accidental>double-sharp</accidental>"), "应输出 double-sharp");

  // Eb 超级洛克里亚降七(uloc): 第 7 级 Dbb (-2)
  const xmlFlat = ML.buildMusicXmlScale(byId("uloc"), tonicOf(3), { meter: "4/4" });
  assertValidMusicXml(xmlFlat);
  assert.ok(xmlFlat.includes("<alter>-2</alter>"), "应输出 <alter>-2</alter>");
  assert.ok(xmlFlat.includes("<accidental>flat-flat</accidental>"), "应输出 flat-flat");
});

test("buildMusicXmlDeck：支持休止、附点、跨小节延音线、八分符杠与大谱表", () => {
  const slots = [
    { d: 0, dur: 0.5 },
    { d: 3, dur: 0.5 },
    { d: 4, dur: 1.5 },
    { rest: true, dur: 0.5 },
    { d: 0, dur: 3 }, // 在第 3 拍起占 3 拍 → 必跨小节线产生 tie start/stop
  ];
  const xml = ML.buildMusicXmlDeck(slots, byId("ion"), tonicOf(0), { meter: "4/4", layout: "grand" });
  assertValidMusicXml(xml);
  assert.ok(xml.includes("<staves>2</staves>"), "大谱表应有 2 行谱");
  assert.ok(xml.includes("<backup>"), "大谱表应含 backup");
  assert.ok(xml.includes("<rest/>"), "应含休止符");
  assert.ok(xml.includes("<dot/>"), "应含附点");
  assert.ok(xml.includes('<tie type="start"/>') && xml.includes('<tie type="stop"/>'), "跨小节应含 tie");
  assert.ok(xml.includes('<tied type="start"/>') && xml.includes('<tied type="stop"/>'), "跨小节应含 notations/tied");
  assert.ok(xml.includes('<beam number="1">begin</beam>') && xml.includes('<beam number="1">end</beam>'), "八分音符应有 beam");
  assertMeasureDurations(xml, 8);
});

test("buildMusicXmlDeck：四行谱 SATB（satb4）与大谱表 SATB 均通过结构与声部校验", () => {
  const slots = [
    { d: 0, n: 3, beats: 2, lockS: 76, lockB: 48 },
    { d: 3, n: 3, beats: 2 },
    { d: 4, n: 4, beats: 2 },
    { d: 0, n: 3, beats: 2 },
  ];

  // 四行谱 SATB
  const xml4 = ML.buildMusicXmlDeck(slots, byId("ion"), tonicOf(0), {
    meter: "4/4",
    satb: true,
    four: true,
  });
  assertValidMusicXml(xml4);
  for (const pid of ["P1", "P2", "P3", "P4"]) {
    assert.ok(xml4.includes(`<score-part id="${pid}">`), `缺少声部 ${pid}`);
    assert.ok(xml4.includes(`<part id="${pid}">`), `缺少乐谱体 ${pid}`);
  }
  assert.ok(xml4.includes("<part-name>Soprano</part-name>"));
  assert.ok(xml4.includes("<part-name>Alto</part-name>"));
  assert.ok(xml4.includes("<part-name>Tenor</part-name>"));
  assert.ok(xml4.includes("<part-name>Bass</part-name>"));
  assert.ok(xml4.includes("<clef-octave-change>-1</clef-octave-change>"), "男高音应带低八度高音谱号");
  assert.ok(xml4.includes("<group-symbol>bracket</group-symbol>"));
  assertMeasureDurations(xml4, 8);

  // 大谱表 SATB（4 声部双符干）
  const xmlG = ML.buildMusicXmlDeck(slots, byId("ion"), tonicOf(0), {
    meter: "6/8",
    satb: true,
    layout: "grand",
  });
  assertValidMusicXml(xmlG);
  assert.ok(xmlG.includes("<staves>2</staves>"));
  assert.ok(xmlG.includes("<stem>up</stem>") && xmlG.includes("<stem>down</stem>"));
  assert.ok(xmlG.includes("<beats>6</beats>") && xmlG.includes("<beat-type>8</beat-type>"));
  assertMeasureDurations(xmlG, 6);
});

test("buildMusicXmlDeck：支持高阶外借和弦（如 Ger+6）与空进行兜底", () => {
  const ext = ML.extendedHarmony(byId("ion"), tonicOf(0), 4);
  const ger6 = ext.neapolitanAug6.find(x => x.roman === "Ger+6");
  const xmlEx = ML.buildMusicXmlDeck(
    [{ ex: ger6, dur: 2 }, { d: 4, dur: 2 }],
    byId("ion"),
    tonicOf(0),
    { meter: "4/4", layout: "single" }
  );
  assertValidMusicXml(xmlEx);
  assert.ok(xmlEx.includes("<words>Ger+6 Ger+6</words>") || xmlEx.includes("Ger+6"));
  assert.ok(xmlEx.includes("<accidental>sharp</accidental>") && xmlEx.includes("<accidental>flat</accidental>"));
  assertMeasureDurations(xmlEx, 8);

  const xmlEmpty = ML.buildMusicXmlDeck([], byId("ion"), tonicOf(0), { meter: "7/8" });
  assertValidMusicXml(xmlEmpty);
  assert.ok(xmlEmpty.includes("<rest/>"));
  assertMeasureDurations(xmlEmpty, 7);
});

// 严格校验每个声部每个小节内 <beam number="1"> 完整闭合（无孤立 begin/continue/end）
function assertBalancedBeams(xml) {
  const measures = xml.match(/<measure\b[\s\S]*?<\/measure>/g) || [];
  for (const meas of measures) {
    const byVoice = {};
    const notes = meas.match(/<note>[\s\S]*?<\/note>/g) || [];
    for (const n of notes) {
      if (n.includes("<chord/>")) continue;
      const vM = n.match(/<voice>(\d+)<\/voice>/);
      const v = vM ? vM[1] : "1";
      const bM = n.match(/<beam number="1">(\w+)<\/beam>/);
      const isRest = n.includes("<rest/>");
      if (!byVoice[v]) byVoice[v] = { open: false };
      if (isRest) {
        assert.equal(byVoice[v].open, false, `声部 ${v} 在休止符前存在未闭合的 <beam>`);
        continue;
      }
      if (!bM) {
        assert.equal(byVoice[v].open, false, `声部 ${v} 在无符杠音符前存在未闭合的 <beam>`);
        continue;
      }
      const state = bM[1];
      if (state === "begin") {
        assert.equal(byVoice[v].open, false, `声部 ${v} 重复开启 <beam>`);
        byVoice[v].open = true;
      } else if (state === "continue") {
        assert.equal(byVoice[v].open, true, `声部 ${v} 未开启即出现 continue <beam>`);
      } else if (state === "end") {
        assert.equal(byVoice[v].open, true, `声部 ${v} 未开启即出现 end <beam>`);
        byVoice[v].open = false;
      }
    }
    for (const [v, st] of Object.entries(byVoice)) {
      assert.equal(st.open, false, `声部 ${v} 小节结束时存在未闭合的 <beam>`);
    }
  }
}

test("R2 回归：大谱表按 C4(60) 拆表后独立重算各声部八分 <beam>，休止不断裂且无未闭合符杠", () => {
  // 同一 4/4 半小节拍组（4 个 0.5 拍）里交替出现纯高音与纯低音和弦：
  // 拍点 0: 高音(C4,E4,G4)；拍点 0.5: 低音(C3,E3,G3)；拍点 1.0: 高音；拍点 1.5: 高音
  // 高音谱表实际为 [音, 休, 音, 音] -> 拍点 0 孤立不加 beam，拍点 1.0/1.5 组成 begin+end
  // 低音谱表实际为 [休, 音, 休, 休] -> 拍点 0.5 孤立不加 beam
  const slots = [
    { d: 0, dur: 0.5, midis: [60, 64, 67] },
    { d: 3, dur: 0.5, midis: [48, 52, 55] },
    { d: 4, dur: 0.5, midis: [62, 67, 71] },
    { d: 0, dur: 0.5, midis: [64, 67, 72] },
    { d: 0, dur: 2,   midis: [48, 60, 64, 67] },
  ];
  const xml = ML.buildMusicXmlDeck(slots, byId("ion"), tonicOf(0), { meter: "4/4", layout: "grand" });
  assertValidMusicXml(xml);
  assertMeasureDurations(xml, 8);
  assertBalancedBeams(xml);

  // 确认高音谱表（voice 1）恰好有一组闭合的 begin/end，低音谱表（voice 2）孤立八分无 beam
  const notes = xml.match(/<note>[\s\S]*?<\/note>/g) || [];
  const v1Beams = notes
    .filter(n => !n.includes("<chord/>") && n.includes("<voice>1</voice>") && n.includes("<beam"))
    .map(n => n.match(/<beam number="1">(\w+)<\/beam>/)[1]);
  const v2Beams = notes
    .filter(n => !n.includes("<chord/>") && n.includes("<voice>2</voice>") && n.includes("<beam"))
    .map(n => n.match(/<beam number="1">(\w+)<\/beam>/)[1]);
  assert.deepEqual(v1Beams, ["begin", "end"], "高音谱表应仅对拍点 1.0/1.5 连续非休止八分成对加符杠");
  assert.deepEqual(v2Beams, [], "低音谱表孤立八分不应出现 <beam>");
});

test("R2 回归：buildMusicXmlDeck 读取槽位 SATB 配声优先采用 slot.satbFix 其次 slot.satb", () => {
  const slots = [
    {
      d: 0, n: 3, beats: 2,
      satb:    { S: 72, A: 64, T: 55, B: 48 }, // C5 E4 G3 C3
      satbFix: { S: 79, A: 72, T: 64, B: 48 }, // G5 C5 E4 C3（应优先采用）
    },
    {
      d: 4, n: 3, beats: 2,
      satb:    { S: 74, A: 67, T: 59, B: 43 }, // D5 G4 B3 G2（无 satbFix 时回退 satb）
    },
  ];
  // 四行谱 SATB
  const xml4 = ML.buildMusicXmlDeck(slots, byId("ion"), tonicOf(0), { meter: "4/4", satb: true, four: true });
  assertValidMusicXml(xml4);
  assertMeasureDurations(xml4, 8);
  const p1 = xml4.match(/<part id="P1">[\s\S]*?<\/part>/)[0];
  assert.ok(
    p1.includes("<step>G</step>\n            <octave>5</octave>") ||
    /<step>G<\/step>[\s\S]*?<octave>5<\/octave>/.test(p1.match(/<note>[\s\S]*?<\/note>/)[0]),
    "P1 首音应为 satbFix 的 G5(79)"
  );
  // 大谱表 SATB 同样优先采用 satbFix
  const xmlG = ML.buildMusicXmlDeck(slots, byId("ion"), tonicOf(0), { meter: "4/4", satb: true, layout: "grand" });
  assertValidMusicXml(xmlG);
  assertMeasureDurations(xmlG, 8);
  const firstNoteG = xmlG.match(/<note>[\s\S]*?<\/note>/)[0];
  assert.ok(firstNoteG.includes("<step>G</step>") && firstNoteG.includes("<octave>5</octave>"),
    "大谱表 SATB 首音应为 satbFix 的 G5(79)");
});
