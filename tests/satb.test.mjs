/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 四部和声：音域、顺序、低音、平行检测 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { test } from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "src", "js");
const code = ["07-core-satb.js"].map(f => readFileSync(join(src, f), "utf8")).join("\n");
const ML = new Function(code + "\nreturn {satbVoicing, satbCandidates, satbSequence, satbCheck, satbViolations, satbSuggestFixes, seventhOf, SATB_RANGE};")();

const R = ML.SATB_RANGE;

test("每个声部都落在音域里，且 S > A > T > B", () => {
  // Cmaj7 / G7 / Am7 / Fmaj7，各试原位与所有转位
  const chords = [[0,4,7,11], [7,11,2,5], [9,0,4,7], [5,9,0,4]];
  let checked = 0;
  for(const tones of chords){
    for(const bass of tones){
      const v = ML.satbVoicing(tones, bass);
      assert.ok(v, "应当解得出");
      assert.ok(v.S >= R.S[0] && v.S <= R.S[1], "S 越界 " + v.S);
      assert.ok(v.A >= R.A[0] && v.A <= R.A[1], "A 越界 " + v.A);
      assert.ok(v.T >= R.T[0] && v.T <= R.T[1], "T 越界 " + v.T);
      assert.ok(v.B >= R.B[0] && v.B <= R.B[1], "B 越界 " + v.B);
      assert.ok(v.S > v.A && v.A > v.T && v.T > v.B, "声部交叉 " + JSON.stringify(v));
      assert.equal(((v.B % 12) + 12) % 12, ((bass % 12) + 12) % 12, "低音不对 " + JSON.stringify(v));
      checked++;
    }
  }
  assert.ok(checked >= 16, "覆盖不足");
});

test("四音和弦用满四个声部，三音和弦允许重复但优先重复根音", () => {
  const v = ML.satbVoicing([0,4,7,11], 0);
  const pcs = [v.S, v.A, v.T, v.B].map(m => ((m % 12) + 12) % 12);
  // 允许省掉五音、重复根音（传统写法），但三音与七音不能重复
  assert.ok(pcs.every(p => [0,4,7,11].includes(p)), "出现了和弦外的音：" + pcs.join(","));
  assert.equal(pcs.filter(p => p === 11).length, 1, "七音应当只出现一次：" + pcs.join(","));
  assert.equal(pcs.filter(p => p === 4).length <= 1, true, "三音不该重复：" + pcs.join(","));

  const t = ML.satbVoicing([0,4,7], 0);
  const tp = [t.S, t.A, t.T, t.B].map(m => ((m % 12) + 12) % 12);
  const count = tp.filter(p => p === 0).length;
  assert.ok(count >= 2, "三和弦应该重复某音");
  assert.equal(tp.filter(p => p === 4).length <= 1 && tp.filter(p => p === 7).length <= 1, true, "不该重复三音或五音");
});

test("平行五/八度能被查出来，正常进行查不出", () => {
  const a = {S:72, A:67, T:60, B:48};   // C  C4 G4 C5
  const b = {S:74, A:69, T:62, B:50};   // 全部上行二度 → 满屏平行五/八
  const bad = ML.satbCheck(a, b);
  assert.ok(bad.length >= 2, "应当报出平行，实际 " + JSON.stringify(bad));

  const ok = [{S:72,A:64,T:55,B:48}, {S:71,A:62,T:55,B:43}, {S:69,A:60,T:52,B:45}];
  for(let i = 1; i < ok.length; i++){
    assert.deepEqual(ML.satbCheck(ok[i-1], ok[i]), [], "不该报：" + JSON.stringify(ok[i]));
  }
});

test("整条进行用 satbSequence 时，相邻两个和弦之间没有平行五八", () => {
  const seq = [
    {tones:[0,4,7,11], bassPc:0},
    {tones:[7,11,2,5], bassPc:7},
    {tones:[9,0,4,7], bassPc:9},
    {tones:[5,9,0,4], bassPc:5},
  ];
  const vs = ML.satbSequence(seq);
  assert.equal(vs.length, 4);
  for(let i = 1; i < vs.length; i++){
    assert.deepEqual(ML.satbCheck(vs[i-1], vs[i]), [], "第 " + i + " 个接缝有平行：" + JSON.stringify(ML.satbCheck(vs[i-1], vs[i])));
  }
});

/* ── 隐伏五八 ─────────────────────────────────────────── */

test("隐伏八度：外声部同向 + 高音跳进才会被查出来", () => {
  // S 从 G4 跳上去到 E5（+9），B 从 C3 上到 E3（+4）→ 同向、高音跳进、外声部成八度
  const leap = {S: 67, A: 64, T: 55, B: 48}, to = {S: 76, A: 64, T: 55, B: 52};
  const hit = ML.satbCheck(leap, to);
  assert.ok(hit.some(x => x.kind === "隐伏八度"), "该报隐伏八度：" + JSON.stringify(hit));

  // 同样的和声音程，但高音只走级进（G4→A4）—— 不算隐伏
  const step = {S: 69, A: 64, T: 55, B: 48};
  const calm = ML.satbCheck({S: 67, A: 64, T: 55, B: 48}, step);
  assert.equal(calm.some(x => x.kind === "隐伏八度"), false, "级进不该报隐伏：" + JSON.stringify(calm));
});

test("隐伏五度：外声部同向进入纯五度（起始非纯五度）", () => {
  // S: E4 → C5（+8 跳进），B: C3 → F3（+5）→ 起始是大三度，外声部同向且高音跳进进入纯五度
  const from = {S: 64, A: 60, T: 55, B: 48}, to = {S: 72, A: 65, T: 57, B: 53};
  const hit = ML.satbCheck(from, to);
  assert.ok(hit.some(x => x.kind === "隐伏五度"), "该报隐伏五度：" + JSON.stringify(hit));
  assert.equal(hit.some(x => x.kind === "平行五度"), false, "起始非五度不该报平行：" + JSON.stringify(hit));
});

test("S/B 跳进平行五/八度不重复计为隐伏五/八度", () => {
  const p1 = {S: 72, A: 64, T: 60, B: 48}, p2 = {S: 77, A: 69, T: 65, B: 53};
  const hit = ML.satbCheck(p1, p2);
  assert.ok(hit.some(x => x.kind === "平行八度" && x.voices === "S/B"));
  assert.equal(hit.some(x => x.kind === "隐伏八度"), false, "平行八度不应再重复报隐伏：" + JSON.stringify(hit));
});

test("内声部同向进纯五度不按隐伏算（只看外声部）", () => {
  // S 与 B 反向，中声部同向移动并构成五度
  const from = {S: 79, A: 64, T: 55, B: 48}, to = {S: 77, A: 67, T: 60, B: 43};
  const hit = ML.satbCheck(from, to);
  assert.equal(hit.some(x => x.kind === "隐伏五度" || x.kind === "隐伏八度"), false, "内声部不该报：" + JSON.stringify(hit));
});

/* ── 导音解决 ─────────────────────────────────────────── */

test("导音解决：外声部的导音要上行小二度到主音", () => {
  const tonic = 0;   // C 大调，导音是 B（11）
  const v = {S: 71, A: 64, T: 55, B: 48};          // 高音是导音 B4
  const up = {S: 72, A: 64, T: 55, B: 48};         // 上行半音到 C5（合规）
  assert.equal(ML.satbCheck(v, up, {tonic}).some(x => x.kind === "导音未解决"), false,
    "上行小二度不该报：" + JSON.stringify(ML.satbCheck(v, up, {tonic})));

  const down = {S: 69, A: 64, T: 55, B: 48};       // 下行到 A4（违规）
  assert.ok(ML.satbCheck(v, down, {tonic}).some(x => x.kind === "导音未解决"),
    "导音下行该报错：" + JSON.stringify(ML.satbCheck(v, down, {tonic})));

  // 低音上的导音同样要解决
  const vb = {S: 67, A: 64, T: 59, B: 47};         // 低音 B2
  const vb2 = {S: 67, A: 64, T: 60, B: 40};        // 低音跳到 E2（违规）
  assert.ok(ML.satbCheck(vb, vb2, {tonic}).some(x => x.kind === "导音未解决" && x.voices === "B"),
    "低音导音该报错：" + JSON.stringify(ML.satbCheck(vb, vb2, {tonic})));
});

test("导音解决：中声部的导音不在硬规矩里，不报", () => {
  const tonic = 0;
  const v = {S: 67, A: 71, T: 55, B: 48};          // 中音是 B4
  const v2 = {S: 67, A: 69, T: 55, B: 48};         // 下行到 A4
  assert.equal(ML.satbCheck(v, v2, {tonic}).some(x => x.kind === "导音未解决"), false,
    "内声部不按导音硬规矩报：" + JSON.stringify(ML.satbCheck(v, v2, {tonic})));
});

/* ── 七音解决 ─────────────────────────────────────────── */

test("七音解决：和弦七音要下行级进", () => {
  const seven = 11;                                 // Cmaj7 的七音 B
  const v = {S: 71, A: 64, T: 55, B: 48};
  const good = {S: 72, A: 67, T: 55, B: 48};        // B→C 上行？不对，这是上行
  assert.ok(ML.satbCheck(v, good, {seven}).some(x => x.kind === "七音未解决"),
    "七音上行该报错：" + JSON.stringify(ML.satbCheck(v, good, {seven})));

  const down = {S: 69, A: 64, T: 55, B: 48};        // B→A 下行大二度（合规）
  assert.equal(ML.satbCheck(v, down, {seven}).some(x => x.kind === "七音未解决"), false,
    "七音下行级进不该报：" + JSON.stringify(ML.satbCheck(v, down, {seven})));
});

test("间距：上三声部超过八度、T–B 超过十二度要报", () => {
  const wide = {S: 79, A: 64, T: 55, B: 43};        // S–A 15 半音、T–B 12（合规）
  const hit = ML.satbCheck({S: 77, A: 64, T: 55, B: 43}, wide);
  assert.ok(hit.some(x => x.kind === "间距过大" && x.voices === "S/A"), "S/A 间距该报：" + JSON.stringify(hit));

  const low = {S: 72, A: 64, T: 55, B: 35};         // T–B 20 半音
  const hit2 = ML.satbCheck({S: 71, A: 64, T: 55, B: 36}, low);
  assert.ok(hit2.some(x => x.kind === "间距过大" && x.voices === "T/B"), "T/B 间距该报：" + JSON.stringify(hit2));
});

/* ── 整条进行的综合体检 ────────────────────────────── */

test("satbSequence 写出来的 I–IV–V–I：没有平行/隐伏五八，也没有导音与七音问题", () => {
  const tonic = 0;
  const specs = [
    {tones:[0,4,7], bassPc:0},
    {tones:[5,9,0], bassPc:5},
    {tones:[7,11,2], bassPc:7},
    {tones:[0,4,7], bassPc:0},
  ];
  const vs = ML.satbSequence(specs, {tonic});
  assert.equal(vs.length, 4);
  const tones = specs.map(s => s.tones);
  const sevens = tones.map(t => ML.seventhOf(t));
  const bad = ML.satbViolations(vs, {tonic, sevenths: sevens, tones});
  assert.deepEqual(bad, [], "自动写出来的进行不该有硬伤：" + JSON.stringify(bad));
});

test("seventhOf 认得出七音，三和弦、六和弦与五声五度不误判", () => {
  assert.equal(ML.seventhOf([0,4,7,11]), 11, "Cmaj7 的七音是 B");
  assert.equal(ML.seventhOf([7,11,2,5]), 5, "G7 的七音是 F");
  assert.equal(ML.seventhOf([0,3,6,9]), 9, "Cdim7 的减七音是 A/Bbb");
  assert.equal(ML.seventhOf([0,4,7]), null, "三和弦没有七音");
  assert.equal(ML.seventhOf([0,3,7]), null);
  assert.equal(ML.seventhOf([0,4,7,9]), null, "C6 六和弦不应误判为七和弦");
  assert.equal(ML.seventhOf([0,3,7,9]), null, "Cm6 六和弦不应误判为七和弦");
  assert.equal(ML.seventhOf([0,7,2,9]), null, "五声五度叠置不应误判为七和弦");
});

test("旋律里的三全音跳进要报出来", () => {
  const v = {S: 72, A: 64, T: 55, B: 48};
  const tri = {S: 66, A: 64, T: 55, B: 48};       // S 从 C5 跳到 F♯4，六半音
  assert.ok(ML.satbCheck(v, tri).some(x => x.kind === "三全音跳进" && x.voices === "S"),
    "该报三全音：" + JSON.stringify(ML.satbCheck(v, tri)));
  const ok = {S: 71, A: 64, T: 55, B: 48};        // 半音
  assert.equal(ML.satbCheck(v, ok).some(x => x.kind === "三全音跳进"), false);
});

/* ── 打分口径：三音/五音/七音按音集实判，缺七音真罚、无三度不罚 ── */

test("satb：属七省略七音的排法要明显劣于带上七音（缺七音罚分真实生效）", () => {
  const cands = ML.satbCandidates([0,4,7,10], 0, 0);   // C7
  const with7 = cands.filter(c => [c.S,c.A,c.T,c.B].some(v => ((v % 12)+12)%12 === 10));
  const without7 = cands.filter(c => !with7.includes(c));
  assert.ok(with7.length && without7.length, "两类排法都该存在");
  const gap = without7[0].sc - with7[0].sc;
  assert.ok(gap >= 12,
    `省略七音的最优解应比带七音的差 18 分上下（扣重复奖励），实际差 ${gap}`);
});

test("satb：小七和弦同理，省略七音要被压下去", () => {
  const cands = ML.satbCandidates([0,3,7,10], 0, 0);   // Cm7
  const with7 = cands.filter(c => [c.S,c.A,c.T,c.B].some(v => ((v % 12)+12)%12 === 10));
  const without7 = cands.filter(c => !with7.includes(c));
  const gap = without7[0].sc - with7[0].sc;
  assert.ok(gap >= 12, `Cm7 省七音 gap=${gap}`);
});

test("satb：没有三度的和弦不吃「缺三音」的冤枉罚分", () => {
  const sus = ML.satbCandidates([0,7,2], 0, 3);        // C-G-D，本来就没三度
  const tri = ML.satbCandidates([0,4,7], 0, 3);        // C-E-G
  assert.ok(sus[0].sc < 15,
    `sus 和弦不该背 +18 的缺三音罚分，top sc=${sus[0].sc}（三和弦 top=${tri[0].sc}）`);
  assert.ok(Math.abs(sus[0].sc - tri[0].sc) <= 8, "两类和弦的分数量级应相当");
});

test("satb：五度叠置顺序的音集里，重复的应是根音/五音而不是九音", () => {
  const cands = ML.satbCandidates([0,7,2,9], 0, 0);    // 五度链顺序：宫徵商羽
  const top = cands[0];
  const counts = {};
  [top.S, top.A, top.T, top.B].forEach(v => {
    const p = ((v % 12) + 12) % 12;
    counts[p] = (counts[p] || 0) + 1;
  });
  const doubled = Object.keys(counts).find(p => counts[p] >= 2);
  if(doubled !== undefined){
    assert.ok(+doubled === 0 || +doubled === 7,
      `重复音应是根音(0)或五音(7)，实际是 ${doubled}`);
  }
});

/* ── Wave 2 深度修复回归 ─────────────────────────────── */

test("七音解决：传入 nextTones 时未解决七音必须真实检出，共同音保持静止则放行", () => {
  const g7 = {S: 65, A: 62, T: 59, B: 43};
  const cBad = {S: 72, A: 64, T: 60, B: 48};          // S 上跳 F4→C5，未解决七音
  const h = ML.satbCheck(g7, cBad, {tonic: 0, seven: 5, nextTones: [0, 4, 7]});
  assert.ok(h.some(x => x.kind === "七音未解决" && x.voices === "S"), "传 nextTones 后七音未解决失效：" + JSON.stringify(h));

  // 共同音保持静止（如 Cmaj7→G7 的 B4→B4）合法
  const stay = ML.satbCheck({S: 71, A: 64, T: 60, B: 48}, {S: 71, A: 62, T: 55, B: 43},
    {tonic: 0, seven: 11, nextTones: [7, 11, 2, 5]});
  assert.equal(stay.some(x => x.kind === "七音未解决"), false, "共同音保持不应报七音未解决：" + JSON.stringify(stay));
  assert.equal(stay.some(x => x.kind === "导音未解决"), false, "Imaj7→G7 不应报导音未解决：" + JSON.stringify(stay));

  // V4/2 → I6（G7/F → C/E）：DP 必须把低音七音 F2 下行小二度解决到 E2
  const specs = [{tones: [7, 11, 2, 5], bassPc: 5}, {tones: [0, 4, 7], bassPc: 4}];
  const vs = ML.satbSequence(specs, {tonic: 0});
  assert.equal(vs[1].B - vs[0].B, -1, `V4/2→I6 低音七音应下行小二度，实际 ${vs[0].B}→${vs[1].B}`);
  assert.deepEqual(ML.satbViolations(vs, {tonic: 0, sevenths: [5, null], tones: specs.map(s => s.tones)}), []);
});

test("减三与减七和弦配声绝不省略 ♭5 或 𝄫7（12 个根音全覆盖）", () => {
  for(let root = 0; root < 12; root++){
    const b5 = (root + 6) % 12, bb7 = (root + 9) % 12;
    const v3 = ML.satbVoicing([root, (root + 3) % 12, b5], root);
    const p3 = [v3.S, v3.A, v3.T, v3.B].map(m => m % 12);
    assert.ok(p3.includes(b5), `dim root=${root} 省略了 b5: ${JSON.stringify(p3)}`);

    const v7 = ML.satbVoicing([root, (root + 3) % 12, b5, bb7], root);
    const p7 = [v7.S, v7.A, v7.T, v7.B].map(m => m % 12);
    assert.ok(p7.includes(b5) && p7.includes(bb7), `dim7 root=${root} 省略了关键音: ${JSON.stringify(p7)}`);
  }
});

test("休止后首个和弦同样接受声部间距硬检查", () => {
  const good = {S: 72, A: 64, T: 57, B: 48};
  const wide = {S: 81, A: 60, T: 55, B: 40};          // S–A 21 半音
  const v1 = ML.satbViolations([null, wide]);
  assert.ok(v1.some(x => x.kind === "间距过大" && x.from === 1), "首槽休止后漏检：" + JSON.stringify(v1));
  const v2 = ML.satbViolations([good, null, wide]);
  assert.ok(v2.some(x => x.kind === "间距过大" && x.from === 2), "中段休止后漏检：" + JSON.stringify(v2));
});

test("导音规则：同和弦重复与 Imaj7→vi 不再误报冲突", () => {
  const vG = {S: 71, A: 67, T: 62, B: 43};
  assert.equal(ML.satbCheck(vG, vG, {tonic: 0}).some(x => x.kind === "导音未解决"), false);
  const cmaj7 = {S: 71, A: 64, T: 60, B: 48}, am = {S: 69, A: 64, T: 60, B: 45};
  const h = ML.satbCheck(cmaj7, am, {tonic: 0, seven: 11, nextTones: [9, 0, 4]});
  assert.equal(h.some(x => x.kind === "导音未解决"), false, "Imaj7 七音下行不应与导音冲突：" + JSON.stringify(h));
});

/* ── v2.0 声部锁定 / pair+msg 违规结构 / 自动修复建议 ── */

test("satbSequence：支持单槽 lockS（锁定旋律音）与 lockB（锁定低音）", () => {
  const specs = [
    {tones: [0, 4, 7], bassPc: 0, lockS: 76, lockB: 48}, // C: S=E5, B=C3
    {tones: [5, 9, 0], bassPc: 5, lockS: 77},            // F: S=F5
    {tones: [7, 11, 2], bassPc: 7, lockS: 74, lockB: 43},// G: S=D5, B=G2
    {tones: [0, 4, 7], bassPc: 0, lockS: 72, lockB: 48}, // C: S=C5, B=C3
  ];
  const vs = ML.satbSequence(specs, {tonic: 0});
  assert.equal(vs.length, 4);
  assert.equal(vs[0].S, 76);
  assert.equal(vs[0].B, 48);
  assert.equal(vs[1].S, 77);
  assert.equal(vs[2].S, 74);
  assert.equal(vs[2].B, 43);
  assert.equal(vs[3].S, 72);
  assert.equal(vs[3].B, 48);
  for(const v of vs){
    assert.ok(v.S > v.A && v.A > v.T && v.T > v.B, "锁定后仍须保持声部顺序：" + JSON.stringify(v));
  }
});

test("satbViolations：所有违规项携带精确 pair:[v1,v2]、kind 与可读 msg", () => {
  const a = {S: 72, A: 67, T: 60, B: 48};
  const b = {S: 74, A: 69, T: 62, B: 50}; // 满屏平行五八
  const viols = ML.satbViolations([a, b], {tonic: 0});
  assert.ok(viols.length >= 2);
  for(const v of viols){
    assert.ok(Array.isArray(v.pair) && v.pair.length === 2, "缺少 pair: " + JSON.stringify(v));
    assert.ok(typeof v.kind === "string" && v.kind.length > 0);
    assert.ok(typeof v.msg === "string" && v.msg.includes(v.kind), "msg 须含违规类型：" + JSON.stringify(v));
  }
  const p5 = viols.find(v => v.kind === "平行五度");
  assert.ok(p5, "应检出平行五度");
  assert.deepEqual(p5.pair.join("/"), p5.voices);

  // 单声部违规（三全音跳进）也带 2 元素 pair:[v,v]
  const triV = ML.satbViolations([{S: 72, A: 64, T: 55, B: 48}, {S: 66, A: 64, T: 55, B: 48}]);
  const tri = triV.find(v => v.kind === "三全音跳进");
  assert.ok(tri);
  assert.deepEqual(tri.pair, ["S", "S"]);
  assert.ok(tri.msg.includes("三全音跳进"));
});

test("satbSuggestFixes：针对违规槽位返回至多 3 个零/低违规替代方案与分数", () => {
  const specs = [
    {tones: [0, 4, 7], bassPc: 0},
    {tones: [2, 5, 9], bassPc: 2},
    {tones: [7, 11, 2], bassPc: 7},
  ];
  // 人为构造带严重平行五八的槽位 1
  const broken = [
    {S: 72, A: 67, T: 64, B: 48},
    {S: 74, A: 69, T: 65, B: 50},
    {S: 71, A: 67, T: 62, B: 43},
  ];
  assert.ok(ML.satbViolations(broken, {tonic: 0}).length >= 2, "前提：初始配声须含违规");

  const fixes = ML.satbSuggestFixes(specs, 1, {tonic: 0, voicings: broken});
  assert.ok(fixes.length >= 1 && fixes.length <= 3, `应返回 1..3 个建议，实际 ${fixes.length}`);
  assert.equal(fixes[0].violations.length, 0, "首选修复方案应为零违规：" + JSON.stringify(fixes[0]));
  for(const fx of fixes){
    assert.ok(fx.voicing && typeof fx.voicing.S === "number");
    assert.ok(typeof fx.label === "string" && fx.label.length > 0);
    assert.ok(typeof fx.score === "number" && fx.score >= 0 && fx.score <= 100);
    assert.ok(Array.isArray(fx.violations));
  }
  // 越界或空槽位优雅返回空数组
  assert.deepEqual(ML.satbSuggestFixes(specs, 99, {tonic: 0}), []);
  assert.deepEqual(ML.satbSuggestFixes([null], 0, {tonic: 0}), []);
});

test("R2 回归：移调或改槽后过期的 lockS/lockB 不属于当前和弦 tones 时自动忽略，不强塞错音", () => {
  // F# 大三和弦 [6, 10, 1]，携带移调前遗留的 C 大调锁音 lockS=76(E5, pc=4), lockB=48(C3, pc=0)
  const fsTones = [6, 10, 1];
  const cands = ML.satbCandidates(fsTones, 6, 12, {lockS: 76, lockB: 48});
  assert.ok(cands.length > 0, "忽略过期锁音后应正常解出候选");
  for(const c of cands){
    const pcs = [c.S, c.A, c.T, c.B].map(m => ((m % 12) + 12) % 12);
    assert.ok(pcs.every(p => fsTones.includes(p)), "出现过期锁音导致的和弦外音：" + JSON.stringify(c));
    assert.equal(((c.B % 12) + 12) % 12, 6, "过期 lockB 应回退至 bassPc=6");
  }

  // satbSequence 同理校验过期锁音，且有效锁音仍正常生效
  const specs = [
    {tones: [6, 10, 1], bassPc: 6, lockS: 76, lockB: 48}, // 两者皆过期 -> 全忽略
    {tones: [0, 4, 7],  bassPc: 0, lockS: 76, lockB: 53}, // lockS=76(E) 有效，lockB=53(F) 过期 -> 保 S 弃 B
  ];
  const vs = ML.satbSequence(specs, {tonic: 6});
  assert.ok(vs[0] && vs[1]);
  assert.ok([vs[0].S, vs[0].A, vs[0].T, vs[0].B].every(m => fsTones.includes(((m % 12) + 12) % 12)),
    "首槽不应包含旧调 C/E 锁音：" + JSON.stringify(vs[0]));
  assert.equal(((vs[0].B % 12) + 12) % 12, 6);
  assert.equal(vs[1].S, 76, "仍属当前和弦的有效 lockS 须继续生效");
  assert.equal(((vs[1].B % 12) + 12) % 12, 0, "过期的 lockB(F) 应被忽略并回退到 bassPc=0(C)");
});
