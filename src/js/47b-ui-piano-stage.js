/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4g-b. PianoTeq 风格桌面实时钢琴演奏台 ----------
 * - 真实物理比例 49 键（C2–C6）/ 61 键（C2–C7）/ 88 键（A0–C8）象牙白键 + 非对称偏心乌木黑键
 * - 三路实时演奏：鼠标点击与纵深力度滑奏 / 双排 QWERTY 键盘 + Space 延音踏板 / 双向 WebMIDI
 * - 初学者调式引导灯（主音 / 调内音 / 特征音）+ 实时和弦 OLED HUD + 一键捕获至底部进行台 Dock
 */

const PTQ_SPANS = Object.freeze({
  49: {lo: 36, hi: 84, label: "49 键"},   // C2 - C6
  61: {lo: 36, hi: 96, label: "61 键"},   // C2 - C7
  88: {lo: 21, hi: 108, label: "88 键"},  // A0 - C8
});

const PTQ_BLACK_PCS = new Set([1, 3, 6, 8, 10]);

// 真实三角钢琴黑键非对称偏心偏移（以白键宽为 1.0，相对左右白键缝隙中心偏移）
const PTQ_BLACK_OFFSET = Object.freeze({
  1: -0.06,  // C# 略偏左
  3:  0.06,  // D# 略偏右
  6: -0.08,  // F# 略偏左
  8:  0.00,  // G# 居中
  10: 0.08,  // A# 略偏右
});

const PTQ_TIMBRES = [
  {id: "grand",  label: "三角钢琴 Grand"},
  {id: "ep",     label: "电钢 EP"},
  {id: "harpsi", label: "羽管键琴 Harpsi"},
  {id: "organ",  label: "管风琴 Organ"},
  {id: "pad",    label: "合成垫 Pad"},
  {id: "sine",   label: "纯正弦 Sine"},
];

// 双排电脑键盘映射：code -> { semitone: 相对 baseC 的半音数, cap: 键帽印字 }
const QWERTY_NOTE_MAP = Object.freeze({
  // 下排（低八度 C3–B3 + 高一音 C4）
  KeyZ:  {semi: 0,  cap: "Z"},
  KeyS:  {semi: 1,  cap: "S"},
  KeyX:  {semi: 2,  cap: "X"},
  KeyD:  {semi: 3,  cap: "D"},
  KeyC:  {semi: 4,  cap: "C"},
  KeyV:  {semi: 5,  cap: "V"},
  KeyG:  {semi: 6,  cap: "G"},
  KeyB:  {semi: 7,  cap: "B"},
  KeyH:  {semi: 8,  cap: "H"},
  KeyN:  {semi: 9,  cap: "N"},
  KeyJ:  {semi: 10, cap: "J"},
  KeyM:  {semi: 11, cap: "M"},
  Comma: {semi: 12, cap: ","},
  // 上排（高八度 C4–E5）
  KeyQ:   {semi: 12, cap: "Q"},
  Digit2: {semi: 13, cap: "2"},
  KeyW:   {semi: 14, cap: "W"},
  Digit3: {semi: 15, cap: "3"},
  KeyE:   {semi: 16, cap: "E"},
  KeyR:   {semi: 17, cap: "R"},
  Digit5: {semi: 18, cap: "5"},
  KeyT:   {semi: 19, cap: "T"},
  Digit6: {semi: 20, cap: "6"},
  KeyY:   {semi: 21, cap: "Y"},
  Digit7: {semi: 22, cap: "7"},
  KeyU:   {semi: 23, cap: "U"},
  KeyI:   {semi: 24, cap: "I"},
  Digit9: {semi: 25, cap: "9"},
  KeyO:   {semi: 26, cap: "O"},
  Digit0: {semi: 27, cap: "0"},
  KeyP:   {semi: 28, cap: "P"},
});

const PTQ_OCT_MIN = -2;
const PTQ_OCT_MAX = 2;
const PTQ_NOTE_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

const stage = {
  span: 61,
  oct: 0,
  guide: true,
  showKeys: true,
  sustain: false,
  wired: false,
  midiBound: false,
  midiInited: false,
  pointerDown: false,
  pointerId: null,
  pointerMidi: null,
  // 活跃声部来源跟踪：midi -> Set("pointer"|"kbd"|"midi")
  heldBySource: new Map(),
  // 延音踏板保持中的 MIDI 集合（手指已松开但踏板未抬）
  sustainedMidis: new Set(),
  // 实时力度记录：midi -> 0..1
  velocities: new Map(),
  // 键盘按键 -> 触发的 MIDI（防移八度后松键卡音）
  kbdDownMidi: new Map(),
  // 最近一次识别到的和弦音高（松手后仍可点捕获）
  lastChordMidis: [],
  // 当前渲染的琴键 DOM 索引：midi -> Element
  keyEls: new Map(),
  // 节流 / 指示灯定时器
  midiLedTimer: null,
};

function ptqIcon(name, cls){
  return typeof icon === "function" ? icon(name, cls) : "";
}

function ptqEl(id){
  if(typeof document === "undefined" || typeof document.getElementById !== "function") return null;
  return document.getElementById(id);
}

function ptqMidiName(midi){
  const m = Math.round(Number(midi));
  const pc = ((m % 12) + 12) % 12;
  const oct = Math.floor(m / 12) - 1;
  return PTQ_NOTE_NAMES[pc] + oct;
}

/* ---------- 力度纵深映射（纯函数） ---------- */
// 点击键面越靠下方前沿（relY -> 1），触键越深力度越大（0.35..1.0）
function velocityFromKeyY(relY){
  const y = Number(relY);
  if(!isFinite(y)) return 0.78;
  const clamped = Math.max(0, Math.min(1, y));
  return Math.round((0.35 + clamped * 0.65) * 1000) / 1000;
}

function velocityTier(vel){
  const v = Number(vel);
  if(!isFinite(v) || v < 0.45) return "soft";
  if(v < 0.78) return "med";
  return "hard";
}

/* ---------- 物理比例琴床布局（纯函数） ---------- */
function buildStagePianoLayout(span, octShift){
  const sp = PTQ_SPANS[span] ? Number(span) : 61;
  const spec = PTQ_SPANS[sp];
  const oct = Math.max(PTQ_OCT_MIN, Math.min(PTQ_OCT_MAX, Math.round(Number(octShift) || 0)));

  let lo = spec.lo;
  let hi = spec.hi;
  if(sp !== 88 && oct !== 0){
    const shift = oct * 12;
    const minLo = 21, maxHi = 108;
    const rawLo = lo + shift;
    const rawHi = hi + shift;
    if(rawLo < minLo){
      lo = minLo;
      hi = Math.min(maxHi, lo + (spec.hi - spec.lo));
    } else if(rawHi > maxHi){
      hi = maxHi;
      lo = Math.max(minLo, hi - (spec.hi - spec.lo));
    } else {
      lo = rawLo;
      hi = rawHi;
    }
  }

  // 第一遍统计白键数量与序号
  const whites = [];
  const blacks = [];
  let wIdx = 0;
  for(let m = lo; m <= hi; m++){
    const pc = ((m % 12) + 12) % 12;
    if(!PTQ_BLACK_PCS.has(pc)){
      whites.push({
        midi: m,
        pc: pc,
        isBlack: false,
        whiteIdx: wIdx,
        note: ptqMidiName(m),
        isC: pc === 0,
      });
      wIdx++;
    }
  }

  const whiteCount = whites.length;
  const whiteW = whiteCount > 0 ? (100 / whiteCount) : 100;
  const blackW = whiteW * 0.58;

  // 赋予白键位置
  whites.forEach(k => {
    k.left = k.whiteIdx * whiteW;
    k.width = whiteW;
  });

  // 第二遍按白键缝隙 + 非对称偏心偏移排布乌木黑键
  let seam = 0;
  for(let m = lo; m <= hi; m++){
    const pc = ((m % 12) + 12) % 12;
    if(!PTQ_BLACK_PCS.has(pc)){
      seam++;
    } else {
      const off = PTQ_BLACK_OFFSET[pc] || 0;
      const center = (seam + off) * whiteW;
      const left = Math.max(0, Math.min(100 - blackW, center - blackW / 2));
      blacks.push({
        midi: m,
        pc: pc,
        isBlack: true,
        left: left,
        width: blackW,
        offset: off,
        note: ptqMidiName(m),
      });
    }
  }

  return {
    span: sp,
    lo: lo,
    hi: hi,
    oct: oct,
    totalKeys: hi - lo + 1,
    whiteCount: whiteCount,
    blackCount: blacks.length,
    whiteWidthPct: whiteW,
    blackWidthPct: blackW,
    whites: whites,
    blacks: blacks,
    keys: whites.concat(blacks),
  };
}

function qwertyBaseMidi(){
  return 48 + (stage.oct || 0) * 12; // 默认下排 Z = C3 (48), 上排 Q = C4 (60)
}

function qwertyMidiForCode(code){
  const entry = QWERTY_NOTE_MAP[code];
  if(!entry) return null;
  const midi = qwertyBaseMidi() + entry.semi;
  return (midi >= 21 && midi <= 108) ? midi : null;
}

function buildQwertyLabelMap(){
  const map = new Map();
  const base = qwertyBaseMidi();
  // 先写下排，再写上排（重叠音 C4 优先显示上排 Q，避免冲突）
  for(const code of Object.keys(QWERTY_NOTE_MAP)){
    const entry = QWERTY_NOTE_MAP[code];
    const midi = base + entry.semi;
    if(midi >= 21 && midi <= 108) map.set(midi, entry.cap);
  }
  return map;
}

/* ---------- 视图激活判断 ---------- */

function isPianoStageActive(){
  if(typeof document === "undefined") return false;
  if(document.body && document.body.dataset && document.body.dataset.view === "stage") return true;
  const sec = ptqEl("secStage");
  return !!(sec && sec.classList && typeof sec.classList.contains === "function" && sec.classList.contains("on"));
}

/* ---------- 状态持久化读写 ---------- */

function loadStagePrefs(){
  if(typeof state !== "undefined" && state){
    if(PTQ_SPANS[state.stageSpan]) stage.span = Number(state.stageSpan);
    if(typeof state.stageGuide === "boolean") stage.guide = state.stageGuide;
    if(typeof state.stageKeys === "boolean") stage.showKeys = state.stageKeys;
  }
  try{
    const sp = parseInt(localStorage.getItem("mlab-stage-span"), 10);
    if(PTQ_SPANS[sp]) stage.span = sp;
    const g = localStorage.getItem("mlab-stage-guide");
    if(g === "0" || g === "1") stage.guide = g === "1";
    const k = localStorage.getItem("mlab-stage-keys");
    if(k === "0" || k === "1") stage.showKeys = k === "1";
  }catch(_){}
}

function saveStagePref(key, storeKey, val){
  if(typeof store !== "undefined" && store && typeof store.set === "function"){
    try{ store.set(storeKey, val); }catch(_){}
  }
  try{
    localStorage.setItem(key, typeof val === "boolean" ? (val ? "1" : "0") : String(val));
  }catch(_){}
}

/* ---------- 实时发音、延音踏板、琴键视觉与和弦 OLED HUD ---------- */

function getStageActiveMidis(){
  const set = new Set();
  for(const m of stage.heldBySource.keys()) set.add(m);
  for(const m of stage.sustainedMidis.values()) set.add(m);
  return Array.from(set).sort((a, b) => a - b);
}

function syncKeyVisual(midi){
  const el = stage.keyEls.get(midi);
  if(!el || !el.classList) return;
  const held = stage.heldBySource.has(midi);
  const sustained = !held && stage.sustainedMidis.has(midi);
  const active = held || sustained;
  el.classList.toggle("active", active);
  el.classList.toggle("sustained", sustained);
  el.classList.remove("vel-soft");
  el.classList.remove("vel-med");
  el.classList.remove("vel-hard");
  if(active){
    const vel = stage.velocities.get(midi) || 0.75;
    el.classList.add("vel-" + velocityTier(vel));
    if(el.style && typeof el.style.setProperty === "function"){
      el.style.setProperty("--vel", vel.toFixed(2));
    }
  } else if(el.style && typeof el.style.removeProperty === "function"){
    el.style.removeProperty("--vel");
  }
}

function updateStageHud(){
  const symEl = ptqEl("ptqChordSym");
  const metaEl = ptqEl("ptqChordMeta");
  const capBtn = ptqEl("btnPtqCapture");
  const active = getStageActiveMidis();
  const t = typeof tonicObj === "function" ? tonicObj() : {pc: 0};

  if(!active.length){
    if(symEl){
      symEl.textContent = "弹奏或输入 MIDI…";
      if(symEl.classList) symEl.classList.add("idle");
    }
    if(metaEl){
      metaEl.textContent = stage.lastChordMidis.length
        ? `上次：${stage.lastChordMidis.map(ptqMidiName).join(" ")} · 可直接点捕获`
        : "鼠标滑奏 / 双排键盘 / 外接 MIDI 实时识别";
    }
    if(capBtn) capBtn.disabled = stage.lastChordMidis.length === 0;
    return null;
  }

  stage.lastChordMidis = active.slice();
  const id = typeof identifyChord === "function" ? identifyChord(active, t.pc) : null;
  const noteStr = active.map(ptqMidiName).join(" ");
  if(symEl){
    symEl.textContent = id ? id.symbol : noteStr;
    if(symEl.classList) symEl.classList.remove("idle");
  }
  if(metaEl){
    const parts = [];
    if(id && id.degrees) parts.push(id.degrees);
    if(id && id.label){
      const segs = id.label.split(" · ");
      if(segs[1]) parts.push(segs[1]);
    }
    parts.push(noteStr);
    metaEl.textContent = parts.join(" · ");
  }
  if(capBtn) capBtn.disabled = false;
  return id;
}

function stageNoteOn(midi, velocity, source, opts){
  const m = Math.round(Number(midi));
  if(!isFinite(m) || m < 0 || m > 127) return false;
  const vel = (velocity !== undefined && velocity !== null && isFinite(Number(velocity)))
    ? Math.max(0.02, Math.min(1, Number(velocity)))
    : 0.8;
  const src = source || "pointer";
  let set = stage.heldBySource.get(m);
  if(!set){
    set = new Set();
    stage.heldBySource.set(m, set);
  }
  set.add(src);
  stage.sustainedMidis.delete(m);
  stage.velocities.set(m, vel);

  if(typeof liveNoteOn === "function"){
    const a4 = (typeof state !== "undefined" && state && state.a4) ? state.a4 : 440;
    const tpc = typeof tonicObj === "function" ? tonicObj().pc : 0;
    liveNoteOn(m, vel, Object.assign({a4: a4, tonicPc: tpc}, opts || {}));
  }
  syncKeyVisual(m);
  updateStageHud();
  return true;
}

function stageNoteOff(midi, source, opts){
  const m = Math.round(Number(midi));
  if(!isFinite(m) || m < 0 || m > 127) return false;
  const src = source || "pointer";
  const set = stage.heldBySource.get(m);
  if(set){
    set.delete(src);
    if(set.size === 0) stage.heldBySource.delete(m);
  }
  if(!stage.heldBySource.has(m)){
    if(stage.sustain){
      stage.sustainedMidis.add(m);
    } else {
      stage.sustainedMidis.delete(m);
      stage.velocities.delete(m);
    }
    if(typeof liveNoteOff === "function"){
      liveNoteOff(m, opts || {});
    }
  }
  syncKeyVisual(m);
  updateStageHud();
  return true;
}

function setStageSustain(down, opts){
  const next = !!down;
  const prev = stage.sustain;
  stage.sustain = next;
  if(typeof setSustainPedal === "function"){
    setSustainPedal(next, opts || {});
  }
  const led = ptqEl("ptqPedalLed");
  if(led && led.classList) led.classList.toggle("on", next);

  if(prev && !next){
    const released = Array.from(stage.sustainedMidis);
    stage.sustainedMidis.clear();
    for(const m of released){
      if(!stage.heldBySource.has(m)) stage.velocities.delete(m);
      syncKeyVisual(m);
    }
    updateStageHud();
  }
  return stage.sustain;
}

function stageAllNotesOff(opts){
  stage.sustain = false;
  stage.pointerDown = false;
  stage.pointerMidi = null;
  const affected = new Set([
    ...stage.heldBySource.keys(),
    ...stage.sustainedMidis.values(),
  ]);
  stage.heldBySource.clear();
  stage.sustainedMidis.clear();
  stage.velocities.clear();
  stage.kbdDownMidi.clear();
  if(typeof allLiveNotesOff === "function"){
    if(opts) allLiveNotesOff(0.03, opts);
    else allLiveNotesOff(0.03);
  }
  const led = ptqEl("ptqPedalLed");
  if(led && led.classList) led.classList.remove("on");
  for(const m of affected) syncKeyVisual(m);
  updateStageHud();
}

function stageCaptureToDeck(){
  const active = getStageActiveMidis();
  const target = active.length ? active : stage.lastChordMidis;
  if(!target.length){
    if(typeof toast === "function") toast("请先弹奏一个和弦再捕获");
    return false;
  }
  if(typeof deckCaptureMidis === "function"){
    return deckCaptureMidis(target);
  }
  return false;
}

/* ---------- 调式引导灯 ---------- */

function computeGuideMap(){
  const map = new Map();
  if(typeof activeMode !== "function" || typeof tonicObj !== "function") return map;
  const m = activeMode();
  const t = tonicObj();
  if(!m || !Array.isArray(m.pcs) || !t) return map;
  const tpc = ((t.pc % 12) + 12) % 12;
  const ch = typeof charNotes === "function" ? charNotes(m) : {idx: []};
  const charIdx = new Set(Array.isArray(ch.idx) ? ch.idx : []);
  m.pcs.forEach((rel, idx) => {
    const pc = ((tpc + rel) % 12 + 12) % 12;
    if(idx === 0 || pc === tpc) map.set(pc, "tonic");
    else if(charIdx.has(idx)) map.set(pc, "char");
    else if(!map.has(pc)) map.set(pc, "in");
  });
  return map;
}

function syncStageGuide(){
  const gMap = stage.guide ? computeGuideMap() : new Map();
  for(const [midi, el] of stage.keyEls.entries()){
    if(!el || !el.classList) continue;
    const pc = ((midi % 12) + 12) % 12;
    const role = gMap.get(pc) || null;
    el.classList.toggle("guide-tonic", role === "tonic");
    el.classList.toggle("guide-char", role === "char");
    el.classList.toggle("guide-in", role === "in");
  }
  const btn = ptqEl("btnPtqGuide");
  if(btn){
    if(btn.classList) btn.classList.toggle("on", !!stage.guide);
    if(typeof btn.setAttribute === "function") btn.setAttribute("aria-pressed", stage.guide ? "true" : "false");
  }
}

/* ---------- WebMIDI 输入 / 输出联动 ---------- */

function flashStageMidiLed(){
  const led = ptqEl("ptqMidiLed");
  if(led && led.classList){
    led.classList.add("flash");
    if(stage.midiLedTimer) clearTimeout(stage.midiLedTimer);
    stage.midiLedTimer = setTimeout(() => {
      led.classList.remove("flash");
      stage.midiLedTimer = null;
    }, 120);
  }
}

function handleStageMidiMessage(msg){
  if(!msg || !msg.type) return;
  flashStageMidiLed();
  if(msg.type === "noteon"){
    stageNoteOn(msg.midi, msg.velocity, "midi", {fromMidi: true, channel: msg.channel});
  } else if(msg.type === "noteoff"){
    stageNoteOff(msg.midi, "midi", {fromMidi: true, channel: msg.channel});
  } else if(msg.type === "sustain"){
    setStageSustain(msg.down, {fromMidi: true, channel: msg.channel});
  } else if(msg.type === "pitchbend"){
    if(typeof setPitchBend === "function") setPitchBend(msg.semitones);
  } else if(msg.type === "allnotesoff"){
    stageAllNotesOff({fromMidi: true});
  }
}

function renderStageMidiPorts(snap){
  const inSel = ptqEl("ptqMidiIn");
  const outSel = ptqEl("ptqMidiOut");
  const led = ptqEl("ptqMidiLed");
  const topDot = ptqEl("midiDot");
  const st = snap || (typeof WebMidiBridge !== "undefined" && WebMidiBridge ? WebMidiBridge.getState() : null);

  if(inSel){
    if(!st || !st.supported){
      inSel.innerHTML = `<option value="">MIDI 不可用</option>`;
      inSel.disabled = true;
    } else {
      inSel.disabled = false;
      const opts = [
        `<option value="">IN: 关闭</option>`,
        `<option value="all"${st.inputId === "all" ? " selected" : ""}>IN: 全部设备</option>`,
      ];
      (st.inputs || []).forEach(p => {
        const label = typeof escapeHtml === "function" ? escapeHtml(p.name) : p.name;
        const id = typeof escapeHtml === "function" ? escapeHtml(p.id) : p.id;
        opts.push(`<option value="${id}"${st.inputId === p.id ? " selected" : ""}>${label}</option>`);
      });
      inSel.innerHTML = opts.join("");
    }
  }
  if(outSel){
    if(!st || !st.supported){
      outSel.innerHTML = `<option value="">OUT: 无</option>`;
      outSel.disabled = true;
    } else {
      outSel.disabled = false;
      const opts = [`<option value="">OUT: 仅内置音源</option>`];
      (st.outputs || []).forEach(p => {
        const label = typeof escapeHtml === "function" ? escapeHtml(p.name) : p.name;
        const id = typeof escapeHtml === "function" ? escapeHtml(p.id) : p.id;
        opts.push(`<option value="${id}"${st.outputId === p.id ? " selected" : ""}>${label}</option>`);
      });
      outSel.innerHTML = opts.join("");
    }
  }
  const connected = !!(st && (st.hasInput || st.hasOutput));
  if(led && led.classList) led.classList.toggle("connected", connected);
  if(topDot && topDot.classList) topDot.classList.toggle("on", connected);
}

function ensureStageMidiBound(){
  if(stage.midiBound) return;
  if(typeof WebMidiBridge === "undefined" || !WebMidiBridge) return;
  stage.midiBound = true;
  WebMidiBridge.onInput(handleStageMidiMessage);
  WebMidiBridge.onStatus(snap => renderStageMidiPorts(snap));
  if(!stage.midiInited && WebMidiBridge.isSupported()){
    stage.midiInited = true;
    WebMidiBridge.init().then(snap => {
      if(snap && snap.ready && snap.inputs && snap.inputs.length && !snap.inputId){
        WebMidiBridge.selectInput("all");
      } else {
        renderStageMidiPorts(snap);
      }
    });
  } else {
    renderStageMidiPorts();
  }
}

/* ---------- 渲染琴床与工具机架 ---------- */

function renderStageKeyboard(){
  const kb = ptqEl("ptqKeyboard");
  if(!kb) return null;
  const layout = buildStagePianoLayout(stage.span, stage.oct);
  const gMap = stage.guide ? computeGuideMap() : new Map();
  const qMap = buildQwertyLabelMap();

  if(kb.classList){
    kb.classList.toggle("span-49", layout.span === 49);
    kb.classList.toggle("span-61", layout.span === 61);
    kb.classList.toggle("span-88", layout.span === 88);
    kb.classList.toggle("show-keys", !!stage.showKeys);
  }
  if(kb.dataset) kb.dataset.span = String(layout.span);

  const renderKey = k => {
    const role = gMap.get(k.pc);
    const guideCls = role ? (" guide-" + role) : "";
    const active = stage.heldBySource.has(k.midi) || stage.sustainedMidis.has(k.midi);
    const actCls = active ? " active" : "";
    const qCap = qMap.get(k.midi) || "";
    const cLabel = (!k.isBlack && k.isC) ? `<span class="ptq-clab">${k.note}</span>` : "";
    const qLabel = qCap ? `<span class="ptq-qkey">${qCap}</span>` : "";
    const cls = (k.isBlack ? "ptq-bk" : "ptq-wk") + guideCls + actCls;
    const style = `left:${k.left.toFixed(4)}%;width:${k.width.toFixed(4)}%`;
    return `<div class="${cls}" style="${style}" data-midi="${k.midi}" data-pc="${k.pc}" data-note="${k.note}" `
      + `role="button" tabindex="-1" aria-label="${k.note}">`
      + `<span class="ptq-guide-dot" aria-hidden="true"></span>`
      + qLabel
      + cLabel
      + `</div>`;
  };

  kb.innerHTML = layout.whites.map(renderKey).join("") + layout.blacks.map(renderKey).join("");

  stage.keyEls.clear();
  if(typeof kb.querySelectorAll === "function"){
    kb.querySelectorAll("[data-midi]").forEach(el => {
      const m = parseInt(el.dataset.midi, 10);
      if(isFinite(m)) stage.keyEls.set(m, el);
    });
  }
  return layout;
}

function syncStageRackControls(){
  const timSel = ptqEl("ptqTimbre");
  if(timSel){
    const curT = typeof getTimbre === "function" ? getTimbre()
      : ((typeof state !== "undefined" && state && state.timbre) ? state.timbre : "grand");
    if(!timSel.options || !timSel.options.length){
      timSel.innerHTML = PTQ_TIMBRES.map(t =>
        `<option value="${t.id}"${t.id === curT ? " selected" : ""}>${t.label}</option>`).join("");
    } else {
      timSel.value = PTQ_TIMBRES.some(t => t.id === curT) ? curT : "grand";
    }
  }

  const revEl = ptqEl("ptqReverb");
  if(revEl && (typeof document === "undefined" || document.activeElement !== revEl)){
    const mix = typeof getReverbMix === "function" ? getReverbMix() : 0.2;
    revEl.value = String(Math.round(mix * 100));
  }

  const attEl = ptqEl("ptqAttack");
  if(attEl && (typeof document === "undefined" || document.activeElement !== attEl)){
    const att = typeof getEnvAttack === "function"
      ? getEnvAttack()
      : ((typeof state !== "undefined" && state && isFinite(Number(state.attackMs))) ? Number(state.attackMs) : 15);
    attEl.value = String(Math.max(5, Math.min(250, Math.round(att))));
  }

  const relEl = ptqEl("ptqRelease");
  if(relEl && (typeof document === "undefined" || document.activeElement !== relEl)){
    const rel = typeof getEnvRelease === "function"
      ? getEnvRelease()
      : ((typeof state !== "undefined" && state && isFinite(Number(state.releaseMs))) ? Number(state.releaseMs) : 320);
    relEl.value = String(Math.max(60, Math.min(2000, Math.round(rel))));
  }

  const spanBox = ptqEl("ptqSpan");
  if(spanBox && typeof spanBox.querySelectorAll === "function"){
    spanBox.querySelectorAll("[data-span]").forEach(b => {
      const on = Number(b.dataset.span) === stage.span;
      if(b.classList) b.classList.toggle("on", on);
      if(typeof b.setAttribute === "function") b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  const octVal = ptqEl("ptqOctVal");
  if(octVal) octVal.textContent = stage.oct > 0 ? ("+" + stage.oct) : String(stage.oct);
  const octDn = ptqEl("ptqOctDown");
  const octUp = ptqEl("ptqOctUp");
  if(octDn) octDn.disabled = stage.oct <= PTQ_OCT_MIN;
  if(octUp) octUp.disabled = stage.oct >= PTQ_OCT_MAX;

  const keyBtn = ptqEl("btnPtqKeys");
  if(keyBtn){
    if(keyBtn.classList) keyBtn.classList.toggle("on", !!stage.showKeys);
    if(typeof keyBtn.setAttribute === "function") keyBtn.setAttribute("aria-pressed", stage.showKeys ? "true" : "false");
  }

  const hintBar = ptqEl("ptqHintBar");
  if(hintBar){
    const m = typeof activeMode === "function" ? activeMode() : null;
    const t = typeof tonicObj === "function" ? tonicObj() : null;
    const tStr = (t && typeof noteName === "function") ? noteName(t.li, t.acc) : "C";
    const mName = m ? m.cn : "";
    hintBar.innerHTML =
      `<span>${ptqIcon("keyboard")} 下排 Z–M / 上排 Q–P 弹奏 · Space 延音踏板 · [ / ] 移八度</span>`
      + (mName ? `<span class="ptq-hint-mode">当前引导：${tStr} ${mName}</span>` : "");
  }
}

/* ---------- 交互绑定 ---------- */

function keyFromPointerEvent(e){
  if(!e) return null;
  if(typeof document !== "undefined" && typeof document.elementFromPoint === "function"
    && isFinite(e.clientX) && isFinite(e.clientY)){
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if(hit && typeof hit.closest === "function"){
      const k = hit.closest("#ptqKeyboard [data-midi]");
      if(k) return k;
    }
  }
  if(e.target && typeof e.target.closest === "function"){
    return e.target.closest("[data-midi]");
  }
  return null;
}

function velocityFromPointerOnKey(e, keyEl){
  if(!keyEl || typeof keyEl.getBoundingClientRect !== "function" || !isFinite(e.clientY)){
    return 0.8;
  }
  const rect = keyEl.getBoundingClientRect();
  if(!rect || !rect.height) return 0.8;
  const relY = (e.clientY - rect.top) / rect.height;
  return velocityFromKeyY(relY);
}

function wireStageOnce(){
  if(stage.wired) return;
  stage.wired = true;

  // 音色切换
  const timSel = ptqEl("ptqTimbre");
  if(timSel){
    timSel.addEventListener("change", () => {
      const v = timSel.value;
      if(typeof setTimbre === "function") setTimbre(v);
      if(typeof store !== "undefined" && store && typeof store.set === "function"){
        try{ store.set("timbre", v); }catch(_){}
      }
    });
  }

  // 混响可拖调数值框（0–60%）
  const revEl = ptqEl("ptqReverb");
  if(revEl){
    const applyRev = pct => {
      const clamped = Math.max(0, Math.min(60, Math.round(Number(pct) || 0)));
      const mix = clamped / 100;
      if(typeof setReverbMix === "function") setReverbMix(mix);
      saveStagePref("mlab-reverb", "reverb", mix);
    };
    if(typeof bindScrubNumber === "function"){
      bindScrubNumber(revEl, {min: 0, max: 60, step: 1, defaultVal: 20, onChange: applyRev});
    }
    revEl.addEventListener("input", () => applyRev(revEl.value));
    revEl.addEventListener("change", () => applyRev(revEl.value));
  }

  // 起音 Attack 可拖调数值框（5–250 ms，步进 1，默认 15）
  const attEl = ptqEl("ptqAttack");
  if(attEl){
    const applyAtt = ms => {
      const raw = Number(ms);
      const clamped = Math.max(5, Math.min(250, Math.round(isFinite(raw) ? raw : 15)));
      if(typeof setEnvAttack === "function") setEnvAttack(clamped);
      saveStagePref("mlab-attack", "attackMs", clamped);
      const setAtt = ptqEl("setAttack");
      if(setAtt && (typeof document === "undefined" || document.activeElement !== setAtt)){
        setAtt.value = String(clamped);
      }
    };
    if(typeof bindScrubNumber === "function"){
      bindScrubNumber(attEl, {min: 5, max: 250, step: 1, defaultVal: 15, onChange: applyAtt});
    }
    attEl.addEventListener("input", () => applyAtt(attEl.value));
    attEl.addEventListener("change", () => applyAtt(attEl.value));
  }

  // 释音 Release 可拖调数值框（60–2000 ms，步进 10，默认 320）
  const relEl = ptqEl("ptqRelease");
  if(relEl){
    const applyRel = ms => {
      const raw = Number(ms);
      const clamped = Math.max(60, Math.min(2000, Math.round(isFinite(raw) ? raw : 320)));
      if(typeof setEnvRelease === "function") setEnvRelease(clamped);
      saveStagePref("mlab-release", "releaseMs", clamped);
      const setRel = ptqEl("setRelease");
      if(setRel && (typeof document === "undefined" || document.activeElement !== setRel)){
        setRel.value = String(clamped);
      }
    };
    if(typeof bindScrubNumber === "function"){
      bindScrubNumber(relEl, {min: 60, max: 2000, step: 10, defaultVal: 320, onChange: applyRel});
    }
    relEl.addEventListener("input", () => applyRel(relEl.value));
    relEl.addEventListener("change", () => applyRel(relEl.value));
  }

  // 键幅 49 / 61 / 88
  const spanBox = ptqEl("ptqSpan");
  if(spanBox && typeof spanBox.querySelectorAll === "function"){
    spanBox.querySelectorAll("[data-span]").forEach(btn => {
      btn.addEventListener("click", () => {
        const next = Number(btn.dataset.span);
        if(!PTQ_SPANS[next] || next === stage.span) return;
        stage.span = next;
        saveStagePref("mlab-stage-span", "stageSpan", next);
        renderPianoStage();
      });
    });
  }

  // 八度移位
  const octDn = ptqEl("ptqOctDown");
  const octUp = ptqEl("ptqOctUp");
  if(octDn) octDn.addEventListener("click", () => shiftStageOct(-1));
  if(octUp) octUp.addEventListener("click", () => shiftStageOct(1));

  // 调式引导灯 & QWERTY 键帽 & 一键捕获
  const guideBtn = ptqEl("btnPtqGuide");
  if(guideBtn) guideBtn.addEventListener("click", () => {
    stage.guide = !stage.guide;
    saveStagePref("mlab-stage-guide", "stageGuide", stage.guide);
    syncStageGuide();
  });

  const keysBtn = ptqEl("btnPtqKeys");
  if(keysBtn) keysBtn.addEventListener("click", () => {
    stage.showKeys = !stage.showKeys;
    saveStagePref("mlab-stage-keys", "stageKeys", stage.showKeys);
    const kb = ptqEl("ptqKeyboard");
    if(kb && kb.classList) kb.classList.toggle("show-keys", stage.showKeys);
    syncStageRackControls();
  });

  const capBtn = ptqEl("btnPtqCapture");
  if(capBtn) capBtn.addEventListener("click", () => stageCaptureToDeck());

  // WebMIDI 端口选择
  const inSel = ptqEl("ptqMidiIn");
  if(inSel) inSel.addEventListener("change", () => {
    if(typeof WebMidiBridge !== "undefined" && WebMidiBridge) WebMidiBridge.selectInput(inSel.value);
  });
  const outSel = ptqEl("ptqMidiOut");
  if(outSel) outSel.addEventListener("change", () => {
    if(typeof WebMidiBridge !== "undefined" && WebMidiBridge) WebMidiBridge.selectOutput(outSel.value);
  });

  // 琴床指针事件（点击 + 纵深力度 + 按住滑奏）
  const kb = ptqEl("ptqKeyboard");
  if(kb){
    kb.addEventListener("pointerdown", e => {
      if(e.button != null && e.button !== 0) return;
      const keyEl = keyFromPointerEvent(e);
      if(!keyEl) return;
      if(typeof e.preventDefault === "function") e.preventDefault();
      const midi = parseInt(keyEl.dataset.midi, 10);
      if(!isFinite(midi)) return;
      stage.pointerDown = true;
      stage.pointerId = e.pointerId != null ? e.pointerId : null;
      stage.pointerMidi = midi;
      if(stage.pointerId != null && typeof kb.setPointerCapture === "function"){
        try{ kb.setPointerCapture(stage.pointerId); }catch(_){}
      }
      stageNoteOn(midi, velocityFromPointerOnKey(e, keyEl), "pointer");
    });

    kb.addEventListener("pointermove", e => {
      if(!stage.pointerDown) return;
      const keyEl = keyFromPointerEvent(e);
      if(!keyEl) return;
      const midi = parseInt(keyEl.dataset.midi, 10);
      if(!isFinite(midi) || midi === stage.pointerMidi) return;
      if(stage.pointerMidi !== null) stageNoteOff(stage.pointerMidi, "pointer");
      stage.pointerMidi = midi;
      stageNoteOn(midi, velocityFromPointerOnKey(e, keyEl), "pointer");
    });

    const endPointer = () => {
      if(!stage.pointerDown) return;
      stage.pointerDown = false;
      if(stage.pointerMidi !== null){
        stageNoteOff(stage.pointerMidi, "pointer");
        stage.pointerMidi = null;
      }
      if(stage.pointerId != null && typeof kb.releasePointerCapture === "function"){
        try{ kb.releasePointerCapture(stage.pointerId); }catch(_){}
      }
      stage.pointerId = null;
    };
    kb.addEventListener("pointerup", endPointer);
    kb.addEventListener("pointercancel", endPointer);
    if(typeof window !== "undefined" && typeof window.addEventListener === "function"){
      window.addEventListener("pointerup", endPointer);
      window.addEventListener("blur", () => {
        if(isPianoStageActive()) stageAllNotesOff();
      });
    }
  }

  // 双排 QWERTY 键盘 + Space 延音踏板 + [ / ] 移八度
  if(typeof window !== "undefined" && typeof window.addEventListener === "function"){
    window.addEventListener("keydown", handleStageKeyDown);
    window.addEventListener("keyup", handleStageKeyUp);
  }
}

function isEditableTarget(el){
  if(!el || !el.tagName) return false;
  const tag = String(el.tagName).toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!el.isContentEditable;
}

function handleStageKeyDown(e){
  if(typeof document !== "undefined" && typeof document.querySelector === "function" && document.querySelector("dialog[open]")) return;
  if(!isPianoStageActive()) return;
  if(e.ctrlKey || e.metaKey || e.altKey) return;
  if(isEditableTarget(e.target)) return;

  const code = e.code;
  if(code === "Space"){
    if(typeof e.preventDefault === "function") e.preventDefault();
    if(!e.repeat) setStageSustain(true);
    return;
  }
  if(code === "BracketLeft"){
    if(typeof e.preventDefault === "function") e.preventDefault();
    if(!e.repeat) shiftStageOct(-1);
    return;
  }
  if(code === "BracketRight"){
    if(typeof e.preventDefault === "function") e.preventDefault();
    if(!e.repeat) shiftStageOct(1);
    return;
  }
  if(QWERTY_NOTE_MAP[code]){
    if(typeof e.preventDefault === "function") e.preventDefault();
    if(e.repeat || stage.kbdDownMidi.has(code)) return;
    const midi = qwertyMidiForCode(code);
    if(midi === null) return;
    stage.kbdDownMidi.set(code, midi);
    stageNoteOn(midi, 0.82, "kbd");
  }
}

function handleStageKeyUp(e){
  const code = e.code;
  if(code === "Space"){
    if(stage.sustain){
      if(typeof e.preventDefault === "function") e.preventDefault();
      setStageSustain(false);
    }
    return;
  }
  if(stage.kbdDownMidi.has(code)){
    const midi = stage.kbdDownMidi.get(code);
    stage.kbdDownMidi.delete(code);
    stageNoteOff(midi, "kbd");
  }
}

function shiftStageOct(delta){
  const next = Math.max(PTQ_OCT_MIN, Math.min(PTQ_OCT_MAX, (stage.oct || 0) + delta));
  if(next === stage.oct) return stage.oct;
  stage.oct = next;
  renderPianoStage();
  return stage.oct;
}

/* ---------- 公开入口：渲染与主题同步 ---------- */

function renderPianoStage(){
  loadStagePrefs();
  wireStageOnce();
  ensureStageMidiBound();
  renderStageKeyboard();
  syncStageRackControls();
  syncStageGuide();
  updateStageHud();
  renderStageMidiPorts();
}

function syncPianoStageTheme(){
  syncStageRackControls();
  syncStageGuide();
}

if(typeof uiRegister === "function"){
  uiRegister("stage", renderPianoStage);
}
