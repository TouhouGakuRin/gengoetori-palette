/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 和声功能分析纯函数引擎（大调 / 小调双体系 × TSD 斯波索宾 / 纯粹级数 Kostka+Berklee）
 * 严格纯函数：不碰 DOM、不读全局 state，所有私有常量/函数统一以 HF_ / hf 为前缀。 */

const HF_CHROM_DEFAULT = ["C","C#","D","Eb","E","F","F#","G","Ab","A","Bb","B"];
const HF_CHROM_SHARP   = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const HF_CHROM_FLAT    = ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
const HF_FLAT_TONICS   = [5, 10, 3, 8];

// 依据 quality / symbol 反推相对根音音程集合（用于仅传入 identifyChord/spellChordCollection 结果时精确还原音级集）
const HF_QUALITY_IVS = {
  "major": [0, 4, 7],
  "minor": [0, 3, 7],
  "dim": [0, 3, 6],
  "aug": [0, 4, 8],
  "sus4": [0, 5, 7],
  "sus2": [0, 2, 7],
  "major(b5)": [0, 4, 6],
  "m(#5)": [0, 3, 8],
  "dim(sus2)": [0, 2, 6],
  "5": [0, 7],
  "maj7": [0, 4, 7, 11],
  "dom7": [0, 4, 7, 10],
  "m7": [0, 3, 7, 10],
  "half-dim7": [0, 3, 6, 10],
  "m7b5": [0, 3, 6, 10],
  "dim7": [0, 3, 6, 9],
  "m(maj7)": [0, 3, 7, 11],
  "maj7(#5)": [0, 4, 8, 11],
  "dom7(#5)": [0, 4, 8, 10],
  "dom7(b5)": [0, 4, 6, 10],
  "m7(#5)": [0, 3, 8, 10],
  "7sus4": [0, 5, 7, 10],
  "7sus2": [0, 2, 7, 10],
  "maj7sus4": [0, 5, 7, 11],
  "maj7sus2": [0, 2, 7, 11],
  "dim(maj7)": [0, 3, 6, 11],
  "6": [0, 4, 7, 9],
  "m6": [0, 3, 7, 9],
  "6sus2": [0, 2, 7, 9],
  "add9": [0, 2, 4, 7],
  "m(add9)": [0, 2, 3, 7],
  "add11": [0, 4, 5, 7],
  "add#11": [0, 4, 6, 7],
  "m(add11)": [0, 3, 5, 7],
  "maj9": [0, 2, 4, 7, 11],
  "dom9": [0, 2, 4, 7, 10],
  "m9": [0, 2, 3, 7, 10],
  "dom7(b9)": [0, 1, 4, 7, 10],
  "dom7(#9)": [0, 3, 4, 7, 10],
  "maj7(#11)": [0, 4, 6, 7, 11],
  "dom7(#11)": [0, 4, 6, 7, 10],
  "dom7(b13)": [0, 4, 7, 8, 10],
  "dom7(b9#9)": [0, 1, 3, 4, 7, 10],
  "dom7(b9b13)": [0, 1, 4, 7, 8, 10],
  "dom7(b9#5)": [0, 1, 4, 8, 10],
  "dom7(#9b13)": [0, 3, 4, 7, 8, 10],
  "dom7(#9#5)": [0, 3, 4, 8, 10],
  "dom7(b9#11)": [0, 1, 4, 6, 7, 10],
  "dom7(#9#11)": [0, 3, 4, 6, 7, 10],
  "dom7(b9b5)": [0, 1, 4, 6, 10],
  "dom7(#9b5)": [0, 3, 4, 6, 10],
  "dom7alt": [0, 1, 4, 6, 8, 10],
  "6/9": [0, 2, 4, 7, 9],
  "m6/9": [0, 2, 3, 7, 9],
  "9sus4": [0, 2, 5, 7, 10],
  "11sus4": [0, 2, 5, 7, 10],
  "13sus4": [0, 2, 5, 7, 9, 10],
  "13b9sus4": [0, 1, 5, 7, 9, 10],
  "7sus4(b9)": [0, 1, 5, 7, 10],
  "maj9(#11)": [0, 2, 4, 6, 7, 11],
  "dom9(#11)": [0, 2, 4, 6, 7, 10],
  "m11": [0, 2, 3, 5, 7, 10],
  "dom11": [0, 2, 4, 5, 7, 10],
  "maj11": [0, 2, 4, 5, 7, 11],
  "dom13": [0, 2, 4, 7, 9, 10],
  "maj13": [0, 2, 4, 7, 9, 11],
  "m13": [0, 2, 3, 7, 9, 10],
  "13(omit3)": [0, 2, 7, 9, 10],
  "13(#11,omit3)": [0, 2, 6, 7, 9, 10],
  "13(b9,omit3)": [0, 1, 7, 9, 10],
  "9(omit3)": [0, 2, 7, 10],
  "7(omit3)": [0, 7, 10],
  "maj7(omit3)": [0, 7, 11],
  "maj13sus4": [0, 2, 5, 7, 9, 11],
  "maj9sus4": [0, 2, 5, 7, 11],
  "maj13(omit3)": [0, 2, 7, 9, 11],
  "maj9(omit3)": [0, 2, 7, 11],
  "maj13(#11,omit3)": [0, 2, 6, 7, 9, 11],
  "6/9(omit3)": [0, 2, 7, 9],
  "6/9(#11,omit3)": [0, 2, 6, 7, 9],
  "6(omit3)": [0, 7, 9]
};

function hfEscapeHtml(s){
  return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[c]);
}

function hfNormPc(pc){
  const n = Math.round(Number(pc));
  if(!isFinite(n)) return 0;
  return ((n % 12) + 12) % 12;
}

function hfResolveTonic(tonicPc){
  const raw = (tonicPc && typeof tonicPc === "object") ? tonicPc.pc : tonicPc;
  if(raw === undefined || raw === null || raw === "" || !isFinite(Number(raw))) return null;
  const pc = hfNormPc(raw);
  const li = (tonicPc && typeof tonicPc === "object" && isFinite(Number(tonicPc.li))) ? Number(tonicPc.li) : null;
  const acc = (tonicPc && typeof tonicPc === "object" && isFinite(Number(tonicPc.acc))) ? Number(tonicPc.acc) : null;
  return { pc, li, acc };
}

function hfTonicName(tonicInfo, accPref){
  if(tonicInfo.li !== null && tonicInfo.acc !== null && typeof noteName === "function"){
    return noteName(tonicInfo.li, tonicInfo.acc);
  }
  const tbl = accPref === "sharp"
    ? HF_CHROM_SHARP
    : (accPref === "flat"
      ? HF_CHROM_FLAT
      : (HF_FLAT_TONICS.indexOf(tonicInfo.pc) >= 0 ? HF_CHROM_FLAT : HF_CHROM_DEFAULT));
  return tbl[tonicInfo.pc];
}

function hfKeyLabel(tonicInfo, keyMode, accPref){
  const nm = hfTonicName(tonicInfo, accPref);
  return `${nm} ${keyMode === "minor" ? "小调" : "大调"}`;
}

function hfIntervalsFromMeta(quality, symbol){
  const q = String(quality || "").trim();
  const sym = String(symbol || "").trim();
  if(q === "dom7" && /\(no5\)/i.test(sym)) return [0, 4, 10];
  if(q === "maj7" && /\(no5\)/i.test(sym)) return [0, 4, 11];
  if(q === "m7" && /\(no5\)/i.test(sym)) return [0, 3, 10];
  if(HF_QUALITY_IVS[q]) return HF_QUALITY_IVS[q].slice();
  if(/\(no5\)/i.test(sym)){
    if(/maj7/i.test(sym)) return [0, 4, 11];
    if(/m7/i.test(sym)) return [0, 3, 10];
    return [0, 4, 10];
  }
  if(/7\(b5\)/i.test(sym)) return [0, 4, 6, 10];
  if(/dim7|°7/i.test(q + sym)) return [0, 3, 6, 9];
  if(/m7b5|half-dim|ø7/i.test(q + sym)) return [0, 3, 6, 10];
  if(/dim|°/i.test(q)) return [0, 3, 6];
  if(/aug|\+/i.test(q)) return [0, 4, 8];
  if(/13sus4/i.test(q + sym)) return [0, 2, 5, 7, 9, 10];
  if(/9sus4/i.test(q + sym)) return [0, 2, 5, 7, 10];
  if(/7sus4/i.test(q + sym)) return [0, 5, 7, 10];
  if(/sus4/i.test(q)) return [0, 5, 7];
  if(/sus2/i.test(q)) return [0, 2, 7];
  if(/maj7/i.test(q)) return [0, 4, 7, 11];
  if(/m7|m9|m11|m13/i.test(q)) return [0, 3, 7, 10];
  if(/minor|^m$/i.test(q)) return [0, 3, 7];
  if(/dom|7|9|11|13|alt/i.test(q)) return [0, 4, 7, 10];
  return [0, 4, 7];
}

function hfInferFromPcs(pcs, bassPc){
  if(pcs.length === 2){
    const iv = ((pcs[1] - bassPc) % 12 + 12) % 12;
    if(iv === 7) return { rootPc: bassPc, bassPc, quality: "5", symbol: HF_CHROM_DEFAULT[bassPc] + "5", inversion: 0 };
    return { rootPc: bassPc, bassPc, quality: "dyad", symbol: HF_CHROM_DEFAULT[bassPc], inversion: 0 };
  }
  const tbl = {
    "0,4,7": "major", "0,3,7": "minor", "0,3,6": "dim", "0,4,8": "aug",
    "0,5,7": "sus4", "0,2,7": "sus2", "0,4,6": "major(b5)",
    "0,4,10": "dom7", "0,4,7,11": "maj7", "0,4,7,10": "dom7",
    "0,3,7,10": "m7", "0,3,6,10": "half-dim7", "0,3,6,9": "dim7",
    "0,3,7,11": "m(maj7)", "0,4,8,10": "dom7(#5)", "0,4,6,10": "dom7(b5)",
    "0,5,7,10": "7sus4", "0,2,5,7,10": "9sus4", "0,2,5,7,9,10": "13sus4",
    "0,2,7,9,10": "13(omit3)", "0,4,7,9": "6", "0,3,7,9": "m6"
  };
  for(const r of pcs){
    const iv = pcs.map(p => ((p - r) % 12 + 12) % 12).sort((a, b) => a - b);
    const q = tbl[iv.join(",")];
    if(q){
      return { rootPc: r, bassPc, quality: q, symbol: HF_CHROM_DEFAULT[r], inversion: r === bassPc ? 0 : 1, _ivs: iv };
    }
  }
  return { rootPc: bassPc, bassPc, quality: "major", symbol: HF_CHROM_DEFAULT[bassPc], inversion: 0 };
}

function hfClassifyQuality(quality, symbol, ivs){
  const q = String(quality || "").trim();
  const sym = String(symbol || "").trim();
  const bodySym = sym.replace(/\/[A-G][#b♯♭]*$/, "").replace(/^[A-G][#b♯♭]*/, "");
  const ivSet = new Set(ivs || []);
  const isAlt = /alt/i.test(q + bodySym);
  const hasB5 = !isAlt && (/\(b5\)|7b5/i.test(q) || /\(b5\)/i.test(bodySym) || (ivSet.has(6) && ivSet.has(4) && !ivSet.has(7) && !ivSet.has(11) && !ivSet.has(9) && !ivSet.has(2)));
  const hasS5 = !isAlt && (/\(#5\)/i.test(q) || /\(#5\)/i.test(bodySym) || q === "aug");
  const isOmit3 = /omit3|no3/i.test(q + bodySym) || q === "5";
  const isSus4 = /sus4/i.test(q + bodySym);
  const isSus2 = /sus2/i.test(q + bodySym);
  const isSus = isSus4 || isSus2;

  let core = "major";
  let isSeventhPlus = false;
  let seventhKind = "none";
  let isExtended = false;
  let extLabel = "";

  if(q === "half-dim7" || q === "m7b5" || /m7b5|ø7/.test(q + bodySym)){
    core = "half-dim7";
    isSeventhPlus = true;
    seventhKind = "b7";
    extLabel = "ø7";
  } else if(q === "dim7" || /(?:^|[^-])dim7|°7/.test(q + bodySym)){
    core = "dim7";
    isSeventhPlus = true;
    seventhKind = "bb7";
    extLabel = "°7";
  } else if(q === "dim" || q === "dim(sus2)" || q === "dim(maj7)"){
    core = "dim";
    isSeventhPlus = q === "dim(maj7)";
    seventhKind = q === "dim(maj7)" ? "maj7" : "none";
    extLabel = q === "dim" ? "" : q.replace("dim", "");
    isExtended = q !== "dim";
  } else if(q === "aug"){
    core = "aug";
  } else if(q === "5"){
    core = "power";
    isExtended = true;
    extLabel = "(omit3)";
  } else if(/^m\(maj7\)/i.test(q) || /m\(maj7\)/i.test(bodySym)){
    core = "minor";
    isSeventhPlus = true;
    seventhKind = "maj7";
    extLabel = "(maj7)";
  } else if(/^(m7|m9|m11|m13|m7\(#5\))/i.test(q)){
    core = "minor";
    isSeventhPlus = true;
    seventhKind = "b7";
    if(q === "m9"){ isExtended = true; extLabel = "9"; }
    else if(q === "m11"){ isExtended = true; extLabel = "11"; }
    else if(q === "m13"){ isExtended = true; extLabel = "13"; }
    else if(q === "m7(#5)"){ isExtended = true; extLabel = "7(#5)"; }
    else extLabel = "7";
  } else if(q === "minor" || q === "m6" || q === "m6/9" || q === "m(add9)" || q === "m(add11)" || q === "m(#5)"){
    core = "minor";
    if(q === "m6"){ isExtended = true; seventhKind = "6"; extLabel = "(add6)"; }
    else if(q === "m6/9"){ isExtended = true; seventhKind = "6"; extLabel = "6/9"; }
    else if(q === "m(add9)"){ isExtended = true; extLabel = "(add9)"; }
    else if(q === "m(add11)"){ isExtended = true; extLabel = "(add11)"; }
    else if(q === "m(#5)"){ isExtended = true; extLabel = "(#5)"; }
  } else if(q === "major"){
    core = "major";
  } else if(q === "major(b5)"){
    core = "major";
    isExtended = true;
    extLabel = "(b5)";
  } else if(/maj/i.test(q) || /maj/i.test(bodySym)){
    core = "major";
    isSeventhPlus = /maj7|maj9|maj11|maj13/i.test(q + bodySym);
    seventhKind = isSeventhPlus ? "maj7" : "none";
    if(q === "maj7"){ extLabel = "maj7"; }
    else {
      isExtended = true;
      extLabel = bodySym || q;
    }
  } else if(isSus && (/7|9|11|13/.test(q + bodySym) || ivSet.has(10))){
    core = "dom_sus";
    isSeventhPlus = true;
    seventhKind = "b7";
    isExtended = true;
    extLabel = bodySym || q;
  } else if(isSus){
    core = "sus";
    isExtended = true;
    extLabel = bodySym || q;
  } else if(q === "6" || q === "6/9" || q === "6(omit3)" || q === "6/9(omit3)" || q === "6/9(#11,omit3)" || q === "add9" || q === "add11" || q === "add#11"){
    core = "major";
    isExtended = true;
    seventhKind = (q.indexOf("6") === 0) ? "6" : "none";
    extLabel = q === "6" ? "(add6)" : (q.indexOf("add") === 0 ? `(${q})` : q);
  } else if(/dom|alt|7|9|11|13|omit3/i.test(q + bodySym) || ivSet.has(10)){
    core = "dom";
    isSeventhPlus = true;
    seventhKind = ivSet.has(11) && !ivSet.has(10) ? "maj7" : "b7";
    if(q === "dom7" && !/\(no5\)/i.test(bodySym)){
      extLabel = "7";
    } else if(q === "dom7" && /\(no5\)/i.test(bodySym)){
      isExtended = true;
      extLabel = "7(no5)";
    } else {
      isExtended = true;
      extLabel = bodySym || q.replace(/^dom/, "");
    }
  }

  return {
    core,
    isSeventhPlus,
    seventhKind,
    isExtended,
    extLabel,
    isOmit3,
    isSus,
    isSus4,
    isSus2,
    hasB5,
    hasS5
  };
}

function hfExtractInput(chordOrMidis, tpc, accPref){
  if(!chordOrMidis) return null;
  const flatFlag = accPref !== "sharp";
  let midis = null;
  let rawId = null;
  let notes = null;
  let explicitPcs = null;

  if(Array.isArray(chordOrMidis)){
    const cleaned = Array.from(new Set(
      chordOrMidis.map(Number).filter(n => isFinite(n) && n >= 0 && n <= 127).map(Math.round)
    )).sort((a, b) => a - b);
    if(!cleaned.length) return null;
    midis = cleaned;
    const bassPc = hfNormPc(cleaned[0]);
    const pcs = [];
    for(const m of cleaned){
      const p = hfNormPc(m);
      if(pcs.indexOf(p) < 0) pcs.push(p);
    }
    if(pcs.length === 1) return null;
    rawId = typeof identifyChord === "function"
      ? identifyChord(cleaned, tpc, { flat: flatFlag })
      : hfInferFromPcs(pcs, bassPc);
    explicitPcs = pcs;
  } else if(typeof chordOrMidis === "object"){
    if(Array.isArray(chordOrMidis.midis)){
      return hfExtractInput(chordOrMidis.midis, tpc, accPref);
    }
    if(Array.isArray(chordOrMidis.tones)){
      const pcs = Array.from(new Set(chordOrMidis.tones.map(hfNormPc)));
      if(pcs.length < 2) return null;
      const rootPc = isFinite(Number(chordOrMidis.root)) ? hfNormPc(chordOrMidis.root) : pcs[0];
      const bassPc = isFinite(Number(chordOrMidis.bassPc)) ? hfNormPc(chordOrMidis.bassPc) : pcs[0];
      const ivs = pcs.map(p => ((p - rootPc) % 12 + 12) % 12).sort((a, b) => a - b);
      const inferred = hfInferFromPcs(pcs, bassPc);
      rawId = {
        rootPc,
        bassPc,
        quality: chordOrMidis.quality || inferred.quality,
        symbol: chordOrMidis.symbol || inferred.symbol,
        inversion: rootPc === bassPc ? 0 : 1,
        alternates: []
      };
      explicitPcs = pcs;
    } else {
      if(chordOrMidis.id && typeof chordOrMidis.id === "object"){
        rawId = chordOrMidis.id;
        notes = Array.isArray(chordOrMidis.notes) ? chordOrMidis.notes : null;
      } else {
        rawId = chordOrMidis;
      }
      if(Array.isArray(chordOrMidis.pcs)){
        explicitPcs = Array.from(new Set(chordOrMidis.pcs.map(hfNormPc)));
      }
      if(notes && notes.length && !explicitPcs){
        explicitPcs = Array.from(new Set(notes.map(n => hfNormPc(n.midi))));
      }
    }
  } else {
    return null;
  }

  if(!rawId || rawId.quality === "note") return null;
  if(String(rawId.quality || "").indexOf("dyad") === 0) return null;

  const rootPc = hfNormPc(rawId.rootPc != null ? rawId.rootPc : 0);
  const bassPc = hfNormPc(rawId.bassPc != null ? rawId.bassPc : rootPc);
  const quality = String(rawId.quality || "major");
  const symbol = String(rawId.symbol || "");
  const ivs = Array.isArray(rawId._ivs) ? rawId._ivs : hfIntervalsFromMeta(quality, symbol);
  const pcs = explicitPcs && explicitPcs.length ? explicitPcs : ivs.map(iv => (rootPc + iv) % 12);
  if(pcs.length < 2) return null;
  if(pcs.length === 2 && quality !== "5") return null;

  const pcSetRel = new Set(pcs.map(p => ((p - tpc) % 12 + 12) % 12));
  const rootRel = ((rootPc - tpc) % 12 + 12) % 12;
  const bassRel = ((bassPc - tpc) % 12 + 12) % 12;
  const coreInfo = hfClassifyQuality(quality, symbol, ivs);

  // 检测谱面是否明确拼出 #2（用于大调 Sw+6 等音提示）
  let hasSharp2Spelling = false;
  if(notes && notes.length){
    for(const n of notes){
      if(hfNormPc(n.midi) === (tpc + 3) % 12 && n.nacc > 0){
        hasSharp2Spelling = true;
      }
    }
  } else if(/D#|E#|G#|A#|C#|B#|F##|C##|G##/i.test(symbol)){
    // 若用户直接传入带升号根音或 #9 的符号，仅作弱辅助；此处保持保守
    const sharp2Name = HF_CHROM_SHARP[(tpc + 3) % 12];
    if(symbol.indexOf(sharp2Name) >= 0) hasSharp2Spelling = true;
  }

  return {
    midis,
    rawId,
    notes,
    pcs,
    pcSetRel,
    rootPc,
    bassPc,
    rootRel,
    bassRel,
    quality,
    symbol,
    ivs,
    coreInfo,
    hasSharp2Spelling,
    alternates: Array.isArray(rawId.alternates) ? rawId.alternates : []
  };
}

function hfInvFig(coreInfo, rootPc, bassPc, ivs){
  if(bassPc === rootPc) return "";
  const off = ((bassPc - rootPc) % 12 + 12) % 12;
  const ivSet = new Set(Array.isArray(ivs) ? ivs : []);
  if(!ivSet.has(off)) return "";

  if(coreInfo.isSeventhPlus){
    if(coreInfo.isSus){
      if((off === 5 && ivSet.has(5)) || (off === 2 && ivSet.has(2) && !ivSet.has(5))) return "6/5";
    } else if((off === 3 && ivSet.has(3)) || (off === 4 && ivSet.has(4))){
      return "6/5";
    }
    if((off === 7 && ivSet.has(7)) || (off === 6 && ivSet.has(6) && !ivSet.has(7)) || (off === 8 && ivSet.has(8) && !ivSet.has(7))){
      return "4/3";
    }
    if((off === 9 && coreInfo.core === "dim7") || off === 10 || off === 11) return "2";
    return "";
  }

  if(coreInfo.isSus){
    if((off === 5 && ivSet.has(5)) || (off === 2 && ivSet.has(2) && !ivSet.has(5))) return "6";
  } else if((off === 3 && ivSet.has(3)) || (off === 4 && ivSet.has(4))){
    return "6";
  }
  if((off === 7 && ivSet.has(7)) || (off === 6 && ivSet.has(6) && !ivSet.has(7)) || (off === 8 && ivSet.has(8) && !ivSet.has(7))){
    return "6/4";
  }
  return "";
}

function hfAccToHtml(s){
  return hfEscapeHtml(s).replace(/b/g, "♭").replace(/#/g, "♯");
}

function hfFigHtml(fig){
  if(!fig) return "";
  if(fig === "6/4") return '<span class="hf-fig"><sup>6</sup><sub>4</sub></span>';
  if(fig === "6/5") return '<span class="hf-fig"><sup>6</sup><sub>5</sub></span>';
  if(fig === "4/3") return '<span class="hf-fig"><sup>4</sup><sub>3</sub></span>';
  if(fig === "6" || fig === "2") return `<sub>${hfEscapeHtml(fig)}</sub>`;
  return `<sup>${hfAccToHtml(fig)}</sup>`;
}

function hfRenderPart(spec){
  const acc = spec.acc || "";
  const lsub = spec.leftSub || "";
  const base = spec.base || "";
  const qual = spec.qual || "";
  const ext = spec.ext || "";
  const fig = spec.fig || "";
  const target = spec.target || "";
  const parens = !!spec.parens;

  // 决定后缀组合：纯七和弦转位时，6/5、4/3、2 替代 7；高叠/挂留/加音时保留核心并附转位括号
  let midText = "";
  let midHtml = "";
  if(!ext && !qual){
    midText = fig;
    midHtml = hfFigHtml(fig);
  } else if(!fig){
    midText = qual + ext;
    midHtml = (qual ? hfEscapeHtml(qual) : "") + (ext ? `<sup>${hfAccToHtml(ext)}</sup>` : "");
  } else if(ext === "7" && !qual){
    midText = fig;
    midHtml = hfFigHtml(fig);
  } else if((ext === "°7" || ext === "ø7") && !qual){
    const mark = ext[0];
    midText = mark + fig;
    midHtml = `${hfEscapeHtml(mark)}${hfFigHtml(fig)}`;
  } else if(ext === "maj7" && !qual){
    midText = "maj" + fig;
    midHtml = `<sup>maj</sup>${hfFigHtml(fig)}`;
  } else if(ext === "(maj7)" && !qual){
    midText = `(maj${fig})`;
    midHtml = `<sup>(maj</sup>${hfFigHtml(fig)}<sup>)</sup>`;
  } else if(qual === "+" && !ext){
    midText = "+" + fig;
    midHtml = `<sup>+</sup>${hfFigHtml(fig)}`;
  } else if(qual === "°" && !ext){
    midText = "°" + fig;
    midHtml = `°${hfFigHtml(fig)}`;
  } else {
    midText = qual + ext + (fig ? `(${fig})` : "");
    midHtml = (qual ? hfEscapeHtml(qual) : "")
      + (ext ? `<sup>${hfAccToHtml(ext)}</sup>` : "")
      + (fig ? `(${hfFigHtml(fig)})` : "");
  }

  const plain = (parens ? "(" : "")
    + lsub + acc + base + midText
    + (target ? "/" + target : "")
    + (parens ? ")" : "");

  const html = (parens ? "(" : "")
    + (lsub ? `<sub class="hf-lsub">${hfAccToHtml(lsub)}</sub>` : "")
    + (acc ? `<span class="hf-acc">${hfAccToHtml(acc)}</span>` : "")
    + hfEscapeHtml(base)
    + midHtml
    + (target ? `<span class="hf-slash">/</span>${hfAccToHtml(target)}` : "")
    + (parens ? ")" : "");

  return { plain, html };
}

function hfMakeItem(opts){
  const t = hfRenderPart(opts.tsd);
  const r = hfRenderPart(opts.roman);
  const notation = opts.notation === "roman" ? "roman" : "tsd";
  return {
    tsd: t.plain,
    tsdHtml: t.html,
    roman: r.plain,
    romanHtml: r.html,
    display: notation === "roman" ? r.plain : t.plain,
    displayHtml: notation === "roman" ? r.html : t.html,
    group: opts.group,
    cnName: opts.cnName || "",
    resolveHint: opts.resolveHint || "",
    systemNote: opts.systemNote || ""
  };
}

function hfPrevIsTonic(prevChord){
  if(!prevChord || typeof prevChord !== "object") return false;
  if(prevChord.primary && prevChord.primary.group === "T") return true;
  if(prevChord.group === "T") return true;
  return false;
}

function hfPrevIsPredom(prevChord){
  if(!prevChord || typeof prevChord !== "object") return false;
  const g = (prevChord.primary && prevChord.primary.group) || prevChord.group || "";
  return g === "S" || g === "N" || g === "AUG6" || g === "DD" || g === "MI";
}

function hfSetEquals(set, arr){
  if(set.size !== arr.length) return false;
  for(const x of arr) if(!set.has(x)) return false;
  return true;
}

/* ── 1. 增六和弦（严格按相对主音音级集精确匹配，无视等音拼写与转位） ── */
function hfAnalyzeAug6(info, keyMode, notation){
  const s = info.pcSetRel;
  const isDim3rd = info.bassRel === 6;
  const invSuffix = isDim3rd ? "（减三度转位）" : "";

  if(hfSetEquals(s, [8, 0, 6])){
    const primary = hfMakeItem({
      notation,
      tsd: { leftSub: "b3", base: "DDVII", fig: "6" },
      roman: { base: "It", ext: "+6" },
      group: "AUG6",
      cnName: "意大利增六和弦" + invSuffix,
      resolveHint: "外声部反向半音扩张解决至 K6/4 或 D (V)",
      systemNote: isDim3rd
        ? "♯4̂ 置于低音构成减三度转位；斯波索宾记 ♭₃DDⅦ₆"
        : "斯波索宾记 ♭₃DDⅦ₆（省根与五音）；Kostka 线性无根音记 It+6"
    });
    return [primary];
  }

  if(hfSetEquals(s, [8, 0, 2, 6])){
    const primary = hfMakeItem({
      notation,
      tsd: { leftSub: "b5", base: "DD", fig: "4/3" },
      roman: { base: "Fr", ext: "+6" },
      group: "AUG6",
      cnName: "法国增六和弦" + invSuffix,
      resolveHint: "倾向解决至 K6/4 或 D (V)",
      systemNote: isDim3rd
        ? "♯4̂ 在低音构成减三度转位；斯波索宾记 ♭₅DD⁴₃"
        : "含双三全音，斯波索宾记 ♭₅DD⁴₃；爵士等价 Mm7(b5)"
    });
    const sec = hfMakeItem({
      notation,
      tsd: { leftSub: "b5", base: "DD", ext: "7" },
      roman: { base: "V", ext: "7(b5)", target: "V" },
      group: "DD",
      cnName: "重属降五属七和弦",
      resolveHint: "作为重属变和弦解决至 D (V)",
      systemNote: "V7(b5)/V 与 Fr+6 音级集合完全同构"
    });
    return [primary, sec];
  }

  if(hfSetEquals(s, [8, 0, 3, 6])){
    const isMajor = keyMode === "major";
    const swNote = isMajor
      ? (info.hasSharp2Spelling
        ? "已拼出 ♯2̂，即大调等音瑞士增六 Sw+6（DD倍增4/3，仅解决至 K6/4）"
        : "大调中 ♭3̂ 等音记作 ♯2̂ 即瑞士增六 Sw+6（仅解决至 K6/4）；等音即 ♭VI7")
      : "音响饱满，常经 K6/4 解决至 D (V)，或容许莫扎特平行五度直进 D";
    const primary = hfMakeItem({
      notation,
      tsd: { leftSub: "b3", base: "DDVII", fig: "6/5" },
      roman: { base: "Ger", ext: "+6" },
      group: "AUG6",
      cnName: (isMajor ? "德国增六和弦（大调等音作 Sw+6）" : "德国增六和弦") + invSuffix,
      resolveHint: isMajor ? "常解决至 K6/4（等音 Sw+6 仅可进 K6/4）或直进 D (V)" : "常经 K6/4 解决至 D (V)",
      systemNote: swNote
    });
    const secTritone = hfMakeItem({
      notation,
      tsd: { base: "subV", ext: "7", target: "D" },
      roman: { base: "subV", ext: "7", target: "V" },
      group: "CHR",
      cnName: "重属三全音替代",
      resolveHint: "低音半音下行解决至 D (V)（Lydian b7）",
      systemNote: "Berklee 记作 subV7/V（bVI7），与 Ger+6 等音双义"
    });
    const list = [primary, secTritone];
    if(isMajor && info.hasSharp2Spelling){
      list.push(hfMakeItem({
        notation,
        tsd: { base: "DD", ext: "倍增4/3" },
        roman: { base: "Sw", ext: "+6" },
        group: "AUG6",
        cnName: "瑞士增六和弦（大调等音变体）",
        resolveHint: "斯波索宾规定：仅解决至 K6/4",
        systemNote: "实传 ♯2̂ 拼写，Kostka p.384 视作 Ger+6 之大调等音记谱"
      }));
    }
    return list;
  }

  return null;
}

/* ── 2. 同音减七和弦 (ct°7) 与对称减七多义解析 ── */
function hfAnalyzeCtDim7(info, keyMode, notation, fig){
  const s = info.pcSetRel;
  if(info.coreInfo.core !== "dim7" || s.size !== 4) return null;

  // {0, 3, 6, 9}: C°7 / D#°7 / F#°7 / A°7
  if(hfSetEquals(s, [0, 3, 6, 9])){
    const ddItem = hfMakeItem({
      notation,
      tsd: { base: "DDVII", ext: "7", fig },
      roman: { base: "vii", ext: "°7", fig, target: "V" },
      group: "DD",
      cnName: "重属导减七和弦",
      resolveHint: "强烈导向 D (V) 或 K6/4",
      systemNote: keyMode === "minor" ? "小调仅用 vii°7/V（无 viiø7/V）" : "♯4̂ 作临时导音解决至 V"
    });
    const ctItem = hfMakeItem({
      notation,
      tsd: { base: keyMode === "minor" ? "t" : "T", ext: "(ct°7)", fig },
      roman: { base: "ct°7", parens: true },
      group: "CT",
      cnName: "主和弦同音减七和弦",
      resolveHint: "保持共同主音 1̂ 装饰并解决至主和弦（I / i）",
      systemNote: "Kostka Ch.26：后接 I/I6 判 (ct°7)；后接 V/I6/4 判 vii°7/V"
    });
    const secIiiItem = keyMode === "major" ? hfMakeItem({
      notation,
      tsd: { base: "DVII", ext: "7", fig, target: "DTIII" },
      roman: { base: "vii", ext: "°7", fig, target: "iii" },
      group: "SEC",
      cnName: "三级副导减七和弦",
      resolveHint: "♯2̂ 导音式解决至 DTIII (iii) 级",
      systemNote: "等音 ♯ii°7 = vii°7/iii"
    }) : null;
    const secB7Item = keyMode === "minor" ? hfMakeItem({
      notation,
      tsd: { base: "DVII", ext: "7", fig, target: "dVII" },
      roman: { base: "vii", ext: "°7", fig, target: "bVII" },
      group: "SEC",
      cnName: "自然七级副导减七和弦",
      resolveHint: "倾向解决至 dVII (bVII) 级",
      systemNote: "等音 ♯vi°7 = vii°7/bVII"
    }) : null;

    if(info.rootRel === 6){
      return secIiiItem ? [ddItem, ctItem, secIiiItem] : [ddItem, ctItem];
    }
    if(info.rootRel === 3 && secIiiItem){
      return [ctItem, secIiiItem, ddItem];
    }
    if(info.rootRel === 9 && secB7Item){
      return [ctItem, ddItem, secB7Item];
    }
    return secIiiItem ? [ctItem, ddItem, secIiiItem] : [ctItem, ddItem];
  }

  // {1, 4, 7, 10}: C#°7 / E°7 / G°7 / Bb°7
  if(hfSetEquals(s, [1, 4, 7, 10])){
    const vTarget = hfMakeItem({
      notation,
      tsd: { base: "DVII", ext: "7", fig, target: keyMode === "minor" ? "s" : "SII" },
      roman: { base: "vii", ext: "°7", fig, target: keyMode === "minor" ? "iv" : "ii" },
      group: "SEC",
      cnName: keyMode === "minor" ? "四级副导减七和弦" : "二级副导减七和弦",
      resolveHint: keyMode === "minor" ? "倾向解决至 s (iv)" : "倾向解决至 SII (ii)",
      systemNote: keyMode === "minor" ? "♯3̂ 导向小调 iv 级" : "♯1̂ 导向大调 ii 级"
    });
    const ctVItem = hfMakeItem({
      notation,
      tsd: { base: "D", ext: "(ct°7)", fig },
      roman: { base: "ct°7", parens: true },
      group: "CT",
      cnName: "属和弦同音减七和弦",
      resolveHint: "保持共同属音 5̂ 装饰解决至 D (V)",
      systemNote: "Kostka Ch.26：共同音 5̂ 修饰 V"
    });
    const ivSecItem = hfMakeItem({
      notation,
      tsd: { base: "DVII", ext: "7", fig, target: keyMode === "minor" ? "tsVI" : "S" },
      roman: { base: "vii", ext: "°7", fig, target: keyMode === "minor" ? "bVI" : "IV" },
      group: "SEC",
      cnName: keyMode === "minor" ? "降六级副导减七和弦" : "四级副导减七和弦",
      resolveHint: keyMode === "minor" ? "倾向解决至 tsVI (bVI)" : "倾向解决至 S (IV)",
      systemNote: keyMode === "minor" ? "5̂ 音上构成的减七即 vii°7/bVI" : "iii°7 = vii°7/IV"
    });

    if(keyMode === "major" && info.rootRel === 4){
      return [ivSecItem, vTarget, ctVItem];
    }
    if(keyMode === "minor" && info.rootRel === 7){
      return [ivSecItem, vTarget, ctVItem];
    }
    if(info.rootRel === 7 || info.rootRel === 10){
      return [ctVItem, vTarget, ivSecItem];
    }
    return [vTarget, ctVItem, ivSecItem];
  }

  // {2, 5, 8, 11}: B°7 / D°7 / F°7 / G#°7
  if(hfSetEquals(s, [2, 5, 8, 11])){
    const leadingItem = hfMakeItem({
      notation,
      tsd: { base: "DVII", ext: "7", fig },
      roman: { base: "vii", ext: "°7", fig },
      group: keyMode === "minor" ? "D" : "MI",
      cnName: keyMode === "minor" ? "和声小调导减七和弦" : "导减七和弦（调式交替）",
      resolveHint: keyMode === "minor" ? "7̂ 导音强烈解决至 t (i)" : "借自同主音和声小调/和声大调，解决至 T (I)",
      systemNote: "减七和弦转位可等音互换"
    });
    const secVi = keyMode === "major" ? hfMakeItem({
      notation,
      tsd: { base: "DVII", ext: "7", fig, target: "TSVI" },
      roman: { base: "vii", ext: "°7", fig, target: "vi" },
      group: "SEC",
      cnName: "六级副导减七和弦",
      resolveHint: "♯5̂ 导音解决至 TSVI (vi)",
      systemNote: "♯v°7 = vii°7/vi"
    }) : hfMakeItem({
      notation,
      tsd: { base: "DVII", ext: "7", fig, target: "dtIII" },
      roman: { base: "vii", ext: "°7", fig, target: "bIII" },
      group: "SEC",
      cnName: "三级副导减七和弦",
      resolveHint: "倾向解决至 dtIII (bIII)",
      systemNote: "ii° = vii°/III（半减七为 iiø7 = viiø7/III）"
    });

    if((keyMode === "major" && info.rootRel === 8) || (keyMode === "minor" && info.rootRel === 2)){
      return [secVi, leadingItem];
    }
    return [leadingItem, secVi];
  }

  return null;
}

/* ── 3. 大调功能逻辑链条库（斯波索宾 + Kostka + Berklee） ── */
function hfAnalyzeMajor(info, notation, prevChord){
  const c = info.coreInfo;
  const rel = info.rootRel;
  const fig = hfInvFig(c, info.rootPc, info.bassPc, info.ivs);
  const ext = c.extLabel;
  const out = [];
  const push = item => { if(item) out.push(item); };

  // 0) 终止四六 K6/4 与 T6/4 并列（低音为 5̂ 的主三和弦）
  if(rel === 0 && (c.core === "major" || c.core === "power") && info.bassRel === 7 && !c.isSeventhPlus){
    const kItem = hfMakeItem({
      notation,
      tsd: { base: "K", fig: "6/4" },
      roman: { base: "K", fig: "6/4" },
      group: "D",
      cnName: "终止四六和弦",
      resolveHint: "属功能占优势，典型解决至 D (V)",
      systemNote: "斯波索宾记 K6/4；Kostka 视作带双倚音的 V6/4-5/3"
    });
    const tItem = hfMakeItem({
      notation,
      tsd: { base: "T", fig: "6/4" },
      roman: { base: "I", fig: "6/4" },
      group: "T",
      cnName: "主四六和弦（经过/辅助）",
      resolveHint: "用于低音级进经过或属音持续辅助",
      systemNote: "若此前为主功能作经过/辅助进行，则记 T6/4 (I6/4)"
    });
    if(hfPrevIsTonic(prevChord) && !hfPrevIsPredom(prevChord)){
      return [tItem, kItem];
    }
    return [kItem, tItem];
  }

  // 1) I 级（rel = 0）
  if(rel === 0){
    if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "S" },
        roman: { base: "V", ext, fig, target: "IV" },
        group: "SEC",
        cnName: "四级副属七和弦",
        resolveHint: "强烈倾向解决至 S (IV) 级",
        systemNote: "包含 ♭7̂ 音，构成 I7 = V7/IV"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "T", ext: `(${ext})` , fig },
        roman: { base: "I", ext, fig },
        group: "MI",
        cnName: "布鲁斯主属七和弦",
        resolveHint: "不解决至 IV 而直接立为主功能色彩",
        systemNote: "Berklee 特殊功能属七 I7（混合利底亚/布鲁斯主和弦）"
      }));
    } else if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "t", ext, fig },
        roman: { base: "i", ext, fig },
        group: "MI",
        cnName: "同主音小主和弦（调式交替）",
        resolveHint: "保留来源小调色彩，常接 s (iv) 或 tsVI (bVI)",
        systemNote: "dur-moll 交替：借自同主音小调"
      }));
    } else if(c.core === "aug"){
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "#5", base: "T", fig },
        roman: { base: "I", qual: "+", fig },
        group: "CHR",
        cnName: "增主三和弦（半音经过）",
        resolveHint: "升五音 ♯5̂ 半音上行倾向解决至 6̂ (IV6 / vi)",
        systemNote: "大调 I+ 常作向 IV 或 V7/IV 的半音经过变化"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "D", qual: "+", fig, target: "S" },
        roman: { base: "V", qual: "+", fig, target: "IV" },
        group: "SEC",
        cnName: "增副属（导向 S / IV）",
        resolveHint: "导向 S (IV) 级",
        systemNote: "I+ = V+/IV"
      }));
    } else if(c.core === "sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "T", ext, fig },
        roman: { base: "I", ext, fig },
        group: "T",
        cnName: "主挂留和弦",
        resolveHint: "挂留音级进解决至主三和弦",
        systemNote: "保持主功能稳定根音"
      }));
    } else if(c.core === "major" || c.core === "power"){
      const isAdd6 = c.seventhKind === "6" && !c.isSeventhPlus;
      push(hfMakeItem({
        notation,
        tsd: { base: "T", ext, fig },
        roman: { base: "I", ext, fig },
        group: "T",
        cnName: c.isOmit3 ? "主和弦（省三音）" : (c.isExtended ? "主延伸和弦" : "主和弦"),
        resolveHint: "调性中心稳定支点",
        systemNote: c.extLabel === "maj7(#11)" ? "利底亚明亮色彩主大七" : ""
      }));
      if(isAdd6){
        push(hfMakeItem({
          notation,
          tsd: { base: "TSVI", fig: "6/5" },
          roman: { base: "vi", fig: "6/5" },
          group: "T",
          cnName: "六级七和弦第一转位（等价关系）",
          resolveHint: "视声部进行可接 ii 或 IV",
          systemNote: "I(add6) 与 vi6/5 等音同构"
        }));
      }
    }
    return out;
  }

  // 2) bII / #I 级（rel = 1）
  if(rel === 1){
    if(c.core === "major"){
      const isN6 = info.bassRel === 5 && !c.isSeventhPlus;
      const isNmaj7 = c.seventhKind === "maj7";
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "b1", base: "sII", ext: isNmaj7 ? "7" : (ext === "maj7" ? "7" : ext), fig: isNmaj7 ? fig : (isN6 ? "6" : fig) },
        roman: { base: "N", ext: isNmaj7 ? "(maj7)" : (c.isExtended && !isN6 ? ext : ""), fig: isN6 ? "6" : (isNmaj7 ? fig : fig) },
        group: "N",
        cnName: isNmaj7 ? "拿波里大七和弦" : (isN6 ? "拿波里六和弦" : "拿波里和弦（原位/转位）"),
        resolveHint: "强烈属前导功能，经典解决至 K6/4 或 D (V)",
        systemNote: "斯波索宾记 ♭₁sⅡ₆（简记 N6）；Berklee 记作 ♭IImaj7 (Phrygian SDM)"
      }));
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "b1", base: "sII", ext: isNmaj7 ? "7" : ext, fig },
        roman: { acc: "b", base: "II", ext, fig },
        group: "MI",
        cnName: "降二级弗里吉亚借用",
        resolveHint: "回落至主或进属",
        systemNote: "借自弗里吉亚调式"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "T" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "I" },
        group: "CHR",
        cnName: "主和弦三全音替代属七",
        resolveHint: "低音半音下行解决至 T (I)（Lydian b7）",
        systemNote: "Berklee 记作 subV7/I（bII7），与 V7 共享 3-7 三全音"
      }));
      push(hfMakeItem({
        notation,
        tsd: { acc: "b", base: "II", ext, fig },
        roman: { acc: "b", base: "II", ext, fig },
        group: "CHR",
        cnName: "降二级属七和弦",
        resolveHint: "半音下行至 I",
        systemNote: "bII7 = subV7/I"
      }));
    } else if(c.core === "dim" || c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", ext: c.core === "half-dim7" ? "ø7" : "", fig, target: "SII" },
        roman: { base: "vii", qual: c.core === "dim" ? "°" : "", ext: c.core === "half-dim7" ? "ø7" : "", fig, target: "ii" },
        group: "SEC",
        cnName: "二级副导和弦",
        resolveHint: "♯1̂ 导音上行解决至 SII (ii) 级",
        systemNote: "♯i° / ♯iø7 = vii°/ii"
      }));
    } else if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "b1b3", base: "sII", ext, fig },
        roman: { acc: "b", base: "ii", ext, fig },
        group: "CHR",
        cnName: "小拿波里和弦",
        resolveHint: "色彩性半音下属变和弦",
        systemNote: "斯波索宾记 ♭₁♭₃sⅡ"
      }));
    }
    return out;
  }

  // 3) II 级（rel = 2）
  if(rel === 2){
    if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext, fig },
        roman: { base: "ii", ext, fig },
        group: "S",
        cnName: "二级下属和弦",
        resolveHint: "典型属前导功能，进行至 D (V) 或 K6/4",
        systemNote: fig === "6/5" ? "SII6/5 常与 S(add6) 等价" : ""
      }));
      if(c.seventhKind === "6" && !c.isSeventhPlus){
        push(hfMakeItem({
          notation,
          tsd: { base: "S", ext: "(add6)", fig },
          roman: { base: "IV", ext: "(add6)", fig },
          group: "S",
          cnName: "四级加六音（等价视角）",
          resolveHint: "下属进行至 D (V)",
          systemNote: "ii(add6) 与 IVmaj6/5 共享核心音"
        }));
      }
    } else if(c.core === "dim" || c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "sII", ext: c.core === "half-dim7" ? "7" : "", fig },
        roman: { base: "ii", qual: c.core === "dim" ? "°" : "", ext: c.core === "half-dim7" ? "ø7" : "", fig },
        group: "MI",
        cnName: "降六音二级和弦（小调借用/和声大调）",
        resolveHint: "强烈倾向解决至 D (V) 或 K6/4",
        systemNote: "含 ♭6̂ 故归小写 s 组，记 sII（和声大调/平行小调借用）"
      }));
      if(c.core === "half-dim7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "s", ext: "(add6)", fig },
          roman: { base: "iv", ext: "(add6)", fig },
          group: "MI",
          cnName: "小下属加六音（拉莫附加六）",
          resolveHint: "倾向解决至 D (V)",
          systemNote: "iiø7 与 iv(add6) 音级同构"
        }));
      }
    } else if(c.core === "major" && c.seventhKind === "maj7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext: `(${ext})`, fig },
        roman: { base: "II", ext, fig },
        group: "MI",
        cnName: "利底亚二级大七和弦",
        resolveHint: "含 ♯4̂ 与大七度，不作重属导功能",
        systemNote: "借自利底亚调式（maj7 无属功能三全音，非 V/V）"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus" || (c.core === "major" && c.seventhKind !== "maj7")){
      push(hfMakeItem({
        notation,
        tsd: { base: "DD", ext, fig },
        roman: { base: "V", ext, fig, target: "V" },
        group: "DD",
        cnName: "重属和弦",
        resolveHint: "含 ♯4̂ 音，强烈倾向解决至 D (V) 或 K6/4",
        systemNote: "斯波索宾记 DD（351 例亦记 D/D）；Kostka 记 V/V"
      }));
      if(c.core === "major" && !c.isSeventhPlus){
        push(hfMakeItem({
          notation,
          tsd: { base: "SII", ext: "(♯3)", fig },
          roman: { base: "II", ext, fig },
          group: "MI",
          cnName: "利底亚二级大和弦",
          resolveHint: "可不经属而直接构成调式色彩进行",
          systemNote: "借自利底亚调式"
        }));
      }
    }
    return out;
  }

  // 4) bIII / #II 级（rel = 3）
  if(rel === 3){
    if(c.core === "major"){
      push(hfMakeItem({
        notation,
        tsd: { base: "dtIII", ext, fig },
        roman: { acc: "b", base: "III", ext, fig },
        group: "MI",
        cnName: "降三级大和弦（调式交替）",
        resolveHint: "借自同主音自然小调，可接 S (IV) 或 tsVI (bVI)",
        systemNote: "保留来源自然小调小写 dtIII"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "SII" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "ii" },
        group: "CHR",
        cnName: "二级三全音替代属七",
        resolveHint: "低音半音下行解决至 SII (ii)（Lydian b7）",
        systemNote: "Berklee 记作 subV7/ii（bIII7）"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "dtIII", ext, fig },
        roman: { acc: "b", base: "III", ext, fig },
        group: "MI",
        cnName: "降三级属七色彩",
        resolveHint: "摇滚/爵士调式互借",
        systemNote: "bIII7 = subV7/ii"
      }));
    } else if(c.core === "dim" || c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", ext: c.core === "half-dim7" ? "ø7" : "", fig, target: "DTIII" },
        roman: { base: "vii", qual: c.core === "dim" ? "°" : "", ext: c.core === "half-dim7" ? "ø7" : "", fig, target: "iii" },
        group: "SEC",
        cnName: "三级副导和弦",
        resolveHint: "♯2̂ 导音解决至 DTIII (iii) 级",
        systemNote: "♯ii° = vii°/iii"
      }));
    }
    return out;
  }

  // 5) III 级（rel = 4）
  if(rel === 4){
    if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DTIII", ext, fig },
        roman: { base: "iii", ext, fig },
        group: "D",
        cnName: "三级导属主兼功能和弦",
        resolveHint: "含导音 7̂，常接 TSVI (vi) 或 S (IV)",
        systemNote: "斯波索宾正统记 DTIII（主属 D 在前，兼属 T 在后）"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext: c.isSeventhPlus ? ext : "", fig, target: "SII" },
        roman: { base: "ii", ext: c.isSeventhPlus ? ext : "", fig, target: "ii" },
        group: "SEC",
        cnName: "二级副二级和弦（关联 ii-V）",
        resolveHint: "常接 D7/SII (V7/ii) 进行至 SII (ii)",
        systemNote: "Berklee：iii7 兼作关联 ii7/ii"
      }));
    } else if(c.core === "major" && c.seventhKind === "maj7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DTIII", ext: `(${ext})`, fig },
        roman: { base: "III", ext, fig },
        group: "CHR",
        cnName: "三级变化大七和弦",
        resolveHint: "色彩性变化中音和弦，非六级副属",
        systemNote: "maj7 无 3-7 三全音，不作 V/vi"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus" || (c.core === "major" && c.seventhKind !== "maj7")){
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "TSVI" },
        roman: { base: "V", ext, fig, target: "vi" },
        group: "SEC",
        cnName: "六级副属和弦",
        resolveHint: "含 ♯5̂ 临时导音，强烈倾向解决至 TSVI (vi) 级",
        systemNote: "III / III7 = V/vi"
      }));
    } else if(c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "sII", ext: "7", fig, target: "SII" },
        roman: { base: "ii", ext: "ø7", fig, target: "ii" },
        group: "SEC",
        cnName: "二级副二级半减七和弦",
        resolveHint: "常接 D7/SII (V7/ii) 构成小调式 iiø7-V7-ii",
        systemNote: "Kostka Ch.17 例 17-15：五度链中优先判为 iiø7/ii"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", ext: "ø7", fig, target: "S" },
        roman: { base: "vii", ext: "ø7", fig, target: "IV" },
        group: "SEC",
        cnName: "四级副导半减七",
        resolveHint: "或作半减导七导向 S (IV)",
        systemNote: "与 iiø7/ii 音级构成相同，视前后进行判别"
      }));
    } else if(c.core === "dim"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", fig, target: "S" },
        roman: { base: "vii", qual: "°", fig, target: "IV" },
        group: "SEC",
        cnName: "四级副导减三和弦",
        resolveHint: "导音式解决至 S (IV) 级",
        systemNote: "iii° = vii°/IV"
      }));
    }
    return out;
  }

  // 6) IV 级（rel = 5）
  if(rel === 5){
    if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "DTIII" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "iii" },
        group: "CHR",
        cnName: "三级三全音替代属七",
        resolveHint: "半音下行解决至 DTIII (iii)（注意 IV7 非 subV7/vii°）",
        systemNote: "Berklee：IV7 为 subV7/iii（兼布鲁斯 IV7），永不作 subV7/VII"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "S", ext: `(${ext})`, fig },
        roman: { base: "IV", ext, fig },
        group: "MI",
        cnName: "布鲁斯下属属七和弦",
        resolveHint: "直接进行至 T (I) 或 D (V)",
        systemNote: "Berklee 特殊功能属七 IV7（Mixolydian/Blues）"
      }));
    } else if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "s", ext, fig },
        roman: { base: "iv", ext, fig },
        group: "MI",
        cnName: "小下属和弦（调式交替）",
        resolveHint: "♭6̂ 音强烈下行倾向解决至 5̂（T 或 D）",
        systemNote: "保留平行小调小写 s / iv"
      }));
      if(c.seventhKind === "6" && !c.isSeventhPlus){
        push(hfMakeItem({
          notation,
          tsd: { base: "sII", fig: "6/5" },
          roman: { base: "ii", ext: "ø6/5" },
          group: "MI",
          cnName: "借用二级半减五六（等价视角）",
          resolveHint: "进 K6/4 或 D (V)",
          systemNote: "iv(add6) 与 iiø6/5 音级同构"
        }));
      }
    } else if(c.core === "sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "S", ext, fig },
        roman: { base: "IV", ext, fig },
        group: "S",
        cnName: "下属挂留和弦",
        resolveHint: "解决至 S (IV) 或进 D (V)",
        systemNote: ""
      }));
    } else if(c.core === "major" || c.core === "power"){
      const isAdd6 = c.seventhKind === "6" && !c.isSeventhPlus;
      push(hfMakeItem({
        notation,
        tsd: { base: "S", ext, fig },
        roman: { base: "IV", ext, fig },
        group: "S",
        cnName: c.isOmit3 ? "下属和弦（省三音）" : "下属和弦",
        resolveHint: "支持正格进 D (V) 或变格回落 T (I)",
        systemNote: ext === "maj7(#11)" ? "含自然 7̂ 音之全音阶内四级大七升十一" : ""
      }));
      if(isAdd6){
        push(hfMakeItem({
          notation,
          tsd: { base: "SII", fig: "6/5" },
          roman: { base: "ii", fig: "6/5" },
          group: "S",
          cnName: "二级五六和弦（附加六度双义）",
          resolveHint: "典型属前导进 D (V) 或 K6/4",
          systemNote: "Rameau 附加六度 S6 = SII6/5 (ii6/5)"
        }));
      }
    }
    return out;
  }

  // 7) #IV / bV 级（rel = 6）
  if(rel === 6){
    if(c.core === "dim" || c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DDVII", ext: c.core === "half-dim7" ? "ø7" : "", fig },
        roman: { base: "vii", qual: c.core === "dim" ? "°" : "", ext: c.core === "half-dim7" ? "ø7" : "", fig, target: "V" },
        group: "DD",
        cnName: "重属导和弦",
        resolveHint: "♯4̂ 导音强烈倾向解决至 D (V) 或 K6/4",
        systemNote: "大调 ♯ivø7 / ♯iv°7 皆可作 vii/V"
      }));
      if(c.core === "half-dim7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "sII", ext: "7", fig, target: "DTIII" },
          roman: { base: "ii", ext: "ø7", fig, target: "iii" },
          group: "SEC",
          cnName: "三级副二级半减七和弦",
          resolveHint: "常接 D7/DTIII (V7/iii) 构成小调式 iiø7-V7-iii",
          systemNote: "Kostka Ch.17 例 17-15：五度链中判为 iiø7/iii"
        }));
      }
    } else if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext, fig, target: "DTIII" },
        roman: { base: "ii", ext, fig, target: "iii" },
        group: "SEC",
        cnName: "三级副二级和弦",
        resolveHint: "常接 V7/iii 进行至 DTIII (iii)",
        systemNote: "关联 ii7/iii"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      // 严守减三无副属禁则：绝不输出 V7/vii° 或 D7/DVII！纯大三/maj7 亦不作 subV7
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "S" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "IV" },
        group: "CHR",
        cnName: "下属三全音替代属七",
        resolveHint: "半音下行解决至 S (IV) 级（减三 DVII/vii° 无副属）",
        systemNote: "bV7 (F#7) = subV7/IV；依据减三禁则不作 V7/vii°"
      }));
      push(hfMakeItem({
        notation,
        tsd: { acc: "b", base: "V", ext, fig },
        roman: { acc: "b", base: "V", ext, fig },
        group: "CHR",
        cnName: "降五级变化属七",
        resolveHint: "半音下行解决至 IV",
        systemNote: "bV7"
      }));
    } else if(c.core === "major"){
      push(hfMakeItem({
        notation,
        tsd: { acc: "b", base: "V", ext, fig },
        roman: { acc: "b", base: "V", ext, fig },
        group: "CHR",
        cnName: c.seventhKind === "maj7" ? "降五级大七和弦（色彩变和弦）" : "降五级大和弦（非三全音替代）",
        resolveHint: "半音色彩进行，不含 3-7 三全音",
        systemNote: "缺 ♭7 音，依 Berklee H3 不作 subV7/IV 且不作 V/vii°"
      }));
    }
    return out;
  }

  // 8) V 级（rel = 7）
  if(rel === 7){
    if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "d", ext, fig },
        roman: { base: "v", ext, fig },
        group: "MI",
        cnName: "小属和弦（调式交替）",
        resolveHint: "削弱导音张力，呈现自然小调/混合利底亚柔和色彩",
        systemNote: "保留自然小调小写 d / v"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext, fig, target: "S" },
        roman: { base: "ii", ext, fig, target: "IV" },
        group: "SEC",
        cnName: "四级副二级和弦",
        resolveHint: "常接 D7/S (V7/IV) 进行至 S (IV)",
        systemNote: "Berklee/Kostka：v7 兼作关联 ii7/IV"
      }));
    } else if(c.core === "aug" || c.hasS5){
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "#5", base: "D", ext: c.core === "aug" ? "" : ext.replace(/\(#5\)/, ""), fig },
        roman: { base: "V", qual: "+", ext: c.core === "aug" ? "" : ext.replace(/\(#5\)/, ""), fig },
        group: "D",
        cnName: "升五音属变和弦",
        resolveHint: "升五音 ♯2̂ 强烈上行倾向解决至 T (I) 三音",
        systemNote: "斯波索宾 Ch.46 属变和弦：大调 ♯5D / ♯5D7"
      }));
    } else if(c.hasB5){
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "b5", base: "D", ext: ext.replace(/\(b5\)/, ""), fig },
        roman: { base: "V", ext, fig },
        group: "D",
        cnName: "降五音属变和弦",
        resolveHint: "降五音 ♭2̂ 强烈下行倾向解决至 T (I) 根音",
        systemNote: "斯波索宾 Ch.46 属变和弦：♭5D7"
      }));
    } else if(c.core === "major" && c.seventhKind === "maj7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext: `(${ext})`, fig },
        roman: { base: "V", ext, fig },
        group: "CHR",
        cnName: "五级大七和弦（色彩变和弦）",
        resolveHint: "含 ♯4̂ 升七度，无属七解决张力",
        systemNote: "Vmaj7 非标准属功能"
      }));
    } else if(c.core === "major" || c.core === "dom" || c.core === "dom_sus" || c.core === "sus" || c.core === "power"){
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig },
        roman: { base: "V", ext, fig },
        group: "D",
        cnName: c.isSus ? "属挂留和弦" : (c.isOmit3 ? "属和弦（省三音）" : "属和弦"),
        resolveHint: "核心不稳定属功能，强烈倾向解决至 T (I) 或阻碍至 TSVI (vi)",
        systemNote: ext === "7alt" ? "含全变化延伸张力（b9/#9/b5/#5）" : ""
      }));
      if(c.core === "dom_sus" && c.extLabel === "13sus4"){
        push(hfMakeItem({
          notation,
          tsd: { base: "SII", ext: "7(II-7/5)", fig },
          roman: { base: "II-7/5", fig },
          group: "S",
          cnName: "属低音上的二级混合色彩",
          resolveHint: "属挂四混合结构解决至 D7 或 T",
          systemNote: "Berklee II-7/5（如 Dm7/G = G13sus4）"
        }));
      }
    }
    return out;
  }

  // 9) bVI / #V 级（rel = 8）
  if(rel === 8){
    if(c.core === "major"){
      push(hfMakeItem({
        notation,
        tsd: { base: "tsVI", ext, fig },
        roman: { acc: "b", base: "VI", ext, fig },
        group: "MI",
        cnName: "降六级大和弦（调式交替）",
        resolveHint: "可接 s (iv)、D (V) 或回落 T (I)（D→tsVI 重复三音）",
        systemNote: "斯波索宾 Ch.50：大调借小调 Ⅵ 级一律小写 tsVI"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "D" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "V" },
        group: "CHR",
        cnName: "重属三全音替代属七",
        resolveHint: "半音下行解决至 D (V)（Lydian b7）",
        systemNote: "bVI7 = subV7/V（含延伸音时不再计为纯四音 Ger+6）"
      }));
    } else if(c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "sII", ext: "7", fig, target: "TSVI" },
        roman: { base: "ii", ext: "ø7", fig, target: "vi" },
        group: "SEC",
        cnName: "六级副二级半减七和弦",
        resolveHint: "常接 D7/TSVI (V7/vi) 解决至 TSVI (vi)",
        systemNote: "♯vø7 = iiø7/vi"
      }));
    } else if(c.core === "dim"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", fig, target: "TSVI" },
        roman: { base: "vii", qual: "°", fig, target: "vi" },
        group: "SEC",
        cnName: "六级副导减三和弦",
        resolveHint: "♯5̂ 导音解决至 TSVI (vi) 级",
        systemNote: "♯v° = vii°/vi"
      }));
    }
    return out;
  }

  // 10) VI 级（rel = 9）
  if(rel === 9){
    if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "TSVI", ext, fig },
        roman: { base: "vi", ext, fig },
        group: "T",
        cnName: "六级下属兼主功能和弦",
        resolveHint: "阻碍进行落点，常接 SII (ii) 或 S (IV)",
        systemNote: "斯波索宾 TSVI（T 在前，S 在后）"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext: c.isSeventhPlus ? ext : "", fig, target: "D" },
        roman: { base: "ii", ext: c.isSeventhPlus ? ext : "", fig, target: "V" },
        group: "SEC",
        cnName: "属的副二级和弦（关联 ii-V）",
        resolveHint: "常接 DD (V/V) 构成 ii7/V → V7/V → V",
        systemNote: "vi7 兼作关联 ii7/V"
      }));
    } else if(c.core === "major" && c.seventhKind === "maj7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "TSVI", ext: `(${ext})`, fig },
        roman: { base: "VI", ext, fig },
        group: "CHR",
        cnName: "六级变化大七和弦",
        resolveHint: "色彩性变化副主，非二级副属",
        systemNote: "maj7 无 3-7 三全音，不作 V/ii"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus" || (c.core === "major" && c.seventhKind !== "maj7")){
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "SII" },
        roman: { base: "V", ext, fig, target: "ii" },
        group: "SEC",
        cnName: "二级副属和弦",
        resolveHint: "含 ♯1̂ 临时导音，强烈倾向解决至 SII (ii) 级",
        systemNote: "VI / VI7 = V/ii"
      }));
    } else if(c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "sII", ext: "7", fig, target: "d" },
        roman: { base: "ii", ext: "ø7", fig, target: "v" },
        group: "MI",
        cnName: "旋律小调借用六级半减七",
        resolveHint: "可作小五级副二级或接属和弦",
        systemNote: "借自旋律小调 ♯viø7（或 iiø7/v）"
      }));
    }
    return out;
  }

  // 11) bVII 级（rel = 10）
  if(rel === 10){
    if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "TSVI" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "vi" },
        group: "CHR",
        cnName: "六级三全音替代（兼后门属七）",
        resolveHint: "半音下行至 TSVI (vi)，或作为后门属七解决至 T (I)",
        systemNote: "Berklee：bVII7 既可作 subV7/vi，也可作 Backdoor Dominant → I"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "dVII", ext, fig },
        roman: { acc: "b", base: "VII", ext, fig },
        group: "MI",
        cnName: "后门属七和弦（Backdoor）",
        resolveHint: "4̂→3̂、♭7̂→1̂ 级进解决至 T (I)",
        systemNote: "借自平行小调下属小调（SDM）"
      }));
    } else if(c.core === "major"){
      push(hfMakeItem({
        notation,
        tsd: { base: "dVII", ext, fig },
        roman: { acc: "b", base: "VII", ext, fig },
        group: "MI",
        cnName: c.seventhKind === "maj7" ? "降七级大七和弦（调式交替）" : "降七级大和弦（调式交替）",
        resolveHint: "混合利底亚/自然小调借用，常接 S (IV) 或 T (I)",
        systemNote: "保留自然小调小写 dVII / bVII"
      }));
      if(c.seventhKind !== "maj7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "D", ext, fig, target: "dtIII" },
          roman: { base: "V", ext, fig, target: "bIII" },
          group: "SEC",
          cnName: "降三级副属和弦",
          resolveHint: "可导向调式交替的 dtIII (bIII) 级",
          systemNote: "bVII = V/bIII"
        }));
      }
    }
    return out;
  }

  // 12) VII 级（rel = 11）
  if(rel === 11){
    if(c.core === "dim" || c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", ext: c.core === "half-dim7" ? "ø7" : "", fig },
        roman: { base: "vii", qual: c.core === "dim" ? "°" : "", ext: c.core === "half-dim7" ? "ø7" : "", fig },
        group: "D",
        cnName: c.core === "half-dim7" ? "导半减七和弦" : "导减三和弦",
        resolveHint: "导音 7̂ 上行、4̂ 下行强烈解决至 T (I)（三和弦常用 DVII6）",
        systemNote: "自然大调 VII 级七和弦为半减七 viiø7（无 °7）"
      }));
      if(c.core === "half-dim7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "D", ext: "9(省根)", fig },
          roman: { base: "V", ext: "9(无根音)", fig },
          group: "D",
          cnName: "无根音属九和弦（等价视角）",
          resolveHint: "属功能解决至 T (I)",
          systemNote: "DVII7 与省根音 D9 共享全部音级"
        }));
      }
    } else if(c.core === "major" && c.seventhKind === "maj7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", ext: `(${ext})`, fig },
        roman: { base: "VII", ext, fig },
        group: "CHR",
        cnName: "七级大七和弦（半音色彩）",
        resolveHint: "非三级副属",
        systemNote: "maj7 无 3-7 三全音，不作 V/iii"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus" || (c.core === "major" && c.seventhKind !== "maj7")){
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "DTIII" },
        roman: { base: "V", ext, fig, target: "iii" },
        group: "SEC",
        cnName: "三级副属和弦",
        resolveHint: "强烈倾向解决至 DTIII (iii) 级",
        systemNote: "VII / VII7 = V/iii"
      }));
    } else if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext, fig, target: "TSVI" },
        roman: { base: "ii", ext, fig, target: "vi" },
        group: "SEC",
        cnName: "六级副二级小和弦",
        resolveHint: "常接 D7/TSVI (V7/vi) 进行至 TSVI (vi)",
        systemNote: "关联 ii7/vi"
      }));
    }
    return out;
  }

  return out;
}

/* ── 4. 小调功能逻辑链条库（自然 / 和声 / 旋律小调三层融合基准） ── */
function hfAnalyzeMinor(info, notation, prevChord){
  const c = info.coreInfo;
  const rel = info.rootRel;
  const fig = hfInvFig(c, info.rootPc, info.bassPc, info.ivs);
  const ext = c.extLabel;
  const out = [];
  const push = item => { if(item) out.push(item); };

  // 0) 小调终止四六：一律大写 K6/4，并列 t6/4 / i6/4
  if(rel === 0 && (c.core === "minor" || c.core === "power") && info.bassRel === 7 && !c.isSeventhPlus){
    const kItem = hfMakeItem({
      notation,
      tsd: { base: "K", fig: "6/4" },
      roman: { base: "K", fig: "6/4" },
      group: "D",
      cnName: "小调终止四六和弦",
      resolveHint: "低音为大属音、D 功能占优势，解决至大写 D (V)",
      systemNote: "斯波索宾：《351例》与教材一律规定小调 K6/4 必须大写"
    });
    const tItem = hfMakeItem({
      notation,
      tsd: { base: "t", fig: "6/4" },
      roman: { base: "i", fig: "6/4" },
      group: "T",
      cnName: "小主四六和弦（经过/辅助）",
      resolveHint: "低音级进经过或属音持续辅助",
      systemNote: "非终止功能时记作小写 t6/4 (i6/4)"
    });
    if(hfPrevIsTonic(prevChord) && !hfPrevIsPredom(prevChord)){
      return [tItem, kItem];
    }
    return [kItem, tItem];
  }

  // 0b) 和声小调增三级三和弦 {3, 7, 11}（因增三和弦转位等音对称，任一低音皆归 DtIII+ / bIII+）
  if(c.core === "aug" && hfSetEquals(info.pcSetRel, [3, 7, 11])){
    const augFig = info.bassRel === 7 ? "6" : (info.bassRel === 11 ? "6/4" : "");
    return [hfMakeItem({
      notation,
      tsd: { base: "DtIII", qual: "+", fig: augFig },
      roman: { acc: "b", base: "III", qual: "+", fig: augFig },
      group: "D",
      cnName: "和声小调增三级和弦",
      resolveHint: "含和声导音 ♯7̂，强烈属功能倾向，解决至 t (i) 或 tsVI (bVI)",
      systemNote: "《351例》记 DtIII+；增三和弦等音转位仍属 bIII+"
    })];
  }

  // 1) i 级（rel = 0）
  if(rel === 0){
    if(c.core === "dom" || c.core === "dom_sus"){
      // 小调属七 I7 主为 D7/s / V7/iv
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "s" },
        roman: { base: "V", ext, fig, target: "iv" },
        group: "SEC",
        cnName: "小调四级副属七和弦",
        resolveHint: "强烈倾向解决至 s (iv) 级",
        systemNote: "小调主上建属七和弦，主功能为 V7/iv (D7/s)"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "T", ext: `(${ext})`, fig },
        roman: { base: "I", ext, fig },
        group: "MI",
        cnName: "皮卡迪/布鲁斯主属七",
        resolveHint: "罕见直接主停顿色彩",
        systemNote: "I7"
      }));
    } else if(c.core === "major"){
      // 皮卡迪大主 T / I（仅纯大三和弦兼 V/iv；maj7 不兼 V/iv）
      push(hfMakeItem({
        notation,
        tsd: { base: "T", ext, fig },
        roman: { base: "I", ext, fig },
        group: "T",
        cnName: c.seventhKind === "maj7" ? "皮卡迪大主七和弦（借用大调主）" : "皮卡迪大主和弦（同主音大调借用）",
        resolveHint: c.seventhKind === "maj7" ? "明亮大调主色借用" : "小调明亮终止收束（皮卡迪三度），或作 V/iv 进行至 s (iv)",
        systemNote: "斯波索宾记大写 T；Kostka p.351 记大写 I"
      }));
      if(c.seventhKind !== "maj7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "D", ext, fig, target: "s" },
          roman: { base: "V", ext, fig, target: "iv" },
          group: "SEC",
          cnName: "四级副属和弦（兼义）",
          resolveHint: "大三和弦 I 导向 s (iv) 级",
          systemNote: "I 兼作 V/iv"
        }));
      }
    } else if(c.core === "sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "t", ext, fig },
        roman: { base: "i", ext, fig },
        group: "T",
        cnName: "小主挂留和弦",
        resolveHint: "解决至 t (i)",
        systemNote: ""
      }));
    } else if(c.core === "minor" || c.core === "power"){
      push(hfMakeItem({
        notation,
        tsd: { base: "t", ext, fig },
        roman: { base: "i", ext, fig },
        group: "T",
        cnName: c.isOmit3 ? "小主和弦（省三音）" : (ext === "(maj7)" ? "旋律/和声小主大七和弦" : "小主和弦"),
        resolveHint: "小调主功能中心",
        systemNote: ext === "(maj7)" ? "Berklee 和声/旋律小调 I-(maj7)" : ""
      }));
    }
    return out;
  }

  // 2) bII 级（rel = 1）
  if(rel === 1){
    if(c.core === "major"){
      const isN6 = info.bassRel === 5 && !c.isSeventhPlus;
      const isNmaj7 = c.seventhKind === "maj7";
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "b1", base: "sII", ext: isNmaj7 ? "7" : (ext === "maj7" ? "7" : ext), fig: isNmaj7 ? fig : (isN6 ? "6" : fig) },
        roman: { base: "N", ext: isNmaj7 ? "(maj7)" : (c.isExtended && !isN6 ? ext : ""), fig: isN6 ? "6" : fig },
        group: "N",
        cnName: isNmaj7 ? "小调拿波里大七和弦" : (isN6 ? "拿波里六和弦" : "拿波里和弦（原位/转位）"),
        resolveHint: "典型小调属前导功能，经典解决至 K6/4 或 D (V)",
        systemNote: "斯波索宾记 ♭₁sⅡ₆（简记 N6）"
      }));
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "b1", base: "sII", ext: isNmaj7 ? "7" : ext, fig },
        roman: { acc: "b", base: "II", ext, fig },
        group: "MI",
        cnName: "降二级弗里吉亚和弦",
        resolveHint: "进 D (V) 或回落 t (i)",
        systemNote: "bII"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "t" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "i" },
        group: "CHR",
        cnName: "小主和弦三全音替代属七",
        resolveHint: "半音下行解决至 t (i)（Lydian b7）",
        systemNote: "bII7 = subV7/i"
      }));
      push(hfMakeItem({
        notation,
        tsd: { acc: "b", base: "II", ext, fig },
        roman: { acc: "b", base: "II", ext, fig },
        group: "CHR",
        cnName: "降二级属七和弦",
        resolveHint: "半音下行至 i",
        systemNote: "bII7"
      }));
    }
    return out;
  }

  // 3) ii 级（rel = 2）
  if(rel === 2){
    if(c.core === "dim" || c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "sII", ext: c.core === "half-dim7" ? "7" : "", fig },
        roman: { base: "ii", qual: c.core === "dim" ? "°" : "", ext: c.core === "half-dim7" ? "ø7" : "", fig },
        group: "S",
        cnName: c.core === "half-dim7" ? "小调二级半减七和弦" : "小调二级减三和弦",
        resolveHint: "强烈属前导功能，进行至 K6/4 或大写 D (V)（三和弦常用 sII6）",
        systemNote: "小调 s 组中心为小三故记小写 sII；不能作临时主和弦（无 V/ii°）"
      }));
      if(c.core === "half-dim7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "s", ext: "(add6)", fig },
          roman: { base: "iv", ext: "(add6)", fig },
          group: "S",
          cnName: "小下属加六音（等价视角）",
          resolveHint: "进 K6/4 或 D (V)",
          systemNote: "iiø7 与 iv(add6) 等价"
        }));
      }
    } else if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext, fig },
        roman: { base: "ii", ext, fig },
        group: "S",
        cnName: "旋律/多利亚小调二级小和弦",
        resolveHint: "升高 6̂ 音形成的明亮下属副和弦，进行至 D (V)",
        systemNote: "旋律小调借大调型记大写 SII（Berklee：II-7）"
      }));
    } else if(c.core === "major" && c.seventhKind === "maj7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext: `(${ext})`, fig },
        roman: { base: "II", ext, fig },
        group: "CHR",
        cnName: "二级大七和弦（色彩变和弦）",
        resolveHint: "非小调重属（maj7 无属功能三全音）",
        systemNote: "非 V/V"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus" || (c.core === "major" && c.seventhKind !== "maj7")){
      push(hfMakeItem({
        notation,
        tsd: { base: "DD", ext, fig },
        roman: { base: "V", ext, fig, target: "V" },
        group: "DD",
        cnName: "小调重属和弦",
        resolveHint: "强烈倾向解决至大写 D (V) 或 K6/4",
        systemNote: "DD / V/V（小调重属九和弦常用 ♭9 音）"
      }));
    }
    return out;
  }

  // 4) bIII 级（rel = 3）
  if(rel === 3){
    if(c.core === "aug" || c.hasS5){
      push(hfMakeItem({
        notation,
        tsd: { base: "DtIII", qual: "+", ext: c.core === "aug" ? "" : ext, fig },
        roman: { acc: "b", base: "III", qual: "+", ext: c.core === "aug" ? "" : ext, fig },
        group: "D",
        cnName: "和声小调增三级和弦",
        resolveHint: "含和声导音 ♯7̂，强烈属功能倾向，解决至 t (i) 或 tsVI (bVI)",
        systemNote: "《351例》记 DtIII+（斯波索宾或记 DTIII+）"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "tsVI" },
        roman: { base: "V", ext, fig, target: "bVI" },
        group: "SEC",
        cnName: "小调降六级副属七和弦",
        resolveHint: "强烈倾向解决至 tsVI (bVI) 级",
        systemNote: "bIII7 = V7/bVI"
      }));
    } else if(c.core === "major"){
      push(hfMakeItem({
        notation,
        tsd: { base: "dtIII", ext, fig },
        roman: { acc: "b", base: "III", ext, fig },
        group: "T",
        cnName: "自然小调三级大和弦（关系大调主）",
        resolveHint: "主功能显著，常接 tsVI (bVI) 或 s (iv)",
        systemNote: "自然小调记全小写 dtIII"
      }));
      if(c.seventhKind !== "maj7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "D", ext, fig, target: "tsVI" },
          roman: { base: "V", ext, fig, target: "bVI" },
          group: "SEC",
          cnName: "降六级副属和弦（兼义）",
          resolveHint: "可导向 tsVI (bVI) 级",
          systemNote: "bIII 兼作 V/bVI"
        }));
      }
    }
    return out;
  }

  // 5) III (升三 / 借自平行大调，rel = 4)
  if(rel === 4){
    if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "dtIII" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "bIII" },
        group: "CHR",
        cnName: "关系大调三全音替代属七",
        resolveHint: "半音下行解决至 dtIII (bIII) 级",
        systemNote: "subV7/bIII"
      }));
    } else if(c.core === "dim" || c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", ext: c.core === "half-dim7" ? "ø7" : "", fig, target: "s" },
        roman: { base: "vii", qual: c.core === "dim" ? "°" : "", ext: c.core === "half-dim7" ? "ø7" : "", fig, target: "iv" },
        group: "SEC",
        cnName: "小下属副导和弦",
        resolveHint: "♯3̂ 临时导音解决至 s (iv) 级",
        systemNote: "vii°/iv"
      }));
    } else if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DTIII", ext, fig },
        roman: { base: "iii", ext, fig },
        group: "MI",
        cnName: "借自同主音大调三级（小大调交替）",
        resolveHint: "保留来源大调 DTIII / iii",
        systemNote: "moll-dur 交替"
      }));
    }
    return out;
  }

  // 6) iv 级（rel = 5）
  if(rel === 5){
    if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "s", ext, fig },
        roman: { base: "iv", ext, fig },
        group: "S",
        cnName: "小调小下属和弦",
        resolveHint: "稳定小调下属功能，进行至 D (V)、K6/4 或回落 t (i)",
        systemNote: ""
      }));
      if(c.isSeventhPlus && c.seventhKind === "b7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "SII", ext, fig, target: "dtIII" },
          roman: { base: "ii", ext, fig, target: "bIII" },
          group: "SEC",
          cnName: "关系大调副二级（兼义）",
          resolveHint: "常接 V7/bIII 解决至 dtIII (bIII)",
          systemNote: "iv7 兼作关联 ii7/bIII"
        }));
      }
      if(c.seventhKind === "6" && !c.isSeventhPlus){
        push(hfMakeItem({
          notation,
          tsd: { base: "sII", fig: "6/5" },
          roman: { base: "ii", ext: "ø6/5" },
          group: "S",
          cnName: "二级半减五六（等价视角）",
          resolveHint: "进 K6/4 或 D (V)",
          systemNote: "iv(add6) 与 iiø6/5 同音"
        }));
      }
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "S", ext: `(${ext})`, fig },
        roman: { base: "IV", ext, fig },
        group: "S",
        cnName: "旋律/多利亚大下属属七",
        resolveHint: "旋律/多利亚上行进行或作 V7/bVII 解决至 dVII (bVII)",
        systemNote: "Berklee 旋律小调 IV7（Lydian b7）"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "dVII" },
        roman: { base: "V", ext, fig, target: "bVII" },
        group: "SEC",
        cnName: "自然七级副属七和弦",
        resolveHint: "强烈倾向解决至 dVII (bVII) 级",
        systemNote: "IV7 兼作 V7/bVII"
      }));
    } else if(c.core === "major"){
      push(hfMakeItem({
        notation,
        tsd: { base: "S", ext, fig },
        roman: { base: "IV", ext, fig },
        group: "S",
        cnName: c.seventhKind === "maj7" ? "旋律/多利亚大下属七和弦" : "旋律/多利亚大下属和弦",
        resolveHint: "多利亚变格进 t (i) 或接 D (V)",
        systemNote: "含升高 6̂ 音，故记大写 S / IV"
      }));
      if(c.seventhKind !== "maj7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "D", ext, fig, target: "dVII" },
          roman: { base: "V", ext, fig, target: "bVII" },
          group: "SEC",
          cnName: "自然七级副属和弦（兼义）",
          resolveHint: "导向 dVII (bVII) 级",
          systemNote: "IV 兼作 V/bVII"
        }));
      }
    }
    return out;
  }

  // 7) #iv / bv 级（rel = 6）
  if(rel === 6){
    if(c.core === "dim"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DDVII", fig },
        roman: { base: "vii", qual: "°", fig, target: "V" },
        group: "DD",
        cnName: "小调重属导减三和弦",
        resolveHint: "强烈倾向解决至大写 D (V) 或 K6/4",
        systemNote: "小调 DDVII / vii°/V"
      }));
    } else if(c.core === "half-dim7"){
      // 严守小调无 viiø7/V 规则！
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "#4", base: "sII", ext: "ø7", fig },
        roman: { acc: "#", base: "iv", ext: "ø7", fig },
        group: "CHR",
        cnName: "升四级半减七（非重属导半减）",
        resolveHint: "半音经过或作 ♯ivø7 进 K6/4",
        systemNote: "严格遵守小调无 viiø7/V 规则（小调属调为小调，重属导七仅用 vii°7/V）"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "s" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "iv" },
        group: "CHR",
        cnName: "小下属三全音替代属七",
        resolveHint: "半音下行解决至 s (iv) 级",
        systemNote: "bv7 = subV7/iv（与 V7/iv 共享三全音；减三 vii° 无副属）"
      }));
    } else if(c.core === "major"){
      push(hfMakeItem({
        notation,
        tsd: { acc: "b", base: "V", ext, fig },
        roman: { acc: "b", base: "V", ext, fig },
        group: "CHR",
        cnName: c.seventhKind === "maj7" ? "降五级大七和弦（色彩变和弦）" : "降五级大和弦（非三全音替代）",
        resolveHint: "半音色彩进行，不含 3-7 三全音",
        systemNote: "缺 ♭7 音，依 Berklee H3 不作 subV7/iv"
      }));
    }
    return out;
  }

  // 8) v / V 级（rel = 7）
  if(rel === 7){
    if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "d", ext, fig },
        roman: { base: "v", ext, fig },
        group: "D",
        cnName: "自然小调小属和弦",
        resolveHint: "无和声导音 ♯7̂，常作弗里吉亚/自然小调柔和小属或下行经过",
        systemNote: "自然小调小写 d / v"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext, fig, target: "s" },
        roman: { base: "ii", ext, fig, target: "iv" },
        group: "SEC",
        cnName: "小下属副二级（兼义）",
        resolveHint: "常接 D7/s (V7/iv) 形成小调 ii-V-iv",
        systemNote: "小调 v7 兼作 ii7/iv"
      }));
    } else if(c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "sII", ext: "ø7", fig, target: "s" },
        roman: { base: "ii", ext: "ø7", fig, target: "iv" },
        group: "SEC",
        cnName: "小下属副二级半减七",
        resolveHint: "常接 D7/s (V7/iv) 进行至 s (iv)",
        systemNote: "vø7 = iiø7/iv"
      }));
    } else if(c.core === "major" && c.seventhKind === "maj7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext: `(${ext})`, fig },
        roman: { base: "V", ext, fig },
        group: "CHR",
        cnName: "五级大七和弦（色彩变和弦）",
        resolveHint: "含 ♯4̂ 音，无属七解决张力",
        systemNote: "Vmaj7 非标准和声大属"
      }));
    } else if(c.core === "major" || c.core === "dom" || c.core === "dom_sus" || c.core === "sus" || c.core === "power"){
      // 和声小调大属：必须大写 D / V！
      if(c.hasB5){
        push(hfMakeItem({
          notation,
          tsd: { leftSub: "b5", base: "D", ext: ext.replace(/\(b5\)/, ""), fig },
          roman: { base: "V", ext, fig },
          group: "D",
          cnName: "小调降五音属变和弦",
          resolveHint: "降五音 ♭2̂ 强烈下行解决至 t (i)",
          systemNote: "斯波索宾 Ch.46：小调属和弦可降五音 ♭5D7（无 ♯5D）"
        }));
      } else if(c.hasS5){
        push(hfMakeItem({
          notation,
          tsd: { base: "D", ext: "7(b13)", fig },
          roman: { base: "V", ext: "7(b13)", fig },
          group: "D",
          cnName: "小调降十三属七和弦",
          resolveHint: "等音增五音即为本调小六音 ♭13̂ (♭3̂)，解决至 t (i)",
          systemNote: "斯波索宾 Ch.46：小调无 ♯5D，实为 D7(b13)"
        }));
      } else {
        push(hfMakeItem({
          notation,
          tsd: { base: "D", ext, fig },
          roman: { base: "V", ext, fig },
          group: "D",
          cnName: c.isSus ? "小调属挂留和弦" : "和声小调大属和弦",
          resolveHint: "含导音 ♯7̂，强烈解决至 t (i) 或阻碍至 tsVI (bVI)",
          systemNote: "和声小调 V 级大三/属七必须大写 D / V"
        }));
      }
    }
    return out;
  }

  // 9) bVI 级（rel = 8）
  if(rel === 8){
    if(c.core === "major"){
      push(hfMakeItem({
        notation,
        tsd: { base: "tsVI", ext, fig },
        roman: { acc: "b", base: "VI", ext, fig },
        group: "T",
        cnName: "小调六级大和弦（阻碍落点）",
        resolveHint: "可承接 D 阻碍进行，或进 s (iv) / sII6 (ii°6) / D (V)",
        systemNote: "斯波索宾规定：小调 Ⅵ 级虽为大三和弦，因代表 t/s 功能组必须全小写 tsVI"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "D" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "V" },
        group: "CHR",
        cnName: "重属三全音替代属七",
        resolveHint: "半音下行解决至大写 D (V)（Lydian b7）",
        systemNote: "bVI7 = subV7/V"
      }));
    }
    return out;
  }

  // 10) #vi / vi 级（rel = 9）
  if(rel === 9){
    if(c.core === "half-dim7" || c.core === "dim"){
      push(hfMakeItem({
        notation,
        tsd: { leftSub: "#6", base: "TSVI", ext: c.core === "half-dim7" ? "ø7" : "", fig },
        roman: { acc: "#", base: "vi", qual: c.core === "dim" ? "°" : "", ext: c.core === "half-dim7" ? "ø7" : "", fig },
        group: "S",
        cnName: "旋律小调升六级半减七",
        resolveHint: "含旋律升高 ♯6̂ 音，常进行至 D (V) 或 DVII (vii°)",
        systemNote: "旋律小调升六半减 #viø7（Berklee 记作 VI-7(b5) / viø7）"
      }));
    } else if(c.core === "minor"){
      push(hfMakeItem({
        notation,
        tsd: { base: "SII", ext, fig, target: "D" },
        roman: { base: "ii", ext, fig, target: "V" },
        group: "SEC",
        cnName: "属的副二级小和弦",
        resolveHint: "常接 DD (V/V) 解决至 D (V)",
        systemNote: "关联 ii7/V"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "TSVI", ext, fig },
        roman: { base: "vi", ext, fig },
        group: "MI",
        cnName: "同主音大调六级（小大调交替）",
        resolveHint: "保留来源大调 TSVI / vi",
        systemNote: "moll-dur 交替"
      }));
    } else if(c.core === "major" && c.seventhKind === "maj7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "TSVI", ext: `(${ext})`, fig },
        roman: { base: "VI", ext, fig },
        group: "CHR",
        cnName: "六级大七和弦（色彩变和弦）",
        resolveHint: "非三全音替代且非二级副属",
        systemNote: "maj7 无 3-7 三全音"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      // 严守减三无副属禁则：不输出 V/ii°；可作 subV7/bVI 或旋律 ii 的 V/ii
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "tsVI" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "bVI" },
        group: "CHR",
        cnName: "降六级三全音替代属七",
        resolveHint: "半音下行解决至 tsVI (bVI) 级（减三 ii° 无副属）",
        systemNote: "VI7 = subV7/bVI；减三 sII(ii°) 无副属，仅面向旋律小调 SII(ii) 时可作 V/ii"
      }));
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "SII" },
        roman: { base: "V", ext, fig, target: "ii" },
        group: "SEC",
        cnName: "旋律二级副属和弦",
        resolveHint: "仅导向旋律小调小三 SII (ii)，不指向减三 sII (ii°)",
        systemNote: "减三无副属禁则"
      }));
    } else if(c.core === "major"){
      // 纯大三和弦无 ♭7，不构成 subV7/bVI
      push(hfMakeItem({
        notation,
        tsd: { base: "D", ext, fig, target: "SII" },
        roman: { base: "V", ext, fig, target: "ii" },
        group: "SEC",
        cnName: "旋律二级副属和弦",
        resolveHint: "仅导向旋律小调小三 SII (ii)，不指向减三 sII (ii°)",
        systemNote: "纯大三无 ♭7，不作 subV7/bVI；且严守减三无副属禁则"
      }));
    }
    return out;
  }

  // 11) bVII 级（rel = 10）
  if(rel === 10){
    if(c.core === "major" || c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "dVII", ext, fig },
        roman: { acc: "b", base: "VII", ext, fig },
        group: "D",
        cnName: c.isSeventhPlus ? (c.seventhKind === "maj7" ? "降七级大七和弦" : "自然小调七级属七型和弦") : "自然小调七级大和弦",
        resolveHint: "可进行至 dtIII (bIII) 或回落 t (i)",
        systemNote: "归自然小调小属 d 组故小写 dVII（无导音属解决张力）"
      }));
      if(c.seventhKind !== "maj7"){
        push(hfMakeItem({
          notation,
          tsd: { base: "D", ext, fig, target: "dtIII" },
          roman: { base: "V", ext, fig, target: "bIII" },
          group: "SEC",
          cnName: "关系大调副属和弦（并列）",
          resolveHint: "强烈倾向解决至关系大调 dtIII (bIII) 级",
          systemNote: "自然小调 bVII / bVII7 同步充当 V/bIII (V7/bIII)"
        }));
      }
    }
    return out;
  }

  // 12) VII 级（rel = 11）
  if(rel === 11){
    if(c.core === "dim"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", fig },
        roman: { base: "vii", qual: "°", fig },
        group: "D",
        cnName: "和声小调导减三和弦",
        resolveHint: "导音 ♯7̂ 强烈解决至 t (i)（常用 DVII6）",
        systemNote: "因含和声导音归 D 组，故必须大写 DVII"
      }));
    } else if(c.core === "half-dim7"){
      push(hfMakeItem({
        notation,
        tsd: { base: "DVII", ext: "ø7", fig },
        roman: { base: "vii", ext: "ø7", fig },
        group: "D",
        cnName: "旋律小调导半减七和弦",
        resolveHint: "含升高 ♯6̂ 与导音 ♯7̂，强烈解决至 t (i)",
        systemNote: "旋律小调导七和弦 viiø7，大写 DVII"
      }));
    } else if(c.core === "dom" || c.core === "dom_sus"){
      push(hfMakeItem({
        notation,
        tsd: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "dVII" },
        roman: { base: "subV", ext: ext === "7" ? "7" : ext, fig, target: "bVII" },
        group: "CHR",
        cnName: "自然七级三全音替代属七",
        resolveHint: "半音下行解决至 dVII (bVII) 级",
        systemNote: "bI/♯VII7 = subV7/bVII"
      }));
    }
    return out;
  }

  return out;
}

function hfDedupeAndLimit(items, maxSecondary){
  const cap = (typeof maxSecondary === "number" && isFinite(maxSecondary)) ? Math.max(0, Math.round(maxSecondary)) : 2;
  const seen = new Set();
  const unique = [];
  for(const item of items){
    if(!item) continue;
    const key = `${item.tsd}__${item.roman}`;
    if(seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  if(!unique.length) return null;
  const primary = unique[0];
  const secondary = unique.slice(1, 1 + cap);
  return {
    primary,
    secondary,
    all: [primary, ...secondary]
  };
}

/**
 * 权威和声功能纯函数入口
 * @param {number[]|object} chordOrMidis MIDI 数组、identifyChord 结果、或 spellChordCollection 结果
 * @param {number|object} tonicPc 主音音级 0..11 或 {pc, li, acc}
 * @param {object} [opts] { keyMode?: "major"|"minor", notation?: "tsd"|"roman", accPref?: "sharp"|"flat", prevChord?: object|null, maxSecondary?: number }
 * @returns {null|{tonicPc:number, keyMode:string, notation:string, keyLabel:string, primary:object, secondary:object[], all:object[]}}
 */
function analyzeChordFunction(chordOrMidis, tonicPc, opts){
  const tonicInfo = hfResolveTonic(tonicPc);
  if(!tonicInfo) return null;
  const o = opts || {};
  const keyMode = o.keyMode === "minor" ? "minor" : "major";
  const notation = o.notation === "roman" ? "roman" : "tsd";
  const accPref = o.accPref === "sharp" ? "sharp" : (o.accPref === "flat" ? "flat" : undefined);
  const maxSecondary = o.maxSecondary !== undefined ? o.maxSecondary : 2;
  const prevChord = o.prevChord || null;

  const info = hfExtractInput(chordOrMidis, tonicInfo.pc, accPref);
  if(!info) return null;

  const aug6List = hfAnalyzeAug6(info, keyMode, notation);
  let candidates = aug6List;

  if(!candidates){
    const fig = hfInvFig(info.coreInfo, info.rootPc, info.bassPc, info.ivs);
    const ctList = hfAnalyzeCtDim7(info, keyMode, notation, fig);
    if(ctList){
      candidates = ctList;
    }
  }

  if(!candidates){
    candidates = keyMode === "minor"
      ? hfAnalyzeMinor(info, notation, prevChord)
      : hfAnalyzeMajor(info, notation, prevChord);
  }

  // 若主解释未能匹配（如非调内减三/半减七或半音音簇），提供准确性质的半音兜底标注
  if(!candidates || !candidates.length){
    const relNames = ["I","bII","II","bIII","III","IV","#IV","V","bVI","VI","bVII","VII"];
    const baseR = relNames[info.rootRel];
    const acc = baseR[0] === "b" || baseR[0] === "#" ? baseR[0] : "";
    const rn = acc ? baseR.slice(1) : baseR;
    const core = info.coreInfo.core;
    const isMin = core === "minor" || core === "dim" || core === "half-dim7" || core === "dim7";
    const fig = hfInvFig(info.coreInfo, info.rootPc, info.bassPc, info.ivs);
    const qual = core === "dim" ? "°" : (core === "aug" ? "+" : "");
    const extFb = core === "half-dim7" ? "ø7" : (core === "dim7" ? "°7" : info.coreInfo.extLabel);
    candidates = [hfMakeItem({
      notation,
      tsd: { acc, base: isMin ? rn.toLowerCase() : rn, qual, ext: extFb, fig },
      roman: { acc, base: isMin ? rn.toLowerCase() : rn, qual, ext: extFb, fig },
      group: "CHR",
      cnName: core === "dim" ? "非调内减三和弦（半音色彩）" : (core === "half-dim7" ? "非调内半减七和弦（半音色彩）" : "半音色彩和弦"),
      resolveHint: "视前后声部导向判别解决方向",
      systemNote: "非标准调内功能音集"
    })];
  }

  // 仅在主和弦确为高叠 / omit3 / sus4 / sus2 / 6↔m7 混合等价时才评估 alternates，杜绝噪声转位注入
  const isHybridOrExt = !aug6List
    && !(info.coreInfo.core === "dim7" && info.pcSetRel.size === 4)
    && (info.coreInfo.isOmit3 || info.coreInfo.isSus || info.pcs.length >= 5 || info.coreInfo.seventhKind === "6"
      || (info.coreInfo.core === "minor" && info.coreInfo.isSeventhPlus && info.rootPc !== info.bassPc));
  if(isHybridOrExt && info.alternates && info.alternates.length && candidates.length < 1 + maxSecondary){
    for(const alt of info.alternates){
      if(!alt || alt.rootPc === info.rootPc) continue;
      if(info.pcs.length <= 4 && info.coreInfo.seventhKind === "6" && alt.quality !== "m7" && alt.quality !== "half-dim7") continue;
      if(info.pcs.length <= 4 && info.coreInfo.core === "minor" && info.coreInfo.isSeventhPlus && alt.quality !== "6" && alt.quality !== "m6") continue;
      const altInfo = hfExtractInput(alt, tonicInfo.pc, accPref);
      if(!altInfo) continue;
      const altCands = keyMode === "minor"
        ? hfAnalyzeMinor(altInfo, notation, prevChord)
        : hfAnalyzeMajor(altInfo, notation, prevChord);
      if(altCands && altCands.length){
        const altPrim = Object.assign({}, altCands[0], {
          systemNote: (altCands[0].systemNote ? altCands[0].systemNote + "；" : "") + `按备选 ${alt.symbol} 视角`
        });
        candidates.push(altPrim);
      }
      if(candidates.length >= 1 + maxSecondary) break;
    }
  }

  const packed = hfDedupeAndLimit(candidates, maxSecondary);
  if(!packed) return null;

  return {
    tonicPc: tonicInfo.pc,
    keyMode,
    notation,
    keyLabel: hfKeyLabel(tonicInfo, keyMode, accPref),
    primary: packed.primary,
    secondary: packed.secondary,
    all: packed.all
  };
}

/**
 * 供五线谱标签/紧凑胶囊使用的短文本格式化函数
 * @param {object|null} result analyzeChordFunction 返回值
 * @param {"tsd"|"roman"} [notation]
 * @returns {string}
 */
function formatHarmonyFuncShort(result, notation){
  if(!result || !result.primary) return "";
  const mode = notation === "roman" || notation === "tsd" ? notation : result.notation;
  return mode === "roman" ? (result.primary.roman || "") : (result.primary.tsd || "");
}
