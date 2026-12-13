/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 幻歌鸟调色盘 · 「在调里听」的纯函数测试（特征音 / 纯律 / 状态仓库的布尔键）
// 跑法：node tests/ear.test.mjs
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
  "05-store.js",
  "10-audio-engine.js",
];
const stateStub = { voicing: "7", inv: 0, spread: "close", oct: 0, a4: 440 };

function load() {
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {MODES,TONICS,charNotes,isMinorRef,REF_MAJOR,REF_MINOR,justFreq,justCents,JUST_RATIO," +
      "freqOf,planScale,planChord,createStore,PERSIST_TYPE,TIMBRES,setTimbre,getTimbre,timbreOf," +
      "setMasterVolume,getMasterVolume,setMuted,isMuted," +
      "setEnvAttack,getEnvAttack,setEnvRelease,getEnvRelease," +
      "buildSoftLimiterCurve," +
      "setReverbMix,getReverbMix,audio,toneAt,playEvents,stopVoices,droneOn,droneOff,droneIsOn};"
  );
  return factory(stateStub);
}
const ML = load();
const byId = id => ML.MODES.find(m => m.id === id);

/* ---------- 特征音 ---------- */

test("特征音：本位大小调自己没有特征音", () => {
  assert.deepEqual(ML.charNotes(byId("ion")).pcs, []);
  assert.deepEqual(ML.charNotes(byId("aeo")).pcs, []);
  assert.equal(ML.charNotes(byId("ion")).refName, "大调");
  assert.equal(ML.charNotes(byId("aeo")).refName, "自然小调");
});

test("特征音：六个教会调式各差一个音", () => {
  // 多利亚比自然小调多一个大六度（A），利底亚比大调多升四（F#）
  const cases = { dor: [9], phr: [1], lyd: [6], mix: [10], loc: [1, 6] };
  for (const [id, want] of Object.entries(cases)) {
    assert.deepEqual(ML.charNotes(byId(id)).pcs, want, id);
  }
});

test("特征音：和声小调的特征是还原七级，和声大调是降六", () => {
  assert.deepEqual(ML.charNotes(byId("hm")).pcs, [11]);
  assert.deepEqual(ML.charNotes(byId("hma")).pcs, [8]);
});

test("特征音：布鲁斯的蓝调五级音、全音阶的三个音", () => {
  assert.deepEqual(ML.charNotes(byId("blues")).pcs, [6]);      // ♭5
  assert.deepEqual(ML.charNotes(byId("wt0")).pcs, [6, 8, 10]); // 没有三度，跟大调比
});

test("特征音：五声宫调式的音全在大调里，没有特征音", () => {
  const gong = ML.MODES.find(m => m.id === "penG");
  assert.deepEqual(ML.charNotes(gong).pcs, []);
  const shang = ML.MODES.find(m => m.id === "penS");   // 商调式有闰（♭7）
  assert.deepEqual(ML.charNotes(shang).pcs, [10]);
});

test("特征音：参照音阶按 isMinorRef 选择（含 ♯2/蓝音的大调仍以大调作底）", () => {
  for (const m of ML.MODES) {
    const ch = ML.charNotes(m);
    assert.equal(ch.hasMinor3, ML.isMinorRef(m), `${m.id} 的参照选择`);
    assert.equal(ch.refName, ch.hasMinor3 ? "自然小调" : "大调");
    // 特征音一定不在参照音阶里
    const ref = ch.hasMinor3 ? ML.REF_MINOR : ML.REF_MAJOR;
    for (const pc of ch.pcs) assert.equal(ref.includes(pc), false, `${m.id} 的 ${pc}`);
  }
  assert.equal(ML.charNotes(byId("lyd2")).refName, "大调", "利底亚增二的 3 是 ♯2 而非小三度");
  assert.equal(ML.charNotes(byId("mblues")).refName, "大调", "大调布鲁斯的 ♭3 是蓝音特征音");
});

/* ---------- 纯律 ---------- */

test("纯律：主音本身不动，五度是 3/2", () => {
  const a = ML.justFreq(60, 0, 440), b = ML.justFreq(67, 0, 440);
  assert.equal(a, ML.freqOf(60, 440));
  assert.ok(Math.abs(b / a - 1.5) < 1e-12, "纯五度应当是 1.5");
});

test("纯律：大三度低 14 音分、小三度高 16 音分", () => {
  assert.ok(Math.abs(ML.justCents(4) - (-13.686)) < 0.01);
  assert.ok(Math.abs(ML.justCents(3) - 15.641) < 0.01);
  assert.ok(Math.abs(ML.justCents(7) - 1.955) < 0.01);
  assert.equal(ML.justCents(0), 0);
});

test("纯律：十二个比的音分都落在 ±25 以内（5-limit 的常识）", () => {
  for (let d = 0; d < 12; d++) {
    assert.ok(Math.abs(ML.justCents(d)) < 25, `${d} 半音差太多`);
    assert.ok(ML.JUST_RATIO[d] > 0);
  }
});

test("纯律：换主音只改参照，不改比值", () => {
  const d = 4;
  const c = ML.justFreq(64, 0, 440) / ML.justFreq(60, 0, 440);
  const e = ML.justFreq(67, 3, 440) / ML.justFreq(63, 3, 440);   // Eb 上的大三度
  assert.ok(Math.abs(c - e) < 1e-12);
});

/* ---------- 状态仓库的布尔键 ---------- */

test("仓库：bool 键能存能取，脏值变 false", () => {
  assert.equal(ML.PERSIST_TYPE.drone, "bool");
  const st = ML.createStore({ drone: false, tuning: "et" });
  assert.equal(st.set("drone", 1), true);
  assert.equal(st.get("drone"), true);
  assert.equal(st.set("drone", 0), false);
  assert.equal(st.set("drone", "yes"), true, "非空串当真");
  assert.equal(st.set("drone", null), false);
});

test("仓库：tuning 只收 et / just", () => {
  const st = ML.createStore({ tuning: "et" });
  assert.equal(st.set("tuning", "just"), "just");
  assert.equal(st.set("tuning", "meantone"), "just", "非法值应当被忽略");
});

/* ---------- 播放计划的时间轴（高亮靠它） ---------- */

test("音阶计划：全部 60 条调式时间严格递增，末音是首音 pcs[0] 的高八度（含 wt1）", () => {
  const t = ML.TONICS[0];
  for (const m of ML.MODES) {
    const plan = ML.planScale(m, t, {});
    assert.equal(plan.length, m.pcs.length + 1);
    for (let i = 1; i < plan.length; i++) assert.ok(plan[i].at > plan[i - 1].at, m.id);
    assert.equal(plan[plan.length - 1].midi - plan[0].midi, 12, `${m.id} 末音应为首音高八度`);
    for (const e of plan) assert.ok(e.dur > 0 && e.vel > 0);
  }
});

test("和弦计划：多音延伸和弦（9/11/13）跨八度严格递增", () => {
  const ext = ML.planChord(0, [0, 4, 7, 11, 2, 5, 9], {});
  assert.deepEqual(ext.map(e => e.midi), [48, 52, 55, 59, 62, 65, 69]);
});

/* ---------- WebAudio Mock 测试（包络/延音/防爆音/复音上限/节点释放/限幅） ---------- */

function createMockAudioEnv() {
  const created = { oscs: [], gains: [], filters: [], comps: [], disconnected: 0, resumes: 0 };
  function makeParam(init) {
    const ops = [];
    return {
      value: init,
      ops,
      setValueAtTime(v, t) { this.value = v; ops.push(["set", v, t]); },
      linearRampToValueAtTime(v, t) { ops.push(["lin", v, t]); },
      exponentialRampToValueAtTime(v, t) {
        if (!(v > 0)) throw new RangeError("exp ramp target must be > 0");
        ops.push(["exp", v, t]);
      },
      cancelScheduledValues(t) { ops.push(["cancel", t]); },
      cancelAndHoldAtTime(t) { ops.push(["hold", t]); },
    };
  }
  class MockAudioContext {
    constructor() {
      this.currentTime = 1.0;
      this.sampleRate = 48000;
      this.state = "running";
      this.destination = { kind: "dest" };
    }
    resume() {
      created.resumes++;
      return Promise.resolve().then(() => { this.state = "running"; });
    }
    createGain() {
      const n = {
        kind: "gain", gain: makeParam(1.0), connected: [], disconnected: false,
        connect(dst) { this.connected.push(dst); },
        disconnect() { if (!this.disconnected) { this.disconnected = true; created.disconnected++; } },
      };
      created.gains.push(n);
      return n;
    }
    createBiquadFilter() {
      const n = {
        kind: "biquad", type: "", frequency: makeParam(350), connected: [], disconnected: false,
        connect(dst) { this.connected.push(dst); },
        disconnect() { if (!this.disconnected) { this.disconnected = true; created.disconnected++; } },
      };
      created.filters.push(n);
      return n;
    }
    createDynamicsCompressor() {
      const n = {
        kind: "comp",
        threshold: makeParam(-24), knee: makeParam(30), ratio: makeParam(12),
        attack: makeParam(0.003), release: makeParam(0.25),
        connected: [],
        connect(dst) { this.connected.push(dst); },
      };
      created.comps.push(n);
      return n;
    }
    createOscillator() {
      const n = {
        kind: "osc", type: "sine", frequency: makeParam(440),
        startedAt: null, stoppedAt: null, onended: null, connected: [], disconnected: false,
        connect(dst) { this.connected.push(dst); },
        disconnect() { if (!this.disconnected) { this.disconnected = true; created.disconnected++; } },
        start(t = 0) { this.startedAt = t; },
        stop(t = 0) { this.stoppedAt = t; },
      };
      created.oscs.push(n);
      return n;
    }
  }
  return { MockAudioContext, created };
}

test("WebAudio：完整 ADSR 延音段（启用 release）、Compressor 限幅、防爆音停止与 32 声复音上限", () => {
  const { MockAudioContext, created } = createMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: MockAudioContext };
  try {
    const engine = load();
    engine.setTimbre("organ");
    const ctx = engine.audio();
    assert.equal(created.comps.length, 2, "AUDIO_MASTER 应经过两级 DynamicsCompressorNode（Glue + Brickwall）限幅");
    assert.equal(created.gains[0].connected[0], created.comps[0]);
    assert.equal(created.comps[0].connected[0], created.comps[1]);

    // 长音（2.5s）：验证建节点严格归零 0、延音到 gateEnd，且 Release 自然延伸在 gateEnd 之后并归零后才停振
    const vOrgan = engine.toneAt(60, 0.5, 2.5, 0.9, 440);
    const envGain = created.gains[1]; // [0] 是 AUDIO_MASTER，[1] 是该音符包络增益
    assert.deepEqual(envGain.gain.ops[0], ["set", 0, 1.0], "建节点必须立刻在 now 严格归零 0 防止起音/抢断爆音");
    const setOps = envGain.gain.ops.filter(op => op[0] === "set");
    assert.ok(setOps.length >= 3, "完整 ADSR 应在 now、start 与 sustainEnd 设锚点，保留管风琴延音段");
    const sustainOp = setOps[setOps.length - 1];
    const expOps = envGain.gain.ops.filter(op => op[0] === "exp");
    const finalExp = expOps[expOps.length - 1];
    const finalOp = envGain.gain.ops[envGain.gain.ops.length - 1];
    assert.ok(finalExp[2] > sustainOp[2] + 0.10, "release 必须作为自然尾音延伸在 gateEnd (sustainEnd) 之后");
    assert.equal(finalOp[0], "lin", "release 尾段必须以线性斜坡严格归零");
    assert.equal(finalOp[1], 0, "release 尾段终点增益必须严格为 0.0");
    assert.ok(vOrgan.oscs[0].stoppedAt >= finalOp[2] + 0.025 - 1e-9, "振荡器必须晚于增益归零至少 25ms 才 stop");

    // 抢断未起音的未来音符：零增益瞬停且立即 disconnect，不留 1.0 爆音
    engine.stopVoices(0);
    assert.ok(envGain.disconnected, "未起音未来音符被 stopVoices 后应立即 disconnect");
    assert.equal(created.oscs[0].stoppedAt, 1.0, "未起音未来音符应在 now 瞬停");

    // 抢断已起音音符：使用 cancelAndHoldAtTime 且强制 >= 45ms 抗爆音淡出 + 严格归零后停振
    engine.toneAt(64, 0, 1.0, 0.9, 440);
    ctx.currentTime = 1.2;
    const activeGain = created.gains.find(g => !g.disconnected && g !== created.gains[0] && g.gain.ops.length > 0);
    engine.stopVoices(0);
    assert.ok(activeGain.gain.ops.some(op => op[0] === "hold"), "已起音音符停止应调用 cancelAndHoldAtTime");
    const fadeOp = activeGain.gain.ops[activeGain.gain.ops.length - 1];
    assert.equal(fadeOp[1], 0, "stopVoices 尾段必须严格归零至 0.0");
    assert.ok(fadeOp[2] - 1.2 >= 0.045 - 1e-9, "stopVoices(0) 须强制 >= 45ms 抗爆音斜坡");

    // onended 回调自动 disconnect 整组节点
    const oscStart = created.oscs.length;
    engine.toneAt(67, 0, 0.5, 0.8, 440);
    const noteOsc = created.oscs[oscStart];
    assert.equal(typeof noteOsc.onended, "function");
    noteOsc.onended();
    assert.ok(noteOsc.disconnected, "onended 应自动 disconnect 节点防泄漏");

    // 32 声复音上限：连排 40 声触发旧音窃取
    const beforeDisc = created.disconnected;
    for (let i = 0; i < 40; i++) engine.toneAt(48 + (i % 24), 0, 2.0, 0.8, 440);
    assert.ok(created.disconnected > beforeDisc || created.oscs.some(o => o.stoppedAt && o.stoppedAt < 2.0),
      "超过 32 声复音上限应窃取旧音符");

    // droneOn / droneOff：平滑归零并在归零后 >= 25ms 停振，onended 断开，不依赖 setTimeout
    engine.droneOn(0, 440);
    assert.equal(engine.droneIsOn(), true);
    const droneOsc = created.oscs[created.oscs.length - 4];
    engine.droneOff();
    assert.equal(engine.droneIsOn(), false);
    assert.ok(droneOsc.stoppedAt >= ctx.currentTime + 0.45 + 0.015 + 0.025 - 1e-6,
      "droneOff 应在完整 0.45s 释音 + 归零尾 + 25ms 保护后才按 WebAudio 时钟停振");
    droneOsc.onended();
    assert.ok(droneOsc.disconnected, "droneOff 结束后应 disconnect 全部节点");
  } finally {
    globalThis.window = prevWin;
  }
});

test("WebAudio：playEvents 单次捕获 t0 防量子漂移、1/sqrt(poly) 归一与 suspended 延迟排程", async () => {
  const { MockAudioContext, created } = createMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: MockAudioContext };
  try {
    const engine = load();
    engine.setTimbre("sine"); // 单振荡器，便于按音符索引校验
    const ctx = engine.audio();
    // 1. 同批 4 音和弦共享完全一致的 t0，且峰值乘 1/sqrt(4) = 0.5
    engine.playEvents([
      { midi: 60, at: 0, dur: 0.9, vel: 1 },
      { midi: 64, at: 0, dur: 0.9, vel: 1 },
      { midi: 67, at: 0, dur: 0.9, vel: 1 },
      { midi: 71, at: 0, dur: 0.9, vel: 1 },
    ], 440);
    const chordOscs = created.oscs.slice(-4);
    assert.equal(chordOscs.length, 4);
    assert.ok(chordOscs.every(o => o.startedAt === chordOscs[0].startedAt), "同批和弦音符起音时间必须完全一致");
    const peakOp = created.gains[1].gain.ops.find(op => op[0] === "lin");
    assert.ok(Math.abs(peakOp[1] - engine.TIMBRES.sine.gain * 0.5) < 1e-6, "4 音复音峰值应按 1/sqrt(4) 柔顺归一");

    // 2. suspended 态等待 resume 完成后再基于新 currentTime 排程
    ctx.state = "suspended";
    const beforeCount = created.oscs.length;
    engine.playEvents([{ midi: 62, at: 0, dur: 0.5, vel: 1 }], 440);
    assert.equal(created.oscs.length, beforeCount, "suspended 态下未 resume 前不应提前排音");
    ctx.currentTime = 2.5;
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(created.oscs.length, beforeCount + 1, "resume 后应自动排程");
    assert.ok(Math.abs(created.oscs[beforeCount].startedAt - 2.525) < 1e-6, "resume 后应基于最新 currentTime + 25ms lookahead 排程");
  } finally {
    globalThis.window = prevWin;
  }
});

test("WebAudio：48 音半音阶进行 / 56 音进行台首尾全部保留不被复音上限提前窃取，且连续开关 drone 无 1.0 尖峰", () => {
  const { MockAudioContext, created } = createMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: MockAudioContext };
  try {
    const engine = load();
    engine.setTimbre("sine");
    const ctx = engine.audio();

    // 1. 模拟半音阶 12 级 × 4 音 = 48 音进行（间隔 0.62s、时值 0.4s）：无任何音符应被提前停掉
    const prog48 = [];
    for (let i = 0; i < 12; i++) {
      for (let k = 0; k < 4; k++) {
        prog48.push({ midi: 48 + i + k * 3, at: i * 0.62, dur: 0.4, vel: 0.85 });
      }
    }
    engine.playEvents(prog48, 440);
    const oscs48 = created.oscs.slice(-48);
    assert.equal(oscs48.length, 48);
    assert.ok(oscs48.every(o => !o.disconnected && o.stoppedAt > o.startedAt + 0.35),
      "48 音长进行里开头和弦不得被 MAX_VOICES 提前窃取静音");

    // 2. 模拟 8 格 × 7 音 = 56 音进行台（每格 1.2s）：首尾 56 音全部正常保留
    const deck56 = [];
    for (let s = 0; s < 8; s++) {
      for (let k = 0; k < 7; k++) {
        deck56.push({ midi: 48 + (s * 2) % 12 + k * 3, at: s * 1.2, dur: 1.1, vel: 0.85 });
      }
    }
    engine.playEvents(deck56, 440);
    const oscs56 = created.oscs.slice(-56);
    assert.equal(oscs56.length, 56);
    assert.ok(oscs56.every(o => !o.disconnected && o.stoppedAt > o.startedAt + 1.0),
      "56 音进行台不得因总数 > 32 提前掐断开头槽位");

    // 3. 连续 droneOn() → 立刻 droneOff()（同一音频量子内）：不得写入 1.0 增益尖峰
    const gainIdxBefore = created.gains.length;
    engine.droneOn(0, 440);
    const droneEnvGain = created.gains[gainIdxBefore];
    assert.equal(droneEnvGain.gain.value, 0.0001, "drone 建节点即应将 gain.value 置为 0.0001");
    engine.droneOff();
    assert.ok(droneEnvGain.gain.ops.some(op => op[0] === "hold"), "droneOff 应调用 cancelAndHoldAtTime");
    assert.ok(droneEnvGain.gain.ops.every(op => !(op[0] === "set" && op[1] > 0.1)),
      "droneOn→droneOff 绝不能向时间线回写 1.0 尖峰");
  } finally {
    globalThis.window = prevWin;
  }
});

/* 音符别拖太长：跑音阶时相邻音要能听出「一颗一颗」，
   0.34 秒 + 0.23 秒的间隔是用户认可的「最开始那种短」。
   改这些默认值会直接影响听感，所以钉在这里。 */
test("播放计划的默认时值够短（音阶 0.34 秒、末音 0.62 秒、和弦 0.95 秒）", () => {
  const t = ML.TONICS[0];
  const sc = ML.planScale(ML.MODES[0], t, {});
  for (const e of sc.slice(0, -1)) assert.ok(e.dur <= 0.4, "音阶单音时值 " + e.dur);
  assert.ok(sc[sc.length - 1].dur <= 0.7, "末音时值 " + sc[sc.length - 1].dur);
  assert.ok(sc[1].at - sc[0].at <= 0.3, "相邻音间隔 " + (sc[1].at - sc[0].at));
  const ch = ML.planChord(0, [0, 4, 7, 11], {});
  for (const e of ch) assert.ok(e.dur <= 1.0, "和弦时值 " + e.dur);
});

test("音色表扩展：10 档主音色含 analog/fm_ep/strings/lead + 旧 ID 兼容 + 全局音量静音与速度亮度映射", () => {
  const { MockAudioContext, created } = createMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: MockAudioContext };
  try {
    const engine = load();
    assert.equal(engine.getTimbre(), "grand", "v2.1 默认音色应为音乐会三角钢琴 grand");
    const allIds = ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine", "piano", "tri"];
    for (const id of allIds) {
      assert.ok(engine.TIMBRES[id], `应包含音色 ${id}`);
      engine.setTimbre(id);
      assert.equal(engine.getTimbre(), id);
    }
    engine.setTimbre("unknown_timbre");
    assert.equal(engine.getTimbre(), "grand", "非法音色 ID 应回退到默认 grand");

    // 全局主音量（0..150）与静音控制
    engine.audio();
    assert.equal(engine.getMasterVolume(), 100);
    assert.equal(engine.isMuted(), false);
    assert.ok(created.gains[0].gain.value >= 2.0, "默认主增益应显著提升标称响度");
    assert.equal(engine.setMasterVolume(150), 150);
    assert.equal(engine.setMasterVolume(999), 150, "音量上限应钳制为 150");
    assert.equal(engine.setMasterVolume(-20), 0, "音量下限应钳制为 0");
    assert.equal(created.gains[0].gain.value, 0);
    assert.equal(engine.setMasterVolume(100), 100);
    assert.equal(engine.setMuted(true), true);
    assert.equal(engine.isMuted(), true);
    assert.equal(created.gains[0].gain.value, 0, "静音时主增益必须为 0");
    assert.equal(engine.setMuted(false), false);
    assert.ok(created.gains[0].gain.value >= 2.0, "取消静音应恢复音量");

    // 无 ConvolverNode 环境下混响设置仍安全裁剪到 [0, 0.6] 且零报错
    assert.equal(engine.setReverbMix(-0.5), 0);
    assert.equal(engine.setReverbMix(1.2), 0.6);
    assert.equal(engine.setReverbMix(0.3), 0.3);
    assert.equal(engine.getReverbMix(), 0.3);

    // 音乐会三角钢琴 grand：力度越大，低通滤波起始截止频率越高
    engine.setTimbre("grand");
    engine.toneAt(60, 0, 0.6, 0.25, 440);
    const softFilter = created.filters[created.filters.length - 1];
    engine.toneAt(60, 0, 0.6, 1.0, 440);
    const loudFilter = created.filters[created.filters.length - 1];
    assert.ok(loudFilter.frequency.value > softFilter.frequency.value,
      "grand 强击低通截止频率应显著高于弱击");
  } finally {
    globalThis.window = prevWin;
  }
});

test("手动可调 Attack / Release：范围钳制、全 8 音色延伸 Release 与归零后延迟 >= 25ms 停振", () => {
  const { MockAudioContext } = createMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: MockAudioContext };
  try {
    const engine = load();
    // 默认值与边界钳制
    assert.equal(engine.getEnvAttack(), 15);
    assert.equal(engine.getEnvRelease(), 320);
    assert.equal(engine.setEnvAttack(1), 5, "Attack 下限应钳制为 5ms");
    assert.equal(engine.setEnvAttack(999), 250, "Attack 上限应钳制为 250ms");
    assert.equal(engine.setEnvAttack("bad"), 250, "非法 Attack 应保持原值");
    assert.equal(engine.setEnvAttack(15), 15);

    assert.equal(engine.setEnvRelease(10), 60, "Release 下限应钳制为 60ms");
    assert.equal(engine.setEnvRelease(5000), 2000, "Release 上限应钳制为 2000ms");
    assert.equal(engine.setEnvRelease(NaN), 2000, "非法 Release 应保持原值");
    assert.equal(engine.setEnvRelease(320), 320);

    // 全部 12 种音色（10 档主音色 + 2 档兼容 ID）：toneAt 严格从 0 起步，Release 延伸在 gateEnd 之后，并归零后 >= 25ms 才 stop
    for (const id of ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine", "piano", "tri"]) {
      engine.setTimbre(id);
      const v = engine.toneAt(60, 0, 0.34, 0.9, 440);
      assert.ok(v, `${id} 应正常创建声部`);
      const ops = v.g.gain.ops;
      assert.equal(ops[0][0], "set");
      assert.equal(ops[0][1], 0, `${id} 增益起点必须严格为 0`);
      const lastOp = ops[ops.length - 1];
      assert.equal(lastOp[0], "lin", `${id} 必须包含末尾线性归零斜坡`);
      assert.equal(lastOp[1], 0, `${id} 末尾线性斜坡目标必须为 0.0`);
      assert.ok(v.relEnd > v.gateEnd + 0.05, `${id} Release 必须延伸在 gateEnd (t + dur) 之后`);
      assert.ok(v.oscs.every(o => o.stoppedAt >= lastOp[2] + 0.025 - 1e-9),
        `${id} 所有振荡器必须晚于增益归零 >= 25ms 才 stop`);
    }

    // 调整 Attack / Release 数值后，包络起音与释音时长实时跟随变化
    engine.setTimbre("grand");
    engine.setEnvAttack(80);
    engine.setEnvRelease(1000);
    const vLong = engine.toneAt(60, 0, 0.4, 0.9, 440);
    const firstLin = vLong.g.gain.ops.find(op => op[0] === "lin");
    assert.ok(Math.abs((firstLin[2] - vLong.start) - 0.080) < 1e-6, "设置 Attack 80ms 应精确延长起音时间");
    assert.ok((vLong.relEnd - vLong.gateEnd) > 0.9, "设置 Release 1000ms 应显著延长尾音释音");
  } finally {
    globalThis.window = prevWin;
  }
});

test("母带级软限幅曲线 buildSoftLimiterCurve：零直流、奇对称、线性区零染色、单调与 C2 连续天花板", () => {
  const n = 8193;
  const headScale = 4.0;
  const knee = 0.72;
  const ceiling = 0.94;
  const curve = ML.buildSoftLimiterCurve(n, headScale, knee, ceiling);
  assert.equal(curve.length, n);
  assert.ok(curve instanceof Float32Array);

  // 偶数点数自动归一化为奇数保证精确中心点
  assert.equal(ML.buildSoftLimiterCurve(8192).length, 8193);

  // 中心精确 0（零直流偏置）
  const mid = (n - 1) / 2;
  assert.equal(curve[mid], 0, "中心点必须精确为 0，零直流偏置");

  // 严格奇对称、单调不减、|x|<=0.72 精确线性
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(curve[i] + curve[n - 1 - i]) < 1e-6, `索引 ${i} 应严格奇对称`);
    if (i > 0) assert.ok(curve[i] >= curve[i - 1], `索引 ${i} 必须单调不减`);
    const s = (2 * i) / (n - 1) - 1;
    const x = s * headScale;
    if (Math.abs(x) <= knee) {
      assert.ok(Math.abs(curve[i] - x) < 1e-6, `线性区 x=${x} 误差必须 < 1e-6`);
    }
  }

  // Knee 处一阶导（=1）与二阶导（=0）C2 连续无突变
  const dx = (2 * headScale) / (n - 1);
  const kneeIdx = Math.round(((knee / headScale) + 1) * (n - 1) / 2);
  const d1Left = (curve[kneeIdx] - curve[kneeIdx - 1]) / dx;
  const d1Right = (curve[kneeIdx + 1] - curve[kneeIdx]) / dx;
  assert.ok(Math.abs(d1Left - 1) < 1e-3 && Math.abs(d1Right - 1) < 1e-3,
    `Knee 处左右一阶导应连续接近 1（实测 ${d1Left}, ${d1Right}）`);
  const d2AtKnee = (d1Right - d1Left) / dx;
  assert.ok(Math.abs(d2AtKnee) < 0.1, `Knee 处二阶导应平滑趋近 0 无尖角（实测 ${d2AtKnee}）`);

  // |x| = 4.0 渐近天花板严格 <= 0.941 < 1.0
  assert.ok(curve[n - 1] > 0.939 && curve[n - 1] <= 0.941 && curve[n - 1] < 1.0,
    `满量程 +12dBFS 输入输出必须严格收敛于天花板 <= 0.941（实测 ${curve[n - 1]}）`);
  assert.ok(curve[0] < -0.939 && curve[0] >= -0.941 && curve[0] > -1.0);
});

test("主总线三级平滑母带链拓扑：Glue -> Brickwall -> PreGain(0.25) -> WaveShaper(4x) -> destination 及 closed 重置", () => {
  const { MockAudioContext, created } = createMockAudioEnv();
  created.shapers = [];
  created.convolvers = [];
  class MasteringMockAudioContext extends MockAudioContext {
    createBuffer(channels, length, sampleRate) {
      const ch = Array.from({ length: channels }, () => new Float32Array(length));
      return { numberOfChannels: channels, length, sampleRate, getChannelData: i => ch[i] };
    }
    createConvolver() {
      const n = { kind: "convolver", buffer: null, connected: [], connect(dst) { this.connected.push(dst); } };
      created.convolvers.push(n);
      return n;
    }
    createWaveShaper() {
      const n = { kind: "shaper", curve: null, oversample: "none", connected: [], connect(dst) { this.connected.push(dst); } };
      created.shapers.push(n);
      return n;
    }
  }

  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: MasteringMockAudioContext };
  try {
    const engine = load();
    const ctx1 = engine.audio();

    // 2 级 DynamicsCompressorNode 参数与串接校验
    assert.equal(created.comps.length, 2, "应创建 2 级 DynamicsCompressorNode");
    const glue = created.comps[0];
    const brick = created.comps[1];
    assert.equal(glue.threshold.value, -14);
    assert.equal(glue.knee.value, 24);
    assert.equal(glue.ratio.value, 3.5);
    assert.equal(glue.attack.value, 0.012);
    assert.equal(glue.release.value, 0.24);

    assert.equal(brick.threshold.value, -2.5);
    assert.equal(brick.knee.value, 10);
    assert.equal(brick.ratio.value, 20);
    assert.equal(brick.attack.value, 0.003);
    assert.equal(brick.release.value, 0.18);

    // Stage 3：PreGain(0.25) -> WaveShaper(8193, 4x) -> destination
    assert.equal(created.shapers.length, 1, "应创建 1 级 4x 过采样软限幅 WaveShaperNode");
    const shaper = created.shapers[0];
    assert.equal(shaper.oversample, "4x");
    assert.equal(shaper.curve.length, 8193);
    const preGain = created.gains.find(g => g.connected.includes(shaper));
    assert.ok(preGain, "应存在前级衰减增益节点连至 WaveShaper");
    assert.equal(preGain.gain.value, 0.25, "前级增益必须为 1/4.0 = 0.25");

    // 完整拓扑连通性：AUDIO_MASTER -> dry/wet -> Glue -> Brickwall -> PreGain -> WaveShaper -> destination
    const master = created.gains[0];
    const dry = created.gains[1];
    const wet = created.gains[2];
    assert.ok(master.connected.includes(dry));
    assert.ok(master.connected.includes(created.convolvers[0]));
    assert.ok(dry.connected.includes(glue));
    assert.ok(wet.connected.includes(glue));
    assert.ok(glue.connected.includes(brick));
    assert.ok(brick.connected.includes(preGain));
    assert.ok(preGain.connected.includes(shaper));
    assert.ok(shaper.connected.includes(ctx1.destination));

    // closed 状态后再次调用 audio() 干净重置并重建整条三级母带链
    ctx1.state = "closed";
    const ctx2 = engine.audio();
    assert.notEqual(ctx2, ctx1);
    assert.equal(created.comps.length, 4, "closed 重建后应生成新的两级压缩器");
    assert.equal(created.shapers.length, 2, "closed 重建后应生成新的 WaveShaper");
    assert.ok(created.shapers[1].connected.includes(ctx2.destination));
  } finally {
    globalThis.window = prevWin;
  }
});
