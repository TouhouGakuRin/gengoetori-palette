/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4d. 双向乐器可视化组件（真材质强提示钢琴 / 吉他指板 / 半音条） ---------- */

const GUITAR_STANDARD_TUNING = Object.freeze([64, 59, 55, 50, 45, 40]); // e4 B3 G3 D3 A2 E2
const GUITAR_STRING_NAMES = Object.freeze(["e", "B", "G", "D", "A", "E"]);
const GUITAR_FRET_COUNT = 15;
const GUITAR_INLAY_FRETS = Object.freeze([3, 5, 7, 9, 12, 15]);
const PIANO_BLACK_PCS = Object.freeze([1, 3, 6, 8, 10]);
const CHORD_ROLE_LABELS = Object.freeze(["根", "3音", "5音", "7音", "9音", "11音", "13音"]);

// 黑键相对左右白键接缝的真实视觉偏移（以单白键宽为单位）
const PIANO_BLACK_OFFSET = Object.freeze({
  1: 0.34,  // C# 略偏左
  3: 0.26,  // D# 略偏右
  6: 0.35,  // F# 略偏左
  8: 0.30,  // G# 居中
  10: 0.25, // A# 略偏右
});

const _mountedInstruments = new Set();
const _containerCtx = typeof WeakMap === "function" ? new WeakMap() : null;
let _lastInstrumentCtx = null;
let _livePillTimer = 0;

function _normPc(v){
  const n = Math.round(Number(v));
  return isFinite(n) ? ((n % 12) + 12) % 12 : 0;
}

function _instFreq(midi, tonicPc, a4, tuning){
  const ref = isFinite(Number(a4)) && Number(a4) > 0 ? Number(a4) : 440;
  if(tuning === "just" && typeof justFreq === "function") return justFreq(midi, tonicPc, ref);
  if(typeof freqOf === "function") return freqOf(midi, ref);
  return ref * Math.pow(2, (midi - 69) / 12);
}

function _instEscape(s){
  if(typeof escapeHtml === "function") return escapeHtml(s);
  return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}

function _fallbackChromName(pc){
  if(typeof CHROM !== "undefined" && CHROM[pc]) return CHROM[pc];
  return ["C","C#","D","Eb","E","F","F#","G","Ab","A","Bb","B"][pc] || "C";
}

function _resolveContainer(container){
  if(!container) return null;
  if(typeof container === "string"){
    return typeof document !== "undefined" ? document.querySelector(container) : null;
  }
  return container;
}

/* 归一化乐理模型：供钢琴、吉他、半音条三种视图共享 */
function buildInstrumentModel(opts){
  const o = opts || {};
  const modeObj = o.modeObj || (typeof activeMode === "function" ? activeMode() : { id: "ion", pcs: [0, 2, 4, 5, 7, 9, 11] });
  const tonic = o.tonic || (typeof tonicObj === "function" ? tonicObj() : { pc: 0, li: 0, acc: 0 });
  const tonicPc = _normPc(tonic.pc);
  const pcs = Array.isArray(modeObj.pcs) ? modeObj.pcs : [0, 2, 4, 5, 7, 9, 11];

  let sp = null;
  if(typeof spell === "function"){
    try{ sp = spell(modeObj, tonic); }catch(_){ sp = null; }
  }
  if(!sp){
    const fallbackRoman = ["I","II","III","IV","V","VI","VII"];
    sp = pcs.map((p, i) => {
      const abs = (tonicPc + p) % 12;
      return { i, abs, name: _fallbackChromName(abs), roman: fallbackRoman[i] || String(i + 1) };
    });
  }

  const charPcSet = new Set();
  if(typeof charNotes === "function"){
    try{
      const ch = charNotes(modeObj);
      if(ch && Array.isArray(ch.idx)){
        ch.idx.forEach(i => {
          if(pcs[i] != null) charPcSet.add(_normPc(tonicPc + pcs[i]));
        });
      }
    }catch(_){}
  }

  const pcInfo = new Map();
  for(let i = 0; i < pcs.length; i++){
    const rel = pcs[i];
    const abs = _normPc(tonicPc + rel);
    if(!pcInfo.has(abs)){
      const s = sp[i] || { name: _fallbackChromName(abs), roman: String(i + 1) };
      const isTonic = i === 0;
      const isChar = charPcSet.has(abs);
      const isDom = !isTonic && rel === 7;
      const isSub = !isTonic && rel === 5;
      let roleKind = "scale";
      let roleLabel = "";
      if(isTonic){ roleKind = "tonic"; roleLabel = "主"; }
      else if(isChar){ roleKind = "char"; roleLabel = "特征"; }
      else if(isDom){ roleKind = "dom"; roleLabel = "属"; }
      else if(isSub){ roleKind = "sub"; roleLabel = "下属"; }
      pcInfo.set(abs, {
        degIdx: i,
        relPc: rel,
        absPc: abs,
        roman: s.roman,
        name: s.name,
        isTonic,
        isChar,
        isDom,
        isSub,
        roleKind,
        roleLabel,
      });
    }
  }

  const chordPcSet = new Set();
  const chordRoleMap = new Map();
  if(o.chordMap){
    if(o.chordMap instanceof Map){
      o.chordMap.forEach((lbl, k) => {
        if(isFinite(Number(k))){
          const pc = _normPc(k);
          chordPcSet.add(pc);
          chordRoleMap.set(pc, String(lbl));
        }
      });
    } else if(typeof o.chordMap === "object"){
      Object.keys(o.chordMap).forEach(k => {
        if(isFinite(Number(k))){
          const pc = _normPc(k);
          chordPcSet.add(pc);
          chordRoleMap.set(pc, String(o.chordMap[k]));
        }
      });
    }
  }
  if(o.chordPcs){
    const arr = Array.isArray(o.chordPcs) ? o.chordPcs : Array.from(o.chordPcs);
    arr.forEach((v, idx) => {
      if(!isFinite(Number(v))) return;
      const pc = _normPc(v);
      chordPcSet.add(pc);
      if(!chordRoleMap.has(pc) && idx < CHORD_ROLE_LABELS.length){
        chordRoleMap.set(pc, CHORD_ROLE_LABELS[idx]);
      }
    });
  }

  const activeMidiSet = new Set();
  if(o.activeMidis){
    const arr = Array.isArray(o.activeMidis) ? o.activeMidis : Array.from(o.activeMidis);
    arr.forEach(v => { if(isFinite(Number(v))) activeMidiSet.add(Math.round(Number(v))); });
  }

  return {
    modeObj,
    tonic: { pc: tonicPc, li: tonic.li || 0, acc: tonic.acc || 0 },
    pcs,
    sp,
    pcInfo,
    charPcSet,
    chordPcSet,
    chordRoleMap,
    activeMidiSet,
    octShift: isFinite(Number(o.octShift)) ? Math.round(Number(o.octShift))
      : (isFinite(Number(o.oct)) ? Math.round(Number(o.oct)) * 12 : 0),
    a4: isFinite(Number(o.a4)) ? Number(o.a4) : 440,
    tuning: o.tuning === "just" ? "just" : "et",
  };
}

/* 2 个八度钢琴键几何排布（默认 C3=48 至 C5=72，共 25 键：15 白键 + 10 黑键） */
function buildPianoLayout(startMidi, endMidi){
  const lo = isFinite(Number(startMidi)) ? Math.round(Number(startMidi)) : 48;
  const hi = isFinite(Number(endMidi)) ? Math.round(Number(endMidi)) : 72;
  const raw = [];
  let whiteCount = 0;

  for(let midi = lo; midi <= hi; midi++){
    const pc = _normPc(midi);
    const isBlack = PIANO_BLACK_PCS.indexOf(pc) >= 0;
    const oct = Math.floor(midi / 12) - 1;
    if(!isBlack){
      raw.push({ midi, pc, oct, isBlack: false, whiteIndex: whiteCount });
      whiteCount++;
    } else {
      raw.push({ midi, pc, oct, isBlack: true, prevWhiteIndex: whiteCount - 1 });
    }
  }

  const wPct = whiteCount > 0 ? 100 / whiteCount : 100;
  const bPct = wPct * 0.60;

  return raw.map(k => {
    if(!k.isBlack){
      return {
        midi: k.midi,
        pc: k.pc,
        oct: k.oct,
        isBlack: false,
        whiteIndex: k.whiteIndex,
        leftPct: k.whiteIndex * wPct,
        widthPct: wPct,
      };
    }
    const seamPct = (k.prevWhiteIndex + 1) * wPct;
    const off = PIANO_BLACK_OFFSET[k.pc] != null ? PIANO_BLACK_OFFSET[k.pc] : 0.30;
    return {
      midi: k.midi,
      pc: k.pc,
      oct: k.oct,
      isBlack: true,
      whiteIndex: k.prevWhiteIndex,
      leftPct: seamPct - off * wPct,
      widthPct: bPct,
    };
  });
}

/* 6 弦 × 15 品吉他指板音高矩阵（第 0 弦为高音 e=64，第 5 弦为低音 E=40） */
function buildGuitarMatrix(tuning, fretCount){
  const tun = Array.isArray(tuning) && tuning.length ? tuning : GUITAR_STANDARD_TUNING;
  const maxFret = isFinite(Number(fretCount)) && Number(fretCount) >= 0
    ? Math.round(Number(fretCount))
    : GUITAR_FRET_COUNT;
  const rows = [];
  for(let s = 0; s < tun.length; s++){
    const openMidi = Math.round(Number(tun[s]));
    const stringName = GUITAR_STRING_NAMES[s] || String(s + 1);
    const frets = [];
    for(let f = 0; f <= maxFret; f++){
      const midi = openMidi + f;
      frets.push({
        stringIndex: s,
        stringName,
        openMidi,
        fret: f,
        midi,
        pc: _normPc(midi),
      });
    }
    rows.push({ stringIndex: s, stringName, openMidi, frets });
  }
  return rows;
}

function _ensureInstrumentStyles(){
  if(typeof document === "undefined" || !document.head) return;
  if(document.getElementById("inst-ui-styles")) return;
  const style = document.createElement("style");
  style.id = "inst-ui-styles";
  style.textContent = [
    ".inst-piano{position:relative;width:100%;height:157px;padding-top:3px;user-select:none;touch-action:none;border-radius:8px;background:#1a1816;border:1px solid var(--line-strong, var(--line));overflow:hidden;box-shadow:inset 0 2px 6px rgba(0,0,0,.35)}",
    ".inst-felt{position:absolute;top:0;left:0;right:0;height:3px;background:#6e1722;z-index:5;pointer-events:none}",
    ".inst-piano .pk{position:absolute;top:3px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;cursor:pointer;outline:none;transition:transform .07s,background-color .1s,border-color .1s,box-shadow .1s}",
    ".inst-piano .inst-wk{height:154px;padding:0 2px 9px;background:linear-gradient(180deg,#fcf8f0 0%,#efe7d6 100%);border-right:1px solid #cbc0ad;border-bottom:4px solid #d4c8b2;color:#28201b;z-index:1}",
    ".inst-piano .inst-wk:last-of-type{border-right:none}",
    ".inst-piano .inst-wk.out{background:#8c857b;border-bottom-color:#726c63;color:#2e2924}",
    "html[data-theme='light'] .inst-piano .inst-wk.out{background:#dfd7c8;border-bottom-color:#c9bfa9;color:#6e6256}",
    ".inst-piano .inst-wk.out .k-note{opacity:.35}",
    ".inst-piano .inst-bk{height:96px;padding:0 1px 8px;background:linear-gradient(180deg,#332f2c 0%,#1c1917 86%);border:1px solid #12100f;border-top:none;border-bottom:5px solid #0e0c0b;border-radius:0 0 5px 5px;color:#faf4e8;z-index:3;box-shadow:0 3px 6px rgba(0,0,0,.45)}",
    ".inst-piano .inst-bk.out{background:#23211f;border-bottom-width:3px;color:#8e867c;box-shadow:0 2px 4px rgba(0,0,0,.3)}",
    ".inst-piano .inst-bk.out .k-note{opacity:.22}",
    ".inst-piano .k-badges{display:flex;flex-direction:column;align-items:center;gap:2px;margin-bottom:3px;pointer-events:none}",
    ".inst-piano .k-badge{display:inline-block;font-size:10.5px;font-weight:700;line-height:1.15;padding:1px 4px;border-radius:3px;letter-spacing:.2px;white-space:nowrap}",
    ".inst-piano .inst-bk .k-badge{font-size:9px;padding:1px 3px}",
    ".inst-piano .k-badge-tonic{background:#7a2e3a;color:#fffaf0}",
    ".inst-piano .k-badge-char{background:#c46216;color:#fffaf0}",
    ".inst-piano .k-badge-dom{background:rgba(181,138,58,.22);color:#7a5414}",
    ".inst-piano .inst-bk .k-badge-dom{background:rgba(207,169,104,.24);color:#f3d296}",
    ".inst-piano .k-badge-sub{background:rgba(79,131,118,.20);color:#265b4e}",
    ".inst-piano .inst-bk .k-badge-sub{background:rgba(104,153,139,.25);color:#a8ddd0}",
    ".inst-piano .k-badge-chord{background:#28201b;color:#fcf8f0;border:1px solid #7a2e3a}",
    ".inst-piano .inst-bk .k-badge-chord{background:#faf4e8;color:#1c1917;border:1px solid #c46216}",
    ".inst-piano .k-deg{font-size:13px;font-weight:700;line-height:1.1;color:#5a4a3f;margin-bottom:2px;pointer-events:none}",
    ".inst-piano .inst-bk .k-deg{font-size:10.5px;color:#d6cdc0}",
    ".inst-piano .inst-wk.char .k-deg{color:#b8540e}",
    ".inst-piano .inst-bk.char .k-deg{color:#ffb86b}",
    ".inst-piano .inst-wk.tonic .k-deg{color:#7a2e3a}",
    ".inst-piano .inst-bk.tonic .k-deg{color:#f6b2bc}",
    ".inst-piano .k-note{font-size:15px;font-weight:750;line-height:1.1;font-variant-numeric:tabular-nums;pointer-events:none}",
    ".inst-piano .inst-bk .k-note{font-size:12.5px;font-weight:700}",
    ".inst-piano .k-bar{position:absolute;left:0;right:0;bottom:0;height:4px;pointer-events:none;background:#8d755a}",
    ".inst-piano .pk.tonic .k-bar{background:#7a2e3a}",
    ".inst-piano .pk.char .k-bar{background:#c46216}",
    ".inst-piano .pk.fn-dom .k-bar{background:#b58a3a}",
    ".inst-piano .pk.fn-sub .k-bar{background:#4f8376}",
    ".inst-piano .pk.chord .k-bar{background:#7a2e3a}",
    ".inst-piano .pk:hover,.inst-piano .pk.hl{border-color:#c23b22}",
    ".inst-piano .inst-wk.hl{background:linear-gradient(180deg,#fff3d6 0%,#f7cf86 100%)}",
    ".inst-piano .inst-bk.hl{background:linear-gradient(180deg,#6e3a28 0%,#452216 90%);border-color:#f3b562}",
    ".inst-piano .inst-wk.is-pressed,.inst-piano .inst-wk.active,.inst-piano .inst-wk.pressed{background:linear-gradient(180deg,#ffe2ad 0%,#f39c3d 100%);border:2.5px solid #c23b22;border-bottom-width:2px;box-shadow:inset 0 4px 8px rgba(70,20,8,.28);color:#2a1206;transform:translateY(2px);z-index:2}",
    ".inst-piano .inst-wk.is-pressed .k-note,.inst-piano .inst-wk.is-pressed .k-deg{opacity:1;color:#2a1206}",
    ".inst-piano .inst-bk.is-pressed,.inst-piano .inst-bk.active,.inst-piano .inst-bk.pressed{background:linear-gradient(180deg,#e86a38 0%,#b53518 90%);border:2px solid #ffd894;border-bottom-width:2px;box-shadow:inset 0 3px 6px rgba(40,10,4,.35);color:#fffaf0;transform:translateY(2px);z-index:4}",
    ".inst-piano .inst-bk.is-pressed .k-note,.inst-piano .inst-bk.is-pressed .k-deg{opacity:1;color:#fffaf0}",
    ".inst-piano .pk.is-oct-wrap{box-shadow:inset 0 0 0 2px #ffd894,inset 0 4px 8px rgba(70,20,8,.28)}",
    ".inst-piano .pk:focus-visible{box-shadow:inset 0 0 0 2px var(--accent)}",
    ".inst-guitar{width:100%;overflow-x:auto;border-radius:8px;border:1px solid var(--line);background:var(--panel2);padding:6px 4px}",
    ".inst-guitar svg{display:block;width:100%;height:auto;min-width:620px;user-select:none;touch-action:none}",
    ".inst-guitar .gf-note{cursor:pointer;outline:none}",
    ".inst-guitar .gf-note .gf-dot{transition:fill .1s,stroke .1s,opacity .1s}",
    ".inst-guitar .gf-note.out .gf-dot{opacity:0}",
    ".inst-guitar .gf-note.out:hover .gf-dot,.inst-guitar .gf-note.out.hl .gf-dot,.inst-guitar .gf-note.out.active .gf-dot,.inst-guitar .gf-note.out.is-pressed .gf-dot{opacity:.85}",
    ".inst-guitar .gf-note.hl .gf-dot,.inst-guitar .gf-note.active .gf-dot,.inst-guitar .gf-note.pressed .gf-dot,.inst-guitar .gf-note.is-pressed .gf-dot{fill:#e86a38;stroke:#ffd894;stroke-width:2.4}",
    ".inst-guitar .gf-note.hl .gf-txt,.inst-guitar .gf-note.active .gf-txt,.inst-guitar .gf-note.pressed .gf-txt,.inst-guitar .gf-note.is-pressed .gf-txt{fill:#fffaf0}",
    ".inst-guitar .gf-note:focus-visible .gf-dot{stroke:var(--accent);stroke-width:2.5}",
    ".inst-strip .cell.char{border-color:var(--warm)}",
    ".inst-strip .cell.chord{box-shadow:inset 0 0 0 1.5px var(--accent)}",
    ".inst-strip .cell.hl,.inst-strip .cell.active,.inst-strip .cell.pressed,.inst-strip .cell.is-pressed{background:linear-gradient(180deg,#ffe2ad 0%,#f39c3d 100%);border-color:#c23b22;color:#2a1206;transform:translateY(-2px);opacity:1}",
    ".inst-strip .cell.hl .deg,.inst-strip .cell.hl .nm,.inst-strip .cell.active .deg,.inst-strip .cell.active .nm,.inst-strip .cell.is-pressed .deg,.inst-strip .cell.is-pressed .nm{color:#2a1206}",
  ].join("\n");
  document.head.appendChild(style);
}

function _renderPianoMarkup(model, opts){
  const keys = buildPianoLayout(opts.startMidi, opts.endMidi);
  const whites = [];
  const blacks = [];

  for(const k of keys){
    const info = model.pcInfo.get(k.pc);
    const inS = !!info;
    const isTonic = !!(info && info.isTonic);
    const isChar = !!(info && info.isChar);
    const isDom = !!(info && info.isDom);
    const isSub = !!(info && info.isSub);
    const isChord = model.chordPcSet.has(k.pc);
    const chordRole = model.chordRoleMap.get(k.pc) || "";
    const isActive = model.activeMidiSet.has(k.midi);
    const nm = inS ? info.name : _fallbackChromName(k.pc);
    const dispNm = k.pc === 0 ? `${nm}${k.oct}` : nm;
    const deg = inS ? info.roman : "";
    const hz = _instFreq(k.midi + model.octShift, model.tonic.pc, model.a4, model.tuning);

    const cls = [
      "pk",
      k.isBlack ? "inst-bk black" : "inst-wk white",
      inS ? "in" : "out",
      isTonic ? "tonic" : "",
      isChar ? "char" : "",
      isDom ? "fn-dom" : "",
      isSub ? "fn-sub" : "",
      isChord ? "chord" : "",
      isActive ? "active is-pressed" : "",
    ].filter(Boolean).join(" ");

    const badges = [];
    if(inS && info.roleLabel){
      const bCls = info.roleKind === "tonic"
        ? "k-badge k-badge-tonic pk-badge"
        : (info.roleKind === "char"
          ? "k-badge k-badge-char pk-char-dot"
          : (info.roleKind === "dom" ? "k-badge k-badge-dom" : "k-badge k-badge-sub"));
      badges.push(`<span class="${bCls}">${_instEscape(info.roleLabel)}</span>`);
    }
    if(chordRole){
      badges.push(`<span class="k-badge k-badge-chord">${_instEscape(chordRole)}</span>`);
    }

    const aria = `${nm}${k.oct}`
      + (isTonic ? " 主音" : "")
      + (isChar ? " 特征音" : "")
      + (isDom ? " 属音" : "")
      + (isSub ? " 下属音" : "")
      + (chordRole ? ` 和弦${chordRole}` : "")
      + (inS ? ` ${deg}` : " 调外音");
    const style = `left:${k.leftPct.toFixed(4)}%;width:${k.widthPct.toFixed(4)}%`;
    const inner = [
      badges.length ? `<span class="k-badges">${badges.join("")}</span>` : "",
      inS ? `<span class="k-deg">${_instEscape(deg)}</span>` : "",
      `<span class="k-note">${_instEscape(dispNm)}</span>`,
      inS ? '<span class="k-bar" aria-hidden="true"></span>' : "",
    ].join("");

    const html = `<div class="${cls}" style="${style}" tabindex="0" role="button" data-midi="${k.midi}" data-pc="${k.pc}" data-key-type="${k.isBlack ? "black" : "white"}" aria-label="${_instEscape(aria)}" title="${_instEscape(nm + k.oct)} · ${hz.toFixed(2)} Hz">${inner}</div>`;
    if(k.isBlack) blacks.push(html);
    else whites.push(html);
  }

  return `<div class="inst-piano" role="group" aria-label="交互式钢琴键盘"><div class="inst-felt" aria-hidden="true"></div>${whites.join("")}${blacks.join("")}</div>`;
}

function _renderGuitarMarkup(model, opts){
  const frets = isFinite(Number(opts.frets)) ? Math.round(Number(opts.frets)) : GUITAR_FRET_COUNT;
  const matrix = buildGuitarMatrix(opts.tuning, frets);
  const padL = 50;
  const padR = 16;
  const padT = 20;
  const padB = 28;
  const fretW = 52;
  const strGap = 26;
  const strCount = matrix.length;
  const W = padL + frets * fretW + padR;
  const H = padT + (strCount - 1) * strGap + padB;
  const boardTop = padT - 10;
  const boardBot = padT + (strCount - 1) * strGap + 10;
  const nutX = padL;

  const parts = [];
  parts.push(`<rect x="${nutX}" y="${boardTop}" width="${frets * fretW}" height="${boardBot - boardTop}" rx="4" fill="var(--panel)" stroke="var(--line)" stroke-width="1"/>`);

  for(const f of GUITAR_INLAY_FRETS){
    if(f > frets) continue;
    const cx = nutX + (f - 0.5) * fretW;
    if(f === 12){
      const y1 = padT + 1.5 * strGap;
      const y2 = padT + 3.5 * strGap;
      parts.push(`<circle class="gf-inlay" cx="${cx}" cy="${y1}" r="4.2" fill="var(--dim2)" opacity="0.32"/>`);
      parts.push(`<circle class="gf-inlay" cx="${cx}" cy="${y2}" r="4.2" fill="var(--dim2)" opacity="0.32"/>`);
    } else {
      const cy = padT + 2.5 * strGap;
      parts.push(`<circle class="gf-inlay" cx="${cx}" cy="${cy}" r="4.2" fill="var(--dim2)" opacity="0.32"/>`);
    }
    parts.push(`<text x="${cx}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--dim2)" font-family="ui-monospace,Consolas,monospace">${f}</text>`);
  }

  for(let f = 1; f <= frets; f++){
    const x = nutX + f * fretW;
    parts.push(`<line x1="${x}" y1="${boardTop}" x2="${x}" y2="${boardBot}" stroke="var(--line)" stroke-width="1.2"/>`);
  }

  parts.push(`<rect class="gf-nut" x="${nutX - 3}" y="${boardTop}" width="5" height="${boardBot - boardTop}" rx="1.5" fill="var(--dim)"/>`);

  for(let s = 0; s < strCount; s++){
    const y = padT + s * strGap;
    const sw = (1.0 + s * 0.28).toFixed(2);
    parts.push(`<line x1="${nutX}" y1="${y}" x2="${nutX + frets * fretW}" y2="${y}" stroke="var(--dim2)" stroke-width="${sw}" opacity="0.7"/>`);
    parts.push(`<text x="12" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--dim)">${_instEscape(matrix[s].stringName)}</text>`);
  }

  for(const row of matrix){
    const y = padT + row.stringIndex * strGap;
    for(const cell of row.frets){
      const cx = cell.fret === 0 ? nutX - 18 : nutX + (cell.fret - 0.5) * fretW;
      const info = model.pcInfo.get(cell.pc);
      const inS = !!info;
      const isTonic = !!(info && info.isTonic);
      const isChar = !!(info && info.isChar);
      const isChord = model.chordPcSet.has(cell.pc);
      const isActive = model.activeMidiSet.has(cell.midi);
      const nm = inS ? info.name : _fallbackChromName(cell.pc);
      const oct = Math.floor(cell.midi / 12) - 1;
      const hz = _instFreq(cell.midi + model.octShift, model.tonic.pc, model.a4, model.tuning);

      const cls = [
        "gf-note",
        inS ? "in" : "out",
        isTonic ? "tonic" : "",
        isChar ? "char" : "",
        isChord ? "chord" : "",
        isActive ? "active is-pressed" : "",
      ].filter(Boolean).join(" ");

      let fill = "var(--panel2)";
      let stroke = "var(--accent-line)";
      let sw = "1.4";
      let txtFill = "var(--txt)";
      if(!inS){
        fill = "var(--panel2)";
        stroke = "var(--dim2)";
        sw = "1";
        txtFill = "var(--dim)";
      } else if(isTonic){
        fill = "var(--accent)";
        stroke = "var(--accent)";
        sw = "2";
        txtFill = "var(--bg)";
      } else if(isChar){
        fill = "var(--panel2)";
        stroke = "var(--warm)";
        sw = "2.2";
        txtFill = "var(--warm)";
      } else if(isChord){
        fill = "var(--accent-soft)";
        stroke = "var(--accent)";
        sw = "2";
        txtFill = "var(--accent)";
      }

      const aria = `${row.stringName}弦 ${cell.fret}品 ${nm}${oct}` + (isTonic ? " 主音" : "") + (isChar ? " 特征音" : "");
      const r = isTonic ? 10.5 : (inS ? 9.5 : 8.5);
      const chordRing = (isChord && inS)
        ? `<circle class="gf-chord-ring" cx="${cx}" cy="${y}" r="${r + 2.4}" fill="none" stroke="var(--accent)" stroke-width="1.2" opacity="0.8"/>`
        : "";
      const charRing = (isChar && isTonic)
        ? `<circle class="gf-char-ring" cx="${cx}" cy="${y}" r="${r + 2.6}" fill="none" stroke="var(--warm)" stroke-width="1.5"/>`
        : "";

      parts.push(
        `<g class="${cls}" tabindex="0" role="button" data-midi="${cell.midi}" data-pc="${cell.pc}" data-string="${row.stringIndex}" data-fret="${cell.fret}" aria-label="${_instEscape(aria)}">`
        + `<title>${_instEscape(row.stringName)}弦 ${cell.fret}品 · ${_instEscape(nm)}${oct} · ${hz.toFixed(2)} Hz</title>`
        + `<circle class="gf-hit" cx="${cx}" cy="${y}" r="12" fill="transparent"/>`
        + chordRing
        + charRing
        + `<circle class="gf-dot" cx="${cx}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
        + (inS ? `<text class="gf-txt" x="${cx}" y="${y + 3.4}" text-anchor="middle" font-size="8.8" font-weight="${isTonic ? "700" : "600"}" fill="${txtFill}" pointer-events="none">${_instEscape(nm)}</text>` : "")
        + `</g>`
      );
    }
  }

  return `<div class="inst-guitar"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="6 弦 15 品吉他指板">${parts.join("")}</svg></div>`;
}

function _renderStripMarkup(model){
  const cells = [];
  for(let i = 0; i <= 12; i++){
    const pc = (model.tonic.pc + i) % 12;
    const rel = i === 12 ? 0 : i;
    const degIdx = model.pcs.indexOf(rel);
    const inS = degIdx >= 0;
    const info = inS ? model.pcInfo.get(pc) : null;
    const deg = inS ? (i === 12 ? model.sp[degIdx].roman + "′" : model.sp[degIdx].roman) : "·";
    const nm = inS ? model.sp[degIdx].name : _fallbackChromName(pc);
    const isTonic = i === 0 || i === 12;
    const isBlack = PIANO_BLACK_PCS.indexOf(pc) >= 0;
    const isChar = !!(info && info.isChar);
    const isChord = model.chordPcSet.has(pc);
    const midi = 48 + model.tonic.pc + i;
    const isActive = model.activeMidiSet.has(midi);
    const hz = _instFreq(midi + model.octShift, model.tonic.pc, model.a4, model.tuning);

    const cls = [
      "cell",
      inS ? "in" : "",
      isTonic ? "tonic" : "",
      isBlack ? "black" : "",
      isChar ? "char" : "",
      isChord ? "chord" : "",
      isActive ? "active is-pressed" : "",
    ].filter(Boolean).join(" ");

    cells.push(
      `<div class="${cls}" tabindex="0" role="button" data-midi="${midi}" data-pc="${pc}" title="${_instEscape(nm)} · ${hz.toFixed(2)} Hz">`
      + `<div class="deg">${_instEscape(deg)}</div>`
      + `<div class="nm">${_instEscape(nm)}</div>`
      + `<div class="tick"></div></div>`
    );
  }
  return `<div class="strip inst-strip" role="group" aria-label="半音音级条">${cells.join("")}</div>`;
}

function _chromNameForPref(pc, flat){
  const idx = _normPc(pc);
  if(flat){
    if(typeof CHROM_FLAT !== "undefined" && CHROM_FLAT[idx]) return CHROM_FLAT[idx];
    return ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"][idx] || "C";
  }
  if(typeof CHROM_SHARP !== "undefined" && CHROM_SHARP[idx]) return CHROM_SHARP[idx];
  return ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"][idx] || "C";
}

/* 格式化实时弹奏胶囊文案（单音显示真实八度音名+级数属性，多音调用 identifyChord） */
function _formatLivePillText(midis, model){
  if(!midis || !midis.length) return "";
  const sorted = midis.slice().sort((a, b) => a - b);
  const flat = (typeof state !== "undefined" && state && state.accPref) ? state.accPref !== "sharp" : true;
  const noteLabel = m => {
    const pc = _normPc(m);
    const oct = Math.floor(m / 12) - 1;
    const info = model && model.pcInfo ? model.pcInfo.get(pc) : null;
    const nm = info ? info.name : _chromNameForPref(pc, flat);
    return nm + oct;
  };
  if(sorted.length === 1){
    const m = sorted[0];
    const pc = _normPc(m);
    const info = model && model.pcInfo ? model.pcInfo.get(pc) : null;
    const nmOct = noteLabel(m);
    if(!info) return `正在发声：${nmOct}（调外音）`;
    let attr = "";
    if(info.isTonic) attr = "（主音）";
    else if(info.isChar) attr = "（特征音）";
    else if(info.isDom) attr = "（属音）";
    else if(info.isSub) attr = "（下属音）";
    return `正在发声：${nmOct} · ${info.roman}${attr}`;
  }
  const names = sorted.map(noteLabel).join(" ");
  if(typeof identifyChord === "function"){
    try{
      const tpc = model && model.tonic ? model.tonic.pc : 0;
      const id = identifyChord(sorted, tpc, { flat });
      if(id && id.symbol){
        let fnPart = "";
        if(typeof analyzeChordFunction === "function"){
          try{
            const keyMode = (typeof state !== "undefined" && state && state.funcKeyMode === "minor") ? "minor" : "major";
            const notation = (typeof state !== "undefined" && state && state.funcNotation === "roman") ? "roman" : "tsd";
            const fnRes = analyzeChordFunction({ id, pcs: sorted.map(_normPc) }, tpc, { keyMode, notation, accPref: flat ? "flat" : "sharp" });
            if(fnRes && fnRes.primary){
              fnPart = typeof formatHarmonyFuncShort === "function"
                ? formatHarmonyFuncShort(fnRes, notation)
                : (fnRes.primary.display || "");
            }
          }catch(_){}
        }
        const degPart = fnPart || id.degrees || "";
        return degPart ? `实时和弦：${id.symbol} · ${degPart}` : `实时和弦：${id.symbol}`;
      }
    }catch(_){}
  }
  return sorted.length > 4 ? `正在发声：${sorted.length} 音集群` : `正在发声：${names}`;
}

function _updateLivePill(midis, model, opts){
  const o = opts || {};
  const pill = o.livePillEl
    || (typeof document !== "undefined" ? document.getElementById("instLivePill") : null);
  const text = _formatLivePillText(midis, model);
  if(!pill) return text;

  if(_livePillTimer && typeof clearTimeout === "function"){
    clearTimeout(_livePillTimer);
    _livePillTimer = 0;
  }
  if(pill.dataset && pill.dataset.defaultText == null){
    pill.dataset.defaultText = pill.textContent || "";
  }
  if(text){
    pill.textContent = text;
    pill.title = text;
    if(pill.classList) pill.classList.add("is-live");
    return text;
  }
  const restore = () => {
    _livePillTimer = 0;
    if(pill.classList) pill.classList.remove("is-live");
    if(pill.dataset && pill.dataset.defaultText != null){
      pill.textContent = pill.dataset.defaultText;
      pill.title = pill.dataset.defaultText;
    }
  };
  if(o.immediate || typeof setTimeout !== "function") restore();
  else _livePillTimer = setTimeout(restore, 900);
  return text;
}

/* 实时同步外接 MIDI / 鼠标按下的活跃音高（支持 piano / guitar / strip 与跨八度折返点亮） */
function setInstrumentLiveMidis(container, midis, opts){
  const o = opts || {};
  const list = Array.isArray(midis)
    ? midis.map(Number).filter(isFinite).map(n => Math.round(n))
    : (midis && typeof midis[Symbol.iterator] === "function"
      ? Array.from(midis).map(Number).filter(isFinite).map(n => Math.round(n))
      : []);

  const targets = [];
  if(container){
    const box = _resolveContainer(container);
    if(box) targets.push(box);
  } else {
    _mountedInstruments.forEach(box => {
      if(typeof document !== "undefined" && box && box.isConnected === false){
        _mountedInstruments.delete(box);
        return;
      }
      targets.push(box);
    });
  }

  let exactMatched = 0;
  let wrappedMatched = 0;
  let activeModel = _lastInstrumentCtx ? _lastInstrumentCtx.model : null;

  for(const box of targets){
    if(!box || typeof box.querySelectorAll !== "function") continue;
    const ctx = (_containerCtx && _containerCtx.get(box)) || _lastInstrumentCtx;
    if(ctx && ctx.model) activeModel = ctx.model;

    // 清除旧按下态
    box.querySelectorAll("[data-midi]").forEach(el => {
      if(el.classList){
        el.classList.remove("is-pressed");
        el.classList.remove("is-oct-wrap");
      }
    });

    for(const m of list){
      const exact = box.querySelectorAll(`[data-midi="${m}"]`);
      if(exact && exact.length){
        exact.forEach(el => {
          if(el.classList) el.classList.add("is-pressed");
          exactMatched++;
        });
      } else {
        // 超出当前可见八度时折返点亮同音高类琴键，确保任意八度 MIDI 弹奏都有醒目反馈
        const pc = _normPc(m);
        const wrapped = box.querySelectorAll(`[data-pc="${pc}"]`);
        wrapped.forEach(el => {
          if(el.classList){
            el.classList.add("is-pressed");
            el.classList.add("is-oct-wrap");
          }
          wrappedMatched++;
        });
      }
    }
  }

  const pillText = _updateLivePill(list, activeModel, o);
  return { exactMatched, wrappedMatched, pillText };
}

/* 高亮指定容器内的所有匹配 MIDI 节点；midi == null 且 !on 时清除全部高亮 */
function highlightInstrumentMidi(container, midi, on){
  const box = _resolveContainer(container);
  if(!box || typeof box.querySelectorAll !== "function") return 0;
  const flag = !!on;
  if(midi == null && !flag){
    const all = box.querySelectorAll(".hl");
    all.forEach(el => {
      if(el.classList) el.classList.remove("hl");
      if(el.removeAttribute) el.removeAttribute("data-hl");
    });
    return all.length;
  }
  const m = Math.round(Number(midi));
  if(!isFinite(m)) return 0;
  const targets = box.querySelectorAll(`[data-midi="${m}"]`);
  targets.forEach(el => {
    if(el.classList) el.classList.toggle("hl", flag);
    if(flag){
      if(el.setAttribute) el.setAttribute("data-hl", "1");
    } else {
      if(el.removeAttribute) el.removeAttribute("data-hl");
    }
  });
  return targets.length;
}

/* 跨容器便捷高亮（对齐冻结契约 highlightMidi(midi, on)） */
function highlightMidi(midi, on){
  let total = 0;
  _mountedInstruments.forEach(box => {
    if(typeof document !== "undefined" && box && box.isConnected === false){
      _mountedInstruments.delete(box);
      return;
    }
    total += highlightInstrumentMidi(box, midi, on);
  });
  return total;
}

/* 乐器悬停 -> 五线谱 #staff 高亮同步 */
function _syncStaffFromInstrument(staffEl, midi, on, model){
  if(!staffEl || typeof staffEl.querySelectorAll !== "function") return 0;
  const flag = !!on;
  const m = Math.round(Number(midi));
  if(!isFinite(m)) return 0;

  const exact = staffEl.querySelectorAll(`[data-midi="${m}"]`);
  if(exact && exact.length){
    exact.forEach(el => el.classList && el.classList.toggle("hl", flag));
    return exact.length;
  }

  if(!model || !model.pcs) return 0;
  const pc = _normPc(m);
  const info = model.pcInfo.get(pc);
  if(!info) return 0;

  const gis = [];
  if(info.degIdx === 0){
    const hiTonic = 60 + model.tonic.pc + 12;
    if(m >= hiTonic) gis.push(model.pcs.length);
    else gis.push(0);
  } else {
    gis.push(info.degIdx);
  }

  let matched = 0;
  gis.forEach(gi => {
    const nodes = staffEl.querySelectorAll(`.ch[data-gi="${gi}"]`);
    nodes.forEach(el => {
      if(el.classList) el.classList.toggle("hl", flag);
      matched++;
    });
  });
  return matched;
}

/* 五线谱 #staff 悬停 -> 乐器双向高亮桥接 */
function bindStaffInstrumentBridge(staffEl, container){
  const svg = _resolveContainer(staffEl)
    || (typeof document !== "undefined" ? document.getElementById("staff") : null);
  if(!svg || !svg.addEventListener) return false;
  if(svg.dataset && svg.dataset.instBridgeWired) return true;
  if(svg.dataset) svg.dataset.instBridgeWired = "1";

  const resolveMidisForGroup = ch => {
    if(!ch) return [];
    if(ch.dataset && ch.dataset.midi != null && ch.dataset.midi !== ""){
      const m = Number(ch.dataset.midi);
      return isFinite(m) ? [Math.round(m)] : [];
    }
    const gi = ch.dataset ? parseInt(ch.dataset.gi, 10) : NaN;
    const ctx = (container && _containerCtx && _containerCtx.get(container)) || _lastInstrumentCtx;
    if(!isFinite(gi) || !ctx || !ctx.model) return [];
    const mdl = ctx.model;
    const base = 60 + mdl.tonic.pc;
    if(gi === mdl.pcs.length){
      return [base + 12, 48 + mdl.tonic.pc + 12];
    }
    if(gi >= 0 && gi < mdl.pcs.length){
      const m = base + mdl.pcs[gi];
      return [m, 48 + mdl.tonic.pc + mdl.pcs[gi]];
    }
    return [];
  };

  const toggleFromEvent = (e, on) => {
    const target = e && e.target && typeof e.target.closest === "function"
      ? e.target.closest(".ch[data-gi], [data-midi]")
      : null;
    if(!target) return;
    const midis = resolveMidisForGroup(target);
    const seen = new Set();
    midis.forEach(m => {
      if(seen.has(m)) return;
      seen.add(m);
      if(container) highlightInstrumentMidi(container, m, on);
      else highlightMidi(m, on);
    });
  };

  svg.addEventListener("pointerover", e => toggleFromEvent(e, true));
  svg.addEventListener("pointerout", e => toggleFromEvent(e, false));
  return true;
}

function _defaultPlayMidi(midi, model){
  const playM = midi + (model ? model.octShift : 0);
  if(typeof audio === "function") audio();
  if(typeof stopVoices === "function") stopVoices();
  if(typeof tone === "function") tone(playM, 0, 0.6, 1);
}

/* 渲染可切换「钢琴键盘 / 吉他指板 / 半音条」乐器可视化组件 */
function renderInstrumentStrip(container, opts){
  const box = _resolveContainer(container);
  if(!box) return null;
  const o = opts || {};
  const mode = (o.mode === "guitar" || o.mode === "strip" || o.mode === "piano") ? o.mode : "piano";
  const model = buildInstrumentModel(o);

  _ensureInstrumentStyles();

  let html = "";
  if(mode === "guitar") html = _renderGuitarMarkup(model, o);
  else if(mode === "strip") html = _renderStripMarkup(model);
  else html = _renderPianoMarkup(model, o);

  box.innerHTML = html;
  if(box.dataset) box.dataset.instMode = mode;

  const staffEl = _resolveContainer(o.staffEl)
    || (typeof document !== "undefined" ? document.getElementById("staff") : null);

  const ctx = {
    mode,
    model,
    staffEl,
    livePillEl: o.livePillEl || null,
    onPlayMidi: typeof o.onPlayMidi === "function" ? o.onPlayMidi : null,
    onHoverMidi: typeof o.onHoverMidi === "function" ? o.onHoverMidi : null,
    gliding: false,
    lastHoverEl: null,
    heldSoundMidi: null,
  };
  if(_containerCtx) _containerCtx.set(box, ctx);
  _lastInstrumentCtx = ctx;
  _mountedInstruments.add(box);

  if(staffEl) bindStaffInstrumentBridge(staffEl, null);

  // 事件委托只绑一次，后续重绘自动读取最新的 _containerCtx
  if(!box.dataset || !box.dataset.instWired){
    if(box.dataset) box.dataset.instWired = "1";

    const getCtx = () => (_containerCtx && _containerCtx.get(box)) || ctx;
    const findKeyEl = target => (target && typeof target.closest === "function")
      ? target.closest("[data-midi]")
      : null;

    const releaseHeldSound = c => {
      if(c.heldSoundMidi != null){
        if(typeof liveNoteOff === "function"){
          try{ liveNoteOff(c.heldSoundMidi); }catch(_){}
        }
        c.heldSoundMidi = null;
      }
    };

    const triggerPlay = (el, c) => {
      const midi = Number(el.dataset.midi);
      if(!isFinite(midi)) return;
      releaseHeldSound(c);
      if(el.classList){
        el.classList.add("pressed");
        el.classList.add("is-pressed");
      }
      _updateLivePill([midi], c.model, { livePillEl: c.livePillEl });
      const meta = {
        mode: c.mode,
        pc: _normPc(midi),
        stringIndex: el.dataset.string != null ? Number(el.dataset.string) : null,
        fret: el.dataset.fret != null ? Number(el.dataset.fret) : null,
        el,
      };
      if(c.onPlayMidi){
        c.onPlayMidi(midi, meta);
      } else if(typeof liveNoteOn === "function"){
        const playM = midi + (c.model ? c.model.octShift : 0);
        c.heldSoundMidi = playM;
        try{ liveNoteOn(playM, 0.85, { source: "instrument" }); }catch(_){ _defaultPlayMidi(midi, c.model); }
      } else {
        _defaultPlayMidi(midi, c.model);
      }
    };

    const triggerHover = (el, on, c) => {
      if(!el) return;
      const midi = Number(el.dataset.midi);
      if(!isFinite(midi)) return;
      const meta = {
        mode: c.mode,
        pc: _normPc(midi),
        stringIndex: el.dataset.string != null ? Number(el.dataset.string) : null,
        fret: el.dataset.fret != null ? Number(el.dataset.fret) : null,
        el,
      };
      if(c.staffEl) _syncStaffFromInstrument(c.staffEl, midi, on, c.model);
      if(c.onHoverMidi) c.onHoverMidi(midi, on, meta);
    };

    const releaseGlide = () => {
      const c = getCtx();
      const wasGliding = c.gliding;
      c.gliding = false;
      releaseHeldSound(c);
      if(typeof box.querySelectorAll === "function"){
        box.querySelectorAll(".pressed, .is-pressed").forEach(el => {
          if(el.classList){
            el.classList.remove("pressed");
            el.classList.remove("is-pressed");
          }
        });
      }
      if(wasGliding) _updateLivePill([], c.model, { livePillEl: c.livePillEl });
    };

    box.addEventListener("pointerdown", e => {
      if(e.button != null && e.button !== 0) return;
      const el = findKeyEl(e.target);
      if(!el) return;
      const c = getCtx();
      c.gliding = true;
      triggerPlay(el, c);
    });

    box.addEventListener("pointerover", e => {
      const el = findKeyEl(e.target);
      const c = getCtx();
      if(el === c.lastHoverEl) return;
      if(c.lastHoverEl){
        if(c.lastHoverEl.classList){
          c.lastHoverEl.classList.remove("pressed");
          c.lastHoverEl.classList.remove("is-pressed");
        }
        triggerHover(c.lastHoverEl, false, c);
      }
      c.lastHoverEl = el;
      if(el){
        triggerHover(el, true, c);
        if(c.gliding) triggerPlay(el, c);
      }
    });

    box.addEventListener("pointerleave", () => {
      const c = getCtx();
      if(c.lastHoverEl){
        if(c.lastHoverEl.classList){
          c.lastHoverEl.classList.remove("pressed");
          c.lastHoverEl.classList.remove("is-pressed");
        }
        triggerHover(c.lastHoverEl, false, c);
        c.lastHoverEl = null;
      }
    });

    box.addEventListener("pointerup", releaseGlide);
    box.addEventListener("pointercancel", releaseGlide);

    if(typeof window !== "undefined" && window.addEventListener){
      window.addEventListener("pointerup", releaseGlide);
      window.addEventListener("pointercancel", releaseGlide);
    }

    box.addEventListener("keydown", e => {
      if(e.key !== "Enter" && e.key !== " ") return;
      const el = findKeyEl(e.target);
      if(!el) return;
      if(typeof e.preventDefault === "function") e.preventDefault();
      const c = getCtx();
      triggerPlay(el, c);
      if(typeof setTimeout === "function"){
        setTimeout(() => {
          releaseHeldSound(c);
          if(el.classList){
            el.classList.remove("pressed");
            el.classList.remove("is-pressed");
          }
          _updateLivePill([], c.model, { livePillEl: c.livePillEl });
        }, 220);
      }
    });
  }

  return {
    mode,
    container: box,
    model,
    highlightMidi(midi, on){ return highlightInstrumentMidi(box, midi, on); },
    setLiveMidis(midis, liveOpts){ return setInstrumentLiveMidis(box, midis, liveOpts); },
    clearHighlights(){ return highlightInstrumentMidi(box, null, false); },
    destroy(){
      _mountedInstruments.delete(box);
      if(_containerCtx) _containerCtx.delete(box);
      box.innerHTML = "";
    },
  };
}
