/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// PianoTeq 桌面实时钢琴演奏台单测
// 跑法：node --test tests/stage.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const jsDir = join(here, "..", "src", "js");

globalThis.localStorage = {
  d: {},
  getItem(k){ return Object.prototype.hasOwnProperty.call(this.d, k) ? this.d[k] : null; },
  setItem(k, v){ this.d[k] = String(v); },
  removeItem(k){ delete this.d[k]; },
  clear(){ this.d = {}; },
};

const FILES = [
  "00-core-pitch.js",
  "01-core-scales.js",
  "02-core-chords.js",
  "03-core-theory.js",
  "06b-ui-icons.js",
  "11-webmidi-bridge.js",
  "47b-ui-piano-stage.js",
];

function createStageHarness(opts){
  opts = opts || {};
  const tonicIdx = opts.tonicIdx || 0;
  const modeId = opts.modeId || "ion";
  const shim = `
    const __els = new Map();
    const __winListeners = {};
    function __makeEl(id, extra){
      const cls = new Set();
      const attrs = {};
      const styles = {};
      const listeners = {};
      return Object.assign({
        id: id || "",
        tagName: "DIV",
        classList: {
          add(c){ cls.add(c); },
          remove(c){ cls.delete(c); },
          toggle(c, f){
            if(f === undefined){ if(cls.has(c)) cls.delete(c); else cls.add(c); }
            else if(f) cls.add(c); else cls.delete(c);
          },
          contains(c){ return cls.has(c); },
        },
        style: {
          setProperty(k, v){ styles[k] = v; },
          removeProperty(k){ delete styles[k]; },
          _map: styles,
        },
        dataset: {},
        innerHTML: "",
        textContent: "",
        value: "",
        disabled: false,
        options: [],
        setAttribute(k, v){ attrs[k] = String(v); },
        getAttribute(k){ return attrs[k]; },
        addEventListener(ev, fn){ (listeners[ev] = listeners[ev] || []).push(fn); },
        removeEventListener(){},
        dispatchEvent(ev){
          const t = typeof ev === "string" ? ev : (ev && ev.type);
          (listeners[t] || []).forEach(fn => fn(ev));
        },
        querySelectorAll(sel){
          if(this.id === "ptqKeyboard" && sel === "[data-midi]"){
            return this._parsedKeys || [];
          }
          return [];
        },
        _listeners: listeners,
      }, extra || {});
    }
    function __getEl(id){
      if(!__els.has(id)) __els.set(id, __makeEl(id));
      return __els.get(id);
    }
    // 拦截 #ptqKeyboard.innerHTML，把每个带 data-midi 的键解析为可查类名的元素桩
    const __kb = __makeEl("ptqKeyboard");
    let __kbHtml = "";
    Object.defineProperty(__kb, "innerHTML", {
      get(){ return __kbHtml; },
      set(v){
        __kbHtml = String(v || "");
        const list = [];
        const re = /<div class="([^"]+)" style="[^"]*" data-midi="(\\d+)" data-pc="(\\d+)" data-note="([^"]+)"/g;
        let m;
        while((m = re.exec(__kbHtml)) !== null){
          const el = __makeEl("k-" + m[2]);
          m[1].split(/\\s+/).filter(Boolean).forEach(c => el.classList.add(c));
          el.dataset.midi = m[2];
          el.dataset.pc = m[3];
          el.dataset.note = m[4];
          list.push(el);
        }
        __kb._parsedKeys = list;
      },
    });
    __els.set("ptqKeyboard", __kb);

    let __dialogOpen = false;
    const document = {
      body: { dataset: { view: "stage" } },
      getElementById: (id) => __getEl(id),
      querySelector: (sel) => (sel === "dialog[open]" && __dialogOpen ? { open: true } : null),
      querySelectorAll: () => [],
      _setDialogOpen(v){ __dialogOpen = !!v; },
    };
    const window = {
      addEventListener(ev, fn){ (__winListeners[ev] = __winListeners[ev] || []).push(fn); },
      removeEventListener(){},
      _emit(ev, payload){
        (__winListeners[ev] || []).forEach(fn => fn(payload));
      },
    };
    const uiRegister = () => {};
    const state = { a4: 440, timbre: "grand", stageSpan: 61, stageGuide: true, stageKeys: true, attackMs: 15, releaseMs: 320 };
    const __storeLog = [];
    const store = {
      set(k, v){ state[k] = v; __storeLog.push({k, v}); return v; },
      get(k){ return state[k]; },
    };
    const activeMode = () => MODES.find(m => m.id === "${modeId}") || MODES[0];
    const tonicObj = () => TONICS[${tonicIdx}];
    const __audioLog = [];
    let __sustainState = false;
    let __pitchBend = 0;
    let __timbre = "grand";
    let __reverb = 0.2;
    let __attackMs = 15;
    let __releaseMs = 320;
    let __captured = null;
    const liveNoteOn = (m, vel, o) => { __audioLog.push({type:"on", m, vel, opts: o}); };
    const liveNoteOff = (m, o) => { __audioLog.push({type:"off", m, opts: o}); };
    const setSustainPedal = (down, o) => { __sustainState = !!down; __audioLog.push({type:"sustain", down: !!down, opts: o}); return __sustainState; };
    const setPitchBend = (st) => { __pitchBend = st; __audioLog.push({type:"bend", st}); return st; };
    const allLiveNotesOff = (fade, opts) => { __sustainState = false; __audioLog.push({type:"alloff", fade, opts}); };
    const setTimbre = (t) => { __timbre = t; };
    const getTimbre = () => __timbre;
    const setReverbMix = (v) => { __reverb = v; };
    const getReverbMix = () => __reverb;
    const setEnvAttack = (ms) => { __attackMs = Math.max(5, Math.min(250, Math.round(Number(ms)))); return __attackMs; };
    const getEnvAttack = () => __attackMs;
    const setEnvRelease = (ms) => { __releaseMs = Math.max(60, Math.min(2000, Math.round(Number(ms)))); return __releaseMs; };
    const getEnvRelease = () => __releaseMs;
    const deckCaptureMidis = (midis) => { __captured = midis.slice(); return true; };
  `;
  const code = shim
    + FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n")
    + `\nreturn {
      stage, buildStagePianoLayout, velocityFromKeyY, QWERTY_NOTE_MAP, qwertyMidiForCode,
      renderPianoStage, isPianoStageActive, syncPianoStageTheme,
      stageNoteOn, stageNoteOff, setStageSustain, stageAllNotesOff, stageCaptureToDeck,
      handleStageMidiMessage, shiftStageOct, getStageActiveMidis,
      __getEl, window, document, __audioLog, __storeLog, state,
      getCaptured: () => __captured,
      getPitchBend: () => __pitchBend,
      getSustain: () => __sustainState,
      getEnvAttack, getEnvRelease,
      WebMidiBridge,
    };`;
  const fn = new Function(code);
  return fn();
}

test("演奏台：49 / 61 / 88 键布局键数、音域与黑键非对称偏心偏移正确", () => {
  const H = createStageHarness();
  const l49 = H.buildStagePianoLayout(49, 0);
  assert.equal(l49.totalKeys, 49);
  assert.equal(l49.lo, 36); // C2
  assert.equal(l49.hi, 84); // C6
  assert.equal(l49.whiteCount, 29);
  assert.equal(l49.blackCount, 20);

  const l61 = H.buildStagePianoLayout(61, 0);
  assert.equal(l61.totalKeys, 61);
  assert.equal(l61.lo, 36); // C2
  assert.equal(l61.hi, 96); // C7
  assert.equal(l61.whiteCount, 36);
  assert.equal(l61.blackCount, 25);

  const l88 = H.buildStagePianoLayout(88, 0);
  assert.equal(l88.totalKeys, 88);
  assert.equal(l88.lo, 21); // A0
  assert.equal(l88.hi, 108); // C8
  assert.equal(l88.whiteCount, 52);
  assert.equal(l88.blackCount, 36);

  // 黑键宽度为白键 58%，且 C#/D#/F#/A# 具有非对称偏心偏移
  assert.ok(Math.abs(l61.blackWidthPct - l61.whiteWidthPct * 0.58) < 1e-6);
  const cs = l61.blacks.find(k => k.pc === 1);
  const ds = l61.blacks.find(k => k.pc === 3);
  const gs = l61.blacks.find(k => k.pc === 8);
  assert.ok(cs.offset < 0 && ds.offset > 0 && gs.offset === 0, "C# 偏左、D# 偏右、G# 居中");

  // 八度移位：49 键随八度移动音域，88 键保持全钢琴 A0–C8
  const l49Up = H.buildStagePianoLayout(49, 1);
  assert.equal(l49Up.lo, 48);
  assert.equal(l49Up.hi, 96);
  const l88Up = H.buildStagePianoLayout(88, 1);
  assert.equal(l88Up.lo, 21);
  assert.equal(l88Up.hi, 108);

  // 确认渲染时为 #ptqKeyboard 切 .span-61
  H.renderPianoStage();
  assert.equal(H.__getEl("ptqKeyboard").classList.contains("span-61"), true);
});

test("演奏台：点击键面纵深 y 映射到 0.35..1.0 力度", () => {
  const H = createStageHarness();
  assert.equal(H.velocityFromKeyY(0), 0.35);
  assert.equal(H.velocityFromKeyY(1), 1);
  assert.ok(Math.abs(H.velocityFromKeyY(0.5) - 0.675) < 1e-6);
  assert.equal(H.velocityFromKeyY(-0.4), 0.35, "越界负值应夹取到 0.35");
  assert.equal(H.velocityFromKeyY(1.8), 1, "越界大于 1 应夹取到 1.0");
});

test("演奏台：双排 QWERTY 键盘映射、Space 延音踏板与 [ / ] 八度移位", () => {
  const H = createStageHarness();
  H.renderPianoStage();
  assert.equal(H.isPianoStageActive(), true);
  assert.equal(H.qwertyMidiForCode("KeyZ"), 48, "下排 Z = C3");
  assert.equal(H.qwertyMidiForCode("KeyQ"), 60, "上排 Q = C4");
  assert.equal(H.qwertyMidiForCode("KeyE"), 64, "上排 E = E4");
  assert.equal(H.qwertyMidiForCode("KeyT"), 67, "上排 T = G4");

  // 按下 Q + E + T -> 识别 C 大三和弦
  const noop = { preventDefault(){} };
  H.window._emit("keydown", Object.assign({code: "KeyQ", repeat: false}, noop));
  H.window._emit("keydown", Object.assign({code: "KeyE", repeat: false}, noop));
  H.window._emit("keydown", Object.assign({code: "KeyT", repeat: false}, noop));
  assert.deepEqual(H.getStageActiveMidis(), [60, 64, 67]);
  assert.equal(H.__getEl("ptqChordSym").textContent, "C");

  // 踩 Space 延音后松开按键，和弦仍保持在 HUD 中，抬 Space 才释放
  H.window._emit("keydown", Object.assign({code: "Space", repeat: false}, noop));
  assert.equal(H.getSustain(), true);
  assert.equal(H.__getEl("ptqPedalLed").classList.contains("on"), true);
  H.window._emit("keyup", Object.assign({code: "KeyQ"}, noop));
  H.window._emit("keyup", Object.assign({code: "KeyE"}, noop));
  H.window._emit("keyup", Object.assign({code: "KeyT"}, noop));
  assert.deepEqual(H.getStageActiveMidis(), [60, 64, 67], "延音踏板踩住时应保持和弦");
  assert.equal(H.stageCaptureToDeck(), true);
  assert.deepEqual(H.getCaptured(), [60, 64, 67]);

  H.window._emit("keyup", Object.assign({code: "Space"}, noop));
  assert.equal(H.getSustain(), false);
  assert.deepEqual(H.getStageActiveMidis(), [], "松开延音踏板后应释放全部延音键");

  // ] 升八度、[ 降八度
  H.window._emit("keydown", Object.assign({code: "BracketRight", repeat: false}, noop));
  assert.equal(H.stage.oct, 1);
  assert.equal(H.qwertyMidiForCode("KeyQ"), 72, "升八度后 Q = C5");
  H.window._emit("keydown", Object.assign({code: "BracketLeft", repeat: false}, noop));
  assert.equal(H.stage.oct, 0);
});

test("演奏台：调式引导灯按当前 activeMode 与主音点亮主音/调内音/特征音", () => {
  // D 多利亚（dor, tonic=D -> pc=2）：主音 D(2)，特征音自然六度 B(11)，调内音含 E(4) F(5) G(7) A(9) C(0)
  const H = createStageHarness({modeId: "dor", tonicIdx: 2});
  H.renderPianoStage();
  const d4 = H.stage.keyEls.get(62);  // D4
  const b4 = H.stage.keyEls.get(71);  // B4 (多利亚特征音 ♮6)
  const f4 = H.stage.keyEls.get(65);  // F4 (调内小三度)
  const fs4 = H.stage.keyEls.get(66); // F#4 (调外音)
  assert.ok(d4.classList.contains("guide-tonic"), "D4 应亮主音灯");
  assert.ok(b4.classList.contains("guide-char"), "B4 应亮特征音灯");
  assert.ok(f4.classList.contains("guide-in"), "F4 应亮调内音灯");
  assert.equal(fs4.classList.contains("guide-in"), false, "F#4 不应亮引导灯");
  assert.equal(fs4.classList.contains("guide-tonic"), false);
  assert.equal(fs4.classList.contains("guide-char"), false);
});

test("演奏台：WebMIDI 输入联动 NoteOn/Off 力度着色、CC64 延音、PitchBend 与 LED 闪烁", () => {
  const H = createStageHarness();
  H.renderPianoStage();
  // 模拟外接 MIDI 弹入 Dm7 (D4=62, F4=65, A4=69, C5=72)
  H.handleStageMidiMessage({type: "noteon", midi: 62, velocity: 0.3, channel: 0});
  H.handleStageMidiMessage({type: "noteon", midi: 65, velocity: 0.6, channel: 0});
  H.handleStageMidiMessage({type: "noteon", midi: 69, velocity: 0.92, channel: 0});
  H.handleStageMidiMessage({type: "noteon", midi: 72, velocity: 0.85, channel: 0});

  assert.equal(H.__getEl("ptqMidiLed").classList.contains("flash"), true, "收到 MIDI 消息应点亮信号灯");
  assert.equal(H.stage.keyEls.get(62).classList.contains("vel-soft"), true, "低力度应标 vel-soft");
  assert.equal(H.stage.keyEls.get(65).classList.contains("vel-med"), true, "中力度应标 vel-med");
  assert.equal(H.stage.keyEls.get(69).classList.contains("vel-hard"), true, "高力度应标 vel-hard");
  assert.equal(H.__getEl("ptqChordSym").textContent, "Dm7");

  // 确认 fromMidi:true 防回环标记透传给音频引擎
  const lastOn = H.__audioLog.find(x => x.type === "on" && x.m === 62);
  assert.equal(lastOn.opts.fromMidi, true);

  // PitchBend 透传
  H.handleStageMidiMessage({type: "pitchbend", semitones: 1.5, channel: 0});
  assert.equal(H.getPitchBend(), 1.5);

  // AllNotesOff 清空状态并透传 fromMidi:true 防回显风暴
  H.handleStageMidiMessage({type: "allnotesoff", channel: 0});
  assert.deepEqual(H.getStageActiveMidis(), []);
  const allOffEv = H.__audioLog.filter(x => x.type === "alloff").pop();
  assert.equal(allOffEv && allOffEv.opts && allOffEv.opts.fromMidi, true, "入站 CC123 应透传 fromMidi:true");

  // 弹窗开启时阻断 QWERTY 弹奏
  H.document._setDialogOpen(true);
  H.window._emit("keydown", {code: "KeyQ", repeat: false, preventDefault(){}});
  assert.deepEqual(H.getStageActiveMidis(), [], "dialog[open] 时不得触发琴键");
  H.document._setDialogOpen(false);
});


test("演奏台：#ptqAttack 与 #ptqRelease 双向同步音频引擎、store 与设置面板数值框", () => {
  const H = createStageHarness();
  H.renderPianoStage();

  const ptqAtt = H.__getEl("ptqAttack");
  const ptqRel = H.__getEl("ptqRelease");
  const setAtt = H.__getEl("setAttack");
  const setRel = H.__getEl("setRelease");

  assert.equal(ptqAtt.value, "15", "renderPianoStage 应同步默认 Attack 15ms");
  assert.equal(ptqRel.value, "320", "renderPianoStage 应同步默认 Release 320ms");
  assert.equal(ptqAtt.classList.contains("scrub-num"), true, "#ptqAttack 应接入 bindScrubNumber");
  assert.equal(ptqRel.classList.contains("scrub-num"), true, "#ptqRelease 应接入 bindScrubNumber");

  // 拖调/输入 Attack = 45ms
  ptqAtt.value = "45";
  ptqAtt.dispatchEvent({type: "input"});
  assert.equal(H.getEnvAttack(), 45);
  assert.equal(H.state.attackMs, 45);
  assert.equal(setAtt.value, "45", "应同步更新设置弹窗 #setAttack");
  assert.equal(globalThis.localStorage.getItem("mlab-attack"), "45");

  // 拖调/输入 Release = 680ms
  ptqRel.value = "680";
  ptqRel.dispatchEvent({type: "input"});
  assert.equal(H.getEnvRelease(), 680);
  assert.equal(H.state.releaseMs, 680);
  assert.equal(setRel.value, "680", "应同步更新设置弹窗 #setRelease");
  assert.equal(globalThis.localStorage.getItem("mlab-release"), "680");

  // 越界值钳制
  ptqAtt.value = "999";
  ptqAtt.dispatchEvent({type: "change"});
  assert.equal(H.getEnvAttack(), 250, "Attack 上限应钳制在 250ms");
  assert.equal(setAtt.value, "250");

  ptqRel.value = "10";
  ptqRel.dispatchEvent({type: "change"});
  assert.equal(H.getEnvRelease(), 60, "Release 下限应钳制在 60ms");
  assert.equal(setRel.value, "60");

  globalThis.localStorage.clear();
});
