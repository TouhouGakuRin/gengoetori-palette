/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4i. MIDI 导出 ---------- */

const BPM_KEY = "mlab-bpm";
const BPM_MIN = 40, BPM_MAX = 240, BPM_DEFAULT = 96;
let currentBpm = BPM_DEFAULT;

(function loadSavedBpm(){
  try{
    const raw = localStorage.getItem(BPM_KEY);
    const v = parseInt(raw, 10);
    if(isFinite(v) && v >= BPM_MIN && v <= BPM_MAX) currentBpm = v;
  }catch(_){}
})();

function clampBpm(v){
  const n = Math.round(Number(v));
  if(!isFinite(n) || n <= 0) return currentBpm || BPM_DEFAULT;
  return Math.max(BPM_MIN, Math.min(BPM_MAX, n));
}

function syncBpmInputs(){
  const a = typeof $ === "function" ? $("#midiBpm") : null;
  const b = typeof $ === "function" ? $("#deckBpm") : null;
  if(a && document.activeElement !== a) a.value = String(currentBpm);
  if(b && document.activeElement !== b) b.value = String(currentBpm);
}

function setBpm(v){
  currentBpm = clampBpm(v);
  try{ localStorage.setItem(BPM_KEY, String(currentBpm)); }catch(_){}
  const a = typeof $ === "function" ? $("#midiBpm") : null;
  const b = typeof $ === "function" ? $("#deckBpm") : null;
  if(a) a.value = String(currentBpm);
  if(b) b.value = String(currentBpm);
  return currentBpm;
}

function curBpm(){
  const act = typeof document !== "undefined" ? document.activeElement : null;
  const a = typeof $ === "function" ? $("#midiBpm") : null;
  const b = typeof $ === "function" ? $("#deckBpm") : null;
  if((act === a || act === b) && act && act.value !== ""){
    const v = Math.round(Number(act.value));
    if(isFinite(v) && v >= BPM_MIN && v <= BPM_MAX){
      currentBpm = v;
      return currentBpm;
    }
  }
  return clampBpm(currentBpm);
}

function bindBpmInput(el){
  if(!el || el._bpmBound) return;
  el._bpmBound = true;
  el.value = String(currentBpm);
  el.oninput = () => {
    if(el.value === "") return;
    const v = Math.round(Number(el.value));
    if(isFinite(v) && v >= BPM_MIN && v <= BPM_MAX){
      currentBpm = v;
      try{ localStorage.setItem(BPM_KEY, String(currentBpm)); }catch(_){}
      syncBpmInputs();
    }
  };
  el.onchange = () => setBpm(el.value);
  if(typeof bindScrubNumber === "function" && typeof el.addEventListener === "function"){
    bindScrubNumber(el, {
      min: BPM_MIN,
      max: BPM_MAX,
      step: 1,
      fineStep: 1,
      defaultVal: BPM_DEFAULT,
      onChange: v => {
        currentBpm = clampBpm(v);
        try{ localStorage.setItem(BPM_KEY, String(currentBpm)); }catch(_){}
        syncBpmInputs();
      },
    });
  }
}

function dlMidi(bytes, filename){
  const blob = new Blob([bytes], {type:"audio/midi"});
  if(typeof saveBlob === "function"){ saveBlob(blob, filename); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
}

function midiScaleNotes(m, t){
  const out = []; let prev = -1;
  const b = 60 + state.oct*12;
  m.pcs.forEach((p,i) => {
    let midi = b + ((t.pc + p) % 12);
    while(midi <= prev) midi += 12;
    prev = midi;
    out.push({t: i*TPQ, d: Math.round(TPQ*0.92), m: midi, v: 92});
  });
  let top = b + ((t.pc + 12) % 12);
  while(top <= prev) top += 12;
  out.push({t: m.pcs.length*TPQ, d: TPQ*2, m: top, v: 99});
  return out;
}

function midiChordNotes(m, t, offset){
  const out = [], off = offset || 0;
  for(let i=0;i<m.pcs.length;i++){
    const v = chordVoicing(m, i);
    const b = 48 + state.oct*12;
    const root = b + ((t.pc + m.pcs[i]) % 12);
    v.off.forEach(o => {
      out.push({t: off + i*2*TPQ, d: Math.round(TPQ*1.9), m: root + o, v: 88});
    });
  }
  return out;
}

function curTonicName(){ const t = tonicObj(); return noteName(t.li, t.acc); }
function midiMode(){ return typeof activeMode === "function" ? activeMode() : byId(state.A); }
function curMidiMeterId(){
  return (typeof deck !== "undefined" && deck && deck.meter) ? String(deck.meter) : "4/4";
}
function curMidiOpts(){
  const id = curMidiMeterId();
  return { meter: typeof meterOf === "function" ? meterOf(id) : id };
}

function exportDeckMidi(){
  if(typeof deckSeq === "function" && !deckSeq().length){
    if(typeof toast === "function") toast("进行台还没有和弦");
    return false;
  }
  const notes = typeof midiDeckNotes === "function" ? midiDeckNotes() : [];
  if(!notes.length){
    if(typeof toast === "function") toast("进行台还没有可导出的音符");
    return false;
  }
  const m = typeof baseMode === "function" ? baseMode() : midiMode();
  dlMidi(
    buildMidi(notes, curBpm(), `${m.n} progression`, curMidiOpts()),
    `${m.cn}-${curTonicName()}-进行.mid`
  );
  if(typeof toast === "function") toast("已导出进行台 MIDI");
  return true;
}

if(typeof $ === "function"){
  bindBpmInput($("#midiBpm"));
  bindBpmInput($("#deckBpm"));
  const bs = $("#btnMidiScale");
  if(bs) bs.onclick = () => {
    const m = midiMode(), t = tonicObj();
    dlMidi(buildMidi(midiScaleNotes(m,t), curBpm(), `${m.n} scale`, curMidiOpts()), `${m.cn}-${curTonicName()}-音阶.mid`);
  };
  const bc = $("#btnMidiChords");
  if(bc) bc.onclick = () => {
    const m = midiMode(), t = tonicObj();
    dlMidi(buildMidi(midiChordNotes(m,t,0), curBpm(), `${m.n} chords`, curMidiOpts()), `${m.cn}-${curTonicName()}-和弦.mid`);
  };
  const ba = $("#btnMidiAll");
  if(ba) ba.onclick = () => {
    const m = midiMode(), t = tonicObj();
    const notes = midiScaleNotes(m,t).concat(midiChordNotes(m,t, (m.pcs.length + 2) * TPQ));
    dlMidi(buildMidi(notes, curBpm(), `${m.n} full`, curMidiOpts()), `${m.cn}-${curTonicName()}-音阶加和弦.mid`);
  };
  const bd = $("#btnMidiDeck");
  if(bd) bd.onclick = exportDeckMidi;
}

function sName(m, t, i){
  const sp = spell(m, t);
  return sp[i] ? sp[i].name : "";
}

function renderMidiHint(){
  syncBpmInputs();
  const m = midiMode(), t = tonicObj();
  const el = $("#midiHint");
  if(!el) return;
  const n = m.pcs.length;
  const hept = n === 7;
  const degs = m.pcs.map((p, i) => hept ? accStr(p - IONIAN[i]) + (i + 1) : sName(m, t, i));
  el.innerHTML = `当前：<b style="color:var(--txt)">${m.cn}</b> · 主音 ${curTonicName()} · 拍号 ${curMidiMeterId()}，`
    + `音阶 <span class="mono">${degs.join(" ")}</span>。`
    + `导出的就是这一份：音阶 ${n} 音 + 高八度主音（共 ${n + 2} 拍），接着 ${n} 个和弦各 2 拍，`
    + `全部在通道 1、大钢琴音色，拖进 DAW 直接换音色就行。`;
}

uiRegister("midiHint", renderMidiHint);
