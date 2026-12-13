/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4g. 进行台（v2.0：底部常驻可折叠 8-Slot Dock + Lookahead 节拍器 + SATB 声部锁定/红弧/一键修复 + MusicXML 4.0） ---------- */

// 槽位配方：
// { m: 音阶 id 或 null(跟随当前), d: 级数, n: 音数, inv: 转位, spread: 排列,
//   beats: 占几拍(0.5–8，默认 2), rest: true 表示这一格是休止,
//   lockS: 锁定女高音 MIDI 或 null, lockB: 锁定低音 MIDI 或 null,
//   satbFix: {S,A,T,B} 一键修复采纳的精确配声或 null }
const deck = {
  slots: [null, null, null, null, null, null, null, null],
  sel: -1,
  timer: null,
  cur: -1,
  playing: false,
  paused: false,
  loop: false,
  metronome: false,
  expanded: false,
  hidden: false,
  player: null,
  satb: false,
  four: false,
  meter: "4/4",
  oct: 0,
  savedTone: null,
};

const DECK_SATB_KEY = "mlab-satb";
const DECK_FOUR_KEY = "mlab-deck-four";
const DECK_METER_KEY = "mlab-deck-meter";
const DECK_OCT_KEY = "mlab-deck-oct";
const DECK_METRO_KEY = "mlab-deck-metro";
const DECK_LOOP_KEY = "mlab-deck-loop";
const DECK_OCT_MIN = -2, DECK_OCT_MAX = 2;
const DECK_N = 8;
const DECK_KEY = "mlab-deck";
const DECK_DUR_CHOICES = [0.5, 1, 1.5, 2, 3, 4];
const DUR_LABEL = {
  0.5: "八分",
  1: "四分",
  1.5: "附点四分",
  2: "二分",
  3: "附点二分",
  4: "全音符",
};
const durationShort = b => DUR_LABEL[b] || (b + " 拍");

function deckIcon(name, cls){
  return typeof icon === "function" ? icon(name, cls) : "";
}

function deckEl(id, fallbackId){
  if(typeof document === "undefined" || typeof document.getElementById !== "function") return null;
  return document.getElementById(id) || (fallbackId ? document.getElementById(fallbackId) : null);
}

function clampBeats(v){
  const n = Math.round(Number(v) * 2) / 2;
  if(!isFinite(n) || n <= 0) return 2;
  return Math.max(0.5, Math.min(8, n));
}

function slotDur(s){
  if(!s || s.beats == null) return 2;
  return clampBeats(s.beats);
}

function deckMeter(){ return meterOf(deck.meter); }

function midiNoteLabel(midi){
  if(midi == null || !isFinite(Number(midi))) return "";
  const m = Math.round(Number(midi));
  const names = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  const oct = Math.floor(m / 12) - 1;
  return names[((m % 12) + 12) % 12] + oct;
}

/* 休止槽位在卡片上的名字 */
const REST_CN = {
  0.5: "八分休止",
  1: "四分休止",
  1.5: "附点四分休止",
  2: "二分休止",
  3: "附点二分休止",
  4: "全休止",
  8: "倍全休止",
};
function restName(d){ return REST_CN[d] || (d + " 拍休止"); }

/* 整条进行的时间轴：每个槽位从第几拍开始、占几拍（休止也占时间，半拍精度防浮点漂移） */
function deckTimeline(){
  const items = [];
  let atH = 0;
  deck.slots.forEach((s, i) => {
    if(!s) return;
    const b = slotDur(s);
    const bH = Math.round(b * 2);
    items.push({i: i, at: atH / 2, beats: bH / 2, rest: !!s.rest});
    atH += bH;
  });
  const total = atH / 2;
  const bar = barBeats(deckMeter());
  const bars = Math.max(1, Math.ceil((atH - 1e-6) / Math.max(1, Math.round(bar * 2))));
  return {items: items, total: total, bars: bars};
}

function deckSeq(){ return deck.slots.filter(x => x !== null && x !== undefined); }

function slotMode(s){
  const cur = typeof baseMode === "function" ? baseMode() : byId(state.A);
  return s.m ? (byId(s.m) || cur) : cur;
}

function slotChord(s){
  const m = slotMode(s);
  const n = s.n || chordSize(m, state.voicing);
  return {m, c: chordOf(m, s.d, state.voicing, n), n};
}

// 这一槽的详细声部：音阶、音数、转位、排列、和弦
function slotVoicing(s){
  const m = slotMode(s);
  const n = s.n || chordSize(m, state.voicing);
  const v = chordVoicing(m, s.d, {voicing: "7", size: n, inv: s.inv || 0, spread: s.spread || "close"});
  return {m, n, v, c: chordOf(m, s.d, "7", n)};
}

function deckSlotSpecs(){
  const t = tonicObj();
  const base = 60 + t.pc;
  return deck.slots.map(s => {
    if(!s || s.rest) return null;
    if(s.ex){
      const ex = s.ex;
      const absRoot = ((ex.root % 12) + 12) % 12;
      const bassPc = ex.bassPc != null ? (((ex.bassPc % 12) + 12) % 12) : absRoot;
      return {
        ex: ex,
        offs: ex.ivs,
        tonesAbs: ex.tones.map(p => ((p % 12) + 12) % 12),
        bassPc: bassPc,
        r0: 60 + absRoot,
        lockS: (s.lockS != null && isFinite(Number(s.lockS))) ? Math.round(Number(s.lockS)) : undefined,
        lockB: (s.lockB != null && isFinite(Number(s.lockB))) ? Math.round(Number(s.lockB)) : undefined,
      };
    }
    const x = slotVoicing(s);
    return Object.assign(x, {
      offs: x.v.off,
      tonesAbs: x.c.tones.map(pc => ((t.pc + pc) % 12 + 12) % 12),
      bassPc: ((t.pc + x.m.pcs[x.v.degs[0]]) % 12 + 12) % 12,
      r0: base + x.m.pcs[clampDeg(s.d, x.m)],
      rootPc: ((t.pc + x.m.pcs[clampDeg(s.d, x.m)]) % 12 + 12) % 12,
      lockS: (s.lockS != null && isFinite(Number(s.lockS))) ? Math.round(Number(s.lockS)) : undefined,
      lockB: (s.lockB != null && isFinite(Number(s.lockB))) ? Math.round(Number(s.lockB)) : undefined,
    });
  });
}

function deckSatbSpecs(){
  return deckSlotSpecs().map(x => {
    if(!x) return null;
    const sp = {tones: x.tonesAbs, bassPc: x.bassPc};
    if(x.lockS !== undefined) sp.lockS = x.lockS;
    if(x.lockB !== undefined) sp.lockB = x.lockB;
    return sp;
  });
}

const DECK_EX_KINDS = new Set([
  "borrow", "secondary", "secDim", "tritoneSub",
  "neapolitanAug6", "modalInterchange", "negative", "capture",
]);

function parseSatbFix(raw){
  if(!raw || typeof raw !== "object") return null;
  const S = Math.round(Number(raw.S));
  const A = Math.round(Number(raw.A));
  const T = Math.round(Number(raw.T));
  const B = Math.round(Number(raw.B));
  if(![S, A, T, B].every(v => isFinite(v) && v >= 24 && v <= 108)) return null;
  if(!(S >= A && A >= T && T >= B)) return null;
  return {S, A, T, B};
}

function invalidatePausedDeck(){
  if(deck.paused) stopDeck();
}

function deckSatbVoicings(){
  const t = tonicObj();
  const slotSpecs = deckSlotSpecs();
  const satbSpecs = slotSpecs.map(x => {
    if(!x) return null;
    const sp = {tones: x.tonesAbs, bassPc: x.bassPc};
    if(x.lockS !== undefined) sp.lockS = x.lockS;
    if(x.lockB !== undefined) sp.lockB = x.lockB;
    return sp;
  });
  const vs = satbSequence(satbSpecs, {tonic: ((t.pc % 12) + 12) % 12});
  return vs.map((v, i) => {
    const s = deck.slots[i];
    const x = slotSpecs[i];
    if(!s || s.rest || !x) return null;
    const fx = parseSatbFix(s.satbFix);
    if(fx){
      const allowed = new Set(x.tonesAbs.map(p => ((p % 12) + 12) % 12));
      const allInChord = [fx.S, fx.A, fx.T, fx.B].every(m => allowed.has(((m % 12) + 12) % 12));
      const locksOk = (x.lockS === undefined || fx.S === x.lockS)
        && (x.lockB === undefined || fx.B === x.lockB);
      if(allInChord && locksOk) return fx;
      s.satbFix = null;
    }
    return v;
  });
}

// 整条进行 -> 每槽一组 midi。四部和声时走 satbSequence（支持 lockS/lockB 与一键修复采纳）
function deckMidis(){
  const oct = ((state.oct || 0) + (deck.oct || 0)) * 12;
  const specs = deckSlotSpecs();
  if(deck.satb){
    const vs = deckSatbVoicings();
    return specs.map((x, i) => (x && vs[i]) ? [vs[i].S, vs[i].A, vs[i].T, vs[i].B].map(v => v + oct) : null);
  }
  const raw = specs.map(x => x ? x.offs.map(off => x.r0 + off) : null);
  const all = raw.filter(Boolean).flat();
  const sh = all.length ? Math.round((67 - (Math.min(...all) + Math.max(...all)) / 2) / 12) * 12 : 0;
  return raw.map(ms => ms ? ms.map(v => v + sh + oct) : null);
}

function shortModeName(m){
  return String(m.cn).replace(/[（(].*$/, "").trim().slice(0, 8);
}

function deckFollows(){ return deck.sel >= 0 && deck.slots[deck.sel]; }

function flashDeckSlot(idx){
  if(typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
  const sel = `#deck .slot[data-i="${idx}"], #deckSlots .slot[data-i="${idx}"], #dockMiniSlots .dock-mslot[data-i="${idx}"]`;
  const els = document.querySelectorAll(sel);
  els.forEach(el => {
    if(el.classList){
      el.classList.remove("flash");
      el.classList.add("flash");
    }
  });
  if(typeof setTimeout === "function"){
    setTimeout(() => {
      els.forEach(el => { if(el.classList) el.classList.remove("flash"); });
    }, 480);
  }
}

/* 从「借来的和弦」卡片塞进进行台：放第一个空位；满 8 格时提示不静默覆写 */
function deckAddEx(x){
  const at = deck.slots.findIndex(s => !s);
  if(at < 0){
    if(typeof toast === "function") toast("进行台 8 格已满，请先双击清空一格再添加");
    return false;
  }
  invalidatePausedDeck();
  const prev = deck.slots.filter(Boolean).pop();
  deck.slots[at] = {
    m: null, d: 0, n: x.tones.length, inv: 0, spread: "close",
    beats: (prev && prev.beats) || 2, rest: false,
    lockS: null, lockB: null, satbFix: null,
    ex: {
      root: x.root,
      bassPc: x.bassPc != null ? x.bassPc : x.root,
      tones: x.tones.slice(),
      ivs: x.ivs.slice(),
      names: (x.names || []).slice(),
      symbol: x.symbol,
      roman: x.roman,
      kind: x.kind,
    },
  };
  deck.sel = at;
  saveDeck(); renderDeck(); flashDeckSlot(at);
  if(typeof toast === "function") toast(`已加到第 ${at + 1} 格：${x.roman} ${x.symbol}`);
  return true;
}

/* 从本位和弦卡「+」一键送入进行台 */
function deckAddDeg(deg){
  const at = deck.slots.findIndex(s => !s);
  if(at < 0){
    if(typeof toast === "function") toast("进行台 8 格已满，请先双击清空一格再添加");
    return false;
  }
  invalidatePausedDeck();
  const m = (typeof baseMode === "function" ? baseMode() : byId(state.A));
  const d = clampDeg(deg, m);
  const prev = deck.slots.filter(Boolean).pop();
  deck.slots[at] = {
    m: null, d: d, n: null, inv: 0, spread: "close",
    beats: (prev && prev.beats) || null, rest: false,
    lockS: null, lockB: null, satbFix: null, ex: null,
  };
  deck.sel = at;
  saveDeck(); renderDeck(); flashDeckSlot(at);
  if(typeof toast === "function"){
    const sp = spell(m, tonicObj()), c = chordOf(m, d);
    toast(`已加到第 ${at + 1} 格：${sp[d].roman} ${sp[d].name}${c.sym}`);
  }
  return true;
}

/* 从 PianoTeq 实时钢琴演奏台捕获按下的 MIDI 音符，经 identifyChord() 精准识别并写入下一个空槽 */
function deckCaptureMidis(midis){
  if(!Array.isArray(midis) || !midis.length) return false;
  const sorted = [...new Set(midis.map(Number).filter(n => isFinite(n) && n >= 0 && n <= 127).map(Math.round))]
    .sort((a, b) => a - b);
  if(!sorted.length) return false;
  const at = deck.slots.findIndex(s => !s);
  if(at < 0){
    if(typeof toast === "function") toast("进行台 8 格已满，请先双击清空一格再捕获");
    return false;
  }
  invalidatePausedDeck();
  const t = tonicObj();
  const id = typeof identifyChord === "function" ? identifyChord(sorted, t.pc) : null;
  const fallbackNames = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  const bassPc = ((sorted[0] % 12) + 12) % 12;
  const rootPc = id ? id.rootPc : bassPc;
  const tones = [];
  for(const m of sorted){
    const pc = ((m % 12) + 12) % 12;
    if(tones.indexOf(pc) < 0) tones.push(pc);
  }
  // 将根音对齐到最低音所在八度附近，使 ivs 精确保留演奏台按出的转位与声部间距
  const baseOct = Math.floor((sorted[0] - rootPc) / 12) * 12 + rootPc;
  const ivs = sorted.map(m => m - baseOct);
  const names = tones.map(pc => (typeof CHROM !== "undefined" && CHROM[pc]) ? CHROM[pc] : fallbackNames[pc]);
  const symbol = id ? id.symbol : names[0];
  const roman = (id && id.degrees) ? id.degrees : "捕获";
  const prev = deck.slots.filter(Boolean).pop();

  deck.slots[at] = {
    m: null, d: 0, n: tones.length, inv: 0, spread: "close",
    beats: (prev && prev.beats) || 2, rest: false,
    lockS: null, lockB: null, satbFix: null,
    ex: {
      root: rootPc,
      bassPc: bassPc,
      tones: tones,
      ivs: ivs,
      names: names,
      symbol: symbol,
      roman: roman,
      kind: "capture",
    },
  };
  deck.sel = at;
  saveDeck();
  renderDeck();
  flashDeckSlot(at);
  if(typeof toast === "function") toast(`已捕获到第 ${at + 1} 格：${roman} ${symbol}`);
  return true;
}

function saveDeck(){
  try{ localStorage.setItem(DECK_KEY, JSON.stringify({v: 2, t: state.tone, s: deck.slots})); }catch(_){}
  try{ localStorage.setItem(DECK_METER_KEY, deck.meter); }catch(_){}
  try{ localStorage.setItem(DECK_OCT_KEY, String(deck.oct || 0)); }catch(_){}
  try{ localStorage.setItem(DECK_METRO_KEY, deck.metronome ? "1" : "0"); }catch(_){}
  try{ localStorage.setItem(DECK_LOOP_KEY, deck.loop ? "1" : "0"); }catch(_){}
}

function parseLockMidi(v){
  if(v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  return (isFinite(n) && n >= 24 && n <= 108) ? n : null;
}

function loadDeck(){
  try{ deck.satb = localStorage.getItem(DECK_SATB_KEY) === "1"; }catch(_){}
  try{ deck.four = localStorage.getItem(DECK_FOUR_KEY) === "1"; }catch(_){}
  try{ deck.metronome = localStorage.getItem(DECK_METRO_KEY) === "1"; }catch(_){}
  try{ deck.loop = localStorage.getItem(DECK_LOOP_KEY) === "1"; }catch(_){}
  try{
    const mt = localStorage.getItem(DECK_METER_KEY);
    if(mt && METERS.some(m => m.id === mt)) deck.meter = mt;
  }catch(_){}
  try{
    const vo = parseInt(localStorage.getItem(DECK_OCT_KEY), 10);
    if(isFinite(vo)) deck.oct = Math.max(DECK_OCT_MIN, Math.min(DECK_OCT_MAX, vo));
  }catch(_){}
  try{
    const raw = localStorage.getItem(DECK_KEY);
    if(!raw) return;
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.s) ? parsed.s : null);
    if(!arr) return;
    deck.savedTone = (parsed && !Array.isArray(parsed) && typeof parsed.t === "number")
      ? ((parsed.t | 0) % 12 + 12) % 12 : null;
    deck.slots = new Array(DECK_N).fill(null);
    arr.slice(0, DECK_N).forEach((s, i) => {
      if(s && s.ex && Array.isArray(s.ex.tones) && s.ex.tones.length){
        const ex = s.ex;
        const root = ((ex.root | 0) % 12 + 12) % 12;
        const bassPc = ex.bassPc != null ? (((ex.bassPc | 0) % 12 + 12) % 12) : root;
        const tones = ex.tones.slice(0, 8).map(p => ((p | 0) % 12 + 12) % 12);
        const rawIvs = Array.isArray(ex.ivs)
          ? ex.ivs.slice(0, 8).map(v => parseInt(v, 10)).filter(v => isFinite(v) && v >= -24 && v <= 48)
          : [];
        const ivs = rawIvs.length ? rawIvs : tones.map(p => ((p - root) % 12 + 12) % 12);
        const names = Array.isArray(ex.names)
          ? ex.names.slice(0, 8).map(x => (typeof urlSafeText === "function" ? urlSafeText(x, 12) : String(x == null ? "" : x)))
          : [];
        const validKind = DECK_EX_KINDS.has(ex.kind) ? ex.kind : "borrow";
        deck.slots[i] = {
          m: null, d: 0, n: tones.length, inv: 0, spread: "close",
          beats: s.beats != null ? clampBeats(s.beats) : null, rest: false,
          lockS: parseLockMidi(s.lockS), lockB: parseLockMidi(s.lockB),
          satbFix: parseSatbFix(s.satbFix),
          ex: {
            root: root, bassPc: bassPc, tones: tones, ivs: ivs, names: names,
            symbol: (typeof urlSafeText === "function" ? urlSafeText(ex.symbol) : String(ex.symbol || "")),
            roman: (typeof urlSafeText === "function" ? urlSafeText(ex.roman) : String(ex.roman || "")),
            kind: validKind,
          },
        };
        return;
      }
      if(s && typeof s.d === "number" && isFinite(s.d) && s.d >= 0 && s.d < 12){
        const validM = (s.m && typeof byId === "function" && byId(s.m)) ? s.m : null;
        const mm = (typeof byId === "function" ? (validM ? byId(validM) : byId(state.A)) : null);
        deck.slots[i] = {
          m: validM,
          d: clampDeg(s.d, mm),
          n: s.n ? Math.max(2, Math.min(CHORD_MAX, s.n | 0)) : null,
          inv: s.inv ? Math.max(0, Math.min(9, s.inv | 0)) : 0,
          spread: s.spread === "open" ? "open" : "close",
          beats: s.beats != null ? clampBeats(s.beats) : null,
          rest: !!s.rest,
          lockS: parseLockMidi(s.lockS),
          lockB: parseLockMidi(s.lockB),
          satbFix: parseSatbFix(s.satbFix),
          ex: null,
        };
      }
    });
  }catch(_){}
}

/* ---------- 折叠态 Dock 展开/收起 与 彻底隐藏/召回 ---------- */

function syncDockVisibilityUI(){
  const hidden = !!deck.hidden;
  if(typeof document !== "undefined" && document.body && document.body.classList){
    document.body.classList.toggle("dock-hidden", hidden);
  }
  const dock = deckEl("deckDock");
  if(dock && typeof dock.setAttribute === "function"){
    dock.setAttribute("aria-hidden", hidden ? "true" : "false");
  }
  const topBtn = deckEl("btnTopDock");
  if(topBtn){
    if(topBtn.classList) topBtn.classList.toggle("on", !hidden);
    if(typeof topBtn.setAttribute === "function") topBtn.setAttribute("aria-pressed", hidden ? "false" : "true");
    topBtn.title = hidden ? "显示底部进行台" : "隐藏底部进行台";
  }
  const fab = deckEl("dockRecallFab");
  if(fab){
    fab.hidden = !hidden;
  }
}

function syncDockBadges(){
  const cnt = deckSeq().length;
  const txt = cnt ? String(cnt) : "";
  for(const id of ["deckBadge", "topDockCnt", "fabDockCnt"]){
    const el = deckEl(id);
    if(el){
      el.textContent = txt;
      el.hidden = cnt === 0;
    }
  }
}

function setDockHidden(hidden){
  const next = hidden === undefined ? !deck.hidden : !!hidden;
  if(next && deck.expanded){
    deckExpand(false);
  }
  deck.hidden = next;
  if(typeof store !== "undefined" && store && typeof store.set === "function"){
    store.set("dockHidden", next);
  } else if(typeof state !== "undefined" && state){
    state.dockHidden = next;
    try{ localStorage.setItem("mlab-dock-hidden", next ? "1" : "0"); }catch(_){}
  } else {
    try{ localStorage.setItem("mlab-dock-hidden", next ? "1" : "0"); }catch(_){}
  }
  syncDockVisibilityUI();
  syncDockBadges();
  if(typeof syncPinnedStageMetrics === "function") syncPinnedStageMetrics();
  return deck.hidden;
}

function deckExpand(open){
  const next = open === undefined ? !deck.expanded : !!open;
  if(next && deck.hidden){
    setDockHidden(false);
  }
  deck.expanded = next;
  const dock = deckEl("deckDock");
  if(dock && dock.classList) dock.classList.toggle("is-expanded", next);
  if(typeof document !== "undefined" && document.body && document.body.classList){
    document.body.classList.toggle("deck-expanded", next);
  }
  if(typeof syncPinnedStageMetrics === "function") syncPinnedStageMetrics();
  const btn = deckEl("btnDockExpand");
  if(btn){
    if(typeof btn.setAttribute === "function") btn.setAttribute("aria-expanded", next ? "true" : "false");
    if(btn.classList) btn.classList.toggle("on", next);
  }
  if(next){
    renderDeckStaff();
  }
  return deck.expanded;
}

function fillDeckMeter(){
  const el = deckEl("deckMeter");
  if(!el) return;
  if(!el.dataset.wired){
    el.dataset.wired = "1";
    el.addEventListener("change", () => {
      invalidatePausedDeck();
      deck.meter = el.value;
      saveDeck(); renderDeck();
    });
  }
  el.innerHTML = METERS.map(m =>
    `<option value="${m.id}"${m.id === deck.meter ? " selected" : ""}>${m.cn}</option>`).join("");
}

function fillDeckOct(){
  const val = deckEl("deckOctVal", "deckOct");
  const down = deckEl("deckOctDown");
  const up = deckEl("deckOctUp");
  const cur = deck.oct || 0;
  if(val && val.tagName !== "DIV" && val.tagName !== "SPAN"){
    val.textContent = cur > 0 ? "+" + cur : String(cur);
  } else if(val && val.id === "deckOctVal"){
    val.textContent = cur > 0 ? "+" + cur : String(cur);
  }
  if(down) down.disabled = cur <= DECK_OCT_MIN;
  if(up) up.disabled = cur >= DECK_OCT_MAX;
}

function setDeckOct(v){
  const next = Math.max(DECK_OCT_MIN, Math.min(DECK_OCT_MAX, v));
  if(next === (deck.oct || 0)) return;
  invalidatePausedDeck();
  deck.oct = next;
  saveDeck();
  renderDeck();
}

function isDeckLoop(){
  const chk = deckEl("deckLoop");
  if(chk && chk.type === "checkbox") return !!chk.checked;
  return !!deck.loop;
}

function syncDeckToolbar(){
  const satbBtn = deckEl("btnSatb");
  const fourBtn = deckEl("btnFour");
  if(satbBtn && satbBtn.classList) satbBtn.classList.toggle("on", !!deck.satb);
  if(fourBtn && fourBtn.classList) fourBtn.classList.toggle("on", !!(deck.satb && deck.four));

  const metroBtn = deckEl("btnDeckMetro");
  if(metroBtn){
    if(metroBtn.classList) metroBtn.classList.toggle("on", !!deck.metronome);
    if(typeof metroBtn.setAttribute === "function") metroBtn.setAttribute("aria-pressed", deck.metronome ? "true" : "false");
  }

  const loopBtn = deckEl("btnDeckLoop");
  if(loopBtn){
    if(loopBtn.type === "checkbox") loopBtn.checked = !!deck.loop;
    else if(loopBtn.classList) loopBtn.classList.toggle("on", !!deck.loop);
    if(typeof loopBtn.setAttribute === "function") loopBtn.setAttribute("aria-pressed", deck.loop ? "true" : "false");
  }
  const oldLoop = deckEl("deckLoop");
  if(oldLoop && oldLoop.type === "checkbox") oldLoop.checked = !!deck.loop;

  const bpmEl = deckEl("deckBpm");
  if(bpmEl && (typeof document === "undefined" || document.activeElement !== bpmEl)){
    if(typeof curBpm === "function") bpmEl.value = String(curBpm());
  }
  syncDockBadges();
  syncDockVisibilityUI();

  const pinBtn = deckEl("btnDockStagePin");
  if(pinBtn){
    const pinned = !!(
      (typeof stage !== "undefined" && stage && stage.pinned)
      || (typeof state !== "undefined" && state && state.stagePinned)
      || (typeof document !== "undefined" && document.body && document.body.classList
        && typeof document.body.classList.contains === "function"
        && document.body.classList.contains("stage-pinned"))
    );
    if(pinBtn.classList) pinBtn.classList.toggle("on", pinned);
    if(typeof pinBtn.setAttribute === "function") pinBtn.setAttribute("aria-pressed", pinned ? "true" : "false");
  }
}

/* ---------- 迷你 Dock 槽位与 SATB 状态徽章 ---------- */

function slotCompactLabel(s, t){
  if(!s) return null;
  if(s.rest) return {top: "休止", main: slotDur(s) + "拍"};
  if(s.ex) return {top: escapeHtml(s.ex.roman), main: escapeHtml(s.ex.symbol)};
  const m = slotMode(s), sp = spell(m, t), {c} = slotChord(s), d = clampDeg(s.d, m);
  return {top: sp[d].roman, main: sp[d].name + c.sym};
}

function renderDockMiniSlots(t){
  const box = deckEl("dockMiniSlots");
  if(!box) return;
  let h = "";
  for(let i = 0; i < DECK_N; i++){
    const s = deck.slots[i];
    const sel = deck.sel === i ? " sel" : "";
    const cur = deck.cur === i ? " playing" : "";
    if(!s){
      h += `<div class="dock-mslot empty${sel}${cur}" tabindex="0" role="button" data-i="${i}" title="第 ${i + 1} 槽（空）">`
        + `<span class="mnum">${i + 1}</span></div>`;
      continue;
    }
    const lab = slotCompactLabel(s, t);
    const kindCls = s.rest ? " rest" : (s.ex ? " ex" : "");
    h += `<div class="dock-mslot filled${kindCls}${sel}${cur}" tabindex="0" role="button" draggable="true" data-i="${i}" title="第 ${i + 1} 槽 · 点击选中试听，拖动重排">`
      + `<span class="mdeg">${lab.top}</span><span class="mch">${lab.main}</span></div>`;
  }
  box.innerHTML = h;
}

function renderDockSatbBadge(aud){
  const badge = deckEl("dockSatbBadge");
  if(!badge) return;
  if(!deck.satb){
    badge.innerHTML = `${deckIcon("check")} 0 违规`;
    if(badge.classList){
      badge.classList.remove("warn");
      badge.classList.remove("ok");
      badge.classList.add("muted");
    }
    return;
  }
  const n = aud ? aud.bad.length : 0;
  if(badge.classList) badge.classList.remove("muted");
  if(n === 0){
    badge.innerHTML = `${deckIcon("check")} 0 违规`;
    if(badge.classList){ badge.classList.add("ok"); badge.classList.remove("warn"); }
  } else {
    badge.innerHTML = `${deckIcon("warning")} ${n} 处违规`;
    if(badge.classList){ badge.classList.add("warn"); badge.classList.remove("ok"); }
  }
}

function auditionSlot(idx){
  const cur = deck.slots[idx];
  if(!cur || cur.rest) return;
  if(typeof audio === "function") audio();
  const midis = deckMidis()[idx];
  const arpEl = deckEl("arp");
  const arp = !!(arpEl && arpEl.checked);
  if(deck.satb && midis && midis.length && typeof toneAt === "function"){
    midis.forEach((mi, j) => toneAt(mi, arp ? j * 0.05 : 0, 0.85, 0.85));
    return;
  }
  const oct = (state.oct || 0) + (deck.oct || 0);
  if(cur.ex){
    if(midis && midis.length && typeof toneAt === "function"){
      midis.forEach((mi, j) => toneAt(mi, arp ? j * 0.05 : 0, 0.85, 0.85));
    } else if(typeof playChord === "function"){
      playChord(cur.ex.root, cur.ex.tones, {arp: arp, oct: oct});
    }
    return;
  }
  if(typeof playDegree === "function"){
    playDegree(slotMode(cur), cur.d, tonicObj(), {
      size: slotChord(cur).n, voiced: true,
      inv: cur.inv || 0, spread: cur.spread || "close",
      oct: oct, arp: arp,
    });
  }
}

function renderDeck(){
  const t = tonicObj();
  fillDeckMeter();
  fillDeckOct();
  syncDeckToolbar();

  let h = "";
  for(let i = 0; i < DECK_N; i++){
    const s = deck.slots[i];
    const curCls = deck.cur === i ? " playing" : "";
    if(!s){
      h += `<div class="slot${deck.sel === i ? " sel" : ""}${curCls}" tabindex="0" role="button" data-i="${i}">空</div>`;
      continue;
    }
    const dur = slotDur(s), sel = deck.sel === i ? " sel" : "";
    if(s.rest){
      h += `<div class="slot filled rest${sel}${curCls}" tabindex="0" role="button" draggable="true" data-i="${i}">`
        + `<span class="r">休止</span><span class="c">${dur} 拍</span>`
        + `<span class="tag">${restName(dur)}</span></div>`;
      continue;
    }
    const lockTag = (s.lockS != null || s.lockB != null)
      ? ` ${deckIcon("lock")}`
      : "";
    if(s.ex){
      const kindTxt = s.ex.kind === "secondary" ? "副属" : (s.ex.kind === "capture" ? "捕获" : "借用");
      h += `<div class="slot filled ex${sel}${curCls}" tabindex="0" role="button" draggable="true" data-i="${i}">`
        + `<span class="r">${escapeHtml(s.ex.roman)}${lockTag}</span><span class="c">${escapeHtml(s.ex.symbol)}</span>`
        + `<span class="tag">${kindTxt} · ${dur}拍</span></div>`;
      continue;
    }
    const m = slotMode(s), sp = spell(m, t), {c, n} = slotChord(s), d = clampDeg(s.d, m);
    const own = !s.m || s.m === state.A;
    h += `<div class="slot filled${sel}${curCls}" tabindex="0" role="button" draggable="true" data-i="${i}">`
      + `<span class="r">${sp[d].roman}${lockTag}</span><span class="c">${sp[d].name}${c.sym}</span>`
      + `<span class="tag${own ? " dim" : ""}">${own ? n + " 音" : shortModeName(m) + " · " + n + " 音"} · ${dur}拍</span></div>`;
  }

  // 优先写入内层 #deck（保留 #deckSlots > .deck 8 列网格壳），无 #deck 时回退 #deckSlots
  const slotHost = deckEl("deck", "deckSlots");
  if(slotHost) slotHost.innerHTML = h;

  renderDockMiniSlots(t);

  const m = (typeof baseMode === "function" ? baseMode() : byId(state.A)), sp = spell(m, t);
  const chipsEl = deckEl("deckChips");
  if(chipsEl){
    chipsEl.innerHTML = sp.map((s, i) => {
      const c = chordOf(m, i);
      return `<div class="chip" tabindex="0" role="button" draggable="true" data-deg="${i}"><b>${s.roman}</b> ${s.name}${c.sym}</div>`;
    }).join("");
  }

  const aud = deck.satb ? deckSatbAudit() : null;
  renderDockSatbBadge(aud);
  renderDeckHint(aud);
  renderSatbFixes(aud);
  renderDeckEditor();
  renderDeckStaff(aud);
  wireDeck();
}

/* 四声部体检：保留空槽与休止断点（与 satbSequence 同口径），避免跨空槽报伪平行五八 */
function deckSatbAudit(){
  const t = tonicObj();
  const seq = [];
  const midis = deckMidis();
  const vs = [], tones = [], sevens = [];
  for(let i = 0; i < DECK_N; i++){
    seq.push(i);
    const a = midis[i], s = deck.slots[i];
    vs.push((s && !s.rest && a && a.length >= 4) ? {S: a[0], A: a[1], T: a[2], B: a[3]} : null);
    let tn = null;
    if(s && !s.rest){
      tn = s.ex ? s.ex.tones.slice()
        : slotVoicing(s).c.tones.map(pc => ((t.pc + pc) % 12 + 12) % 12);
    }
    tones.push(tn);
    sevens.push(tn ? seventhOf(tn) : null);
  }
  const bad = satbViolations(vs, {tonic: t.pc, sevenths: sevens, tones: tones});
  return {seq: seq, bad: bad, vs: vs};
}

function renderDeckHint(audIn){
  const t = tonicObj();
  const hintEl = deckEl("deckSatbNote", "deckHint");
  const legacyHint = deckEl("deckHint");
  const seq = deck.slots.map((s, i) => s ? i : -1).filter(i => i >= 0);
  if(!seq.length){
    const emptyMsg = "点下面的和弦卡补到空位，或拖动排序。点已填的槽位可以改它的来源音阶、级数、音数与时值（0.5–4 拍）。";
    if(hintEl) hintEl.innerHTML = emptyMsg;
    if(legacyHint && legacyHint !== hintEl) legacyHint.innerHTML = emptyMsg;
    return;
  }
  const parts = seq.map(i => {
    const s = deck.slots[i], m = slotMode(s), sp = spell(m, t);
    if(s.rest) return `休止·${slotDur(s)}拍`;
    if(s.ex) return escapeHtml(s.ex.roman);
    const tag = (s.m && s.m !== state.A) ? `<i>${escapeHtml(m.cn.slice(0, 4))}</i>` : "";
    return `${tag} ${sp[clampDeg(s.d, m)].roman}`;
  });
  let warn = "";
  if(deck.satb){
    const aud = audIn || deckSatbAudit();
    const bad = aud.bad;
    if(bad.length){
      const cnt = {};
      bad.forEach(x => { cnt[x.kind] = (cnt[x.kind] || 0) + 1; });
      const head = Object.keys(cnt).map(k => `${k}×${cnt[k]}`).join("、");
      warn = `<br><span class="satbnote">${deckIcon("warning")} ${bad.length} 处：${head}`
        + `<br>` + bad.slice(0, 6).map(x => `${x.from + 1}→${x.to + 1} ${x.kind}（${x.voices}·${x.detail}）`).join("；")
        + (bad.length > 6 ? ` …另 ${bad.length - 6} 处` : "") + `</span>`;
    } else {
      warn = `<br><span class="satbnote" style="color:var(--good)">${deckIcon("check")} 四声部：没有查到平行/隐伏五八、导音与七音问题</span>`;
    }
  }
  const tl = deckTimeline();
  const octTxt = (deck.oct || 0) === 0 ? "" :
    ` · <span class="deckmeter">八度 ${(deck.oct > 0 ? "+" : "") + deck.oct}</span>`;
  const html = `当前进行：${parts.join(" – ")}（${seq.length} / ${DECK_N}）。`
    + `<span class="deckmeter">${deckMeter().id} · 共 ${tl.total} 拍 / ${tl.bars} 小节</span>`
    + octTxt
    + ` 拖动槽位换顺序，双击清空，单击选中后可细调。` + warn;
  if(hintEl) hintEl.innerHTML = html;
  if(legacyHint && legacyHint !== hintEl) legacyHint.innerHTML = html;
}

/* ---------- SATB 一键修复建议栏 (#satbFixes) ---------- */

let lastSatbFixContext = {slotIdx: -1, fixes: []};

function applySatbFix(slotIdx, fix){
  const s = deck.slots[slotIdx];
  if(!s || s.rest || !fix || !fix.voicing) return false;
  invalidatePausedDeck();
  s.satbFix = {S: fix.voicing.S, A: fix.voicing.A, T: fix.voicing.T, B: fix.voicing.B};
  if(!s.ex && typeof fix.invIdx === "number" && isFinite(fix.invIdx) && fix.invIdx >= 0){
    const curN = s.n || chordSize(slotMode(s), state.voicing);
    s.inv = Math.min(Math.max(0, fix.invIdx), Math.min(3, curN - 1));
  }
  saveDeck();
  renderDeck();
  auditionSlot(slotIdx);
  if(typeof toast === "function") toast(`已采纳第 ${slotIdx + 1} 槽修复：${fix.label}`);
  return true;
}

function renderSatbFixes(audIn){
  const box = deckEl("satbFixes");
  lastSatbFixContext = {slotIdx: -1, fixes: []};
  if(!deck.satb || typeof satbSuggestFixes !== "function"){
    if(box){ box.innerHTML = ""; box.hidden = true; if(box.classList) box.classList.add("hidden"); }
    return [];
  }
  const aud = audIn || deckSatbAudit();
  if(!aud.bad.length){
    if(box){ box.innerHTML = ""; box.hidden = true; if(box.classList) box.classList.add("hidden"); }
    return [];
  }
  // 优先修复当前选中的违规槽位，否则取第一处违规的目标槽位
  let targetIdx = aud.bad[0].to;
  if(deck.sel >= 0 && aud.bad.some(x => x.from === deck.sel || x.to === deck.sel)){
    targetIdx = deck.sel;
  }
  const specs = deckSatbSpecs();
  const baseVs = deckSatbVoicings();
  const t = tonicObj();
  const fixes = satbSuggestFixes(specs, targetIdx, {
    tonic: ((t.pc % 12) + 12) % 12,
    voicings: baseVs,
    limit: 3,
  });
  lastSatbFixContext = {slotIdx: targetIdx, fixes: fixes};
  if(!box) return fixes;
  if(!fixes.length){
    box.innerHTML = "";
    box.hidden = true;
    if(box.classList) box.classList.add("hidden");
    return fixes;
  }
  box.hidden = false;
  if(box.classList) box.classList.remove("hidden");
  box.innerHTML = `<span class="satb-fix-title">${deckIcon("fix")} 槽 ${targetIdx + 1} 一键修复：</span>`
    + fixes.map((fx, fi) =>
      `<button class="ghost satb-fix-btn" data-fix-idx="${fi}" title="评分 ${fx.score}">`
      + `${deckIcon("check")} ${escapeHtml(fx.label)}</button>`
    ).join("");
  box.querySelectorAll("[data-fix-idx]").forEach(btn => {
    btn.onclick = () => {
      const fx = lastSatbFixContext.fixes[+btn.dataset.fixIdx];
      if(fx) applySatbFix(lastSatbFixContext.slotIdx, fx);
    };
  });
  return fixes;
}

/* ---------- 槽位声部锁定（女高音 S / 低音 B） ---------- */

function toggleSlotLock(slotIdx, voice){
  const s = deck.slots[slotIdx];
  if(!s || s.rest) return null;
  invalidatePausedDeck();
  const key = voice === "B" ? "lockB" : "lockS";
  if(s[key] != null){
    s[key] = null;
    s.satbFix = null;
  } else {
    const vs = deckSatbVoicings();
    const v = vs[slotIdx];
    const targetMidi = v ? v[voice === "B" ? "B" : "S"] : null;
    if(targetMidi == null) return null;
    s[key] = targetMidi;
    s.satbFix = null;
  }
  saveDeck();
  renderDeck();
  return s[key];
}

function syncLockControl(el, label, lockedMidi){
  if(!el) return;
  const on = lockedMidi != null;
  if(el.type === "checkbox"){
    el.checked = on;
  } else {
    if(el.classList) el.classList.toggle("on", on);
    if(typeof el.setAttribute === "function") el.setAttribute("aria-pressed", on ? "true" : "false");
    el.innerHTML = `${deckIcon(on ? "lock" : "unlock")} ${label}${on ? " " + midiNoteLabel(lockedMidi) : ""}`;
  }
}

/* ---------- 槽位编辑器 ---------- */

function renderDeckEditor(){
  const box = deckEl("deckEdit", "deckEditor");
  if(!box) return;
  const s = deckFollows() ? deck.slots[deck.sel] : null;
  if(!s){ box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const t = tonicObj();
  const m = slotMode(s), sp = spell(m, t);
  const cap = sizeCap(m);
  const curN = s.n || chordSize(m, state.voicing);

  // 同步 SATB 声部锁定按钮（借用/本位和弦均支持）
  syncLockControl(deckEl("deLockS"), "锁高音 S", s.lockS);
  syncLockControl(deckEl("deLockB"), "锁低音 B", s.lockB);

  // 借来的 / 捕获的和弦：只留「时值 + 删除 + 声部锁」
  if(s.ex){
    box.classList.add("exmode");
    const nm = deckEl("deExName");
    if(nm) nm.textContent = s.ex.roman + " · " + s.ex.symbol;
    const durBox = deckEl("deExDur");
    if(durBox){
      durBox.innerHTML = DECK_DUR_CHOICES.map(b =>
        `<button data-exdur="${b}" class="${b === slotDur(s) ? "on" : ""}">${durationShort(b)}</button>`).join("");
      durBox.querySelectorAll("[data-exdur]").forEach(el => {
        el.onclick = () => {
          s.beats = clampBeats(el.dataset.exdur);
          saveDeck(); renderDeck();
        };
      });
    }
    const del = deckEl("deExDel");
    if(del) del.onclick = () => {
      deck.slots[deck.sel] = null;
      deck.sel = -1; saveDeck(); renderDeck();
    };
    return;
  }
  box.classList.remove("exmode");

  // 来源音阶
  const sel = deckEl("deMode");
  if(sel){
    let opts = `<option value="">跟随当前音阶（${byId(state.A).cn.slice(0, 8)}）</option>`;
    ORIGINS.forEach(o => {
      const list = MODES.filter(x => x.src === o.id);
      if(!list.length) return;
      opts += `<optgroup label="${o.cn}（${list.length}）">`;
      list.forEach(x => {
        const cw = {M: "大", m: "小", D: "属", A: "增"}[x.colorKey] || "";
        opts += `<option value="${x.id}"${s.m === x.id ? " selected" : ""}>${x.cn}${cw ? " · " + cw : ""}</option>`;
      });
      opts += `</optgroup>`;
    });
    sel.innerHTML = opts;
  }

  // 级数
  const degEl = deckEl("deDeg");
  if(degEl){
    degEl.innerHTML = sp.map((x, i) =>
      `<button data-deg="${i}" class="${i === s.d ? "on" : ""}">${x.roman} ${x.name}</button>`).join("");
  }

  // 音数
  const sizeEl = deckEl("deSize");
  if(sizeEl){
    let sz = "";
    for(let n = 2; n <= cap; n++){
      sz += `<button data-size="${n}" class="${n === curN ? "on" : ""}">${sizeLabel(n)}</button>`;
    }
    sizeEl.innerHTML = sz;
  }

  // 排列
  const spd = s.spread || "close";
  const spreadEl = deckEl("deSpread");
  if(spreadEl){
    spreadEl.innerHTML = ["close", "open"].map(k =>
      `<button data-spread="${k}" class="${k === spd ? "on" : ""}">${k === "close" ? "密集" : "开放"}</button>`).join("");
  }

  // 转位
  const invEl = deckEl("deInv");
  if(invEl){
    const invMax = Math.min(3, curN - 1);
    let iv = "";
    for(let k = 0; k <= invMax; k++){
      iv += `<button data-inv="${k}" class="${k === (s.inv || 0) ? "on" : ""}">${k === 0 ? "原位" : ["一", "二", "三"][k - 1] + "转"}</button>`;
    }
    invEl.innerHTML = iv;
  }

  // 时值（0.5 / 1 / 1.5 / 2 / 3 / 4 拍，兼容 #deBeats 与旧 #deDur）
  const dur = slotDur(s);
  const durHtml = DECK_DUR_CHOICES.map(d =>
    `<button data-dur="${d}" class="${d === dur ? "on" : ""}">${durationShort(d)}</button>`).join("");
  const beatsEl = deckEl("deBeats", "deDur");
  if(beatsEl) beatsEl.innerHTML = durHtml;
  const legacyDurEl = deckEl("deDur");
  if(legacyDurEl && legacyDurEl !== beatsEl) legacyDurEl.innerHTML = durHtml;

  // 内容：和弦还是休止
  const kindEl = deckEl("deKind");
  if(kindEl){
    kindEl.innerHTML =
      `<button data-kind="chord" class="${s.rest ? "" : "on"}">和弦</button>`
      + `<button data-kind="rest" class="${s.rest ? "on" : ""}">休止</button>`;
  }

  const barsEl = deckEl("deBars");
  if(barsEl){
    let atH = 0;
    for(let i = 0; i < deck.sel; i++) if(deck.slots[i]) atH += Math.round(slotDur(deck.slots[i]) * 2);
    const atBeat = atH / 2;
    barsEl.innerHTML = `<span class="dim2">第 ${atBeat + 1} 拍起 · ${durationLabel(dur)}</span>`;
  }

  const prevEl = deckEl("dePreview");
  if(!prevEl) return;
  if(s.rest){
    prevEl.innerHTML = `<b>休止</b> <span class="dim2">${durationLabel(dur)}</span>`;
    return;
  }
  const {c} = slotChord(s);
  const sd = clampDeg(s.d, m);
  const rootAbs = sp[sd].abs, li0 = sp[sd].li, rootMidi = 60 + rootAbs;
  const cNotes = c.tones.map(pc => {
    const abs = ((t.pc + pc) % 12 + 12) % 12;
    const midi = rootMidi + ((abs - rootAbs + 12) % 12);
    const k = sp.find(x => ((x.abs % 12) + 12) % 12 === abs);
    const alt = k ? {step: 0, li: k.li, nacc: k.nacc} : null;
    const nt = pickSpelling(li0, rootMidi, midi, alt);
    return LETTERS[nt.li] + accStr(nt.nacc);
  }).join(" ");
  prevEl.innerHTML = `<b>${sp[sd].name}${c.sym}</b> <span class="dim2">${cNotes}</span>`;
}

/* ---------- 五线谱（含 SATB 分声部双符干 + 朱红违规连弧） ---------- */

function buildDeckSatbLinks(aud){
  if(!deck.satb || !aud || !aud.bad.length) return [];
  const slotToGi = {};
  let gi = 0;
  deck.slots.forEach((s, i) => {
    if(s){ slotToGi[i] = gi++; }
  });
  const links = [];
  for(const x of aud.bad){
    const gFrom = slotToGi[x.from];
    const gTo = slotToGi[x.to];
    if(gFrom === undefined || gTo === undefined) continue;
    links.push({
      from: gFrom,
      to: gTo,
      pair: Array.isArray(x.pair) ? x.pair.slice() : (x.voices ? x.voices.split("/") : []),
      kind: x.kind,
      detail: x.detail,
      msg: x.msg,
    });
  }
  return links;
}

function renderDeckStaff(audIn){
  const el = deckEl("deckStaff");
  const wrap = deckEl("deckStaffWrap");
  if(!el) return;
  const warn = {};
  let satbLinks = [];
  if(deck.satb){
    const aud = audIn || deckSatbAudit();
    aud.bad.forEach(x => {
      if(aud.seq[x.from] !== undefined) warn[aud.seq[x.from]] = 1;
      if(aud.seq[x.to] !== undefined) warn[aud.seq[x.to]] = 1;
    });
    satbLinks = buildDeckSatbLinks(aud);
  }
  const g = deckStaffGroups(warn);
  if(!g.tre.length){
    el.innerHTML = "";
    if(wrap) wrap.style.display = "none";
    return;
  }
  if(wrap) wrap.style.display = "block";
  const K = 1.2;
  const avail = Math.max(320, ((wrap && wrap.clientWidth) || 900) - 6);
  const common = {
    slotW: 92, scale: K, keyNotes: modeKeyNotes(), meter: deckMeter(), mark: true,
    satb: !!deck.satb, satbLinks: satbLinks,
  };
  let r;
  if(deck.satb && deck.four){
    r = drawStack([
      {clef: "treble", name: "S", groups: g.S},
      {clef: "treble", name: "A", groups: g.A},
      {clef: "bass", name: "T", groups: g.T},
      {clef: "bass", name: "B", groups: g.B},
    ], common);
    for(let k = 0; k < 3 && r.W > avail; k++){
      common.slotW = Math.max(28, common.slotW * (avail / r.W) * 0.98);
      r = drawStack([
        {clef: "treble", name: "S", groups: g.S},
        {clef: "treble", name: "A", groups: g.A},
        {clef: "bass", name: "T", groups: g.T},
        {clef: "bass", name: "B", groups: g.B},
      ], common);
    }
  } else {
    r = drawGrand(g.tre, g.bas, Object.assign({maxW: avail / K}, common));
  }
  el.innerHTML = r.markup;
  el.setAttribute("viewBox", `0 0 ${r.W} ${r.H}`);
  el.setAttribute("width", r.W);
  el.setAttribute("height", r.H);
  if(!el.dataset.wired){
    el.dataset.wired = "1";
    el.addEventListener("click", e => {
      const ch = e.target.closest ? e.target.closest(".ch[data-gi]") : null;
      if(!ch) return;
      const gi = +ch.dataset.gi;
      const tl = deckTimeline();
      const it = tl.items[gi];
      if(!it || it.rest) return;
      const ms = deckMidis()[it.i];
      if(!ms || !ms.length) return;
      stopDeck();
      if(typeof audio === "function") audio();
      const arpEl = deckEl("arp");
      const arp = !!(arpEl && arpEl.checked);
      if(typeof toneAt === "function"){
        ms.forEach((mi, j) => toneAt(mi, arp ? j * 0.05 : 0, 0.85, 0.9));
      }
    });
  }
}

function deckStaffGroups(warn){
  const t = tonicObj();
  const midis = deckMidis();
  const tre = [], bas = [];
  const SV = [], SA = [], ST = [], SB = [];
  const W = i => (warn && warn[i]) ? {warn: true} : {};

  deck.slots.forEach((s, i) => {
    if(!s) return;
    const dur = slotDur(s);
    if(s.rest){
      tre.push(Object.assign({dur: dur, rest: true, notes: []}, W(i)));
      bas.push({dur: dur, rest: true, notes: []});
      SV.push({dur: dur, rest: true, notes: []});
      SA.push({dur: dur, rest: true, notes: []});
      ST.push({dur: dur, rest: true, notes: []});
      SB.push({dur: dur, rest: true, notes: []});
      return;
    }
    const ms = midis[i];
    if(!ms || !ms.length) return;
    let label, sym, notes;
    if(s.ex){
      const ex = s.ex;
      const absRoot = ((ex.root % 12) + 12) % 12;
      const nm0 = ex.names && typeof ex.names[0] === "string" ? ex.names[0] : "";
      const idx0 = nm0 ? LETTERS.indexOf(nm0[0]) : -1;
      const li0 = idx0 >= 0 ? idx0 : Math.max(0, LETTERS.indexOf((CHROM[absRoot] || "C")[0]));
      const rootMidi = 60 + absRoot;
      notes = ms.map(v => spellTone(li0, rootMidi, v));
      label = ex.roman;
      sym = ex.symbol;
    } else {
      const m = slotMode(s), sp = spell(m, t), x = slotVoicing(s), d = clampDeg(s.d, m);
      const li0 = sp[d].li, rootMidi = 60 + t.pc + m.pcs[d];
      notes = ms.map(v => {
        const pc = ((v % 12) + 12) % 12, k = sp.find(y => ((y.abs % 12) + 12) % 12 === pc);
        const alt = k ? {step: k.li + 7 * octaveFor(k.li, v), li: k.li, nacc: k.nacc} : null;
        return pickSpelling(li0, rootMidi, v, alt);
      });
      label = sp[d].roman;
      sym = sp[d].name + (x.c.sym || "") + (x.v.inv > 0 ? "/" + sp[x.v.degs[0]].name : "");
    }
    if(deck.satb){
      const nS = Object.assign({voice: "S"}, notes[0]);
      const nA = Object.assign({voice: "A"}, notes[1]);
      const nT = Object.assign({voice: "T"}, notes[2]);
      const nB = Object.assign({voice: "B"}, notes[3]);
      tre.push(Object.assign({label, sub: "", notes: [nS, nA], midis: ms.slice(0, 2), dur: dur}, W(i)));
      bas.push({label: "", sub: sym, notes: [nT, nB], midis: ms.slice(2, 4), dur: dur});
      SV.push(Object.assign({label: label, sub: sym, notes: [nS], midis: [ms[0]], dur: dur}, W(i)));
      SA.push({label: "", sub: "", notes: [nA], midis: [ms[1]], dur: dur});
      ST.push({label: "", sub: "", notes: [nT], midis: [ms[2]], dur: dur});
      SB.push({label: "", sub: "", notes: [nB], midis: [ms[3]], dur: dur});
    } else {
      const sorted = notes.slice().sort((a, b) => a.step - b.step);
      const bassNote = shiftSteps([sorted[0]], 16, 27)[0];
      const upper = shiftSteps(sorted, 31, 40);
      tre.push({label, sub: "", notes: upper, midis: ms.slice(), dur: dur});
      bas.push({label: "", sub: sym, notes: [bassNote], midis: [ms[0]], dur: dur});
    }
  });
  return {tre, bas, S: SV, A: SA, T: ST, B: SB};
}

/* 整组按八度平移，让最低音落进 [lo, hi] 步区间 */
function shiftSteps(notes, lo, hi){
  const mn = Math.min(...notes.map(n => n.step));
  let d = 0;
  while(mn + d < lo) d += 7;
  while(mn + d > hi) d -= 7;
  return notes.map(n => ({...n, step: n.step + d}));
}

/* ---------- 交互 ---------- */

function swapDeckSlots(a, b){
  if(a === b || a < 0 || b < 0 || a >= DECK_N || b >= DECK_N) return;
  invalidatePausedDeck();
  const tmp = deck.slots[b];
  deck.slots[b] = deck.slots[a];
  deck.slots[a] = tmp;
  if(deck.sel === a) deck.sel = b;
  else if(deck.sel === b) deck.sel = a;
  saveDeck(); renderDeck();
}

function wireDeck(){
  let src = null;
  document.querySelectorAll("#deckChips .chip").forEach(el => {
    el.addEventListener("dragstart", e => {
      src = {type: "deg", deg: +el.dataset.deg};
      e.dataTransfer.setData("text/plain", "deg");
      e.dataTransfer.effectAllowed = "copy";
    });
    el.addEventListener("dragend", () => { src = null; });
    const addChip = () => {
      const i = deck.slots.indexOf(null);
      if(i < 0){
        if(typeof toast === "function") toast("进行台 8 格已满，请先双击清空一格再添加");
        return;
      }
      deck.slots[i] = {m: null, d: +el.dataset.deg, n: null, lockS: null, lockB: null, satbFix: null};
      deck.sel = i;
      saveDeck(); renderDeck();
    };
    el.addEventListener("click", addChip);
    el.addEventListener("keydown", e => {
      if(e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      addChip();
    });
  });

  const bindSlotList = (selector, isMini) => {
    document.querySelectorAll(selector).forEach(el => {
      el.addEventListener("dragover", e => { e.preventDefault(); el.classList.add("over"); });
      el.addEventListener("dragleave", () => el.classList.remove("over"));
      el.addEventListener("drop", e => {
        e.preventDefault(); el.classList.remove("over");
        if(!src) return;
        const i = +el.dataset.i;
        if(src.type === "deg"){
          deck.slots[i] = {m: null, d: src.deg, n: null, lockS: null, lockB: null, satbFix: null};
          deck.sel = i;
          src = null;
          saveDeck(); renderDeck();
        } else {
          const a = src.i;
          src = null;
          swapDeckSlots(a, i);
        }
      });
      const onActivate = () => {
        const i = +el.dataset.i;
        if(!deck.slots[i]){
          if(isMini) deckExpand(true);
          return;
        }
        if(isMini){
          deck.sel = i;
          renderDeck();
          auditionSlot(i);
        } else {
          deck.sel = (deck.sel === i) ? -1 : i;
          renderDeck();
        }
      };
      el.addEventListener("click", onActivate);
      el.addEventListener("keydown", e => {
        if(e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onActivate();
      });
      if(el.classList.contains("filled")){
        el.addEventListener("dragstart", e => {
          src = {type: "slot", i: +el.dataset.i};
          e.dataTransfer.setData("text/plain", "slot");
          e.dataTransfer.effectAllowed = "move";
          el.classList.add("dragging");
        });
        el.addEventListener("dragend", () => { el.classList.remove("dragging"); src = null; });
        el.addEventListener("dblclick", () => {
          deck.slots[+el.dataset.i] = null;
          if(deck.sel === +el.dataset.i) deck.sel = -1;
          saveDeck(); renderDeck();
        });
      }
    });
  };

  bindSlotList("#deck .slot, #deckSlots .slot", false);
  bindSlotList("#dockMiniSlots .dock-mslot", true);
  wireDeckEditor();
}

function wireDeckEditor(){
  const s = deckFollows() ? deck.slots[deck.sel] : null;
  if(!s) return;

  const lockSBtn = deckEl("deLockS");
  if(lockSBtn && !lockSBtn.dataset.wired){
    lockSBtn.dataset.wired = "1";
    const handler = () => { if(deck.sel >= 0) toggleSlotLock(deck.sel, "S"); };
    if(lockSBtn.type === "checkbox") lockSBtn.addEventListener("change", handler);
    else lockSBtn.addEventListener("click", handler);
  }
  const lockBBtn = deckEl("deLockB");
  if(lockBBtn && !lockBBtn.dataset.wired){
    lockBBtn.dataset.wired = "1";
    const handler = () => { if(deck.sel >= 0) toggleSlotLock(deck.sel, "B"); };
    if(lockBBtn.type === "checkbox") lockBBtn.addEventListener("change", handler);
    else lockBBtn.addEventListener("click", handler);
  }

  const modeSel = deckEl("deMode");
  if(modeSel && !modeSel.dataset.wired){
    modeSel.dataset.wired = "1";
    modeSel.addEventListener("change", () => {
      const cur = deckFollows() ? deck.slots[deck.sel] : null;
      if(!cur) return;
      invalidatePausedDeck();
      cur.m = modeSel.value || null;
      const m = slotMode(cur);
      cur.d = Math.min(cur.d, m.pcs.length - 1);
      if(cur.n && cur.n > sizeCap(m)) cur.n = sizeCap(m);
      cur.lockS = null;
      cur.lockB = null;
      cur.satbFix = null;
      saveDeck(); renderDeck();
    });
  }
  document.querySelectorAll("#deDeg button").forEach(b => {
    b.onclick = () => {
      const cur = deckFollows() ? deck.slots[deck.sel] : null;
      if(!cur) return;
      invalidatePausedDeck();
      cur.d = +b.dataset.deg;
      cur.lockS = null;
      cur.lockB = null;
      cur.satbFix = null;
      saveDeck(); renderDeck();
    };
  });
  document.querySelectorAll("#deSize button").forEach(b => {
    b.onclick = () => {
      const cur = deckFollows() ? deck.slots[deck.sel] : null;
      if(!cur) return;
      invalidatePausedDeck();
      const n = +b.dataset.size;
      const def = chordSize(slotMode(cur), state.voicing);
      cur.n = (n === def) ? null : n;
      cur.satbFix = null;
      saveDeck(); renderDeck();
    };
  });
  document.querySelectorAll("#deSpread button").forEach(b => {
    b.onclick = () => {
      const cur = deckFollows() ? deck.slots[deck.sel] : null;
      if(!cur) return;
      invalidatePausedDeck();
      cur.spread = b.dataset.spread;
      cur.satbFix = null;
      saveDeck(); renderDeck();
    };
  });
  document.querySelectorAll("#deInv button").forEach(b => {
    b.onclick = () => {
      const cur = deckFollows() ? deck.slots[deck.sel] : null;
      if(!cur) return;
      invalidatePausedDeck();
      cur.inv = +b.dataset.inv;
      cur.satbFix = null;
      saveDeck(); renderDeck();
    };
  });
  document.querySelectorAll("#deBeats button, #deDur button").forEach(b => {
    b.onclick = () => {
      const cur = deckFollows() ? deck.slots[deck.sel] : null;
      if(!cur) return;
      invalidatePausedDeck();
      const d = clampBeats(b.dataset.dur);
      cur.beats = d === 2 ? null : d;
      saveDeck(); renderDeck();
    };
  });
  document.querySelectorAll("#deKind button").forEach(b => {
    b.onclick = () => {
      const cur = deckFollows() ? deck.slots[deck.sel] : null;
      if(!cur) return;
      invalidatePausedDeck();
      cur.rest = b.dataset.kind === "rest";
      cur.lockS = null;
      cur.lockB = null;
      cur.satbFix = null;
      saveDeck(); renderDeck();
    };
  });
  const del = deckEl("deDel");
  if(del) del.onclick = () => {
    if(deck.sel < 0) return;
    invalidatePausedDeck();
    deck.slots[deck.sel] = null;
    deck.sel = -1;
    saveDeck(); renderDeck();
  };
  const aud = deckEl("dePlay");
  if(aud) aud.onclick = () => {
    if(deck.sel >= 0) auditionSlot(deck.sel);
  };
}

/* ---------- 播放（Lookahead 精密调度 + 暂停/续播 + 节拍器 LED + 实时调速）/ 导出 ---------- */

const deckTimers = [];
let metroLedTimer = null;

function setDeckPlaying(on, paused){
  deck.playing = !!on;
  deck.paused = !!paused;
  const b = deckEl("btnDeckPlay");
  if(b){
    if(deck.playing){
      b.innerHTML = `${deckIcon("pause")} 暂停`;
      if(b.classList) b.classList.add("on");
    } else if(deck.paused){
      b.innerHTML = `${deckIcon("play")} 续播`;
      if(b.classList) b.classList.remove("on");
    } else {
      b.innerHTML = `${deckIcon("play")} 播放`;
      if(b.classList) b.classList.remove("on");
    }
  }
}

function flashMetroLed(accent){
  const led = deckEl("metroLed");
  if(!led || !led.classList) return;
  led.classList.add("on");
  if(accent === 2){
    led.classList.add("strong");
    led.classList.remove("weak");
  } else {
    led.classList.add("weak");
    led.classList.remove("strong");
  }
  if(metroLedTimer) clearTimeout(metroLedTimer);
  metroLedTimer = setTimeout(() => {
    led.classList.remove("on");
    led.classList.remove("strong");
    led.classList.remove("weak");
    metroLedTimer = null;
  }, 110);
}

function clearDeckMarks(){
  const svg = deckEl("deckStaff");
  if(svg && typeof svg.querySelectorAll === "function"){
    svg.querySelectorAll(".ch.hl").forEach(g => g.classList.remove("hl"));
  }
}

function highlightDeckStep(slotIdx, groupIdx){
  deck.cur = slotIdx;
  if(typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
  document.querySelectorAll("#deck .slot.playing, #deckSlots .slot.playing, #dockMiniSlots .dock-mslot.playing")
    .forEach(el => el.classList.remove("playing"));
  document.querySelectorAll(
    `#deck .slot[data-i="${slotIdx}"], #deckSlots .slot[data-i="${slotIdx}"], #dockMiniSlots .dock-mslot[data-i="${slotIdx}"]`
  ).forEach(el => el.classList.add("playing"));
  clearDeckMarks();
  const svg = deckEl("deckStaff");
  if(svg && typeof svg.querySelectorAll === "function"){
    svg.querySelectorAll(`.ch[data-gi="${groupIdx}"]`).forEach(g => g.classList.add("hl"));
  }
}

function clearDeckUiTimers(){
  if(deck.timer){ clearTimeout(deck.timer); deck.timer = null; }
  deckTimers.forEach(id => clearTimeout(id));
  deckTimers.length = 0;
  if(metroLedTimer){ clearTimeout(metroLedTimer); metroLedTimer = null; }
  const led = deckEl("metroLed");
  if(led && led.classList){
    led.classList.remove("on");
    led.classList.remove("strong");
    led.classList.remove("weak");
  }
}

function stopDeck(){
  if(deck.player){
    try{ deck.player.stop(); }catch(_){}
    deck.player = null;
  }
  clearDeckUiTimers();
  deck.cur = -1;
  if(typeof stopVoices === "function") stopVoices();
  if(typeof clearMarks === "function") clearMarks();
  clearDeckMarks();
  if(typeof document !== "undefined" && typeof document.querySelectorAll === "function"){
    document.querySelectorAll("#deck .slot.playing, #deckSlots .slot.playing, #dockMiniSlots .dock-mslot.playing")
      .forEach(el => el.classList.remove("playing"));
  }
  setDeckPlaying(false, false);
}

function pauseDeck(){
  if(!deck.playing) return false;
  if(deck.player && typeof deck.player.pause === "function"){
    deck.player.pause();
    clearDeckUiTimers();
    setDeckPlaying(false, true);
    return true;
  }
  stopDeck();
  return false;
}

function resumeDeck(){
  if(!deck.paused || !deck.player || typeof deck.player.resume !== "function") return false;
  if(deck.player.resume()){
    setDeckPlaying(true, false);
    return true;
  }
  return false;
}

function toggleDeckMetronome(on){
  deck.metronome = on === undefined ? !deck.metronome : !!on;
  if(deck.player && typeof deck.player.setMetronome === "function"){
    deck.player.setMetronome(deck.metronome);
  }
  saveDeck();
  syncDeckToolbar();
  return deck.metronome;
}

function setDeckBpmLive(bpm){
  const v = typeof setBpm === "function" ? setBpm(bpm) : Math.max(40, Math.min(240, Math.round(Number(bpm) || 96)));
  if(deck.player && typeof deck.player.setBpm === "function"){
    deck.player.setBpm(v);
  }
  return v;
}

function playDeck(){
  stopDeck();
  const tl = deckTimeline();
  if(!tl.items.length) return false;
  if(typeof audio === "function") audio();
  if(typeof stopVoices === "function") stopVoices();
  const midis = deckMidis();
  const bpm = typeof curBpm === "function" ? curBpm() : 96;

  if(typeof createLookaheadPlayer === "function"){
    const events = tl.items.map((it, k) => ({
      at: it.at,
      dur: Math.max(0.25, it.beats * 0.95),
      midis: it.rest ? [] : (midis[it.i] || []),
      rest: !!it.rest,
      vel: 0.85,
      step: k,
      slotIdx: it.i,
    }));
    const player = createLookaheadPlayer({
      events: events,
      bpm: bpm,
      meter: deckMeter(),
      loop: isDeckLoop(),
      metronome: !!deck.metronome,
      totalBeats: tl.total,
      a4: state.a4,
      tonicPc: tonicObj().pc,
      onStep: info => {
        const slotIdx = info.event && info.event.slotIdx != null ? info.event.slotIdx : info.index;
        const now = (typeof AUDIO_CTX !== "undefined" && AUDIO_CTX) ? AUDIO_CTX.currentTime : info.time;
        const delayMs = Math.max(0, Math.round((info.time - now) * 1000));
        if(delayMs <= 12){
          highlightDeckStep(slotIdx, info.index);
        } else {
          deckTimers.push(setTimeout(() => {
            if(deck.playing) highlightDeckStep(slotIdx, info.index);
          }, delayMs));
        }
      },
      onBeat: info => {
        if(!deck.metronome) return;
        const now = (typeof AUDIO_CTX !== "undefined" && AUDIO_CTX) ? AUDIO_CTX.currentTime : info.time;
        const delayMs = Math.max(0, Math.round((info.time - now) * 1000));
        if(delayMs <= 12){
          flashMetroLed(info.accent);
        } else {
          deckTimers.push(setTimeout(() => {
            if(deck.playing && deck.metronome) flashMetroLed(info.accent);
          }, delayMs));
        }
      },
      onEnd: () => {
        stopDeck();
      },
    });
    deck.player = player;
    if(player.start()){
      setDeckPlaying(true, false);
      return true;
    }
    deck.player = null;
    return false;
  }

  // 兜底：无 createLookaheadPlayer 环境（例如极简单测）
  setDeckPlaying(true, false);
  const arpEl = deckEl("arp");
  const arp = !!(arpEl && arpEl.checked);
  const spb = beatSeconds(bpm);
  tl.items.forEach((it, k) => {
    const ms = it.rest ? [] : (midis[it.i] || []);
    const slotSec = it.beats * spb;
    const arpGap = arp ? Math.min(0.06, (slotSec * 0.45) / Math.max(1, ms.length)) : 0;
    if(typeof toneAt === "function"){
      ms.forEach((mi, j) => toneAt(mi, it.at * spb + j * arpGap, Math.max(0.14, slotSec * 0.95 - j * arpGap), 0.85));
    }
    deckTimers.push(setTimeout(() => highlightDeckStep(it.i, k), it.at * spb * 1000));
  });
  const total = tl.total * spb;
  if(isDeckLoop()) deck.timer = setTimeout(playDeck, Math.max(50, total * 1000));
  else deck.timer = setTimeout(stopDeck, Math.max(50, total * 1000 + 80));
  return true;
}

function midiDeckNotes(){
  const midis = deckMidis(), out = [];
  const tl = deckTimeline();
  tl.items.forEach(it => {
    if(it.rest) return;
    (midis[it.i] || []).forEach(mi => out.push({
      t: Math.round(it.at * TPQ), d: Math.round(it.beats * TPQ * 0.95), m: mi, v: 88,
    }));
  });
  return out;
}

/* ---------- 控件初始化接线 ---------- */

function bindElClick(id, fn){
  const el = deckEl(id);
  if(el) el.onclick = fn;
}

bindElClick("btnSatb", () => {
  invalidatePausedDeck();
  deck.satb = !deck.satb;
  try{ localStorage.setItem(DECK_SATB_KEY, deck.satb ? "1" : "0"); }catch(_){}
  if(!deck.satb && deck.four){
    deck.four = false;
    try{ localStorage.setItem(DECK_FOUR_KEY, "0"); }catch(_){}
    const fb = deckEl("btnFour");
    if(fb && fb.classList) fb.classList.remove("on");
  }
  const sb = deckEl("btnSatb");
  if(sb && sb.classList) sb.classList.toggle("on", deck.satb);
  renderDeck();
});

bindElClick("btnFour", () => {
  invalidatePausedDeck();
  if(!deck.satb){
    deck.satb = true;
    try{ localStorage.setItem(DECK_SATB_KEY, "1"); }catch(_){}
    const sb = deckEl("btnSatb");
    if(sb && sb.classList) sb.classList.add("on");
  }
  deck.four = !deck.four;
  try{ localStorage.setItem(DECK_FOUR_KEY, deck.four ? "1" : "0"); }catch(_){}
  const fb = deckEl("btnFour");
  if(fb && fb.classList) fb.classList.toggle("on", deck.four);
  renderDeck();
});

bindElClick("btnDeckPlay", () => {
  if(deck.playing) pauseDeck();
  else if(deck.paused && deck.player) resumeDeck();
  else playDeck();
});

bindElClick("btnDeckStop", () => stopDeck());

bindElClick("btnDeckMetro", () => toggleDeckMetronome());

const loopBtnEl = deckEl("btnDeckLoop");
if(loopBtnEl){
  const onLoopToggle = () => {
    deck.loop = loopBtnEl.type === "checkbox" ? !!loopBtnEl.checked : !deck.loop;
    if(deck.player && typeof deck.player.setLoop === "function") deck.player.setLoop(deck.loop);
    saveDeck();
    syncDeckToolbar();
  };
  if(loopBtnEl.type === "checkbox") loopBtnEl.onchange = onLoopToggle;
  else loopBtnEl.onclick = onLoopToggle;
}
const oldLoopEl = deckEl("deckLoop");
if(oldLoopEl && oldLoopEl.type === "checkbox"){
  oldLoopEl.onchange = () => {
    deck.loop = !!oldLoopEl.checked;
    if(deck.player && typeof deck.player.setLoop === "function") deck.player.setLoop(deck.loop);
    saveDeck();
    syncDeckToolbar();
  };
}

bindElClick("btnDockExpand", () => deckExpand());
bindElClick("btnDockHide", () => setDockHidden(true));

bindElClick("btnDockStagePin", () => {
  if(typeof setStagePinned === "function"){
    const cur = !!(
      (typeof stage !== "undefined" && stage && stage.pinned)
      || (typeof state !== "undefined" && state && state.stagePinned)
    );
    setStagePinned(!cur);
  }
});

bindElClick("deckOctDown", () => setDeckOct((deck.oct || 0) - 1));
bindElClick("deckOctUp", () => setDeckOct((deck.oct || 0) + 1));

bindElClick("btnDeckClear", () => {
  stopDeck();
  deck.slots = new Array(DECK_N).fill(null);
  deck.sel = -1;
  saveDeck(); renderDeck();
});

bindElClick("btnDeckMidi", () => {
  if(!deckSeq().length) return;
  const m = (typeof baseMode === "function" ? baseMode() : byId(state.A));
  const opts = typeof curMidiOpts === "function" ? curMidiOpts() : {meter: deckMeter()};
  dlMidi(buildMidi(midiDeckNotes(), curBpm(), "progression", opts), `${m.cn}-${curTonicName()}-进行.mid`);
});

bindElClick("btnDeckXml", () => {
  if(typeof exportDeckMusicXml === "function") exportDeckMusicXml();
});

// 播放中实时同步 BPM（bindScrubNumber 由 49-ui-midi.js 统一绑定，避免重复挂接）
const deckBpmEl = deckEl("deckBpm");
if(deckBpmEl){
  deckBpmEl.addEventListener("input", () => {
    const v = Number(deckBpmEl.value);
    if(isFinite(v) && v >= 40 && v <= 240) setDeckBpmLive(v);
  });
  deckBpmEl.addEventListener("change", () => {
    const v = Number(deckBpmEl.value);
    if(isFinite(v)) setDeckBpmLive(v);
  });
}

bindElClick("btnStaffScale", () => { staffView = "scale"; renderStaff(); });
bindElClick("btnStaffChords", () => { staffView = "chords"; renderStaff(); });
document.querySelectorAll(".vseg button").forEach(b => {
  b.onclick = () => setVoicing(b.dataset.v);
});

bindElClick("octDown", () => setOct(state.oct - 1));
bindElClick("octUp", () => setOct(state.oct + 1));
const a4InEl = deckEl("a4In");
if(a4InEl) a4InEl.onchange = () => { const v = parseFloat(a4InEl.value); if(isFinite(v)) setA4(v); else renderAll(); };
document.querySelectorAll("[data-a4]").forEach(b => b.onclick = () => setA4(+b.dataset.a4));

if(typeof uiRegister === "function") uiRegister("deck", renderDeck);
