/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* MusicXML 4.0 导出引擎：纯零依赖，输出标准 <score-partwise version="4.0">
   支持调号、全部 7 种拍号、休止、附点、延音线、八分符杠 <beam>、重升降号、单谱表、大谱表与四行谱 SATB。 */

const MXML_DIVISIONS = 2; // 1 四分拍 = 2 divisions（八分=1, 四分=2, 附点四分=3, 二分=4, 附点二分=6, 全音符=8）
const MXML_LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const MXML_LPC = {C:0, D:2, E:4, F:5, G:7, A:9, B:11};
const MXML_SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
const MXML_FLAT_ORDER  = [6, 2, 5, 1, 4, 0, 3];

function mxmlEsc(s){
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function mxmlKeySigAcc(f, li){
  if(typeof keySigAcc === "function") return keySigAcc(f, li);
  if(f > 0) return MXML_SHARP_ORDER.slice(0, f).indexOf(li) >= 0 ? 1 : 0;
  if(f < 0) return MXML_FLAT_ORDER.slice(0, -f).indexOf(li) >= 0 ? -1 : 0;
  return 0;
}

function mxmlAccidentalName(alter){
  if(alter === 2) return "double-sharp";
  if(alter === 1) return "sharp";
  if(alter === 0) return "natural";
  if(alter === -1) return "flat";
  if(alter === -2) return "flat-flat";
  return alter > 0 ? "double-sharp" : "flat-flat";
}

function mxmlParseNoteName(name){
  const s = String(name || "C").trim();
  const step = MXML_LETTERS.indexOf(s[0]) >= 0 ? s[0] : "C";
  const li = MXML_LETTERS.indexOf(step);
  let acc = 0;
  for(let i = 1; i < s.length; i++){
    const ch = s[i];
    if(ch === "#" || ch === "♯") acc += 1;
    else if(ch === "b" || ch === "♭") acc -= 1;
    else if(ch === "x" || ch === "𝄪") acc += 2;
    else if(ch === "𝄫") acc -= 2;
  }
  return {li, step, acc};
}

function mxmlOctaveFor(li, midi){
  if(typeof octaveFor === "function") return octaveFor(li, midi);
  const basePc = MXML_LPC[MXML_LETTERS[li]] || 0;
  let best = {o: 4, d: Infinity};
  for(let o = -1; o <= 9; o++){
    const d = Math.abs(midi - (12 * (o + 1) + basePc));
    if(d < best.d) best = {o, d};
  }
  return best.o;
}

function mxmlSpellMidi(midi, spellMap, flat){
  const m = Math.round(Number(midi));
  const pc = ((m % 12) + 12) % 12;
  if(spellMap && spellMap[pc]){
    const sp = spellMap[pc];
    return {
      midi: m,
      li: sp.li,
      step: MXML_LETTERS[sp.li],
      alter: sp.acc,
      octave: mxmlOctaveFor(sp.li, m),
    };
  }
  const tbl = flat
    ? ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"]
    : ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const parsed = mxmlParseNoteName(tbl[pc]);
  return {
    midi: m,
    li: parsed.li,
    step: parsed.step,
    alter: parsed.acc,
    octave: mxmlOctaveFor(parsed.li, m),
  };
}

function mxmlResolveMode(mode){
  if(mode && Array.isArray(mode.pcs)) return mode;
  if(typeof mode === "string" && typeof MODES !== "undefined"){
    return MODES.find(x => x.id === mode) || MODES[0];
  }
  return (typeof MODES !== "undefined" && MODES[0])
    || {id: "ion", cn: "自然大调", n: "Ionian", pcs: [0,2,4,5,7,9,11]};
}

function mxmlResolveTonic(tonic){
  if(tonic && typeof tonic === "object" && typeof tonic.pc === "number") return tonic;
  const pc = typeof tonic === "number" && isFinite(tonic) ? (((Math.round(tonic) % 12) + 12) % 12) : 0;
  if(typeof TONICS !== "undefined"){
    return TONICS.find(t => t.pc === pc) || TONICS[0];
  }
  return {pc: 0, li: 0, acc: 0};
}

function mxmlResolveMeter(meterOpt){
  if(meterOpt && typeof meterOpt === "object" && (meterOpt.num || meterOpt.beats)) return meterOpt;
  if(typeof meterOf === "function") return meterOf(typeof meterOpt === "string" ? meterOpt : "4/4");
  return {id: "4/4", beats: 4, unit: 4, num: 4, den: 4, beatUnit: 1, barLen: 4, groups: [2, 2]};
}

function mxmlBeamText(beamPos){
  if(beamPos === "start") return "begin";
  if(beamPos === "mid") return "continue";
  if(beamPos === "end") return "end";
  return null;
}

function mxmlNoteType(len){
  if(typeof noteValueOf === "function"){
    const nv = noteValueOf(len);
    return {type: nv.n, dots: nv.dots || 0};
  }
  const v = Math.round(Number(len) * 2) / 2;
  if(v >= 4) return {type: "whole", dots: 0};
  if(v >= 3) return {type: "half", dots: 1};
  if(v >= 2) return {type: "half", dots: 0};
  if(v >= 1.5) return {type: "quarter", dots: 1};
  if(v >= 1) return {type: "quarter", dots: 0};
  return {type: "eighth", dots: 0};
}

function mxmlRenderRest(len, voice, staff, indent){
  const dur = Math.max(1, Math.round(len * MXML_DIVISIONS));
  const nt = mxmlNoteType(len);
  const pad = indent || "      ";
  const lines = [
    `${pad}<note>`,
    `${pad}  <rest/>`,
    `${pad}  <duration>${dur}</duration>`,
    `${pad}  <voice>${voice}</voice>`,
    `${pad}  <type>${nt.type}</type>`,
  ];
  for(let d = 0; d < nt.dots; d++) lines.push(`${pad}  <dot/>`);
  if(staff != null) lines.push(`${pad}  <staff>${staff}</staff>`);
  lines.push(`${pad}</note>`);
  return lines.join("\n");
}

function mxmlRenderChordNotes(notes, item, ctx){
  if(!notes || !notes.length){
    return mxmlRenderRest(item.len, ctx.voice, ctx.staff, ctx.indent);
  }
  const pad = ctx.indent || "      ";
  const dur = Math.max(1, Math.round(item.len * MXML_DIVISIONS));
  const nt = mxmlNoteType(item.len);
  const beamStr = (!item.rest && Math.round(item.len * 2) === 1) ? mxmlBeamText(item.beamPos) : null;
  const out = [];
  const sorted = notes.slice().sort((a, b) => a.midi - b.midi);

  sorted.forEach((n, idx) => {
    const lines = [`${pad}<note>`];
    if(idx > 0) lines.push(`${pad}  <chord/>`);
    lines.push(`${pad}  <pitch>`);
    lines.push(`${pad}    <step>${n.step}</step>`);
    if(n.alter !== 0) lines.push(`${pad}    <alter>${n.alter}</alter>`);
    lines.push(`${pad}    <octave>${n.octave}</octave>`);
    lines.push(`${pad}  </pitch>`);
    lines.push(`${pad}  <duration>${dur}</duration>`);
    if(item.tieIn) lines.push(`${pad}  <tie type="stop"/>`);
    if(item.tieOut) lines.push(`${pad}  <tie type="start"/>`);
    lines.push(`${pad}  <voice>${ctx.voice}</voice>`);
    lines.push(`${pad}  <type>${nt.type}</type>`);
    for(let d = 0; d < nt.dots; d++) lines.push(`${pad}  <dot/>`);

    // 临时记号：按同小节同谱表同音高状态追踪，重升/重降准确写出 double-sharp / flat-flat
    const key = n.step + n.octave;
    const active = ctx.barAcc[key] !== undefined ? ctx.barAcc[key] : mxmlKeySigAcc(ctx.fifths, n.li);
    if(!item.tieIn && n.alter !== active){
      lines.push(`${pad}  <accidental>${mxmlAccidentalName(n.alter)}</accidental>`);
      ctx.barAcc[key] = n.alter;
    }

    if(ctx.stem) lines.push(`${pad}  <stem>${ctx.stem}</stem>`);
    if(ctx.staff != null) lines.push(`${pad}  <staff>${ctx.staff}</staff>`);
    if(idx === 0 && beamStr) lines.push(`${pad}  <beam number="1">${beamStr}</beam>`);

    if(item.tieIn || item.tieOut){
      lines.push(`${pad}  <notations>`);
      if(item.tieIn) lines.push(`${pad}    <tied type="stop"/>`);
      if(item.tieOut) lines.push(`${pad}    <tied type="start"/>`);
      lines.push(`${pad}  </notations>`);
    }
    lines.push(`${pad}</note>`);
    out.push(lines.join("\n"));
  });
  return out.join("\n");
}

function mxmlPadTrailingRests(curPos, barEnd, barLen, voice, staff, indent){
  const remH = Math.round((barEnd - curPos) * 2);
  if(remH <= 0) return [];
  const pieces = typeof decomposeBeats === "function"
    ? decomposeBeats(curPos, remH / 2, barLen, {noDot: true})
    : [{pos: curPos, len: remH / 2}];
  return pieces.map(p => mxmlRenderRest(p.len, voice, staff, indent));
}

function mxmlAttributesXml(opts){
  const lines = [
    `      <attributes>`,
    `        <divisions>${MXML_DIVISIONS}</divisions>`,
    `        <key>`,
    `          <fifths>${opts.fifths}</fifths>`,
    `          <mode>${opts.keyMode}</mode>`,
    `        </key>`,
    `        <time>`,
    `          <beats>${opts.beats}</beats>`,
    `          <beat-type>${opts.beatType}</beat-type>`,
    `        </time>`,
  ];
  if(opts.staves && opts.staves > 1){
    lines.push(`        <staves>${opts.staves}</staves>`);
  }
  for(const c of opts.clefs){
    const numAttr = c.number != null ? ` number="${c.number}"` : "";
    lines.push(`        <clef${numAttr}>`);
    lines.push(`          <sign>${c.sign}</sign>`);
    lines.push(`          <line>${c.line}</line>`);
    if(c.octChange) lines.push(`          <clef-octave-change>${c.octChange}</clef-octave-change>`);
    lines.push(`        </clef>`);
  }
  lines.push(`      </attributes>`);
  return lines.join("\n");
}

function mxmlTempoDirection(bpm){
  const safe = Math.max(20, Math.min(300, Math.round(Number(bpm) || 96)));
  return [
    `      <direction placement="above">`,
    `        <direction-type>`,
    `          <metronome>`,
    `            <beat-unit>quarter</beat-unit>`,
    `            <per-minute>${safe}</per-minute>`,
    `          </metronome>`,
    `        </direction-type>`,
    `        <sound tempo="${safe}"/>`,
    `      </direction>`,
  ].join("\n");
}

function mxmlLabelDirection(text, staff){
  const lines = [
    `      <direction placement="above">`,
    `        <direction-type>`,
    `          <words>${mxmlEsc(text)}</words>`,
    `        </direction-type>`,
  ];
  if(staff != null) lines.push(`        <staff>${staff}</staff>`);
  lines.push(`      </direction>`);
  return lines.join("\n");
}

function mxmlWrapDocument(title, partListXml, partsXml){
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">`,
    `<score-partwise version="4.0">`,
    `  <work>`,
    `    <work-title>${mxmlEsc(title)}</work-title>`,
    `  </work>`,
    `  <identification>`,
    `    <encoding>`,
    `      <software>幻歌鸟调色盘 Gengoetori Palette</software>`,
    `    </encoding>`,
    `  </identification>`,
    `  <part-list>`,
    partListXml,
    `  </part-list>`,
    partsXml,
    `</score-partwise>`,
    ``
  ].join("\n");
}

// 把 planMeter 的切片按小节号分桶（整数半拍定位，避免 7/8 = 3.5 拍的浮点切分误差）
function mxmlBucketByBar(plan){
  const barH = Math.max(1, Math.round(plan.bar * 2));
  const numBars = Math.max(1, plan.bars);
  const bars = [];
  for(let b = 0; b < numBars; b++) bars.push([]);
  for(const it of plan.items){
    const b = Math.floor(Math.round(it.pos * 2) / barH);
    if(b >= 0 && b < numBars) bars[b].push(it);
  }
  return bars;
}

/* 导出音阶 MusicXML 4.0：
   mode: 调式对象或 id；tonic: 主音对象或 pc；
   opts: {meter, bpm, title, octave, clef, noteDur, includeOctave} */
function buildMusicXmlScale(mode, tonic, opts){
  const o = opts || {};
  const m = mxmlResolveMode(mode);
  const t = mxmlResolveTonic(tonic);
  const mt = mxmlResolveMeter(o.meter || "4/4");
  const bar = typeof barBeats === "function" ? barBeats(mt) : (mt.barLen || 4);
  const fifths = typeof keyFifthsFor === "function" ? keyFifthsFor(m, t) : 0;
  const keyMode = (typeof isMinorRef === "function" && isMinorRef(m)) ? "minor" : "major";
  const bpm = o.bpm || 96;
  const noteDur = o.noteDur != null ? o.noteDur : 1;
  const includeOctave = o.includeOctave !== false;
  const octShift = (o.octave || 0) * 12;

  const sp = typeof spell === "function"
    ? spell(m, t)
    : m.pcs.map((p, i) => {
        const parsed = mxmlParseNoteName(["C","C#","D","Eb","E","F","F#","G","Ab","A","Bb","B"][(t.pc + p) % 12]);
        return {i, li: parsed.li, nacc: parsed.acc, abs: (t.pc + p) % 12, name: parsed.step, roman: String(i + 1)};
      });

  const baseMidi = 60 + t.pc + octShift;
  const seq = m.pcs.map((rel, i) => {
    const midi = baseMidi + rel;
    const s = sp[i];
    return {
      dur: noteDur,
      rest: false,
      label: s.name,
      notes: [{
        midi,
        li: s.li,
        step: MXML_LETTERS[s.li],
        alter: s.nacc || 0,
        octave: mxmlOctaveFor(s.li, midi),
      }]
    };
  });
  if(includeOctave && sp.length){
    const topMidi = baseMidi + 12;
    const s0 = sp[0];
    seq.push({
      dur: noteDur,
      rest: false,
      label: s0.name,
      notes: [{
        midi: topMidi,
        li: s0.li,
        step: MXML_LETTERS[s0.li],
        alter: s0.nacc || 0,
        octave: mxmlOctaveFor(s0.li, topMidi),
      }]
    });
  }

  const plan = typeof planMeter === "function"
    ? planMeter(seq, mt)
    : {items: seq.map((g, gi) => ({g, gi, pos: gi * noteDur, len: noteDur, rest: false, tieIn: false, tieOut: false, beamGroup: null, beamPos: null})),
       total: seq.length * noteDur, bar, bars: Math.max(1, Math.ceil((seq.length * noteDur) / bar))};
  const buckets = mxmlBucketByBar(plan);
  const clef = o.clef === "bass" ? {sign: "F", line: 4} : {sign: "G", line: 2};
  const tonicStr = typeof noteName === "function" ? noteName(t.li, t.acc) : MXML_LETTERS[t.li || 0];
  const title = o.title || `${tonicStr} ${m.cn || m.n || m.id}`;

  const measures = buckets.map((barItems, bIdx) => {
    const barStart = bIdx * bar;
    const barEnd = (bIdx + 1) * bar;
    const lines = [`    <measure number="${bIdx + 1}">`];
    if(bIdx === 0){
      lines.push(mxmlAttributesXml({
        fifths, keyMode,
        beats: mt.num || mt.beats,
        beatType: mt.den || mt.unit,
        staves: 1,
        clefs: [clef],
      }));
      lines.push(mxmlTempoDirection(bpm));
    }
    const barAcc = {};
    let curPos = barStart;
    for(const it of barItems){
      if(it.rest){
        lines.push(mxmlRenderRest(it.len, 1, null, "      "));
      } else {
        lines.push(mxmlRenderChordNotes(it.g.notes, it, {
          voice: 1, staff: null, stem: null, fifths, barAcc, indent: "      "
        }));
      }
      curPos = Math.round((it.pos + it.len) * 2) / 2;
    }
    lines.push(...mxmlPadTrailingRests(curPos, barEnd, bar, 1, null, "      "));
    if(bIdx === buckets.length - 1){
      lines.push(`      <barline location="right"><bar-style>light-heavy</bar-style></barline>`);
    }
    lines.push(`    </measure>`);
    return lines.join("\n");
  });

  const partList = [
    `    <score-part id="P1">`,
    `      <part-name>Scale</part-name>`,
    `    </score-part>`,
  ].join("\n");
  const partXml = `  <part id="P1">\n${measures.join("\n")}\n  </part>`;
  return mxmlWrapDocument(title, partList, partXml);
}

/* 将一个进行台槽位解析成和弦元信息（音高、拼写、标签、SATB spec） */
function mxmlResolveDeckSlot(slot, fallbackMode, tonic, octShift, flat){
  const rawDur = slot.dur != null ? slot.dur : (slot.beats != null ? slot.beats : 2);
  const dur = Math.max(0.5, Math.round(Number(rawDur) * 2) / 2);
  if(slot.rest){
    return {dur, rest: true, label: "", notes: [], satbSpec: null, spellMap: null};
  }

  // 外借/副属/高阶和弦槽位
  if(slot.ex && Array.isArray(slot.ex.tones) && slot.ex.tones.length){
    const ex = slot.ex;
    const rootPc = ((ex.root % 12) + 12) % 12;
    const tonesAbs = ex.tones.map(p => ((p % 12) + 12) % 12);
    const ivs = Array.isArray(ex.ivs) && ex.ivs.length === tonesAbs.length
      ? ex.ivs
      : tonesAbs.map(p => ((p - rootPc) % 12 + 12) % 12);
    const spellMap = {};
    if(Array.isArray(ex.names) && ex.names.length){
      ex.names.forEach((nm, idx) => {
        const parsed = mxmlParseNoteName(nm);
        const pc = tonesAbs[idx] != null ? tonesAbs[idx] : (((MXML_LPC[parsed.step] + parsed.acc) % 12) + 12) % 12;
        spellMap[pc] = parsed;
      });
    }
    const baseMidi = 60 + rootPc + octShift;
    const midis = Array.isArray(slot.midis) && slot.midis.length
      ? slot.midis.slice()
      : ivs.map(iv => baseMidi + iv);
    const bassPc = ex.bassPc != null ? (((ex.bassPc % 12) + 12) % 12) : rootPc;
    const label = [ex.roman, ex.symbol || ex.name].filter(Boolean).join(" ");
    return {
      dur,
      rest: false,
      label,
      midis,
      spellMap,
      satbSpec: {tones: tonesAbs, bassPc, lockS: slot.lockS, lockB: slot.lockB},
    };
  }

  // 本位级数槽位
  const m = slot.m ? mxmlResolveMode(slot.m) : fallbackMode;
  const d = typeof clampDeg === "function" ? clampDeg(slot.d || 0, m) : (slot.d || 0);
  const sp = typeof spell === "function" ? spell(m, tonic) : null;
  const nSize = slot.n || (typeof chordSize === "function" ? chordSize(m, "7") : 4);
  const c = typeof chordOf === "function" ? chordOf(m, d, "7", nSize) : {tones: [0, 4, 7], sym: ""};
  const v = typeof chordVoicing === "function"
    ? chordVoicing(m, d, {voicing: "7", size: nSize, inv: slot.inv || 0, spread: slot.spread || "close"})
    : {degs: [0, 2, 4], off: [0, 4, 7]};

  const spellMap = {};
  if(sp){
    sp.forEach(s => { spellMap[s.abs] = {li: s.li, step: MXML_LETTERS[s.li], acc: s.nacc || 0}; });
  }
  const tonesAbs = c.tones.map(pc => (((tonic.pc + pc) % 12) + 12) % 12);
  const bassPc = v.degs && v.degs.length
    ? (((tonic.pc + m.pcs[v.degs[0]]) % 12) + 12) % 12
    : tonesAbs[0];
  const r0 = 60 + tonic.pc + m.pcs[d] + octShift;
  const midis = Array.isArray(slot.midis) && slot.midis.length
    ? slot.midis.slice()
    : v.off.map(off => r0 + off);
  const label = sp && sp[d] ? `${sp[d].roman} ${sp[d].name}${c.sym}` : "";

  return {
    dur,
    rest: false,
    label,
    midis,
    spellMap,
    satbSpec: {tones: tonesAbs, bassPc, lockS: slot.lockS, lockB: slot.lockB},
  };
}

/* 对单一声部/谱表拆表后的本小节切片独立重算八分符杠，杜绝拆表产生休止符导致未闭合 <beam> */
function mxmlGroupKeyForBeam(it, mt, bar){
  if(typeof meterGroupKey === "function") return meterGroupKey(it.pos, mt, bar);
  if(it.beamGroup != null) return "bg:" + it.beamGroup;
  return "bar:0";
}

function mxmlPrepareVoicePass(barItems, pickNotes, mt, bar){
  const entries = barItems.map(it => {
    const picked = it.rest ? [] : pickNotes(it.g);
    const isEighth = !it.rest && picked.length > 0 && Math.round(it.len * 2) === 1;
    return {it, picked, isEighth, beamPos: null};
  });
  let i = 0;
  while(i < entries.length){
    if(!entries[i].isEighth){ i++; continue; }
    const gk = mxmlGroupKeyForBeam(entries[i].it, mt, bar);
    let j = i + 1;
    while(j < entries.length){
      if(!entries[j].isEighth) break;
      if(mxmlGroupKeyForBeam(entries[j].it, mt, bar) !== gk) break;
      const prevEndH = Math.round((entries[j - 1].it.pos + entries[j - 1].it.len) * 2);
      if(Math.round(entries[j].it.pos * 2) !== prevEndH) break;
      j++;
    }
    if(j - i >= 2){
      for(let k = i; k < j; k++){
        entries[k].beamPos = (k === i) ? "start" : ((k === j - 1) ? "end" : "mid");
      }
    }
    i = j;
  }
  return entries;
}

/* 导出进行台 MusicXML 4.0：
   slots: 槽位数组（跳过 null/undefined）；mode: 当前调式；tonic: 主音；
   opts: {meter, bpm, title, satb, four, layout: "single"|"grand"|"satb4", oct} */
function buildMusicXmlDeck(slots, mode, tonic, opts){
  const o = opts || {};
  const m = mxmlResolveMode(mode);
  const t = mxmlResolveTonic(tonic);
  const mt = mxmlResolveMeter(o.meter || "4/4");
  const bar = typeof barBeats === "function" ? barBeats(mt) : (mt.barLen || 4);
  const barDiv = Math.max(1, Math.round(bar * MXML_DIVISIONS));
  const fifths = typeof keyFifthsFor === "function" ? keyFifthsFor(m, t) : 0;
  const flat = fifths < 0;
  const keyMode = (typeof isMinorRef === "function" && isMinorRef(m)) ? "minor" : "major";
  const bpm = o.bpm || 96;
  const octShift = (o.oct || 0) * 12;

  const layout = o.layout || (o.four ? "satb4" : "grand");
  const useSatb = !!(o.satb || layout === "satb4");

  const activeSlots = (slots || []).filter(s => s != null);
  const resolved = activeSlots.length
    ? activeSlots.map(s => mxmlResolveDeckSlot(s, m, t, octShift, flat))
    : [{dur: bar, rest: true, label: "", midis: [], spellMap: null, satbSpec: null}];

  // 计算 SATB 配声（支持 lockS / lockB）
  let satbVs = null;
  if(useSatb && typeof satbSequence === "function"){
    const specs = resolved.map(r => r.rest ? null : r.satbSpec);
    satbVs = satbSequence(specs, {tonic: t.pc});
  }

  // 把每个槽位的 MIDI 转成带精确拼写的音符对象
  const groups = resolved.map((r, idx) => {
    if(r.rest){
      return {dur: r.dur, rest: true, label: "", notes: [], satb: null};
    }
    if(useSatb){
      const candV = activeSlots[idx] && (activeSlots[idx].satbFix || activeSlots[idx].satb);
      const hasCand = candV && ["S", "A", "T", "B"].every(k => typeof candV[k] === "number" && isFinite(candV[k]));
      const rawV = hasCand ? candV : (satbVs && satbVs[idx]);
      if(rawV){
        const satb = {
          S: mxmlSpellMidi(rawV.S + octShift, r.spellMap, flat),
          A: mxmlSpellMidi(rawV.A + octShift, r.spellMap, flat),
          T: mxmlSpellMidi(rawV.T + octShift, r.spellMap, flat),
          B: mxmlSpellMidi(rawV.B + octShift, r.spellMap, flat),
        };
        return {dur: r.dur, rest: false, label: r.label, notes: [satb.B, satb.T, satb.A, satb.S], satb};
      }
    }
    const notes = (r.midis || []).map(midi => mxmlSpellMidi(midi, r.spellMap, flat));
    return {dur: r.dur, rest: false, label: r.label, notes, satb: null};
  });

  const plan = typeof planMeter === "function"
    ? planMeter(groups, mt)
    : {items: groups.map((g, gi) => ({g, gi, pos: gi * g.dur, len: g.dur, rest: g.rest, tieIn: false, tieOut: false, beamGroup: null, beamPos: null})),
       total: groups.reduce((s, g) => s + g.dur, 0), bar, bars: 1};
  const buckets = mxmlBucketByBar(plan);
  const tonicStr = typeof noteName === "function" ? noteName(t.li, t.acc) : MXML_LETTERS[t.li || 0];
  const title = o.title || `${tonicStr} ${m.cn || m.n || m.id} · 进行`;

  // ── 布局 1：四行谱 SATB（P1 Soprano / P2 Alto / P3 Tenor / P4 Bass）──
  if(layout === "satb4"){
    const voicesDef = [
      {id: "P1", key: "S", name: "Soprano", abbr: "S.", clef: {sign: "G", line: 2}},
      {id: "P2", key: "A", name: "Alto",    abbr: "A.", clef: {sign: "G", line: 2}},
      {id: "P3", key: "T", name: "Tenor",   abbr: "T.", clef: {sign: "G", line: 2, octChange: -1}},
      {id: "P4", key: "B", name: "Bass",    abbr: "B.", clef: {sign: "F", line: 4}},
    ];
    const partListLines = [
      `    <part-group type="start" number="1">`,
      `      <group-symbol>bracket</group-symbol>`,
      `      <group-barline>yes</group-barline>`,
      `    </part-group>`,
    ];
    voicesDef.forEach(vd => {
      partListLines.push(
        `    <score-part id="${vd.id}">`,
        `      <part-name>${vd.name}</part-name>`,
        `      <part-abbreviation>${vd.abbr}</part-abbreviation>`,
        `    </score-part>`
      );
    });
    partListLines.push(`    <part-group type="stop" number="1"/>`);

    const partsXml = voicesDef.map((vd, pIdx) => {
      const measures = buckets.map((barItems, bIdx) => {
        const barStart = bIdx * bar;
        const barEnd = (bIdx + 1) * bar;
        const lines = [`    <measure number="${bIdx + 1}">`];
        if(bIdx === 0){
          lines.push(mxmlAttributesXml({
            fifths, keyMode,
            beats: mt.num || mt.beats,
            beatType: mt.den || mt.unit,
            staves: 1,
            clefs: [vd.clef],
          }));
          if(pIdx === 0) lines.push(mxmlTempoDirection(bpm));
        }
        const barAcc = {};
        let curPos = barStart;
        const passEntries = mxmlPrepareVoicePass(
          barItems,
          g => g.satb ? [g.satb[vd.key]] : (pIdx === 0 ? g.notes : []),
          mt,
          bar
        );
        for(const ent of passEntries){
          const it = ent.it;
          if(pIdx === 0 && !it.rest && !it.tieIn && it.g.label){
            lines.push(mxmlLabelDirection(it.g.label, null));
          }
          if(it.rest || !ent.picked.length){
            lines.push(mxmlRenderRest(it.len, 1, null, "      "));
          } else {
            lines.push(mxmlRenderChordNotes(ent.picked, Object.assign({}, it, {beamPos: ent.beamPos}), {
              voice: 1, staff: null, stem: null, fifths, barAcc, indent: "      "
            }));
          }
          curPos = Math.round((it.pos + it.len) * 2) / 2;
        }
        lines.push(...mxmlPadTrailingRests(curPos, barEnd, bar, 1, null, "      "));
        if(bIdx === buckets.length - 1){
          lines.push(`      <barline location="right"><bar-style>light-heavy</bar-style></barline>`);
        }
        lines.push(`    </measure>`);
        return lines.join("\n");
      });
      return `  <part id="${vd.id}">\n${measures.join("\n")}\n  </part>`;
    }).join("\n");

    return mxmlWrapDocument(title, partListLines.join("\n"), partsXml);
  }

  // ── 布局 2：单谱表（高音或低音）──
  if(layout === "single"){
    const clef = o.clef === "bass" ? {sign: "F", line: 4} : {sign: "G", line: 2};
    const measures = buckets.map((barItems, bIdx) => {
      const barStart = bIdx * bar;
      const barEnd = (bIdx + 1) * bar;
      const lines = [`    <measure number="${bIdx + 1}">`];
      if(bIdx === 0){
        lines.push(mxmlAttributesXml({
          fifths, keyMode,
          beats: mt.num || mt.beats,
          beatType: mt.den || mt.unit,
          staves: 1,
          clefs: [clef],
        }));
        lines.push(mxmlTempoDirection(bpm));
      }
      const barAcc = {};
      let curPos = barStart;
      for(const it of barItems){
        if(!it.rest && !it.tieIn && it.g.label){
          lines.push(mxmlLabelDirection(it.g.label, null));
        }
        if(it.rest){
          lines.push(mxmlRenderRest(it.len, 1, null, "      "));
        } else {
          lines.push(mxmlRenderChordNotes(it.g.notes, it, {
            voice: 1, staff: null, stem: null, fifths, barAcc, indent: "      "
          }));
        }
        curPos = Math.round((it.pos + it.len) * 2) / 2;
      }
      lines.push(...mxmlPadTrailingRests(curPos, barEnd, bar, 1, null, "      "));
      if(bIdx === buckets.length - 1){
        lines.push(`      <barline location="right"><bar-style>light-heavy</bar-style></barline>`);
      }
      lines.push(`    </measure>`);
      return lines.join("\n");
    });
    const partList = `    <score-part id="P1">\n      <part-name>Progression</part-name>\n    </score-part>`;
    return mxmlWrapDocument(title, partList, `  <part id="P1">\n${measures.join("\n")}\n  </part>`);
  }

  // ── 布局 3：大谱表（Piano / SATB 2-staff Grand Staff）──
  const measures = buckets.map((barItems, bIdx) => {
    const barStart = bIdx * bar;
    const barEnd = (bIdx + 1) * bar;
    const lines = [`    <measure number="${bIdx + 1}">`];
    if(bIdx === 0){
      lines.push(mxmlAttributesXml({
        fifths, keyMode,
        beats: mt.num || mt.beats,
        beatType: mt.den || mt.unit,
        staves: 2,
        clefs: [
          {number: 1, sign: "G", line: 2},
          {number: 2, sign: "F", line: 4},
        ],
      }));
      lines.push(mxmlTempoDirection(bpm));
    }

    const emitVoicePass = (voiceNum, staffNum, stemDir, pickNotes, emitLabels) => {
      const barAcc = {};
      let curPos = barStart;
      const passEntries = mxmlPrepareVoicePass(barItems, pickNotes, mt, bar);
      for(const ent of passEntries){
        const it = ent.it;
        if(emitLabels && !it.rest && !it.tieIn && it.g.label){
          lines.push(mxmlLabelDirection(it.g.label, staffNum));
        }
        if(it.rest || !ent.picked.length){
          lines.push(mxmlRenderRest(it.len, voiceNum, staffNum, "      "));
        } else {
          lines.push(mxmlRenderChordNotes(ent.picked, Object.assign({}, it, {beamPos: ent.beamPos}), {
            voice: voiceNum, staff: staffNum, stem: stemDir, fifths, barAcc, indent: "      "
          }));
        }
        curPos = Math.round((it.pos + it.len) * 2) / 2;
      }
      lines.push(...mxmlPadTrailingRests(curPos, barEnd, bar, voiceNum, staffNum, "      "));
    };

    if(useSatb){
      // SATB 大谱表：高音谱表（声部 1=S 上行符干, 声部 2=A 下行符干），低音谱表（声部 5=T 上行, 声部 6=B 下行）
      emitVoicePass(1, 1, "up",   g => g.satb ? [g.satb.S] : [], true);
      lines.push(`      <backup><duration>${barDiv}</duration></backup>`);
      emitVoicePass(2, 1, "down", g => g.satb ? [g.satb.A] : [], false);
      lines.push(`      <backup><duration>${barDiv}</duration></backup>`);
      emitVoicePass(5, 2, "up",   g => g.satb ? [g.satb.T] : [], false);
      lines.push(`      <backup><duration>${barDiv}</duration></backup>`);
      emitVoicePass(6, 2, "down", g => g.satb ? [g.satb.B] : [], false);
    } else {
      // 钢琴大谱表：C4(60) 及以上走高音谱表，以下走低音谱表
      emitVoicePass(1, 1, null, g => g.notes.filter(n => n.midi >= 60), true);
      lines.push(`      <backup><duration>${barDiv}</duration></backup>`);
      emitVoicePass(2, 2, null, g => g.notes.filter(n => n.midi < 60), false);
    }

    if(bIdx === buckets.length - 1){
      lines.push(`      <barline location="right"><bar-style>light-heavy</bar-style></barline>`);
    }
    lines.push(`    </measure>`);
    return lines.join("\n");
  });

  const partList = [
    `    <score-part id="P1">`,
    `      <part-name>${useSatb ? "SATB" : "Piano"}</part-name>`,
    `    </score-part>`,
  ].join("\n");
  return mxmlWrapDocument(title, partList, `  <part id="P1">\n${measures.join("\n")}\n  </part>`);
}
