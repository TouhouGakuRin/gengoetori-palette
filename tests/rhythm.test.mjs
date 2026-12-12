/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · 节拍与时值测试
// 跑法：node tests/rhythm.test.mjs
// 只管纯函数：拍号、时值分解、跨小节切分、休止、速度换算
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const jsDir = join(here, "..", "src", "js");
const FILES = ["08-core-rhythm.js"];

function load() {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    code +
      "\nreturn {METERS,meterOf,barBeats,noteValueOf,durationLabel,decomposeBeats,planMeter,restOfValue,beatSeconds};"
  );
  return factory();
}
const R = load();

test("拍号：7 种拍号、小节拍数与拍分组规则", () => {
  assert.deepEqual(R.METERS.map(m => m.id), ["4/4", "3/4", "2/4", "6/8", "12/8", "5/4", "7/8"]);
  assert.equal(R.barBeats(R.meterOf("4/4")), 4);
  assert.equal(R.barBeats(R.meterOf("3/4")), 3);
  assert.equal(R.barBeats(R.meterOf("2/4")), 2);
  assert.equal(R.barBeats(R.meterOf("6/8")), 3);
  assert.equal(R.barBeats(R.meterOf("12/8")), 6);
  assert.equal(R.barBeats(R.meterOf("5/4")), 5);
  assert.equal(R.barBeats(R.meterOf("7/8")), 3.5);
  assert.equal(R.meterOf("不存在").id, "4/4");

  assert.deepEqual(R.meterOf("6/8").groups, [1.5, 1.5]);
  assert.deepEqual(R.meterOf("12/8").groups, [1.5, 1.5, 1.5, 1.5]);
  assert.deepEqual(R.meterOf("5/4").groups, [3, 2]);
  assert.deepEqual(R.meterOf("7/8").groups, [1, 1, 1.5]);
  for (const m of R.METERS) {
    assert.equal(m.num, m.beats);
    assert.equal(m.den, m.unit);
    assert.equal(m.barLen, R.barBeats(m));
    const gSum = m.groups.reduce((s, x) => s + x, 0);
    assert.equal(gSum, m.barLen, `${m.id} groups 总和须等于 barLen`);
  }
});

test("时值：拍数 → 记谱时值（含八分与附点四分）", () => {
  assert.equal(R.noteValueOf(4).n, "whole");
  assert.equal(R.noteValueOf(3).dots, 1);
  assert.equal(R.noteValueOf(2).n, "half");
  assert.equal(R.noteValueOf(1.5).n, "quarter");
  assert.equal(R.noteValueOf(1.5).dots, 1);
  assert.equal(R.noteValueOf(1).n, "quarter");
  assert.equal(R.noteValueOf(0.5).n, "eighth");
  assert.equal(R.noteValueOf(0.5).dots, 0);
  assert.ok(R.durationLabel(3).includes("附点"));
  assert.ok(R.durationLabel(1.5).includes("附点四分"));
  assert.ok(R.durationLabel(0.5).includes("八分音符"));
  assert.equal(R.restOfValue(0.5).kind, "eighth");
});

test("切分：附点二分只在小节头，其余位置拆成二分 + 四分", () => {
  const a = R.decomposeBeats(0, 3, 4).map(p => p.len);
  assert.deepEqual(a, [3], "小节头的三拍可以用附点二分");
  const b = R.decomposeBeats(2, 3, 4).map(p => p.len);
  assert.deepEqual(b, [2, 1], "从小节第 3 拍起的音不能用附点，要拆开");
  const c = R.decomposeBeats(3, 6, 4).map(p => p.len);
  assert.deepEqual(c, [1, 4, 1], "跨小节：先补满本小节，整小节记全音符，余数另记");
});

test("切分：全音符只在整小节", () => {
  const p = R.decomposeBeats(1, 4, 4).map(x => x.len);
  assert.ok(!p.includes(4) || p[0] === 4, "小节中间的 4 拍不能写成全音符：" + p.join("+"));
  assert.deepEqual(R.decomposeBeats(0, 4, 4).map(x => x.len), [4]);
});

test("切分：休止符不用附点值", () => {
  assert.deepEqual(R.decomposeBeats(0, 3, 4, {noDot: true}).map(p => p.len), [2, 1]);
  assert.deepEqual(R.decomposeBeats(0, 4, 4, {noDot: true}).map(p => p.len), [4]);
});

test("切分：任何片段都不跨小节线，且总长守恒（覆盖全部 7 拍号与半拍精度）", () => {
  for (const meter of R.METERS) {
    const bar = R.barBeats(meter);
    const barH = Math.round(bar * 2);
    for (let pH = 0; pH < barH * 3; pH++) {
      for (let lH = 1; lH <= barH * 2; lH++) {
        const pos = pH / 2, len = lH / 2;
        const ps = R.decomposeBeats(pos, len, bar);
        const sumH = ps.reduce((s, p) => s + Math.round(p.len * 2), 0);
        assert.equal(sumH, lH, `${meter.id} ${pos}+${len} 总长不等`);
        for (const p of ps) {
          const ppH = Math.round(p.pos * 2);
          const plH = Math.round(p.len * 2);
          const barIdx = Math.floor(ppH / barH);
          assert.ok(ppH + plH <= (barIdx + 1) * barH,
            `${meter.id} ${pos}+${len}: 片段 ${p.pos}+${p.len} 越过小节线`);
          assert.ok([0.5, 1, 1.5, 2, 3, 4].includes(p.len), "出现了不可记谱的时值 " + p.len);
          assert.ok(p.len !== 3 || ppH % barH === 0, "附点二分出现在小节中间");
          assert.ok(p.len !== 4 || ppH % barH === 0, "全音符不在小节头");
        }
      }
    }
  }
});

test("planMeter：长音被小节线切断后前后两片互相标记延音线", () => {
  const plan = R.planMeter([{dur: 6}], R.meterOf("4/4"));
  assert.deepEqual(plan.items.map(i => [i.pos, i.len]), [[0, 4], [4, 2]]);
  assert.equal(plan.items[0].tieOut, true);
  assert.equal(plan.items[1].tieIn, true);
  assert.equal(plan.total, 6);
  assert.equal(plan.bars, 2);
  // 不跨小节的长音不该有延音线
  const p2 = R.planMeter([{dur: 2}, {dur: 2}], R.meterOf("4/4"));
  assert.equal(p2.items.every(i => !i.tieIn && !i.tieOut), true);
  // 三个小节的长音：中间那片两头都要连
  const p3 = R.planMeter([{dur: 12}], R.meterOf("4/4"));
  assert.deepEqual(p3.items.map(i => [i.tieIn, i.tieOut]),
    [[false, true], [true, true], [true, false]]);
});

test("planMeter：休止槽位原样保留，位置按时值累加", () => {
  const plan = R.planMeter([{dur: 2}, {dur: 2, rest: true}, {dur: 1}], R.meterOf("4/4"));
  assert.deepEqual(plan.items.map(i => [i.pos, i.len, !!i.rest]), [[0, 2, false], [2, 2, true], [4, 1, false]]);
  assert.equal(plan.items[1].g.rest, true);
});

test("速度换算", () => {
  assert.equal(R.beatSeconds(60), 1);
  assert.equal(R.beatSeconds(120), 0.5);
  assert.equal(R.beatSeconds(0), 60 / 96, "非法速度退回 96");
});

test("休止符绝不标记延音线，且 4/4 第 2 拍休止不跨中线", () => {
  const p3 = R.planMeter([{dur: 3, rest: true}], R.meterOf("4/4"));
  assert.deepEqual(p3.items.map(i => [i.pos, i.len, i.tieIn, i.tieOut]),
    [[0, 2, false, false], [2, 1, false, false]]);
  const pCross = R.planMeter([{dur: 1}, {dur: 3, rest: true}], R.meterOf("4/4"));
  assert.deepEqual(pCross.items.map(i => [i.pos, i.len, i.rest, i.tieIn, i.tieOut]),
    [[0, 1, false, false, false], [1, 1, true, false, false], [2, 2, true, false, false]]);
  assert.deepEqual(R.decomposeBeats(1, 2, 4, {noDot: true}).map(p => p.len), [1, 1]);
});

test("planMeter：6/8 复拍子八分音符按 [1.5, 1.5] 分两组符杠（start/mid/end）", () => {
  const groups = Array.from({length: 6}, () => ({dur: 0.5}));
  const plan = R.planMeter(groups, R.meterOf("6/8"));
  assert.equal(plan.bar, 3);
  assert.equal(plan.bars, 1);
  assert.deepEqual(plan.items.map(i => i.beamGroup), [1, 1, 1, 2, 2, 2]);
  assert.deepEqual(plan.items.map(i => i.beamPos), ["start", "mid", "end", "start", "mid", "end"]);
});

test("planMeter：7/8 按 [1, 1, 1.5] 分为 2+2+3 三组符杠", () => {
  const groups = Array.from({length: 7}, () => ({dur: 0.5}));
  const plan = R.planMeter(groups, R.meterOf("7/8"));
  assert.equal(plan.bar, 3.5);
  assert.equal(plan.bars, 1);
  assert.deepEqual(plan.items.map(i => i.beamGroup), [1, 1, 2, 2, 3, 3, 3]);
  assert.deepEqual(plan.items.map(i => i.beamPos), ["start", "end", "start", "end", "start", "mid", "end"]);
});

test("planMeter：12/8 与 5/4 拍组符杠准确，休止与孤立八分不连符杠", () => {
  const g12 = Array.from({length: 12}, () => ({dur: 0.5}));
  const p12 = R.planMeter(g12, R.meterOf("12/8"));
  assert.equal(p12.bar, 6);
  assert.deepEqual(p12.items.map(i => i.beamGroup), [1,1,1, 2,2,2, 3,3,3, 4,4,4]);

  const g5 = Array.from({length: 10}, () => ({dur: 0.5}));
  const p5 = R.planMeter(g5, R.meterOf("5/4"));
  assert.equal(p5.bar, 5);
  assert.deepEqual(p5.items.map(i => i.beamGroup), [1,1,1,1,1,1, 2,2,2,2]);

  // 休止打断符杠，孤立八分 beamGroup/beamPos 均为 null
  const mixed = [
    {dur: 0.5},
    {dur: 0.5, rest: true},
    {dur: 0.5},
    {dur: 0.5},
    {dur: 1.5},
    {dur: 0.5},
  ];
  const pm = R.planMeter(mixed, R.meterOf("4/4"));
  assert.deepEqual(pm.items.map(i => [i.len, i.beamGroup, i.beamPos]), [
    [0.5, null, null],
    [0.5, null, null],
    [0.5, 1, "start"],
    [0.5, 1, "end"],
    [1.5, null, null],
    [0.5, null, null],
  ]);
});
