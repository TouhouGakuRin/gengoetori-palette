/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · 五线谱引擎测试
// 跑法：node tests/staff.test.mjs
// 基线：tests/staff.golden.json（删除它或 UPDATE_GOLDEN=1 时重建）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const jsDir = join(here, "..", "src", "js");
const FILES = [
  "00-core-pitch.js",
  "01-core-scales.js",
  "02-core-chords.js",
  "03-core-theory.js",
  "04-core-midi.js",
  "08-core-rhythm.js",
  "20-render-staff.js",
];
const stateStub = { voicing: "7", inv: 0, spread: "close" };

function load() {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {MODES,TONICS,spell,chordOf,chordVoicing,chordDegrees,chordSize,drawStaff,drawRows,drawGrand,drawStack,planMeter,meterOf,staffShift,octaveFor,pickSpelling,bestKeySig,keyNotesOfFifths,keyFifthsFor,IONIAN,G,MET,estSvgTextW,splitNoteSubLines,parseStageChordLabel};"
  );
  return factory(stateStub);
}
const ML = load();

// 与界面里 staffChordGroups 同构：把某个调式某级的和弦摆到谱上
function chordGroups(mode, tonic, inv, spread) {
  const sp = ML.spell(mode, tonic);
  const base = 60 + tonic.pc;
  const gs = [];
  for (let i = 0; i < mode.pcs.length; i++) {
    const v = ML.chordVoicing(mode, i, { inv, spread, voicing: "7" });
    const r0 = base + mode.pcs[i];
    const sh = ML.staffShift(r0, v.off);
    const notes = v.degs.map((j, k) => {
      const midi = r0 + v.off[k] + sh;
      const oct = ML.octaveFor(sp[j].li, midi);
      return { step: sp[j].li + 7 * oct, li: sp[j].li, nacc: sp[j].nacc };
    });
    gs.push({ label: sp[i].roman, sub: sp[i].name + ML.chordOf(mode, i, "7").sym, notes });
  }
  return gs;
}

function scaleGroups(mode, tonic) {
  const sp = ML.spell(mode, tonic);
  const base = 60 + tonic.pc;
  const gs = [];
  for (let i = 0; i < mode.pcs.length; i++) {
    const midi = base + mode.pcs[i];
    const oct = ML.octaveFor(sp[i].li, midi);
    gs.push({ label: sp[i].roman, sub: sp[i].name,
      notes: [{ step: sp[i].li + 7 * oct, li: sp[i].li, nacc: sp[i].nacc }] });
  }
  const oct2 = ML.octaveFor(sp[0].li, base + 12);
  gs.push({ label: sp[0].roman + "′", sub: sp[0].name,
    notes: [{ step: sp[0].li + 7 * oct2, li: sp[0].li, nacc: sp[0].nacc }] });
  return gs;
}

test("五线谱：每个调式 × 主音都画得出来（不抛错、SVG 结构完整）", () => {
  for (const m of ML.MODES) {
    for (const t of ML.TONICS) {
      const n = m.pcs.length;
      const cs = ML.chordSize(m, 0, "7");
      for (const [kind, groups, heads, stems] of [
        ["scale", scaleGroups(m, t), n + 1, n + 1],
        ["chord", chordGroups(m, t, 0, "close"), cs * n, n],
      ]) {
        const r = ML.drawStaff(groups, { slotW: kind === "scale" ? 46 : 120, scale: 1.75 });
        assert.ok(r.markup.startsWith("<g transform=\"scale("), `${m.id}/${t.pc}/${kind} 缺外层 g`);
        assert.ok(r.W > 0 && r.H > 0);
        const h = r.markup.match(/class="nh"/g) || [];
        assert.equal(h.length, heads, `${m.id}/${t.pc}/${kind} 符头数不对`);
        const s = r.markup.match(/class="st"/g) || [];
        assert.equal(s.length, stems, `${m.id}/${t.pc}/${kind} 符干数不对`);
      }
    }
  }
});

test("五线谱：二度音必须左右错开（不能同 x）", () => {
  let checked = 0, worst = 0;
  for (const m of ML.MODES) {
    const t = ML.TONICS[0];
    const sp = ML.spell(m, t);
    for (let i = 0; i < m.pcs.length; i++) {
      for (const inv of [0, 1, 2, 3]) {
        for (const spread of ["close", "open"]) {
          const v = ML.chordVoicing(m, i, { inv, spread, voicing: "7" });
          const r0 = 60 + t.pc + m.pcs[i];
          const sh = ML.staffShift(r0, v.off);
          const notes = v.degs.map((j, k) => {
            const midi = r0 + v.off[k] + sh;
            const oct = ML.octaveFor(sp[j].li, midi);
            return { step: sp[j].li + 7 * oct, li: sp[j].li, nacc: sp[j].nacc };
          });
          const sorted = notes.slice().sort((a, b) => a.step - b.step);
          const hasSecond = sorted.some((n, k) => k && n.step - sorted[k - 1].step === 1);
          if (!hasSecond) continue;
          const r = ML.drawStaff([{ label: "x", sub: "x", notes }], { slotW: 200, scale: 1 });
          // 新版用 SMuFL 字形，符头是 <text x=...>（x 是字形左缘，符头宽 1.18sp = 11.8）
          const cols = [...r.markup.matchAll(/class="nh" x="(-?[\d.]+)"/g)]
            .map(m => +m[1] + 5.9);
          assert.equal(cols.length, notes.length);
          // 二度的那两枚必须落在不同的 cx 上，且「下左、上右」，符干从两枚之间穿过（规范 1.9.4.1）
          const stem = [...r.markup.matchAll(/class="st" x1="(-?[\d.]+)"/g)].map(m => +m[1])[0];
          const pairs = [];
          for (let k = 1; k < sorted.length; k++) {
            if (sorted[k].step - sorted[k - 1].step === 1) {
              const idxA = notes.indexOf(sorted[k - 1]);
              const idxB = notes.indexOf(sorted[k]);
              pairs.push([cols[idxA], cols[idxB]]);
            }
          }
          for (const [a, b] of pairs) {
            worst = Math.max(worst, Math.abs(a - b));
            assert.ok(Math.abs(a - b) >= 9, `${m.id}/${i}/inv${inv}/${spread} 二度没分开：${a} vs ${b}`);
            // 规范 1.9.4.1 只对「一对」二度要求下左上右；三音以上的音簇按 1.14.3.5 上下交替，
            // 所以「下左」只在整组正好两枚（单一一对）时才成立。
            if (notes.length === 2) {
              assert.ok(a < b, `${m.id}/${i}/inv${inv}/${spread} 下面的符头应当靠左：${a} vs ${b}`);
              if (stem != null) {
                assert.ok(a < stem && b > stem,
                  `${m.id}/${i}/inv${inv}/${spread} 符干应从两枚符头之间穿过：stem ${stem}，符头 ${a}/${b}`);
              }
            }
          }
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 20, `含二度的情形只有 ${checked} 个，测试覆盖不足`);
});

test("五线谱：与基线一致（golden）", () => {
  const rows = [];
  for (const m of ML.MODES.slice(0, 33)) {
    for (const t of ML.TONICS) {
      for (const [kind, groups, opt] of [
        ["S", scaleGroups(m, t), { slotW: 46, scale: 1.75 }],
        ["C0", chordGroups(m, t, 0, "close"), { slotW: 120, scale: 2 }],
        ["C2", chordGroups(m, t, 2, "open"), { slotW: 120, scale: 2 }],
      ]) {
        const r = ML.drawStaff(groups, opt);
        rows.push(`${m.id}|${t.pc}|${kind}|${r.W}x${r.H}|${hash(r.markup)}`);
      }
    }
  }
  const goldenPath = join(here, "staff.golden.json");
  if (!existsSync(goldenPath) || process.env.UPDATE_GOLDEN === "1") {
    writeFileSync(goldenPath, rows.join("\n") + "\n", "utf8");
    console.log(`已写入基线 tests/staff.golden.json（${rows.length} 行）`);
    return;
  }
  const want = readFileSync(goldenPath, "utf8").trimEnd().split("\n");
  assert.equal(rows.length, want.length, "基线行数变了");
  const diff = rows.map((r, i) => (r === want[i] ? null : `${want[i]}  →  ${r}`)).filter(Boolean);
  assert.equal(diff.length, 0, "谱面与基线不一致：\n" + diff.slice(0, 6).join("\n"));
});

/* ---------- 带拍号的谱面（v16 新增） ---------- */

const ONE = [{ step: 34, li: 2, nacc: 0 }];   // 随便一个音，够画就行

test("拍号谱面：拍号数字 / 小节线 / 全音符没有符干", () => {
  const meter = ML.meterOf("4/4");
  const r = ML.drawStaff([{ dur: 4, notes: ONE }], { meter, slotW: 104, scale: 1 });
  const ts = r.markup.match(/class="ts"/g) || [];
  assert.equal(ts.length, 2, "拍号应当有两个数字（分子 + 分母）");
  const bl = r.markup.match(/class="bl"/g) || [];
  assert.equal(bl.length, 2, "一小节只需要起、止两道小节线");
  assert.equal((r.markup.match(/class="st"/g) || []).length, 0, "全音符不该有符干");
  assert.ok(r.markup.includes("\uE0A2"), "全音符要用 Bravura 的全音符头");
});

test("拍号谱面：附点二分带附点、二分带符干", () => {
  const meter = ML.meterOf("4/4");
  const r = ML.drawStaff([{ dur: 3, notes: ONE }], { meter, slotW: 104, scale: 1 });
  assert.equal((r.markup.match(/class="dot"/g) || []).length, 1, "三拍应当画一个附点");
  assert.equal((r.markup.match(/class="st"/g) || []).length, 1);
  const q = ML.drawStaff([{ dur: 2, notes: ONE }], { meter, slotW: 104, scale: 1 });
  assert.equal((q.markup.match(/class="dot"/g) || []).length, 0, "二分音符没有附点");
});

test("拍号谱面：休止符按位置挂在线上", () => {
  const meter = ML.meterOf("4/4");
  const whole = ML.drawStaff([{ dur: 4, rest: true }], { meter, slotW: 104, scale: 1 });
  assert.equal((whole.markup.match(/class="rst"/g) || []).length, 1);
  assert.ok(whole.markup.includes("\uE4E3"), "四拍休止用全休止符");
  const half = ML.drawStaff([{ dur: 2, rest: true }, { dur: 2, rest: true }], { meter, slotW: 104, scale: 1 });
  assert.ok(half.markup.includes("\uE4E4"), "两拍休止用二分休止符");
  const qtr = ML.drawStaff([{ dur: 1, rest: true }], { meter, slotW: 104, scale: 1 });
  assert.ok(qtr.markup.includes("\uE4E5"), "一拍休止用四分休止符");
});

test("拍号谱面：跨小节的长音自动切分并加延音线", () => {
  const meter = ML.meterOf("4/4");
  const r = ML.drawStaff([{ dur: 6, notes: ONE }], { meter, slotW: 104, scale: 1 });
  assert.equal((r.markup.match(/class="bl"/g) || []).length, 3, "两小节＝起、中、止三道线");
  assert.equal((r.markup.match(/class="tie"/g) || []).length, 1, "被小节线切断处要有延音线");
  // 3/4 下的三拍刚好一小节，不该有延音线
  const r3 = ML.drawStaff([{ dur: 3, notes: ONE }], { meter: ML.meterOf("3/4"), slotW: 104, scale: 1 });
  assert.equal((r3.markup.match(/class="tie"/g) || []).length, 0);
  assert.equal((r3.markup.match(/class="bl"/g) || []).length, 2, "3/4 的三拍只占一小节");
});

test("拍号谱面：大谱表上下两行的小节线必须对齐", () => {
  const meter = ML.meterOf("4/4");
  const gs = scaleGroups(ML.MODES[0], ML.TONICS[0]);
  const tre = gs.slice(0, 3).map(g => ({ dur: 2, notes: g.notes }));
  const bas = gs.slice(3, 6).map(g => ({ dur: 2, notes: g.notes }));
  const r = ML.drawGrand(tre, bas, { meter, slotW: 104, scale: 1 });
  const bars = [...r.markup.matchAll(/class="bl" x1="([\d.]+)" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/g)]
    .map(m => ({ x: +m[1], y1: +m[2], y2: +m[3] }));
  // 连谱号那条纵线贯通上下两行，比单行谱表的小节线长得多
  const sys = bars.filter(b => b.y2 - b.y1 > 60);
  assert.equal(sys.length, 1, "大谱表左侧只该有一条连谱线");
  const inner = bars.filter(b => b.y2 - b.y1 < 60);
  const rows = {};
  for(const b of inner) (rows[b.y1] = rows[b.y1] || []).push(b.x);
  const ys = Object.keys(rows);
  assert.equal(ys.length, 2, "上下两行各三道线，共两组");
  assert.deepEqual(rows[ys[0]].sort((a, b) => a - b), rows[ys[1]].sort((a, b) => a - b),
    "上下两行的小节线 x 必须一致");
  assert.equal(rows[ys[0]].length, 3, "两小节＝起、中、止三道线");
});

test("大谱表用花连谱号（大括号），不是直连谱号", () => {
  const meter = ML.meterOf("4/4");
  const gs = scaleGroups(ML.MODES[0], ML.TONICS[0]);
  const tre = gs.slice(0, 2).map(g => ({ dur: 2, notes: g.notes }));
  const bas = gs.slice(2, 4).map(g => ({ dur: 2, notes: g.notes }));
  const r = ML.drawGrand(tre, bas, { meter, slotW: 104, scale: 1 });
  assert.equal((r.markup.match(/class="brc"/g) || []).length, 1, "一处花连谱号");
  assert.ok(r.markup.includes("\uE000"), "花连谱号用 Bravura 的 brace 字形");
  assert.ok(!/class="brk"/.test(r.markup), "大谱表不该再画直连谱号造型的短线");
  // 花括号的竖拉比例：竖向缩放 × 字形自然高度（4sp）要正好等于连谱线的长度
  const m = r.markup.match(/translate\(([-\d.]+),([-\d.]+)\) scale\(([\d.]+),([\d.]+)\)"><text class="brc"/);
  assert.ok(m, "花连谱号要带 translate + scale");
  const sysLine = r.markup.match(/class="bl" x1="([\d.]+)" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/);
  const top = +sysLine[2], bot = +sysLine[3];
  assert.equal(+m[2], bot, "花连谱号的基线要落在低音谱表底线上");
  assert.ok(Math.abs(40 * +m[4] - (bot - top)) < 0.5, "竖拉后正好贯通两行谱表：" + (40 * +m[4]) + " vs " + (bot - top));
  assert.ok(+m[3] > 1.5, "横向上也要放宽，不然拉长后会细成一根线");
});

// FNV-1a，够用来发现任何一像素的改动
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/* ---------- metered 谱面也要带 label / sub / 违规红点（进行台全程走这条路） ---------- */

test("拍号谱面：组的标签 / 和弦记号 / 违规红点画在该组首片的列上", () => {
  const meter = ML.meterOf("4/4");
  const r = ML.drawStaff([
    { label: "I", sub: "Cmaj7", warn: true, dur: 4, notes: ONE },
    { label: "V7", sub: "G7", dur: 4, notes: ONE },
  ], { meter, slotW: 104, scale: 1 });
  assert.equal((r.markup.match(/class="lab"/g) || []).length, 2, "两组各一个级数标签");
  assert.equal((r.markup.match(/class="cnm"/g) || []).length, 2, "两组各一个和弦记号");
  assert.equal((r.markup.match(/class="warn"/g) || []).length, 1, "只有违规的那组画红点");
  assert.ok(r.markup.includes(">I</text>"), "标签内容是 I");
  assert.ok(r.markup.includes(">V7</text>"), "标签内容是 V7");
  // 跨小节被切成两片的组：标签只出现一次
  const r2 = ML.drawStaff([{ label: "I", sub: "Cmaj7", dur: 6, notes: ONE }],
    { meter, slotW: 104, scale: 1 });
  assert.equal((r2.markup.match(/class="lab"/g) || []).length, 1, "切两片的长音只画一个标签");
  assert.equal((r2.markup.match(/class="cnm"/g) || []).length, 1, "切两片的长音只画一个记号");
});

/* ---------- Wave 2 深度回归测试 ---------- */

test("五线谱：临时记号按绝对升降绘制（重升 U+E263 / 重降 U+E264 / 单升降不变重）", () => {
  // 7 升调号下的 F## 必须画重升号 U+E263，不能因 alt=2-1=1 误画单升号
  const fss = ML.drawStaff([{ notes: [{ step: 31, li: 3, nacc: 2 }] }], {
    keyNotes: ML.keyNotesOfFifths(7), slotW: 80, scale: 1,
  });
  assert.ok(fss.markup.includes(ML.G.doubleSharp), "F## 在 7 升调号下应画重升号 U+E263");
  assert.ok(!fss.markup.includes(`class="acc"`) || !fss.markup.match(/class="acc"[^>]*>\uE262</), "F## 不得误画成单升号");

  // 7 降调号下的 Bbb 必须画重降号 U+E264
  const bbb = ML.drawStaff([{ notes: [{ step: 34, li: 6, nacc: -2 }] }], {
    keyNotes: ML.keyNotesOfFifths(-7), slotW: 80, scale: 1,
  });
  assert.ok(bbb.markup.includes(ML.G.doubleFlat), "Bbb 在 7 降调号下应画重降号 U+E264");

  // 6 升调号（含 E#）下的 Eb 必须画单降号 U+E260，不得因 alt=-1-1=-2 误画两个降号
  const eb = ML.drawStaff([{ notes: [{ step: 30, li: 2, nacc: -1 }] }], {
    keyNotes: ML.keyNotesOfFifths(6), slotW: 80, scale: 1,
  });
  const accMatch = eb.markup.match(/class="acc"[^>]*>([^<]+)</);
  assert.ok(accMatch && accMatch[1] === ML.G.flat, "升号调里的单降音只能画单个降号");
});

test("拍号谱面：小节内临时记号追踪（同小节还原号补画、跨小节 tieIn 不重复画）", () => {
  const meter = ML.meterOf("4/4");
  const r1 = ML.drawStaff([
    { dur: 2, notes: [{ step: 31, li: 3, nacc: 1 }] },
    { dur: 2, notes: [{ step: 31, li: 3, nacc: 0 }] },
  ], { meter, keyNotes: ML.keyNotesOfFifths(0), slotW: 92, scale: 1 });
  assert.ok(r1.markup.includes(ML.G.sharp), "前拍 F# 应画升号");
  assert.ok(r1.markup.includes(ML.G.natural), "同小节后拍 F♮ 必须补画还原号");

  const r2 = ML.drawStaff([
    { dur: 6, notes: [{ step: 31, li: 3, nacc: 1 }] },
  ], { meter, keyNotes: ML.keyNotesOfFifths(0), slotW: 92, scale: 1 });
  const sharps = r2.markup.match(/class="acc"[^>]*>\uE262</g) || [];
  assert.equal(sharps.length, 1, "跨小节延音线续片不应重复画临时升号");
});

test("五线谱：非对称槽宽彻底消除全库临时记号左溢碰撞（60 音阶 × 12 主音）", () => {
  for (const m of ML.MODES) {
    for (const t of ML.TONICS) {
      const sp = ML.spell(m, t);
      const base = 60 + t.pc;
      const gs = [];
      for (let i = 0; i < m.pcs.length; i++) {
        const v = ML.chordVoicing(m, i, { voicing: "7", inv: 0, spread: "close" });
        const r0 = base + m.pcs[i], sh = ML.staffShift(r0, v.off), li0 = sp[i].li;
        const notes = v.off.map((o, k) => {
          const midi = r0 + o + sh, j = v.degs[k], octS = ML.octaveFor(sp[j].li, midi);
          return ML.pickSpelling(li0, r0, midi, { step: sp[j].li + 7 * octS, li: sp[j].li, nacc: sp[j].nacc });
        });
        gs.push({ notes });
      }
      const kn = ML.keyNotesOfFifths(ML.keyFifthsFor(m, t));
      const r = ML.drawStaff(gs, { slotW: 64, scale: 1, keyNotes: kn, mark: true });
      const ksigXs = [...r.markup.matchAll(/class="ksig" x="(-?[\d.]+)"/g)].map(x => +x[1] + 10);
      const barrier = ksigXs.length ? Math.max(...ksigXs) : 42;
      const chs = [...r.markup.matchAll(/<g class="ch" data-gi="(\d+)">([\s\S]*?)<\/g>/g)];
      let prevMaxX = 0;
      for (const [, gi, body] of chs) {
        const accXs = [...body.matchAll(/class="acc" x="(-?[\d.]+)"/g)].map(x => +x[1]);
        const nhXs = [...body.matchAll(/class="nh[^"]*" x="(-?[\d.]+)"/g)].map(x => +x[1] + 11.8);
        if (accXs.length) {
          const minAcc = Math.min(...accXs);
          if (+gi === 0) assert.ok(minAcc >= barrier, `${m.id}/${t.pc} 首和弦记号撞入调号`);
          if (prevMaxX > 0) assert.ok(minAcc >= prevMaxX, `${m.id}/${t.pc} gi=${gi} 记号撞入前和弦`);
        }
        if (nhXs.length) prevMaxX = Math.max(...nhXs);
      }
    }
  }
});

test("五线谱：全音符二度不重叠、附点不压二度符头、同度双音并列、空音组不产 NaN", () => {
  const meter = ML.meterOf("4/4");
  const rw = ML.drawStaff([{ dur: 4, notes: [{ step: 34, li: 6, nacc: 0 }, { step: 35, li: 0, nacc: 0 }] }],
    { meter, slotW: 92, scale: 1 });
  const wxs = [...rw.markup.matchAll(/class="nh" x="(-?[\d.]+)"/g)].map(x => +x[1]);
  assert.ok(Math.abs(wxs[1] - wxs[0]) >= ML.MET.wholeW, "全音符二度间距必须 >= 全音符头宽");

  const rd = ML.drawStaff([{ dur: 3, notes: [{ step: 30, li: 2, nacc: 0 }, { step: 31, li: 3, nacc: 0 }] }],
    { meter, slotW: 92, scale: 1 });
  const nhRight = Math.max(...[...rd.markup.matchAll(/class="nh" x="(-?[\d.]+)"/g)].map(x => +x[1] + ML.MET.noteW));
  const dots = [...rd.markup.matchAll(/class="dot" x="(-?[\d.]+)" y="(-?[\d.]+)"/g)].map(x => ({ x: +x[1], y: +x[2] }));
  assert.equal(dots.length, 2);
  assert.ok(dots.every(d => d.x > nhRight), "所有附点必须落在最右符头之外");
  assert.notEqual(dots[0].y, dots[1].y, "相邻线与间的附点不应重叠在同一 y");

  // 同度双音（SATB 同音或同字母异升降）左右并列
  const ru = ML.drawStaff([{ notes: [{ step: 31, li: 3, nacc: 0 }, { step: 31, li: 3, nacc: 1 }] }],
    { slotW: 80, scale: 1 });
  const uxs = [...ru.markup.matchAll(/class="nh" x="(-?[\d.]+)"/g)].map(x => +x[1]);
  assert.ok(Math.abs(uxs[1] - uxs[0]) >= 9, "同度双音符头必须错开");

  // 空音组安全不产 NaN
  const re = ML.drawStaff([{ notes: [] }], { slotW: 80, scale: 1 });
  assert.ok(!re.markup.includes("NaN") && !re.markup.includes("Infinity"));

  // 拍号数字 0..9 支持（如 6/8）
  const r68 = ML.drawStaff([{ dur: 3, notes: ONE }], { meter: { id: "6/8", beats: 6, unit: 8 }, slotW: 92, scale: 1 });
  assert.ok(r68.markup.includes(ML.G.ts6) && r68.markup.includes(ML.G.ts8), "6/8 应画出 ts6 与 ts8 字形");
});

test("五线谱：drawRows 全局唯一 data-gi 与非七声临时记号计数", () => {
  const chrom = ML.MODES.find(m => m.id === "chrom");
  const gs = scaleGroups(chrom, ML.TONICS[0]);
  const r = ML.drawRows(gs, { maxSlots: 8, mark: true, scale: 1, keyNotes: ML.keyNotesOfFifths(0) });
  const gis = [...r.markup.matchAll(/data-gi="(\d+)"/g)].map(x => +x[1]);
  assert.deepEqual(gis, gs.map((_, i) => i), "折行后 data-gi 必须全局唯一连续");
  assert.equal(r.cost, 5, "C 半音阶无调号应统计出 5 处不同临时记号，而非恒为 0");
});

test("五线谱：drawGrandSystems 折行保留延音线、不重复标签/红点/拍号/终止线并支持 mark", () => {
  const meter = ML.meterOf("4/4");
  const tre = [
    { dur: 6, label: "I", sub: "C", warn: true, notes: ONE },
    { dur: 4, label: "IV", sub: "F", notes: ONE },
    { dur: 4, label: "V", sub: "G", notes: ONE },
  ];
  const bas = [
    { dur: 6, notes: [{ step: 21, li: 0, nacc: 0 }] },
    { dur: 4, notes: [{ step: 21, li: 0, nacc: 0 }] },
    { dur: 4, notes: [{ step: 21, li: 0, nacc: 0 }] },
  ];
  const r = ML.drawGrand(tre, bas, { meter, maxW: 360, slotW: 92, scale: 1, mark: true });
  assert.equal((r.markup.match(/class="lab"/g) || []).length, 3, "3 组和弦折行后只画 3 个级数标签");
  assert.equal((r.markup.match(/class="warn"/g) || []).length, 1, "违规红点只画 1 次");
  assert.ok((r.markup.match(/class="tie"/g) || []).length >= 6, "跨小节与跨行延音线不得丢失");
  assert.equal((r.markup.match(/class="ts"/g) || []).length, 4, "拍号只画在第一行大谱表（高音 2 + 低音 2）");
  assert.equal((r.markup.match(/class="bl2"/g) || []).length, 2, "终止粗双线只画在最后一行大谱表");
  assert.ok(r.markup.includes('data-gi="0"') && r.markup.includes('data-gi="2"'), "metered 谱面支持 opts.mark");
});

test("五线谱：drawStack 四行谱对齐且支持声部名", () => {
  const meter = ML.meterOf("4/4");
  const rows = [
    { clef: "treble", name: "S", groups: [{ dur: 4, notes: ONE }] },
    { clef: "treble", name: "A", groups: [{ dur: 4, notes: ONE }] },
    { clef: "bass", name: "T", groups: [{ dur: 4, notes: [{ step: 22, li: 1, nacc: 0 }] }] },
    { clef: "bass", name: "B", groups: [{ dur: 4, notes: [{ step: 18, li: 4, nacc: 0 }] }] },
  ];
  const r = ML.drawStack(rows, { meter, slotW: 92, scale: 1 });
  assert.ok(r.markup.includes(">S</text>") && r.markup.includes(">B</text>"), "四行谱应输出声部名");
  assert.ok(!r.markup.includes("NaN"));
});

/* ---------- v2.0 雕版升级测试：八分符尾/自动符杠、复拍子、SATB 双符干红弧、四行谱全槽标签 ---------- */

test("八分音符：孤立八分画 SMuFL 符尾、八分休止画 U+E4E6", () => {
  const meter = { id: "4/4", num: 4, den: 4, beats: 4, unit: 4 };
  // 低音位（符干向上 -> U+E240）与高音位（符干向下 -> U+E241）与八分休止（U+E4E6）
  const plan = {
    bar: 4, bars: 1, total: 1.5,
    items: [
      { gi: 0, pos: 0, len: 0.5, rest: false, g: { notes: [{ step: 30, li: 2, nacc: 0 }] } },
      { gi: 1, pos: 0.5, len: 0.5, rest: true, g: { rest: true, notes: [] } },
      { gi: 2, pos: 1.0, len: 0.5, rest: false, g: { notes: [{ step: 38, li: 3, nacc: 0 }] } },
    ],
  };
  const r = ML.drawStaff([], { meter, plan, slotW: 92, scale: 1 });
  assert.ok(r.markup.includes(ML.G.flag8Up), "低位孤立八分应画上符尾 U+E240");
  assert.ok(r.markup.includes(ML.G.flag8Down), "高位孤立八分应画下符尾 U+E241");
  assert.ok(r.markup.includes(ML.G.restEighth), "八分休止应画 U+E4E6");
  assert.equal((r.markup.match(/class="flag"/g) || []).length, 2, "两个孤立八分应画两处符尾");
  assert.equal((r.markup.match(/class="beam"/g) || []).length, 0, "孤立八分不应画符杠");
  assert.ok(!r.markup.includes("NaN"));
});

test("八分音符自动符杠：同 beamGroup 统一符干朝向、限幅斜率、多组独立符杠", () => {
  const meter = { id: "4/4", num: 4, den: 4, beats: 4, unit: 4 };
  const plan = {
    bar: 4, bars: 1, total: 2,
    items: [
      // 第一组：低音大跨度上行（测试斜率限幅）
      { gi: 0, pos: 0, len: 0.5, rest: false, beamGroup: 1, beamPos: "start", g: { notes: [{ step: 28, li: 0, nacc: 0 }] } },
      { gi: 1, pos: 0.5, len: 0.5, rest: false, beamGroup: 1, beamPos: "end", g: { notes: [{ step: 35, li: 0, nacc: 0 }] } },
      // 第二组：高音拱形（测试符干统一下行 + 水平符杠）
      { gi: 2, pos: 1.0, len: 0.5, rest: false, beamGroup: 2, beamPos: "start", g: { notes: [{ step: 37, li: 2, nacc: 0 }] } },
      { gi: 3, pos: 1.5, len: 0.5, rest: false, beamGroup: 2, beamPos: "mid", g: { notes: [{ step: 40, li: 5, nacc: 0 }] } },
      { gi: 4, pos: 2.0, len: 0.5, rest: false, beamGroup: 2, beamPos: "end", g: { notes: [{ step: 36, li: 1, nacc: 0 }] } },
    ],
  };
  const r = ML.drawStaff([], { meter, plan, slotW: 92, scale: 1 });
  const beams = [...r.markup.matchAll(/<polygon class="beam"[^>]*points="([^"]+)"/g)];
  assert.equal(beams.length, 2, "两组连续八分应绘制两条 <polygon class='beam'>");
  assert.equal((r.markup.match(/class="flag"/g) || []).length, 0, "连符杠的八分不应再画独立符尾");
  // 验证第一条符杠斜率被限幅在 0.25 以内
  const pts1 = beams[0][1].trim().split(/\s+/).map(p => p.split(",").map(Number));
  const slope1 = Math.abs((pts1[1][1] - pts1[0][1]) / (pts1[1][0] - pts1[0][0]));
  assert.ok(slope1 <= 0.255, `符杠斜率应被限幅 <= 0.25，实际 ${slope1.toFixed(3)}`);
  assert.ok(!r.markup.includes("NaN"));
});

test("复拍子与不对称拍号：6/8、12/8（两位居中）、5/4、7/8", () => {
  const cases = [
    [{ id: "6/8", num: 6, den: 8, beats: 6, unit: 8 }, ML.G.ts6, ML.G.ts8, false],
    [{ id: "12/8", num: 12, den: 8, beats: 12, unit: 8 }, ML.G.ts1 + ML.G.ts2, ML.G.ts8, true],
    [{ id: "5/4", num: 5, den: 4, beats: 5, unit: 4 }, ML.G.ts5, ML.G.ts4, false],
    [{ id: "7/8", num: 7, den: 8, beats: 7, unit: 8 }, ML.G.ts7, ML.G.ts8, false],
  ];
  for (const [meter, numG, denG, isTwoDigit] of cases) {
    const plan = {
      bar: meter.num * (4 / meter.den), bars: 1, total: 1,
      items: [{ gi: 0, pos: 0, len: 1, rest: false, g: { notes: ONE } }],
    };
    const r = ML.drawStaff([], { meter, plan, slotW: 92, scale: 1 });
    assert.ok(r.markup.includes(numG), `${meter.id} 缺少分子字形`);
    assert.ok(r.markup.includes(denG), `${meter.id} 缺少分母字形`);
    const tsTags = [...r.markup.matchAll(/<text class="ts"([^>]*)>([^<]+)<\/text>/g)];
    assert.equal(tsTags.length, 2, `${meter.id} 拍号应为分子/分母两段文本`);
    if (isTwoDigit) {
      assert.ok(tsTags[0][1].includes('text-anchor="middle"'), "12/8 两位数分子应居中对齐");
      assert.ok(tsTags[1][1].includes('text-anchor="middle"'), "12/8 分母应与两位数分子同心居中");
      const x0 = +tsTags[0][1].match(/x="([\d.]+)"/)[1];
      const x1 = +tsTags[1][1].match(/x="([\d.]+)"/)[1];
      assert.equal(x0, x1, "12/8 分子与分母中心 x 必须一致");
    }
    assert.ok(!r.markup.includes("NaN"));
  }
});

test("SATB 大谱表：S上/A下 T上/B下分声部双符干、同度/二度避让与违规红弧", () => {
  const meter = ML.meterOf("4/4");
  const tre = [
    // 槽 0：正常三度以上间距（S=G4, A=E4 -> 同列对齐，S上 A下）
    { dur: 2, label: "I", notes: [{ step: 32, li: 4, nacc: 0 }, { step: 30, li: 2, nacc: 0 }] },
    // 槽 1：同度（S=F4, A=F4 -> 左右错位避让）
    { dur: 2, label: "IV", notes: [{ step: 31, li: 3, nacc: 0 }, { step: 31, li: 3, nacc: 0 }] },
    // 槽 2：二度（S=G4, A=F4 -> 左右错位避让）
    { dur: 2, label: "V", notes: [{ step: 32, li: 4, nacc: 0 }, { step: 31, li: 3, nacc: 0 }] },
  ];
  const bas = [
    { dur: 2, sub: "C", notes: [{ step: 26, li: 5, nacc: 0 }, { step: 21, li: 0, nacc: 0 }] },
    { dur: 2, sub: "F", notes: [{ step: 25, li: 4, nacc: 0 }, { step: 24, li: 3, nacc: 0 }] },
    { dur: 2, sub: "G", notes: [{ step: 25, li: 4, nacc: 0 }, { step: 25, li: 4, nacc: 0 }] },
  ];
  const satbLinks = [
    { from: 0, to: 1, pair: ["S", "B"], kind: "平行五度", msg: "S/B 平行五度：两声部同向进到纯五度" },
    { from: 1, to: 1, pair: ["A", "T"], kind: "间距过大", msg: "A/T 超过八度" },
  ];
  const r = ML.drawGrand(tre, bas, { meter, satb: true, satbLinks, slotW: 92, scale: 1, mark: true });

  // 验证四声部双符干朝向
  assert.equal((r.markup.match(/data-voice="S" data-dir="up"/g) || []).length, 3, "高音谱 S 全部向上");
  assert.equal((r.markup.match(/data-voice="A" data-dir="down"/g) || []).length, 3, "高音谱 A 全部向下");
  assert.equal((r.markup.match(/data-voice="T" data-dir="up"/g) || []).length, 3, "低音谱 T 全部向上");
  assert.equal((r.markup.match(/data-voice="B" data-dir="down"/g) || []).length, 3, "低音谱 B 全部向下");

  // 验证同度（槽 1）与二度（槽 2）符头左右避让、宽间距（槽 0）垂直对齐
  const chs = [...r.markup.matchAll(/<g class="ch" data-gi="(\d+)">([\s\S]*?)<\/g>/g)];
  const headXsOf = body => [...body.matchAll(/class="nh" x="(-?[\d.]+)"/g)].map(m => +m[1]);
  const tre0 = headXsOf(chs[0][2]);
  const tre1 = headXsOf(chs[1][2]);
  const tre2 = headXsOf(chs[2][2]);
  assert.equal(tre0[0], tre0[1], "S/A 三度以上应垂直对齐");
  assert.ok(Math.abs(tre1[0] - tre1[1]) >= 9, "SATB 同度必须左右错位避让");
  assert.ok(Math.abs(tre2[0] - tre2[1]) >= 9, "SATB 二度必须左右错位避让");

  // 验证违规红弧与中文 <title>
  const arcs = [...r.markup.matchAll(/<path class="satb-arc"([^>]*)><title>([^<]+)<\/title><\/path>/g)];
  assert.equal(arcs.length, 3, "平行五度(S+B 两弧) + 间距过大(A/T 一弧) = 3 条红弧");
  assert.ok(arcs.some(a => a[1].includes('data-voice="S"') && a[2].includes("平行五度")), "含 S 声部平行五度红弧及中文解释");
  assert.ok(arcs.some(a => a[1].includes('data-voice="B"') && a[2].includes("平行五度")), "含 B 声部平行五度红弧及中文解释");
  assert.ok(arcs.some(a => a[1].includes('stroke-dasharray=') && a[2].includes("超过八度")), "间距过大应画虚线警示弧");
  assert.ok(!r.markup.includes("NaN"));
});

test("四行谱 drawStack：全部槽位的级数与和弦标签清晰绘制在首行上方且不漏标", () => {
  const meter = ML.meterOf("4/4");
  const rows = [
    {
      clef: "treble", name: "S",
      groups: [
        { dur: 2, label: "I", notes: [{ step: 34, li: 6, nacc: 0 }] },
        { dur: 2, label: "vi", notes: [{ step: 33, li: 5, nacc: 0 }] },
        { dur: 2, label: "IV", notes: [{ step: 35, li: 0, nacc: 0 }] },
        { dur: 2, label: "V7", warn: true, notes: [{ step: 34, li: 6, nacc: 0 }] },
      ],
    },
    { clef: "treble", name: "A", groups: [0, 1, 2, 3].map(() => ({ dur: 2, notes: [{ step: 30, li: 2, nacc: 0 }] })) },
    { clef: "bass", name: "T", groups: [0, 1, 2, 3].map(() => ({ dur: 2, notes: [{ step: 23, li: 2, nacc: 0 }] })) },
    {
      clef: "bass", name: "B",
      groups: [
        { dur: 2, sub: "C", notes: [{ step: 18, li: 4, nacc: 0 }] },
        { dur: 2, sub: "Am", notes: [{ step: 19, li: 5, nacc: 0 }] },
        { dur: 2, sub: "F", notes: [{ step: 17, li: 3, nacc: 0 }] },
        { dur: 2, sub: "G7", notes: [{ step: 18, li: 4, nacc: 0 }] },
      ],
    },
  ];
  const r = ML.drawStack(rows, { meter, slotW: 92, scale: 1 });
  for (const lb of ["I", "vi", "IV", "V7"]) {
    assert.ok(r.markup.includes(`>${lb}</text>`), `四行谱缺少级数标签 ${lb}`);
  }
  for (const sym of ["C", "Am", "F", "G7"]) {
    assert.ok(r.markup.includes(`>${sym}</text>`), `四行谱缺少和弦记号 ${sym}`);
  }
  const cnmYs = [...r.markup.matchAll(/<text class="cnm"[^>]*y="([\d.]+)"/g)].map(m => +m[1]);
  assert.equal(cnmYs.length, 4, "4 个槽位都必须绘制和弦记号");
  assert.ok(cnmYs.every(y => y < 35), "所有和弦记号都应清晰绘制在首行上方");
  assert.equal((r.markup.match(/class="warn"/g) || []).length, 1, "违规红点只画一次");
  assert.ok(!r.markup.includes("NaN"));
});

test("21-ui-staff：响应式 viewBox 与双向 MIDI 悬停高亮钩子", () => {
  const uiCode = readFileSync(join(jsDir, "21-ui-staff.js"), "utf8");
  const dispatched = [];
  const cbCalls = [];
  const makeEl = (attrs = {}) => {
    const classes = new Set();
    const el = {
      attrs: Object.assign({}, attrs),
      dataset: Object.assign({}, attrs.dataset || {}),
      style: {},
      classList: {
        add: c => classes.add(c),
        remove: c => classes.delete(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        contains: c => classes.has(c),
      },
      setAttribute: (k, v) => { el.attrs[k] = String(v); },
      getAttribute: k => el.attrs[k],
      querySelectorAll: () => [],
      addEventListener: () => {},
    };
    return el;
  };
  const ch0 = makeEl({ dataset: { gi: "0", midis: "60" } });
  const ch1 = makeEl({ dataset: { gi: "1", midis: "64" } });
  const staffSvg = makeEl();
  staffSvg.querySelectorAll = sel => {
    if (sel === ".ch.hl-hover") return [ch0, ch1].filter(c => c.classList.contains("hl-hover"));
    if (sel === ".ch[data-midis]") return [ch0, ch1];
    return [];
  };
  const fakeWin = {
    onStaffHoverMidi: (midis, on, meta) => cbCalls.push({ midis, on, meta }),
    dispatchEvent: ev => dispatched.push(ev),
    addEventListener: () => {},
  };
  const fakeDoc = { querySelector: () => null };
  const fakeDollar = sel => (sel === "#staff" ? staffSvg : null);
  const ui = new Function(
    "window", "document", "$", "CustomEvent", "uiRegister",
    uiCode + "\nreturn {applyResponsiveStaffSvg, emitStaffHoverMidi, highlightStaffMidi};"
  )(fakeWin, fakeDoc, fakeDollar, function CustomEvent(type, init) { this.type = type; this.detail = init && init.detail; }, () => {});

  ui.applyResponsiveStaffSvg(staffSvg, { W: 820, H: 140 });
  assert.equal(staffSvg.getAttribute("viewBox"), "0 0 820 140");
  assert.equal(staffSvg.style.maxWidth, "100%");
  assert.equal(staffSvg.style.height, "auto");

  ui.emitStaffHoverMidi([60, 64, 67], true, { source: "staff", gi: 0 });
  assert.equal(cbCalls.length, 1);
  assert.deepEqual(cbCalls[0].midis, [60, 64, 67]);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].type, "ml:hover-midi");
  assert.deepEqual(dispatched[0].detail.midis, [60, 64, 67]);

  // 精确匹配与跨八度音高类回退匹配（48=C3 应点亮谱面 60=C4）
  ui.highlightStaffMidi(48, true);
  assert.ok(ch0.classList.contains("hl") && ch0.classList.contains("hl-hover"), "C3 悬停应联动高亮谱面 C4");
  assert.ok(!ch1.classList.contains("hl"));
  ui.highlightStaffMidi([], false);
  assert.ok(!ch0.classList.contains("hl"), "移出悬停应清除高亮");
});

test("四行谱 drawStack（satb:true）：0.5 拍连续八分音符正确绘出 <polygon class='beam'> 符杠", () => {
  const meter = ML.meterOf("4/4");
  // 4/4 下前 4 个八分（第 1–2 拍）成第 1 组符杠，后 2 个八分（第 3 拍）成第 2 组符杠，全程走 planMeter 自动分组
  const mkEighths = step => [
    { dur: 0.5, notes: [{ step, li: step % 7, nacc: 0 }] },
    { dur: 0.5, notes: [{ step: step + 1, li: (step + 1) % 7, nacc: 0 }] },
    { dur: 0.5, notes: [{ step: step + 2, li: (step + 2) % 7, nacc: 0 }] },
    { dur: 0.5, notes: [{ step: step + 1, li: (step + 1) % 7, nacc: 0 }] },
    { dur: 0.5, notes: [{ step, li: step % 7, nacc: 0 }] },
    { dur: 0.5, notes: [{ step: step + 2, li: (step + 2) % 7, nacc: 0 }] },
  ];
  const rows = [
    { clef: "treble", name: "S", groups: mkEighths(33) },
    { clef: "treble", name: "A", groups: mkEighths(30) },
    { clef: "bass",   name: "T", groups: mkEighths(23) },
    { clef: "bass",   name: "B", groups: mkEighths(18) },
  ];
  // 显式透传 satb: true（真实进行台四行谱调用方式），验证单声部行不会误落入 splitVoices 空分支丢符杠
  const r = ML.drawStack(rows, { meter, satb: true, slotW: 92, scale: 1 });
  const beams = r.markup.match(/<polygon class="beam"/g) || [];
  assert.equal(beams.length, 8, "4 行 × 每行 2 组连续八分（4+2）= 8 条 <polygon class='beam'>");
  assert.equal((r.markup.match(/class="flag"/g) || []).length, 0, "连符杠八分不应退化为孤立符尾");
  assert.ok(!r.markup.includes("NaN"));
});

test("21-ui-staff：renderOutsideStaff 优先采用 ex.names（增六和弦 F♯ 不错拼 G♭）并区分 7 类高阶和声中文标题", () => {
  const uiCode = readFileSync(join(jsDir, "21-ui-staff.js"), "utf8");
  const coreCode = ["00-core-pitch.js", "01-core-scales.js", "02-core-chords.js", "03-core-theory.js", "04-core-midi.js", "08-core-rhythm.js", "20-render-staff.js"]
    .map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const els = {};
  for (const id of ["#chordStaff", "#chordStaffKey", "#chordStaffHint", "#staff"]) {
    els[id] = {
      innerHTML: "", textContent: "", style: {}, dataset: {}, attrs: {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k]; },
      addEventListener() {},
      querySelectorAll() { return []; },
    };
  }
  const fakeWin = { addEventListener() {}, dispatchEvent() {} };
  const fakeDoc = { querySelector() { return null; } };
  const ui = new Function(
    "state", "window", "document", "$", "uiRegister", "activeMode", "tonicObj",
    coreCode + "\n" + uiCode + "\nreturn {renderOutsideStaff, parseOutsideNoteSpelling, outsideChordMeta, G};"
  )(
    { voicing: "7", inv: 0, spread: "close", tone: 0, A: "ion" },
    fakeWin, fakeDoc, sel => els[sel] || null, () => {},
    () => ML.MODES[0], () => ML.TONICS[0]
  );

  // 1. 德国增六和弦（C 调：A♭–C–E♭–F♯）必须在谱面上拼出升号（F♯），绝不拼成 G♭
  ui.renderOutsideStaff({
    roman: "Ger+6", symbol: "Ger+6", root: 8,
    tones: [8, 0, 3, 6], ivs: [0, 4, 7, 10],
    names: ["A♭", "C", "E♭", "F♯"],
    kind: "neapolitanAug6", cat: "neapolitanAug6",
    tip: "德国增六和弦（b6-1-b3-#4）", resolveTo: "V",
  });
  assert.ok(els["#chordStaff"].innerHTML.includes(ui.G.sharp), "Ger+6 的 F♯ 必须绘制升号 U+E262 而非降号 G♭");
  assert.ok(els["#chordStaffKey"].textContent.includes("增六和弦"), "Ger+6 标题应标明增六和弦");
  assert.ok(els["#chordStaffHint"].textContent.includes("解决至 V"));

  // 2. 验证 7 类高阶和声标题准确映射，不再全部回落「借用 · 平行调」
  const titleCases = [
    [{ kind: "borrow", from: "同主音小调", roman: "bVI" }, "借用 · 同主音小调"],
    [{ kind: "secondary", roman: "V7/V", target: "V" }, "副属和弦"],
    [{ kind: "secDim", roman: "vii°7/V", ivs: [0, 3, 6, 9] }, "副导七和弦"],
    [{ kind: "tritoneSub", roman: "SubV7", target: "I" }, "三全音代理"],
    [{ kind: "neapolitanAug6", roman: "bII6" }, "那不勒斯六和弦"],
    [{ kind: "modalInterchange", fromCn: "利底亚", roman: "II" }, "调式互借 · 利底亚"],
    [{ kind: "negative", sourceRoman: "V7", roman: "iv6" }, "负和声镜像 · 原 V7"],
  ];
  for (const [ex, want] of titleCases) {
    const meta = ui.outsideChordMeta(ex, "C E G", ML.MODES[0]);
    assert.equal(meta.kindCn, want, `${ex.kind} 标题映射错误`);
  }
});

test("大谱表 drawGrand（alignColumns: true）：无拍号高低音列对齐、临时升降号同步与全空占位无 NaN", () => {
  // 1. 高音含密集临时升降号、低音无升降号（及反向），验证高低音同列符头与标签 cx 精确对齐
  const tre = [
    { label: "I", notes: [{ step: 30, li: 2, nacc: 1 }, { step: 31, li: 3, nacc: 1 }, { step: 33, li: 5, nacc: 1 }] },
    { label: "II", notes: [{ step: 32, li: 4, nacc: 0 }] },
    { label: "III", notes: [] },
  ];
  const bas = [
    { sub: "Cmaj7", notes: [{ step: 21, li: 0, nacc: 0 }] },
    { sub: "D7", notes: [{ step: 20, li: 6, nacc: -1 }, { step: 22, li: 1, nacc: -1 }] },
    { sub: "Rest", notes: [] },
  ];
  const r = ML.drawGrand(tre, bas, { alignColumns: true, fixedF: 0, slotW: 46, scale: 1, mark: true });
  assert.ok(!r.markup.includes("NaN") && !r.markup.includes("Infinity"));

  // 提取高音 label x 与低音 sub x，验证全部 3 列（含空列）垂直精确对齐
  const labXs = [...r.markup.matchAll(/<text class="lab" x="(-?[\d.]+)"/g)].map(m => +m[1]);
  const subXs = [...r.markup.matchAll(/<text class="cnm" x="(-?[\d.]+)"/g)].map(m => +m[1]);
  assert.equal(labXs.length, 3);
  assert.equal(subXs.length, 3);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(labXs[i] - subXs[i]) < 1e-6, `第 ${i} 列高音标签 x=${labXs[i]} 与低音和弦名 x=${subXs[i]} 必须一致`);
  }

  // 验证第 0 列（高音含 3 个升号、低音单音）与第 1 列（低音含 2 个降号、高音单音）符头中心一致
  const chs = [...r.markup.matchAll(/<g class="ch" data-gi="(\d+)">([\s\S]*?)<\/g>/g)];
  const firstHeadX = body => +body.match(/class="nh" x="(-?[\d.]+)"/)[1];
  // chs[0..2] 为高音 0..2，chs[3..5] 为低音 0..2
  assert.ok(Math.abs(firstHeadX(chs[0][2]) - firstHeadX(chs[3][2])) < 1e-6, "第 0 列高低音符头应垂直对齐");
  assert.ok(Math.abs(firstHeadX(chs[1][2]) - firstHeadX(chs[4][2])) < 1e-6, "第 1 列高低音符头应垂直对齐");

  // 2. 全空占位组 [{notes:[]},{notes:[]}] 正常绘制无 NaN、含自定义标签
  const rEmpty = ML.drawGrand(
    [{ notes: [], label: "空1" }, { notes: [], label: "空2" }],
    [{ notes: [], sub: "低1" }, { notes: [], sub: "低2" }],
    { alignColumns: true, slotW: 48, scale: 1 }
  );
  assert.ok(rEmpty.W > 0 && rEmpty.H > 0);
  assert.ok(!rEmpty.markup.includes("NaN") && !rEmpty.markup.includes("Infinity"));
  assert.ok(rEmpty.markup.includes(">空1</text>") && rEmpty.markup.includes(">低2</text>"));
  const eLab = [...rEmpty.markup.matchAll(/<text class="lab" x="(-?[\d.]+)"/g)].map(m => +m[1]);
  const eSub = [...rEmpty.markup.matchAll(/<text class="cnm" x="(-?[\d.]+)"/g)].map(m => +m[1]);
  assert.deepEqual(eLab, eSub, "全空占位组上下列 cx 必须一致");
});

test("五线谱：本位自然大小调调号回归（C 利底亚 0 调号 + 显式 F♯、D 多利亚 1 降号 + 显式 B♮）", () => {
  const lyd = ML.MODES.find(m => m.id === "lyd");
  const dor = ML.MODES.find(m => m.id === "dor");
  const tonicC = ML.TONICS.find(t => t.pc === 0);
  const tonicD = ML.TONICS.find(t => t.pc === 2);

  // C 利底亚：按本位自然大调 0 升降号，F# 作为显式临时升号标出
  const fLyd = ML.keyFifthsFor(lyd, tonicC);
  assert.equal(fLyd, 0, "C 利底亚应按 C 自然大调定 0 调号");
  const rLyd = ML.drawStaff(scaleGroups(lyd, tonicC), {
    slotW: 46, scale: 1, keyNotes: ML.keyNotesOfFifths(fLyd), mark: true,
  });
  assert.equal(rLyd.f, 0);
  assert.equal((rLyd.markup.match(/class="ksig"/g) || []).length, 0, "C 利底亚谱头不应画升号调号");
  assert.equal(rLyd.cost, 1, "C 利底亚相对本位自然大调恰有 1 处临时记号（F♯）");
  const lydAccs = [...rLyd.markup.matchAll(/class="acc"[^>]*>([^<]+)</g)].map(m => m[1]);
  assert.deepEqual(lydAccs, [ML.G.sharp], "C 利底亚应在 F 音前显式绘制升号 U+E262");

  // D 多利亚：按 D 本位自然小调 1 降号（Bb），B♮ 作为显式临时还原号标出
  const fDor = ML.keyFifthsFor(dor, tonicD);
  assert.equal(fDor, -1, "D 多利亚应按 D 自然小调定 1 个降号");
  const rDor = ML.drawStaff(scaleGroups(dor, tonicD), {
    slotW: 46, scale: 1, keyNotes: ML.keyNotesOfFifths(fDor), mark: true,
  });
  assert.equal(rDor.f, -1);
  assert.equal((rDor.markup.match(/class="ksig"/g) || []).length, 1, "D 多利亚谱头应画 1 个降号");
  assert.equal(rDor.cost, 1, "D 多利亚相对 D 自然小调恰有 1 处临时记号（B♮）");
  const dorAccs = [...rDor.markup.matchAll(/class="acc"[^>]*>([^<]+)</g)].map(m => m[1]);
  assert.deepEqual(dorAccs, [ML.G.natural], "D 多利亚应在 B 音前显式绘制还原号 U+E261");
});

test("五线谱：重升（E7#9 的 F##）与重降（Cdim7 的 Bbb）和弦临时记号完整绘制且零碰撞/零 NaN", () => {
  // E7#9 = E G# B D F##（在 E 大调 4 升调号下 F## 必须显式画重升号 U+E263）
  const e7s9 = {
    label: "E7#9",
    notes: [
      { step: 30, li: 2, nacc: 0 }, // E4
      { step: 32, li: 4, nacc: 1 }, // G#4
      { step: 34, li: 6, nacc: 0 }, // B4
      { step: 36, li: 1, nacc: 0 }, // D5 (天然还原号相对 E 大调 D#)
      { step: 38, li: 3, nacc: 2 }, // F##5 (重升号)
    ],
  };
  // Cdim7 = C Eb Gb Bbb（在 0 调号下含单降与重降号 U+E264）
  const cdim7 = {
    label: "Cdim7",
    notes: [
      { step: 28, li: 0, nacc: 0 },  // C4
      { step: 30, li: 2, nacc: -1 }, // Eb4
      { step: 32, li: 4, nacc: -1 }, // Gb4
      { step: 34, li: 6, nacc: -2 }, // Bbb4 (重降号)
    ],
  };

  const rSharp = ML.drawStaff([e7s9], { keyNotes: ML.keyNotesOfFifths(4), slotW: 80, scale: 1, mark: true });
  assert.ok(!rSharp.markup.includes("NaN") && !rSharp.markup.includes("undefined"));
  assert.ok(rSharp.markup.includes(ML.G.doubleSharp), "E7#9 必须绘出重升号 U+E263");
  assert.ok(rSharp.markup.includes(ML.G.natural), "E7#9 在 E 大调 4 升下 D5 必须补还原号");
  const ksigRight = Math.max(...[...rSharp.markup.matchAll(/class="ksig" x="(-?[\d.]+)"/g)].map(m => +m[1] + 10));
  const sharpAccMin = Math.min(...[...rSharp.markup.matchAll(/class="acc" x="(-?[\d.]+)"/g)].map(m => +m[1]));
  assert.ok(sharpAccMin >= ksigRight, "重升号及叠置临时记号不得左溢撞入调号");

  const rFlat = ML.drawStaff([cdim7], { keyNotes: ML.keyNotesOfFifths(0), slotW: 80, scale: 1, mark: true });
  assert.ok(!rFlat.markup.includes("NaN") && !rFlat.markup.includes("undefined"));
  assert.ok(rFlat.markup.includes(ML.G.doubleFlat), "Cdim7 必须绘出重降号 U+E264");
  const flatAccXs = [...rFlat.markup.matchAll(/class="acc" x="(-?[\d.]+)"/g)].map(m => +m[1]);
  assert.equal(flatAccXs.length, 3, "Cdim7 应画出 Eb、Gb、Bbb 共 3 处临时记号");
  assert.ok(Math.min(...flatAccXs) >= 42, "Cdim7 重降号不得左溢撞入谱号");
});

/* ---------- 演奏台精排防碰撞模式（stageStyle: true）硬断言 ---------- */

test("stageStyle：相邻超长和弦签（E♭m7(no5)/D♭）零挤压碰撞，矩形间距 >= 12 SVG 单位", () => {
  const tre = [
    { label: "E♭m7(no5)/D♭", active: false, notes: [{ step: 30, li: 2, nacc: -1 }, { step: 32, li: 4, nacc: -1 }] },
    { label: "E♭m7(no5)/D♭", active: true,  notes: [{ step: 30, li: 2, nacc: -1 }, { step: 32, li: 4, nacc: -1 }] },
  ];
  const bas = [
    { sub: "D♭3 · E♭3 · G♭3 · B♭3", notes: [{ step: 22, li: 1, nacc: -1 }, { step: 23, li: 2, nacc: -1 }] },
    { sub: "D♭3 · E♭3 · G♭3 · B♭3 · C4", notes: [{ step: 22, li: 1, nacc: -1 }, { step: 23, li: 2, nacc: -1 }] },
  ];
  const r = ML.drawGrand(tre, bas, { fixedF: 0, slotW: 46, scale: 1, alignColumns: true, stageStyle: true });
  assert.ok(!r.markup.includes("NaN") && !r.markup.includes("undefined"));

  // 解析所有和弦签背景矩形，验证相邻间距 >= 12（设计保证 >= 14）
  const rects = [...r.markup.matchAll(/<rect class="ptq-tag-bg([^"]*)" x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
    .map(m => ({ cls: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] }));
  assert.equal(rects.length, 2, "两列均应绘制和弦签微底标矩形");
  assert.ok(rects[1].cls.includes("is-active") && !rects[0].cls.includes("is-active"), "仅 active 列挂 is-active");
  const gap = rects[1].x - (rects[0].x + rects[0].w);
  assert.ok(gap >= 12, `相邻超长和弦签间距过小：${gap.toFixed(2)} < 12`);

  // 验证和弦签分级 tspan 与 5 音底标自动折两行
  assert.ok(r.markup.includes('class="ptq-chord-root">E♭</tspan>'));
  assert.ok(r.markup.includes('class="ptq-chord-qual">m7</tspan>'));
  assert.ok(r.markup.includes('class="ptq-chord-sup"'));
  assert.ok(r.markup.includes('>(no5)</tspan>'));
  assert.ok(r.markup.includes('class="ptq-chord-slash"'));
  assert.ok(r.markup.includes('>/D♭</tspan>'));
  assert.deepEqual(ML.splitNoteSubLines("C · E · G · B♭ · D♯"), ["C · E · G", "B♭ · D♯"]);
  assert.ok(r.markup.includes('class="ptq-sv-notes"') && r.markup.includes('dy="11.5"'), "多音底标应自动折 2 行");
});

test("stageStyle：低音向下符干（G2 D3 G3 B♭3 / C3 G3 B3）最底端点严格高于下方音名基线 y - 10（零扎穿）", () => {
  const cases = [
    {
      name: "G2 D3 G3 B♭3",
      notes: [
        { step: 18, li: 4, nacc: 0 },  // G2
        { step: 22, li: 1, nacc: 0 },  // D3
        { step: 25, li: 4, nacc: 0 },  // G3
        { step: 27, li: 6, nacc: -1 }, // Bb3
      ],
      sub: "G2 · D3 · G3 · B♭3",
    },
    {
      name: "C3 G3 B3",
      notes: [
        { step: 21, li: 0, nacc: 0 }, // C3
        { step: 25, li: 4, nacc: 0 }, // G3
        { step: 27, li: 6, nacc: 0 }, // B3
      ],
      sub: "C3 · G3 · B3",
    },
  ];
  for (const c of cases) {
    const r = ML.drawStaff([{ sub: c.sub, notes: c.notes }], {
      clef: "bass", fixedF: 0, slotW: 86, scale: 1, stageStyle: true,
    });
    assert.ok(!r.markup.includes("NaN"));
    const stM = r.markup.match(/<line class="st"[^>]*y1="(-?[\d.]+)"[^>]*y2="(-?[\d.]+)"/);
    const subM = r.markup.match(/<text class="ptq-sv-notes"[^>]*y="(-?[\d.]+)"/);
    assert.ok(stM && subM, `${c.name} 应同时含向下符干与下方音名文本`);
    const stemBotY = Math.max(+stM[1], +stM[2]);
    const subY = +subM[1];
    assert.ok(stemBotY < subY - 10, `${c.name} 向下符干端点 y2=${stemBotY} 扎入下方音名基线 y=${subY}`);
  }
});

test("stageStyle：高音向上符干与上方和弦签保持安全空隙且不影响默认模式", () => {
  // 低音位高音和弦（符干向上）+ 超长和弦签
  const r = ML.drawStaff([{ label: "Cmaj7(#11)", active: true, notes: [{ step: 30, li: 2, nacc: 0 }, { step: 32, li: 4, nacc: 0 }] }], {
    clef: "treble", fixedF: 0, slotW: 86, scale: 1, stageStyle: true,
  });
  const rectM = r.markup.match(/<rect class="ptq-tag-bg[^"]*"[^>]*y="(-?[\d.]+)"[^>]*height="([\d.]+)"/);
  const stM = r.markup.match(/<line class="st"[^>]*y1="(-?[\d.]+)"[^>]*y2="(-?[\d.]+)"/);
  assert.ok(rectM && stM);
  const tagBot = +rectM[1] + +rectM[2];
  const stemTop = Math.min(+stM[1], +stM[2]);
  assert.ok(stemTop > tagBot + 10, `高音向上符干顶端 ${stemTop} 与和弦签底缘 ${tagBot} 间隙不足`);
});

test("stageStyle：放大和弦签 + 可选功能标（双显与仅功能）保持零碰撞、最小间距 >= 12 与符干空隙", () => {
  const tre = [
    { label: "C13sus4", func: "D13", funcGroup: "D", active: false, notes: [{ step: 30, li: 2, nacc: 0 }, { step: 32, li: 4, nacc: 0 }] },
    { label: "E♭m7(no5)/D♭", func: "sII6/5", funcGroup: "S", active: true, notes: [{ step: 30, li: 2, nacc: -1 }, { step: 32, li: 4, nacc: -1 }] },
    { label: "", func: "K6/4", funcGroup: "D", active: false, notes: [{ step: 31, li: 3, nacc: 0 }] },
  ];
  const bas = [
    { sub: "C3 · G3 · B♭3", notes: [{ step: 21, li: 0, nacc: 0 }] },
    { sub: "D♭3 · E♭3 · G♭3 · B♭3", notes: [{ step: 22, li: 1, nacc: -1 }] },
    { sub: "G2 · C3 · E3", notes: [{ step: 18, li: 4, nacc: 0 }] },
  ];
  const r = ML.drawGrand(tre, bas, { fixedF: 0, slotW: 46, scale: 1, alignColumns: true, stageStyle: true });
  assert.ok(!r.markup.includes("NaN") && !r.markup.includes("undefined"));
  assert.ok(r.markup.includes('font-size="16.5"'), "stageStyle 和弦根音应放大至 16.5px");
  assert.ok(r.markup.includes('class="ptq-func-lbl" data-group="D"') && r.markup.includes(">D13</text>"), "双显时应在标签下方绘制功能标记");
  assert.ok(r.markup.includes('class="ptq-func-lbl is-primary" data-group="D"') && r.markup.includes(">K6/4</text>"), "仅功能模式应独立绘制主功能签");

  // 验证全部 3 个相邻矩形间距 >= 12 且高度为 25
  const rects = [...r.markup.matchAll(/<rect class="ptq-tag-bg([^"]*)" x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
    .map(m => ({ x: +m[2], y: +m[3], w: +m[4], h: +m[5] }));
  assert.equal(rects.length, 3);
  assert.ok(rects.every(rc => rc.h === 25), "放大后和弦/功能签高度应为 25");
  for(let i = 1; i < rects.length; i++){
    const gap = rects[i].x - (rects[i - 1].x + rects[i - 1].w);
    assert.ok(gap >= 12, `放大后相邻和弦/功能签间距不足：${gap.toFixed(2)} < 12`);
  }

  // 验证高音向上符干与功能标记底缘保持安全空隙
  const funcM = r.markup.match(/<text class="ptq-func-lbl"[^>]*y="(-?[\d.]+)"/);
  const stM = r.markup.match(/<line class="st"[^>]*y1="(-?[\d.]+)"[^>]*y2="(-?[\d.]+)"/);
  assert.ok(funcM && stM);
  const funcY = +funcM[1];
  const stemTop = Math.min(+stM[1], +stM[2]);
  assert.ok(stemTop > funcY + 8, `向上符干顶端 ${stemTop} 与功能标记基线 ${funcY} 间隙不足`);
});
