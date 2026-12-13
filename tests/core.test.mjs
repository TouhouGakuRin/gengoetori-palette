/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · core 层测试
// 跑法：node --test tests/
// 更新基线：node --test tests/ 前先删掉 tests/golden.json，或用 UPDATE_GOLDEN=1
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const jsDir = join(here, "..", "src", "js");
const CORE = [
  "00-core-pitch.js",
  "01-core-scales.js",
  "02-core-chords.js",
  "03-core-theory.js",
  "04-core-midi.js",
];

// core 层只在函数体里读 state（默认值），这里给一个只读桩
const stateStub = { voicing: "7", inv: 0, spread: "close" };

export function loadCore(stateOver) {
  const code = CORE.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {MODES,TONICS,spell,chordOf,chordVoicing,chordDegrees,chordSize,distance,brightness,brightScore,charNotes," +
      "pentaMode,PENTA_NAMES,PENTA_BASE,PENTA_IDS,PENTA_PRESETS,BEGINNER_GROUPS,beginnerGroupOf,identifyChord,spellChordCollection,chordIntervalLetterOffset," +
      "bestKeySig,keySigName,tritones,buildMidi,vlq,TPQ,octaveFor,midiName,noteName,INV_LABEL,IONIAN,degLabel,sizeCap,chordDegreeMax,symbolOf};"
  );
  return factory(Object.assign({}, stateStub, stateOver));
}

const ML = loadCore();
const GOLDEN = join(here, "golden.json");

const HEPT = () => ML.MODES.filter(m => m.pcs.length === 7);

function table() {
  const rows = [];
  for (const m of HEPT()) {
    for (const t of ML.TONICS) {
      const sp = ML.spell(m, t);
      const chords = [];
      for (let i = 0; i < 7; i++) chords.push(sp[i].name + ML.chordOf(m, i, "7").sym);
      rows.push([
        m.id,
        t.pc,
        sp.map(s => s.name).join(" "),
        sp.map(s => s.roman).join(" "),
        chords.join(" "),
      ].join(" | "));
    }
  }
  return rows;
}

test("七声调式 × 12 主音的拼写与和弦（golden）", () => {
  const rows = table();
  assert.equal(rows.length, HEPT().length * 12);
  if (!existsSync(GOLDEN) || process.env.UPDATE_GOLDEN === "1") {
    writeFileSync(GOLDEN, rows.join("\n") + "\n", "utf8");
    console.log(`已写入基线 tests/golden.json（${rows.length} 行）`);
    return;
  }
  const want = readFileSync(GOLDEN, "utf8").trimEnd().split("\n");
  assert.equal(rows.length, want.length, "行数变了");
  const diff = rows.map((r, i) => (r === want[i] ? null : `${i}: ${want[i]}  →  ${r}`)).filter(Boolean);
  assert.equal(diff.length, 0, "与基线不一致：\n" + diff.slice(0, 8).join("\n"));
});

test("拼写：级数与音名自洽（七声）", () => {
  for (const m of HEPT()) {
    for (const t of ML.TONICS) {
      const sp = ML.spell(m, t);
      assert.equal(sp.length, 7);
      sp.forEach((s, i) => {
        // 字母必须顺次递进（C D E F G A B）
        assert.equal(s.li, (t.li + i) % 7, `${m.id}/${t.pc} 第 ${i + 1} 级字母错位`);
        // 级数升降 = 相对同主音大调
        assert.equal(s.acc, m.pcs[i] - ML.IONIAN[i], `${m.id}/${t.pc} 第 ${i + 1} 级升降错`);
        // 音名算出来的音高类必须等于目标音高类
        const pc = (t.pc + m.pcs[i]) % 12;
        assert.equal(s.abs, pc);
      });
    }
  }
});

test("和弦：七声调式的和弦音数与性质", () => {
  for (const m of HEPT()) {
    for (let i = 0; i < 7; i++) {
      const c3 = ML.chordOf(m, i, "3");
      const c7 = ML.chordOf(m, i, "7");
      assert.equal(c3.tones.length, 3, `${m.id} 第 ${i + 1} 级三和弦音数`);
      assert.equal(c7.tones.length, 4, `${m.id} 第 ${i + 1} 级七和弦音数`);
      assert.ok(c3.sym !== undefined && c7.sym !== undefined);
      // 根音必须在最前
      assert.equal(c7.tones[0], m.pcs[i]);
    }
  }
});

test("排列：任何转位/开闭都不一样，但音高严格递增且低音是第 inv 个音", () => {
  for (const m of HEPT()) {
    for (let i = 0; i < 7; i++) {
      for (const spread of ["close", "open"]) {
        for (let inv = 0; inv < 4; inv++) {
          const v = ML.chordVoicing(m, i, { inv, spread });
          if (inv > v.n - 1) continue;
          // 相对根音的偏移必须递增（不能有并列或倒挂）
          for (let k = 1; k < v.off.length; k++) {
            assert.ok(v.off[k] > v.off[k - 1], `${m.id}/${i + 1}/${spread}/${inv} 偏移没递增`);
          }
          // 低音 = 第 inv 个和弦音（mod 12）
          const bassShould = (m.pcs[ML.chordDegrees(i, "7")[inv]] - m.pcs[i] + 12) % 12;
          assert.equal(v.off[0] % 12, bassShould, `${m.id}/${i + 1}/${inv} 低音不对`);
          // 音名跟着级数走
          assert.equal(v.degs.length, v.off.length);
        }
      }
    }
  }
});

test("调号：12 个主音 = 大调标准调号", () => {
  const want = { 0: 0, 1: 7, 2: 2, 3: -3, 4: 4, 5: -1, 6: 6, 7: 1, 8: -4, 9: 3, 10: -2, 11: 5 };
  const ion = ML.MODES.find(m => m.id === "ion");
  for (const t of ML.TONICS) {
    const sp = ML.spell(ion, t);
    const notes = sp.map(s => ({ li: s.li, nacc: s.nacc }));
    const f = ML.bestKeySig(notes).f;
    assert.equal(f, want[t.pc], `主音 ${t.pc} 的调号应为 ${want[t.pc]}，实际 ${f}`);
  }
});

test("距离：同调为 0、对称、上界合理", () => {
  for (const a of ML.MODES) {
    assert.equal(ML.distance(a, a).score, 0, `${a.id} 自身距离应为 0`);
    for (const b of ML.MODES) {
      const ab = ML.distance(a, b).score, ba = ML.distance(b, a).score;
      assert.equal(ab, ba, `${a.id}↔${b.id} 不对称`);
      assert.ok(ab >= 0 && ab <= 12, `${a.id}↔${b.id} 分数越界 ${ab}`);
    }
  }
});

test("亮度：按变化音数量单调（仅七声）", () => {
  for (const m of HEPT()) {
    const b = ML.brightness(m);
    const changes = m.pcs.filter((p, i) => p !== ML.IONIAN[i]).length;
    assert.equal(b.marks.length, changes, `${m.id} 变化音数量不对`);
  }
});

test("MIDI：format 0、单轨、音数与时间戳匹配", () => {
  const notes = [
    { m: 60, t: 0, d: 480, v: 96 },
    { m: 64, t: 480, d: 480, v: 96 },
    { m: 67, t: 960, d: 960, v: 96 },
  ];
  const bytes = ML.buildMidi(notes, 96, "test");
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "MThd");
  assert.equal(bytes[9], 0); // format 0
  assert.equal(bytes[11], 1); // 1 轨
  const ev = parseTrack(bytes);
  const on = ev.filter(e => e.hi === 0x90 && e.data[1] > 0);
  const off = ev.filter(e => e.hi === 0x80);
  assert.equal(on.length, notes.length, "note-on 数量");
  assert.equal(off.length, notes.length, "note-off 数量");
  assert.deepEqual(on.map(e => e.data[0]), notes.map(n => n.m));
  assert.deepEqual(on.map(e => e.tick), [0, 480, 960], "note-on 绝对 tick 应对齐");
  assert.deepEqual(off.map(e => e.tick), [480, 960, 1920], "note-off 绝对 tick 应对齐");
});

test("MIDI：边界钳制（音高/力度/BPM/缺省轨名/超大 VLQ）与可选拍号元事件", () => {
  assert.deepEqual(ML.vlq(0x100000000), [0xff, 0xff, 0xff, 0x7f], "超大数不死循环且夹到 28-bit 上限");
  const bytes = ML.buildMidi(
    [{ m: -5, t: -10, d: 480.6, v: 200 }, { m: 140, t: 480.4, d: 240, v: 96 }],
    0,
    undefined,
    { meter: { beats: 3, unit: 4 } }
  );
  const ev = parseTrack(bytes);
  const on = ev.filter(e => e.hi === 0x90);
  assert.deepEqual(on.map(e => e.data[0]), [0, 127], "音高应钳在 0..127");
  assert.deepEqual(on.map(e => e.data[1]), [127, 96], "力度应钳在 1..127");
  // 检查包含 3/4 拍号元事件 FF 58 04 03 02 18 08
  const hasTs = bytes.some((_, i) =>
    bytes[i] === 0xff && bytes[i + 1] === 0x58 && bytes[i + 2] === 0x04 && bytes[i + 3] === 3 && bytes[i + 4] === 2
  );
  assert.equal(hasTs, true, "应写出 3/4 拍号元事件");
});

// 极简 SMF 事件扫描：带绝对 tick 与多字节元事件长度解析
function parseTrack(bytes) {
  const tag = [0x4d, 0x54, 0x72, 0x6b];
  let i = 0;
  for (; i < bytes.length - 4; i++) {
    if (tag.every((b, k) => bytes[i + k] === b)) break;
  }
  let p = i + 8, tick = 0;
  const out = [];
  const readVlq = () => {
    let v = 0, b;
    do { b = bytes[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80);
    return v;
  };
  while (p < bytes.length) {
    tick += readVlq();
    const st = bytes[p];
    if (st === 0xff) {
      p++;
      const type = bytes[p++];
      const len = readVlq();
      p += len;
      if (type === 0x2f) break;
      continue;
    }
    p++;
    const hi = st & 0xf0;
    const n = hi === 0xc0 || hi === 0xd0 ? 1 : 2;
    out.push({ tick, hi, data: bytes.slice(p, p + n) });
    p += n;
  }
  return out;
}

test("八度：B#/Cb 落在正确的八度", () => {
  assert.equal(ML.octaveFor(6, 72), 4, "C5 的七级 B 应是 B4");   // li=6(B), midi 72(C5) → B4
  assert.equal(ML.octaveFor(6, 71), 4, "B4 自己");
  assert.equal(ML.octaveFor(0, 60), 4, "C4");
  assert.equal(ML.octaveFor(0, 61), 4, "C#4 的 C 仍是 C4");
});

// ── 非七声音阶（5/6/8/9/10 声）──
test("多音阶：音数、拼写与级数标签", () => {
  for (const m of ML.MODES) {
    const n = m.pcs.length;
    for (const t of ML.TONICS) {
      const sp = ML.spell(m, t);
      assert.equal(sp.length, n, `${m.id} 拼写音数`);
      sp.forEach((s, i) => {
        assert.equal(s.abs, (t.pc + m.pcs[i]) % 12, `${m.id}/${t.pc} 第 ${i + 1} 音高`);
        assert.ok(s.name && s.name.length >= 1, `${m.id}/${t.pc} 第 ${i + 1} 没音名`);
        // 名字里第一个字母对应的字母序号必须一致（升号/降号都算）
        const li = "CDEFGAB".indexOf(s.name[0]);
        assert.equal(li, s.li, `${m.id}/${t.pc} 第 ${i + 1} 音名字母与 li 不符`);
      });
    }
  }
});

test("多音阶：和弦不会取到重复音，音数随音阶音数走", () => {
  for (const m of ML.MODES) {
    const n = m.pcs.length;
    for (let i = 0; i < n; i++) {
      for (const v of ["3", "7"]) {
        const ids = ML.chordDegrees(i, v, m);
        assert.equal(new Set(ids).size, ids.length, `${m.id} 第 ${i + 1} 级和弦有重复音`);
        assert.ok(ids.length >= 3 && ids.length <= 4, `${m.id} 和弦音数越界`);
        const c = ML.chordOf(m, i, v);
        assert.equal(c.tones.length, ids.length);
        assert.equal(c.tones[0], m.pcs[i], `${m.id}/${i + 1} 根音不在最前`);
      }
    }
  }
});

test("多音阶：五声的旋宫五个调式互为转位", () => {
  // 五个调式现在是五条独立条目（penG…penY），旋宫 = 换条目
  const penta = ML.MODES.filter(m => m.pentRot !== undefined);
  assert.equal(penta.length, 5, "应有五个五声调式条目");
  const base = penta[0];
  assert.ok(base, "缺少中国五声条目");
  const gong = base.pcs.slice().sort((a, b) => a - b).join(",");
  // 五个旋法同源：把各自的相对音集还原到同一组绝对音，应该完全一致
  const same = penta.every(m => {
    const abs = m.pcs.map(x => (x + ML.PENTA_BASE[m.pentRot]) % 12).sort((a, b) => a - b).join(",");
    return abs === "0,2,4,7,9";
  });
  assert.ok(same, "五个调式必须是同一组音的转位");
  for (const m of penta) {
    assert.equal(m.pcs.length, 5, `旋宫 ${m.cn} 音数`);
    assert.equal(m.pcs[0], 0, `旋宫 ${m.cn} 主音应为 0`);
    assert.equal(m.degNames.length, 5, "阶名个数");
  }
  // 加偏音：长度变 6 / 7，且音不重复
  const b4 = ML.pentaMode(base, { rot: 0, b4: 5 });
  assert.equal(b4.pcs.length, 6);
  const both = ML.pentaMode(base, { rot: 0, b4: 6, b7: 11 });
  assert.equal(both.pcs.length, 7);
  assert.equal(new Set(both.pcs).size, 7, "加偏音后不能有重复音");
  // 清乐七声：宫 商 角 清角 徵 羽 变宫
  assert.deepEqual(both.pcs, [0, 2, 4, 6, 7, 9, 11]);
});

test("音数上限：偶数音阶只能叠到 n/2 个音（全音阶 6 个音 → 三和弦）", () => {
  const wt = ML.MODES.find(m => m.id === "wt0");
  const oct12 = ML.MODES.find(m => m.id === "chrom");
  assert.equal(ML.chordDegreeMax(6), 3, "6 个音最多隔一个取 3 个");
  assert.equal(ML.chordDegreeMax(7), 7);
  assert.equal(ML.chordDegreeMax(8), 4);
  assert.equal(ML.chordDegreeMax(12), 6);
  assert.equal(ML.sizeCap(wt), 3, "全音阶的音数上限");
  assert.equal(ML.sizeCap(oct12), 6, "半音阶的音数上限");
  // 即便硬要 6 个音，也不能绕回来重复
  for (const size of [4, 5, 6, 7]) {
    const ids = ML.chordDegrees(0, "7", wt, size);
    assert.equal(new Set(ids).size, ids.length, `全音阶${size}音出现重复`);
    assert.equal(ids.length, 3);
  }
});

test("声部排列：任何音阶 / 音数 / 转位 / 排列方式都必须是自下而上的升序", () => {
  for (const m of ML.MODES) {
    const cap = ML.chordDegreeMax(m.pcs.length);
    for (let size = 2; size <= cap; size++) {
      for (let d = 0; d < m.pcs.length; d++) {
        for (const spread of ["close", "open"]) {
          for (let inv = 0; inv < size; inv++) {
            const v = ML.chordVoicing(m, d, { voicing: "7", size, inv, spread });
            for (let i = 1; i < v.off.length; i++) {
              assert.ok(v.off[i] > v.off[i - 1],
                `${m.id} 第${d + 1}级${size}音 ${spread} 第${inv}转位不是升序：${v.off.join(",")}`);
            }
          }
        }
      }
    }
  }
});

test("MIDI：超过 127 字节的中文轨道名用 VLQ 记长度（不能截断）", () => {
  const name = "伊奥尼亚自然大调".repeat(9); // 8 字 × 3 字节 × 9 ≈ 216 字节
  const bytes = ML.buildMidi([{ t: 0, d: 480, m: 60, v: 96 }], 96, name);
  const enc = new TextEncoder().encode(name);
  // 直接在字节里找 MTrk 与 FF 03
  const find = (pat, from = 0) => {
    for (let i = from; i + pat.length <= bytes.length; i++) {
      if (pat.every((b, k) => bytes[i + k] === b)) return i;
    }
    return -1;
  };
  const trk = find([0x4d, 0x54, 0x72, 0x6b]);
  assert.ok(trk > 0, "缺少轨道块");
  const len = (bytes[trk + 4] << 24) | (bytes[trk + 5] << 16) | (bytes[trk + 6] << 8) | bytes[trk + 7];
  assert.equal(len, bytes.length - trk - 8, "轨道长度与内容不符");
  assert.ok(enc.length > 127, "样本名字应当超过 127 字节");
  const ff = find([0xff, 0x03], trk);
  assert.ok(ff > trk, "缺少轨道名事件");
  let i = ff + 2, vlen = 0, n = 0, b;
  do { b = bytes[i++]; vlen = (vlen << 7) | (b & 0x7f); n++; } while (b & 0x80 && n < 4);
  assert.equal(vlen, enc.length, "轨道名长度字节不对（应当用 VLQ，不能 & 0x7f）");
  const got = bytes.slice(i, i + vlen);
  assert.deepEqual([...got], [...enc], "轨道名内容被截断");
});

/* ---------------- 五声偏音（pentaMode） ---------------- */

test("pentaMode：同时加清角与变宫，音集与阶名都是清乐商调，英文名与旋宫属性准确", () => {
  const penS = ML.MODES.find(m => m.id === "penS");
  const penG = ML.MODES.find(m => m.id === "penG");
  const v = ML.pentaMode(penS, { rot: 1, b4: 5, b7: 11 });
  assert.deepEqual(v.pcs, [0, 2, 3, 5, 7, 9, 10], "商调式+清角+变宫应为 C D Eb F G A Bb");
  assert.equal(v.degNames.join(""), "商角清角徵羽变宫宫");
  assert.ok(v.n.includes("QingJue"), `清角英文名应含 QingJue：${v.n}`);
  assert.ok(v.n.includes("BianGong"), `变宫英文名应含 BianGong：${v.n}`);
  assert.equal(v.colorKey, "m", "加双偏音变成多利亚七声后色彩应为小调");
  // 变徵(6) + 闰(10) 英文名各自准确
  const bz = ML.pentaMode(penG, { rot: 0, b4: 6, b7: 10 });
  assert.ok(bz.n.includes("BianZhi") && bz.n.includes("Run"), bz.n);
  // 宫+清角+闰 = 混合利底亚七声，色彩应为属色彩 D
  const mix7 = ML.pentaMode(penG, { rot: 0, b4: 5, b7: 10 });
  assert.equal(mix7.colorKey, "D", "宫+清角+闰应为属色彩 D");
  // 旋宫换主音必须同步更新 pentRot 与色彩
  const jue = ML.pentaMode(penG, { rot: 2 });
  assert.equal(jue.pentRot, 2, "pentRot 必须更新为新旋宫号");
  assert.equal(jue.colorKey, "m", "角调式色彩应为小调 m");
});

/* ---------------- 五声五度叠置：筹码与进行台槽位必须取同一组音 ---------------- */

test("五声五度叠置：显式音数走同一条五度链，槽位默认与筹码一致，三度叠置不受影响", () => {
  const Q = loadCore({ pentaChord: "quintal", A: "penG" });
  const penG = Q.MODES.find(m => m.id === "penG");
  const chip = Q.chordOf(penG, 0);                          // 筹码：默认路径（宫徵商羽）
  assert.deepEqual(chip.tones, [0, 7, 2, 9], "宫的五度叠置默认应为 C G D A");
  // 进行台槽位默认音数走 chordSize：必须是 4（四音），且取音与筹码一致
  const defN = Q.chordSize(penG, "7");
  assert.equal(defN, 4, "五度叠置时默认音数是 4（三音/四音开关）");
  assert.deepEqual(Q.chordOf(penG, 0, "7", defN).tones, chip.tones, "槽位默认 == 筹码");
  // 用户显式选的音数也走五度链：三音 / 五音
  assert.deepEqual(Q.chordOf(penG, 0, "7", 3).tones, [0, 7, 2]);
  assert.deepEqual(Q.chordOf(penG, 0, "7", 5).tones, [0, 7, 2, 9, 4]);
  // 三和弦开关（voicing "3"）默认三音
  assert.deepEqual(Q.chordOf(penG, 0, "3").tones, [0, 7, 2]);
  // 三度叠置（tertian）路径完全不受影响
  const T = loadCore({ pentaChord: "tertian", A: "penG" });
  assert.deepEqual(T.chordSize(penG, "7"), 3, "三度叠置时五声默认 3 音");
  assert.deepEqual(T.chordOf(penG, 0, "7", 3).tones, [0, 4, 9]);
  assert.deepEqual(T.chordOf(penG, 0).tones, [0, 4, 9]);
});

/* ---------------- 距离百分比封顶 ---------------- */

test("distance：pct 不超过 100（全音阶两种移位这种极端对也要守得住口径）", () => {
  const wt0 = ML.MODES.find(m => m.id === "wt0"), wt1 = ML.MODES.find(m => m.id === "wt1");
  assert.ok(ML.distance(wt0, wt1).pct <= 100, `wt0↔wt1 pct=${ML.distance(wt0, wt1).pct}`);
  const chrom = ML.MODES.find(m => m.id === "chrom");
  const penG = ML.MODES.find(m => m.id === "penG");
  assert.ok(ML.distance(chrom, penG).pct <= 100, `chrom↔penG pct=${ML.distance(chrom, penG).pct}`);
  assert.equal(ML.distance(wt0, wt0).pct, 0);
});

/* ---------------- octaveFor 覆盖 0 组 ---------------- */

test("octaveFor：低音区的 A0/B0 也能标对八度，且越界 li 不静默归零", () => {
  assert.equal(ML.octaveFor(5, 21), 0, "A0(li=5, midi=21) 应是第 0 组");
  assert.equal(ML.octaveFor(6, 23), 0, "B0(li=6, midi=23) 应是第 0 组");
  assert.equal(ML.octaveFor(0, 24), 1, "C1(li=0, midi=24) 应是第 1 组");
  assert.equal(ML.octaveFor(0, 60), 4, "C4(li=0, midi=60) 应是第 4 组");
  assert.equal(ML.octaveFor(2, 76), 5, "E5(li=2, midi=76) 应是第 5 组");
  assert.equal(ML.octaveFor(9, 81), 5, "越界 li 应回退 MIDI 自然八度而非 0");
  assert.equal(ML.midiName(-1), "B-2", "负数 MIDI 应取正模不产出 undefined");
});

/* ---------------- Wave 2 核心乐理与算法回归 ---------------- */

test("对称音阶：梅西安 6/7 号满足平移对称，匈牙利大调为通行音集", () => {
  const mes6 = ML.MODES.find(m => m.id === "mes6");
  const mes7 = ML.MODES.find(m => m.id === "mes7");
  const hungM = ML.MODES.find(m => m.id === "hungM");
  assert.deepEqual(mes6.pcs, [0, 2, 4, 5, 6, 8, 10, 11]);
  assert.ok(mes6.tags.includes("对称"), "梅西安 6 号必须对称");
  assert.deepEqual(mes7.pcs, [0, 1, 2, 3, 5, 6, 7, 8, 9, 11]);
  assert.ok(mes7.tags.includes("对称"), "梅西安 7 号必须对称");
  assert.deepEqual(hungM.pcs, [0, 3, 4, 6, 7, 9, 10]);
  assert.equal(ML.charNotes(hungM).refName, "大调");
  assert.deepEqual(ML.charNotes(hungM).pcs, [3, 6, 10]);
});

test("非七声亮度：♯4 增亮、♭2 变暗（修复死代码）", () => {
  const mix = ML.MODES.find(m => m.id === "mix");
  const bopd = ML.MODES.find(m => m.id === "bopd");
  const wt0 = ML.MODES.find(m => m.id === "wt0");
  assert.ok(bopd.bright > mix.bright, `Bebop 属♯4(${bopd.bright}) 应比混合利底亚(${mix.bright})更亮`);
  assert.equal(wt0.bright, -1, "全音阶含 #4(+1)/b6(-1)/b7(-1) 亮度应为 -1");
});

test("五度叠置 + 三和弦开关：chordVoicing/chordDegrees 与 chordOf 音数一致，日本五声不截断", () => {
  const Q3 = loadCore({ pentaChord: "quintal", voicing: "3", A: "penG" });
  const penG = Q3.MODES.find(m => m.id === "penG");
  assert.equal(Q3.chordOf(penG, 0).tones.length, 3);
  assert.equal(Q3.chordVoicing(penG, 0).n, 3, "无参 chordVoicing 必须遵循 state.voicing='3'");
  assert.equal(Q3.chordDegrees(0, undefined, penG).length, 3);
  for (const id of ["in", "hira", "iwato"]) {
    const m = Q3.MODES.find(x => x.id === id);
    for (let i = 0; i < 5; i++) {
      assert.equal(Q3.chordDegrees(i, "7", m, 4).length, 4, `${id}[${i}] 请求 4 音应返回 4 音`);
      assert.equal(Q3.chordDegrees(i, "7", m, 2).length, 2, `${id}[${i}] 请求 2 音应返回 2 音`);
    }
  }
});

test("symbolOf：未收录四音和弦不再错误追加 '+' 增和弦记号", () => {
  assert.equal(ML.symbolOf([0, 2, 7, 9]), "6sus2");
  assert.equal(ML.symbolOf([0, 3, 6, 11]), "dim(maj7)");
  assert.equal(ML.symbolOf([0, 3, 6, 8]), "dim(b13)");
  assert.equal(ML.symbolOf([0, 4, 7, 8]), "(addb13)");
  assert.equal(ML.symbolOf([0, 4, 6, 11]), "(b5·M7)");
  assert.equal(ML.symbolOf([0, 2, 6, 10]), "dim(sus2·b7)");
});

test("纯函数健壮性：脱离全局 state 调用 chordOf / chordVoicing / distance 不抛错", () => {
  const code = CORE.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const Pure = new Function(code + "\nreturn {MODES,chordOf,chordVoicing,chordDegrees,chordSize,distance,identifyChord};")();
  const ion = Pure.MODES.find(m => m.id === "ion"), dor = Pure.MODES.find(m => m.id === "dor");
  const penG = Pure.MODES.find(m => m.id === "penG");
  assert.equal(Pure.chordOf(ion, 0).sym, "maj7");
  assert.equal(Pure.chordVoicing(ion, 0).n, 4);
  assert.ok(Pure.distance(ion, dor).score > 0);
  // 通过 opts 传 pentaChord 脱离全局 state 也能准确生成五度叠置
  assert.deepEqual(Pure.chordOf(penG, 0, "7", undefined, { pentaChord: "quintal" }).tones, [0, 7, 2, 9]);
  assert.equal(Pure.chordSize(penG, "3", { pentaChord: "quintal" }), 3);
  assert.equal(Pure.identifyChord([60, 64, 67], 0).symbol, "C");
});

/* ---------------- v2.0 PENTA_PRESETS / BEGINNER_GROUPS / identifyChord ---------------- */

test("PENTA_PRESETS：雅乐/清乐/燕乐三七声预设与 pentaMode 对齐", () => {
  assert.equal(ML.PENTA_PRESETS.length, 3);
  assert.deepEqual(ML.PENTA_PRESETS.map(p => p.id), ["yayue", "qingyue", "yanyue"]);
  const penG = ML.MODES.find(m => m.id === "penG");
  const byP = id => ML.PENTA_PRESETS.find(p => p.id === id);

  const ya = ML.pentaMode(penG, { rot: 0, b4: byP("yayue").b4, b7: byP("yayue").b7 });
  assert.deepEqual(ya.pcs, [0, 2, 4, 6, 7, 9, 11], "雅乐宫调应为 1 2 3 #4 5 6 7");

  const qing = ML.pentaMode(penG, { rot: 0, b4: byP("qingyue").b4, b7: byP("qingyue").b7 });
  assert.deepEqual(qing.pcs, [0, 2, 4, 5, 7, 9, 11], "清乐宫调应为自然大调音集");

  const yan = ML.pentaMode(penG, { rot: 0, b4: byP("yanyue").b4, b7: byP("yanyue").b7 });
  assert.deepEqual(yan.pcs, [0, 2, 4, 5, 7, 9, 10], "燕乐宫调应为混合利底亚音集");
});

test("BEGINNER_GROUPS：4 大分组完整无重复覆盖全部 60 条音阶", () => {
  assert.equal(ML.BEGINNER_GROUPS.length, 4);
  const allIds = ML.BEGINNER_GROUPS.flatMap(g => g.ids);
  const modeIds = ML.MODES.map(m => m.id);
  assert.equal(allIds.length, modeIds.length, "分组覆盖数量必须等于 60");
  assert.equal(new Set(allIds).size, modeIds.length, "分组间不允许重复 ID");
  for (const id of modeIds) {
    assert.ok(allIds.includes(id), `音阶 ${id} 未归入 BEGINNER_GROUPS`);
    const g = ML.beginnerGroupOf(id);
    assert.ok(g && g.name && g.feel && Array.isArray(g.feelTags) && g.feelTags.length > 0);
  }
  for (const g of ML.BEGINNER_GROUPS) {
    assert.ok(Array.isArray(g.featured) && g.featured.length >= 3);
    for (const fid of g.featured) assert.ok(g.ids.includes(fid), `${g.id} featured ${fid} 必须在 ids 内`);
  }
});

test("identifyChord：空输入返回 null，三/七/九和弦、转位斜杠低音与调内级数识别准确", () => {
  assert.equal(ML.identifyChord([]), null);
  assert.equal(ML.identifyChord(null), null);
  assert.equal(ML.identifyChord([NaN]), null);

  // 单音与五度双音
  const n1 = ML.identifyChord([60], 0);
  assert.equal(n1.symbol, "C");
  assert.equal(n1.quality, "note");
  const dyad = ML.identifyChord([60, 67], 0);
  assert.equal(dyad.symbol, "C5");
  assert.equal(dyad.quality, "5");

  // 原位三/七/九和弦（C 大调）
  const cMaj = ML.identifyChord([60, 64, 67], 0);
  assert.equal(cMaj.symbol, "C");
  assert.equal(cMaj.rootPc, 0);
  assert.equal(cMaj.bassPc, 0);
  assert.equal(cMaj.quality, "major");
  assert.equal(cMaj.degrees, "I");
  assert.ok(cMaj.label.includes("C") && cMaj.label.includes("I"));

  const dm7 = ML.identifyChord([62, 65, 69, 72], 0);
  assert.equal(dm7.symbol, "Dm7");
  assert.equal(dm7.quality, "m7");
  assert.equal(dm7.degrees, "ii7");

  const g7 = ML.identifyChord([67, 71, 74, 77], 0);
  assert.equal(g7.symbol, "G7");
  assert.equal(g7.quality, "dom7");
  assert.equal(g7.degrees, "V7");

  const bm7b5 = ML.identifyChord([59, 62, 65, 69], 0);
  assert.equal(bm7b5.symbol, "Bm7b5");
  assert.equal(bm7b5.quality, "half-dim7");
  assert.equal(bm7b5.degrees, "viiø7");

  const cdim7 = ML.identifyChord([60, 63, 66, 69], 0);
  assert.equal(cdim7.symbol, "Cdim7");
  assert.equal(cdim7.quality, "dim7");

  const cmaj9 = ML.identifyChord([60, 64, 67, 71, 74], 0);
  assert.equal(cmaj9.symbol, "Cmaj9");
  assert.equal(cmaj9.quality, "maj9");

  // 转位与斜杠低音
  const cOverE = ML.identifyChord([64, 67, 72], 0);
  assert.equal(cOverE.symbol, "C/E");
  assert.equal(cOverE.rootPc, 0);
  assert.equal(cOverE.bassPc, 4);
  assert.equal(cOverE.degrees, "I");
  assert.ok(cOverE.label.includes("第一转位"));

  const cOverG = ML.identifyChord([67, 72, 76], 0);
  assert.equal(cOverG.symbol, "C/G");
  assert.equal(cOverG.rootPc, 0);
  assert.equal(cOverG.bassPc, 7);

  const cmaj7OverE = ML.identifyChord([64, 67, 71, 72], 0);
  assert.equal(cmaj7OverE.symbol, "Cmaj7/E");
  assert.equal(cmaj7OverE.rootPc, 0);
  assert.equal(cmaj7OverE.bassPc, 4);

  // 跨调主音（D 大调：A7 = V7；无主音时 degrees 为空串不抛错）
  const a7InD = ML.identifyChord([57, 61, 64, 67], 2);
  assert.equal(a7InD.symbol, "A7");
  assert.equal(a7InD.degrees, "V7");

  const noTonic = ML.identifyChord([60, 64, 67]);
  assert.equal(noTonic.symbol, "C");
  assert.equal(noTonic.degrees, "");
});

test("spellChordCollection：三度拼写保底防错（Gm/Ab 恒正拼，F#/Gb 与 D#m/Ebm 随 accPref 切换，dim/aug/dim7 与单音一致）", () => {
  const LPC_ARR = [0, 2, 4, 5, 7, 9, 11];
  const checkInvariants = (res) => {
    assert.equal(res.noteStr, res.notes.map(n => n.name).join(" "));
    assert.deepEqual(res.treble, res.notes.filter(n => n.midi >= 60));
    assert.deepEqual(res.bass, res.notes.filter(n => n.midi < 60));
    assert.equal(res.treble.length + res.bass.length, res.notes.length);
    for (const n of res.notes) {
      assert.equal(n.step, n.li + 7 * n.oct);
      assert.equal(((LPC_ARR[n.li] + n.nacc) % 12 + 12) % 12, ((n.midi % 12) + 12) % 12);
    }
  };

  // 空输入兜底
  const empty = ML.spellChordCollection([]);
  assert.equal(empty.symbol, "");
  assert.deepEqual(empty.notes, []);

  // Gm (G2 D3 G3 Bb3)：无论 sharp 或 flat 恒拼 B♭3，绝不出现 A♯
  for (const accPref of ["sharp", "flat"]) {
    const gm = ML.spellChordCollection([43, 50, 55, 58], { accPref });
    checkInvariants(gm);
    assert.equal(gm.symbol, "Gm");
    assert.equal(gm.id.symbol, "Gm");
    assert.equal(gm.noteStr, "G2 D3 G3 B♭3");
    assert.equal(gm.compactSub, "G D B♭");
    assert.equal(gm.noteStr.includes("A♯"), false);
  }

  // Ab (Ab2 Eb3 Ab3 C4)：无论 sharp 或 flat 恒拼 A♭2 E♭3 A♭3 C4，绝不出现 G♯/D♯
  for (const accPref of ["sharp", "flat"]) {
    const ab = ML.spellChordCollection([44, 51, 56, 60], { accPref });
    checkInvariants(ab);
    assert.equal(ab.symbol, "Ab");
    assert.equal(ab.id.symbol, "Ab");
    assert.equal(ab.noteStr, "A♭2 E♭3 A♭3 C4");
    assert.equal(ab.treble.length, 1);
    assert.equal(ab.treble[0].name, "C4");
    assert.deepEqual(ab.bass.map(n => n.name), ["A♭2", "E♭3", "A♭3"]);
  }

  // F#/Gb 大三和弦与转位严格随 accPref 切换
  const fs = ML.spellChordCollection([54, 58, 61], { accPref: "sharp" });
  checkInvariants(fs);
  assert.equal(fs.symbol, "F#");
  assert.equal(fs.noteStr, "F♯3 A♯3 C♯4");

  const gb = ML.spellChordCollection([54, 58, 61], { accPref: "flat" });
  checkInvariants(gb);
  assert.equal(gb.symbol, "Gb");
  assert.equal(gb.noteStr, "G♭3 B♭3 D♭4");

  const fsSlash = ML.spellChordCollection([58, 61, 66], { accPref: "sharp" });
  checkInvariants(fsSlash);
  assert.equal(fsSlash.symbol, "F#/A#");
  assert.equal(fsSlash.noteStr, "A♯3 C♯4 F♯4");

  const gbSlash = ML.spellChordCollection([58, 61, 66], { accPref: "flat" });
  checkInvariants(gbSlash);
  assert.equal(gbSlash.symbol, "Gb/Bb");
  assert.equal(gbSlash.noteStr, "B♭3 D♭4 G♭4");

  // D#m/Ebm 小三和弦严格随 accPref 切换
  const dsm = ML.spellChordCollection([51, 54, 58], { accPref: "sharp" });
  checkInvariants(dsm);
  assert.equal(dsm.symbol, "D#m");
  assert.equal(dsm.noteStr, "D♯3 F♯3 A♯3");

  const ebm = ML.spellChordCollection([51, 54, 58], { accPref: "flat" });
  checkInvariants(ebm);
  assert.equal(ebm.symbol, "Ebm");
  assert.equal(ebm.noteStr, "E♭3 G♭3 B♭3");

  // Cdim / Caug / Bdim7
  const cdim = ML.spellChordCollection([60, 63, 66], { accPref: "sharp" });
  checkInvariants(cdim);
  assert.equal(cdim.symbol, "Cdim");
  assert.equal(cdim.noteStr, "C4 E♭4 G♭4");

  const caug = ML.spellChordCollection([60, 64, 68], { accPref: "flat" });
  checkInvariants(caug);
  assert.equal(caug.symbol, "Caug");
  assert.equal(caug.noteStr, "C4 E4 G♯4");

  const bdim7 = ML.spellChordCollection([59, 62, 65, 68], { accPref: "sharp" });
  checkInvariants(bdim7);
  assert.equal(bdim7.symbol, "Bdim7");
  assert.equal(bdim7.noteStr, "B3 D4 F4 A♭4");

  // 单音严格随 accPref 切换，且开启 followKey 时调内音采用调式拼写
  const sSharp = ML.spellChordCollection([61], { accPref: "sharp" });
  checkInvariants(sSharp);
  assert.equal(sSharp.symbol, "C#");
  assert.equal(sSharp.noteStr, "C♯4");

  const sFlat = ML.spellChordCollection([61], { accPref: "flat" });
  checkInvariants(sFlat);
  assert.equal(sFlat.symbol, "Db");
  assert.equal(sFlat.noteStr, "D♭4");

  const ion = ML.MODES.find(m => m.id === "ion");
  const gTonic = ML.TONICS.find(t => t.pc === 7);
  const inKeyFSharp = ML.spellChordCollection([66], {
    accPref: "flat",
    followKey: true,
    mode: ion,
    tonic: gTonic,
    fixedF: 1,
  });
  checkInvariants(inKeyFSharp);
  assert.equal(inKeyFSharp.symbol, "F#");
  assert.equal(inKeyFSharp.noteStr, "F♯4");
});

test("spellChordCollection：Tension 和弦符号与音级度数 1-to-1 强锁定及防同字母碰撞", () => {
  const shortNames = (midis, accPref) =>
    ML.spellChordCollection(midis, { accPref }).notes.map(n => n.shortName);
  const distinctLetters = (res) => new Set(res.notes.map(n => n.li)).size === res.notes.length;

  // 白键根音 Tension 和弦：无论 sharp/flat 恒锁定功能度数，绝不受 accPref 误伤
  for (const accPref of ["sharp", "flat"]) {
    // C7(b9) 全音与省五音：b9 恒为 D♭（绝不写 C♯）
    const c7b9 = ML.spellChordCollection([60, 64, 67, 70, 73], { accPref });
    assert.equal(c7b9.symbol, "C7(b9)");
    assert.deepEqual(c7b9.notes.map(n => n.shortName), ["C", "E", "G", "B♭", "D♭"]);
    assert.ok(distinctLetters(c7b9));
    assert.deepEqual(shortNames([60, 64, 70, 73], accPref), ["C", "E", "B♭", "D♭"]);

    // F7(b9)：b9 恒为 G♭
    const f7b9 = ML.spellChordCollection([53, 57, 60, 63, 66], { accPref });
    assert.equal(f7b9.symbol, "F7(b9)");
    assert.deepEqual(f7b9.notes.map(n => n.shortName), ["F", "A", "C", "E♭", "G♭"]);
    assert.ok(distinctLetters(f7b9));

    // C7(#9) 全音与省五音：#9 恒为 D♯（不与 E 撞字母）
    const c7s9 = ML.spellChordCollection([60, 64, 67, 70, 75], { accPref });
    assert.equal(c7s9.symbol, "C7(#9)");
    assert.deepEqual(c7s9.notes.map(n => n.shortName), ["C", "E", "G", "B♭", "D♯"]);
    assert.ok(distinctLetters(c7s9));
    assert.deepEqual(shortNames([60, 64, 70, 75], accPref), ["C", "E", "B♭", "D♯"]);

    // G7(#9)：#9 恒为 A♯（不与 B 撞字母）
    const g7s9 = ML.spellChordCollection([55, 59, 62, 65, 70], { accPref });
    assert.equal(g7s9.symbol, "G7(#9)");
    assert.deepEqual(g7s9.notes.map(n => n.shortName), ["G", "B", "D", "F", "A♯"]);
    assert.ok(distinctLetters(g7s9));

    // E7(#9)：#9 恒为 F♯♯（不与 G♯ 撞字母）
    const e7s9 = ML.spellChordCollection([52, 56, 59, 62, 67], { accPref });
    assert.equal(e7s9.symbol, "E7(#9)");
    assert.deepEqual(e7s9.notes.map(n => n.shortName), ["E", "G♯", "B", "D", "F♯♯"]);
    assert.ok(distinctLetters(e7s9));

    // Cmaj7(#11) 全音与省五音：#11 恒为 F♯（不与 G 撞字母）
    const cmaj7s11 = ML.spellChordCollection([60, 64, 67, 71, 78], { accPref });
    assert.equal(cmaj7s11.symbol, "Cmaj7(#11)");
    assert.deepEqual(cmaj7s11.notes.map(n => n.shortName), ["C", "E", "G", "B", "F♯"]);
    assert.ok(distinctLetters(cmaj7s11));
    assert.deepEqual(shortNames([60, 64, 71, 78], accPref), ["C", "E", "B", "F♯"]);

    // Fmaj7(#11)：#11 恒为 B♮（绝不写 C♭）
    const fmaj7s11 = ML.spellChordCollection([53, 57, 60, 64, 71], { accPref });
    assert.equal(fmaj7s11.symbol, "Fmaj7(#11)");
    assert.deepEqual(fmaj7s11.notes.map(n => n.shortName), ["F", "A", "C", "E", "B"]);
    assert.ok(distinctLetters(fmaj7s11));

    // C7(b13)：b13 恒为 A♭（不与 G 撞字母）；C7(#5) 与 Caug 恒为 G♯
    const c7b13 = ML.spellChordCollection([60, 64, 67, 70, 80], { accPref });
    assert.equal(c7b13.symbol, "C7(b13)");
    assert.deepEqual(c7b13.notes.map(n => n.shortName), ["C", "E", "G", "B♭", "A♭"]);
    assert.ok(distinctLetters(c7b13));
    assert.deepEqual(shortNames([60, 64, 68, 70], accPref), ["C", "E", "G♯", "B♭"]);

    // Cdim7：bb7 恒为 B♭♭；Bdim7：bb7 恒为 A♭
    const cdim7 = ML.spellChordCollection([60, 63, 66, 69], { accPref });
    assert.equal(cdim7.symbol, "Cdim7");
    assert.deepEqual(cdim7.notes.map(n => n.shortName), ["C", "E♭", "G♭", "B♭♭"]);
    assert.ok(distinctLetters(cdim7));

    // 黑键根音连同全部 Tension 整体择优：Abmaj7(#11)、Ebmaj9、F#m9 恒取最优可读根音
    const abMaj7s11 = ML.spellChordCollection([56, 60, 63, 67, 74], { accPref });
    assert.equal(abMaj7s11.symbol, "Abmaj7(#11)");
    assert.deepEqual(abMaj7s11.notes.map(n => n.shortName), ["A♭", "C", "E♭", "G", "D"]);
    assert.ok(distinctLetters(abMaj7s11));

    const ebMaj9 = ML.spellChordCollection([51, 55, 58, 62, 65], { accPref });
    assert.equal(ebMaj9.symbol, "Ebmaj9");
    assert.deepEqual(ebMaj9.notes.map(n => n.shortName), ["E♭", "G", "B♭", "D", "F"]);
    assert.ok(distinctLetters(ebMaj9));

    const fsMin9 = ML.spellChordCollection([54, 57, 61, 64, 68], { accPref });
    assert.equal(fsMin9.symbol, "F#m9");
    assert.deepEqual(fsMin9.notes.map(n => n.shortName), ["F♯", "A", "C♯", "E", "G♯"]);
    assert.ok(distinctLetters(fsMin9));
  }

  // 真正平手项 D#m7 / Ebm7 严格由 accPref 决胜
  const dsm7 = ML.spellChordCollection([51, 54, 58, 61], { accPref: "sharp" });
  assert.equal(dsm7.symbol, "D#m7");
  assert.deepEqual(dsm7.notes.map(n => n.shortName), ["D♯", "F♯", "A♯", "C♯"]);

  const ebm7 = ML.spellChordCollection([51, 54, 58, 61], { accPref: "flat" });
  assert.equal(ebm7.symbol, "Ebm7");
  assert.deepEqual(ebm7.notes.map(n => n.shortName), ["E♭", "G♭", "B♭", "D♭"]);

  // 防同字母碰撞：[0,4,6,8,10] 与 [0,1,4,6,8,10] 无纯五度且 6/8 同现，升向配 (#11,#5)、降向配 (b5,b13)
  const altSharp = ML.spellChordCollection([60, 64, 66, 68, 70], { accPref: "sharp" });
  assert.equal(altSharp.symbol, "C7(#11·#5)");
  assert.deepEqual(altSharp.notes.map(n => n.shortName), ["C", "E", "F♯", "G♯", "B♭"]);
  assert.ok(distinctLetters(altSharp), "升向 7alt 绝不能五度字母碰撞");

  const altFlat = ML.spellChordCollection([60, 64, 66, 68, 70], { accPref: "flat" });
  assert.equal(altFlat.symbol, "C7(b5·b13)");
  assert.deepEqual(altFlat.notes.map(n => n.shortName), ["C", "E", "G♭", "A♭", "B♭"]);
  assert.ok(distinctLetters(altFlat), "降向 7alt 绝不能五度字母碰撞");

  const altB9Flat = ML.spellChordCollection([60, 61, 64, 66, 68, 70], { accPref: "flat" });
  assert.equal(altB9Flat.symbol, "C7(b9·b5·b13)");
  assert.deepEqual(altB9Flat.notes.map(n => n.shortName), ["C", "D♭", "E", "G♭", "A♭", "B♭"]);
  assert.ok(distinctLetters(altB9Flat), "降向 7(b9·b5·b13) 绝不能字母碰撞");

  // 无七音利底亚加升十一 [0,4,6,7]（#236 P2 回归）：括号与斜杠低音自洽
  for (const accPref of ["sharp", "flat"]) {
    const cAddS11 = ML.spellChordCollection([42, 48, 52, 55], { accPref });
    assert.equal(cAddS11.symbol, "C(add#11)/F#");
    assert.equal(cAddS11.noteStr, "F♯2 C3 E3 G3");
    assert.ok(distinctLetters(cAddS11));
  }
});

/* ---------------- v2.2 高叠/omit3/sus/斜杠词典与弹奏行为优先级回归 ---------------- */

test("identifyChord：补齐高叠/omit3/sus4/no5/7(b5)全量构型并保护经典转位", () => {
  const sym = (midis, tonic = 0, opts) => ML.identifyChord(midis, tonic, opts).symbol;

  // 13sus4 及省5/省9变体
  assert.equal(sym([48, 55, 58, 62, 65, 69]), "C13sus4");           // 0,2,5,7,9,10
  assert.equal(sym([48, 58, 62, 65, 69]), "C13sus4");               // 0,2,5,9,10 (省5, C3-Bb3 根七骨架)
  assert.equal(sym([48, 55, 58, 65, 69]), "C13sus4");               // 0,5,7,9,10 (省9)
  assert.equal(sym([48, 58, 65, 69]), "C13sus4(no5)");              // 0,5,9,10 (省5省9)

  // 13(omit3) 及省5/省9变体、13(#11,omit3)、13b9sus4、13(b9,omit3)
  assert.equal(sym([48, 55, 58, 62, 69]), "C13(omit3)");            // 0,2,7,9,10
  assert.equal(sym([48, 58, 62, 69]), "C13(omit3)");                // 0,2,9,10
  assert.equal(sym([48, 55, 58, 69]), "C13(omit3)");                // 0,7,9,10
  assert.equal(sym([48, 55, 58, 62, 66, 69]), "C13(#11,omit3)");    // 0,2,6,7,9,10
  assert.equal(sym([48, 55, 58, 61, 65, 69]), "C13b9sus4");         // 0,1,5,7,9,10
  assert.equal(sym([48, 55, 58, 61, 69]), "C13(b9,omit3)");         // 0,1,7,9,10

  // 9sus4 / 9(omit3) / 7sus4(b9) / 7(omit3) / maj7(omit3) / 7(no5) / 7(b5)
  assert.equal(sym([48, 55, 58, 62, 65]), "C9sus4");                // 0,2,5,7,10
  assert.equal(sym([48, 58, 62, 65]), "C9sus4");                    // 0,2,5,10 (省5)
  assert.equal(sym([48, 55, 58, 62]), "C9(omit3)");                 // 0,2,7,10
  assert.equal(sym([48, 55, 58, 61, 65]), "C7sus4(b9)");            // 0,1,5,7,10
  assert.equal(sym([48, 58, 61, 65, 68]), "C7sus4(b9)");            // 0,1,5,8,10 (Bbm7/C)
  assert.equal(sym([48, 55, 58]), "C7(omit3)");                     // 0,7,10
  assert.equal(sym([48, 55, 59]), "Cmaj7(omit3)");                  // 0,7,11
  assert.equal(sym([56, 60, 66], 0, { flat: true }), "Ab7(no5)");   // It+6 (0,4,10)
  assert.equal(sym([56, 60, 62, 66], 0, { flat: true }), "Ab7(b5)");// Fr+6 (0,4,6,10)

  // maj13sus4 / maj13(omit3) / maj9sus4 / maj9(omit3) / maj13(#11,omit3)
  assert.equal(sym([48, 55, 59, 62, 65, 69]), "Cmaj13sus4");        // 0,2,5,7,9,11
  assert.equal(sym([48, 55, 59, 62, 69]), "Cmaj13(omit3)");         // 0,2,7,9,11
  assert.equal(sym([48, 55, 59, 62, 65]), "Cmaj9sus4");             // 0,2,5,7,11
  assert.equal(sym([48, 55, 59, 62]), "Cmaj9(omit3)");              // 0,2,7,11
  assert.equal(sym([48, 55, 59, 62, 66, 69]), "Cmaj13(#11,omit3)"); // 0,2,6,7,9,11

  // 6/9(omit3) / 6/9(#11,omit3) / 6(omit3) 与完整 11/13/m13/maj13
  assert.equal(sym([48, 55, 62, 69]), "C6/9(omit3)");               // 0,2,7,9
  assert.equal(sym([48, 55, 62, 66, 69]), "C6/9(#11,omit3)");       // 0,2,6,7,9
  assert.equal(sym([48, 55, 57]), "C6(omit3)");                     // 0,7,9
  assert.equal(sym([48, 52, 55, 58, 62, 65]), "C11");               // 0,2,4,5,7,10
  assert.equal(sym([48, 52, 55, 58, 62, 65, 69]), "C13");           // 0,2,4,5,7,9,10
  assert.equal(sym([48, 51, 55, 58, 62, 65, 69]), "Cm13");          // 0,2,3,5,7,9,10
  assert.equal(sym([48, 52, 55, 59, 62, 66, 69]), "Cmaj13(#11)");   // 0,2,4,6,7,9,11

  // 经典合法转位不被低音非张力惩罚误伤
  assert.equal(sym([64, 67, 72]), "C/E");
  assert.equal(sym([67, 72, 76]), "C/G");
  assert.equal(sym([58, 60, 63, 67]), "Cm7/Bb");
  assert.equal(sym([53, 55, 59, 62]), "G7/F");
});

test("identifyChord：高叠/omit3/斜杠等价族默认主次与 alternates 完备", () => {
  const checkPair = (midis, wantPrimary, wantAlt) => {
    const r = ML.identifyChord(midis, 0);
    assert.equal(r.symbol, wantPrimary, `主和弦应为 ${wantPrimary}，实际 ${r.symbol}`);
    assert.ok(Array.isArray(r.alternates) && r.alternates.length >= 1 && r.alternates.length <= 3,
      `${wantPrimary} 应提供 1–3 个 alternates`);
    const altSyms = r.alternates.map(a => a.symbol);
    assert.equal(new Set([r.symbol, ...altSyms]).size, altSyms.length + 1, "alternates 符号必须与主符号去重");
    assert.ok(altSyms.includes(wantAlt), `${wantPrimary} 的 alternates(${altSyms.join(",")}) 应包含 ${wantAlt}`);
  };

  checkPair([48, 55, 58, 62, 65, 69], "C13sus4", "Gm11/C");
  checkPair([48, 55, 58, 62, 65], "C9sus4", "Gm7/C");
  checkPair([48, 55, 58, 62], "C9(omit3)", "Gm/C");
  checkPair([48, 55, 59, 62], "Cmaj9(omit3)", "G/C");
  checkPair([48, 58, 62, 65, 69], "C13sus4", "Bbmaj7/C");
  checkPair([48, 58, 61, 65, 68], "C7sus4(b9)", "Bbm7/C");
  checkPair([48, 55, 62, 69], "C6/9(omit3)", "D7sus4/C");
  checkPair([57, 60, 64, 67], "Am7", "C6/A");
  checkPair([41, 57, 60, 64, 67], "Fmaj9", "Am7/F");
});

test("identifyChord & spellChordCollection：5+ 种弹奏行为驱动优先级与 rootSource", () => {
  // 1. 同时齐奏 + 低音五度/根七骨架（bass-shell）
  const shell5 = ML.identifyChord([48, 55, 58, 62, 65, 69], 0);
  assert.equal(shell5.symbol, "C13sus4");
  assert.equal(shell5.rootSource, "bass-shell");
  assert.equal(shell5.alternates[0].symbol, "Gm11/C");

  const shell7 = ML.identifyChord([48, 58, 62, 65, 69], 0);
  assert.equal(shell7.symbol, "C13sus4");
  assert.equal(shell7.rootSource, "bass-shell");

  // 2. 宽距孤立低音 + 上层紧凑原位和弦（upper-slash）
  const wideGm = ML.identifyChord([36, 67, 70, 74], 0);
  assert.equal(wideGm.symbol, "Gm/C");
  assert.equal(wideGm.rootSource, "upper-slash");
  assert.equal(wideGm.alternates[0].symbol, "C9(omit3)");

  const wideGm7 = ML.identifyChord([36, 67, 70, 74, 77], 0);
  assert.equal(wideGm7.symbol, "Gm7/C");
  assert.equal(wideGm7.rootSource, "upper-slash");
  assert.equal(wideGm7.alternates[0].symbol, "C9sus4");

  const wideGm9 = ML.identifyChord([36, 55, 58, 62, 65, 69], 0);
  assert.equal(wideGm9.symbol, "Gm9/C");
  assert.equal(wideGm9.rootSource, "upper-slash");
  assert.ok(wideGm9.alternates.some(a => a.symbol === "C13sus4"));

  const wideG = ML.identifyChord([36, 67, 71, 74], 0);
  assert.equal(wideG.symbol, "G/C");
  assert.equal(wideG.rootSource, "upper-slash");
  assert.equal(wideG.alternates[0].symbol, "Cmaj9(omit3)");

  const wideBbmaj7 = ML.identifyChord([36, 58, 62, 65, 69], 0);
  assert.equal(wideBbmaj7.symbol, "Bbmaj7/C");
  assert.equal(wideBbmaj7.rootSource, "upper-slash");
  assert.equal(wideBbmaj7.alternates[0].symbol, "C13sus4");

  // 3. 先低音后上声部 / 自下而上琶音（temporal-bass）
  const bassFirst = ML.identifyChord([36, 67, 70, 74], 0, {
    behavior: { onsetMap: new Map([[36, 100], [67, 190], [70, 195], [74, 200]]) }
  });
  assert.equal(bassFirst.symbol, "C9(omit3)");
  assert.equal(bassFirst.rootSource, "temporal-bass");
  assert.equal(bassFirst.alternates[0].symbol, "Gm/C");

  const upArp = ML.identifyChord([36, 55, 58, 62, 65, 69], 0, {
    behavior: { onsetMap: { 36: 100, 55: 130, 58: 160, 62: 190, 65: 220, 69: 250 } }
  });
  assert.equal(upArp.symbol, "C13sus4");
  assert.equal(upArp.rootSource, "temporal-bass");

  // 4. 先上声部后低音（temporal-upper）：即使原本低音骨架强，也翻转上声部根音为第一优先
  const upperFirstGm9 = ML.identifyChord([48, 55, 58, 62, 65, 69], 0, {
    behavior: { onsetMap: new Map([[55, 100], [58, 102], [62, 104], [65, 106], [69, 108], [48, 220]]) }
  });
  assert.equal(upperFirstGm9.symbol, "Gm9/C");
  assert.equal(upperFirstGm9.rootSource, "temporal-upper");
  assert.equal(upperFirstGm9.alternates[0].symbol, "C13sus4");

  const upperFirstAm7 = ML.identifyChord([41, 57, 60, 64, 67], 0, {
    behavior: { onsetMap: new Map([[57, 100], [60, 105], [64, 108], [67, 110], [41, 210]]) }
  });
  assert.equal(upperFirstAm7.symbol, "Am7/F");
  assert.equal(upperFirstAm7.rootSource, "temporal-upper");
  assert.equal(upperFirstAm7.alternates[0].symbol, "Fmaj9");

  const upperFirstGm = ML.identifyChord([48, 55, 58, 62], 0, {
    behavior: { onsetMap: { 55: 50, 58: 52, 62: 55, 48: 160 } }
  });
  assert.equal(upperFirstGm.symbol, "Gm/C");
  assert.equal(upperFirstGm.rootSource, "temporal-upper");
  assert.equal(upperFirstGm.alternates[0].symbol, "C9(omit3)");

  // 5. 前序和弦延续（continuity）：C9sus4 加 A4 保持 C13sus4；Gm9 移低音至 C 翻转 Gm9/C；C → Am7 不误伤
  const contC = ML.identifyChord([48, 55, 58, 62, 65, 69], 0, {
    behavior: { prevRootPc: 0, prevBassPc: 0 }
  });
  assert.equal(contC.symbol, "C13sus4");
  assert.equal(contC.rootSource, "continuity");

  const contGm = ML.identifyChord([48, 55, 58, 62, 65, 69], 0, {
    behavior: { prevRootPc: 7, prevBassPc: 7 }
  });
  assert.equal(contGm.symbol, "Gm9/C");
  assert.equal(contGm.rootSource, "continuity");
  assert.equal(contGm.alternates[0].symbol, "C13sus4");

  const progCtoAm7 = ML.identifyChord([45, 60, 64, 67], 0, {
    behavior: { prevRootPc: 0, prevBassPc: 0 }
  });
  assert.equal(progCtoAm7.symbol, "Am7");

  // 6. spellChordCollection 透传 opts.behavior 且保持拼写与 alternates 一致
  const spDefault = ML.spellChordCollection([48, 55, 58, 62, 65, 69], { accPref: "flat", tonicPc: 0 });
  assert.equal(spDefault.symbol, "C13sus4");
  assert.equal(spDefault.id.rootSource, "bass-shell");
  assert.equal(spDefault.id.alternates[0].symbol, "Gm11/C");
  assert.deepEqual(spDefault.notes.map(n => n.shortName), ["C", "G", "B♭", "D", "F", "A"]);

  const spUpperFirst = ML.spellChordCollection([48, 55, 58, 62, 65, 69], {
    accPref: "flat",
    tonicPc: 0,
    behavior: { onsetMap: new Map([[55, 100], [58, 102], [62, 104], [65, 106], [69, 108], [48, 220]]) }
  });
  assert.equal(spUpperFirst.symbol, "Gm9/C");
  assert.equal(spUpperFirst.id.symbol, "Gm9/C");
  assert.equal(spUpperFirst.id.rootSource, "temporal-upper");
  assert.equal(spUpperFirst.id.alternates[0].symbol, "C13sus4");
  assert.deepEqual(spUpperFirst.notes.map(n => n.shortName), ["C", "G", "B♭", "D", "F", "A"]);
});

test("identifyChord：开放双手第三转位七和弦不被 upperCand 剥离七音，且原位完整七和弦无 dim/m 噪声备选", () => {
  // 双手开放排列第三转位七和弦（d01 >= 9）：严禁退化为 G/F、Dm/C、C/B、C/Bb、Bdim/A
  const invCases = [
    [[41, 55, 59, 62], "G7/F", "dom7"],
    [[48, 62, 65, 69], "Dm7/C", "m7"],
    [[47, 60, 64, 67], "Cmaj7/B", "maj7"],
    [[46, 60, 64, 67], "C7/Bb", "dom7"],
    [[45, 59, 62, 65], "Bm7b5/A", "half-dim7"],
  ];
  for (const [midis, wantSym, wantQual] of invCases) {
    const r = ML.identifyChord(midis, 0);
    assert.equal(r.symbol, wantSym, `[${midis}] 应识别为 ${wantSym}，实际 ${r.symbol}`);
    assert.equal(r.quality, wantQual);
    assert.equal(r.inversion, 3);
    assert.equal(r.rootSource, "inversion");
  }

  // 原位完整 4 音七和弦：不出现上层 3-5-7 减三/小三噪声备选
  for (const [midis, wantSym] of [
    [[50, 54, 57, 60], "D7"],
    [[56, 60, 63, 66], "Ab7"],
    [[43, 47, 50, 53], "G7"],
    [[48, 52, 55, 59], "Cmaj7"],
  ]) {
    const r = ML.identifyChord(midis, 0);
    assert.equal(r.symbol, wantSym);
    assert.deepEqual(r.alternates, [], `${wantSym} 原位完整七和弦不应产生噪声备选：${r.alternates.map(a => a.symbol).join(",")}`);
  }
});
