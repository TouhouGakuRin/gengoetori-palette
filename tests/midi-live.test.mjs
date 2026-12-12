/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// 实时复音弹奏引擎、立体声卷积混响、25ms Lookahead 节拍器与双向 WebMIDI 桥接测试
// 跑法：node tests/midi-live.test.mjs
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
  "08-core-rhythm.js",
  "10-audio-engine.js",
  "11-webmidi-bridge.js",
];

function loadRuntime() {
  const stateStub = { voicing: "7", inv: 0, spread: "close", oct: 0, a4: 440 };
  const code = FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n");
  const factory = new Function(
    "state",
    code +
      "\nreturn {METERS,meterOf,TIMBRES,setTimbre,getTimbre,setEnvAttack,getEnvAttack,setEnvRelease,getEnvRelease," +
      "setReverbMix,getReverbMix,audio,toneAt,stopVoices," +
      "liveNoteOn,liveNoteOff,setSustainPedal,getSustainPedal,setPitchBend,getPitchBend," +
      "allLiveNotesOff,getActiveLiveMidis,playMetronomeClick,meterSpecForPlayer," +
      "createLookaheadPlayer,WebMidiBridge};"
  );
  return factory(stateStub);
}

function createRichMockAudioEnv(opts = {}) {
  const created = {
    oscs: [],
    gains: [],
    filters: [],
    comps: [],
    convolvers: [],
    buffers: [],
    bufSources: [],
    disconnected: 0,
  };

  function makeParam(init) {
    const ops = [];
    return {
      value: init,
      ops,
      setValueAtTime(v, t) { this.value = v; ops.push(["set", v, t]); },
      setTargetAtTime(v, t, tc) { this.value = v; ops.push(["target", v, t, tc]); },
      linearRampToValueAtTime(v, t) { ops.push(["lin", v, t]); },
      exponentialRampToValueAtTime(v, t) {
        if (!(v > 0)) throw new RangeError("exp ramp target must be > 0");
        ops.push(["exp", v, t]);
      },
      cancelScheduledValues(t) { ops.push(["cancel", t]); },
      cancelAndHoldAtTime(t) { ops.push(["hold", t]); },
    };
  }

  class RichMockAudioContext {
    constructor() {
      this.currentTime = 1.0;
      this.sampleRate = 48000;
      this.state = "running";
      this.destination = { kind: "dest" };
    }
    resume() {
      return Promise.resolve().then(() => { this.state = "running"; });
    }
    createGain() {
      const n = {
        kind: "gain",
        gain: makeParam(1.0),
        connected: [],
        disconnected: false,
        connect(dst) { this.connected.push(dst); },
        disconnect() { if (!this.disconnected) { this.disconnected = true; created.disconnected++; } },
      };
      created.gains.push(n);
      return n;
    }
    createBiquadFilter() {
      const n = {
        kind: "biquad",
        type: "",
        frequency: makeParam(350),
        Q: makeParam(1),
        connected: [],
        disconnected: false,
        connect(dst) { this.connected.push(dst); },
        disconnect() { if (!this.disconnected) { this.disconnected = true; created.disconnected++; } },
      };
      created.filters.push(n);
      return n;
    }
    createDynamicsCompressor() {
      const n = {
        kind: "comp",
        threshold: makeParam(-24),
        knee: makeParam(30),
        ratio: makeParam(12),
        attack: makeParam(0.003),
        release: makeParam(0.25),
        connected: [],
        connect(dst) { this.connected.push(dst); },
      };
      created.comps.push(n);
      return n;
    }
    createOscillator() {
      const n = {
        kind: "osc",
        type: "sine",
        frequency: makeParam(440),
        startedAt: null,
        stoppedAt: null,
        onended: null,
        connected: [],
        disconnected: false,
        connect(dst) { this.connected.push(dst); },
        disconnect() { if (!this.disconnected) { this.disconnected = true; created.disconnected++; } },
        start(t = 0) { this.startedAt = t; },
        stop(t = 0) { this.stoppedAt = t; },
      };
      if (!opts.noDetune) n.detune = makeParam(0);
      created.oscs.push(n);
      return n;
    }
    createBuffer(channels, length, sampleRate) {
      const chData = [];
      for (let c = 0; c < channels; c++) chData.push(new Float32Array(length));
      const buf = {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData(c) { return chData[c]; },
      };
      created.buffers.push(buf);
      return buf;
    }
    createBufferSource() {
      const n = {
        kind: "bufsrc",
        buffer: null,
        startedAt: null,
        stoppedAt: null,
        connected: [],
        disconnected: false,
        connect(dst) { this.connected.push(dst); },
        disconnect() { if (!this.disconnected) { this.disconnected = true; created.disconnected++; } },
        start(t = 0) { this.startedAt = t; },
        stop(t = 0) { this.stoppedAt = t; },
      };
      created.bufSources.push(n);
      return n;
    }
    createConvolver() {
      const n = {
        kind: "convolver",
        buffer: null,
        connected: [],
        disconnected: false,
        connect(dst) { this.connected.push(dst); },
        disconnect() { if (!this.disconnected) { this.disconnected = true; created.disconnected++; } },
      };
      created.convolvers.push(n);
      return n;
    }
  }

  if (opts.noConvolver) {
    RichMockAudioContext.prototype.createConvolver = undefined;
  }

  return { RichMockAudioContext, created };
}

function createMockMidiEnv() {
  const inputs = new Map();
  const outputs = new Map();
  const sent = [];

  function addInput(id, name) {
    const port = {
      id,
      name,
      manufacturer: "MockCorp",
      state: "connected",
      connection: "open",
      onmidimessage: null,
      emit(bytes, timeStamp = 100) {
        if (typeof this.onmidimessage === "function") {
          this.onmidimessage({ data: new Uint8Array(bytes), timeStamp });
        }
      },
    };
    inputs.set(id, port);
    return port;
  }

  function addOutput(id, name) {
    const port = {
      id,
      name,
      manufacturer: "MockCorp",
      state: "connected",
      connection: "open",
      send(bytes, timestamp) {
        sent.push({ id, bytes: Array.from(bytes), timestamp });
      },
    };
    outputs.set(id, port);
    return port;
  }

  const access = {
    inputs,
    outputs,
    onstatechange: null,
    triggerStateChange(port) {
      if (typeof this.onstatechange === "function") {
        this.onstatechange({ port });
      }
    },
  };

  const nav = {
    requestMIDIAccess() {
      return Promise.resolve(access);
    },
  };

  return { nav, access, inputs, outputs, sent, addInput, addOutput };
}

/* ---------- 1. 立体声卷积混响与新音色 ---------- */

test("混响与音色：程序生成立体声脉冲响应 ConvolverNode、湿干总线与 setReverbMix 切换", () => {
  const { RichMockAudioContext, created } = createRichMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: RichMockAudioContext };
  try {
    const rt = loadRuntime();
    rt.audio();
    assert.equal(created.convolvers.length, 1, "支持 ConvolverNode 时应创建房间混响节点");
    const ir = created.convolvers[0].buffer;
    assert.ok(ir, "ConvolverNode 应挂载程序生成的立体声脉冲响应");
    assert.equal(ir.numberOfChannels, 2, "脉冲响应必须为双声道立体声");
    assert.ok(ir.length > 24000, "脉冲响应时长应充足");

    const chL = ir.getChannelData(0);
    const chR = ir.getChannelData(1);
    let diffCount = 0;
    let energy = 0;
    for (let i = 0; i < Math.min(4000, ir.length); i++) {
      energy += Math.abs(chL[i]);
      if (Math.abs(chL[i] - chR[i]) > 1e-6) diffCount++;
    }
    assert.ok(energy > 1, "脉冲响应应有有效衰减能量");
    assert.ok(diffCount > 100, "左右声道脉冲响应应去相关形成立体声场");

    // 湿干总线拓扑：AUDIO_MASTER -> dry & convolver -> wet -> comp
    const master = created.gains[0];
    const dry = created.gains[1];
    const wet = created.gains[2];
    assert.ok(master.connected.includes(dry), "主总线应连接干声支路");
    assert.ok(master.connected.includes(created.convolvers[0]), "主总线应连接混响支路");
    assert.ok(created.convolvers[0].connected.includes(wet), "混响节点应连接湿声增益");
    assert.ok(dry.connected.includes(created.comps[0]), "干声应汇入主限幅器");
    assert.ok(wet.connected.includes(created.comps[0]), "湿声应汇入主限幅器");

    // 切换混响干湿比（0..0.6 限幅）
    assert.equal(rt.setReverbMix(0), 0);
    assert.equal(wet.gain.value, 0);
    assert.equal(dry.gain.value, 1);

    assert.equal(rt.setReverbMix(0.5), 0.5);
    assert.equal(rt.getReverbMix(), 0.5);
    assert.equal(wet.gain.value, 0.5);
    assert.ok(dry.gain.value < 1 && dry.gain.value > 0.7);

    assert.equal(rt.setReverbMix(0.95), 0.6, "超过 0.6 应裁剪至 0.6");
    assert.equal(rt.setReverbMix(-0.3), 0, "负值应裁剪至 0");

    // 音乐会三角钢琴 grand：击弦瞬态噪声 + 速度映射低通 + 滤波衰减
    rt.setTimbre("grand");
    const v = rt.liveNoteOn(60, 0.95);
    assert.ok(v, "grand 实时起音应返回声部");
    assert.ok(created.bufSources.length >= 1, "grand 应生成击弦瞬态噪声源");
    assert.ok(v.filt.frequency.ops.some(op => op[0] === "exp"), "grand 低通应带自然高频衰减扫频");
    assert.ok(v.oscs.length >= 6, "grand 应包含非谐性泛音列");
  } finally {
    globalThis.window = prevWin;
  }
});

/* ---------- 2. 实时复音弹奏、制音器踏板、同音重击、弯音与 32 声上限 ---------- */

test("实时弹奏：liveNoteOn/Off、踩踏板延音保持、抬踏板仅释放松开的键、同音重击切尾与弯音", () => {
  const { RichMockAudioContext, created } = createRichMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: RichMockAudioContext };
  try {
    const rt = loadRuntime();
    rt.setTimbre("grand");
    const ctx = rt.audio();

    // 1. 踩下延音踏板并弹下 C4(60) 与 E4(64)
    assert.equal(rt.setSustainPedal(true), true);
    assert.equal(rt.getSustainPedal(), true);
    const v60 = rt.liveNoteOn(60, 0.8);
    const v64 = rt.liveNoteOn(64, 0.9);
    assert.deepEqual(rt.getActiveLiveMidis(), [60, 64]);
    assert.deepEqual(v60.g.gain.ops[0], ["set", 0, 1.0], "实时声部建节点必须从 0 起步防相位归零爆音");

    // grand 击弦瞬态噪声源 onended 只能断开噪声自身子链，绝不得提前清理主声部
    assert.ok(v60.extraSources && v60.extraSources.length === 1);
    assert.equal(typeof v60.extraSources[0].onended, "function");
    v60.extraSources[0].onended();
    assert.equal(v60.cleaned, false, "noiseSrc.onended 绝不可提前清理主声部");
    assert.equal(v60.oscs[0].disconnected, false, "noiseSrc.onended 绝不可断开主振荡器");

    // 2. 踩住踏板时松开 C4，继续按住 E4：两者都应继续发声
    ctx.currentTime = 1.3;
    rt.liveNoteOff(60);
    assert.deepEqual(rt.getActiveLiveMidis(), [60, 64], "延音踏板踩下时松键必须保持发声");
    assert.equal(v60.oscs[0].stoppedAt, null, "被踏板维持的声部不得被提前停振");
    assert.equal(v60.sustained, true);

    // 3. 抬起踏板：C4 采用连续 setTargetAtTime + 归零线性尾平滑释放，并在归零后 >= 25ms 才 stop
    ctx.currentTime = 1.6;
    assert.equal(rt.setSustainPedal(false), false);
    assert.deepEqual(rt.getActiveLiveMidis(), [64], "抬踏板应只释放已松开的键，保留手指按住的 E4");
    assert.ok(v60.g.gain.ops.some(op => op[0] === "target" && op[1] === 0),
      "Chromium 环境释放应使用无跳变 setTargetAtTime(0, now, tau)");
    const v60LastOp = v60.g.gain.ops[v60.g.gain.ops.length - 1];
    assert.equal(v60LastOp[0], "lin");
    assert.equal(v60LastOp[1], 0, "C4 抬踏板释放尾段必须严格归零至 0.0");
    assert.ok(v60.oscs[0].stoppedAt >= v60LastOp[2] + 0.025 - 1e-9, "C4 振荡器必须晚于归零 >= 25ms 才 stop");
    assert.ok(v60.oscs[0].stoppedAt > 1.6 + 0.30, "grand 抬踏板应具备自然乐器 Release 尾音时长");
    assert.equal(v64.oscs[0].stoppedAt, null, "手指仍按住的 E4 不应被抬踏板中断");

    // onended 断开 C4 的全部节点（含击弦瞬态节点）
    v60.oscs[0].onended();
    assert.ok(v60.oscs.every(o => o.disconnected), "onended 应断开全部振荡器");
    assert.ok(v60.g.disconnected && v60.filt.disconnected, "onended 应断开滤波与包络增益");
    assert.ok(v60.extraNodes.every(n => n.disconnected), "onended 应断开瞬态噪声链路");

    // 4. 同音重击 E4(64)：先柔和切尾旧声部，再启动新声部
    ctx.currentTime = 1.8;
    const v64New = rt.liveNoteOn(64, 0.85);
    assert.notEqual(v64New, v64);
    assert.ok(v64.oscs[0].stoppedAt > 1.8 + 0.08, "同音重击旧声部应平滑切尾并在归零后停振");
    assert.ok(v64.g.gain.ops.some(op => op[0] === "hold"), "同音重击切尾应锁存当前采样点防爆音");
    assert.deepEqual(rt.getActiveLiveMidis(), [64]);

    // 5. 弯音：实时调整所有活跃声部 detune，并自动作用于新起音
    ctx.currentTime = 2.0;
    assert.equal(rt.setPitchBend(1.5), 1.5);
    assert.equal(rt.getPitchBend(), 1.5);
    assert.ok(v64New.oscs.every(o => o.detune.value === 150), "弯音 +1.5 半音应实时设置 150 cents detune");

    const v67 = rt.liveNoteOn(67, 0.8);
    assert.ok(v67.oscs.every(o => o.detune.value === 150), "新起音应立即继承当前弯音偏移");
    rt.setPitchBend(0);
    assert.ok(v67.oscs.every(o => o.detune.value === 0), "弯音归零应实时恢复 0 cents");

    // 6. allLiveNotesOff 全部平滑关音并清空活跃列表
    rt.setSustainPedal(true);
    rt.liveNoteOff(64);
    rt.allLiveNotesOff();
    assert.deepEqual(rt.getActiveLiveMidis(), []);
    assert.equal(rt.getSustainPedal(), false);
    assert.ok(v67.oscs[0].stoppedAt > 2.0);
  } finally {
    globalThis.window = prevWin;
  }
});

test("实时弹奏：32 声复音窃取与无 detune 环境的频率回退", () => {
  const { RichMockAudioContext } = createRichMockAudioEnv({ noDetune: true });
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: RichMockAudioContext };
  try {
    const rt = loadRuntime();
    rt.setTimbre("sine");
    const ctx = rt.audio();

    // 连按 38 个不同 MIDI 音符：活跃声部不得超过 32，且被窃取旧声部平滑淡出而非瞬时硬断开
    const voices = [];
    for (let i = 0; i < 38; i++) {
      ctx.currentTime = 1.0 + i * 0.01;
      voices.push(rt.liveNoteOn(36 + i, 0.8));
    }
    assert.ok(rt.getActiveLiveMidis().length <= 32, "实时复音上限应严格不超过 32 声");
    assert.equal(voices[0].releasing, true, "最早的声部应进入平滑淡出窃取态而非硬切");
    assert.ok(voices[0].oscs[0].stoppedAt > 1.32 + 0.045, "被窃取声部应完成抗爆音淡出再停振");
    voices[0].oscs[0].onended();
    assert.equal(voices[0].cleaned, true, "被窃取声部在 onended 后应断开全部节点");

    // 快速 10 音琶音连弹连松：尾音绝不得在第 5 音释放中途被硬断开
    rt.allLiveNotesOff();
    const arpVoices = [];
    for (let i = 0; i < 10; i++) {
      ctx.currentTime = 2.0 + i * 0.04;
      const v = rt.liveNoteOn(60 + i, 0.8);
      if (i === 5) {
        assert.equal(arpVoices[0].v.cleaned, false, "第 5 音触发时第 1 音仍在自然 Release 中，绝不得被提前硬断开");
      }
      ctx.currentTime = 2.0 + i * 0.04 + 0.02;
      const offTime = ctx.currentTime;
      rt.liveNoteOff(60 + i);
      arpVoices.push({ v, offTime });
    }
    assert.ok(arpVoices.every(({ v, offTime }) => v.oscs[0].stoppedAt >= offTime + 0.20 + 0.015 + 0.025 - 1e-6),
      "10 音快速琶音尾音必须全部保留完整自然 Release 并在归零后 >= 25ms 停振");

    // 手动调节 Release / Attack 在实时弹奏中生效
    rt.setEnvAttack(60);
    rt.setEnvRelease(900);
    ctx.currentTime = 3.0;
    const vCustom = rt.liveNoteOn(60, 0.85);
    const vCustomAtt = vCustom.g.gain.ops.find(op => op[0] === "lin");
    assert.ok(Math.abs((vCustomAtt[2] - vCustom.start) - 0.060) < 1e-6, "liveNoteOn 应按 setEnvAttack(60) 起音");
    ctx.currentTime = 3.2;
    rt.liveNoteOff(60);
    const vCustomZero = vCustom.g.gain.ops[vCustom.g.gain.ops.length - 1];
    assert.equal(vCustomZero[1], 0);
    assert.ok(vCustomZero[2] - 3.2 > 0.55, "liveNoteOff 应按 setEnvRelease(900) 延展释音");
    assert.ok(vCustom.oscs[0].stoppedAt >= vCustomZero[2] + 0.025 - 1e-9, "liveNoteOff 应晚于归零 >= 25ms 才停振");

    // 无 detune 属性时弯音自动回退改 frequency
    rt.setEnvAttack(15);
    rt.setEnvRelease(320);
    const vBend = rt.liveNoteOn(64, 0.8);
    const baseFreq = vBend.oscs[0].frequency.value;
    rt.setPitchBend(2);
    const expected = baseFreq * Math.pow(2, 2 / 12);
    assert.ok(Math.abs(vBend.oscs[0].frequency.value - expected) < 1e-6,
      "缺少 detune 时弯音应平滑回退至 frequency 调整");
    rt.allLiveNotesOff();
  } finally {
    globalThis.window = prevWin;
  }
});

/* ---------- 3. 25ms Lookahead 节拍调度器与 7 种拍号节拍器 ---------- */

test("节拍器与拍号重音：支持 4/4, 3/4, 2/4, 6/8, 12/8, 5/4, 7/8 强弱拍重音与零削波点击", () => {
  const { RichMockAudioContext, created } = createRichMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: RichMockAudioContext };
  try {
    const rt = loadRuntime();
    const expectedAccents = {
      "4/4":  [2, 0, 1, 0],
      "3/4":  [2, 0, 0],
      "2/4":  [2, 0],
      "6/8":  [2, 0, 0, 1, 0, 0],
      "12/8": [2, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0],
      "5/4":  [2, 0, 0, 1, 0],
      "7/8":  [2, 0, 1, 0, 1, 0, 0],
    };
    for (const [id, want] of Object.entries(expectedAccents)) {
      const specById = rt.meterSpecForPlayer(id);
      const specByObj = rt.meterSpecForPlayer(rt.meterOf(id));
      assert.deepEqual(specById.accents, want, `${id} 拍号字符串重音分布应正确`);
      assert.deepEqual(specByObj.accents, want, `${id} 传入 meterOf(${id}) 对象重音分布应与字符串完全一致`);
      assert.equal(specByObj.barLen, specById.barLen, `${id} 小节长度应一致`);
    }
    // 自定义拍号：四分拍单位 groups 自动按 clickUnit 换算
    const custom98 = rt.meterSpecForPlayer({ id: "9/8", num: 9, den: 8, groups: [1.5, 1.5, 1.5] });
    assert.deepEqual(custom98.accents, [2, 0, 0, 1, 0, 0, 1, 0, 0], "自定义 9/8 拍号四分拍 groups 应换算为 3+3+3");

    const strong = rt.playMetronomeClick(1.2, 2);
    const sub = rt.playMetronomeClick(1.5, 1);
    const weak = rt.playMetronomeClick(1.8, 0);
    assert.ok(strong.freq > sub.freq && sub.freq > weak.freq, "强拍 > 次强拍 > 弱拍 频率区分清晰");
    assert.ok(weak.stopAt >= weak.zeroEnd + 0.025 - 1e-9, "节拍器脉冲必须严格归零后再延迟 >= 25ms 停振");

    const clickOsc = created.oscs[created.oscs.length - 1];
    assert.equal(typeof clickOsc.onended, "function");
    clickOsc.onended();
    assert.ok(clickOsc.disconnected, "节拍器脉冲结束后应断开节点");
  } finally {
    globalThis.window = prevWin;
  }
});

test("Lookahead 调度器：暂停/续播、播放中实时改 BPM、节拍器联动、无缝循环与 onEnd", () => {
  const { RichMockAudioContext } = createRichMockAudioEnv();
  const prevWin = globalThis.window;
  globalThis.window = { AudioContext: RichMockAudioContext };
  try {
    const rt = loadRuntime();
    rt.setTimbre("sine");
    const ctx = rt.audio();

    // 1. 测试暂停 / 续播 / 改 BPM / 非循环 onEnd
    const steps = [];
    const beats = [];
    let ended = 0;
    const player = rt.createLookaheadPlayer({
      events: [
        { midis: [60, 64], at: 0, dur: 1, vel: 0.9, step: 0 },
        { midi: 62, at: 1, dur: 1, vel: 0.85, step: 1 },
        { midi: 64, at: 2, dur: 1, vel: 0.85, step: 2 },
        { midi: 67, at: 3, dur: 1, vel: 0.9, step: 3 },
      ],
      bpm: 120, // 0.5s / beat
      meter: "4/4",
      loop: false,
      metronome: true,
      onStep: info => steps.push(info),
      onBeat: info => beats.push(info),
      onEnd: () => { ended++; },
    });

    assert.equal(player.isPlaying(), false);
    assert.equal(player.isPaused(), false);

    // start() 在 t=1.0 -> anchorTime=1.02，立即排程 120ms 视窗内第 0 拍
    player.start();
    assert.equal(player.isPlaying(), true);
    assert.equal(steps.length, 1);
    assert.equal(steps[0].step, 0);
    assert.equal(beats[0].accent, 2, "第 1 拍应为强拍");

    // 推进到第 1 拍并暂停
    ctx.currentTime = 1.55;
    player._tick();
    assert.equal(steps.length, 2);
    assert.equal(steps[1].step, 1);

    player.pause();
    assert.equal(player.isPlaying(), false);
    assert.equal(player.isPaused(), true);
    const pausedStepCount = steps.length;

    // 暂停期间时间流逝不应排程新音
    ctx.currentTime = 2.5;
    player._tick();
    assert.equal(steps.length, pausedStepCount, "暂停期间不得继续排程");

    // 续播并实时改 BPM 为 240（0.25s / beat）
    player.resume();
    assert.equal(player.isPlaying(), true);
    assert.equal(player.isPaused(), false);
    assert.equal(player.setBpm(240), 240);

    // 推进覆盖剩余第 2、3 拍（240 BPM 下每拍 0.25s）
    ctx.currentTime = 2.80;
    player._tick();
    ctx.currentTime = 3.05;
    player._tick();
    ctx.currentTime = 3.45;
    player._tick();

    assert.deepEqual(steps.map(s => s.step), [0, 1, 2, 3], "暂停续播后步骤应连续不重复不丢失");
    assert.equal(ended, 1, "非循环播放结束应触发一次 onEnd");
    assert.equal(player.isPlaying(), false);
    player.stop();

    // 2. 测试无缝循环与 7/8 拍号节拍器
    const loopSteps = [];
    const loopBeats = [];
    ctx.currentTime = 5.0;
    const looper = rt.createLookaheadPlayer({
      events: [
        { midi: 60, at: 0, dur: 1.5, step: 0 },
        { midi: 67, at: 2.0, dur: 1.5, step: 1 },
      ],
      bpm: 120,
      meter: "7/8", // barLen = 3.5 拍
      loop: true,
      metronome: true,
      onStep: info => loopSteps.push(info),
      onBeat: info => loopBeats.push(info),
    });

    looper.start();
    // 推进超过 1 个 7/8 小节（3.5 拍 = 1.75s）进入第 2 轮循环
    for (let dt = 0.1; dt <= 2.2; dt += 0.1) {
      ctx.currentTime = 5.0 + dt;
      looper._tick();
    }
    assert.ok(loopSteps.some(s => s.loop === 1 && s.step === 0), "loop: true 应无缝衔接进入第 2 轮循环");
    assert.deepEqual(loopBeats.slice(0, 7).map(b => b.accent), [2, 0, 1, 0, 1, 0, 0],
      "7/8 循环中每小节应输出 2+2+3 重音脉冲");
    looper.stop();

    // 3. 回归：非循环进入末音后 120ms 视窗（allScheduled=true）时切开 setLoop(true)，应无缝衔接下一循环
    const toggleSteps = [];
    let toggleEnded = 0;
    ctx.currentTime = 10.0;
    const togglePlayer = rt.createLookaheadPlayer({
      events: [
        { midi: 60, at: 0, dur: 1, step: 0 },
        { midi: 64, at: 1, dur: 1, step: 1 },
      ],
      bpm: 120, // 0.5s / beat
      meter: "2/4", // barLen = 2 拍 = 1.0s
      loop: false,
      metronome: false,
      onStep: info => toggleSteps.push(info),
      onEnd: () => { toggleEnded++; },
    });
    togglePlayer.start();
    try {
      // 推进到第 1 拍（t=10.45，120ms 视窗覆盖到 beat 1.1），末音已排程使 allScheduled=true
      ctx.currentTime = 10.45;
      togglePlayer._tick();
      assert.deepEqual(toggleSteps.map(s => `${s.loop}:${s.step}`), ["0:0", "0:1"]);

      // 末音结束前打开循环，必须重置 allScheduled 并顺滑进入第 2 轮（loop 1）
      togglePlayer.setLoop(true);
      ctx.currentTime = 10.95;
      togglePlayer._tick();
      ctx.currentTime = 11.45;
      togglePlayer._tick();
      assert.ok(toggleSteps.some(s => s.loop === 1 && s.step === 0),
        "末音视窗后切开 setLoop(true) 必须无缝续播第 2 轮而非空转");
      assert.equal(toggleEnded, 0, "切开循环后不得误触 onEnd");

      // 第 2 轮中途再关循环，应在第 2 轮结束时精确触发一次 onEnd
      togglePlayer.setLoop(false);
      ctx.currentTime = 12.05;
      togglePlayer._tick();
      assert.equal(toggleEnded, 1, "关循环后应在当前轮次末正确触发 onEnd");
      assert.equal(togglePlayer.isPlaying(), false);
    } finally {
      togglePlayer.stop();
    }
  } finally {
    globalThis.window = prevWin;
  }
});

/* ---------- 4. 双向 WebMIDI 桥接、热插拔与音频引擎联动 ---------- */

test("WebMIDI 桥接：无 WebMIDI / 拒绝权限环境下零异常优雅降级", async () => {
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true, writable: true });
  try {
    const rt = loadRuntime();
    assert.equal(rt.WebMidiBridge.isSupported(), false);
    const st = await rt.WebMidiBridge.init();
    assert.equal(st.supported, false);
    assert.equal(st.ready, false);
    assert.deepEqual(rt.WebMidiBridge.getInputs(), []);
    assert.deepEqual(rt.WebMidiBridge.getOutputs(), []);
    assert.equal(rt.WebMidiBridge.sendNoteOn(60, 100, 0), false);
    assert.equal(rt.WebMidiBridge.sendNoteOff(60, 0), false);
    assert.equal(rt.WebMidiBridge.sendCC(64, 127, 0), false);
    assert.equal(rt.WebMidiBridge.sendAllNotesOff(0), false);

    // 权限被拒绝时亦应零异常降级
    Object.defineProperty(globalThis, "navigator", {
      value: { requestMIDIAccess: () => Promise.reject(new Error("Permission denied")) },
      configurable: true,
      writable: true,
    });
    const rt2 = loadRuntime();
    assert.equal(rt2.WebMidiBridge.isSupported(), true);
    const st2 = await rt2.WebMidiBridge.init();
    assert.equal(st2.ready, false);
    assert.match(st2.error, /Permission denied/);
  } finally {
    if (prevNav) Object.defineProperty(globalThis, "navigator", prevNav);
    else delete globalThis.navigator;
  }
});

test("WebMIDI 桥接：完整消息解析（NoteOn/NoteOff/CC64/CC123/PitchBend）、热插拔与音频输出联动", async () => {
  const { RichMockAudioContext } = createRichMockAudioEnv();
  const midiEnv = createMockMidiEnv();
  const in1 = midiEnv.addInput("in-1", "Mock Piano In");
  const out1 = midiEnv.addOutput("out-1", "Mock Synth Out");

  const prevWin = globalThis.window;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  globalThis.window = { AudioContext: RichMockAudioContext };
  Object.defineProperty(globalThis, "navigator", { value: midiEnv.nav, configurable: true, writable: true });
  try {
    const rt = loadRuntime();
    const bridge = rt.WebMidiBridge;
    const statusLog = [];
    const unsubStatus = bridge.onStatus((st, reason) => statusLog.push({ reason, st }));

    const initState = await bridge.init();
    assert.equal(initState.supported, true);
    assert.equal(initState.ready, true);
    assert.equal(bridge.getInputs().length, 1);
    assert.equal(bridge.getOutputs().length, 1);

    assert.equal(bridge.selectInput("in-1"), true);
    assert.equal(bridge.selectOutput("out-1"), true);

    const received = [];
    const unsubInput = bridge.onInput(msg => received.push(msg));

    // NoteOn / NoteOff(0x80) / NoteOff(0x90 vel=0)
    in1.emit([0x90, 60, 100]);
    in1.emit([0x80, 60, 0]);
    in1.emit([0x92, 64, 0]);
    // CC64 延音踏板按下与抬起
    in1.emit([0xB0, 64, 127]);
    in1.emit([0xB0, 64, 0]);
    // CC123 全部音符关闭
    in1.emit([0xB1, 123, 0]);
    // Pitch Bend：中点、最大(+2半音)、最小(-2半音)
    in1.emit([0xE0, 0x00, 0x40]);
    in1.emit([0xE0, 0x7F, 0x7F]);
    in1.emit([0xE0, 0x00, 0x00]);
    // 实时时钟消息应静默忽略
    in1.emit([0xF8]);

    assert.equal(received.length, 9);
    assert.equal(received[0].type, "noteon");
    assert.equal(received[0].midi, 60);
    assert.equal(received[0].rawVelocity, 100);
    assert.equal(received[1].type, "noteoff");
    assert.equal(received[1].midi, 60);
    assert.equal(received[2].type, "noteoff");
    assert.equal(received[2].midi, 64);
    assert.equal(received[2].channel, 2);
    assert.equal(received[3].type, "sustain");
    assert.equal(received[3].down, true);
    assert.equal(received[4].type, "sustain");
    assert.equal(received[4].down, false);
    assert.equal(received[5].type, "allnotesoff");
    assert.equal(received[5].channel, 1);
    assert.equal(received[6].type, "pitchbend");
    assert.equal(received[6].semitones, 0);
    assert.ok(Math.abs(received[7].semitones - 2) < 1e-6);
    assert.ok(Math.abs(received[8].semitones - (-2)) < 1e-6);

    // 音频引擎输出联动：liveNoteOn / liveNoteOff / setSustainPedal / allLiveNotesOff / toneAt
    midiEnv.sent.length = 0;
    rt.liveNoteOn(60, 0.8);
    rt.liveNoteOff(60);
    // fromMidi: true 不得回环转发
    rt.liveNoteOn(62, 0.8, { fromMidi: true });
    rt.liveNoteOff(62, { fromMidi: true });
    rt.setSustainPedal(true);
    rt.allLiveNotesOff();

    assert.deepEqual(midiEnv.sent[0].bytes, [0x90, 60, 102]);
    assert.deepEqual(midiEnv.sent[1].bytes, [0x80, 60, 0]);
    assert.deepEqual(midiEnv.sent[2].bytes, [0xB0, 64, 127]);
    assert.deepEqual(midiEnv.sent[3].bytes, [0xB0, 123, 0]);
    assert.equal(midiEnv.sent.length, 4, "fromMidi 事件不得回环发送到 MIDI 输出端口");

    midiEnv.sent.length = 0;
    rt.toneAt(67, 0, 0.4, 0.9, 440);
    assert.equal(midiEnv.sent.length, 2, "toneAt 应向已选 MIDI 输出端口发送 NoteOn 与 NoteOff");
    assert.equal(midiEnv.sent[0].bytes[0], 0x90);
    assert.equal(midiEnv.sent[0].bytes[1], 67);
    assert.equal(midiEnv.sent[1].bytes[0], 0x80);
    assert.equal(midiEnv.sent[1].bytes[1], 67);

    // 热插拔断开设备：自动清空选中端口并触发 onStatus
    out1.state = "disconnected";
    midiEnv.access.triggerStateChange(out1);
    assert.equal(bridge.getState().outputId, null, "输出设备拔出后应自动清除选中状态");
    assert.ok(statusLog.some(e => e.reason === "statechange"), "热插拔应通知 onStatus 监听者");

    unsubInput();
    unsubStatus();
  } finally {
    globalThis.window = prevWin;
    if (prevNav) Object.defineProperty(globalThis, "navigator", prevNav);
    else delete globalThis.navigator;
  }
});

test("WebMIDI 防回环回归：CC123 fromMidi 防回显与 60ms 出站签名回环抑制", async () => {
  const { RichMockAudioContext } = createRichMockAudioEnv();
  const midiEnv = createMockMidiEnv();
  const in1 = midiEnv.addInput("in-loop", "Virtual Loop In");
  midiEnv.addOutput("out-loop", "Virtual Loop Out");

  const prevWin = globalThis.window;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  globalThis.window = { AudioContext: RichMockAudioContext };
  Object.defineProperty(globalThis, "navigator", { value: midiEnv.nav, configurable: true, writable: true });
  try {
    const rt = loadRuntime();
    const bridge = rt.WebMidiBridge;
    await bridge.init();
    bridge.selectInput("in-loop");
    bridge.selectOutput("out-loop");

    const received = [];
    bridge.onInput(msg => received.push(msg));

    // 1. allLiveNotesOff 支持 fromMidi 防 CC123 回显风暴
    rt.liveNoteOn(60, 0.8, { fromMidi: true });
    rt.setSustainPedal(true, { fromMidi: true });
    midiEnv.sent.length = 0;
    rt.allLiveNotesOff(0.03, { fromMidi: true });
    assert.equal(midiEnv.sent.length, 0, "入站 CC123 触发 allLiveNotesOff(fromMidi:true) 不得回显出站 CC123");
    assert.deepEqual(rt.getActiveLiveMidis(), []);
    assert.equal(rt.getSustainPedal(), false);

    // 2. 60ms 短窗出站签名回环抑制（NoteOn 与 CC123）
    bridge.sendNoteOn(60, 100, 0);
    bridge.sendAllNotesOff(0);
    // 立即模拟虚拟 Thru 端口把刚发出的消息回灌进输入口
    in1.emit([0x90, 60, 100]);
    in1.emit([0xB0, 123, 0]);
    assert.equal(received.length, 0, "60ms 短窗内与出站签名一致的回环 NoteOn/CC123 必须被抑制");

    // 签名不同的真实用户输入（另一音高）仍应立即放行
    in1.emit([0x90, 64, 90]);
    assert.equal(received.length, 1);
    assert.equal(received[0].midi, 64);

    // 超过 60ms 窗口后，相同签名再次入站应正常放行
    bridge.sendNoteOn(67, 100, 0);
    await new Promise(resolve => setTimeout(resolve, 75));
    in1.emit([0x90, 67, 100]);
    assert.equal(received.length, 2, "超过 60ms 去重窗口后的正常弹奏应恢复放行");
    assert.equal(received[1].midi, 67);
  } finally {
    globalThis.window = prevWin;
    if (prevNav) Object.defineProperty(globalThis, "navigator", prevNav);
    else delete globalThis.navigator;
  }
});
