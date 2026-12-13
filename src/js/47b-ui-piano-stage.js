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

const PTQ_TIMBRE_GROUPS = [
  {
    label: "真实采样乐器",
    items: [
      {id: "grand",  label: "音乐会三角钢琴 Grand"},
      {id: "ep",     label: "Rhodes 电钢 EP"},
      {id: "harpsi", label: "古典羽管键琴 Harpsi"},
      {id: "organ",  label: "拉杆管风琴 Organ"},
      {id: "pad",    label: "梦幻合成垫 Pad"},
    ],
  },
  {
    label: "经典波表与合成器",
    items: [
      {id: "analog",  label: "Juno 模拟复音 Analog"},
      {id: "fm_ep",   label: "DX7 晶体电钢 FM EP"},
      {id: "strings", label: "丝绒弦乐合奏 Strings"},
      {id: "lead",    label: "复古模拟主奏 Lead"},
      {id: "sine",    label: "教学纯正弦 Sine"},
    ],
  },
];

const PTQ_TIMBRES = PTQ_TIMBRE_GROUPS.flatMap(g => g.items);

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
const PTQ_NOTE_NAMES_SHARP = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const PTQ_NOTE_NAMES_FLAT  = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const PTQ_STAFF_TRAIL_MAX = 8;
const PTQ_STAFF_MERGE_MS = 95;
const PTQ_PC_SHARP = [[0,0],[0,1],[1,0],[1,1],[2,0],[3,0],[3,1],[4,0],[4,1],[5,0],[5,1],[6,0]];
const PTQ_PC_FLAT  = [[0,0],[1,-1],[1,0],[2,-1],[2,0],[3,0],[4,-1],[4,0],[5,-1],[5,0],[6,-1],[6,0]];

const stage = {
  span: 61,
  oct: 0,
  guide: true,
  showKeys: true,
  pinned: false,
  accPref: "flat",
  chordShowSymbol: true,
  chordShowFunc: true,
  funcKeyMode: "major",
  funcNotation: "tsd",
  trailMinNotes: 1,
  staffMode: "live",
  staffFollowKey: true,
  staffTrail: [],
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
  // 弹奏时序采集：midi -> 首次按下时间戳（ms，真正抬起且脱离延音后清除）
  onsetMap: new Map(),
  // 前序稳定和弦（>=3 音级）根音、低音与和声功能，供连续性加权与 K6/4 vs T6/4 判定
  prevChordRootPc: null,
  prevChordBassPc: null,
  prevChord: null,
  prevHarmonyFunc: null,
  lastStableHarmonyFunc: null,
  lastStableActiveKey: "",
  // 当前备选和弦切换索引（活跃音集变化时自动归 0）
  preferredAltIdx: 0,
  lastActiveKey: "",
  currentCandidates: [],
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

function ptqNowMs(overrideMs){
  if(overrideMs !== undefined && overrideMs !== null && isFinite(Number(overrideMs))) return Number(overrideMs);
  if(typeof performance !== "undefined" && performance && typeof performance.now === "function"){
    return performance.now();
  }
  return Date.now();
}

function getStageChordShowSymbol(){
  if(typeof state !== "undefined" && state && typeof state.chordShowSymbol === "boolean"){
    stage.chordShowSymbol = state.chordShowSymbol;
  }
  return stage.chordShowSymbol !== false;
}

function getStageChordShowFunc(){
  if(typeof state !== "undefined" && state && typeof state.chordShowFunc === "boolean"){
    stage.chordShowFunc = state.chordShowFunc;
  }
  return stage.chordShowFunc !== false;
}

function getStageFuncKeyMode(){
  if(typeof state !== "undefined" && state && (state.funcKeyMode === "major" || state.funcKeyMode === "minor")){
    stage.funcKeyMode = state.funcKeyMode;
  }
  return stage.funcKeyMode === "minor" ? "minor" : "major";
}

function getStageFuncNotation(){
  if(typeof state !== "undefined" && state && (state.funcNotation === "tsd" || state.funcNotation === "roman")){
    stage.funcNotation = state.funcNotation;
  }
  return stage.funcNotation === "roman" ? "roman" : "tsd";
}

function getStageTrailMinNotes(){
  if(typeof state !== "undefined" && state && (Number(state.trailMinNotes) === 3 || Number(state.trailMinNotes) === 1)){
    stage.trailMinNotes = Number(state.trailMinNotes);
  }
  return Number(stage.trailMinNotes) >= 3 ? 3 : 1;
}

function setStageChordShowSymbol(on){
  const next = !!on;
  if(!next && !getStageChordShowFunc()){
    if(typeof toast === "function") toast("和弦符号与和弦功能至少保留一项显示");
    syncStageFuncControls(true);
    return true;
  }
  stage.chordShowSymbol = next;
  saveStagePref("mlab-chord-show-symbol", "chordShowSymbol", next);
  syncStageFuncControls(true);
  updateStageHud();
  renderStageStaff();
  return stage.chordShowSymbol;
}

function setStageChordShowFunc(on){
  const next = !!on;
  if(!next && !getStageChordShowSymbol()){
    if(typeof toast === "function") toast("和弦符号与和弦功能至少保留一项显示");
    syncStageFuncControls(true);
    return true;
  }
  stage.chordShowFunc = next;
  saveStagePref("mlab-chord-show-func", "chordShowFunc", next);
  syncStageFuncControls(true);
  updateStageHud();
  renderStageStaff();
  return stage.chordShowFunc;
}

function setStageFuncKeyMode(mode){
  const next = mode === "minor" ? "minor" : "major";
  stage.funcKeyMode = next;
  saveStagePref("mlab-func-key-mode", "funcKeyMode", next);
  syncStageFuncControls(true);
  updateStageHud();
  renderStageStaff();
  broadcastStageLiveMidis("funcKeyMode");
  return stage.funcKeyMode;
}

function setStageFuncNotation(notation){
  const next = notation === "roman" ? "roman" : "tsd";
  stage.funcNotation = next;
  saveStagePref("mlab-func-notation", "funcNotation", next);
  syncStageFuncControls(true);
  updateStageHud();
  renderStageStaff();
  broadcastStageLiveMidis("funcNotation");
  return stage.funcNotation;
}

function setStageTrailMinNotes(minNotes){
  const next = Number(minNotes) >= 3 ? 3 : 1;
  stage.trailMinNotes = next;
  saveStagePref("mlab-trail-min-notes", "trailMinNotes", next);
  const mode = typeof activeMode === "function" ? activeMode() : null;
  const tonic = typeof tonicObj === "function" ? tonicObj() : {pc: 0, li: 0, acc: 0};
  syncStageStaffControls(stageStaffFixedF(mode, tonic), mode, tonic);
  return stage.trailMinNotes;
}

function syncStageFuncControls(skipRender){
  const showSym = getStageChordShowSymbol();
  const showFunc = getStageChordShowFunc();
  const keyMode = getStageFuncKeyMode();
  const notation = getStageFuncNotation();

  const symBtn = ptqEl("btnPtqShowSym");
  if(symBtn){
    if(symBtn.classList) symBtn.classList.toggle("on", showSym);
    if(typeof symBtn.setAttribute === "function") symBtn.setAttribute("aria-pressed", showSym ? "true" : "false");
  }
  const funcBtn = ptqEl("btnPtqShowFunc");
  if(funcBtn){
    if(funcBtn.classList) funcBtn.classList.toggle("on", showFunc);
    if(typeof funcBtn.setAttribute === "function") funcBtn.setAttribute("aria-pressed", showFunc ? "true" : "false");
  }
  const badge = ptqEl("ptqFuncKeyBadge");
  if(badge){
    const t = typeof tonicObj === "function" ? tonicObj() : {pc: 0, li: 0, acc: 0};
    const tStr = (t && typeof noteName === "function") ? noteName(t.li, t.acc) : "C";
    badge.textContent = `${tStr} ${keyMode === "minor" ? "小调" : "大调"}`;
  }
  const modeBox = ptqEl("ptqFuncMode");
  if(modeBox && typeof modeBox.querySelectorAll === "function"){
    modeBox.querySelectorAll("[data-mode]").forEach(b => {
      const on = b.dataset.mode === keyMode;
      if(b.classList) b.classList.toggle("on", on);
      if(typeof b.setAttribute === "function") b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  const notBox = ptqEl("ptqFuncNotation");
  if(notBox && typeof notBox.querySelectorAll === "function"){
    notBox.querySelectorAll("[data-notation]").forEach(b => {
      const on = b.dataset.notation === notation;
      if(b.classList) b.classList.toggle("on", on);
      if(typeof b.setAttribute === "function") b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  const hud = ptqEl("ptqChordHud");
  if(hud && hud.classList){
    hud.classList.toggle("no-sym", !showSym);
    hud.classList.toggle("no-func", !showFunc);
  }
  const symGrp = ptqEl("ptqChordSymGrp");
  if(symGrp) symGrp.hidden = !showSym;
  if(!skipRender){
    updateStageHud();
    renderStageStaff();
  }
}

function getStageAccPref(){
  if(typeof state !== "undefined" && state && (state.accPref === "sharp" || state.accPref === "flat")){
    stage.accPref = state.accPref;
  }
  return stage.accPref === "sharp" ? "sharp" : "flat";
}

function setStageAccPref(pref){
  const next = pref === "sharp" ? "sharp" : "flat";
  stage.accPref = next;
  saveStagePref("mlab-acc-pref", "accPref", next);
  syncStageAccPrefUI();
  recomputeStageTrailSpelling();
  updateStageHud();
  renderStageStaff();
  broadcastStageLiveMidis("accPref");
  return stage.accPref;
}

function syncStageAccPrefUI(){
  const cur = getStageAccPref();
  const box = ptqEl("ptqAccPref");
  if(box && typeof box.querySelectorAll === "function"){
    box.querySelectorAll("[data-acc]").forEach(b => {
      const on = b.dataset.acc === cur;
      if(b.classList) b.classList.toggle("on", on);
      if(typeof b.setAttribute === "function") b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
}

function ptqMidiName(midi, accPref){
  const m = Math.round(Number(midi));
  const pc = ((m % 12) + 12) % 12;
  const oct = Math.floor(m / 12) - 1;
  const pref = accPref === "sharp" || accPref === "flat" ? accPref : getStageAccPref();
  const tbl = pref === "sharp" ? PTQ_NOTE_NAMES_SHARP : PTQ_NOTE_NAMES_FLAT;
  return tbl[pc] + oct;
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

/* ---------- 视图激活、底部常驻与全局 MIDI 归属 ---------- */

function isPianoStageActive(){
  if(typeof document === "undefined") return false;
  if(document.body && document.body.dataset && document.body.dataset.view === "stage") return true;
  const sec = ptqEl("secStage");
  return !!(sec && sec.classList && typeof sec.classList.contains === "function" && sec.classList.contains("on"));
}

function isStageHandlingMidi(){
  if(isPianoStageActive()) return true;
  if(stage.pinned) return true;
  return !!(typeof state !== "undefined" && state && state.stagePinned);
}

function syncStagePinUI(){
  const on = !!stage.pinned;
  if(typeof document !== "undefined" && document.body && document.body.classList){
    document.body.classList.toggle("stage-pinned", on);
  }
  const btn = ptqEl("btnStagePin");
  if(btn){
    if(btn.classList) btn.classList.toggle("on", on);
    if(typeof btn.setAttribute === "function") btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.innerHTML = `${ptqIcon("pin")} ${on ? "取消常驻" : "固定底部常驻"}`;
  }
  const dockBtn = ptqEl("btnDockStagePin");
  if(dockBtn){
    if(dockBtn.classList) dockBtn.classList.toggle("on", on);
    if(typeof dockBtn.setAttribute === "function") dockBtn.setAttribute("aria-pressed", on ? "true" : "false");
    dockBtn.innerHTML = `${ptqIcon("piano")} ${on ? "收起琴键" : "琴键常驻"}`;
  }
}

function syncPinnedStageMetrics(){
  if(typeof document === "undefined" || !document.documentElement || !document.documentElement.style) return 0;
  const rootStyle = document.documentElement.style;
  const activePinned = !!(stage.pinned && !isPianoStageActive());
  if(!activePinned){
    if(typeof rootStyle.removeProperty === "function") rootStyle.removeProperty("--pinned-stage-h");
    return 0;
  }
  const dockHidden = !!(document.body && document.body.classList
    && typeof document.body.classList.contains === "function"
    && document.body.classList.contains("dock-hidden"));
  const deckExpanded = !dockHidden && !!(document.body && document.body.classList
    && typeof document.body.classList.contains === "function"
    && document.body.classList.contains("deck-expanded"));
  let h = 0;
  if(!deckExpanded){
    const sec = ptqEl("secStage");
    if(sec && typeof sec.getBoundingClientRect === "function"){
      const rect = sec.getBoundingClientRect();
      if(rect && isFinite(rect.height) && rect.height > 0) h = rect.height;
    }
  }
  const finalH = Math.ceil(h > 0 ? h : (deckExpanded ? 37 : 212));
  if(typeof rootStyle.setProperty === "function"){
    rootStyle.setProperty("--pinned-stage-h", finalH + "px");
  }
  return finalH;
}

function setStagePinned(pinned){
  const next = !!pinned;
  const wasPinned = !!stage.pinned;
  stage.pinned = next;
  saveStagePref("mlab-stage-pinned", "stagePinned", next);
  syncStagePinUI();
  if(next){
    wireStageOnce();
    ensureStageMidiBound();
    renderStageKeyboard();
    syncStageRackControls();
    syncStageFuncControls(true);
    syncStageGuide();
    updateStageHud();
    renderStageMidiPorts();
  } else if(wasPinned && !isPianoStageActive()){
    stageAllNotesOff();
  }
  syncPinnedStageMetrics();
  return stage.pinned;
}

/* ---------- 状态持久化读写 ---------- */

function loadStagePrefs(){
  if(typeof state !== "undefined" && state){
    if(PTQ_SPANS[state.stageSpan]) stage.span = Number(state.stageSpan);
    if(typeof state.stageGuide === "boolean") stage.guide = state.stageGuide;
    if(typeof state.stageKeys === "boolean") stage.showKeys = state.stageKeys;
    if(typeof state.stagePinned === "boolean") stage.pinned = state.stagePinned;
    if(state.accPref === "sharp" || state.accPref === "flat") stage.accPref = state.accPref;
    if(typeof state.chordShowSymbol === "boolean") stage.chordShowSymbol = state.chordShowSymbol;
    if(typeof state.chordShowFunc === "boolean") stage.chordShowFunc = state.chordShowFunc;
    if(state.funcKeyMode === "major" || state.funcKeyMode === "minor") stage.funcKeyMode = state.funcKeyMode;
    if(state.funcNotation === "tsd" || state.funcNotation === "roman") stage.funcNotation = state.funcNotation;
    if(Number(state.trailMinNotes) === 3 || Number(state.trailMinNotes) === 1) stage.trailMinNotes = Number(state.trailMinNotes);
  }
  try{
    const sp = parseInt(localStorage.getItem("mlab-stage-span"), 10);
    if(PTQ_SPANS[sp]) stage.span = sp;
    const g = localStorage.getItem("mlab-stage-guide");
    if(g === "0" || g === "1") stage.guide = g === "1";
    const k = localStorage.getItem("mlab-stage-keys");
    if(k === "0" || k === "1") stage.showKeys = k === "1";
    const pin = localStorage.getItem("mlab-stage-pinned");
    if(pin === "0" || pin === "1") stage.pinned = pin === "1";
    const ap = localStorage.getItem("mlab-acc-pref");
    if(ap === "sharp" || ap === "flat") stage.accPref = ap;
    const cs = localStorage.getItem("mlab-chord-show-symbol");
    if(cs === "0" || cs === "1") stage.chordShowSymbol = cs === "1";
    const cf = localStorage.getItem("mlab-chord-show-func");
    if(cf === "0" || cf === "1") stage.chordShowFunc = cf === "1";
    const fm = localStorage.getItem("mlab-func-key-mode");
    if(fm === "major" || fm === "minor") stage.funcKeyMode = fm;
    const fn = localStorage.getItem("mlab-func-notation");
    if(fn === "tsd" || fn === "roman") stage.funcNotation = fn;
    const tm = parseInt(localStorage.getItem("mlab-trail-min-notes"), 10);
    if(tm === 1 || tm === 3) stage.trailMinNotes = tm;
    const sm = localStorage.getItem("mlab-stage-staff-mode");
    if(sm === "live" || sm === "trail") stage.staffMode = sm;
    const sk = localStorage.getItem("mlab-stage-staff-keysig");
    if(sk === "0" || sk === "1") stage.staffFollowKey = sk === "1";
  }catch(_){}
  if(!stage.chordShowSymbol && !stage.chordShowFunc){
    stage.chordShowSymbol = true;
    if(typeof state !== "undefined" && state) state.chordShowSymbol = true;
    saveStagePref("mlab-chord-show-symbol", "chordShowSymbol", true);
  }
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

function broadcastStageLiveMidis(source){
  const active = getStageActiveMidis();
  const meta = {source: source || "stage"};
  if(typeof notifyGlobalLiveMidis === "function"){
    try{ notifyGlobalLiveMidis(active, meta); }catch(_){}
  } else if(typeof window !== "undefined" && typeof window.onGlobalLiveMidisChanged === "function"){
    try{ window.onGlobalLiveMidisChanged(active, meta); }catch(_){}
  }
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

function stageEscapeHtml(s){
  if(typeof escapeHtml === "function") return escapeHtml(s);
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getStageChordBehavior(){
  return {
    onsetMap: stage.onsetMap,
    prevRootPc: stage.prevChordRootPc,
    prevBassPc: stage.prevChordBassPc,
    sustainedMidis: stage.sustainedMidis,
  };
}

function collectStageChordCandidates(sp){
  const list = [];
  const seen = new Set();
  const pushCand = c => {
    if(!c || !c.symbol || seen.has(c.symbol)) return;
    seen.add(c.symbol);
    list.push(c);
  };
  if(sp && sp.id){
    pushCand(sp.id);
    if(Array.isArray(sp.id.alternates)){
      for(const alt of sp.id.alternates) pushCand(alt);
    }
  }
  return list;
}

function cycleStageChordAlt(){
  if(!Array.isArray(stage.currentCandidates) || stage.currentCandidates.length < 2) return false;
  stage.preferredAltIdx = (stage.preferredAltIdx + 1) % stage.currentCandidates.length;
  updateStageHud();
  renderStageStaff();
  return true;
}

function analyzeStageHarmonyFunc(chordOrMidis, tonicPc, sp, midis){
  if(typeof analyzeChordFunction !== "function") return null;
  try{
    let input = chordOrMidis;
    if(chordOrMidis && typeof chordOrMidis === "object" && !Array.isArray(chordOrMidis)){
      const pcs = Array.isArray(midis) && midis.length
        ? Array.from(new Set(midis.map(m => ((Math.round(Number(m)) % 12) + 12) % 12)))
        : (sp && Array.isArray(sp.notes) && sp.notes.length
          ? Array.from(new Set(sp.notes.map(n => ((n.midi % 12) + 12) % 12)))
          : null);
      input = {
        id: chordOrMidis,
        notes: (sp && Array.isArray(sp.notes)) ? sp.notes : null,
        pcs: pcs,
      };
    }
    return analyzeChordFunction(input, tonicPc, {
      keyMode: getStageFuncKeyMode(),
      notation: getStageFuncNotation(),
      accPref: getStageAccPref(),
      prevChord: stage.prevHarmonyFunc || stage.prevChord,
    });
  }catch(_){
    return null;
  }
}

function updateStageHud(){
  const hudEl = ptqEl("ptqChordHud");
  const symGrpEl = ptqEl("ptqChordSymGrp");
  const symEl = ptqEl("ptqChordSym");
  const altEl = ptqEl("ptqChordAlt");
  const metaEl = ptqEl("ptqChordMeta");
  const funcEl = ptqEl("ptqChordFunc");
  const funcMainEl = ptqEl("ptqFuncMain");
  const funcNameEl = ptqEl("ptqFuncName");
  const funcMultiEl = ptqEl("ptqFuncMulti");
  const capBtn = ptqEl("btnPtqCapture");
  const showSym = getStageChordShowSymbol();
  const showFunc = getStageChordShowFunc();
  if(hudEl && hudEl.classList){
    hudEl.classList.toggle("no-sym", !showSym);
    hudEl.classList.toggle("no-func", !showFunc);
  }
  if(symGrpEl) symGrpEl.hidden = !showSym;
  const active = getStageActiveMidis();
  const mode = typeof activeMode === "function" ? activeMode() : null;
  const t = typeof tonicObj === "function" ? tonicObj() : {pc: 0, li: 0, acc: 0};
  const f = stageStaffFixedF(mode, t);

  if(!active.length){
    if(stage.lastStableHarmonyFunc){
      stage.prevHarmonyFunc = stage.lastStableHarmonyFunc;
      stage.lastStableHarmonyFunc = null;
      stage.lastStableActiveKey = "";
    }
    stage.lastActiveKey = "";
    stage.preferredAltIdx = 0;
    stage.currentCandidates = [];
    if(symEl){
      symEl.hidden = !showSym;
      symEl.textContent = "弹奏或输入 MIDI…";
      if(symEl.classList) symEl.classList.add("idle");
    }
    if(altEl){
      altEl.hidden = true;
      altEl.textContent = "";
    }
    if(funcEl){
      funcEl.hidden = !showFunc;
      if(funcEl.dataset) funcEl.dataset.group = "";
    }
    if(funcMainEl){
      funcMainEl.textContent = "—";
      if(funcMainEl.dataset) funcMainEl.dataset.group = "";
    }
    if(funcNameEl) funcNameEl.textContent = "";
    if(funcMultiEl){
      funcMultiEl.hidden = true;
      funcMultiEl.innerHTML = "";
    }
    if(metaEl){
      if(stage.lastChordMidis.length){
        const lastSp = stageSpellCollection(stage.lastChordMidis, mode, t, f, stage.staffFollowKey);
        const lastLabel = (lastSp.id && lastSp.id.symbol)
          ? lastSp.id.symbol
          : (lastSp.notes.length <= 1 ? lastSp.noteStr : `${lastSp.notes.length} 音和声`);
        metaEl.textContent = `上次：${lastLabel} · 可直接点捕获`;
      } else {
        metaEl.textContent = "鼠标滑奏 / 双排键盘 / 外接 MIDI 实时识别";
      }
    }
    if(capBtn) capBtn.disabled = stage.lastChordMidis.length === 0;
    return null;
  }

  const activeKey = active.join(",");
  if(activeKey !== stage.lastActiveKey){
    if(stage.lastStableHarmonyFunc && stage.lastStableActiveKey && stage.lastStableActiveKey !== activeKey){
      stage.prevHarmonyFunc = stage.lastStableHarmonyFunc;
    }
    stage.lastActiveKey = activeKey;
    stage.preferredAltIdx = 0;
  }

  stage.lastChordMidis = active.slice();
  const behavior = getStageChordBehavior();
  const sp = stageSpellCollection(active, mode, t, f, stage.staffFollowKey, behavior);
  const candidates = collectStageChordCandidates(sp);
  stage.currentCandidates = candidates;

  const selIdx = candidates.length ? (stage.preferredAltIdx % candidates.length) : 0;
  const displayId = candidates.length ? candidates[selIdx] : sp.id;
  const nextAlt = candidates.length >= 2 ? candidates[(selIdx + 1) % candidates.length] : null;
  const displaySymbol = (displayId && displayId.symbol) ? displayId.symbol : (sp.symbol || sp.noteStr);

  if(symEl){
    symEl.hidden = !showSym;
    symEl.textContent = displaySymbol;
    if(symEl.classList) symEl.classList.remove("idle");
  }
  if(altEl){
    if(showSym && nextAlt && nextAlt.symbol && nextAlt.symbol !== displaySymbol){
      altEl.hidden = false;
      altEl.textContent = `亦作 ${nextAlt.symbol}`;
      altEl.title = "点击切换主/备选和弦解释";
    } else {
      altEl.hidden = true;
      altEl.textContent = "";
    }
  }
  if(metaEl){
    let metaTxt = "";
    if(displayId && displayId.label){
      const segs = String(displayId.label).split(" · ");
      metaTxt = segs[1] || "";
    } else if(sp.notes.length === 1){
      metaTxt = showSym ? "单音" : sp.noteStr;
    } else {
      metaTxt = `${sp.notes.length} 音集群`;
    }
    metaEl.textContent = metaTxt;
  }

  let latestFnRes = null;
  if(showFunc){
    const fnRes = analyzeStageHarmonyFunc(displayId || active, t.pc, sp, active);
    latestFnRes = fnRes;
    if(funcEl){
      funcEl.hidden = false;
      if(funcEl.dataset) funcEl.dataset.group = (fnRes && fnRes.primary && fnRes.primary.group) || "";
    }
    if(fnRes && fnRes.primary){
      const p = fnRes.primary;
      if(funcMainEl){
        funcMainEl.innerHTML = p.displayHtml || stageEscapeHtml(p.display || "");
        if(funcMainEl.dataset) funcMainEl.dataset.group = p.group || "";
      }
      if(funcNameEl){
        funcNameEl.textContent = [p.cnName, p.resolveHint].filter(Boolean).join(" · ");
      }
      if(funcMultiEl){
        const secs = Array.isArray(fnRes.secondary) ? fnRes.secondary.filter(Boolean) : [];
        if(secs.length){
          funcMultiEl.hidden = false;
          funcMultiEl.innerHTML = secs.map(sec => {
            const gAttr = stageEscapeHtml(sec.group || "");
            const symHtml = sec.displayHtml || stageEscapeHtml(sec.display || "");
            const cnPart = sec.cnName ? ` · ${stageEscapeHtml(sec.cnName)}` : "";
            return `<span class="ptq-fchip" data-group="${gAttr}">兼 ${symHtml}${cnPart}</span>`;
          }).join("");
        } else {
          funcMultiEl.hidden = true;
          funcMultiEl.innerHTML = "";
        }
      }
    } else {
      if(funcMainEl){
        funcMainEl.textContent = "—";
        if(funcMainEl.dataset) funcMainEl.dataset.group = "";
      }
      if(funcNameEl){
        funcNameEl.textContent = active.length < 3 ? "需 ≥3 音构成和弦功能" : "";
      }
      if(funcMultiEl){
        funcMultiEl.hidden = true;
        funcMultiEl.innerHTML = "";
      }
    }
  } else {
    if(funcEl) funcEl.hidden = true;
    if(funcMultiEl){
      funcMultiEl.hidden = true;
      funcMultiEl.innerHTML = "";
    }
  }

  // 当识别出稳定 >=3 不同音级和弦时更新前序根音/低音与和声功能
  const distinctPcCount = new Set(active.map(m => ((m % 12) + 12) % 12)).size;
  if(distinctPcCount >= 3 && displayId && isFinite(displayId.rootPc)){
    stage.prevChordRootPc = ((displayId.rootPc % 12) + 12) % 12;
    stage.prevChordBassPc = isFinite(displayId.bassPc)
      ? (((displayId.bassPc % 12) + 12) % 12)
      : (((active[0] % 12) + 12) % 12);
    stage.prevChord = displayId;
    if(latestFnRes && latestFnRes.primary){
      stage.lastStableHarmonyFunc = latestFnRes;
      stage.lastStableActiveKey = activeKey;
    }
  }

  if(capBtn) capBtn.disabled = false;
  return displayId;
}

function stageNoteOn(midi, velocity, source, opts){
  const m = Math.round(Number(midi));
  if(!isFinite(m) || m < 0 || m > 127) return false;
  const vel = (velocity !== undefined && velocity !== null && isFinite(Number(velocity)))
    ? Math.max(0.02, Math.min(1, Number(velocity)))
    : 0.8;
  const src = source || "pointer";
  const alreadySounding = stage.heldBySource.has(m) || stage.sustainedMidis.has(m);
  let set = stage.heldBySource.get(m);
  if(!set){
    set = new Set();
    stage.heldBySource.set(m, set);
  }
  set.add(src);
  stage.sustainedMidis.delete(m);
  stage.velocities.set(m, vel);
  const onsetTs = ptqNowMs(opts && isFinite(opts.now) ? opts.now : null);
  if(!alreadySounding || !stage.onsetMap.has(m)){
    stage.onsetMap.set(m, onsetTs);
  }

  if(typeof liveNoteOn === "function"){
    const a4 = (typeof state !== "undefined" && state && state.a4) ? state.a4 : 440;
    const tpc = typeof tonicObj === "function" ? tonicObj().pc : 0;
    liveNoteOn(m, vel, Object.assign({a4: a4, tonicPc: tpc}, opts || {}));
  }
  syncKeyVisual(m);
  recordStageStaffTrail(m, opts && isFinite(opts.now) ? opts.now : Date.now());
  updateStageHud();
  renderStageStaff();
  broadcastStageLiveMidis(src);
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
      stage.onsetMap.delete(m);
    }
    if(typeof liveNoteOff === "function"){
      liveNoteOff(m, opts || {});
    }
  }
  syncKeyVisual(m);
  updateStageHud();
  renderStageStaff();
  broadcastStageLiveMidis(src);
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
      if(!stage.heldBySource.has(m)){
        stage.velocities.delete(m);
        stage.onsetMap.delete(m);
      }
      syncKeyVisual(m);
    }
    updateStageHud();
    renderStageStaff();
    broadcastStageLiveMidis(opts && opts.fromMidi ? "midi" : "sustain");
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
  stage.onsetMap.clear();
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
  renderStageStaff();
  broadcastStageLiveMidis(opts && opts.fromMidi ? "midi" : "stage");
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

/* ---------- 实时大谱表五线谱（#ptqStaffSvg） ---------- */

function spellStageMidi(midi, mode, tonic, fixedF, followKey){
  const m = Math.round(Number(midi));
  const pc = ((m % 12) + 12) % 12;
  const useKey = followKey !== false;

  if(useKey && mode && tonic && typeof spell === "function"){
    const sp = spell(mode, tonic);
    if(Array.isArray(sp)){
      const hitIdx = sp.findIndex(s => s && (((s.abs % 12) + 12) % 12) === pc);
      if(hitIdx >= 0){
        const hit = sp[hitIdx];
        const li = hit.li;
        const nacc = hit.nacc || 0;
        const oct = typeof octaveFor === "function" ? octaveFor(li, m) : (Math.floor(m / 12) - 1);
        const ch = typeof charNotes === "function" ? charNotes(mode) : {idx: []};
        const isChar = Array.isArray(ch.idx) && ch.idx.indexOf(hitIdx) >= 0;
        const letter = "CDEFGAB"[li];
        const accSym = nacc > 0 ? "♯".repeat(nacc) : (nacc < 0 ? "♭".repeat(-nacc) : "");
        return {
          step: li + 7 * oct,
          li: li,
          nacc: nacc,
          midi: m,
          name: (hit.name || (letter + accSym)) + oct,
          hi: isChar,
        };
      }
    }
  }

  const preferFlat = (fixedF != null && isFinite(Number(fixedF)) && Number(fixedF) !== 0)
    ? (Number(fixedF) < 0)
    : (getStageAccPref() !== "sharp");
  const pair = (preferFlat ? PTQ_PC_FLAT : PTQ_PC_SHARP)[pc];
  const li = pair[0];
  const nacc = pair[1];
  const oct = typeof octaveFor === "function" ? octaveFor(li, m) : (Math.floor(m / 12) - 1);
  const letter = "CDEFGAB"[li];
  const accSym = nacc > 0 ? "♯".repeat(nacc) : (nacc < 0 ? "♭".repeat(-nacc) : "");
  return {
    step: li + 7 * oct,
    li: li,
    nacc: nacc,
    midi: m,
    name: letter + accSym + oct,
    shortName: letter + accSym,
    hi: false,
  };
}

function stageSpellCollection(midis, mode, tonic, fixedF, followKey, behavior){
  const pref = getStageAccPref();
  const useFollow = followKey !== undefined ? !!followKey : !!stage.staffFollowKey;
  const beh = behavior !== undefined ? behavior : null;
  if(typeof spellChordCollection === "function"){
    const opts = {
      tonicPc: tonic && isFinite(tonic.pc) ? tonic.pc : 0,
      mode: mode || null,
      tonic: tonic || null,
      fixedF: fixedF,
      followKey: useFollow,
      accPref: pref,
    };
    if(beh) opts.behavior = beh;
    return spellChordCollection(midis, opts);
  }
  const uniq = Array.from(new Set(
    (Array.isArray(midis) ? midis : [])
      .map(Number)
      .filter(n => isFinite(n) && n >= 0 && n <= 127)
      .map(Math.round)
  )).sort((a, b) => a - b);
  if(!uniq.length){
    return {id: null, symbol: "", notes: [], noteStr: "", compactSub: "", treble: [], bass: []};
  }
  const notes = uniq.map(m => spellStageMidi(m, mode, tonic, fixedF, useFollow));
  const treble = notes.filter(n => n.midi >= 60);
  const bass = notes.filter(n => n.midi < 60);
  const tpc = tonic && isFinite(tonic.pc) ? tonic.pc : 0;
  const idOpts = {flat: pref !== "sharp"};
  if(beh) idOpts.behavior = beh;
  const id = typeof identifyChord === "function" ? identifyChord(uniq, tpc, idOpts) : null;
  const noteStr = notes.map(n => n.name).join(" ");
  const compactSub = Array.from(new Set(notes.map(n => n.shortName || n.name))).join(" ");
  return {
    id: id,
    symbol: id ? id.symbol : noteStr,
    notes: notes,
    noteStr: noteStr,
    compactSub: compactSub,
    treble: treble,
    bass: bass,
  };
}

function splitStageGrandNotes(midis, mode, tonic, fixedF, followKey){
  const res = stageSpellCollection(midis, mode, tonic, fixedF, followKey);
  return {
    treble: res.treble,
    bass: res.bass,
    notes: res.notes,
    symbol: res.symbol,
    noteStr: res.noteStr,
    compactSub: res.compactSub,
    id: res.id,
  };
}

function stageStaffFixedF(mode, tonic){
  if(!stage.staffFollowKey) return 0;
  if(typeof keyFifthsFor === "function" && mode && tonic){
    try{ return keyFifthsFor(mode, tonic); }catch(_){}
  }
  return 0;
}

function stageStaffChordMeta(midis, tonic, mode, fixedF){
  const m = mode !== undefined ? mode : (typeof activeMode === "function" ? activeMode() : null);
  const t = tonic || (typeof tonicObj === "function" ? tonicObj() : {pc: 0, li: 0, acc: 0});
  const f = fixedF !== undefined ? fixedF : stageStaffFixedF(m, t);
  const sp = stageSpellCollection(midis, m, t, f, stage.staffFollowKey);
  return {
    label: sp.symbol || sp.noteStr,
    sub: sp.noteStr,
    compactSub: sp.notes.length <= 1 ? sp.noteStr : sp.compactSub,
    sp: sp,
  };
}

function recomputeStageTrailSpelling(){
  if(!stage.staffTrail.length) return;
  const mode = typeof activeMode === "function" ? activeMode() : null;
  const tonic = typeof tonicObj === "function" ? tonicObj() : {pc: 0, li: 0, acc: 0};
  const f = stageStaffFixedF(mode, tonic);
  for(const item of stage.staffTrail){
    const meta = stageStaffChordMeta(item.midis, tonic, mode, f);
    item.label = meta.label;
    item.sub = meta.sub;
    item.compactSub = meta.compactSub;
  }
}

function recordStageStaffTrail(midiOrMidis, nowMs){
  const incoming = Array.isArray(midiOrMidis)
    ? Array.from(new Set(midiOrMidis.map(n => Math.round(Number(n))).filter(n => isFinite(n) && n >= 0 && n <= 127))).sort((a, b) => a - b)
    : (() => {
        const m = Math.round(Number(midiOrMidis));
        return (isFinite(m) && m >= 0 && m <= 127) ? [m] : [];
      })();
  if(!incoming.length) return;
  const now = isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const mode = typeof activeMode === "function" ? activeMode() : null;
  const tonic = typeof tonicObj === "function" ? tonicObj() : {pc: 0, li: 0, acc: 0};
  const f = stageStaffFixedF(mode, tonic);
  const minNotes = getStageTrailMinNotes();
  const last = stage.staffTrail.length ? stage.staffTrail[stage.staffTrail.length - 1] : null;
  const inSet = new Set(incoming);
  const anyPrevActive = !!(last && last.midis.some(pm =>
    !inSet.has(pm) && (stage.heldBySource.has(pm) || stage.sustainedMidis.has(pm))
  ));

  if(minNotes >= 3){
    const activeSet = new Set(getStageActiveMidis());
    for(const m of incoming) activeSet.add(m);
    const candMidis = Array.from(activeSet).sort((a, b) => a - b);
    const distinctPcs = new Set(candMidis.map(n => ((n % 12) + 12) % 12)).size;
    if(distinctPcs < minNotes) return;

    if(last && (now - last.ts) <= PTQ_STAFF_MERGE_MS && anyPrevActive){
      const merged = Array.from(new Set(last.midis.concat(candMidis))).sort((a, b) => a - b);
      last.midis = merged;
      last.ts = now;
      const meta = stageStaffChordMeta(last.midis, tonic, mode, f);
      last.label = meta.label;
      last.sub = meta.sub;
      last.compactSub = meta.compactSub;
      return;
    }

    const meta = stageStaffChordMeta(candMidis, tonic, mode, f);
    stage.staffTrail.push({
      midis: candMidis,
      label: meta.label,
      sub: meta.sub,
      compactSub: meta.compactSub,
      ts: now,
    });
    while(stage.staffTrail.length > PTQ_STAFF_TRAIL_MAX){
      stage.staffTrail.shift();
    }
    return;
  }

  if(last && (now - last.ts) <= PTQ_STAFF_MERGE_MS && anyPrevActive){
    for(const m of incoming){
      if(last.midis.indexOf(m) < 0) last.midis.push(m);
    }
    last.midis.sort((a, b) => a - b);
    last.ts = now;
    const meta = stageStaffChordMeta(last.midis, tonic, mode, f);
    last.label = meta.label;
    last.sub = meta.sub;
    last.compactSub = meta.compactSub;
    return;
  }

  const meta = stageStaffChordMeta(incoming, tonic, mode, f);
  stage.staffTrail.push({
    midis: incoming.slice(),
    label: meta.label,
    sub: meta.sub,
    compactSub: meta.compactSub,
    ts: now,
  });
  while(stage.staffTrail.length > PTQ_STAFF_TRAIL_MAX){
    stage.staffTrail.shift();
  }
}

function clearStageStaffTrail(){
  stage.staffTrail.length = 0;
  renderStageStaff();
}

function syncStageStaffControls(f, mode, tonic){
  const infoEl = ptqEl("ptqStaffKeyInfo");
  if(infoEl){
    if(!stage.staffFollowKey){
      infoEl.textContent = "大谱表 · 无调号 (C)";
    } else {
      const tStr = (tonic && typeof noteName === "function") ? noteName(tonic.li, tonic.acc) : "C";
      const mName = mode && mode.cn ? mode.cn : "";
      const sigTxt = (typeof keySigLabel === "function" && mode)
        ? keySigLabel(mode, f)
        : (f === 0 ? "无升降号" : (Math.abs(f) + " 个" + (f > 0 ? "升号" : "降号")));
      infoEl.textContent = `${sigTxt}${mName ? " · " + tStr + " " + mName : ""}`;
    }
  }
  const modeBox = ptqEl("ptqStaffMode");
  if(modeBox && typeof modeBox.querySelectorAll === "function"){
    modeBox.querySelectorAll("[data-mode]").forEach(b => {
      const on = b.dataset.mode === stage.staffMode;
      if(b.classList) b.classList.toggle("on", on);
      if(typeof b.setAttribute === "function") b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  const ksBtn = ptqEl("btnPtqStaffKeySig");
  if(ksBtn){
    if(ksBtn.classList) ksBtn.classList.toggle("on", !!stage.staffFollowKey);
    if(typeof ksBtn.setAttribute === "function") ksBtn.setAttribute("aria-pressed", stage.staffFollowKey ? "true" : "false");
  }
  const min3Btn = ptqEl("btnPtqTrailMin3");
  if(min3Btn){
    const min3On = getStageTrailMinNotes() >= 3;
    if(min3Btn.classList) min3Btn.classList.toggle("on", min3On);
    if(typeof min3Btn.setAttribute === "function") min3Btn.setAttribute("aria-pressed", min3On ? "true" : "false");
    min3Btn.textContent = "仅≥3音";
  }
  const clrBtn = ptqEl("btnPtqStaffClear");
  if(clrBtn){
    clrBtn.hidden = stage.staffMode !== "trail" || stage.staffTrail.length === 0;
  }
  syncStageAccPrefUI();
}

function stageStaffFuncBadge(chordOrMidis, tonicPc, sp, midis){
  if(!getStageChordShowFunc() || typeof analyzeChordFunction !== "function") return {text: "", group: ""};
  const fnRes = analyzeStageHarmonyFunc(chordOrMidis, tonicPc, sp, midis);
  if(!fnRes || !fnRes.primary) return {text: "", group: ""};
  const notation = getStageFuncNotation();
  const txt = typeof formatHarmonyFuncShort === "function"
    ? formatHarmonyFuncShort(fnRes, notation)
    : (fnRes.primary.display || "");
  return {text: txt || "", group: fnRes.primary.group || ""};
}

function renderStageStaff(){
  const svg = ptqEl("ptqStaffSvg");
  if(!svg) return false;
  // 底部常驻且非全页 stage 视图时谱表被 CSS 隐藏，跳过 SVG 重绘
  if(stage.pinned && !isPianoStageActive()) return false;

  const mode = typeof activeMode === "function" ? activeMode() : null;
  const tonic = typeof tonicObj === "function" ? tonicObj() : {pc: 0, li: 0, acc: 0};
  const f = stageStaffFixedF(mode, tonic);
  const showSym = getStageChordShowSymbol();
  syncStageStaffControls(f, mode, tonic);

  const emptyEl = ptqEl("ptqStaffEmpty");
  const mkEmpty = () => ({notes: [], label: "", sub: ""});
  const trebleGroups = [];
  const bassGroups = [];
  let isEmpty = true;

  if(stage.staffMode === "trail"){
    const list = stage.staffTrail.slice(-PTQ_STAFF_TRAIL_MAX);
    isEmpty = list.length === 0;
    if(isEmpty){
      for(let i = 0; i < 4; i++){
        trebleGroups.push(mkEmpty());
        bassGroups.push(mkEmpty());
      }
    } else {
      list.forEach((item, idx) => {
        const sp = stageSpellCollection(item.midis, mode, tonic, f, stage.staffFollowKey);
        const isLast = idx === list.length - 1;
        const trailSub = sp.notes.length <= 1
          ? sp.noteStr
          : Array.from(new Set(sp.notes.map(n => n.shortName || n.name))).join(" · ");
        const fnBadge = stageStaffFuncBadge(sp.id || item.midis, tonic.pc, sp, item.midis);
        trebleGroups.push({
          notes: sp.treble,
          midis: sp.treble.map(n => n.midi),
          label: showSym ? (sp.symbol || item.label || "") : "",
          func: fnBadge.text,
          funcGroup: fnBadge.group,
          sub: "",
          hi: isLast,
          active: isLast,
        });
        bassGroups.push({
          notes: sp.bass,
          midis: sp.bass.map(n => n.midi),
          label: "",
          sub: trailSub || item.compactSub || item.sub || "",
          hi: isLast,
          active: isLast,
        });
      });
      while(trebleGroups.length < 4){
        trebleGroups.push(mkEmpty());
        bassGroups.push(mkEmpty());
      }
    }
  } else {
    const active = getStageActiveMidis();
    isEmpty = active.length === 0;
    if(isEmpty){
      for(let i = 0; i < 3; i++){
        trebleGroups.push(mkEmpty());
        bassGroups.push(mkEmpty());
      }
    } else {
      const sp = stageSpellCollection(active, mode, tonic, f, stage.staffFollowKey, getStageChordBehavior());
      const cands = collectStageChordCandidates(sp);
      const selCand = cands.length ? cands[stage.preferredAltIdx % cands.length] : sp.id;
      const liveLabel = showSym ? ((selCand && selCand.symbol) || sp.symbol || sp.noteStr) : "";
      const fnBadge = stageStaffFuncBadge(selCand || active, tonic.pc, sp, active);
      const liveSub = sp.notes.map(n => n.name).join(" · ");
      trebleGroups.push(mkEmpty());
      trebleGroups.push({
        notes: sp.treble,
        midis: sp.treble.map(n => n.midi),
        label: liveLabel,
        func: fnBadge.text,
        funcGroup: fnBadge.group,
        sub: "",
        active: true,
      });
      trebleGroups.push(mkEmpty());
      bassGroups.push(mkEmpty());
      bassGroups.push({
        notes: sp.bass,
        midis: sp.bass.map(n => n.midi),
        label: "",
        sub: liveSub,
        active: true,
      });
      bassGroups.push(mkEmpty());
    }
  }

  if(emptyEl) emptyEl.hidden = !isEmpty;

  if(typeof drawGrand === "function"){
    const isLive = stage.staffMode !== "trail";
    const res = drawGrand(trebleGroups, bassGroups, {
      fixedF: f,
      scale: 2.0,
      slotW: isLive ? 136 : 86,
      alignColumns: true,
      stageStyle: true,
    });
    if(res){
      const w = Math.ceil(res.W);
      const h = Math.ceil(res.H);
      svg.setAttribute("viewBox", "0 0 " + w + " " + h);
      svg.setAttribute("width", String(w));
      svg.setAttribute("height", String(h));
      svg.innerHTML = res.markup;
    }
  }
  if(stage.staffMode === "trail"){
    const canvas = ptqEl("ptqStaffCanvas");
    if(canvas && isFinite(canvas.scrollWidth) && isFinite(canvas.clientWidth)
      && canvas.scrollWidth > canvas.clientWidth){
      canvas.scrollLeft = canvas.scrollWidth;
    }
  }
  return true;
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
  if(!isStageHandlingMidi()) return;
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
    const initPromise = typeof WebMidiBridge.autoInit === "function"
      ? WebMidiBridge.autoInit()
      : WebMidiBridge.init();
    if(initPromise && typeof initPromise.then === "function"){
      initPromise.then(snap => renderStageMidiPorts(snap));
    }
  } else {
    renderStageMidiPorts();
  }
}

/* ---------- 渲染琴床与工具机架 ---------- */

function computeStageDegreeMap(){
  const degMap = new Map();
  if(typeof activeMode !== "function" || typeof tonicObj !== "function" || typeof spell !== "function") return degMap;
  const m = activeMode();
  const t = tonicObj();
  if(!m || !t) return degMap;
  try{
    const sp = spell(m, t);
    if(Array.isArray(sp)){
      sp.forEach(s => {
        if(s && isFinite(s.abs)) degMap.set(((s.abs % 12) + 12) % 12, s.roman || "");
      });
    }
  }catch(_){}
  return degMap;
}

function renderStageKeyboard(){
  const kb = ptqEl("ptqKeyboard");
  if(!kb) return null;
  const layout = buildStagePianoLayout(stage.span, stage.oct);
  const gMap = stage.guide ? computeGuideMap() : new Map();
  const dMap = stage.guide ? computeStageDegreeMap() : new Map();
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
    const degTxt = role ? (dMap.get(k.pc) || "") : "";
    const degLabel = degTxt ? `<span class="ptq-deg">${degTxt}</span>` : "";
    const cLabel = (!k.isBlack && k.isC) ? `<span class="ptq-clab">${k.note}</span>` : "";
    const qLabel = qCap ? `<span class="ptq-qkey">${qCap}</span>` : "";
    const cls = (k.isBlack ? "ptq-bk" : "ptq-wk") + guideCls + actCls;
    const style = `left:${k.left.toFixed(4)}%;width:${k.width.toFixed(4)}%`;
    return `<div class="${cls}" style="${style}" data-midi="${k.midi}" data-pc="${k.pc}" data-note="${k.note}" `
      + `role="button" tabindex="-1" aria-label="${k.note}">`
      + `<span class="ptq-guide-dot" aria-hidden="true"></span>`
      + degLabel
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
    const rawT = typeof getTimbre === "function" ? getTimbre()
      : ((typeof state !== "undefined" && state && state.timbre) ? state.timbre : "grand");
    const curT = PTQ_TIMBRES.some(t => t.id === rawT) ? rawT : "grand";
    if(!timSel.options || !timSel.options.length){
      timSel.innerHTML = PTQ_TIMBRE_GROUPS.map(g =>
        `<optgroup label="${g.label}">`
        + g.items.map(t => `<option value="${t.id}"${t.id === curT ? " selected" : ""}>${t.label}</option>`).join("")
        + `</optgroup>`
      ).join("");
    }
    timSel.value = curT;
  }

  const volEl = ptqEl("ptqVol");
  if(volEl && (typeof document === "undefined" || document.activeElement !== volEl)){
    const vol = typeof getMasterVolume === "function"
      ? getMasterVolume()
      : ((typeof state !== "undefined" && state && isFinite(Number(state.volume))) ? Number(state.volume) : 100);
    volEl.value = String(Math.max(0, Math.min(150, Math.round(vol))));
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

  // 音色切换（支持 10 档主音色，切采样音色即时预热 SoundBankEngine）
  const timSel = ptqEl("ptqTimbre");
  if(timSel){
    timSel.addEventListener("change", () => {
      const v = timSel.value;
      if(typeof setTimbre === "function") setTimbre(v);
      if(typeof store !== "undefined" && store && typeof store.set === "function"){
        try{ store.set("timbre", v); }catch(_){}
      }
      if(typeof SoundBankEngine !== "undefined" && SoundBankEngine
        && typeof SoundBankEngine.hasSample === "function" && SoundBankEngine.hasSample(v)
        && typeof SoundBankEngine.ensureLoaded === "function"){
        const ctx = typeof audio === "function" ? audio(true) : null;
        if(ctx){
          try{ SoundBankEngine.ensureLoaded(ctx, v); }catch(_){}
        }
      }
    });
  }

  // 全局主音量可拖调数值框（0–150%）
  const volEl = ptqEl("ptqVol");
  if(volEl){
    const applyVol = v => {
      const raw = Number(v);
      const clamped = Math.max(0, Math.min(150, Math.round(isFinite(raw) ? raw : 100)));
      if(typeof applyMasterVolume === "function"){
        applyMasterVolume(clamped, false);
      } else {
        if(typeof setMasterVolume === "function") setMasterVolume(clamped);
        saveStagePref("mlab-volume", "volume", clamped);
      }
    };
    if(typeof bindScrubNumber === "function"){
      bindScrubNumber(volEl, {min: 0, max: 150, step: 1, defaultVal: 100, onChange: applyVol});
    }
    volEl.addEventListener("input", () => applyVol(volEl.value));
    volEl.addEventListener("change", () => applyVol(volEl.value));
  }

  // 底部常驻开关
  const pinBtn = ptqEl("btnStagePin");
  if(pinBtn) pinBtn.addEventListener("click", () => setStagePinned(!stage.pinned));

  // 监听视口与 #secStage 尺寸变化，保持 --pinned-stage-h 零遮挡同步
  if(typeof window !== "undefined" && typeof window.addEventListener === "function"){
    window.addEventListener("resize", syncPinnedStageMetrics);
  }
  const secStageEl = ptqEl("secStage");
  if(secStageEl && typeof ResizeObserver === "function"){
    try{
      const ro = new ResizeObserver(() => syncPinnedStageMetrics());
      ro.observe(secStageEl);
    }catch(_){}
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

  // 和弦符号 / 和弦功能不互斥双开关、大小调快切、TSD/级数快切与备选和弦切换
  const showSymBtn = ptqEl("btnPtqShowSym");
  if(showSymBtn) showSymBtn.addEventListener("click", () => setStageChordShowSymbol(!getStageChordShowSymbol()));
  const showFuncBtn = ptqEl("btnPtqShowFunc");
  if(showFuncBtn) showFuncBtn.addEventListener("click", () => setStageChordShowFunc(!getStageChordShowFunc()));
  const altBtn = ptqEl("ptqChordAlt");
  if(altBtn) altBtn.addEventListener("click", () => cycleStageChordAlt());
  const funcModeBox = ptqEl("ptqFuncMode");
  if(funcModeBox && typeof funcModeBox.querySelectorAll === "function"){
    funcModeBox.querySelectorAll("[data-mode]").forEach(btn => {
      btn.addEventListener("click", () => setStageFuncKeyMode(btn.dataset.mode));
    });
  }
  const funcNotBox = ptqEl("ptqFuncNotation");
  if(funcNotBox && typeof funcNotBox.querySelectorAll === "function"){
    funcNotBox.querySelectorAll("[data-notation]").forEach(btn => {
      btn.addEventListener("click", () => setStageFuncNotation(btn.dataset.notation));
    });
  }

  // 实时五线谱模式切换、调号跟随、仅>=3音过滤与清空连奏轨迹
  const staffModeBox = ptqEl("ptqStaffMode");
  if(staffModeBox && typeof staffModeBox.querySelectorAll === "function"){
    staffModeBox.querySelectorAll("[data-mode]").forEach(btn => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.mode === "trail" ? "trail" : "live";
        if(next === stage.staffMode) return;
        stage.staffMode = next;
        try{ localStorage.setItem("mlab-stage-staff-mode", next); }catch(_){}
        renderStageStaff();
      });
    });
  }
  const staffKsBtn = ptqEl("btnPtqStaffKeySig");
  if(staffKsBtn) staffKsBtn.addEventListener("click", () => {
    stage.staffFollowKey = !stage.staffFollowKey;
    try{ localStorage.setItem("mlab-stage-staff-keysig", stage.staffFollowKey ? "1" : "0"); }catch(_){}
    recomputeStageTrailSpelling();
    updateStageHud();
    renderStageStaff();
  });
  const min3Btn = ptqEl("btnPtqTrailMin3");
  if(min3Btn) min3Btn.addEventListener("click", () => {
    setStageTrailMinNotes(getStageTrailMinNotes() >= 3 ? 1 : 3);
  });
  const staffClrBtn = ptqEl("btnPtqStaffClear");
  if(staffClrBtn) staffClrBtn.addEventListener("click", () => clearStageStaffTrail());

  // 默认 ♯ / 默认 ♭ 独立升降号倾向开关
  const accPrefBox = ptqEl("ptqAccPref");
  if(accPrefBox && typeof accPrefBox.querySelectorAll === "function"){
    accPrefBox.querySelectorAll("[data-acc]").forEach(btn => {
      btn.addEventListener("click", () => setStageAccPref(btn.dataset.acc));
    });
  }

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
        if(isStageHandlingMidi()) stageAllNotesOff();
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
  const fullActive = isPianoStageActive();
  const pinnedActive = !!stage.pinned;
  if(!fullActive && !pinnedActive) return;
  if(e.ctrlKey || e.metaKey || e.altKey) return;
  if(isEditableTarget(e.target)) return;

  const code = e.code;
  if(fullActive && code === "Space"){
    if(typeof e.preventDefault === "function") e.preventDefault();
    if(!e.repeat) setStageSustain(true);
    return;
  }
  if(fullActive && code === "BracketLeft"){
    if(typeof e.preventDefault === "function") e.preventDefault();
    if(!e.repeat) shiftStageOct(-1);
    return;
  }
  if(fullActive && code === "BracketRight"){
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
  syncStagePinUI();
  renderStageKeyboard();
  syncStageRackControls();
  syncStageFuncControls(true);
  syncStageGuide();
  updateStageHud();
  renderStageStaff();
  renderStageMidiPorts();
  syncPinnedStageMetrics();
}

function syncPianoStageTheme(){
  syncStageRackControls();
  syncStageFuncControls(true);
  syncStageGuide();
  updateStageHud();
  renderStageStaff();
  syncPinnedStageMetrics();
}

if(typeof uiRegister === "function"){
  uiRegister("stage", renderPianoStage);
}
