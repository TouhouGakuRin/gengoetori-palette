/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
// PianoTeq 桌面实时钢琴演奏台单测
// 跑法：node --test tests/stage.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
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

const BASE_FILES = [
  "00-core-pitch.js",
  "01-core-scales.js",
  "02-core-chords.js",
  "03-core-theory.js",
  "03b-core-harmony-func.js",
  "06b-ui-icons.js",
  "11-webmidi-bridge.js",
  "47b-ui-piano-stage.js",
];
const FILES = BASE_FILES.filter(f => existsSync(join(jsDir, f)));
const HAS_REAL_HARMONY_FUNC = existsSync(join(jsDir, "03b-core-harmony-func.js"));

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
          if(this._children && this._children[sel]){
            return this._children[sel];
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
    // 预置分段按钮子项，支持点击切换大/小调与 TSD/级数
    const __fmMajor = __makeEl("fm-major", { dataset: { mode: "major" } });
    const __fmMinor = __makeEl("fm-minor", { dataset: { mode: "minor" } });
    __els.set("ptqFuncMode", __makeEl("ptqFuncMode", { _children: { "[data-mode]": [__fmMajor, __fmMinor] } }));
    const __fnTsd = __makeEl("fn-tsd", { dataset: { notation: "tsd" } });
    const __fnRoman = __makeEl("fn-roman", { dataset: { notation: "roman" } });
    __els.set("ptqFuncNotation", __makeEl("ptqFuncNotation", { _children: { "[data-notation]": [__fnTsd, __fnRoman] } }));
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
    const __bodyCls = new Set();
    const __rootStyles = {};
    const document = {
      documentElement: {
        style: {
          setProperty(k, v){ __rootStyles[k] = String(v); },
          removeProperty(k){ delete __rootStyles[k]; },
          getPropertyValue(k){ return __rootStyles[k] || ""; },
          _map: __rootStyles,
        },
      },
      body: {
        dataset: { view: "stage" },
        classList: {
          add(c){ __bodyCls.add(c); },
          remove(c){ __bodyCls.delete(c); },
          toggle(c, f){
            if(f === undefined){ if(__bodyCls.has(c)) __bodyCls.delete(c); else __bodyCls.add(c); }
            else if(f) __bodyCls.add(c); else __bodyCls.delete(c);
          },
          contains(c){ return __bodyCls.has(c); },
        },
      },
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
    const state = {
      a4: 440, timbre: "grand", stageSpan: 61, stageGuide: true, stageKeys: true, stagePinned: false,
      volume: 100, attackMs: 15, releaseMs: 320,
      chordShowSymbol: true, chordShowFunc: true, funcKeyMode: "major", funcNotation: "tsd", trailMinNotes: 1,
    };
    const __storeLog = [];
    const store = {
      set(k, v){ state[k] = v; __storeLog.push({k, v}); return v; },
      get(k){ return state[k]; },
    };
    const activeMode = () => MODES.find(m => m.id === "${modeId}") || MODES[0];
    const tonicObj = () => TONICS[${tonicIdx}];
    const __audioLog = [];
    const __liveBroadcastLog = [];
    const __drawGrandCalls = [];
    let __sustainState = false;
    let __pitchBend = 0;
    let __timbre = "grand";
    let __reverb = 0.2;
    let __volume = 100;
    let __muted = false;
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
    const setMasterVolume = (v) => { __volume = Math.max(0, Math.min(150, Math.round(Number(v)))); return __volume; };
    const getMasterVolume = () => __volume;
    const applyMasterVolume = (v, muted) => { __volume = setMasterVolume(v); __muted = !!muted; state.volume = __volume; return __volume; };
    const setEnvAttack = (ms) => { __attackMs = Math.max(5, Math.min(250, Math.round(Number(ms)))); return __attackMs; };
    const getEnvAttack = () => __attackMs;
    const setEnvRelease = (ms) => { __releaseMs = Math.max(60, Math.min(2000, Math.round(Number(ms)))); return __releaseMs; };
    const getEnvRelease = () => __releaseMs;
    const notifyGlobalLiveMidis = (midis, meta) => { __liveBroadcastLog.push({midis: midis.slice(), meta}); };
    const deckCaptureMidis = (midis) => { __captured = midis.slice(); return true; };
    const drawGrand = (tre, bas, opts) => {
      __drawGrandCalls.push({tre, bas, opts});
      return { W: 420.4, H: 180.2, markup: '<g class="mock-grand" data-cols="' + tre.length + '"></g>' };
    };
    ${!HAS_REAL_HARMONY_FUNC ? `
    function analyzeChordFunction(chordOrMidis, tonicPc, o){
      o = o || {};
      const keyMode = o.keyMode === "minor" ? "minor" : "major";
      const notation = o.notation === "roman" ? "roman" : "tsd";
      const isObj = chordOrMidis && typeof chordOrMidis === "object" && !Array.isArray(chordOrMidis);
      const rootPc = isObj && isFinite(chordOrMidis.rootPc) ? ((chordOrMidis.rootPc % 12) + 12) % 12 : null;
      if(rootPc === null) return null;
      const rel = ((rootPc - (tonicPc || 0)) % 12 + 12) % 12;
      const isMinorKey = keyMode === "minor";
      const prim = rel === 0
        ? {
            tsd: isMinorKey ? "t" : "T", tsdHtml: isMinorKey ? "t" : "T",
            roman: isMinorKey ? "i" : "I", romanHtml: isMinorKey ? "i" : "I",
            group: "T", cnName: isMinorKey ? "小主和弦" : "大主和弦", resolveHint: "稳定中心",
          }
        : {
            tsd: "D", tsdHtml: "D", roman: "V", romanHtml: "V",
            group: "D", cnName: "属和弦", resolveHint: "倾向主和弦",
          };
      prim.display = notation === "roman" ? prim.roman : prim.tsd;
      prim.displayHtml = notation === "roman" ? prim.romanHtml : prim.tsdHtml;
      const sec = {
        tsd: "K6/4", tsdHtml: "K<sup>6</sup><sub>4</sub>",
        roman: "I6/4", romanHtml: "I<sup>6</sup><sub>4</sub>",
        display: notation === "roman" ? "I6/4" : "K6/4",
        displayHtml: notation === "roman" ? "I<sup>6</sup><sub>4</sub>" : "K<sup>6</sup><sub>4</sub>",
        group: "D", cnName: "终止四六", resolveHint: "解决至属",
      };
      return { tonicPc: tonicPc || 0, keyMode, notation, keyLabel: "", primary: prim, secondary: [sec], all: [prim, sec] };
    }
    function formatHarmonyFuncShort(res, notation){
      if(!res || !res.primary) return "";
      return notation === "roman" ? res.primary.roman : res.primary.tsd;
    }
    ` : ""}
    const __behaviorLog = [];
  `;
  const code = shim
    + FILES.map(f => readFileSync(join(jsDir, f), "utf8")).join("\n")
    + (opts.spyBehavior ? `
    const __origSpell = spellChordCollection;
    spellChordCollection = function(midis, o){
      if(o && o.behavior) __behaviorLog.push({
        onsetSize: o.behavior.onsetMap ? o.behavior.onsetMap.size : 0,
        prevRootPc: o.behavior.prevRootPc,
        prevBassPc: o.behavior.prevBassPc,
        sustainedSize: o.behavior.sustainedMidis ? o.behavior.sustainedMidis.size : 0,
      });
      const res = __origSpell(midis, o);
      if(res && res.id && (!Array.isArray(res.id.alternates) || !res.id.alternates.length)){
        res.id = Object.assign({}, res.id, {
          alternates: [{ symbol: "Gm11/C", rootPc: 7, bassPc: 0, quality: "m11", degrees: "v11", inversion: "", label: "Gm11/C · 小十一斜杠" }],
        });
      }
      return res;
    };
    ` : "")
    + `\nreturn {
      stage, buildStagePianoLayout, velocityFromKeyY, QWERTY_NOTE_MAP, qwertyMidiForCode,
      renderPianoStage, isPianoStageActive, isStageHandlingMidi, setStagePinned, syncPinnedStageMetrics, syncPianoStageTheme,
      syncStageFuncControls, setStageChordShowSymbol, setStageChordShowFunc, setStageFuncKeyMode, setStageFuncNotation, setStageTrailMinNotes,
      cycleStageChordAlt, getStageChordBehavior, recordStageStaffTrail,
      stageNoteOn, stageNoteOff, setStageSustain, stageAllNotesOff, stageCaptureToDeck,
      spellStageMidi, splitStageGrandNotes, renderStageStaff, clearStageStaffTrail,
      getStageAccPref, setStageAccPref, stageStaffFixedF,
      handleStageMidiMessage, shiftStageOct, getStageActiveMidis, PTQ_TIMBRES,
      __getEl, window, document, __audioLog, __storeLog, __liveBroadcastLog, __drawGrandCalls, __behaviorLog, state,
      MODES, TONICS,
      getCaptured: () => __captured,
      getPitchBend: () => __pitchBend,
      getSustain: () => __sustainState,
      getMasterVolume, getEnvAttack, getEnvRelease,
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


test("演奏台：setStagePinned 底部常驻切换、isStageHandlingMidi 防重放与 notifyGlobalLiveMidis 广播", () => {
  const H = createStageHarness();
  H.renderPianoStage();

  // 切到音阶探索视图（未常驻）-> isStageHandlingMidi 应为 false，不拦截外接 MIDI
  H.document.body.dataset.view = "scale";
  assert.equal(H.isPianoStageActive(), false);
  assert.equal(H.isStageHandlingMidi(), false);
  const logBefore = H.__audioLog.length;
  H.handleStageMidiMessage({type: "noteon", midi: 60, velocity: 0.8, channel: 0});
  assert.equal(H.__audioLog.length, logBefore, "非全屏且未常驻时 47b 不得重复触发发声");

  // 开启底部常驻 -> body.stage-pinned 生效，按钮同步，isStageHandlingMidi 转 true
  assert.equal(H.setStagePinned(true), true);
  assert.equal(H.document.body.classList.contains("stage-pinned"), true);
  assert.equal(H.state.stagePinned, true);
  assert.equal(globalThis.localStorage.getItem("mlab-stage-pinned"), "1");
  assert.equal(H.__getEl("btnStagePin").classList.contains("on"), true);
  assert.equal(H.__getEl("btnStagePin").getAttribute("aria-pressed"), "true");
  assert.ok(H.__getEl("btnStagePin").innerHTML.includes("取消常驻"));
  assert.equal(H.__getEl("btnDockStagePin").classList.contains("on"), true);
  assert.equal(H.isStageHandlingMidi(), true);

  // 常驻态下外接 MIDI 触发发声并向全局广播活跃音符
  H.__liveBroadcastLog.length = 0;
  H.handleStageMidiMessage({type: "noteon", midi: 60, velocity: 0.85, channel: 0});
  H.handleStageMidiMessage({type: "noteon", midi: 64, velocity: 0.85, channel: 0});
  assert.equal(H.__liveBroadcastLog.length, 2);
  assert.deepEqual(H.__liveBroadcastLog[1].midis, [60, 64]);
  assert.equal(H.__liveBroadcastLog[1].meta.source, "midi");

  H.stageNoteOff(64, "midi");
  assert.deepEqual(H.__liveBroadcastLog[H.__liveBroadcastLog.length - 1].midis, [60]);

  // 取消常驻
  assert.equal(H.setStagePinned(false), false);
  assert.equal(H.document.body.classList.contains("stage-pinned"), false);
  assert.equal(H.state.stagePinned, false);
  assert.ok(H.__getEl("btnStagePin").innerHTML.includes("固定底部常驻"));
  assert.equal(H.isStageHandlingMidi(), false);
  globalThis.localStorage.clear();
});

test("演奏台：#ptqVol 全局音量联动与 10 档双分组音色表", () => {
  const H = createStageHarness();
  H.renderPianoStage();

  assert.equal(H.PTQ_TIMBRES.length, 10, "应包含完整 10 档主音色");
  const timHtml = H.__getEl("ptqTimbre").innerHTML;
  assert.ok(timHtml.includes("真实采样乐器") && timHtml.includes("经典波表与合成器"), "应渲染双 optgroup");
  for(const id of ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine"]){
    assert.ok(timHtml.includes(`value="${id}"`), `缺少音色选项 ${id}`);
  }

  const volEl = H.__getEl("ptqVol");
  assert.equal(volEl.value, "100");
  assert.equal(volEl.classList.contains("scrub-num"), true, "#ptqVol 应接入 bindScrubNumber");

  volEl.value = "135";
  volEl.dispatchEvent({type: "input"});
  assert.equal(H.getMasterVolume(), 135);
  assert.equal(H.state.volume, 135);

  volEl.value = "220";
  volEl.dispatchEvent({type: "change"});
  assert.equal(H.getMasterVolume(), 150, "主音量上限应钳制在 150%");
});


test("演奏台：常驻态 blur 与取消常驻均触发全关音，并动态同步 --pinned-stage-h", () => {
  const H = createStageHarness();
  H.renderPianoStage();

  // 切到 scale 视图并开启常驻
  H.document.body.dataset.view = "scale";
  H.setStagePinned(true);
  assert.equal(H.document.documentElement.style.getPropertyValue("--pinned-stage-h"), "212px", "无实测尺寸时兜底 212px");

  // 模拟 #secStage 实测高度 184.2px -> Math.ceil = 185px
  H.__getEl("secStage").getBoundingClientRect = () => ({ height: 184.2 });
  assert.equal(H.syncPinnedStageMetrics(), 185);
  assert.equal(H.document.documentElement.style.getPropertyValue("--pinned-stage-h"), "185px");

  // 展开进行台大谱表抽屉 (body.deck-expanded) -> 折为 37px
  H.document.body.classList.add("deck-expanded");
  assert.equal(H.syncPinnedStageMetrics(), 37);
  assert.equal(H.document.documentElement.style.getPropertyValue("--pinned-stage-h"), "37px");
  H.document.body.classList.remove("deck-expanded");

  // 常驻态按住音符后窗口 blur -> 自动释放全部音符防卡音
  H.stageNoteOn(60, 0.8, "kbd");
  H.setStageSustain(true);
  assert.deepEqual(H.getStageActiveMidis(), [60]);
  H.window._emit("blur", {});
  assert.deepEqual(H.getStageActiveMidis(), [], "常驻态切窗失焦应全关音");
  assert.equal(H.getSustain(), false);

  // 常驻态按住音符后取消常驻 -> 自动全关音并移除 --pinned-stage-h
  H.stageNoteOn(64, 0.85, "midi");
  assert.deepEqual(H.getStageActiveMidis(), [64]);
  H.setStagePinned(false);
  assert.deepEqual(H.getStageActiveMidis(), [], "取消常驻应全关音防卡音");
  assert.equal(H.document.documentElement.style.getPropertyValue("--pinned-stage-h"), "", "取消常驻应清除行内 --pinned-stage-h");
  globalThis.localStorage.clear();
});


test("演奏台：spellStageMidi 调内/调外拼写与 C4 高低音大谱表分谱边界", () => {
  const ebIdx = createStageHarness().TONICS.findIndex(t => t.pc === 3);
  const H = createStageHarness({modeId: "lyd", tonicIdx: ebIdx});
  const mode = H.MODES.find(m => m.id === "lyd");
  const tonic = H.TONICS[ebIdx];

  // Eb 利底亚：Eb4(63) 为降号自然音，A4(69) 为特征音 #4 (hi:true)
  const eb4 = H.spellStageMidi(63, mode, tonic, -2, true);
  assert.equal(eb4.li, 2); // E
  assert.equal(eb4.nacc, -1);
  assert.equal(eb4.step, 2 + 7 * 4);

  const a4 = H.spellStageMidi(69, mode, tonic, -2, true);
  assert.equal(a4.li, 5); // A
  assert.equal(a4.nacc, 0);
  assert.equal(a4.hi, true, "Eb 利底亚的 A 应标为特征音 hi:true");

  // 调外半音或无调号模式：fixedF < 0 优先降号，fixedF === 0 遵循 accPref（默认 flat / 切 sharp 为升号）
  const db4 = H.spellStageMidi(61, mode, tonic, -2, false);
  assert.equal(db4.li, 1); // D
  assert.equal(db4.nacc, -1);
  H.setStageAccPref("sharp");
  const cs4 = H.spellStageMidi(61, mode, tonic, 0, false);
  assert.equal(cs4.li, 0); // C
  assert.equal(cs4.nacc, 1);
  H.setStageAccPref("flat");
  const db4Pref = H.spellStageMidi(61, mode, tonic, 0, false);
  assert.equal(db4Pref.li, 1); // D
  assert.equal(db4Pref.nacc, -1);

  // 分谱边界：MIDI 59 (B3) 入低音谱表，MIDI 60 (C4) 入高音谱表
  const sp = H.splitStageGrandNotes([60, 59, 48, 64, 60], mode, tonic, 0, false);
  assert.deepEqual(sp.bass.map(n => n.midi), [48, 59], "小于 60 入低音谱表并升序去重");
  assert.deepEqual(sp.treble.map(n => n.midi), [60, 64], "60 及以上入高音谱表并升序去重");
});

test("演奏台：实时大谱表 live/trail 模式渲染、95ms 和弦合并、8 组上限与常驻跳过", () => {
  const H = createStageHarness();
  H.renderPianoStage();

  // 1) live 空闲态：3 列空占位大谱表 + 显示提示 + 放大比例 scale:2.0 & stageStyle:true
  const lastIdle = H.__drawGrandCalls[H.__drawGrandCalls.length - 1];
  assert.equal(lastIdle.opts.alignColumns, true);
  assert.equal(lastIdle.opts.stageStyle, true);
  assert.equal(lastIdle.opts.scale, 2.0);
  assert.equal(lastIdle.opts.slotW, 136);
  assert.equal(lastIdle.tre.length, 3);
  assert.equal(lastIdle.tre.every(g => g.notes.length === 0), true);
  assert.equal(H.__getEl("ptqStaffEmpty").hidden, false);
  assert.equal(H.__getEl("ptqStaffSvg").getAttribute("viewBox"), "0 0 421 181");
  assert.equal(H.__getEl("ptqStaffSvg").getAttribute("width"), "421");
  assert.equal(H.__getEl("ptqStaffSvg").getAttribute("height"), "181");

  // 2) live 按下多音 (C3=48, E4=64, G4=67)：居中第 2 列，低音 C3，高音 E4/G4，底标居中点隔，挂 active:true
  H.stageNoteOn(48, 0.8, "kbd", {now: 1000});
  H.stageNoteOn(64, 0.8, "kbd", {now: 1030});
  H.stageNoteOn(67, 0.8, "kbd", {now: 1060});
  const lastLive = H.__drawGrandCalls[H.__drawGrandCalls.length - 1];
  assert.equal(lastLive.tre.length, 3);
  assert.deepEqual(lastLive.bas[1].notes.map(n => n.midi), [48]);
  assert.deepEqual(lastLive.tre[1].notes.map(n => n.midi), [64, 67]);
  assert.equal(lastLive.tre[1].label, "C");
  assert.equal(lastLive.tre[1].active, true);
  assert.equal(lastLive.bas[1].sub, "C3 · E4 · G4");
  assert.equal(H.__getEl("ptqStaffEmpty").hidden, true);

  // 3) 95ms 内按住的 3 音自动合并为 1 条轨迹；超过 95ms 追加新槽；超过 8 组自动滚动保留最近 8 组
  assert.equal(H.stage.staffTrail.length, 1, "95ms 内同时按住应合并为同一垂直和弦");
  assert.deepEqual(H.stage.staffTrail[0].midis, [48, 64, 67]);
  H.stageAllNotesOff();

  H.stage.staffMode = "trail";
  for(let i = 0; i < 10; i++){
    H.stageNoteOn(60 + i, 0.8, "kbd", {now: 2000 + i * 200});
    H.stageNoteOff(60 + i, "kbd");
  }
  assert.equal(H.stage.staffTrail.length, 8, "连奏轨迹最多保留最近 8 组");
  assert.deepEqual(H.stage.staffTrail[0].midis, [62]);
  assert.deepEqual(H.stage.staffTrail[7].midis, [69]);
  assert.equal(H.__getEl("btnPtqStaffClear").hidden, false);

  const lastTrail = H.__drawGrandCalls[H.__drawGrandCalls.length - 1];
  assert.equal(lastTrail.tre.length, 8);

  // 清空轨迹
  H.clearStageStaffTrail();
  assert.equal(H.stage.staffTrail.length, 0);
  assert.equal(H.__getEl("btnPtqStaffClear").hidden, true);
  assert.equal(H.__getEl("ptqStaffEmpty").hidden, false);

  // 4) 底部常驻且非全页 stage 视图时跳过大谱表重绘
  H.document.body.dataset.view = "scale";
  H.setStagePinned(true);
  const callsBefore = H.__drawGrandCalls.length;
  assert.equal(H.renderStageStaff(), false);
  assert.equal(H.__drawGrandCalls.length, callsBefore, "常驻态隐藏谱表时应跳过 drawGrand 重绘");
  globalThis.localStorage.clear();
});


test("演奏台：统一拼写单真源 — Ab 降号系、Gm 恒为 Bb3、Tension 和弦与 #ptqAccPref 切换", () => {
  const H = createStageHarness();
  H.renderPianoStage();
  H.stage.staffFollowKey = false;

  // 1) Ab ([44, 51, 56, 60]) 在无调号下 HUD 不再枚举单音名，谱面音符全部统一为 Ab 降号系（0 升号）
  H.setStageAccPref("sharp");
  for(const m of [44, 51, 56, 60]) H.stageNoteOn(m, 0.8, "kbd", {now: 100});
  assert.equal(H.__getEl("ptqChordSym").textContent, "Ab");
  assert.ok(!H.__getEl("ptqChordMeta").textContent.includes("A♭2"), "HUD 次行不再枚举单个音名");
  assert.ok(!H.__getEl("ptqChordMeta").textContent.includes("♯"), "Ab 和弦不应出现任何升号");
  let lastDraw = H.__drawGrandCalls[H.__drawGrandCalls.length - 1];
  const abAllNotes = lastDraw.bas[1].notes.concat(lastDraw.tre[1].notes);
  assert.ok(abAllNotes.every(n => n.nacc <= 0), "Ab 谱面音符应全部零升号");
  assert.ok(lastDraw.bas[1].sub.includes("A♭2"), "谱面底标仍准确拼出 A♭2");
  H.stageAllNotesOff();

  // 2) Gm ([43, 50, 55, 58]) 无论 accPref=sharp 还是 flat 恒为 Bb3（绝不出现 A#），且 HUD 次行不枚举音名
  for(const pref of ["sharp", "flat"]){
    H.setStageAccPref(pref);
    for(const m of [43, 50, 55, 58]) H.stageNoteOn(m, 0.8, "kbd", {now: 300});
    assert.equal(H.__getEl("ptqChordSym").textContent, "Gm");
    assert.ok(!H.__getEl("ptqChordMeta").textContent.includes("B♭3"), `accPref=${pref} 下 HUD 次行不再枚举音名`);
    assert.ok(!H.__getEl("ptqChordMeta").textContent.includes("A♯"), `accPref=${pref} 下 Gm 不得出现 A♯`);
    lastDraw = H.__drawGrandCalls[H.__drawGrandCalls.length - 1];
    assert.ok(lastDraw.bas[1].sub.includes("B♭3"), `accPref=${pref} 下谱面底标应为 B♭3`);
    const bb = lastDraw.bas[1].notes.find(n => n.midi === 58);
    assert.equal(bb.li, 6, "B 字母索引为 6");
    assert.equal(bb.nacc, -1, "应为降 B");
    H.stageAllNotesOff();
  }

  // 3) Tension 和弦（C7b9, C7#9, Cmaj7#11, C7b13）谱面音符与符号一致
  H.setStageAccPref("flat");
  const tensionCases = [
    {midis: [48, 52, 55, 58, 61], targetMidi: 61, expectLi: 1, expectAcc: -1, name: "C7b9 -> Db4"},
    {midis: [48, 52, 55, 58, 63], targetMidi: 63, expectLi: 1, expectAcc: 1,  name: "C7#9 -> D#4"},
    {midis: [48, 52, 55, 59, 66], targetMidi: 66, expectLi: 3, expectAcc: 1,  name: "Cmaj7#11 -> F#4"},
    {midis: [48, 52, 55, 58, 68], targetMidi: 68, expectLi: 5, expectAcc: -1, name: "C7b13 -> Ab4"},
  ];
  for(const tc of tensionCases){
    for(const m of tc.midis) H.stageNoteOn(m, 0.8, "kbd", {now: 500});
    lastDraw = H.__drawGrandCalls[H.__drawGrandCalls.length - 1];
    const allN = lastDraw.bas[1].notes.concat(lastDraw.tre[1].notes);
    const hit = allN.find(n => n.midi === tc.targetMidi);
    assert.ok(hit, tc.name);
    assert.equal(hit.li, tc.expectLi, tc.name + " 字母索引");
    assert.equal(hit.nacc, tc.expectAcc, tc.name + " 升降号");
    H.stageAllNotesOff();
  }

  // 4) 切换 #ptqAccPref (sharp <-> flat) 即时重算单音与 staffTrail 条目
  H.clearStageStaffTrail();
  H.stage.staffMode = "trail";
  H.setStageAccPref("flat");
  H.stageNoteOn(61, 0.8, "kbd", {now: 1000});
  assert.equal(H.stage.staffTrail[0].label, "Db");
  assert.equal(H.stage.staffTrail[0].sub, "D♭4");
  H.setStageAccPref("sharp");
  assert.equal(H.stage.staffTrail[0].label, "C#");
  assert.equal(H.stage.staffTrail[0].sub, "C♯4");
  H.stageAllNotesOff();

  // 5) trail 模式多列 Gm 使用居中点隔去重音名、加宽 slotW=86、末列 active:true 并自动右滚
  H.clearStageStaffTrail();
  H.setStageAccPref("flat");
  const canvasEl = H.__getEl("ptqStaffCanvas");
  canvasEl.scrollWidth = 1200;
  canvasEl.clientWidth = 600;
  canvasEl.scrollLeft = 0;
  for(const m of [43, 50, 55, 58]) H.stageNoteOn(m, 0.8, "kbd", {now: 2000});
  H.stageAllNotesOff();
  for(const m of [43, 50, 55, 58]) H.stageNoteOn(m, 0.8, "kbd", {now: 2300});
  lastDraw = H.__drawGrandCalls[H.__drawGrandCalls.length - 1];
  assert.equal(lastDraw.opts.stageStyle, true);
  assert.equal(lastDraw.opts.scale, 2.0);
  assert.equal(lastDraw.opts.slotW, 86, "trail 模式应加宽 slotW 至 86 防重叠");
  assert.equal(lastDraw.bas[0].sub, "G · D · B♭", "trail 底标应为居中点隔去重音名");
  assert.equal(lastDraw.tre[1].active, true, "trail 末列应挂 active:true");
  assert.equal(canvasEl.scrollLeft, 1200, "trail 溢出时应自动滚动至最新列");
  H.stageAllNotesOff();
  globalThis.localStorage.clear();
});

test("演奏台：stageStaffFixedF 按本位自然大/小调定调号（C 利底亚=0 / Eb 利底亚=-3 / D 多利亚=-1）", () => {
  const H = createStageHarness();
  H.stage.staffFollowKey = true;
  const cTonic = H.TONICS.find(t => t.pc === 0);
  const ebTonic = H.TONICS.find(t => t.pc === 3);
  const dTonic = H.TONICS.find(t => t.pc === 2);
  const lyd = H.MODES.find(m => m.id === "lyd");
  const dor = H.MODES.find(m => m.id === "dor");

  assert.equal(H.stageStaffFixedF(lyd, cTonic), 0, "C 利底亚应为 0（本位 C 大调）");
  assert.equal(H.stageStaffFixedF(lyd, ebTonic), -3, "Eb 利底亚应为 -3（本位 Eb 大调）");
  assert.equal(H.stageStaffFixedF(dor, dTonic), -1, "D 多利亚应为 -1（本位 D 小调）");
});

test("演奏台：和弦符号/功能双开关不互斥、TSD/级数与大小调快切、多义功能显示与空态去音名枚举", () => {
  const H = createStageHarness();
  H.renderPianoStage();

  // 默认两者同时打开，#ptqFuncKeyBadge 显示 C 大调
  assert.equal(H.state.chordShowSymbol, true);
  assert.equal(H.state.chordShowFunc, true);
  assert.equal(H.__getEl("ptqFuncKeyBadge").textContent, "C 大调");

  // 弹奏 C 大三和弦 [48, 64, 67] -> 主显 C 与 T，且 HUD 次行不得枚举音名
  for(const m of [48, 64, 67]) H.stageNoteOn(m, 0.8, "kbd", {now: 100});
  assert.equal(H.__getEl("ptqChordSym").hidden, false);
  assert.equal(H.__getEl("ptqChordSym").textContent, "C");
  assert.equal(H.__getEl("ptqChordFunc").hidden, false);
  assert.equal(H.__getEl("ptqFuncMain").innerHTML, "T");
  assert.equal(H.__getEl("ptqFuncMain").dataset.group, "T");
  assert.ok(!H.__getEl("ptqChordMeta").textContent.includes("C3"), "HUD 次行不得枚举单音名");
  H.stageAllNotesOff();

  // 弹奏多义和弦：先弹 C ([48,64,67]) 再弹主四六 C/G ([43, 60, 64]) -> prevHarmonyFunc 生效优先 T6/4 并含 .ptq-fchip 兼 K6/4
  for(const m of [43, 60, 64]) H.stageNoteOn(m, 0.8, "kbd", {now: 200});
  assert.equal(H.__getEl("ptqFuncMulti").hidden, false, "主四六应展示多义功能区");
  assert.ok(H.__getEl("ptqFuncMain").innerHTML.includes("T"), "前序为主和弦 C 时 C/G 应优先主四六 T6/4");
  assert.ok(H.__getEl("ptqFuncMulti").innerHTML.includes('class="ptq-fchip"'), "多义功能胶囊应使用 .ptq-fchip 类名");
  assert.ok(H.__getEl("ptqFuncMulti").innerHTML.includes("兼 "), "应并列展示多义功能胶囊");
  H.stageAllNotesOff();

  // 弹奏增六和弦 Ger+6 ([44, 60, 63, 66] = Ab2 C4 Eb4 F#4) -> 精确透传 pcs 命中增六及多义兼项
  for(const m of [44, 60, 63, 66]) H.stageNoteOn(m, 0.8, "kbd", {now: 250});
  assert.equal(H.__getEl("ptqFuncMain").dataset.group, "AUG6", "Ab-C-Eb-F# 应经 pcs 精确识别为增六和弦");
  assert.equal(H.__getEl("ptqFuncMulti").hidden, false);
  assert.ok(H.__getEl("ptqFuncMulti").innerHTML.includes("兼 "), "Ger+6 应并列展示重属三全音替代兼项");
  H.stageAllNotesOff();

  // 弹奏 C 小三和弦 [48, 63, 67]，切小调与级数快切 -> 徽标与功能即时切换
  for(const m of [48, 63, 67]) H.stageNoteOn(m, 0.8, "kbd", {now: 300});
  H.__getEl("ptqFuncMode").querySelectorAll("[data-mode]")[1].dispatchEvent({type: "click"});
  assert.equal(H.state.funcKeyMode, "minor");
  assert.equal(H.__getEl("ptqFuncKeyBadge").textContent, "C 小调");
  assert.equal(H.__getEl("ptqFuncMain").innerHTML, "t");

  // 切纯粹级数 -> 功能标记切为 Roman (i)
  H.__getEl("ptqFuncNotation").querySelectorAll("[data-notation]")[1].dispatchEvent({type: "click"});
  assert.equal(H.state.funcNotation, "roman");
  assert.equal(H.__getEl("ptqFuncMain").innerHTML, "i");

  // 关闭和弦功能 -> 仅显和弦符号；此时再试图关闭和弦符号应被自动拦截保留
  H.__getEl("btnPtqShowFunc").dispatchEvent({type: "click"});
  assert.equal(H.state.chordShowFunc, false);
  assert.equal(H.__getEl("ptqChordFunc").hidden, true);
  assert.equal(H.__getEl("ptqChordSym").hidden, false);
  H.__getEl("btnPtqShowSym").dispatchEvent({type: "click"});
  assert.equal(H.state.chordShowSymbol, true, "至少保留一项显示，不得把最后一项也关闭");

  // 重新打开和弦功能并关闭和弦符号 -> 仅显和弦功能（严格不互斥），同时隐藏 #ptqChordSymGrp 并给 #ptqChordHud 切 .no-sym
  H.__getEl("btnPtqShowFunc").dispatchEvent({type: "click"});
  H.__getEl("btnPtqShowSym").dispatchEvent({type: "click"});
  assert.equal(H.state.chordShowSymbol, false);
  assert.equal(H.state.chordShowFunc, true);
  assert.equal(H.__getEl("ptqChordSym").hidden, true);
  assert.equal(H.__getEl("ptqChordSymGrp").hidden, true);
  assert.equal(H.__getEl("ptqChordHud").classList.contains("no-sym"), true);
  assert.equal(H.__getEl("ptqChordFunc").hidden, false);

  // 实时大谱表尊重双开关（仅功能时 label 为空、func 非空）
  const lastDraw = H.__drawGrandCalls[H.__drawGrandCalls.length - 1];
  assert.equal(lastDraw.tre[1].label, "");
  assert.equal(lastDraw.tre[1].func, "i");

  // 抬手空态：上次优先显示和弦符号而非一长串音名
  H.stageAllNotesOff();
  assert.ok(H.__getEl("ptqChordMeta").textContent.includes("上次：Cm"), "空态应优先显示上次和弦符号");
  assert.ok(!H.__getEl("ptqChordMeta").textContent.includes("C3"), "空态不得枚举一长串音名");

  // 双 false 持久化载入兜底：loadStagePrefs 自动写回 state.chordShowSymbol = true
  H.state.chordShowSymbol = false;
  H.state.chordShowFunc = false;
  globalThis.localStorage.setItem("mlab-chord-show-symbol", "0");
  globalThis.localStorage.setItem("mlab-chord-show-func", "0");
  H.renderPianoStage();
  assert.equal(H.state.chordShowSymbol, true, "双 false 载入必须自动写回 state.chordShowSymbol = true");
  assert.equal(H.__getEl("ptqChordSym").hidden, false);
  globalThis.localStorage.clear();
});

test("演奏台：弹奏行为 onsetMap/prevRoot 采集与 #ptqChordAlt 主次切换", () => {
  const H = createStageHarness({ spyBehavior: true });
  H.renderPianoStage();

  // 按下 C3(48) t=1000，同音重击 t=1100 保留首次时间戳
  H.stageNoteOn(48, 0.8, "kbd", {now: 1000});
  assert.equal(H.stage.onsetMap.get(48), 1000);
  H.stageNoteOn(48, 0.9, "pointer", {now: 1100});
  assert.equal(H.stage.onsetMap.get(48), 1000, "同音仍在响时应保留首次按下时间戳");

  // 按下 E4(64) G4(67) 形成稳定 3 音和弦 -> 更新 prevChordRootPc/BassPc 并透传 behavior
  H.stageNoteOn(64, 0.8, "kbd", {now: 1080});
  H.stageNoteOn(67, 0.8, "kbd", {now: 1120});
  assert.equal(H.stage.prevChordRootPc, 0);
  assert.equal(H.stage.prevChordBassPc, 0);
  assert.ok(H.__behaviorLog.length > 0 && H.__behaviorLog[H.__behaviorLog.length - 1].onsetSize === 3);

  // 备选和弦胶囊显示并支持点击切换主次顺序
  assert.equal(H.__getEl("ptqChordSym").textContent, "C");
  assert.equal(H.__getEl("ptqChordAlt").hidden, false);
  assert.equal(H.__getEl("ptqChordAlt").textContent, "亦作 Gm11/C");
  H.__getEl("ptqChordAlt").dispatchEvent({type: "click"});
  assert.equal(H.__getEl("ptqChordSym").textContent, "Gm11/C");
  assert.equal(H.__getEl("ptqChordAlt").textContent, "亦作 C");

  // 踩延音踏板松手仍保留 onsetMap，松踏板后彻底清除
  H.setStageSustain(true);
  H.stageNoteOff(48, "kbd");
  H.stageNoteOff(48, "pointer");
  assert.equal(H.stage.onsetMap.has(48), true, "延音踏板保持期间应保留 onsetMap");
  H.setStageSustain(false);
  assert.equal(H.stage.onsetMap.has(48), false, "脱离延音踏板后应清除 onsetMap");
  H.stageAllNotesOff();
  assert.equal(H.stage.onsetMap.size, 0);
  globalThis.localStorage.clear();
});

test("演奏台：连奏轨迹手动过滤「仅记录 ≥3 音和弦」含滚奏 1→2→3→4 音用例", () => {
  const H = createStageHarness();
  H.renderPianoStage();
  H.stage.staffMode = "trail";
  H.clearStageStaffTrail();

  // 点击 #btnPtqTrailMin3 开启仅>=3音过滤（文案恒为「仅≥3音」）
  const min3Btn = H.__getEl("btnPtqTrailMin3");
  assert.equal(min3Btn.textContent, "仅≥3音");
  min3Btn.dispatchEvent({type: "click"});
  assert.equal(H.state.trailMinNotes, 3);
  assert.equal(min3Btn.classList.contains("on"), true);
  assert.equal(min3Btn.getAttribute("aria-pressed"), "true");
  assert.equal(min3Btn.textContent, "仅≥3音");

  // 单音、双音及八度重复（仅 1–2 个不同音级）均不写入轨迹
  H.stageNoteOn(60, 0.8, "kbd", {now: 100});
  H.stageNoteOff(60, "kbd");
  H.stageNoteOn(60, 0.8, "kbd", {now: 300});
  H.stageNoteOn(67, 0.8, "kbd", {now: 320});
  H.stageAllNotesOff();
  H.stageNoteOn(48, 0.8, "kbd", {now: 500});
  H.stageNoteOn(60, 0.8, "kbd", {now: 510});
  H.stageNoteOn(72, 0.8, "kbd", {now: 520});
  H.stageAllNotesOff();
  assert.equal(H.stage.staffTrail.length, 0, "不足 3 个不同音级不得写入轨迹");

  // 慢速滚奏/琶音 1→2→3 音（间隔 > 95ms）：前两音被过滤，第 3 音凑满 3 音级时正确记入完整三和弦
  H.stageNoteOn(60, 0.8, "kbd", {now: 1000});
  assert.equal(H.stage.staffTrail.length, 0);
  H.stageNoteOn(64, 0.8, "kbd", {now: 1150});
  assert.equal(H.stage.staffTrail.length, 0);
  H.stageNoteOn(67, 0.8, "kbd", {now: 1300});
  assert.equal(H.stage.staffTrail.length, 1, "第 3 音凑满 3 音级应立即记入轨迹");
  assert.deepEqual(H.stage.staffTrail[0].midis, [60, 64, 67]);

  // 合并窗口内（<=95ms）继续加第 4 音 B4(71) 平滑合并到该和弦
  H.stageNoteOn(71, 0.8, "kbd", {now: 1340});
  assert.equal(H.stage.staffTrail.length, 1, "合并窗口内第 4 音应合并而非新增条目");
  assert.deepEqual(H.stage.staffTrail[0].midis, [60, 64, 67, 71]);
  H.stageAllNotesOff();

  // 关闭仅>=3音过滤后恢复记录单音，文案保持「仅≥3音」且 aria-pressed="false"
  min3Btn.dispatchEvent({type: "click"});
  assert.equal(H.state.trailMinNotes, 1);
  assert.equal(min3Btn.getAttribute("aria-pressed"), "false");
  assert.equal(min3Btn.textContent, "仅≥3音");
  H.stageNoteOn(62, 0.8, "kbd", {now: 2000});
  assert.equal(H.stage.staffTrail.length, 2);
  H.stageAllNotesOff();
  globalThis.localStorage.clear();
});

test("演奏台：syncPinnedStageMetrics 兼容 body.dock-hidden 不误折叠常驻高度", () => {
  const H = createStageHarness();
  H.renderPianoStage();
  H.document.body.dataset.view = "scale";
  H.setStagePinned(true);
  H.__getEl("secStage").getBoundingClientRect = () => ({ height: 192 });
  H.document.body.classList.add("deck-expanded");
  H.document.body.classList.add("dock-hidden");
  assert.equal(H.syncPinnedStageMetrics(), 192, "body.dock-hidden 时应保留完整常驻琴台高度");
  assert.equal(H.document.documentElement.style.getPropertyValue("--pinned-stage-h"), "192px");
  globalThis.localStorage.clear();
});
