/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4d. 双向乐器可视化组件（钢琴键盘 / 吉他指板 / 半音条） ---------- */

const GUITAR_STANDARD_TUNING = Object.freeze([64, 59, 55, 50, 45, 40]); // e4 B3 G3 D3 A2 E2
const GUITAR_STRING_NAMES = Object.freeze(["e", "B", "G", "D", "A", "E"]);
const GUITAR_FRET_COUNT = 15;
const GUITAR_INLAY_FRETS = Object.freeze([3, 5, 7, 9, 12, 15]);
const PIANO_BLACK_PCS = Object.freeze([1, 3, 6, 8, 10]);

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
  const modeObj = o.modeObj || (typeof activeMode === "function" ? activeMode() : { id: "ionian", pcs: [0, 2, 4, 5, 7, 9, 11] });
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
    const abs = _normPc(tonicPc + pcs[i]);
    if(!pcInfo.has(abs)){
      const s = sp[i] || { name: _fallbackChromName(abs), roman: String(i + 1) };
      pcInfo.set(abs, {
        degIdx: i,
        relPc: pcs[i],
        absPc: abs,
        roman: s.roman,
        name: s.name,
        isTonic: i === 0,
        isChar: charPcSet.has(abs),
      });
    }
  }

  const chordPcSet = new Set();
  if(o.chordPcs){
    const arr = Array.isArray(o.chordPcs) ? o.chordPcs : Array.from(o.chordPcs);
    arr.forEach(v => { if(isFinite(Number(v))) chordPcSet.add(_normPc(v)); });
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
    ".inst-piano{position:relative;width:100%;height:142px;user-select:none;touch-action:none;border-radius:10px;background:var(--panel2);border:1px solid var(--line);overflow:hidden}",
    ".inst-piano .pk{position:absolute;top:0;box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;cursor:pointer;outline:none;transition:transform .08s,background-color .1s,border-color .1s,box-shadow .1s}",
    ".inst-piano .pk.white{height:100%;padding-bottom:7px;background:var(--panel);border-right:1px solid var(--line);color:var(--dim);z-index:1}",
    ".inst-piano .pk.white:last-of-type{border-right:none}",
    ".inst-piano .pk.white.in{background:var(--panel2);color:var(--txt)}",
    ".inst-piano .pk.white.chord{background:var(--accent-soft);box-shadow:inset 0 -3px 0 var(--accent)}",
    ".inst-piano .pk.white.tonic{box-shadow:inset 0 -4px 0 var(--accent)}",
    ".inst-piano .pk.black{height:61%;padding-bottom:6px;background:#161a24;border:1px solid var(--line);border-top:none;border-radius:0 0 6px 6px;color:#9aa3b5;z-index:3;box-shadow:0 3px 6px rgba(0,0,0,.35)}",
    ".inst-piano .pk.black.in{background:#242b3b;color:#eef2fa;border-color:var(--accent-line)}",
    ".inst-piano .pk.black.chord{background:#23374f;border-color:var(--accent)}",
    ".inst-piano .pk.black.tonic{border-color:var(--accent);box-shadow:0 3px 8px rgba(0,0,0,.4),inset 0 -3px 0 var(--accent)}",
    ".inst-piano .pk:hover,.inst-piano .pk.hl{transform:translateY(2px);border-color:var(--accent)}",
    ".inst-piano .pk.hl{background:var(--accent-soft);color:var(--accent)}",
    ".inst-piano .pk.black.hl{background:var(--accent);color:var(--bg)}",
    ".inst-piano .pk.active,.inst-piano .pk.pressed{transform:translateY(3px);background:var(--accent);color:var(--bg)}",
    ".inst-piano .pk:focus-visible{box-shadow:inset 0 0 0 2px var(--accent)}",
    ".inst-piano .pk-badge{font-size:9px;font-weight:700;line-height:1;padding:2px 4px;border-radius:4px;background:var(--accent);color:var(--bg);margin-bottom:3px}",
    ".inst-piano .pk-char-dot{width:6px;height:6px;border-radius:999px;background:var(--warm);margin-bottom:3px;box-shadow:0 0 0 1px rgba(0,0,0,.25)}",
    ".inst-piano .pk-chord-dot{width:5px;height:5px;border-radius:999px;border:1.5px solid var(--accent);margin-bottom:2px}",
    ".inst-piano .pk-deg{font-size:9.5px;font-weight:700;color:var(--accent);line-height:1.1}",
    ".inst-piano .pk.active .pk-deg,.inst-piano .pk.pressed .pk-deg{color:var(--bg)}",
    ".inst-piano .pk-nm{font-size:10.5px;font-weight:600;line-height:1.15;font-variant-numeric:tabular-nums}",
    ".inst-piano .pk.black .pk-nm{font-size:9.5px}",
    ".inst-piano .pk:not(.in) .pk-nm{opacity:.42}",
    ".inst-guitar{width:100%;overflow-x:auto;border-radius:10px;border:1px solid var(--line);background:var(--panel2);padding:6px 4px}",
    ".inst-guitar svg{display:block;width:100%;height:auto;min-width:620px;user-select:none;touch-action:none}",
    ".inst-guitar .gf-note{cursor:pointer;outline:none}",
    ".inst-guitar .gf-note .gf-dot{transition:r .08s,fill .1s,stroke .1s,opacity .1s}",
    ".inst-guitar .gf-note.out .gf-dot{opacity:0}",
    ".inst-guitar .gf-note.out:hover .gf-dot,.inst-guitar .gf-note.out.hl .gf-dot,.inst-guitar .gf-note.out.active .gf-dot{opacity:.55}",
    ".inst-guitar .gf-note.hl .gf-dot,.inst-guitar .gf-note.active .gf-dot,.inst-guitar .gf-note.pressed .gf-dot{fill:var(--accent);stroke:var(--txt);stroke-width:2}",
    ".inst-guitar .gf-note.hl .gf-txt,.inst-guitar .gf-note.active .gf-txt,.inst-guitar .gf-note.pressed .gf-txt{fill:var(--bg)}",
    ".inst-guitar .gf-note:focus-visible .gf-dot{stroke:var(--accent);stroke-width:2.5}",
    ".inst-strip .cell.char{border-color:var(--warm)}",
    ".inst-strip .cell.chord{box-shadow:inset 0 0 0 1.5px var(--accent)}",
    ".inst-strip .cell.hl,.inst-strip .cell.active,.inst-strip .cell.pressed{background:var(--accent);border-color:var(--accent);color:var(--bg);transform:translateY(-2px)}",
    ".inst-strip .cell.hl .deg,.inst-strip .cell.hl .nm,.inst-strip .cell.active .deg,.inst-strip .cell.active .nm{color:var(--bg)}",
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
    const isChord = model.chordPcSet.has(k.pc);
    const isActive = model.activeMidiSet.has(k.midi);
    const nm = inS ? info.name : _fallbackChromName(k.pc);
    const dispNm = k.pc === 0 ? `${nm}${k.oct}` : nm;
    const deg = inS ? info.roman : "";
    const hz = _instFreq(k.midi + model.octShift, model.tonic.pc, model.a4, model.tuning);

    const cls = [
      "pk",
      k.isBlack ? "black" : "white",
      inS ? "in" : "",
      isTonic ? "tonic" : "",
      isChar ? "char" : "",
      isChord ? "chord" : "",
      isActive ? "active" : "",
    ].filter(Boolean).join(" ");

    const aria = `${nm}${k.oct}` + (isTonic ? " 主音" : "") + (isChar ? " 特征音" : "") + (inS ? ` ${deg}` : " 调外音");
    const style = `left:${k.leftPct.toFixed(4)}%;width:${k.widthPct.toFixed(4)}%`;
    const inner = [
      isTonic ? '<span class="pk-badge">主</span>' : "",
      isChar ? '<span class="pk-char-dot" title="特征音"></span>' : "",
      isChord && !isTonic ? '<span class="pk-chord-dot" title="和弦音"></span>' : "",
      inS && !k.isBlack ? `<span class="pk-deg">${_instEscape(deg)}</span>` : "",
      `<span class="pk-nm">${_instEscape(dispNm)}</span>`,
    ].join("");

    const html = `<div class="${cls}" style="${style}" tabindex="0" role="button" data-midi="${k.midi}" data-pc="${k.pc}" data-key-type="${k.isBlack ? "black" : "white"}" aria-label="${_instEscape(aria)}" title="${_instEscape(nm + k.oct)} · ${hz.toFixed(2)} Hz">${inner}</div>`;
    if(k.isBlack) blacks.push(html);
    else whites.push(html);
  }

  return `<div class="inst-piano" role="group" aria-label="交互式钢琴键盘">${whites.join("")}${blacks.join("")}</div>`;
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
  // 指板底板
  parts.push(`<rect x="${nutX}" y="${boardTop}" width="${frets * fretW}" height="${boardBot - boardTop}" rx="4" fill="var(--panel)" stroke="var(--line)" stroke-width="1"/>`);

  // 品记点（3 / 5 / 7 / 9 / 12 双点 / 15）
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

  // 品丝 1..frets
  for(let f = 1; f <= frets; f++){
    const x = nutX + f * fretW;
    parts.push(`<line x1="${x}" y1="${boardTop}" x2="${x}" y2="${boardBot}" stroke="var(--line)" stroke-width="1.2"/>`);
  }

  // 琴枕（Nut）
  parts.push(`<rect class="gf-nut" x="${nutX - 3}" y="${boardTop}" width="5" height="${boardBot - boardTop}" rx="1.5" fill="var(--dim)"/>`);

  // 6 根琴弦（高音 e 在最上，低音 E 在最下）
  for(let s = 0; s < strCount; s++){
    const y = padT + s * strGap;
    const sw = (1.0 + s * 0.28).toFixed(2);
    parts.push(`<line x1="${nutX}" y1="${y}" x2="${nutX + frets * fretW}" y2="${y}" stroke="var(--dim2)" stroke-width="${sw}" opacity="0.7"/>`);
    parts.push(`<text x="12" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--dim)">${_instEscape(matrix[s].stringName)}</text>`);
  }

  // 弦 × 品交互音位节点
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
        isActive ? "active" : "",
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
      isActive ? "active" : "",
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

  // 1. 优先精确 data-midi 匹配
  const exact = staffEl.querySelectorAll(`[data-midi="${m}"]`);
  if(exact && exact.length){
    exact.forEach(el => el.classList && el.classList.toggle("hl", flag));
    return exact.length;
  }

  // 2. 否则按当前音阶的音级索引 data-gi 映射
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
    onPlayMidi: typeof o.onPlayMidi === "function" ? o.onPlayMidi : null,
    onHoverMidi: typeof o.onHoverMidi === "function" ? o.onHoverMidi : null,
    gliding: false,
    lastHoverEl: null,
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

    const triggerPlay = (el, c) => {
      const midi = Number(el.dataset.midi);
      if(!isFinite(midi)) return;
      if(el.classList) el.classList.add("pressed");
      const meta = {
        mode: c.mode,
        pc: _normPc(midi),
        stringIndex: el.dataset.string != null ? Number(el.dataset.string) : null,
        fret: el.dataset.fret != null ? Number(el.dataset.fret) : null,
        el,
      };
      if(c.onPlayMidi) c.onPlayMidi(midi, meta);
      else _defaultPlayMidi(midi, c.model);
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
      c.gliding = false;
      if(typeof box.querySelectorAll === "function"){
        box.querySelectorAll(".pressed").forEach(el => el.classList && el.classList.remove("pressed"));
      }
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
        if(c.lastHoverEl.classList) c.lastHoverEl.classList.remove("pressed");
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
        if(c.lastHoverEl.classList) c.lastHoverEl.classList.remove("pressed");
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
        setTimeout(() => { if(el.classList) el.classList.remove("pressed"); }, 160);
      }
    });
  }

  return {
    mode,
    container: box,
    model,
    highlightMidi(midi, on){ return highlightInstrumentMidi(box, midi, on); },
    clearHighlights(){ return highlightInstrumentMidi(box, null, false); },
    destroy(){
      _mountedInstruments.delete(box);
      if(_containerCtx) _containerCtx.delete(box);
      box.innerHTML = "";
    },
  };
}
