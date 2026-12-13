/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 音频引擎
   分三层：
     1) plan* —— 纯函数，只算「第几毫秒弹哪个音」的清单（可测）
     2) tone / playEvents / liveNoteOn / liveNoteOff —— WebAudio 合成、立体声卷积混响与实时复音引擎
     3) playMetronomeClick / createLookaheadPlayer —— 25ms Lookahead 节拍调度器与多拍号节拍器
   A4 与八度都是显式参数，不在纯函数里读全局。 */

const A4_DEFAULT = 440;

// 音高 -> 频率：十二平均律，f = A4 * 2^((m - 69) / 12)
function freqOf(midi, a4){
  const ref = (a4 === undefined || a4 === null)
    ? (typeof state !== "undefined" && state.a4 ? state.a4 : A4_DEFAULT)
    : a4;
  return ref * Math.pow(2, (midi - 69) / 12);
}

/* 纯律：相对主音的频率比（5-limit），下标是「离主音几个半音」。
   主音本身永远是 1，所以换律只影响其余各级；这是听「三度差 14 音分」用的。 */
const JUST_RATIO = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8];

// 以 tonicPc 为主音的纯律频率（主音那个八度仍按十二平均律定，才和 drone 对得上）
function justFreq(midi, tonicPc, a4){
  // 与 freqOf 同一个回退口径：没传 a4 就读 state.a4，否则纯律+改过 A4 时整条进行音高会错
  const ref = (a4 === undefined || a4 === null)
    ? (typeof state !== "undefined" && state.a4 ? state.a4 : A4_DEFAULT)
    : a4;
  const d = ((midi - tonicPc) % 12 + 12) % 12;
  const rootMidi = midi - d;
  return ref * Math.pow(2, (rootMidi - 69) / 12) * JUST_RATIO[d];
}

// 这一级比平均律高（正）或低（负）多少音分
function justCents(pc){
  const d = ((pc % 12) + 12) % 12;
  return 1200 * Math.log2(JUST_RATIO[d] / Math.pow(2, d / 12));
}

// 音阶：七级上行 + 高八度主音，每个音自动往上借八度保证严格递增
function planScale(mode, tonic, o){
  o = o || {};
  const pcs = o.pcs || mode.pcs;
  const base = 48 + (o.oct || 0) * 12;
  const ev = [];
  let when = o.when || 0, prev = -1;
  for(let i = 0; i < pcs.length; i++){
    let midi = base + (((tonic.pc + pcs[i]) % 12) + 12) % 12;
    while(midi <= prev) midi += 12;
    prev = midi;
    ev.push({ midi, at: when, dur: o.dur || 0.34, vel: o.vel || 0.95 });
    when += o.gap || 0.23;
  }
  // 末音以首音 pcs[0] 升八度为准（修复 wt1 移高半音全音阶及 Morph 移调根音差半音的问题）
  const firstPc = pcs.length ? pcs[0] : 0;
  let top = base + (((tonic.pc + firstPc) % 12) + 12) % 12;
  while(top <= prev) top += 12;
  ev.push({ midi: top, at: when, dur: o.topDur || 0.62, vel: 1 });
  return ev;
}

// 一个和弦：rootAbs / tonesAbs 都是绝对音高类（0 = C），和弦音从根音起严格递增（兼容 9/11/13 延伸音跨八度）
function planChord(rootAbs, tonesAbs, o){
  o = o || {};
  const base = (o.base === undefined ? 48 : o.base) + (o.oct || 0) * 12;
  const root = base + (((rootAbs % 12) + 12) % 12);
  let prev = -Infinity;
  const ms = tonesAbs.map((t, i) => {
    let m = base + (((t % 12) + 12) % 12);
    if(i === 0){ while(m < root) m += 12; }
    else { while(m <= prev) m += 12; }
    prev = m;
    return m;
  });
  const gap = o.gap === undefined ? 0.075 : o.gap;
  const at = o.when || 0;
  return ms.map((m, i) => ({
    midi: m,
    at: at + (o.arp ? i * gap : 0),
    dur: o.dur || 0.95,
    vel: o.vel || 0.9,
  }));
}

// 调式的第 idx 级：voiced=true 时按当前排列/转位（chordVoicing）发声，否则按密集叠三度
function planDegree(mode, idx, tonic, o){
  o = o || {};
  /* 入口统一收敛（与 chordDegrees 同一口径），避免越界级数产生 NaN。 */
  idx = clampDeg(idx, mode);
  if(o.voiced){
    const v = chordVoicing(mode, idx, { inv: o.inv, spread: o.spread, voicing: o.voicing, size: o.size });
    const root = 48 + (o.oct || 0) * 12 + ((tonic.pc + mode.pcs[idx]) % 12);
    const gap = o.gap === undefined ? 0.075 : o.gap;
    const at = o.when || 0;
    return v.off.map((off, k) => ({
      midi: root + off,
      at: at + (o.arp ? k * gap : 0),
      dur: o.dur || 0.95,
      vel: o.vel || 0.9,
    }));
  }
  const tones = chordOf(mode, idx, o.voicing, o.size).tones.map(t => (tonic.pc + t) % 12);
  const rootAbs = (tonic.pc + mode.pcs[idx]) % 12;
  return planChord(rootAbs, tones, o);
}

/* ---------- 音频上下文、混响总线与音色表 ---------- */

let AUDIO_CTX = null, AUDIO_MASTER = null, AUDIO_GLUE = null, AUDIO_COMP = null;
let AUDIO_LIMITER_PRE = null, AUDIO_LIMITER_SHAPER = null;
let AUDIO_CONVOLVER = null, AUDIO_DRY = null, AUDIO_WET = null;
let AUDIO_CHORUS = null;
let AUDIO_NOISE_BUF = null;
const PERIODIC_WAVE_CACHE = typeof WeakMap === "function" ? new WeakMap() : null;
const SOFT_LIMITER_SAMPLES = 8193;
const SOFT_LIMITER_HEAD_SCALE = 4.0;
const SOFT_LIMITER_KNEE_START = 0.72;
const SOFT_LIMITER_CEILING = 0.94;
let REVERB_MIX = 0.22;
const REVERB_MAX = 0.6;
const MASTER_VOL_MIN = 0;
const MASTER_VOL_MAX = 150;
const MASTER_BASE_GAIN = 2.25; // 较旧版 0.85 提升约 +8.5 dB，由总线压缩器温和保护防削波
let MASTER_VOLUME_PCT = 100;
let MASTER_MUTED = false;
const MAX_VOICES = 32;
const STOP_MIN_FADE = 0.045;
const STOP_DEFAULT_FADE = 0.12;
const LIVE_STOP_MIN_FADE = 0.08;
const ZERO_TAIL_SEC = 0.015;
const STOP_GUARD_SEC = 0.028;
const ENV_ATTACK_MIN_MS = 5;
const ENV_ATTACK_MAX_MS = 250;
const ENV_ATTACK_DEFAULT_MS = 15;
const ENV_RELEASE_MIN_MS = 60;
const ENV_RELEASE_MAX_MS = 2000;
const ENV_RELEASE_DEFAULT_MS = 320;
let ENV_ATTACK_MS = ENV_ATTACK_DEFAULT_MS;
let ENV_RELEASE_MS = ENV_RELEASE_DEFAULT_MS;
let PLAY_GEN = 0;

// 当前用哪套律制发声：et（十二平均律，默认）/ just（纯律，以 TUNING_ROOT 为主音）
let AUDIO_TUNING = "et", TUNING_ROOT = 0;
// 当前音色（默认音乐会三角钢琴 grand，保留旧 ID tri / piano 向后兼容）
let AUDIO_TIMBRE = "grand";

function setTuning(kind, tonicPc){
  AUDIO_TUNING = kind === "just" ? "just" : "et";
  if(tonicPc !== undefined && tonicPc !== null) TUNING_ROOT = ((tonicPc % 12) + 12) % 12;
}

/* 音色表：完整 10 档乐器（真采样优先组 5 档 + 高保真波表/模拟/FM 合成器组 5 档），
   保留旧 ID piano / tri 向后兼容不破坏历史存档与既有单测。
   oscs 每项为 [频率倍数, 相对幅度, 波形或 "wt:<表名>", 可选静态失谐音分]。 */
const TIMBRES = {
  grand: {
    cn: "音乐会三角钢琴", en: "Concert Grand", group: "sample",
    hint: "FluidR3_GM 多键区真采样三角钢琴，附非谐性温暖合成兜底",
    oscs: [
      [1, 1.0, "triangle", 0],
      [1.0005, 0.34, "sine", 2],
      [2.0008, 0.46, "sine", 0],
      [3.0025, 0.22, "sine", -1],
      [4.0055, 0.12, "sine", 1],
      [5.010, 0.06, "sine", 0],
      [6.017, 0.032, "sine", 0],
      [7.026, 0.016, "sine", 0],
    ],
    attack: 0.004, decay: 0.72, hold: 0.18, cutoff: 4600, gain: 0.19, release: 0.36, relScale: 1.12,
    keyScale: true, percussive: true, velBright: 0.9, filterDecay: 0.85, transient: 0.022,
  },

  ep: {
    cn: "Rhodes 电钢", en: "Rhodes E-Piano", group: "sample",
    hint: "FluidR3_GM Rhodes 真采样，附 Wurlitzer/Dyna 波表兜底",
    oscs: [
      [1, 0.92, "sine", 0], [1, 0.36, "wt:wurlitzer", 2],
      [2, 0.22, "sine", 0], [4.002, 0.13, "sine", -2],
    ],
    attack: 0.006, decay: 0.90, hold: 0.28, cutoff: 4400, gain: 0.20, release: 0.32, relScale: 1.00,
    keyScale: true, percussive: true, velBright: 0.55, filterDecay: 0.75, chorus: 0.22,
  },

  harpsi: {
    cn: "古典羽管键琴", en: "Harpsichord", group: "sample",
    hint: "FluidR3_GM 羽管键琴真采样，清脆拨弦瞬态与丰富泛音",
    oscs: [
      [1, 0.85, "wt:saw", 0], [2.001, 0.48, "triangle", 0],
      [3.003, 0.26, "sine", 0], [4.006, 0.15, "sine", 0], [6.012, 0.08, "sine", 0],
    ],
    attack: 0.004, decay: 0.36, hold: 0.08, cutoff: 6800, gain: 0.16, release: 0.22, relScale: 0.72,
    keyScale: true, percussive: true, velBright: 0.35, filterDecay: 0.40, transient: 0.018,
  },

  organ: {
    cn: "拉杆管风琴", en: "Drawbar Organ", group: "sample",
    hint: "FluidR3_GM 拉杆风琴真采样，纯正谐波延音适合和声听辨",
    oscs: [[1, 1, "sine", 0], [2, 0.50, "sine", 0], [3, 0.24, "sine", 0], [4, 0.11, "sine", 0]],
    attack: 0.020, decay: 0.020, hold: 0.88, cutoff: 6000, gain: 0.16, release: 0.16, relScale: 0.55,
  },

  pad: {
    cn: "梦幻合成垫", en: "Dream Pad", group: "sample",
    hint: "FluidR3_GM New Age Pad 真采样 + 立体声合唱绵长尾韵",
    oscs: [
      [1, 0.85, "triangle", 0], [1, 0.55, "sine", 6], [1, 0.55, "sine", -6],
      [2.002, 0.28, "sine", 3], [3.0, 0.10, "sine", 0],
    ],
    attack: 0.14, decay: 0.45, hold: 0.80, cutoff: 2600, gain: 0.17, release: 0.50, relScale: 1.50,
    chorus: 0.48,
  },

  analog: {
    cn: "Juno 模拟合成器", en: "Juno Analog Poly", group: "synth",
    hint: "双失谐 Saw 波表 + 共振 VCF 包络 + 立体声 Juno BBD 合唱",
    oscs: [
      [1, 0.72, "wt:saw", -7],
      [1, 0.72, "wt:saw", 7],
      [0.5, 0.36, "triangle", 0],
    ],
    attack: 0.008, decay: 0.45, hold: 0.65, cutoff: 3400, filterQ: 2.8, gain: 0.19,
    release: 0.34, relScale: 1.05, velBright: 0.85, filterDecay: 0.55, chorus: 0.65,
  },

  fm_ep: {
    cn: "DX7 FM 电钢", en: "DX7 FM Crystal EP", group: "synth",
    hint: "2-op FM 晶体泛音调制 + Dyna EP 温暖体声 + 立体声合唱",
    oscs: [
      [1, 0.84, "sine", 0],
      [1, 0.44, "wt:dyna_ep", 3],
    ],
    fm: { ratio: 7, depthRatio: 2.2, decay: 0.26 },
    attack: 0.005, decay: 0.85, hold: 0.30, cutoff: 5600, gain: 0.20,
    release: 0.32, relScale: 1.00, keyScale: true, percussive: true,
    velBright: 0.75, filterDecay: 0.70, chorus: 0.35,
  },

  strings: {
    cn: "丝绒弦乐合奏", en: "Velvet Strings", group: "synth",
    hint: "三声部失谐 Chorus Strings 波表 + 宽声场合唱与音乐厅混响",
    oscs: [
      [1, 0.62, "wt:strings", -9],
      [1, 0.68, "wt:strings", 0],
      [1, 0.62, "wt:strings", 9],
      [2, 0.18, "sine", 4],
    ],
    attack: 0.14, decay: 0.35, hold: 0.84, cutoff: 3800, filterQ: 0.9, gain: 0.18,
    release: 0.48, relScale: 1.45, velBright: 0.55, chorus: 0.58,
  },

  lead: {
    cn: "复古模拟主奏", en: "Retro Analog Lead", group: "synth",
    hint: "TB-303 方波 + Saw 波表 + 共振低通滤波，穿透力强",
    oscs: [
      [1, 0.76, "wt:tb303", 0],
      [1, 0.56, "wt:saw", 5],
      [2, 0.18, "triangle", -3],
    ],
    attack: 0.006, decay: 0.28, hold: 0.72, cutoff: 4200, filterQ: 4.0, gain: 0.18,
    release: 0.24, relScale: 0.78, velBright: 0.85, filterDecay: 0.35, chorus: 0.25,
  },

  sine: {
    cn: "教学纯正弦", en: "Pure Sine", group: "synth",
    hint: "只有一个正弦，最干净，练耳对音准最准",
    oscs: [[1, 1, "sine", 0]],
    attack: 0.008, decay: 0.015, hold: 0.90, cutoff: 9000, gain: 0.19, release: 0.20, relScale: 0.65,
  },

  // 向后兼容旧音色 ID
  piano: {
    cn: "明亮钢琴", en: "Bright Piano", group: "sample", legacy: true,
    hint: "兼容旧版 ID：明亮钢琴真采样与泛音合成",
    oscs: [
      [1, 1, "triangle", 0], [2, 0.42, "sine", 0], [3, 0.20, "sine", 0],
      [4, 0.11, "sine", 0], [5, 0.055, "sine", 0], [6, 0.028, "sine", 0],
    ],
    attack: 0.004, decay: 0.55, hold: 0.22, cutoff: 5200, gain: 0.18, release: 0.28, relScale: 0.90,
    keyScale: true, percussive: true, velBright: 0.55, filterDecay: 0.65,
  },

  tri: {
    cn: "三角波", en: "Triangle", group: "synth", legacy: true,
    hint: "兼容旧版 ID：三角波 + 一点二次泛音，最中性",
    oscs: [[1, 1, "triangle", 0], [2.003, 0.28, "sine", 0]],
    attack: 0.010, decay: 0.22, hold: 0.40, cutoff: 2800, gain: 0.18, release: 0.25, relScale: 0.82,
  },
};

function timbreOf(kind){ return TIMBRES[kind] || TIMBRES.grand; }
function setTimbre(kind){
  AUDIO_TIMBRE = TIMBRES[kind] ? kind : "grand";
  if(AUDIO_CTX && typeof SoundBankEngine !== "undefined" && SoundBankEngine && SoundBankEngine.hasSample(AUDIO_TIMBRE)){
    SoundBankEngine.ensureLoaded(AUDIO_CTX, AUDIO_TIMBRE);
  }
}
function getTimbre(){ return AUDIO_TIMBRE; }
function timbreName(kind){ return timbreOf(kind).cn; }

function targetMasterGain(){
  if(MASTER_MUTED || MASTER_VOLUME_PCT <= 0) return 0;
  return (MASTER_VOLUME_PCT / 100) * MASTER_BASE_GAIN;
}

function applyMasterGain(){
  if(!AUDIO_MASTER) return;
  const val = targetMasterGain();
  const now = AUDIO_CTX ? AUDIO_CTX.currentTime : 0;
  try{
    if(typeof AUDIO_MASTER.gain.setTargetAtTime === "function"){
      AUDIO_MASTER.gain.setTargetAtTime(val, now, 0.015);
    } else if(typeof AUDIO_MASTER.gain.setValueAtTime === "function"){
      AUDIO_MASTER.gain.setValueAtTime(val, now);
    } else {
      AUDIO_MASTER.gain.value = val;
    }
  }catch(_){
    AUDIO_MASTER.gain.value = val;
  }
}

function setMasterVolume(pct){
  const n = Number(pct);
  if(isFinite(n)){
    MASTER_VOLUME_PCT = Math.round(Math.max(MASTER_VOL_MIN, Math.min(MASTER_VOL_MAX, n)));
    applyMasterGain();
  }
  return MASTER_VOLUME_PCT;
}

function getMasterVolume(){ return MASTER_VOLUME_PCT; }

function setMuted(muted){
  MASTER_MUTED = !!muted;
  applyMasterGain();
  return MASTER_MUTED;
}

function isMuted(){ return MASTER_MUTED; }

function setEnvAttack(ms){
  const n = Number(ms);
  if(isFinite(n)){
    ENV_ATTACK_MS = Math.round(Math.max(ENV_ATTACK_MIN_MS, Math.min(ENV_ATTACK_MAX_MS, n)));
  }
  return ENV_ATTACK_MS;
}

function getEnvAttack(){ return ENV_ATTACK_MS; }

function setEnvRelease(ms){
  const n = Number(ms);
  if(isFinite(n)){
    ENV_RELEASE_MS = Math.round(Math.max(ENV_RELEASE_MIN_MS, Math.min(ENV_RELEASE_MAX_MS, n)));
  }
  return ENV_RELEASE_MS;
}

function getEnvRelease(){ return ENV_RELEASE_MS; }

function effectiveAttackSec(T){
  const envSec = ENV_ATTACK_MS / 1000;
  const timbreAtt = (T && isFinite(T.attack)) ? T.attack : 0.005;
  return Math.max(ENV_ATTACK_MIN_MS / 1000, Math.max(timbreAtt, envSec));
}

function effectiveReleaseSec(T){
  const baseSec = ENV_RELEASE_MS / 1000;
  const scale = (T && isFinite(T.relScale)) ? T.relScale : 1;
  return Math.max(ENV_RELEASE_MIN_MS / 1000, Math.min(3.0, baseSec * scale));
}

function defaultStopFadeSec(){
  return Math.max(0.09, Math.min(0.28, (ENV_RELEASE_MS / 1000) * 0.42));
}

// 零外部文件程序生成立体声房间脉冲响应（含早期反射与温暖高频阻尼衰减）
function createRoomImpulse(ctx, duration, decay){
  const sr = ctx.sampleRate || 48000;
  const dur = Math.max(0.2, duration || 1.75);
  const dec = Math.max(0.5, decay || 2.8);
  const len = Math.max(64, Math.floor(sr * dur));
  const buf = ctx.createBuffer(2, len, sr);
  const preDelay = Math.floor(sr * 0.012);
  const earlyTaps = [
    [Math.floor(sr * 0.018), 0.24, 0.18],
    [Math.floor(sr * 0.031), 0.16, 0.22],
    [Math.floor(sr * 0.047), 0.13, 0.11],
    [Math.floor(sr * 0.068), 0.09, 0.12],
  ];
  for(let ch = 0; ch < 2; ch++){
    const data = buf.getChannelData(ch);
    let seed = (ch === 0 ? 1357913 : 2468027) >>> 0;
    let lp = 0;
    for(let i = preDelay; i < len; i++){
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 2147483648) - 1;
      lp = lp * 0.62 + white * 0.38;
      const tNorm = (i - preDelay) / Math.max(1, len - preDelay);
      const env = Math.pow(1 - tNorm, dec);
      data[i] = lp * env * 0.34;
    }
    for(const [idx, gainL, gainR] of earlyTaps){
      if(idx < len) data[idx] += (ch === 0 ? gainL : gainR);
    }
  }
  return buf;
}

function applyReverbGains(){
  if(!AUDIO_DRY || !AUDIO_WET) return;
  const dryVal = Math.max(0.4, 1 - REVERB_MIX * 0.35);
  const wetVal = REVERB_MIX;
  const now = AUDIO_CTX ? AUDIO_CTX.currentTime : 0;
  try{
    if(typeof AUDIO_DRY.gain.setTargetAtTime === "function"){
      AUDIO_DRY.gain.setTargetAtTime(dryVal, now, 0.015);
      AUDIO_WET.gain.setTargetAtTime(wetVal, now, 0.015);
    } else if(typeof AUDIO_DRY.gain.setValueAtTime === "function"){
      AUDIO_DRY.gain.setValueAtTime(dryVal, now);
      AUDIO_WET.gain.setValueAtTime(wetVal, now);
    } else {
      AUDIO_DRY.gain.value = dryVal;
      AUDIO_WET.gain.value = wetVal;
    }
  }catch(_){
    AUDIO_DRY.gain.value = dryVal;
    AUDIO_WET.gain.value = wetVal;
  }
}

function setReverbMix(mix){
  const n = Number(mix);
  if(isFinite(n)){
    REVERB_MIX = Math.max(0, Math.min(REVERB_MAX, n));
    applyReverbGains();
  }
  return REVERB_MIX;
}

function getReverbMix(){
  return REVERB_MIX;
}

function getTransientNoiseBuffer(ctx){
  if(AUDIO_NOISE_BUF) return AUDIO_NOISE_BUF;
  if(!ctx || typeof ctx.createBuffer !== "function") return null;
  try{
    const sr = ctx.sampleRate || 48000;
    const len = Math.max(64, Math.floor(sr * 0.028));
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let seed = 987654321 >>> 0;
    for(let i = 0; i < len; i++){
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 2147483648) - 1;
      const env = Math.pow(1 - i / len, 2.2);
      data[i] = white * env;
    }
    AUDIO_NOISE_BUF = buf;
    return buf;
  }catch(_){
    return null;
  }
}

/* tonicPc 只给「这次播放」用：听辨测验的主音是随机的，不能借用应用当前主音当纯律参照。
   不传时仍用全局 TUNING_ROOT（音阶页 / 和弦卡 / A-B 等所有既有入口）。 */
function freqFor(midi, a4, tonicPc){
  const root = (tonicPc === undefined || tonicPc === null)
    ? TUNING_ROOT : ((tonicPc % 12) + 12) % 12;
  return AUDIO_TUNING === "just" ? justFreq(midi, root, a4) : freqOf(midi, a4);
}

// 按 AudioContext 缓存 PeriodicWave（基于 10a-wavetables.js，无外部依赖）
function getPeriodicWave(ctx, name){
  if(!ctx || typeof ctx.createPeriodicWave !== "function") return null;
  if(typeof WAVETABLES === "undefined" || !WAVETABLES || !WAVETABLES[name]) return null;
  let map = PERIODIC_WAVE_CACHE ? PERIODIC_WAVE_CACHE.get(ctx) : null;
  if(PERIODIC_WAVE_CACHE && !map){
    map = new Map();
    PERIODIC_WAVE_CACHE.set(ctx, map);
  }
  if(map && map.has(name)) return map.get(name);
  try{
    const wt = WAVETABLES[name];
    const real = new Float32Array(wt.real);
    const imag = new Float32Array(wt.imag);
    const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    if(map) map.set(name, wave);
    return wave;
  }catch(_){
    return null;
  }
}

function applyOscWaveform(ctx, osc, typeSpec){
  if(typeof typeSpec === "string" && typeSpec.indexOf("wt:") === 0){
    const name = typeSpec.slice(3);
    const wave = getPeriodicWave(ctx, name);
    if(wave && typeof osc.setPeriodicWave === "function"){
      osc.setPeriodicWave(wave);
      return;
    }
    osc.type = (name === "wurlitzer" || name === "dyna_ep") ? "triangle" : "sawtooth";
    return;
  }
  osc.type = typeSpec || "sine";
}

// 原生双延迟线 Juno-60 立体声 BBD 合唱总线（无 DelayNode 时优雅跳过）
function createJunoChorus(ctx, dest){
  if(!ctx || typeof ctx.createDelay !== "function") return null;
  try{
    const input = ctx.createGain();
    input.gain.value = 1.0;
    const out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(dest);

    const dL = ctx.createDelay(0.05);
    const dR = ctx.createDelay(0.05);
    dL.delayTime.value = 0.011;
    dR.delayTime.value = 0.014;

    const lfoL = ctx.createOscillator();
    const lfoR = ctx.createOscillator();
    lfoL.type = "sine";
    lfoR.type = "triangle";
    lfoL.frequency.value = 0.55;
    lfoR.frequency.value = 0.73;

    const depthL = ctx.createGain();
    const depthR = ctx.createGain();
    depthL.gain.value = 0.0026;
    depthR.gain.value = -0.0028;

    lfoL.connect(depthL); depthL.connect(dL.delayTime);
    lfoR.connect(depthR); depthR.connect(dR.delayTime);
    input.connect(dL);
    input.connect(dR);

    const nodes = [input, out, dL, dR, lfoL, lfoR, depthL, depthR];
    if(typeof ctx.createStereoPanner === "function"){
      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.value = -0.78;
      panR.pan.value = 0.78;
      dL.connect(panL); panL.connect(out);
      dR.connect(panR); panR.connect(out);
      nodes.push(panL, panR);
    } else {
      dL.connect(out);
      dR.connect(out);
    }

    const now = ctx.currentTime;
    lfoL.start(now);
    lfoR.start(now);
    return { input: input, out: out, lfos: [lfoL, lfoR], nodes: nodes };
  }catch(_){
    return null;
  }
}

// 纯函数：C2 二阶连续平滑软限幅曲线（奇数点数保证中心严格 0，|x|<=kneeStart 100% 线性，渐近天花板 < ceiling）
function buildSoftLimiterCurve(samples, headScale, kneeStart, ceiling){
  let n = Math.round(Number(samples));
  if(!isFinite(n) || n < 3) n = SOFT_LIMITER_SAMPLES;
  if(n % 2 === 0) n += 1;
  const scale = (isFinite(Number(headScale)) && Number(headScale) > 0) ? Number(headScale) : SOFT_LIMITER_HEAD_SCALE;
  const knee = (isFinite(Number(kneeStart)) && Number(kneeStart) > 0 && Number(kneeStart) < 1) ? Number(kneeStart) : SOFT_LIMITER_KNEE_START;
  const ceil = (isFinite(Number(ceiling)) && Number(ceiling) > knee && Number(ceiling) < 1) ? Number(ceiling) : SOFT_LIMITER_CEILING;
  const h = ceil - knee;
  const curve = new Float32Array(n);
  const mid = (n - 1) / 2;
  for(let i = 0; i < n; i++){
    if(i === mid){
      curve[i] = 0;
      continue;
    }
    const s = (2 * i) / (n - 1) - 1;
    const x = s * scale;
    const ax = Math.abs(x);
    if(ax <= knee){
      curve[i] = x;
    } else {
      const u = ax - knee;
      curve[i] = (x < 0 ? -1 : 1) * (knee + h * Math.tanh(u / h));
    }
  }
  return curve;
}

function audio(deferResume){
  if(AUDIO_CTX && AUDIO_CTX.state === "closed"){
    if(AUDIO_CHORUS && AUDIO_CHORUS.lfos){
      AUDIO_CHORUS.lfos.forEach(o => { try{ o.stop(); }catch(_){} });
      AUDIO_CHORUS.nodes.forEach(n => { try{ n.disconnect(); }catch(_){} });
    }
    AUDIO_CTX = null;
    AUDIO_MASTER = null;
    AUDIO_GLUE = null;
    AUDIO_COMP = null;
    AUDIO_LIMITER_PRE = null;
    AUDIO_LIMITER_SHAPER = null;
    AUDIO_CONVOLVER = null;
    AUDIO_DRY = null;
    AUDIO_WET = null;
    AUDIO_CHORUS = null;
    AUDIO_NOISE_BUF = null;
    VOICES = [];
    LIVE_ACTIVE.clear();
    LIVE_RELEASING = [];
    SUSTAIN_DOWN = false;
    DRONE = null;
  }
  if(!AUDIO_CTX){
    const AC = (typeof window !== "undefined") && (window.AudioContext || window.webkitAudioContext);
    if(!AC) return null;
    try{
      AUDIO_CTX = new AC();
      AUDIO_MASTER = AUDIO_CTX.createGain();
      AUDIO_MASTER.gain.value = targetMasterGain();

      // 三级平滑宽 Knee 母带级 Limiter：dry/wet -> Stage 1 (Glue) -> Stage 2 (Brickwall) -> Stage 3 (4x C2 Soft Shaper) -> destination
      AUDIO_GLUE = null;
      AUDIO_COMP = null;
      AUDIO_LIMITER_PRE = null;
      AUDIO_LIMITER_SHAPER = null;

      let masterOut = AUDIO_CTX.destination;
      const hasComp = typeof AUDIO_CTX.createDynamicsCompressor === "function";
      const hasShaper = typeof AUDIO_CTX.createWaveShaper === "function";

      if(hasComp){
        // Stage 1：宽 Knee 温和总线压缩（大力度多音和弦平滑收敛，保留击弦清晰度）
        AUDIO_GLUE = AUDIO_CTX.createDynamicsCompressor();
        AUDIO_GLUE.threshold.value = -14;
        AUDIO_GLUE.knee.value = 24;
        AUDIO_GLUE.ratio.value = 3.5;
        AUDIO_GLUE.attack.value = 0.012;
        AUDIO_GLUE.release.value = 0.24;

        // Stage 2：柔 Knee 砖墙 Limiter 兜底
        AUDIO_COMP = AUDIO_CTX.createDynamicsCompressor();
        AUDIO_COMP.threshold.value = -2.5;
        AUDIO_COMP.knee.value = 10;
        AUDIO_COMP.ratio.value = 20;
        AUDIO_COMP.attack.value = 0.003;
        AUDIO_COMP.release.value = 0.18;

        AUDIO_GLUE.connect(AUDIO_COMP);
        masterOut = AUDIO_GLUE;
      }

      // 立体声卷积房间混响：湿干并行总线汇入 masterOut；无 ConvolverNode 环境优雅直连
      AUDIO_CONVOLVER = null;
      AUDIO_DRY = null;
      AUDIO_WET = null;
      const buildStage3 = () => {
        if(!hasShaper) return AUDIO_CTX.destination;
        try{
          const pre = AUDIO_CTX.createGain();
          pre.gain.value = 1 / SOFT_LIMITER_HEAD_SCALE; // 0.25（适配 ±4.0 输入不触发硬截断）
          const shaper = AUDIO_CTX.createWaveShaper();
          shaper.curve = buildSoftLimiterCurve(
            SOFT_LIMITER_SAMPLES,
            SOFT_LIMITER_HEAD_SCALE,
            SOFT_LIMITER_KNEE_START,
            SOFT_LIMITER_CEILING
          );
          shaper.oversample = "4x";
          pre.connect(shaper);
          shaper.connect(AUDIO_CTX.destination);
          AUDIO_LIMITER_PRE = pre;
          AUDIO_LIMITER_SHAPER = shaper;
          return pre;
        }catch(_){
          AUDIO_LIMITER_PRE = null;
          AUDIO_LIMITER_SHAPER = null;
          return AUDIO_CTX.destination;
        }
      };

      // 无 Compressor 但有 WaveShaper 时，先建 Stage 3 作为干湿汇入终点
      if(!hasComp && hasShaper){
        masterOut = buildStage3();
      }

      if(typeof AUDIO_CTX.createConvolver === "function" && typeof AUDIO_CTX.createBuffer === "function"){
        try{
          const conv = AUDIO_CTX.createConvolver();
          conv.buffer = createRoomImpulse(AUDIO_CTX, 1.75, 2.8);
          const dry = AUDIO_CTX.createGain();
          const wet = AUDIO_CTX.createGain();
          AUDIO_MASTER.connect(dry);
          dry.connect(masterOut);
          AUDIO_MASTER.connect(conv);
          conv.connect(wet);
          wet.connect(masterOut);
          AUDIO_CONVOLVER = conv;
          AUDIO_DRY = dry;
          AUDIO_WET = wet;
          applyReverbGains();
        }catch(_){
          AUDIO_CONVOLVER = null;
          AUDIO_DRY = null;
          AUDIO_WET = null;
          AUDIO_MASTER.connect(masterOut);
        }
      } else {
        AUDIO_MASTER.connect(masterOut);
      }

      if(AUDIO_COMP){
        AUDIO_COMP.connect(buildStage3());
      }

      // Juno-60 立体声 BBD 合唱总线（输出汇入 AUDIO_MASTER，受总音量/静音、混响与三级 Limiter 统一保护）
      AUDIO_CHORUS = createJunoChorus(AUDIO_CTX, AUDIO_MASTER);
      // 异步预热当前采样音色，绝不阻塞首音
      if(typeof SoundBankEngine !== "undefined" && SoundBankEngine && SoundBankEngine.hasSample(AUDIO_TIMBRE)){
        SoundBankEngine.ensureLoaded(AUDIO_CTX, AUDIO_TIMBRE);
      }
    }catch(e){
      AUDIO_CTX = null;
      AUDIO_MASTER = null;
      AUDIO_GLUE = null;
      AUDIO_COMP = null;
      AUDIO_LIMITER_PRE = null;
      AUDIO_LIMITER_SHAPER = null;
      AUDIO_CONVOLVER = null;
      AUDIO_DRY = null;
      AUDIO_WET = null;
      AUDIO_CHORUS = null;
      AUDIO_NOISE_BUF = null;
      return null;
    }
  }
  if(!deferResume && (AUDIO_CTX.state === "suspended" || AUDIO_CTX.state === "interrupted")){
    try{
      const p = AUDIO_CTX.resume();
      if(p && typeof p.catch === "function") p.catch(() => {});
    }catch(_){}
  }
  return AUDIO_CTX;
}

/* ---------- WebMIDI 输出联动钩子 ---------- */

function midiOutputActive(){
  return typeof WebMidiBridge !== "undefined"
    && WebMidiBridge !== null
    && typeof WebMidiBridge.getState === "function"
    && !!WebMidiBridge.getState().outputId;
}

function forwardMidiNoteOn(midi, normVel, ch, timestamp){
  if(!midiOutputActive()) return;
  const velByte = Math.max(1, Math.min(127, Math.round(Math.max(0, Math.min(1, normVel)) * 127)));
  try{ WebMidiBridge.sendNoteOn(midi, velByte, ch || 0, timestamp); }catch(_){}
}

function forwardMidiNoteOff(midi, ch, timestamp){
  if(!midiOutputActive()) return;
  try{ WebMidiBridge.sendNoteOff(midi, ch || 0, timestamp); }catch(_){}
}

/* ---------- 复音总线：新声音一响，上一批立刻让路 ----------
   所有发声都登记到 VOICES / LIVE_ACTIVE / LIVE_RELEASING，上限 32 声；
   结束或被抢断后统一 disconnect 防节点泄漏。 */

let VOICES = [];
const LIVE_ACTIVE = new Map();
let LIVE_RELEASING = [];
let SUSTAIN_DOWN = false;
let PITCH_BEND_SEMITONES = 0;

function disconnectVoiceNodes(v){
  if(v.oscs) v.oscs.forEach(o => { try{ o.disconnect(); }catch(_){} });
  if(v.ogs) v.ogs.forEach(og => { try{ og.disconnect(); }catch(_){} });
  if(v.extraNodes) v.extraNodes.forEach(n => { try{ n.disconnect(); }catch(_){} });
  try{ if(v.filt) v.filt.disconnect(); }catch(_){}
  try{ if(v.g) v.g.disconnect(); }catch(_){}
}

function cleanupVoice(v){
  if(!v || v.cleaned) return;
  v.cleaned = true;
  disconnectVoiceNodes(v);
  const idx = VOICES.indexOf(v);
  if(idx >= 0) VOICES.splice(idx, 1);
}

function cleanupLiveVoice(v){
  if(!v || v.cleaned) return;
  v.cleaned = true;
  disconnectVoiceNodes(v);
  if(LIVE_ACTIVE.get(v.midi) === v) LIVE_ACTIVE.delete(v.midi);
  const ri = LIVE_RELEASING.indexOf(v);
  if(ri >= 0) LIVE_RELEASING.splice(ri, 1);
}

function holdGainAt(param, now, fallback){
  if(typeof param.cancelAndHoldAtTime === "function"){
    // 支持 cancelAndHoldAtTime 时由音频引擎按真实采样点锁存，禁止回写可能滞后的 param.value
    param.cancelAndHoldAtTime(now);
  } else {
    const cur = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(Math.max(0.0002, isFinite(cur) ? cur : (fallback || 0.0002)), now);
  }
}

// 统一平滑释音：优先使用 Chromium/W3C 连续指数衰减 setTargetAtTime(0, now, rel/5)
// 并在 relEnd 锁存后经 15ms 线性斜坡严格归零至 0.0，再延迟 20ms 停振，100% 消除打断与切尾爆音
function smoothReleaseGain(param, now, rel){
  const r = Math.max(STOP_MIN_FADE, isFinite(+rel) ? +rel : STOP_DEFAULT_FADE);
  const tau = Math.max(0.012, r / 5);
  const relEnd = now + r;
  const zeroEnd = relEnd + ZERO_TAIL_SEC;
  const stopAt = zeroEnd + STOP_GUARD_SEC;
  if(typeof param.cancelAndHoldAtTime === "function" && typeof param.setTargetAtTime === "function"){
    param.cancelAndHoldAtTime(now);
    param.setTargetAtTime(0, now, tau);
    param.cancelAndHoldAtTime(relEnd);
    param.linearRampToValueAtTime(0, zeroEnd);
  } else if(typeof param.setTargetAtTime === "function"){
    const cur = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(Math.max(0.0001, isFinite(cur) ? cur : 0.0002), now);
    param.setTargetAtTime(0, now, tau);
    param.setValueAtTime(0, zeroEnd);
  } else {
    holdGainAt(param, now, 0.0002);
    param.exponentialRampToValueAtTime(0.0001, relEnd);
    param.linearRampToValueAtTime(0, zeroEnd);
  }
  return { relEnd: relEnd, zeroEnd: zeroEnd, stopAt: stopAt };
}

function stopOneVoice(v, now, f){
  if(!v || v.cleaned) return;
  try{
    if(v.start > now + 0.008){
      // 尚未起音的未来音符：零增益瞬停并立即断开，避免 gain=1 窗口爆音
      v.g.gain.cancelScheduledValues(now);
      v.g.gain.setValueAtTime(0, now);
      v.oscs.forEach(o => { try{ o.stop(now); }catch(_){} });
      if(v.extraSources) v.extraSources.forEach(s => { try{ s.stop(now); }catch(_){} });
      cleanupVoice(v);
      return;
    }
    const res = smoothReleaseGain(v.g.gain, now, f);
    v.end = res.stopAt + 0.02;
    if(!v.stopScheduled){
      v.stopScheduled = true;
      v.oscs.forEach(o => { try{ o.stop(res.stopAt); }catch(_){} });
      if(v.extraSources) v.extraSources.forEach(s => { try{ s.stop(res.stopAt); }catch(_){} });
    }
  }catch(_){
    cleanupVoice(v);
  }
}

function fadeOutLiveVoice(v, now, fadeSec){
  if(!v || v.cleaned) return;
  const f = Math.max(STOP_MIN_FADE, isFinite(+fadeSec) ? +fadeSec : (v.release || 0.25));
  v.releasing = true;
  v.held = false;
  v.sustained = false;
  if(LIVE_ACTIVE.get(v.midi) === v) LIVE_ACTIVE.delete(v.midi);
  if(LIVE_RELEASING.indexOf(v) < 0) LIVE_RELEASING.push(v);
  try{
    const res = smoothReleaseGain(v.g.gain, now, f);
    v.releaseEnd = res.stopAt + 0.02;
    if(!v.stopScheduled){
      v.stopScheduled = true;
      v.oscs.forEach(o => { try{ o.stop(res.stopAt); }catch(_){} });
      if(v.extraSources) v.extraSources.forEach(s => { try{ s.stop(res.stopAt); }catch(_){} });
    }
  }catch(_){
    cleanupLiveVoice(v);
  }
}

function pruneVoices(){
  if(!AUDIO_CTX) return;
  const now = AUDIO_CTX.currentTime;
  const expired = [];
  for(const v of VOICES){
    if(v.cleaned || v.end <= now) expired.push(v);
  }
  for(const v of expired) cleanupVoice(v);
  const expiredLive = [];
  for(const v of LIVE_RELEASING){
    if(v.cleaned || (v.releaseEnd && v.releaseEnd <= now)) expiredLive.push(v);
  }
  for(const v of expiredLive) cleanupLiveVoice(v);
}

// 停掉当前所有在响的排程音（随用户 Release 自适应柔和淡出，最低 45ms + 归零尾防爆音；同时取消待恢复的异步排程）
function stopVoices(fade){
  PLAY_GEN++;
  if(typeof clearMarks === "function") clearMarks();
  if(!AUDIO_CTX) return;
  if(!VOICES.length) return;
  const now = AUDIO_CTX.currentTime;
  const defFade = defaultStopFadeSec();
  const raw = fade === undefined ? defFade : +fade;
  const f = Math.max(STOP_MIN_FADE, isFinite(raw) ? raw : defFade);
  const list = VOICES.slice();
  VOICES = [];
  for(const v of list) stopOneVoice(v, now, f);
}

// 计算音色低通截止频率（带力度亮度映射、可选共振 Q 与滤波器衰减扫频）
function setupVoiceFilter(ctx, T, f, safeVel, t, k){
  const filt = ctx.createBiquadFilter();
  filt.type = "lowpass";
  if(T.filterQ && filt.Q) filt.Q.value = T.filterQ;
  const baseCut = T.cutoff + f * 0.8;
  const velFactor = T.velBright
    ? (0.38 + 0.62 * Math.pow(Math.min(1, safeVel), 0.85)) * (1 + T.velBright * Math.max(0, safeVel - 0.5))
    : 1;
  const startCut = Math.min(14000, Math.max(320, baseCut * velFactor));
  filt.frequency.value = startCut;
  if(T.filterDecay && typeof filt.frequency.setValueAtTime === "function" && typeof filt.frequency.exponentialRampToValueAtTime === "function"){
    const endCut = Math.max(360, startCut * 0.52);
    filt.frequency.setValueAtTime(startCut, t);
    filt.frequency.exponentialRampToValueAtTime(endCut, t + Math.max(0.08, T.filterDecay * k));
  }
  return filt;
}

// 2-op FM 晶体泛音调制（用于 fm_ep：调制器注入载波 frequency 并随包络衰减）
function attachFmModulator(ctx, T, f, carrierOsc, t, safeVel, k, stopAt){
  if(!T.fm || !carrierOsc || !carrierOsc.frequency) return null;
  try{
    const mod = ctx.createOscillator();
    mod.type = "sine";
    const nyquist = ctx.sampleRate ? ctx.sampleRate * 0.45 : 18000;
    mod.frequency.value = Math.min(nyquist, f * (T.fm.ratio || 7));
    const mg = ctx.createGain();
    const depth = Math.max(1, f * (T.fm.depthRatio || 2.0) * Math.max(0.25, safeVel));
    const now = ctx.currentTime;
    const dec = Math.max(0.05, (T.fm.decay || 0.26) * k);
    mg.gain.value = 0;
    mg.gain.setValueAtTime(0, now);
    if(t > now) mg.gain.setValueAtTime(0, t);
    mg.gain.linearRampToValueAtTime(depth, t + 0.005);
    mg.gain.exponentialRampToValueAtTime(0.001, t + 0.005 + dec);
    mg.gain.linearRampToValueAtTime(0, t + 0.020 + dec);
    mod.connect(mg);
    mg.connect(carrierOsc.frequency);
    mod.start(t);
    if(stopAt !== undefined && isFinite(stopAt)) mod.stop(stopAt);
    return { sources: [mod], nodes: [mod, mg] };
  }catch(_){
    return null;
  }
}

function attachChorusSend(ctx, T, voiceGain){
  if(!T.chorus || !AUDIO_CHORUS || !AUDIO_CHORUS.input || !voiceGain) return null;
  try{
    const cs = ctx.createGain();
    cs.gain.value = T.chorus;
    voiceGain.connect(cs);
    cs.connect(AUDIO_CHORUS.input);
    return cs;
  }catch(_){
    return null;
  }
}

// 可选击弦/拨弦瞬态噪声（grand / harpsi）：严格从 0 起步并柔和带通，慢起音时自动衰减，杜绝瞬态爆点
function attachHammerTransient(ctx, T, f, t, safeVel, pScale, destNode, attSec){
  if(!T.transient || typeof ctx.createBufferSource !== "function") return null;
  // 用户手动调慢起音（>35ms）时平滑弱化击弦敲击声，保持纯柔起音
  const attScale = attSec > 0.035 ? Math.max(0, 1 - (attSec - 0.035) / 0.06) : 1;
  if(attScale <= 0.02) return null;
  const buf = getTransientNoiseBuffer(ctx);
  if(!buf) return null;
  try{
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = Math.min(2400, f * 2.2 + 650);
    if(bp.Q) bp.Q.value = 0.85;
    const tg = ctx.createGain();
    const peak = Math.max(0.0002, T.transient * safeVel * pScale * attScale);
    const now = ctx.currentTime;
    const trAtt = Math.max(0.005, Math.min(0.010, (attSec || 0.015) * 0.45));
    tg.gain.value = 0;
    tg.gain.setValueAtTime(0, now);
    if(t > now) tg.gain.setValueAtTime(0, t);
    tg.gain.linearRampToValueAtTime(peak, t + trAtt);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + trAtt + 0.020);
    tg.gain.linearRampToValueAtTime(0, t + trAtt + 0.026);
    src.connect(bp);
    bp.connect(tg);
    tg.connect(destNode);
    // 仅清理瞬态噪声自身子链，绝不触发主声部提前 disconnect
    src.onended = function(){
      try{ src.disconnect(); }catch(_){}
      try{ bp.disconnect(); }catch(_){}
      try{ tg.disconnect(); }catch(_){}
    };
    src.start(t);
    src.stop(t + trAtt + 0.056);
    return { sources: [src], nodes: [src, bp, tg] };
  }catch(_){
    return null;
  }
}

function applyBendToOsc(o, semitones, now){
  if(o._baseRate && o.playbackRate){
    const nextRate = Math.max(0.125, Math.min(8, o._baseRate * Math.pow(2, semitones / 12)));
    if(typeof o.playbackRate.setValueAtTime === "function") o.playbackRate.setValueAtTime(nextRate, now);
    o.playbackRate.value = nextRate;
    return;
  }
  const cents = semitones * 100;
  if(o.detune && typeof o.detune.setValueAtTime === "function"){
    o.detune.setValueAtTime(cents, now);
    o.detune.value = cents;
  } else if(o.detune && ("value" in o.detune)){
    o.detune.value = cents;
  } else if(o._baseFreq){
    const nextFreq = o._baseFreq * Math.pow(2, semitones / 12);
    if(typeof o.frequency.setValueAtTime === "function") o.frequency.setValueAtTime(nextFreq, now);
    o.frequency.value = nextFreq;
  }
}

function enforceScheduledPolyLimit(t, now){
  pruneVoices();
  // 硬复音上限（32 声）：仅统计在目标时刻 t 同时发声的声部，
  // 绝不把长进行队列（如 48 音半音阶 / 56 音进行台）里不同时段的未来音符提前窃取静音
  const overlap = VOICES.filter(v => !v.cleaned && v.start <= t + 0.001 && v.end > t);
  const liveCount = LIVE_ACTIVE.size + LIVE_RELEASING.length;
  while(overlap.length + liveCount >= MAX_VOICES && overlap.length > 0){
    let victimIdx = 0;
    for(let i = 1; i < overlap.length; i++){
      if(overlap[i].end < overlap[victimIdx].end) victimIdx = i;
    }
    const victim = overlap.splice(victimIdx, 1)[0];
    const vi = VOICES.indexOf(victim);
    if(vi >= 0) VOICES.splice(vi, 1);
    stopOneVoice(victim, now, STOP_MIN_FADE);
  }
}

function forwardScheduledMidi(midi, safeVel, t, now, len){
  if(!midiOutputActive()) return;
  const delayMs = Math.max(0, (t - now) * 1000);
  const durMs = Math.max(50, len * 1000);
  const perfNow = (typeof performance !== "undefined" && typeof performance.now === "function")
    ? performance.now() : null;
  const onTs = (perfNow !== null && delayMs > 5) ? (perfNow + delayMs) : undefined;
  const offTs = (perfNow !== null) ? (perfNow + delayMs + durMs) : undefined;
  forwardMidiNoteOn(midi, safeVel, 0, onTs);
  forwardMidiNoteOff(midi, 0, offTs);
}

/* 单个排程音：真采样优先（SoundBankEngine 就绪即发真实 FluidR3_GM 多键区采样），
   未就绪或合成器音色无缝走 PeriodicWave 波表 / 2-op FM / Juno 立体声合唱引擎。 */
function toneAt(midi, when, dur, vel, a4, tonicPc, t0, polyScale){
  const ctx = audio();
  if(!ctx || !AUDIO_MASTER) return null;
  const safeVel = (vel === undefined || vel === null || !isFinite(+vel)) ? 1 : Math.max(0, +vel);
  const safeDur = (dur === undefined || dur === null || !isFinite(+dur)) ? 0.4 : +dur;
  const T = timbreOf(AUDIO_TIMBRE);
  const now = ctx.currentTime;
  const delay = Math.max(0, isFinite(+when) ? +when : 0);
  const t = (t0 !== undefined && isFinite(t0))
    ? (t0 + delay)
    : Math.max(now + 0.01, now + delay);
  const f = freqFor(midi, a4, tonicPc);
  const nyquist = ctx.sampleRate ? ctx.sampleRate * 0.48 : 20000;
  const k = T.keyScale ? Math.max(0.35, Math.min(1.6, 440 / f)) : 1;
  const pScale = (polyScale !== undefined && isFinite(polyScale) && polyScale > 0) ? polyScale : 1;
  const len = Math.max(0.14, safeDur);
  const chordMicroSpread = pScale < 0.99 ? (((Math.abs(Math.round(midi)) * 5) % 7) * 0.0002) : 0;
  const rawAtt = effectiveAttackSec(T) + chordMicroSpread;
  const att = Math.max(0.005, Math.min(rawAtt, len * 0.85));
  const rel = effectiveReleaseSec(T);

  // 真采样路径（FluidR3_GM 多键区）：未就绪时优雅返回 false 并无缝回退波表引擎
  if(typeof SoundBankEngine !== "undefined" && SoundBankEngine && SoundBankEngine.hasSample(AUDIO_TIMBRE)){
    const sv = SoundBankEngine.playSampleTone(ctx, AUDIO_MASTER, {
      timbre: AUDIO_TIMBRE,
      midi: midi,
      freq: f,
      start: t,
      dur: len,
      vel: safeVel,
      polyScale: pScale,
      attackSec: att,
      releaseSec: rel,
      pitchBend: 0,
    });
    if(sv){
      const cs = attachChorusSend(ctx, T, sv.g);
      if(cs) sv.extraNodes = (sv.extraNodes || []).concat([cs]);
      enforceScheduledPolyLimit(t, now);
      if(sv.oscs[0]) sv.oscs[0].onended = () => cleanupVoice(sv);
      VOICES.push(sv);
      forwardScheduledMidi(midi, safeVel, t, now, len);
      return sv;
    }
  }

  const filt = setupVoiceFilter(ctx, T, f, safeVel, t, k);
  const g = ctx.createGain();
  // 建节点即严格归零：绝不留默认 1.0，防起音相位归零爆音与抢断爆音
  g.gain.value = 0;
  g.gain.setValueAtTime(0, now);
  filt.connect(g); g.connect(AUDIO_MASTER);

  const oscs = [], ogs = [];
  for(const spec of T.oscs){
    const mult = spec[0], amp = spec[1], type = spec[2], centsOff = spec[3] || 0;
    const fr = f * mult * (centsOff ? Math.pow(2, centsOff / 1200) : 1);
    if(oscs.length > 0 && fr >= nyquist) continue;
    const o = ctx.createOscillator(), og = ctx.createGain();
    applyOscWaveform(ctx, o, type);
    o._baseFreq = Math.min(nyquist, fr);
    o.frequency.value = o._baseFreq;
    og.gain.value = amp;
    o.connect(og); og.connect(filt);
    oscs.push(o); ogs.push(og);
  }

  const peak = Math.max(0.0002, T.gain * safeVel * pScale);
  const gateEnd = t + len;
  const attEnd = t + att;
  const sustainEnd = Math.max(attEnd + 0.005, gateEnd);
  const dec = Math.min(T.decay * k, Math.max(0.01, sustainEnd - attEnd));
  const decayEnd = Math.min(attEnd + dec, sustainEnd);
  const holdVal = Math.max(0.0002, peak * T.hold);
  // 自然乐器 Release 延伸在 gateEnd (t + dur) 之后，再经 15ms 严格归零至 0.0 并留 28ms 保护后才停振
  const relEnd = sustainEnd + rel;
  const zeroEnd = relEnd + ZERO_TAIL_SEC;
  const stopAt = zeroEnd + STOP_GUARD_SEC;

  if(t > now) g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, attEnd);
  if(decayEnd > attEnd){
    g.gain.exponentialRampToValueAtTime(holdVal, decayEnd);
  } else {
    g.gain.setValueAtTime(holdVal, decayEnd);
  }
  if(sustainEnd > decayEnd){
    g.gain.setValueAtTime(holdVal, sustainEnd);
  }
  g.gain.exponentialRampToValueAtTime(0.0001, relEnd);
  g.gain.linearRampToValueAtTime(0, zeroEnd);

  const extraSources = [];
  const extraNodes = [];
  const transient = attachHammerTransient(ctx, T, f, t, safeVel, pScale, AUDIO_MASTER, att);
  if(transient){
    extraSources.push.apply(extraSources, transient.sources);
    extraNodes.push.apply(extraNodes, transient.nodes);
  }
  const fm = attachFmModulator(ctx, T, f, oscs[0], t, safeVel, k, stopAt);
  if(fm){
    extraSources.push.apply(extraSources, fm.sources);
    extraNodes.push.apply(extraNodes, fm.nodes);
  }
  const cs = attachChorusSend(ctx, T, g);
  if(cs) extraNodes.push(cs);

  enforceScheduledPolyLimit(t, now);

  const voice = {
    midi: midi,
    g: g,
    oscs: oscs,
    ogs: ogs,
    filt: filt,
    extraSources: extraSources.length ? extraSources : null,
    extraNodes: extraNodes.length ? extraNodes : null,
    start: t,
    gateEnd: gateEnd,
    relEnd: relEnd,
    zeroEnd: zeroEnd,
    stopAt: stopAt,
    end: stopAt + 0.02,
    stopScheduled: false,
    cleaned: false,
  };
  if(oscs[0]) oscs[0].onended = () => cleanupVoice(voice);
  // 基频准时起振，高次泛音附加 0.3..1.1ms 亚毫秒微去相偏移，打散全泛音同相瞬态
  oscs.forEach((o, i) => {
    const partialOffset = i === 0 ? 0 : (0.0003 + (((Math.abs(Math.round(midi)) * 7 + i * 13) % 9) * 0.0001));
    o.start(t + partialOffset);
    o.stop(stopAt);
  });
  VOICES.push(voice);

  forwardScheduledMidi(midi, safeVel, t, now, len);
  return voice;
}

// 兼容老调用点：tone(音高, 延后秒数, 时值, 力度)
function tone(midi, when, dur, vel){
  const a4 = (typeof state !== "undefined" && state.a4) ? state.a4 : A4_DEFAULT;
  return toneAt(midi, when, dur, vel, a4);
}

/* ---------- 实时复音弹奏引擎（PianoTeq 交互核心） ---------- */

function stealForLiveVoice(now){
  pruneVoices();
  // 仅当活跃声部触及 32 声上限时柔和窃取，绝不因少量淡出尾音就硬切正在释放的声音
  while((LIVE_ACTIVE.size + VOICES.length) >= MAX_VOICES){
    // 优先窃取最早的「仅靠延音踏板保持、手指已松开」的声部
    let victim = null;
    for(const v of LIVE_ACTIVE.values()){
      if(!v.held && (!victim || v.start < victim.start)) victim = v;
    }
    if(victim){
      fadeOutLiveVoice(victim, now, STOP_MIN_FADE);
      continue;
    }
    if(VOICES.length > 0){
      const oldSched = VOICES.shift();
      stopOneVoice(oldSched, now, STOP_MIN_FADE);
      continue;
    }
    // 全是当前按住的实时声部：窃取最早起音的那个并做平滑防爆音淡出
    let oldestHeld = null;
    for(const v of LIVE_ACTIVE.values()){
      if(!oldestHeld || v.start < oldestHeld.start) oldestHeld = v;
    }
    if(!oldestHeld) break;
    fadeOutLiveVoice(oldestHeld, now, STOP_MIN_FADE);
  }
  // 淡出尾音队列留足 16 声余量；仅极端连续溢出时加速衰减并等待自然停振，不硬断开爆音
  while(LIVE_RELEASING.length > 16){
    const oldestRel = LIVE_RELEASING.shift();
    if(oldestRel && !oldestRel.cleaned && oldestRel.releaseEnd && now >= oldestRel.releaseEnd){
      cleanupLiveVoice(oldestRel);
    }
  }
}

function liveNoteOn(midi, velocity, opts){
  opts = opts || {};
  const m = Math.round(Number(midi));
  if(!isFinite(m) || m < 0 || m > 127) return null;
  let normVel = 0.85;
  if(velocity !== undefined && velocity !== null && isFinite(Number(velocity))){
    const rawV = Number(velocity);
    if(rawV <= 0){
      liveNoteOff(m, opts);
      return null;
    }
    normVel = rawV > 1 ? Math.min(1, rawV / 127) : Math.max(0.02, rawV);
  }

  const ctx = audio();
  if(!opts.fromMidi) forwardMidiNoteOn(m, normVel, opts.channel || 0);
  if(!ctx || !AUDIO_MASTER) return null;

  const now = ctx.currentTime;
  const timbreKey = (opts.timbre && TIMBRES[opts.timbre]) ? opts.timbre : AUDIO_TIMBRE;
  const T = timbreOf(timbreKey);

  // 同音重击：先柔和切尾（65ms 连续释音）再触发新声部，绝不爆音
  if(LIVE_ACTIVE.has(m)){
    const prev = LIVE_ACTIVE.get(m);
    LIVE_ACTIVE.delete(m);
    fadeOutLiveVoice(prev, now, 0.065);
  }

  stealForLiveVoice(now);

  const t = now + 0.004;
  const f = freqFor(m, opts.a4, opts.tonicPc);
  const nyquist = ctx.sampleRate ? ctx.sampleRate * 0.48 : 20000;
  const k = T.keyScale ? Math.max(0.35, Math.min(1.6, 440 / f)) : 1;
  // 根据当前实时复音数做温和动态缩放，防止多指满按削波
  const livePoly = Math.max(1, LIVE_ACTIVE.size + 1);
  const pScale = 1 / Math.pow(livePoly, 0.25);
  const att = effectiveAttackSec(T);
  const rel = effectiveReleaseSec(T);

  // 真采样实时路径（支持 loopStart/loopEnd 延音与实时弯音）
  if(typeof SoundBankEngine !== "undefined" && SoundBankEngine && SoundBankEngine.hasSample(timbreKey)){
    const sv = SoundBankEngine.playSampleLive(ctx, AUDIO_MASTER, {
      timbre: timbreKey,
      midi: m,
      freq: f,
      start: t,
      vel: normVel,
      polyScale: pScale,
      attackSec: att,
      releaseSec: rel,
      pitchBend: PITCH_BEND_SEMITONES,
    });
    if(sv){
      const cs = attachChorusSend(ctx, T, sv.g);
      if(cs) sv.extraNodes = (sv.extraNodes || []).concat([cs]);
      if(sv.oscs[0]) sv.oscs[0].onended = () => cleanupLiveVoice(sv);
      LIVE_ACTIVE.set(m, sv);
      return sv;
    }
  }

  const filt = setupVoiceFilter(ctx, T, f, normVel, t, k);
  const g = ctx.createGain();
  g.gain.value = 0;
  g.gain.setValueAtTime(0, now);
  g.gain.setValueAtTime(0, t);
  filt.connect(g); g.connect(AUDIO_MASTER);

  const oscs = [], ogs = [];
  for(const spec of T.oscs){
    const mult = spec[0], amp = spec[1], type = spec[2], centsOff = spec[3] || 0;
    const fr = f * mult * (centsOff ? Math.pow(2, centsOff / 1200) : 1);
    if(oscs.length > 0 && fr >= nyquist) continue;
    const o = ctx.createOscillator(), og = ctx.createGain();
    applyOscWaveform(ctx, o, type);
    o._baseFreq = Math.min(nyquist, fr);
    o.frequency.value = o._baseFreq;
    if(PITCH_BEND_SEMITONES !== 0) applyBendToOsc(o, PITCH_BEND_SEMITONES, t);
    og.gain.value = amp;
    o.connect(og); og.connect(filt);
    oscs.push(o); ogs.push(og);
  }

  const peak = Math.max(0.0002, T.gain * normVel * pScale);
  const dec = Math.max(0.02, T.decay * k);
  const holdVal = Math.max(0.0002, peak * T.hold);

  g.gain.linearRampToValueAtTime(peak, t + att);
  g.gain.exponentialRampToValueAtTime(holdVal, t + att + dec);
  if(T.percussive){
    // 钢琴/电钢/拨弦长按时的自然琴弦渐弱
    const tailFloor = Math.max(0.0002, holdVal * 0.12);
    g.gain.exponentialRampToValueAtTime(tailFloor, t + att + dec + 6.5 * k);
  }

  const extraSources = [];
  const extraNodes = [];
  const transient = attachHammerTransient(ctx, T, f, t, normVel, pScale, AUDIO_MASTER, att);
  if(transient){
    extraSources.push.apply(extraSources, transient.sources);
    extraNodes.push.apply(extraNodes, transient.nodes);
  }
  const fm = attachFmModulator(ctx, T, f, oscs[0], t, normVel, k);
  if(fm){
    extraSources.push.apply(extraSources, fm.sources);
    extraNodes.push.apply(extraNodes, fm.nodes);
  }
  const cs = attachChorusSend(ctx, T, g);
  if(cs) extraNodes.push(cs);

  const voice = {
    midi: m,
    timbreKey: timbreKey,
    release: rel,
    velocity: normVel,
    g: g,
    oscs: oscs,
    ogs: ogs,
    filt: filt,
    extraSources: extraSources.length ? extraSources : null,
    extraNodes: extraNodes.length ? extraNodes : null,
    start: t,
    held: true,
    sustained: false,
    releasing: false,
    releaseEnd: 0,
    stopScheduled: false,
    cleaned: false,
  };

  if(oscs[0]) oscs[0].onended = () => cleanupLiveVoice(voice);
  oscs.forEach((o, i) => {
    const partialOffset = i === 0 ? 0 : (0.0003 + (((Math.abs(m) * 7 + i * 13) % 9) * 0.0001));
    o.start(t + partialOffset);
  });
  LIVE_ACTIVE.set(m, voice);
  return voice;
}

function liveNoteOff(midi, opts){
  opts = opts || {};
  const m = Math.round(Number(midi));
  if(!isFinite(m) || m < 0 || m > 127) return false;
  if(!opts.fromMidi) forwardMidiNoteOff(m, opts.channel || 0);

  const voice = LIVE_ACTIVE.get(m);
  if(!voice) return false;
  voice.held = false;
  if(SUSTAIN_DOWN){
    // 真实制音器逻辑：踩住延音踏板松键继续保持发声
    voice.sustained = true;
    return true;
  }
  const now = AUDIO_CTX ? AUDIO_CTX.currentTime : 0;
  const rel = effectiveReleaseSec(timbreOf(voice.timbreKey));
  fadeOutLiveVoice(voice, now, rel);
  return true;
}

function setSustainPedal(down, opts){
  opts = opts || {};
  const next = !!down;
  const prev = SUSTAIN_DOWN;
  SUSTAIN_DOWN = next;

  if(!opts.fromMidi && midiOutputActive()){
    try{ WebMidiBridge.sendCC(64, next ? 127 : 0, opts.channel || 0); }catch(_){}
  }

  if(prev && !next){
    // 抬踏板：统一平滑释放所有手指已松开、仅靠踏板维持的声部
    const now = AUDIO_CTX ? AUDIO_CTX.currentTime : 0;
    const toRelease = [];
    for(const v of LIVE_ACTIVE.values()){
      if(!v.held) toRelease.push(v);
    }
    for(const v of toRelease){
      const rel = effectiveReleaseSec(timbreOf(v.timbreKey));
      fadeOutLiveVoice(v, now, rel);
    }
  }
  return SUSTAIN_DOWN;
}

function getSustainPedal(){
  return SUSTAIN_DOWN;
}

function setPitchBend(semitones){
  const n = Number(semitones);
  PITCH_BEND_SEMITONES = isFinite(n) ? Math.max(-24, Math.min(24, n)) : 0;
  const now = AUDIO_CTX ? AUDIO_CTX.currentTime : 0;
  for(const v of LIVE_ACTIVE.values()){
    if(v.cleaned) continue;
    v.oscs.forEach(o => applyBendToOsc(o, PITCH_BEND_SEMITONES, now));
  }
  for(const v of LIVE_RELEASING){
    if(v.cleaned) continue;
    v.oscs.forEach(o => applyBendToOsc(o, PITCH_BEND_SEMITONES, now));
  }
  return PITCH_BEND_SEMITONES;
}

function getPitchBend(){
  return PITCH_BEND_SEMITONES;
}

function allLiveNotesOff(fade, opts){
  if(fade && typeof fade === "object"){
    opts = fade;
    fade = opts.fade;
  }
  opts = opts || {};
  SUSTAIN_DOWN = false;
  if(!opts.fromMidi && midiOutputActive()){
    try{ WebMidiBridge.sendAllNotesOff(opts.channel || 0); }catch(_){}
  }
  const now = AUDIO_CTX ? AUDIO_CTX.currentTime : 0;
  const defFade = Math.max(0.10, Math.min(0.32, (ENV_RELEASE_MS / 1000) * 0.45));
  const raw = (fade === undefined || fade === null || typeof fade === "boolean") ? defFade : +fade;
  const f = Math.max(LIVE_STOP_MIN_FADE, isFinite(raw) ? raw : defFade);
  const active = Array.from(LIVE_ACTIVE.values());
  LIVE_ACTIVE.clear();
  for(const v of active) fadeOutLiveVoice(v, now, f);
  const releasing = LIVE_RELEASING.slice();
  for(const v of releasing){
    if(!v.cleaned && active.indexOf(v) < 0) fadeOutLiveVoice(v, now, f);
  }
}

function getActiveLiveMidis(){
  return Array.from(LIVE_ACTIVE.keys()).sort((a, b) => a - b);
}

/* ---------- 节拍器与 25ms Lookahead 节拍调度器 ---------- */

const METER_PLAYER_SPECS = {
  "4/4":  { num: 4,  den: 4, groups: [2, 2] },
  "3/4":  { num: 3,  den: 4, groups: [3] },
  "2/4":  { num: 2,  den: 4, groups: [2] },
  "6/8":  { num: 6,  den: 8, groups: [3, 3] },
  "12/8": { num: 12, den: 8, groups: [3, 3, 3, 3] },
  "5/4":  { num: 5,  den: 4, groups: [3, 2] },
  "7/8":  { num: 7,  den: 8, groups: [2, 2, 3] },
};

function meterSpecForPlayer(meter){
  let id = "4/4";
  let rawObj = null;
  if(typeof meter === "string"){
    id = meter;
  } else if(meter && typeof meter === "object"){
    rawObj = meter;
    id = meter.id || "4/4";
  }
  const isBuiltin = Object.prototype.hasOwnProperty.call(METER_PLAYER_SPECS, id);
  const preset = isBuiltin ? METER_PLAYER_SPECS[id] : METER_PLAYER_SPECS["4/4"];
  const num = isBuiltin ? preset.num : ((rawObj && (rawObj.num || rawObj.beats)) || preset.num);
  const den = isBuiltin ? preset.den : ((rawObj && (rawObj.den || rawObj.unit)) || preset.den);
  const clickUnit = 4 / den;
  const barLen = num * clickUnit;
  let groups;
  if(isBuiltin){
    groups = preset.groups;
  } else if(rawObj && Array.isArray(rawObj.groups) && rawObj.groups.length){
    // 自定义拍号：08-core-rhythm 的 groups 以四分拍为单位，按 clickUnit 换算为拍点计数
    groups = rawObj.groups.map(g => Math.max(1, Math.round(Number(g) / clickUnit)));
  } else {
    groups = [num];
  }
  const accents = new Array(num).fill(0);
  accents[0] = 2;
  let cursor = 0;
  for(let i = 0; i < groups.length; i++){
    if(i > 0 && cursor < num) accents[cursor] = 1;
    cursor += groups[i];
  }
  return {
    id: id,
    num: num,
    den: den,
    clicksPerBar: num,
    clickUnit: clickUnit,
    barLen: barLen,
    accents: accents,
  };
}

function normalizeAccentLevel(accent){
  if(accent === true || accent === 2 || accent === "strong") return 2;
  if(accent === 1 || accent === "sub" || accent === "secondary") return 1;
  return 0;
}

// 节拍器单次点击：强拍清脆高音木鱼脉冲、次强拍中音脉冲、弱拍柔和低音脉冲，>=3.5ms 起音并完整归零防 DC 咔哒声
function playMetronomeClick(time, accent){
  const ctx = audio();
  if(!ctx || !AUDIO_MASTER) return null;
  const now = ctx.currentTime;
  const t = (time !== undefined && time !== null && isFinite(Number(time)))
    ? Math.max(now + 0.002, Number(time))
    : (now + 0.005);
  const level = normalizeAccentLevel(accent);
  const freq = level === 2 ? 1320 : (level === 1 ? 1020 : 800);
  const peak = level === 2 ? 0.24 : (level === 1 ? 0.16 : 0.105);
  const dur = level === 2 ? 0.042 : (level === 1 ? 0.036 : 0.030);
  const zeroEnd = t + dur + 0.010;
  const stopAt = zeroEnd + STOP_GUARD_SEC;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = level === 2 ? "triangle" : "sine";
  osc.frequency.value = freq;
  if(typeof osc.frequency.setValueAtTime === "function" && typeof osc.frequency.exponentialRampToValueAtTime === "function"){
    osc.frequency.setValueAtTime(freq * 1.18, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.014);
  }

  g.gain.value = 0;
  g.gain.setValueAtTime(0, now);
  if(t > now) g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.0035);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.gain.linearRampToValueAtTime(0, zeroEnd);

  // 汇入 AUDIO_MASTER 统一受全局主音量与静音控制
  osc.connect(g);
  g.connect(AUDIO_MASTER);

  osc.onended = function(){
    try{ osc.disconnect(); }catch(_){}
    try{ g.disconnect(); }catch(_){}
  };
  osc.start(t);
  osc.stop(stopAt);
  return { time: t, accent: level, freq: freq, zeroEnd: zeroEnd, stopAt: stopAt };
}

function normalizeLookaheadEvents(rawEvents){
  const list = Array.isArray(rawEvents) ? rawEvents : [];
  const out = [];
  for(let i = 0; i < list.length; i++){
    const e = list[i];
    if(!e) continue;
    const atVal = e.at !== undefined ? Number(e.at) : (e.beat !== undefined ? Number(e.beat) : 0);
    const durVal = e.dur !== undefined ? Number(e.dur) : (e.durBeats !== undefined ? Number(e.durBeats) : 1);
    const at = isFinite(atVal) ? Math.max(0, atVal) : 0;
    const dur = isFinite(durVal) && durVal > 0 ? durVal : 1;
    let midis = [];
    if(!e.rest){
      if(Array.isArray(e.midis)){
        midis = e.midis.map(Number).filter(n => isFinite(n) && n >= 0 && n <= 127);
      } else if(e.midi !== undefined && e.midi !== null && isFinite(Number(e.midi))){
        midis = [Number(e.midi)];
      }
    }
    out.push({
      midis: midis,
      at: at,
      dur: dur,
      vel: (e.vel !== undefined && isFinite(Number(e.vel))) ? Number(e.vel) : 0.9,
      step: e.step !== undefined ? e.step : i,
      rest: !!e.rest || midis.length === 0,
      a4: e.a4,
      tonicPc: e.tonicPc,
      raw: e,
    });
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

// 25ms Timer + 120ms Lookahead 精密节拍调度器
function createLookaheadPlayer(opts){
  opts = opts || {};
  const LOOKAHEAD_MS = 25;
  const LOOKAHEAD_WINDOW = 0.12;

  const spec = meterSpecForPlayer(opts.meter || "4/4");
  const normEvents = normalizeLookaheadEvents(opts.events);
  const onStep = typeof opts.onStep === "function" ? opts.onStep : null;
  const onBeat = typeof opts.onBeat === "function" ? opts.onBeat : null;
  const onEnd = typeof opts.onEnd === "function" ? opts.onEnd : null;

  let curBpm = clampBpm(opts.bpm);
  let isLoop = !!opts.loop;
  let useMetronome = !!opts.metronome;

  function clampBpm(b){
    const n = Number(b);
    if(!isFinite(n) || n <= 0) return 100;
    return Math.max(20, Math.min(300, n));
  }

  const hasFixedTotal = opts.totalBeats !== undefined && isFinite(Number(opts.totalBeats)) && Number(opts.totalBeats) > 0;
  let maxEventEnd = 0;
  for(const e of normEvents){
    if(e.at + e.dur > maxEventEnd) maxEventEnd = e.at + e.dur;
  }
  let seqLenBeats = 0;
  if(hasFixedTotal){
    seqLenBeats = Number(opts.totalBeats);
  } else if(normEvents.length > 0){
    if(isLoop){
      seqLenBeats = Math.max(spec.barLen, Math.ceil((maxEventEnd - 1e-6) / spec.barLen) * spec.barLen);
    } else {
      seqLenBeats = Math.max(spec.clickUnit, maxEventEnd);
    }
  } else {
    seqLenBeats = spec.barLen;
  }

  let playing = false;
  let paused = false;
  let timerId = null;
  let anchorTime = 0;
  let anchorBeat = 0;
  let pausedBeat = 0;
  let loopCount = 0;
  let nextEventIdx = 0;
  let nextClickBeat = 0;
  let clickCount = 0;
  let allScheduled = false;
  let playerVoices = [];

  function beatAt(time){
    return anchorBeat + (time - anchorTime) * (curBpm / 60);
  }

  function timeForBeat(beat){
    return anchorTime + (beat - anchorBeat) * (60 / curBpm);
  }

  function clearTimer(){
    if(timerId !== null){
      clearInterval(timerId);
      timerId = null;
    }
  }

  function stopPlayerVoices(fade){
    if(!AUDIO_CTX || !playerVoices.length) return;
    const now = AUDIO_CTX.currentTime;
    const f = Math.max(STOP_MIN_FADE, fade || 0.10);
    const list = playerVoices.slice();
    playerVoices = [];
    for(const v of list){
      if(v && !v.cleaned){
        const vi = VOICES.indexOf(v);
        if(vi >= 0) VOICES.splice(vi, 1);
        stopOneVoice(v, now, f);
      }
    }
  }

  function alignCursorsToBeat(targetBeat){
    if(seqLenBeats > 0 && normEvents.length > 0){
      loopCount = isLoop ? Math.floor((targetBeat + 1e-9) / seqLenBeats) : 0;
      const inLoopBeat = targetBeat - loopCount * seqLenBeats;
      nextEventIdx = 0;
      while(nextEventIdx < normEvents.length && normEvents[nextEventIdx].at < inLoopBeat - 1e-6){
        nextEventIdx++;
      }
      if(nextEventIdx >= normEvents.length){
        if(isLoop){
          nextEventIdx = 0;
          loopCount++;
          allScheduled = false;
        } else {
          allScheduled = true;
        }
      } else {
        allScheduled = false;
      }
    } else {
      loopCount = 0;
      nextEventIdx = 0;
      allScheduled = false;
    }
    const clicksSoFar = Math.ceil((targetBeat - 1e-9) / spec.clickUnit);
    clickCount = Math.max(0, clicksSoFar);
    nextClickBeat = clickCount * spec.clickUnit;
  }

  function tick(){
    if(!playing || !AUDIO_CTX) return;
    const now = AUDIO_CTX.currentTime;
    const horizonTime = now + LOOKAHEAD_WINDOW;
    const horizonBeat = beatAt(horizonTime);

    // 1) 排程 120ms 视窗内的节拍器点击与 onBeat 回调
    while(nextClickBeat <= horizonBeat + 1e-9){
      if(!isLoop && normEvents.length > 0 && nextClickBeat >= (loopCount + 1) * seqLenBeats - 1e-9) break;
      const clickTime = Math.max(now, timeForBeat(nextClickBeat));
      const bar = Math.floor((nextClickBeat + 1e-9) / spec.barLen);
      const posInBar = ((nextClickBeat % spec.barLen) + spec.barLen) % spec.barLen;
      const beatInBar = Math.round(posInBar / spec.clickUnit) % spec.clicksPerBar;
      const accent = spec.accents[beatInBar] || 0;
      if(useMetronome) playMetronomeClick(clickTime, accent);
      if(onBeat){
        try{
          onBeat({
            beatIndex: clickCount,
            bar: bar,
            beatInBar: beatInBar,
            accent: accent,
            time: clickTime,
            beat: nextClickBeat,
          });
        }catch(_){}
      }
      nextClickBeat += spec.clickUnit;
      clickCount++;
    }

    // 2) 排程 120ms 视窗内的音符事件
    while(normEvents.length > 0 && !allScheduled){
      const ev = normEvents[nextEventIdx];
      const evAbsBeat = loopCount * seqLenBeats + ev.at;
      if(evAbsBeat > horizonBeat + 1e-9) break;
      const evTime = Math.max(now, timeForBeat(evAbsBeat));
      const evDurSec = Math.max(0.05, ev.dur * (60 / curBpm));

      if(!ev.rest && ev.midis.length > 0){
        const polyScale = 1 / Math.sqrt(ev.midis.length);
        for(const m of ev.midis){
          const v = toneAt(
            m,
            0,
            evDurSec,
            ev.vel,
            ev.a4 !== undefined ? ev.a4 : opts.a4,
            ev.tonicPc !== undefined ? ev.tonicPc : opts.tonicPc,
            evTime,
            polyScale
          );
          if(v) playerVoices.push(v);
        }
      }

      if(onStep){
        try{
          onStep({
            step: ev.step,
            index: nextEventIdx,
            loop: loopCount,
            beat: evAbsBeat,
            time: evTime,
            event: ev.raw,
          });
        }catch(_){}
      }

      nextEventIdx++;
      if(nextEventIdx >= normEvents.length){
        if(isLoop){
          nextEventIdx = 0;
          loopCount++;
        } else {
          allScheduled = true;
        }
      }
    }

    // 清理已完成的局部声部引用
    if(playerVoices.length > 32){
      playerVoices = playerVoices.filter(v => v && !v.cleaned);
    }

    // 3) 非循环模式结束检测
    if(!isLoop && normEvents.length > 0 && allScheduled){
      const endTime = timeForBeat((loopCount + 1) * seqLenBeats);
      if(now >= endTime - 0.005){
        clearTimer();
        playing = false;
        paused = false;
        if(onEnd){
          try{ onEnd(); }catch(_){}
        }
      }
    }
  }

  function start(){
    const ctx = audio();
    if(!ctx) return false;
    clearTimer();
    stopPlayerVoices(0.10);
    playing = true;
    paused = false;
    pausedBeat = 0;
    anchorBeat = 0;
    anchorTime = ctx.currentTime + 0.02;
    loopCount = 0;
    nextEventIdx = 0;
    nextClickBeat = 0;
    clickCount = 0;
    allScheduled = false;
    tick();
    if(playing) timerId = setInterval(tick, LOOKAHEAD_MS);
    return true;
  }

  function pause(){
    if(!playing) return false;
    const now = AUDIO_CTX ? AUDIO_CTX.currentTime : anchorTime;
    pausedBeat = Math.max(0, beatAt(now));
    clearTimer();
    stopPlayerVoices(0.10);
    playing = false;
    paused = true;
    return true;
  }

  function resume(){
    if(!paused) return false;
    const ctx = audio();
    if(!ctx) return false;
    playing = true;
    paused = false;
    anchorBeat = pausedBeat;
    anchorTime = ctx.currentTime + 0.015;
    alignCursorsToBeat(pausedBeat);
    tick();
    if(playing) timerId = setInterval(tick, LOOKAHEAD_MS);
    return true;
  }

  function stop(){
    clearTimer();
    stopPlayerVoices(0.10);
    playing = false;
    paused = false;
    pausedBeat = 0;
    anchorBeat = 0;
    loopCount = 0;
    nextEventIdx = 0;
    nextClickBeat = 0;
    clickCount = 0;
    allScheduled = false;
  }

  function setBpm(newBpm){
    const next = clampBpm(newBpm);
    if(playing && AUDIO_CTX){
      const now = AUDIO_CTX.currentTime;
      anchorBeat = Math.max(0, beatAt(now));
      anchorTime = now;
    }
    curBpm = next;
    return curBpm;
  }

  function setMetronome(on){
    useMetronome = !!on;
    return useMetronome;
  }

  function setLoop(on){
    isLoop = !!on;
    if(isLoop){
      if(!hasFixedTotal && normEvents.length > 0 && loopCount === 0){
        seqLenBeats = Math.max(spec.barLen, Math.ceil((maxEventEnd - 1e-6) / spec.barLen) * spec.barLen);
      }
      if(normEvents.length > 0 && allScheduled){
        allScheduled = false;
        if(nextEventIdx >= normEvents.length){
          nextEventIdx = 0;
          loopCount++;
        }
        if(playing) tick();
      }
    } else if(normEvents.length > 0 && !allScheduled && nextEventIdx === 0 && loopCount > 0){
      // 已排完上一轮全部音符、尚未进入新一轮时关闭循环：结束在上一轮末尾
      loopCount--;
      nextEventIdx = normEvents.length;
      allScheduled = true;
    }
    return isLoop;
  }

  function getCurrentBeat(){
    if(paused) return pausedBeat;
    if(!playing || !AUDIO_CTX) return 0;
    return Math.max(0, beatAt(AUDIO_CTX.currentTime));
  }

  return {
    start: start,
    pause: pause,
    resume: resume,
    stop: stop,
    setBpm: setBpm,
    getBpm: function(){ return curBpm; },
    setMetronome: setMetronome,
    setLoop: setLoop,
    isPlaying: function(){ return playing; },
    isPaused: function(){ return paused; },
    getCurrentBeat: getCurrentBeat,
    _tick: tick,
  };
}

/* ---------- 批量事件排程 ---------- */

// 计算某事件起音时刻的同时发声数，用于 1/sqrt(poly) 柔顺增益归一
function eventPolyAt(events, ev){
  const at = ev.at || 0;
  let c = 0;
  for(const o of events){
    const oa = o.at || 0;
    const od = Math.max(0.14, isFinite(+o.dur) ? +o.dur : 0.4);
    if(oa <= at + 0.025 && oa + od > at) c++;
  }
  return Math.max(1, c);
}

// 把一份计划一次性排进时间线（单次捕获 t0 防量子漂移，suspended 时等待 resume 再排程）
// tonicPc 可选：覆盖本次播放的纯律参照主音（听辨测验用），不改全局 TUNING_ROOT
function playEvents(events, a4, tonicPc){
  if(!events || !events.length) return;
  const ctx = audio(true);
  if(!ctx) return;
  stopVoices(0.11);
  const gen = PLAY_GEN;
  const schedule = () => {
    if(gen !== PLAY_GEN || !AUDIO_CTX || AUDIO_CTX.state === "closed") return;
    const t0 = AUDIO_CTX.currentTime + 0.025;
    events.forEach(e => {
      const poly = eventPolyAt(events, e);
      toneAt(e.midi, e.at, e.dur, e.vel, a4, tonicPc, t0, 1 / Math.sqrt(poly));
    });
  };
  if((ctx.state === "suspended" || ctx.state === "interrupted") && typeof ctx.resume === "function"){
    try{
      const p = ctx.resume();
      if(p && typeof p.then === "function"){
        p.then(schedule, schedule);
        return;
      }
    }catch(_){}
  }
  schedule();
}

/* ---------- 持续主音（drone）：垫在下面当调性锚点 ---------- */

let DRONE = null;

// 主音落在哪：C3 附近，不跟着八度开关跑（否则低到听不清）
function droneMidi(tonicPc){
  const pc = tonicPc === undefined || tonicPc === null
    ? (typeof tonicObj === "function" ? tonicObj().pc : 0)
    : tonicPc;
  return 48 + ((pc % 12) + 12) % 12;
}

function droneOn(tonicPc, a4){
  const midi = droneMidi(tonicPc);
  const refA4 = (a4 === undefined || a4 === null)
    ? (typeof state !== "undefined" && state.a4 ? state.a4 : A4_DEFAULT)
    : a4;
  // A4 变了也要重建振荡器，否则 drone 留在旧频率、与已移调的上层音刺耳失谐
  if(DRONE && DRONE.midi === midi && DRONE.a4 === refA4) return;
  droneOff();
  const ctx = audio();
  if(!ctx || !AUDIO_MASTER) return;
  const f = freqOf(midi, refA4);
  const filt = ctx.createBiquadFilter();
  filt.type = "lowpass"; filt.frequency.value = 1100;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.value = 0.0001;
  g.gain.setValueAtTime(0.0001, t);
  const oscs = [], ogs = [];
  // 稍微失谐的双主音 + 弱八度 + 极弱十二度：听上去像风箱，不像合成器
  [[f, "sine", -4, 1], [f, "sine", 4, 1], [f * 2, "sine", 2, 0.34], [f * 3, "sine", -2, 0.12]]
    .forEach(([fr, type, cents, amp]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type;
      o.frequency.value = fr * Math.pow(2, cents / 1200);
      og.gain.value = amp;
      o.connect(og); og.connect(filt); o.start(t); oscs.push(o); ogs.push(og);
    });
  filt.connect(g); g.connect(AUDIO_MASTER);
  g.gain.linearRampToValueAtTime(0.085, t + 0.7);
  DRONE = {midi: midi, a4: refA4, g: g, oscs: oscs, ogs: ogs, filt: filt};
}

function droneOff(){
  if(!DRONE) return;
  const d = DRONE;
  DRONE = null;
  const ctx = AUDIO_CTX;
  const disconnectDrone = () => {
    d.oscs.forEach(o => { try{ o.disconnect(); }catch(_){} });
    (d.ogs || []).forEach(og => { try{ og.disconnect(); }catch(_){} });
    try{ d.filt.disconnect(); }catch(_){}
    try{ d.g.disconnect(); }catch(_){}
  };
  if(!ctx || ctx.state === "closed"){
    d.oscs.forEach(o => { try{ o.stop(); }catch(_){} });
    disconnectDrone();
    return;
  }
  const t = ctx.currentTime;
  try{
    const res = smoothReleaseGain(d.g.gain, t, 0.45);
    if(d.oscs[0]) d.oscs[0].onended = disconnectDrone;
    d.oscs.forEach(o => { try{ o.stop(res.stopAt); }catch(_){} });
  }catch(_){
    disconnectDrone();
  }
}

function droneIsOn(){ return !!DRONE; }

/* ---------- 应用层薄壳：取当前设置 -> 算计划 -> 发声 ---------- */
function withTune(opts){
  const o = Object.assign({}, opts || {});
  if(o.oct === undefined) o.oct = state.oct;
  if(o.a4 === undefined) o.a4 = state.a4;
  return o;
}
function playChord(rootAbs, tonesAbs, opts){
  const o = withTune(opts);
  playEvents(planChord(rootAbs, tonesAbs, o), o.a4);
}
function playDegree(mode, idx, tonic, opts){
  const o = withTune(opts);
  playEvents(planDegree(mode, idx, tonic, o), o.a4);
}

function playScale(m, t, opts){
  const o = withTune(opts);
  playEvents(planScale(m, t, o), o.a4);
}
