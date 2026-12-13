/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 五线谱渲染：SMuFL（Bravura）字形 + 雕版度量 —— 纯函数，输入 groups/opts，输出 SVG 片段 */

/* 单位约定：1 步（相邻线/间）= HALF = 5 单位；1 间（两条线之间）= 2 步 = 1 sp = 10 单位。
   Bravura 的 em = 4 sp，所以字号 = 4*10 = 40；字形以「音符所在线/间」为基线。 */
const SP = 10, HALF = 5, FONT = 40;
const G = {
  gClef: "\uE050", fClef: "\uE062",
  sharp: "\uE262", flat: "\uE260", natural: "\uE261",
  doubleSharp: "\uE263", doubleFlat: "\uE264",
  nhBlack: "\uE0A4", nhHalf: "\uE0A3", nhWhole: "\uE0A2",
  brace: "\uE000",
  // 拍号数字（U+E080–U+E089）与休止符、附点
  ts0: "\uE080", ts1: "\uE081", ts2: "\uE082", ts3: "\uE083", ts4: "\uE084",
  ts5: "\uE085", ts6: "\uE086", ts7: "\uE087", ts8: "\uE088", ts9: "\uE089",
  restWhole: "\uE4E3", restHalf: "\uE4E4", restQuarter: "\uE4E5", restEighth: "\uE4E6",
  flag8Up: "\uE240", flag8Down: "\uE241",
  augDot: "\uE1E7",
};
const MET = {
  staffLine: 0.13 * SP, stem: 0.12 * SP, ledger: 0.16 * SP, ledgerExt: 0.4 * SP,
  noteW: 1.18 * SP, wholeW: 1.688 * SP, noteH: 0.5 * SP, stemLen: 3.5 * SP,
  beamThick: 0.5 * SP, flagW: 1.15 * SP,
  accSharpW: 0.996 * SP, accFlatW: 0.904 * SP, accNatW: 0.672 * SP,
  accDoubleSharpW: 0.996 * SP, accDoubleFlatW: 1.62 * SP,
  braceW: 0.278 * SP, braceH: 3.997 * SP,
  // Bravura 实测：♭ 的墨迹重心在基线之上 0.52sp，而雕版要的是「碗」落在音符位置
  // （碗约占 -0.7sp…+0.9sp，中心 ≈ +0.1sp），所以只需下移 0.1sp
  flatDrop: 0.1 * SP,

};
const STAVES = {
  treble: {glyph: G.gClef, bot: 30, top: 38, anchor: 32, kshift: 0, clefW: 2.684 * SP},
  bass:   {glyph: G.fClef, bot: 18, top: 26, anchor: 24, kshift: -14, clefW: 2.736 * SP},
};

function staffShift(rootMidi, offs){
  if(!offs || !offs.length) return 0;
  const mid = rootMidi + (offs[0] + offs[offs.length-1]) / 2;
  return Math.round((67 - mid) / 12) * 12;
}

/* 标准记谱临时记号：调号/小节内已生效记号只决定「要不要画」，
   真正画什么记号由音符的绝对升降值 nacc 决定（含重升 U+E263 / 重降 U+E264）。 */
function accSpec(nacc, activeAcc){
  const a = nacc || 0, k = activeAcc || 0;
  if(a === k) return null;
  if(a === 0) return {glyph: G.natural, w: MET.accNatW, drop: 0};
  if(a === 1) return {glyph: G.sharp, w: MET.accSharpW, drop: 0};
  if(a === -1) return {glyph: G.flat, w: MET.accFlatW, drop: MET.flatDrop};
  if(a === 2) return {glyph: G.doubleSharp, w: MET.accDoubleSharpW, drop: 0};
  if(a === -2) return {glyph: G.doubleFlat, w: MET.accDoubleFlatW, drop: MET.flatDrop};
  if(a > 2) return {glyph: G.doubleSharp + G.sharp.repeat(a - 2),
    w: MET.accDoubleSharpW + MET.accSharpW * (a - 2), drop: 0};
  return {glyph: G.doubleFlat + G.flat.repeat(-a - 2),
    w: MET.accDoubleFlatW + MET.accFlatW * (-a - 2), drop: MET.flatDrop};
}

function activeAccFor(n, f, barAcc){
  if(barAcc && barAcc[n.step] !== undefined) return barAcc[n.step];
  return keySigAcc(f, n.li);
}

/* 一个音符要带什么记号、占多宽：调号或同小节已有且一致的不画 */
function staffAccW(n, f, barAcc){
  const sp = accSpec(n.nacc, activeAccFor(n, f, barAcc));
  return sp ? sp.w : 0;
}

/* 计算整组谱面相对调号 f 的「不同音级临时记号数」（非七声不再恒为 0，折行不重复累加） */
function staffAccCost(groups, f){
  const seen = new Set();
  let c = 0;
  for(const g of (groups || [])){
    for(const n of (g.notes || [])){
      const key = n.li + ":" + (n.nacc || 0);
      if(seen.has(key)) continue;
      seen.add(key);
      if((n.nacc || 0) !== keySigAcc(f, n.li)) c++;
    }
  }
  return c;
}

function tsGlyph(d){
  return String(d).split("").map(ch => G["ts" + ch] || G.ts4).join("");
}

function meterNum(meter){
  if(!meter) return 4;
  if(meter.num != null) return meter.num;
  if(meter.beats != null) return meter.beats;
  if(typeof meter.id === "string" && meter.id.includes("/")) return parseInt(meter.id.split("/")[0], 10) || 4;
  return 4;
}

function meterDen(meter){
  if(!meter) return 4;
  if(meter.den != null) return meter.den;
  if(meter.unit != null) return meter.unit;
  if(typeof meter.id === "string" && meter.id.includes("/")) return parseInt(meter.id.split("/")[1], 10) || 4;
  return 4;
}

function isBarBoundary(pos, bar){
  if(!bar || bar <= 0) return false;
  const r = ((pos % bar) + bar) % bar;
  return r < 1e-6 || Math.abs(r - bar) < 1e-6;
}

function isEighthLen(len){
  return typeof len === "number" && len > 0 && Math.abs(len - 0.5) < 1e-6;
}

function groupMidisAttr(g){
  if(!g) return "";
  if(Array.isArray(g.midis) && g.midis.length){
    return ` data-midis="${g.midis.join(",")}"`;
  }
  const ms = (g.notes || []).filter(n => typeof n.midi === "number").map(n => n.midi);
  return ms.length ? ` data-midis="${ms.join(",")}"` : "";
}

/* 演奏台精排文字宽度估算与折行/和弦签解析（仅 opts.stageStyle === true 启用） */
function estSvgTextW(str, fs){
  const s = String(str == null ? "" : str);
  if(!s.length) return 0;
  const size = fs || 11;
  let units = 0;
  for(const ch of s){
    const code = ch.charCodeAt(0);
    if(code > 255 && ch !== "·" && ch !== "♯" && ch !== "♭" && ch !== "♮" && ch !== "°" && ch !== "ø" && ch !== "′"){
      units += 1.04;
    } else if(ch === "." || ch === "·" || ch === "I" || ch === "l" || ch === "|" || ch === " " || ch === "i" || ch === "'" || ch === "′"){
      units += 0.36;
    } else if(ch === "M" || ch === "W" || ch === "♯" || ch === "♭" || ch === "♮" || ch === "#" || ch === "b" || ch === "(" || ch === ")" || ch === "/" || ch === "°" || ch === "ø"){
      units += 0.78;
    } else {
      units += 0.62;
    }
  }
  return units * size * 1.12;
}

function splitNoteSubLines(sub){
  const raw = String(sub == null ? "" : sub).trim();
  if(!raw) return [];
  if(!raw.includes("·")) return [raw];
  const parts = raw.split(/\s*·\s*/).filter(Boolean);
  if(parts.length <= 1) return [raw];
  const fullLine = parts.join(" · ");
  if(parts.length <= 3 && estSvgTextW(fullLine, 8.8) <= 92) return [fullLine];
  const mid = Math.ceil(parts.length / 2);
  return [parts.slice(0, mid).join(" · "), parts.slice(mid).join(" · ")];
}

function parseStageChordLabel(raw){
  const s = String(raw == null ? "" : raw).trim();
  if(!s) return {root: "", qual: "", tension: "", slash: ""};
  if(/^[A-G](?:𝄪|𝄫|[♯♭#b]{1,2})?\d$/.test(s)){
    return {root: s, qual: "", tension: "", slash: ""};
  }
  let main = s, slash = "";
  const slIdx = s.lastIndexOf("/");
  if(slIdx > 0){
    const after = s.slice(slIdx);
    if(/^\/[A-G](?:𝄪|𝄫|[♯♭#b]{1,2})?$/.test(after)){
      main = s.slice(0, slIdx);
      slash = after;
    }
  }
  const rm = main.match(/^([A-G](?:𝄪|𝄫|[♯♭#b]{1,2})?)(.*)$/);
  if(!rm){
    return {root: main, qual: "", tension: "", slash};
  }
  const root = rm[1];
  const rest = rm[2] || "";
  const pm = rest.match(/^([^(]*)(\([^)]+\).*)$/);
  if(pm){
    return {root, qual: pm[1], tension: pm[2], slash};
  }
  return {root, qual: rest, tension: "", slash};
}

function stageColTextHalfW(g){
  if(!g) return 0;
  let halfW = 0;
  if(g.label){
    const tagW = Math.max(32, estSvgTextW(g.label, 16.5) + 16);
    halfW = Math.max(halfW, (tagW + 14) / 2);
  }
  if(g.func){
    if(g.label){
      halfW = Math.max(halfW, (estSvgTextW(g.func, 11.0) + 20) / 2);
    } else {
      const fTagW = Math.max(32, estSvgTextW(g.func, 14.5) + 16);
      halfW = Math.max(halfW, (fTagW + 14) / 2);
    }
  }
  if(g.sub){
    const lines = splitNoteSubLines(g.sub);
    let maxLineW = 0;
    for(const ln of lines){
      const w = estSvgTextW(ln, 8.8);
      if(w > maxLineW) maxLineW = w;
    }
    if(maxLineW > 0) halfW = Math.max(halfW, (maxLineW + 18) / 2);
  }
  return halfW;
}

function resolveSatbVoices(notes, clef){
  const upDef = clef === "bass" ? "T" : "S";
  const dnDef = clef === "bass" ? "B" : "A";
  const isUpVoice = v => v === "S" || v === "T";
  if(notes.length === 1){
    const v = notes[0].voice || upDef;
    return [{idx: 0, up: isUpVoice(v), voice: v, step: notes[0].step}];
  }
  if(notes.length === 2){
    const v0 = notes[0].voice, v1 = notes[1].voice;
    let upIdx, dnIdx;
    if(v0 || v1){
      if(v0 && isUpVoice(v0)){ upIdx = 0; dnIdx = 1; }
      else if(v1 && isUpVoice(v1)){ upIdx = 1; dnIdx = 0; }
      else if(v0){ dnIdx = 0; upIdx = 1; }
      else { dnIdx = 1; upIdx = 0; }
    } else if(notes[0].step >= notes[1].step){
      upIdx = 0; dnIdx = 1;
    } else {
      upIdx = 1; dnIdx = 0;
    }
    return [
      {idx: upIdx, up: true, voice: notes[upIdx].voice || upDef, step: notes[upIdx].step},
      {idx: dnIdx, up: false, voice: notes[dnIdx].voice || dnDef, step: notes[dnIdx].step},
    ];
  }
  return null;
}

/* 计算单个和弦（以 cx = 0 为基准）的符头错位、附点、临时记号碰撞布局与左右伸展宽度。
   绘图与列宽测量共用同一份几何，彻底杜绝临时记号左溢碰撞前音符或调号/拍号。 */
function chordLayout(g, ctx){
  const notes = (g && g.notes) ? g.notes : [];
  if(!notes.length){
    return {up: true, dxs: [], headWs: [], accPlaced: [], dotLayout: [], splitStems: null,
      leftNeed: 0.9 * SP, rightNeed: 0.9 * SP, loS: 0, hiS: 0};
  }
  const BOT = ctx.BOT, TOP = ctx.TOP, f = ctx.f;
  const barAcc = ctx.barAcc || null;
  const skipAcc = !!ctx.skipAcc;
  const steps = notes.map(n => n.step);
  const loS = Math.min(...steps), hiS = Math.max(...steps);
  const up = ctx.forceUp !== undefined ? !!ctx.forceUp : ((loS + hiS) / 2 < (BOT + TOP) / 2);

  const hasWhole = notes.some(n => n.whole);
  const headWs = notes.map(n => n.whole ? MET.wholeW : MET.noteW);
  const baseW = hasWhole ? MET.wholeW : MET.noteW;
  const off = baseW / 2;
  // 全音符宽 1.688sp 必须用足够步距避免重叠；普通符头与符干紧密贴合无裂缝
  const OFF = hasWhole ? (MET.wholeW + 0.14 * SP) : (MET.noteW - MET.stem * 0.25);

  const dxs = new Array(notes.length).fill(0);
  let splitStems = null;

  if(ctx.splitVoices && notes.length >= 1 && notes.length <= 2){
    const vs = resolveSatbVoices(notes, ctx.clef || "treble");
    if(vs && vs.length === 2){
      const u = vs[0], d = vs[1];
      const diff = u.step - d.step;
      // 同度与二度：上声部（符干向上）在左、下声部（符干向下）在右，双符干自然贴合中缝无碰撞
      if(Math.abs(diff) <= 1){
        dxs[u.idx] = 0;
        dxs[d.idx] = OFF;
      }
      splitStems = [
        {idx: u.idx, up: true, voice: u.voice, step: u.step, dx: dxs[u.idx]},
        {idx: d.idx, up: false, voice: d.voice, step: d.step, dx: dxs[d.idx]},
      ];
    } else if(vs && vs.length === 1){
      splitStems = [{idx: vs[0].idx, up: vs[0].up, voice: vs[0].voice, step: vs[0].step, dx: 0}];
    }
  } else {
    /* 相邻二度与同度（SATB 同音 / 半音同字母异升降）：
       规范 1.9.4.1「下面的符头在符干左侧，上面的符头在符干右侧」；
       三音以上音簇沿符干起点交替，下行时顶音贴符干主侧（(j-q)%2===1）。 */
    const asc = notes.map((n, i) => ({n, i}))
      .sort((a, b) => (a.n.step - b.n.step) || ((a.n.nacc || 0) - (b.n.nacc || 0)) || (a.i - b.i));
    for(let k = 0; k < asc.length; ){
      let j = k;
      while(j + 1 < asc.length && asc[j + 1].n.step - asc[j].n.step <= 1) j++;
      if(j > k){
        for(let q = k; q <= j; q++){
          const far = up ? ((q - k) % 2 === 1) : ((j - q) % 2 === 1);
          dxs[asc[q].i] = far ? (up ? OFF : -OFF) : 0;
        }
      }
      k = j + 1;
    }
  }

  // 相对垂直坐标（与绝对 hi/padT 无关，仅差值参与碰撞判定）
  const yRel = s => -s * HALF;
  const headBoxes = notes.map((n, i) => {
    const hw = headWs[i] / 2;
    return {
      idx: i, step: n.step, hx: dxs[i], hw: hw,
      x0: dxs[i] - hw, x1: dxs[i] + hw,
      y0: yRel(n.step) - 0.5 * SP, y1: yRel(n.step) + 0.5 * SP,
    };
  });

  // 临时记号碰撞排布：优先贴符头左侧，撞到其他符头或已放记号时直接跳至冲突盒左缘
  const accNeed = [];
  if(!skipAcc){
    notes.forEach((n, i) => {
      const sp = accSpec(n.nacc, activeAccFor(n, f, barAcc));
      if(!sp) return;
      accNeed.push({
        idx: i, step: n.step, hx: dxs[i], hw: headWs[i] / 2,
        glyph: sp.glyph, w: sp.w, drop: sp.drop, yR: yRel(n.step) + sp.drop,
      });
    });
  }
  accNeed.sort((a, b) => (b.step - a.step) || (a.hx - b.hx));
  const placed = [];
  const accPlaced = [];
  for(const a of accNeed){
    const hTop = a.yR - 1.35 * SP, hBot = a.yR + 1.35 * SP;
    let x = a.hx - a.hw - 0.45 * SP - a.w;
    for(let guard = 0; guard < 16; guard++){
      let minBlock = Infinity;
      for(const h of headBoxes){
        if(h.idx === a.idx) continue;
        if(x < h.x1 + 0.15 * SP && x + a.w > h.x0 - 0.15 * SP && hBot > h.y0 && hTop < h.y1){
          if(h.x0 - 0.15 * SP < minBlock) minBlock = h.x0 - 0.15 * SP;
        }
      }
      for(const p2 of placed){
        if(x < p2.x1 + 0.05 * SP && x + a.w > p2.x0 - 0.05 * SP && hBot > p2.y0 && hTop < p2.y1){
          if(p2.x0 < minBlock) minBlock = p2.x0;
        }
      }
      if(minBlock === Infinity) break;
      const nextX = minBlock - 0.22 * SP - a.w;
      x = nextX < x - 0.5 ? nextX : (x - a.w - 0.22 * SP);
    }
    placed.push({x0: x, x1: x + a.w, y0: hTop, y1: hBot});
    accPlaced.push({idx: a.idx, step: a.step, x: x, drop: a.drop, glyph: a.glyph, w: a.w});
  }

  // 附点：所有附点统一落在最右符头右侧，避免落进二度错位符头内部，并避开相邻间重叠
  const dotLayout = [];
  let maxRight = Math.max(...headBoxes.map(h => h.x1));
  if(ctx.dots){
    const dotX = maxRight + 0.42 * SP;
    const usedDot = new Set();
    const desc = notes.map((n, i) => ({n, i})).sort((a, b) => b.n.step - a.n.step);
    for(const {n} of desc){
      let ds = n.step + (n.step % 2 === 0 ? 1 : 0);
      if(usedDot.has(ds)){
        if(n.step % 2 === 0 && !usedDot.has(n.step - 1)) ds = n.step - 1;
        else if(!usedDot.has(ds + 2)) ds = ds + 2;
      }
      usedDot.add(ds);
      dotLayout.push({step: ds, x: dotX});
    }
    maxRight = Math.max(maxRight, dotX + (ctx.dots - 1) * 0.45 * SP + 0.45 * SP);
  }

  let minLeft = Math.min(...headBoxes.map(h => h.x0));
  if(loS < BOT || hiS > TOP){
    minLeft = Math.min(minLeft, Math.min(...headBoxes.map(h => h.x0)) - MET.ledgerExt);
    maxRight = Math.max(maxRight, Math.max(...headBoxes.map(h => h.x1)) + MET.ledgerExt);
  }
  if(ctx.flag){
    if(splitStems){
      for(const vs of splitStems){
        const sx = vs.up ? (vs.dx + headWs[vs.idx] / 2) : (vs.dx - headWs[vs.idx] / 2);
        maxRight = Math.max(maxRight, sx + MET.flagW);
      }
    } else if(up){
      maxRight = Math.max(maxRight, MET.noteW / 2 + MET.flagW);
    }
  }
  for(const p of placed) if(p.x0 < minLeft) minLeft = p.x0;

  return {
    up, dxs, headWs, off, accPlaced, dotLayout, splitStems, loS, hiS,
    leftNeed: Math.max(0.8 * SP, -minLeft + 0.45 * SP),
    rightNeed: Math.max(0.8 * SP, maxRight + 0.45 * SP),
  };
}

function drawStaff(groups, opts){
  opts = opts || {};
  if(opts.meter && (opts.plan || groups.some(g => g.dur))) return drawStaffMetered(groups, opts);
  const SV = STAVES[opts.clef || "treble"];
  const K = opts.scale || 1.75;
  const slotW = opts.slotW || 46;
  const TOP = SV.top, BOT = SV.bot;
  const all = groups.flatMap(g => g.notes || []);
  const ks = opts.fixedF !== undefined ? {f: opts.fixedF, cost: 0} : bestKeySig(opts.keyNotes || all);
  const f = ks.f;
  const nAcc = Math.abs(f);
  const ksGap = 16, ksStep = f > 0 ? 10 : 11.2;
  const clefW = opts.clefW || SV.clefW;
  const left = 14 + clefW + ksGap + nAcc * ksStep + 14;
  const right = 20;

  /* 非对称槽宽 {leftW, rightW}：按真实临时记号左伸展和符头/附点右伸展分配 cx0，
     彻底消除密集升降号向左撞穿前一组符头或调号。 */
  const splitVoices = !!(opts.satb || opts.splitVoices);
  const stageStyle = opts.stageStyle === true;
  const clefName = opts.clef || "treble";
  const layouts = groups.map(g => chordLayout(g, {BOT, TOP, f, splitVoices, clef: clefName}));
  const colLeftNeeds = Array.isArray(opts.colLeftNeeds) ? opts.colLeftNeeds : null;
  const colRightNeeds = Array.isArray(opts.colRightNeeds) ? opts.colRightNeeds : null;
  const geo = layouts.map((L, i) => {
    const textHalf = stageStyle ? stageColTextHalfW(groups[i]) : 0;
    const lNeed = Math.max((colLeftNeeds && colLeftNeeds[i] != null) ? colLeftNeeds[i] : L.leftNeed, textHalf);
    const rNeed = Math.max((colRightNeeds && colRightNeeds[i] != null) ? colRightNeeds[i] : L.rightNeed, textHalf);
    const need = lNeed + rNeed;
    const w = Math.max(slotW, need + 0.4 * SP);
    const extra = w - need;
    const leftW = lNeed + extra * 0.5;
    return {w, leftW, cx0: 0};
  });
  let curW = left;
  for(const it of geo){ it.cx0 = curW + it.leftW; curW += it.w; }
  const W = curW + right;
  let minS = all.length ? Math.min(...all.map(n => n.step), BOT) : BOT;
  let maxS = all.length ? Math.max(...all.map(n => n.step), TOP) : TOP;
  if(stageStyle){
    groups.forEach((g, gi) => {
      const notes = (g && g.notes) || [];
      if(!notes.length) return;
      const L = layouts[gi];
      if(L.splitStems && L.splitStems.length){
        for(const vs of L.splitStems){
          if(notes[vs.idx] && notes[vs.idx].whole) continue;
          if(vs.up) maxS = Math.max(maxS, Math.max(vs.step + 7, BOT + 4));
          else minS = Math.min(minS, Math.min(vs.step - 7, BOT + 4));
        }
      } else if(!notes.every(n => n.whole)){
        if(L.up) maxS = Math.max(maxS, Math.max(L.hiS + 7, BOT + 4));
        else minS = Math.min(minS, Math.min(L.loS - 7, BOT + 4));
      }
    });
  }
  const lo = minS - 3, hi = maxS + 3;
  const hasStageLabel = stageStyle && groups.some(g => g && g.label);
  const hasStageFunc = stageStyle && groups.some(g => g && g.func);
  const maxStageSubLines = stageStyle
    ? groups.reduce((mx, g) => Math.max(mx, (g && g.sub) ? splitNoteSubLines(g.sub).length : 0), 0)
    : 0;
  let padT = opts.padTop != null ? opts.padTop : 25;
  let padB = opts.padBot != null ? opts.padBot : 27;
  if(hasStageLabel && hasStageFunc && padT < 58) padT = 58;
  else if((hasStageLabel || hasStageFunc) && padT < 46) padT = 46;
  if(maxStageSubLines > 0){
    const wantBot = maxStageSubLines >= 2 ? 44 : 32;
    if(padB < wantBot) padB = wantBot;
  }
  const H = (hi - lo) * HALF + padT + padB;
  const y = s => (hi - s) * HALF + padT;
  let o = "";

  /* 谱线 + 两端小节线 */
  for(let s = BOT; s <= TOP; s += 2)
    o += `<line class="sl" x1="12" y1="${y(s)}" x2="${W-12}" y2="${y(s)}"/>`;
  o += `<line class="bl" x1="${W-12}" y1="${y(TOP)}" x2="${W-12}" y2="${y(BOT)}"/>`;

  /* 谱号：基线落在 G 线（高音）/ F 线（低音） */
  o += `<text class="clef" x="14" y="${y(SV.anchor)}">${SV.glyph}</text>`;

  /* 调号：高音谱位置；低音谱整体下移 14 步（两个八度） */
  for(let i = 0; i < nAcc; i++){
    const li = f > 0 ? SHARP_ORDER[i] : FLAT_ORDER[i];
    const st = f > 0 ? SHARP_STEP[li] : FLAT_STEP[li];
    const gx = 14 + clefW + ksGap + i * ksStep;
    const ky = y(st + SV.kshift) + (f < 0 ? MET.flatDrop : 0);
    o += `<text class="ksig" x="${gx}" y="${ky}">${f > 0 ? G.sharp : G.flat}</text>`;
  }

  const giOff = opts.giOffset || 0;
  const colX = [];
  const notePos = {};
  groups.forEach((g, gi) => {
    const cx = geo[gi].cx0;
    const L = layouts[gi];
    colX[gi] = cx;
    const gNotes = (g && g.notes) ? g.notes : [];
    if(gNotes.length){
      const vs = splitVoices ? resolveSatbVoices(gNotes, clefName) : null;
      const vByIdx = {};
      if(vs) vs.forEach(item => { vByIdx[item.idx] = item.voice; });
      notePos[giOff + gi] = gNotes.map((n, ni) => ({
        x: cx + (L.dxs[ni] || 0), y: y(n.step), step: n.step,
        voice: n.voice || vByIdx[ni] || null,
      }));
    }
    const body = paintChord(g, cx, {BOT: BOT, TOP: TOP, y: y, f: f, layout: L});
    // mark：给每组包一个带全局唯一序号的 <g>，播放时按序号高亮并支持点击试听
    o += opts.mark ? `<g class="ch" data-gi="${giOff + gi}"${groupMidisAttr(g)}>${body}</g>` : body;
    // label/sub 可能来自 URL 或备份导入的借用和弦，拼进 SVG 文本节点前必须转义
    if(stageStyle){
      if(g.label){
        const tagW = Math.max(32, estSvgTextW(g.label, 16.5) + 16);
        const tagH = 25;
        const tagX = cx - tagW / 2;
        const tagY = 3;
        const tagCls = g.active ? "ptq-tag-bg is-active" : "ptq-tag-bg";
        const parsed = parseStageChordLabel(g.label);
        let spans = "";
        if(parsed.root) spans += `<tspan font-size="16.5" style="font-size:16.5px" class="ptq-chord-root">${escapeHtml(parsed.root)}</tspan>`;
        if(parsed.qual) spans += `<tspan font-size="13.8" style="font-size:13.8px" class="ptq-chord-qual">${escapeHtml(parsed.qual)}</tspan>`;
        if(parsed.tension) spans += `<tspan font-size="11.0" style="font-size:11.0px" class="ptq-chord-sup" dy="-2.8">${escapeHtml(parsed.tension)}</tspan>`;
        if(parsed.slash) spans += `<tspan font-size="12.4" style="font-size:12.4px" class="ptq-chord-slash"${parsed.tension ? ' dy="2.8"' : ""}>${escapeHtml(parsed.slash)}</tspan>`;
        o += `<rect class="${tagCls}" x="${tagX.toFixed(1)}" y="${tagY}" width="${tagW.toFixed(1)}" height="${tagH}" rx="5"/>`;
        o += `<text class="ptq-chord-lbl" x="${cx.toFixed(1)}" y="${(tagY + 18.0).toFixed(1)}">${spans}</text>`;
        if(g.func){
          const gAttr = g.funcGroup ? ` data-group="${escapeHtml(g.funcGroup)}"` : "";
          o += `<text class="ptq-func-lbl"${gAttr} font-size="11.0" style="font-size:11.0px;font-weight:650;text-anchor:middle" x="${cx.toFixed(1)}" y="${(tagY + tagH + 12.0).toFixed(1)}">${escapeHtml(g.func)}</text>`;
        }
      } else if(g.func){
        const tagW = Math.max(32, estSvgTextW(g.func, 14.5) + 16);
        const tagH = 25;
        const tagX = cx - tagW / 2;
        const tagY = 3;
        const tagCls = g.active ? "ptq-tag-bg is-active" : "ptq-tag-bg";
        const gAttr = g.funcGroup ? ` data-group="${escapeHtml(g.funcGroup)}"` : "";
        o += `<rect class="${tagCls}" x="${tagX.toFixed(1)}" y="${tagY}" width="${tagW.toFixed(1)}" height="${tagH}" rx="5"/>`;
        o += `<text class="ptq-func-lbl is-primary"${gAttr} font-size="14.5" style="font-size:14.5px;font-weight:700;text-anchor:middle" x="${cx.toFixed(1)}" y="${(tagY + 17.6).toFixed(1)}">${escapeHtml(g.func)}</text>`;
      }
      if(g.sub){
        const lines = splitNoteSubLines(g.sub);
        const baseY = maxStageSubLines >= 2 ? (H - 22) : (H - 10);
        if(lines.length === 1){
          o += `<text class="ptq-sv-notes" x="${cx.toFixed(1)}" y="${baseY.toFixed(1)}">${escapeHtml(lines[0])}</text>`;
        } else if(lines.length >= 2){
          const tspans = lines.map((ln, li) =>
            `<tspan x="${cx.toFixed(1)}"${li > 0 ? ' dy="11.5"' : ""}>${escapeHtml(ln)}</tspan>`
          ).join("");
          o += `<text class="ptq-sv-notes" x="${cx.toFixed(1)}" y="${baseY.toFixed(1)}">${tspans}</text>`;
        }
      }
    } else {
      if(g.label) o += `<text class="lab" x="${cx}" y="15">${escapeHtml(g.label)}</text>`;
      if(g.sub) o += `<text class="cnm" x="${cx}" y="${H - 9}">${escapeHtml(g.sub)}</text>`;
    }
    // 声部进行违规：在标签上方点一个小红点（只有进行台的四声部会传 warn）
    if(g.warn) o += `<circle class="warn" cx="${cx}" cy="${(g.label ? 3 : 8)}" r="2.6"/>`;
  });

  const cost = staffAccCost(groups, f);
  return {markup: `<g transform="scale(${K})">${o}</g>`, W: W * K, H: H * K, f, cost: cost,
    lineTop: y(TOP), lineBot: y(BOT), x0: 12, colX, notePos};
}

/* 一个和弦（同一列的所有符头）画成一串 SVG。顺序是硬性的：加线 → 符头 → 临时记号 → 符干，
   否则后画的线会压在符头或记号上。ctx = {BOT, TOP, y(step), f, stem, dots, barAcc, skipAcc, layout}。 */
function paintChord(g, cx, ctx){
  if(!g || !g.notes || !g.notes.length) return "";
  const BOT = ctx.BOT, TOP = ctx.TOP, y = ctx.y;
  const L = ctx.layout || chordLayout(g, ctx);
  const dxs = L.dxs, headWs = L.headWs, up = L.up, loS = L.loS, hiS = L.hiS;
  const steps = g.notes.map(n => n.step);
  let o = "";

  /* 加线：规范 1.1.4.2，按实际符头半宽（含全音符 1.688sp）覆盖每一级 */
  const need = new Set();
  for(const s of steps){
    if(s < BOT) for(let t = BOT - 2; t >= s; t -= 2) need.add(t);
    if(s > TOP) for(let t = TOP + 2; t <= s; t += 2) need.add(t);
  }
  for(const t of need){
    let x1 = Infinity, x2 = -Infinity;
    g.notes.forEach((n, i) => {
      if(t < BOT ? n.step <= t : n.step >= t){
        const hw = headWs[i] / 2;
        x1 = Math.min(x1, cx + dxs[i] - hw);
        x2 = Math.max(x2, cx + dxs[i] + hw);
      }
    });
    if(x1 === Infinity) continue;
    o += `<line class="led" x1="${x1 - MET.ledgerExt}" y1="${y(t)}" x2="${x2 + MET.ledgerExt}" y2="${y(t)}"/>`;
  }

  /* 符头 */
  const nhCls = g.hi ? "nh hi" : "nh";                      // hi = 特征音，染暖色
  g.notes.forEach((n, i) => {
    const nx = cx + dxs[i], ny = y(n.step);
    const glyph = n.whole ? G.nhWhole : (n.half ? G.nhHalf : G.nhBlack);
    const w = headWs[i];
    o += `<text class="${nhCls}" x="${nx - w/2}" y="${ny}">${glyph}</text>`;
  });

  /* 附点：统一贴在最右符头右侧，且已避开二度相邻间重合 */
  if(ctx.dots && L.dotLayout.length){
    for(const d of L.dotLayout){
      const dy = y(d.step);
      for(let k = 0; k < ctx.dots; k++)
        o += `<text class="dot" x="${cx + d.x + k * 0.45 * SP}" y="${dy}">${G.augDot}</text>`;
    }
  }

  /* 临时记号 */
  for(const a of L.accPlaced){
    o += `<text class="acc" x="${cx + a.x}" y="${y(a.step) + a.drop}">${a.glyph}</text>`;
  }

  /* 符干与孤立八分符尾：从最外侧符头起至少 3.5sp（极端加线音延伸至中线）；全音符没有符干 */
  if(ctx.stem !== false){
    const midY = y(BOT + 4);
    if(L.splitStems && L.splitStems.length){
      for(const vs of L.splitStems){
        const note = g.notes[vs.idx];
        if(note && note.whole) continue;
        const stemOff = (L.headWs[vs.idx] || MET.noteW) / 2;
        const nx = cx + vs.dx;
        const stemX = vs.up ? nx + stemOff - MET.stem / 2 : nx - stemOff + MET.stem / 2;
        const customTip = ctx.splitTips && ctx.splitTips[vs.voice] != null ? ctx.splitTips[vs.voice] : null;
        if(vs.up){
          const tipY = customTip != null ? customTip : Math.min(y(vs.step) - MET.stemLen, midY);
          o += `<line class="st" data-voice="${vs.voice}" data-dir="up" x1="${stemX}" y1="${tipY}" x2="${stemX}" y2="${y(vs.step)}"/>`;
          if(ctx.flag && customTip == null){
            o += `<text class="flag" x="${stemX - MET.stem / 2}" y="${tipY}" fill="currentColor" font-size="40">${G.flag8Up}</text>`;
          }
        } else {
          const tipY = customTip != null ? customTip : Math.max(y(vs.step) + MET.stemLen, midY);
          o += `<line class="st" data-voice="${vs.voice}" data-dir="down" x1="${stemX}" y1="${y(vs.step)}" x2="${stemX}" y2="${tipY}"/>`;
          if(ctx.flag && customTip == null){
            o += `<text class="flag" x="${stemX - MET.stem / 2}" y="${tipY}" fill="currentColor" font-size="40">${G.flag8Down}</text>`;
          }
        }
      }
    } else {
      const stemOff = MET.noteW / 2;
      const stemX = up ? cx + stemOff - MET.stem / 2 : cx - stemOff + MET.stem / 2;
      if(up){
        const tipY = ctx.customTipY != null ? ctx.customTipY : Math.min(y(hiS) - MET.stemLen, midY);
        o += `<line class="st" x1="${stemX}" y1="${tipY}" x2="${stemX}" y2="${y(loS)}"/>`;
        if(ctx.flag && ctx.customTipY == null){
          o += `<text class="flag" x="${stemX - MET.stem / 2}" y="${tipY}" fill="currentColor" font-size="40">${G.flag8Up}</text>`;
        }
      } else {
        const tipY = ctx.customTipY != null ? ctx.customTipY : Math.max(y(loS) + MET.stemLen, midY);
        o += `<line class="st" x1="${stemX}" y1="${y(hiS)}" x2="${stemX}" y2="${tipY}"/>`;
        if(ctx.flag && ctx.customTipY == null){
          o += `<text class="flag" x="${stemX - MET.stem / 2}" y="${tipY}" fill="currentColor" font-size="40">${G.flag8Down}</text>`;
        }
      }
    }
  }
  return o;
}

/* ============ 带拍号的谱面 ============ */

function itemBeamGroup(it){
  if(!it || it.rest || !isEighthLen(it.len)) return null;
  if(it.beamGroup != null && it.beamGroup !== 0 && it.beamGroup !== false) return it.beamGroup;
  if(it.g && it.g.beamGroup != null && it.g.beamGroup !== 0 && it.g.beamGroup !== false) return it.g.beamGroup;
  return null;
}

function itemBeamPos(it){
  if(!it) return null;
  return it.beamPos || (it.g && it.g.beamPos) || null;
}

/* 收集同小节内连续可连符杠的八分音符组（至少 2 个音才画符杠，孤立八分画符尾）。 */
function collectBeamRuns(plan){
  const runs = [];
  let cur = null;
  const items = (plan && plan.items) || [];
  for(let i = 0; i < items.length; i++){
    const it = items[i];
    const bg = itemBeamGroup(it);
    const bp = itemBeamPos(it);
    const barBreak = i > 0 && isBarBoundary(it.pos, plan.bar);
    if(bg == null){
      if(cur){ if(cur.indices.length >= 2) runs.push(cur); cur = null; }
      continue;
    }
    if(cur && (cur.group !== bg || barBreak || bp === "start")){
      if(cur.indices.length >= 2) runs.push(cur);
      cur = null;
    }
    if(!cur) cur = {group: bg, indices: [i]};
    else cur.indices.push(i);
    if(bp === "end"){
      if(cur.indices.length >= 2) runs.push(cur);
      cur = null;
    }
  }
  if(cur && cur.indices.length >= 2) runs.push(cur);
  return runs;
}

/* 计算一组八分音符的符杠斜率（限幅防过陡）与各音符干终点 y。 */
function computeBeamGeom(pts, up, midY){
  const x0 = pts[0].x, xN = pts[pts.length - 1].x;
  const dx = Math.max(1, xN - x0);
  let rawSlope = (pts[pts.length - 1].outerY - pts[0].outerY) / dx;
  if(pts.length >= 3){
    const eMin = Math.min(pts[0].outerY, pts[pts.length - 1].outerY);
    const eMax = Math.max(pts[0].outerY, pts[pts.length - 1].outerY);
    for(let k = 1; k < pts.length - 1; k++){
      if((up && pts[k].outerY < eMin - 1e-3) || (!up && pts[k].outerY > eMax + 1e-3)){
        rawSlope = 0;
        break;
      }
    }
  }
  const MAX_SLOPE = 0.25;
  const slope = Math.max(-MAX_SLOPE, Math.min(MAX_SLOPE, rawSlope));
  let b0;
  if(up){
    b0 = Math.min(...pts.map(p => Math.min(p.outerY - MET.stemLen, midY) - slope * (p.x - x0)));
  } else {
    b0 = Math.max(...pts.map(p => Math.max(p.outerY + MET.stemLen, midY) - slope * (p.x - x0)));
  }
  const tips = {};
  for(const p of pts){
    tips[p.idx] = b0 + slope * (p.x - x0);
  }
  const bx1 = x0 - MET.stem / 2, bx2 = xN + MET.stem / 2;
  const by1 = b0 + slope * (bx1 - x0), by2 = b0 + slope * (bx2 - x0);
  const dir = up ? 1 : -1;
  const th = MET.beamThick;
  const polygon = `<polygon class="beam" fill="currentColor" points="`
    + `${bx1.toFixed(2)},${by1.toFixed(2)} ${bx2.toFixed(2)},${by2.toFixed(2)} `
    + `${bx2.toFixed(2)},${(by2 + dir * th).toFixed(2)} ${bx1.toFixed(2)},${(by1 + dir * th).toFixed(2)}"/>`;
  return {tips, slope, polygon};
}

/* 按小节内临时记号状态逐列计算每项的实际 chordLayout（绘图与共享列宽共用）。 */
function planLayouts(plan, f, SV, opts){
  opts = opts || {};
  const BOT = SV.bot, TOP = SV.top;
  const splitVoices = !!opts.splitVoices;
  const clefName = opts.clef || (SV === STAVES.bass ? "bass" : "treble");
  const beamRuns = collectBeamRuns(plan);
  const beamedSet = new Set();
  const beamForceUp = {};
  for(const run of beamRuns){
    const steps = [];
    for(const idx of run.indices){
      beamedSet.add(idx);
      const ns = (plan.items[idx] && plan.items[idx].g && plan.items[idx].g.notes) || [];
      for(const n of ns) steps.push(n.step);
    }
    if(!splitVoices && steps.length){
      const loAll = Math.min(...steps), hiAll = Math.max(...steps);
      const groupUp = (loAll + hiAll) / 2 < (BOT + TOP) / 2;
      for(const idx of run.indices) beamForceUp[idx] = groupUp;
    }
  }
  let barAcc = {};
  return plan.items.map((it, i) => {
    if(i > 0 && isBarBoundary(it.pos, plan.bar)) barAcc = {};
    if(it.rest){
      return {rest: true, leftNeed: 1.1 * SP, rightNeed: 1.1 * SP};
    }
    const whole = it.len >= 4;
    const half = it.len === 2 || it.len === 3;
    const eighth = isEighthLen(it.len);
    const dots = (it.len === 3 || Math.abs(it.len - 1.5) < 1e-6) ? 1 : 0;
    const beamed = beamedSet.has(i);
    const flag = eighth && !beamed;
    const g2 = {notes: (it.g.notes || []).map(n => Object.assign({}, n, {whole, half}))};
    // 小节内跨小节延音线续片（非折行首片）不重复画临时记号
    const skipAcc = !!(it.tieIn && !it.tieInBreak);
    const lCtx = {BOT, TOP, f, dots, barAcc, skipAcc, flag, splitVoices, clef: clefName};
    if(!splitVoices && beamForceUp[i] !== undefined) lCtx.forceUp = beamForceUp[i];
    const L = chordLayout(g2, lCtx);
    if(!skipAcc){
      for(const n of (it.g.notes || [])) barAcc[n.step] = n.nacc || 0;
    }
    return Object.assign({g2, whole, half, eighth, beamed, flag, dots, skipAcc}, L);
  });
}

/* 兼容旧接口：每组临时记号造成的额外宽度（内部已改用精确的非对称 leftNeed/rightNeed） */
function meterAccList(plan, f){
  return plan.items.map(it => {
    if(it.rest) return 0;
    return (it.g.notes || []).reduce((s, n) => s + (staffAccW(n, f) ? staffAccW(n, f) + 0.22 * SP : 0), 0);
  });
}

/* 列布局：拍号之后是各列圆心；小节线画在两列之间的空隙正中 ——
   每列同时满足「按时值成比例」和「非对称左宽 >= leftNeed」，杜绝升降号撞拍号/小节线。 */
function meterLayout(plan, o){
  const hideTs = !!o.hideTs;
  const digitW = 1.7 * SP;
  const numStr = o.meter ? String(meterNum(o.meter)) : "4";
  const denStr = o.meter ? String(meterDen(o.meter)) : "4";
  const maxDigits = Math.max(numStr.length, denStr.length);
  const tsW = hideTs ? 0 : (Math.max(2, maxDigits) * digitW + (maxDigits > 1 ? 0.6 * SP : 0));
  const tsX = 14 + o.clefW + 16 + o.nAcc * o.ksStep + 12 + (hideTs ? 0 : 4);
  const x0 = 12;
  const left = hideTs ? (tsX + 6) : (tsX + tsW + 8);
  const unit = o.slotW * 0.55;
  const leftNeeds = o.leftNeeds;
  const rightNeeds = o.rightNeeds;
  const acc = o.acc || meterAccList(plan, o.f);
  const cols = [], bounds = [];
  let cur = left;
  plan.items.forEach((it, i) => {
    if(i > 0 && isBarBoundary(it.pos, plan.bar)) bounds.push(cur);
    const lN = leftNeeds ? (leftNeeds[i] || 1.1 * SP) : ((it.rest ? 1.1 : 1.05) * SP + (acc[i] || 0));
    const rN = rightNeeds ? (rightNeeds[i] || 1.1 * SP) : ((it.rest ? 1.1 : 1.05) * SP);
    const need = lN + rN + (it.tieInBreak ? 1.2 * SP : 0) + (it.tieOutBreak ? 1.0 * SP : 0);
    const w = Math.max(it.len * unit, need);
    const extra = w - need;
    const leftW = lN + (it.tieInBreak ? 1.2 * SP : 0) + extra * 0.45;
    cols.push({w: w, cx: cur + leftW, leftW: leftW, rightW: w - leftW});
    cur += w;
  });
  return {left: left, cols: cols, bounds: bounds, x0: x0, endX: cur,
    W: cur + 12, tsW: tsW, tsX: tsX, clefW: o.clefW, unit: unit, hideTs: hideTs, maxDigits: maxDigits};
}

/* 休止符：全休止挂在第四条线下方（Bravura 的 restWhole 基线以上只有 0.04sp），
   二分休止坐在第三条线上（restHalf 的墨迹在基线之上 0.57sp），四分/八分休止以中线居中。 */
function paintRest(it, cx, ctx){
  const y = ctx.y, BOT = ctx.BOT, mid = BOT + 4;   // 中线＝第三条线
  let glyph, sy, w, hasDot = false;
  if(it.len >= 4){ glyph = G.restWhole; sy = y(mid + 2); w = 1.7 * SP; }
  else if(it.len >= 2){ glyph = G.restHalf; sy = y(mid); w = 1.35 * SP; hasDot = Math.abs(it.len - 3) < 1e-6; }
  else if(it.len >= 1){ glyph = G.restQuarter; sy = y(mid); w = 1.35 * SP; hasDot = Math.abs(it.len - 1.5) < 1e-6; }
  else { glyph = G.restEighth; sy = y(mid); w = 1.15 * SP; }
  let out = `<text class="rst" x="${cx - w / 2}" y="${sy}">${glyph}</text>`;
  if(hasDot){
    out += `<text class="dot" x="${cx + w / 2 + 0.3 * SP}" y="${y(mid + 1)}">${G.augDot}</text>`;
  }
  return out;
}

/* 延音线：两端相接、中间鼓起的梭形（两条三次贝塞尔围成，端点细、中间粗） */
function tiePath(x1, x2, yy, sgn){
  const w = Math.max(10, x2 - x1), m = (x1 + x2) / 2;
  const d = 0.5 * SP * sgn, th = 0.16 * SP * sgn;
  const c1 = m - w * 0.24, c2 = m + w * 0.24;
  return `<path class="tie" d="M${x1} ${yy} C${c1} ${yy + d}, ${c2} ${yy + d}, ${x2} ${yy}`
    + ` C${c2} ${yy + d + th}, ${c1} ${yy + d + th}, ${x1} ${yy}Z"/>`;
}

function drawStaffMetered(groups, opts){
  const clefName = opts.clef || "treble";
  const SV = STAVES[clefName], TOP = SV.top, BOT = SV.bot;
  const K = opts.scale || 1.75, slotW = opts.slotW || 46;
  const meter = opts.meter || METERS[0];
  const plan = opts.plan || planMeter(groups, meter);
  const splitVoices = !!(opts.satb || opts.splitVoices);
  const all = plan.items.flatMap(it => (it.rest || !it.g) ? [] : (it.g.notes || []));
  const ks = opts.fixedF !== undefined ? {f: opts.fixedF, cost: 0} : bestKeySig(opts.keyNotes || all);
  const f = ks.f, nAcc = Math.abs(f);
  const ksGap = 16, ksStep = f > 0 ? 10 : 11.2;
  const itemLayouts = opts.itemLayouts || planLayouts(plan, f, SV, {splitVoices, clef: clefName});
  const hideTs = !!opts.hideTs;
  const sh = opts.share || meterLayout(plan, {
    f: f, nAcc: nAcc, ksStep: ksStep, clefW: opts.clefW || SV.clefW, slotW: slotW,
    hideTs: hideTs, meter: meter,
    leftNeeds: itemLayouts.map(L => L.leftNeed),
    rightNeeds: itemLayouts.map(L => L.rightNeed),
  });
  const clefW = sh.clefW, W = sh.W;
  const isFinal = opts.finalBar !== false;

  const minS = all.length ? Math.min(...all.map(n => n.step), BOT) : BOT;
  const maxS = all.length ? Math.max(...all.map(n => n.step), TOP) : TOP;
  const lo = minS - 3, hi = maxS + 3;
  const padT = opts.padTop != null ? opts.padTop : 25;
  const padB = opts.padBot != null ? opts.padBot : 27;
  const H = (hi - lo) * HALF + padT + padB;
  const y = s => (hi - s) * HALF + padT;
  let o = "";

  /* 谱线贯通整行；起始、每小节、终止（仅末行画细+粗双线，中间折行画单小节线） */
  const clefX = 14;
  const endLineX = isFinal ? (sh.endX - 3) : (sh.endX - 2);
  for(let s = BOT; s <= TOP; s += 2)
    o += `<line class="sl" x1="12" y1="${y(s)}" x2="${endLineX}" y2="${y(s)}"/>`;
  o += `<line class="bl" x1="${sh.x0}" y1="${y(TOP)}" x2="${sh.x0}" y2="${y(BOT)}"/>`;
  for(const bx of sh.bounds)
    o += `<line class="bl" x1="${bx}" y1="${y(TOP)}" x2="${bx}" y2="${y(BOT)}"/>`;
  if(isFinal){
    o += `<line class="bl" x1="${sh.endX - 6.5}" y1="${y(TOP)}" x2="${sh.endX - 6.5}" y2="${y(BOT)}"/>`;
    o += `<line class="bl2" x1="${sh.endX - 3}" y1="${y(TOP)}" x2="${sh.endX - 3}" y2="${y(BOT)}"/>`;
  } else {
    o += `<line class="bl" x1="${endLineX}" y1="${y(TOP)}" x2="${endLineX}" y2="${y(BOT)}"/>`;
  }

  /* 谱号 */
  o += `<text class="clef" x="${clefX}" y="${y(SV.anchor)}">${SV.glyph}</text>`;

  /* 调号：高音谱位置；低音谱整体下移 14 步 */
  for(let i = 0; i < nAcc; i++){
    const li = f > 0 ? SHARP_ORDER[i] : FLAT_ORDER[i];
    const st = f > 0 ? SHARP_STEP[li] : FLAT_STEP[li];
    const gx = clefX + clefW + ksGap + i * ksStep;
    const ky = y(st + SV.kshift) + (f < 0 ? MET.flatDrop : 0);
    o += `<text class="ksig" x="${gx}" y="${ky}">${f > 0 ? G.sharp : G.flat}</text>`;
  }

  /* 拍号（仅首行绘制；折行后的续行不重复画拍号；两位数分子如 12/8 居中并排对齐） */
  if(!sh.hideTs){
    const tsX = sh.tsX;
    const mNum = meterNum(meter), mDen = meterDen(meter);
    const numStr = String(mNum), denStr = String(mDen);
    const maxDigits = Math.max(numStr.length, denStr.length);
    if(maxDigits > 1){
      const tsMidX = tsX + (maxDigits * 1.7 * SP) / 2;
      o += `<text class="ts" text-anchor="middle" x="${tsMidX}" y="${y(TOP - 2)}">${tsGlyph(mNum)}</text>`;
      o += `<text class="ts" text-anchor="middle" x="${tsMidX}" y="${y(BOT + 2)}">${tsGlyph(mDen)}</text>`;
    } else {
      o += `<text class="ts" x="${tsX}" y="${y(TOP - 2)}">${tsGlyph(mNum)}</text>`;
      o += `<text class="ts" x="${tsX}" y="${y(BOT + 2)}">${tsGlyph(mDen)}</text>`;
    }
  }

  /* 自动符杠（Beaming）：同一 beamGroup 内连续八分音符共享符干朝向与限幅斜率 */
  const beamRuns = collectBeamRuns(plan);
  const beamTips = {};
  const beamSplitTips = {};
  let beamMarkup = "";
  const midY = y(BOT + 4);
  for(const run of beamRuns){
    const useSplitBeam = splitVoices && run.indices.some(idx => itemLayouts[idx] && itemLayouts[idx].splitStems);
    if(useSplitBeam){
      const upPts = [], dnPts = [];
      for(const idx of run.indices){
        const L = itemLayouts[idx];
        const cx = sh.cols[idx].cx;
        if(!L || !L.splitStems) continue;
        for(const vs of L.splitStems){
          const stemOff = (L.headWs[vs.idx] || MET.noteW) / 2;
          const nx = cx + vs.dx;
          const sx = vs.up ? nx + stemOff - MET.stem / 2 : nx - stemOff + MET.stem / 2;
          const pt = {idx, x: sx, outerY: y(vs.step), innerY: y(vs.step), voice: vs.voice};
          if(vs.up) upPts.push(pt);
          else dnPts.push(pt);
        }
      }
      if(upPts.length >= 2){
        const bg = computeBeamGeom(upPts, true, midY);
        beamMarkup += bg.polygon;
        for(const p of upPts){
          beamSplitTips[p.idx] = beamSplitTips[p.idx] || {};
          beamSplitTips[p.idx][p.voice] = bg.tips[p.idx];
        }
      }
      if(dnPts.length >= 2){
        const bg = computeBeamGeom(dnPts, false, midY);
        beamMarkup += bg.polygon;
        for(const p of dnPts){
          beamSplitTips[p.idx] = beamSplitTips[p.idx] || {};
          beamSplitTips[p.idx][p.voice] = bg.tips[p.idx];
        }
      }
    } else {
      const pts = [];
      let groupUp = true;
      for(const idx of run.indices){
        const L = itemLayouts[idx];
        if(!L || L.rest || !L.g2 || !L.g2.notes.length) continue;
        groupUp = L.up;
        const cx = sh.cols[idx].cx;
        const stemX = groupUp ? cx + MET.noteW / 2 - MET.stem / 2 : cx - MET.noteW / 2 + MET.stem / 2;
        pts.push({idx, x: stemX, outerY: groupUp ? y(L.hiS) : y(L.loS), innerY: groupUp ? y(L.loS) : y(L.hiS)});
      }
      if(pts.length >= 2){
        const bg = computeBeamGeom(pts, groupUp, midY);
        beamMarkup += bg.polygon;
        for(const p of pts) beamTips[p.idx] = bg.tips[p.idx];
      }
    }
  }

  /* 音符 / 休止 / 延音线 / 组标记（opts.mark） */
  const colX = {};
  const notePos = {};
  plan.items.forEach((it, i) => {
    const cx = sh.cols[i].cx;
    if(!it.tieIn && colX[it.gi] === undefined) colX[it.gi] = cx;
    if(it.rest){
      o += paintRest(it, cx, {BOT: BOT, TOP: TOP, y: y});
      return;
    }
    const L = itemLayouts[i];
    if(!it.tieIn && !notePos[it.gi] && it.g && it.g.notes && it.g.notes.length){
      const vs = splitVoices ? resolveSatbVoices(it.g.notes, clefName) : null;
      const vByIdx = {};
      if(vs) vs.forEach(item => { vByIdx[item.idx] = item.voice; });
      notePos[it.gi] = it.g.notes.map((n, ni) => ({
        x: cx + (L.dxs[ni] || 0), y: y(n.step), step: n.step,
        voice: n.voice || vByIdx[ni] || null,
      }));
    }
    const pCtx = {
      BOT: BOT, TOP: TOP, y: y, f: f, stem: !L.whole, dots: L.dots,
      layout: L, flag: !!L.flag,
      customTipY: beamTips[i] != null ? beamTips[i] : null,
      splitTips: beamSplitTips[i] || null,
    };
    const body = paintChord(L.g2, cx, pCtx);
    o += opts.mark ? `<g class="ch" data-gi="${it.gi}"${groupMidisAttr(it.g)}>${body}</g>` : body;

    const notes = it.g.notes || [];
    const sortedSteps = notes.map(n => n.step).slice().sort((a, b) => a - b);
    const midStep = sortedSteps.length ? (sortedSteps[0] + sortedSteps[sortedSteps.length - 1]) / 2 : 0;
    const tieDirFor = (step, singleSgn) => {
      if(notes.length <= 1) return singleSgn;
      return step > midStep ? -1 : 1;
    };

    /* 折行首片的承接半弧延音线 */
    if(it.tieInBreak && notes.length){
      const singleSgn = L.up ? 1 : -1;
      notes.forEach((n, ni) => {
        const hw = L.headWs[ni] / 2;
        const x2 = cx + L.dxs[ni] - hw - 1.5;
        const x1 = Math.max(sh.left - 4, x2 - 14);
        const sgn = tieDirFor(n.step, singleSgn);
        o += tiePath(x1, x2, y(n.step) + 0.62 * SP * sgn, sgn);
      });
    }

    /* 被小节线切断的长音（同行内）：前一片和这一片之间补延音线，适配全音符宽与二度错位 */
    if(it.tieIn && !it.tieInBreak && i > 0){
      const prev = plan.items[i - 1];
      const pL = itemLayouts[i - 1];
      if(!prev.rest && pL && prev.g && prev.g.notes){
        const singleSgn = pL.up ? 1 : -1;
        const pNotes = prev.g.notes;
        notes.forEach((n, ni) => {
          const pi = pNotes.findIndex(pn => pn.step === n.step);
          const pDx = pi >= 0 ? pL.dxs[pi] : 0;
          const pHw = pi >= 0 ? (pL.headWs[pi] / 2) : (prev.len >= 4 ? MET.wholeW / 2 : MET.noteW / 2);
          const cDx = L.dxs[ni] || 0;
          const cHw = L.headWs[ni] / 2;
          const x1 = sh.cols[i - 1].cx + pDx + pHw + 1.5 + (prev.len === 3 ? 0.95 * SP : 0);
          const x2 = cx + cDx - cHw - 1.5;
          const sgn = tieDirFor(n.step, singleSgn);
          o += tiePath(x1, Math.max(x1 + 8, x2), y(n.step) + 0.62 * SP * sgn, sgn);
        });
      }
    }

    /* 折行尾片的引出半弧延音线 */
    if(it.tieOutBreak && notes.length){
      const singleSgn = L.up ? 1 : -1;
      notes.forEach((n, ni) => {
        const hw = L.headWs[ni] / 2;
        const x1 = cx + L.dxs[ni] + hw + 1.5 + (it.len === 3 ? 0.95 * SP : 0);
        const x2 = Math.min(endLineX - 2, x1 + 14);
        const sgn = tieDirFor(n.step, singleSgn);
        o += tiePath(x1, Math.max(x1 + 8, x2), y(n.step) + 0.62 * SP * sgn, sgn);
      });
    }
  });

  if(beamMarkup) o += beamMarkup;

  /* 组的标签 / 和弦记号 / 违规红点：只在每组首片（!it.tieIn）画一次，绝不在续片或折行后重复 */
  plan.items.forEach((it, i) => {
    if(it.tieIn || !it.g) return;
    const g = it.g;
    const cx = sh.cols[i].cx;
    if(g.label) o += `<text class="lab" x="${cx}" y="15">${escapeHtml(g.label)}</text>`;
    if(g.sub) o += `<text class="cnm" x="${cx}" y="${H - 9}">${escapeHtml(g.sub)}</text>`;
    if(g.warn) o += `<circle class="warn" cx="${cx}" cy="${(g.label ? 3 : 8)}" r="2.6"/>`;
  });

  const cost = staffAccCost(plan.items.filter(it => !it.rest && it.g).map(it => it.g), f);
  return {markup: `<g transform="scale(${K})">${o}</g>`, W: W * K, H: H * K, f, cost: cost,
    lineTop: y(TOP), lineBot: y(BOT), x0: sh.x0, xEnd: endLineX, colX, notePos};
}

/* 单谱表多行：一组放不下就折行；全行共用同一调号、全局唯一 data-gi、不重复累加 cost */
function drawRows(groups, opts){
  opts = opts || {};
  const max = opts.maxSlots || 7;
  if(groups.length <= max) return drawStaff(groups, opts);
  const K = opts.scale || 1.75;
  const all = groups.flatMap(g => g.notes || []);
  const f = opts.fixedF !== undefined ? opts.fixedF : bestKeySig(opts.keyNotes || all).f;
  const parts = [];
  for(let i = 0; i < groups.length; i += max){
    parts.push(drawStaff(groups.slice(i, i + max),
      Object.assign({}, opts, {scale: 1, fixedF: f, giOffset: (opts.giOffset || 0) + i})));
  }
  const gap = 14;
  let yy = 0, body = "";
  for(const p of parts){
    body += `<g transform="translate(0,${yy})">${p.markup}</g>`;
    yy += p.H + gap;
  }
  const W = Math.max(...parts.map(p => p.W));
  const H = yy - gap;
  return {markup: `<g transform="scale(${K})">${body}</g>`, W: W * K, H: H * K, f: f,
    cost: staffAccCost(groups, f)};
}

/* SATB 违规警示弧：在相邻两和弦对应声部符头之间绘制朱红色实线/虚线弧，带中文 <title> 解释 */
function renderSatbLinks(links, voicePos, sysBounds){
  if(!Array.isArray(links) || !links.length) return "";
  let out = "";
  for(const link of links){
    if(!link) continue;
    const from = link.from != null ? link.from : (link.slot != null ? link.slot : 0);
    const to = link.to != null ? link.to : from;
    const pair = Array.isArray(link.pair)
      ? link.pair.filter(Boolean)
      : (typeof link.voices === "string"
        ? link.voices.split("/").map(s => s.trim()).filter(Boolean)
        : []);
    if(!pair.length) continue;
    const kind = link.kind || "";
    const msg = link.msg || [kind, pair.join("/"), link.detail].filter(Boolean).join(" · ") || "声部进行提示";
    const dashed = link.dashed != null ? !!link.dashed : /隐伏|间距|跳进/.test(kind);
    const dashAttr = dashed ? ' stroke-dasharray="4 2.5"' : "";
    const titleXml = `<title>${escapeHtml(msg)}</title>`;

    if(from === to && pair.length >= 2){
      const p1 = voicePos[from] && voicePos[from][pair[0]];
      const p2 = voicePos[from] && voicePos[from][pair[1]];
      if(p1 && p2){
        const mx = Math.max(p1.x, p2.x) + 12;
        const my = (p1.y + p2.y) / 2;
        out += `<path class="satb-arc" data-from="${from}" data-to="${to}" data-pair="${escapeHtml(pair.join("/"))}" data-kind="${escapeHtml(kind)}" `
          + `d="M${(p1.x + 4).toFixed(1)} ${p1.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${(p2.x + 4).toFixed(1)} ${p2.y.toFixed(1)}" `
          + `fill="none" stroke="#e0483e" stroke-width="1.8" stroke-linecap="round"${dashAttr}>${titleXml}</path>`;
      }
      continue;
    }

    pair.forEach((v, vi) => {
      const p1 = voicePos[from] && voicePos[from][v];
      const p2 = voicePos[to] && voicePos[to][v];
      const bowDir = (pair.length === 2)
        ? (vi === 0 ? -1 : 1)
        : ((v === "S" || v === "T") ? -1 : 1);
      if(p1 && p2){
        const dx = p2.x - p1.x;
        const trim = dx > 18 ? 5.5 : 0;
        const x1 = p1.x + trim, y1 = p1.y;
        const x2 = p2.x - trim, y2 = p2.y;
        const dist = Math.hypot(x2 - x1, y2 - y1);
        const bow = Math.min(18, Math.max(8, dist * 0.16));
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + bowDir * bow;
        out += `<path class="satb-arc" data-from="${from}" data-to="${to}" data-voice="${escapeHtml(v)}" data-kind="${escapeHtml(kind)}" `
          + `d="M${x1.toFixed(1)} ${y1.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" `
          + `fill="none" stroke="#e0483e" stroke-width="1.8" stroke-linecap="round"${dashAttr}>${titleXml}</path>`;
      } else if(p1 && sysBounds && sysBounds.xEnd != null){
        const x1 = p1.x + 5.5, x2 = Math.min(sysBounds.xEnd - 2, x1 + 22);
        if(x2 > x1 + 4){
          const mx = (x1 + x2) / 2, my = p1.y + bowDir * 7;
          out += `<path class="satb-arc" data-from="${from}" data-to="${to}" data-voice="${escapeHtml(v)}" data-kind="${escapeHtml(kind)}" `
            + `d="M${x1.toFixed(1)} ${p1.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${p1.y.toFixed(1)}" `
            + `fill="none" stroke="#e0483e" stroke-width="1.8" stroke-linecap="round"${dashAttr}>${titleXml}</path>`;
        }
      } else if(p2 && sysBounds && sysBounds.xStart != null){
        const x2 = p2.x - 5.5, x1 = Math.max(sysBounds.xStart - 2, x2 - 22);
        if(x2 > x1 + 4){
          const mx = (x1 + x2) / 2, my = p2.y + bowDir * 7;
          out += `<path class="satb-arc" data-from="${from}" data-to="${to}" data-voice="${escapeHtml(v)}" data-kind="${escapeHtml(kind)}" `
            + `d="M${x1.toFixed(1)} ${p2.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${p2.y.toFixed(1)}" `
            + `fill="none" stroke="#e0483e" stroke-width="1.8" stroke-linecap="round"${dashAttr}>${titleXml}</path>`;
        }
      }
    });
  }
  return out ? `<g class="satb-arcs">${out}</g>` : "";
}

function buildGrandVoicePos(tg, bg, bassYOff){
  const voicePos = {};
  const addStaff = (notePos, yOff, upName, dnName) => {
    if(!notePos) return;
    for(const giKey of Object.keys(notePos)){
      const arr = notePos[giKey];
      if(!arr || !arr.length) continue;
      const rec = voicePos[giKey] || (voicePos[giKey] = {});
      if(arr.length === 1){
        const v = arr[0].voice || upName;
        rec[v] = {x: arr[0].x, y: arr[0].y + yOff};
      } else {
        const sorted = arr.slice().sort((a, b) => b.step - a.step);
        sorted.forEach((p, idx) => {
          const v = p.voice || (idx === 0 ? upName : dnName);
          if(!rec[v]) rec[v] = {x: p.x, y: p.y + yOff};
        });
      }
    }
  };
  addStaff(tg.notePos, 0, "S", "A");
  addStaff(bg.notePos, bassYOff, "T", "B");
  return voicePos;
}

/* 一行放不下就把大谱表折成多行 —— 断点只落在小节线上。
   直接切片预规划的 planT / planB（绝不重跑 planMeter），保留跨小节与跨行延音线、
   不重复画标签/违规红点/拍号/终止双线。 */
function drawGrandSystems(tre, bas, opts, planT, planB, share, f){
  const maxW = opts.maxW, bar = planT.bar;
  const splitVoices = !!(opts.satb || opts.splitVoices);
  const barW = {};
  planT.items.forEach((it, i) => {
    const b = Math.floor(it.pos / bar + 1e-6);
    barW[b] = (barW[b] || 0) + share.cols[i].w;
  });
  const budget = Math.max(120, maxW - share.left - 12);
  const systems = [];
  let cur = [], curW = 0, curBar = -1;
  planT.items.forEach((it, i) => {
    const b = Math.floor(it.pos / bar + 1e-6);
    if(b !== curBar && cur.length && curW + (barW[b] || 0) > budget){
      systems.push(cur); cur = []; curW = 0;
    }
    curBar = b;
    cur.push(i);
    curW += share.cols[i].w;
  });
  if(cur.length) systems.push(cur);
  if(systems.length <= 1) return null;

  const slicePlan = (plan, idxs, isFirstSys, isLastSys) => {
    const items = idxs.map((idx, posInSys) => {
      const it = Object.assign({}, plan.items[idx]);
      if(posInSys === 0 && !isFirstSys && it.tieIn) it.tieInBreak = true;
      if(posInSys === idxs.length - 1 && !isLastSys && it.tieOut) it.tieOutBreak = true;
      return it;
    });
    return {items, total: plan.total, bar: plan.bar, bars: plan.bars};
  };

  const K = opts.scale || 1.6, gap = 24;
  const clefW = Math.max(STAVES.treble.clefW, STAVES.bass.clefW);
  const parts = systems.map((idxs, si) => {
    const isFirst = si === 0, isLast = si === systems.length - 1;
    const subT = slicePlan(planT, idxs, isFirst, isLast);
    const subB = slicePlan(planB, idxs, isFirst, isLast);
    const layT = planLayouts(subT, f, STAVES.treble, {splitVoices, clef: "treble"});
    const layB = planLayouts(subB, f, STAVES.bass, {splitVoices, clef: "bass"});
    const leftNeeds = layT.map((L, i) => Math.max(L.leftNeed, (layB[i] && layB[i].leftNeed) || 0));
    const rightNeeds = layT.map((L, i) => Math.max(L.rightNeed, (layB[i] && layB[i].rightNeed) || 0));
    const subShare = meterLayout(subT, {
      f: f, nAcc: Math.abs(f), ksStep: f > 0 ? 10 : 11.2,
      clefW: clefW, slotW: opts.slotW || 46, hideTs: !isFirst, meter: opts.meter,
      leftNeeds: leftNeeds, rightNeeds: rightNeeds,
    });
    return drawGrand(tre, bas, Object.assign({}, opts, {
      maxW: 0, scale: 1, padTop: 22, padBot: 22, fixedF: f,
      planT: subT, planB: subB, layT: layT, layB: layB, share: subShare,
      hideTs: !isFirst, finalBar: isLast,
      sysBounds: {xStart: subShare.left, xEnd: subShare.endX},
    }));
  });

  let yy = 0, body = "";
  for(const p of parts){
    body += `<g transform="translate(0,${yy})">${p.markup}</g>`;
    yy += p.H + gap;
  }
  const W = Math.max(...parts.map(p => p.W));
  return {markup: `<g transform="scale(${K})">${body}</g>`, W: W * K, H: (yy - gap) * K, f: f};
}

/* 多行谱（四声部 SATB 用）：每行一个谱表，共用一套列布局，左侧用直连谱号（1.2.2.3）
   —— 一条粗纵线 + 两端朝向谱表的短横，右边紧贴一条贯通到底的连谱线。
   确保全部槽位的级数/和弦标签清晰绘制在首行上方，避免中间行漏标或挤压。 */
function drawStack(rows, opts){
  opts = opts || {};
  const K = opts.scale || 1.2, gap = 14;
  const nodes = rows.flatMap(r => r.groups).flatMap(g => g.notes || []);
  const f = opts.fixedF !== undefined ? opts.fixedF : bestKeySig(opts.keyNotes || nodes).f;

  // 汇总全部槽位的级数标签、和弦记号与违规红点，统一置顶绘制在首行上方
  const maxSlots = Math.max(0, ...rows.map(r => (r.groups || []).length));
  const slotMeta = [];
  let hasLab = false, hasSub = false;
  for(let gi = 0; gi < maxSlots; gi++){
    let label = (opts.labels && opts.labels[gi]) || "";
    let sub = (opts.subs && opts.subs[gi]) || "";
    let warn = false;
    for(const r of rows){
      const g = r.groups && r.groups[gi];
      if(!g) continue;
      if(!label && g.label) label = g.label;
      if(!sub && g.sub) sub = g.sub;
      if(g.warn) warn = true;
    }
    if(label) hasLab = true;
    if(sub) hasSub = true;
    slotMeta.push({label, sub, warn});
  }

  // 清除各行原组内的 label/sub/warn，避免在中间行重复或错位绘制
  const cleanRows = rows.map(r => Object.assign({}, r, {
    groups: (r.groups || []).map(g => Object.assign({}, g, {label: "", sub: "", warn: false})),
  }));

  let extras = cleanRows.map(() => ({fixedF: f}));
  if(opts.meter){
    const plans = cleanRows.map(r => planMeter(r.groups, opts.meter));
    if(plans.length && plans.every(p => p.items.length === plans[0].items.length)){
      const clefW = Math.max.apply(null, cleanRows.map(r => STAVES[r.clef].clefW));
      const lays = plans.map((p, i) => planLayouts(p, f, STAVES[cleanRows[i].clef], {clef: cleanRows[i].clef}));
      const leftNeeds = lays[0].map((_, ci) => Math.max.apply(null, lays.map(ls => (ls[ci] && ls[ci].leftNeed) || 0)));
      const rightNeeds = lays[0].map((_, ci) => Math.max.apply(null, lays.map(ls => (ls[ci] && ls[ci].rightNeed) || 0)));
      const share = meterLayout(plans[0], {
        f: f, nAcc: Math.abs(f), ksStep: f > 0 ? 10 : 11.2,
        clefW: clefW, slotW: opts.slotW || 46, meter: opts.meter,
        leftNeeds: leftNeeds, rightNeeds: rightNeeds});
      extras = plans.map((p, i) => ({plan: p, share: share, itemLayouts: lays[i], fixedF: f}));
    }
  }

  const firstPadTop = (hasLab && hasSub) ? 36 : ((hasLab || hasSub) ? 26 : 18);
  const parts = cleanRows.map((r, i) => drawStaff(r.groups,
    Object.assign({}, opts, {
      clef: r.clef, scale: 1, padTop: i === 0 ? firstPadTop : 18, padBot: 16,
      satb: false, splitVoices: false,
    }, extras[i])));

  let yy = 0, body = "";
  const tops = [];
  parts.forEach((p, i) => {
    tops.push(yy);
    body += `<g transform="translate(0,${yy})">${p.markup}</g>`;
    if(rows[i] && rows[i].name){
      body += `<text class="lab" x="${p.x0 + 6}" y="${yy + p.lineTop - 6}">${escapeHtml(rows[i].name)}</text>`;
    }
    yy += p.H + gap;
  });

  // 在首行谱表上方统一绘制全部槽位的级数标签、和弦记号与违规红点
  let headerXml = "";
  if(parts.length && parts[0].colX){
    for(let gi = 0; gi < slotMeta.length; gi++){
      const cx = parts[0].colX[gi];
      if(cx == null) continue;
      const meta = slotMeta[gi];
      if(meta.label) headerXml += `<text class="lab" x="${cx}" y="13">${escapeHtml(meta.label)}</text>`;
      if(meta.sub) headerXml += `<text class="cnm" x="${cx}" y="${hasLab ? 26 : 14}">${escapeHtml(meta.sub)}</text>`;
      if(meta.warn) headerXml += `<circle class="warn" cx="${cx}" cy="3" r="2.6"/>`;
    }
  }

  let arcsXml = "";
  if(opts.satbLinks && opts.satbLinks.length){
    const voicePos = {};
    const defVoices = ["S", "A", "T", "B"];
    parts.forEach((p, i) => {
      const vName = (rows[i] && rows[i].name) || defVoices[i] || ("V" + i);
      if(!p.notePos) return;
      for(const giKey of Object.keys(p.notePos)){
        const arr = p.notePos[giKey];
        if(!arr || !arr.length) continue;
        const rec = voicePos[giKey] || (voicePos[giKey] = {});
        rec[vName] = {x: arr[0].x, y: tops[i] + arr[0].y};
      }
    });
    arcsXml = renderSatbLinks(opts.satbLinks, voicePos, null);
  }

  const W = Math.max.apply(null, parts.map(p => p.W)), H = yy - gap;

  /* 直连谱号：粗线在左、细线贴右，从第一行顶线贯通到最后一行底线 */
  const topLine = tops[0] + parts[0].lineTop;
  const lastPi = parts.length - 1;
  const botLine = tops[lastPi] + parts[lastPi].lineBot;
  const x0 = parts[0].x0;
  const bracket = `<line class="bl2" x1="${x0 - 4.6}" y1="${topLine}" x2="${x0 - 4.6}" y2="${botLine}" stroke-width="3.4"/>`
    + `<path class="brk" d="M${x0 - 5.2} ${topLine + 3} L${x0 - 1.4} ${topLine} M${x0 - 5.2} ${botLine - 3} L${x0 - 1.4} ${botLine}"/>`
    + `<line class="bl" x1="${x0}" y1="${topLine}" x2="${x0}" y2="${botLine}"/>`;

  return {markup: `<g transform="scale(${K})">${bracket}${body}${headerXml}${arcsXml}</g>`, W: W * K, H: H * K, f: f};
}

/* 大谱表：高音谱（S/A）叠在低音谱（T/B）上面，左侧花连谱号。 */
function drawGrand(trebleGroups, bassGroups, opts){
  opts = opts || {};
  const K = opts.scale || 1.6;
  const splitVoices = !!(opts.satb || opts.splitVoices);

  let extraT = {}, extraB = {};
  if(opts.planT && opts.planB && opts.share){
    extraT = {plan: opts.planT, share: opts.share, itemLayouts: opts.layT,
      fixedF: opts.fixedF, hideTs: opts.hideTs, finalBar: opts.finalBar};
    extraB = {plan: opts.planB, share: opts.share, itemLayouts: opts.layB,
      fixedF: opts.fixedF, hideTs: opts.hideTs, finalBar: opts.finalBar};
  } else if(opts.meter && (trebleGroups.some(g => g.dur) || bassGroups.some(g => g.dur))){
    const planT = planMeter(trebleGroups, opts.meter), planB = planMeter(bassGroups, opts.meter);
    if(planT.items.length === planB.items.length){
      const nodes = trebleGroups.concat(bassGroups).flatMap(g => g.notes || []);
      const f = opts.fixedF !== undefined ? opts.fixedF : bestKeySig(opts.keyNotes || nodes).f;
      const clefW = Math.max(STAVES.treble.clefW, STAVES.bass.clefW);
      const layT = planLayouts(planT, f, STAVES.treble, {splitVoices, clef: "treble"});
      const layB = planLayouts(planB, f, STAVES.bass, {splitVoices, clef: "bass"});
      const leftNeeds = layT.map((L, i) => Math.max(L.leftNeed, (layB[i] && layB[i].leftNeed) || 0));
      const rightNeeds = layT.map((L, i) => Math.max(L.rightNeed, (layB[i] && layB[i].rightNeed) || 0));
      const share = meterLayout(planT, {
        f: f, nAcc: Math.abs(f), ksStep: f > 0 ? 10 : 11.2,
        clefW: clefW, slotW: opts.slotW || 46, meter: opts.meter,
        leftNeeds: leftNeeds, rightNeeds: rightNeeds});
      if(opts.maxW && share.W > opts.maxW){
        const multi = drawGrandSystems(trebleGroups, bassGroups, opts, planT, planB, share, f);
        if(multi) return multi;
      }
      extraT = {plan: planT, share: share, itemLayouts: layT, fixedF: f};
      extraB = {plan: planB, share: share, itemLayouts: layB, fixedF: f};
    }
  } else if((opts.alignColumns === true || opts.stageStyle === true) && !opts.meter && trebleGroups.length === bassGroups.length){
    const nodes = trebleGroups.concat(bassGroups).flatMap(g => (g && g.notes) || []);
    const f = opts.fixedF !== undefined ? opts.fixedF : bestKeySig(opts.keyNotes || nodes).f;
    const clefW = Math.max(STAVES.treble.clefW, STAVES.bass.clefW);
    const stageStyle = opts.stageStyle === true;
    const colLeftNeeds = [], colRightNeeds = [];
    for(let i = 0; i < trebleGroups.length; i++){
      const layT = chordLayout(trebleGroups[i], {BOT: STAVES.treble.bot, TOP: STAVES.treble.top, f, splitVoices, clef: "treble"});
      const layB = chordLayout(bassGroups[i], {BOT: STAVES.bass.bot, TOP: STAVES.bass.top, f, splitVoices, clef: "bass"});
      const textHalf = stageStyle ? Math.max(stageColTextHalfW(trebleGroups[i]), stageColTextHalfW(bassGroups[i])) : 0;
      colLeftNeeds.push(Math.max(layT.leftNeed, layB.leftNeed, textHalf));
      colRightNeeds.push(Math.max(layT.rightNeed, layB.rightNeed, textHalf));
    }
    extraT = {fixedF: f, clefW, colLeftNeeds, colRightNeeds};
    extraB = {fixedF: f, clefW, colLeftNeeds, colRightNeeds};
  }

  const tg = drawStaff(trebleGroups, Object.assign({}, opts, {clef: "treble", scale: 1, padBot: 6}, extraT));
  const bg = drawStaff(bassGroups, Object.assign({}, opts, {clef: "bass", scale: 1, padTop: 6}, extraB));
  const gap = 16;
  const W = Math.max(tg.W, bg.W);
  const H = tg.H + gap + bg.H;

  let arcs = "";
  if(opts.satbLinks && opts.satbLinks.length){
    const voicePos = buildGrandVoicePos(tg, bg, tg.H + gap);
    arcs = renderSatbLinks(opts.satbLinks, voicePos, opts.sysBounds || null);
  }

  /* 花连谱号 + 贯通连谱线 */
  const topLine = tg.lineTop, botLine = tg.H + gap + bg.lineBot;
  const x0 = tg.x0, span = botLine - topLine;
  const bw = 1.0 * SP, sx = bw / MET.braceW, sy = span / MET.braceH;
  const bx = x0 - 1.8 - bw;
  const bracket = `<g transform="translate(${bx},${botLine}) scale(${sx},${sy})"><text class="brc" x="0" y="0">${G.brace}</text></g>`
    + `<line class="bl" x1="${x0}" y1="${topLine}" x2="${x0}" y2="${botLine}"/>`;
  const markup = `<g transform="scale(${K})">`
    + bracket
    + `<g>${tg.markup}</g>`
    + `<g transform="translate(0,${tg.H + gap})">${bg.markup}</g>`
    + arcs
    + `</g>`;
  return {markup, W: W * K, H: H * K, f: tg.f};
}

function staffScaleGroups(){
  const m = activeMode(), t = tonicObj(), sp = spell(m, t);
  const n = m.pcs.length, base = 60 + t.pc, gs = [];
  const ch = (typeof charNotes === "function") ? charNotes(m) : {idx: []};
  let prev = -1, firstMidi = base;
  for(let i = 0; i < n; i++){
    let midi = base + (((m.pcs[i] % 12) + 12) % 12);
    while(midi <= prev) midi += 12;
    if(i === 0) firstMidi = midi;
    prev = midi;
    const oct = octaveFor(sp[i].li, midi);
    gs.push({label: sp[i].roman, sub: sp[i].name,
      hi: ch.idx.indexOf(i) >= 0,                       // 特征音：谱面上染暖色
      midis: [midi],
      notes: [{step: sp[i].li + 7 * oct, li: sp[i].li, nacc: sp[i].nacc, midi}]});
  }
  let topMidi = firstMidi + 12;
  while(topMidi < prev) topMidi += 12;
  const oct2 = octaveFor(sp[0].li, topMidi);
  gs.push({label: sp[0].roman + "′", sub: sp[0].name,
    midis: [topMidi],
    notes: [{step: sp[0].li + 7 * oct2, li: sp[0].li, nacc: sp[0].nacc, midi: topMidi}]});
  return gs;
}


/* 和弦音按「三度叠置」拼写：从根音字母出发，按音程类别推字母（TERTIAN_LETTER 在 00-core-pitch.js），
   再算升降号。这样 C 上的小三度写成 Eb 而不是 D#，不会在谱面上造出虚假的二度碰撞。 */
function spellTone(li0, rootMidi, midi){
  const pc = ((midi - rootMidi) % 12 + 12) % 12;
  const li = (li0 + TERTIAN_LETTER[pc]) % 7;
  const oct = octaveFor(li, midi);
  const nacc = midi - (12 * (oct + 1) + LPC[LETTERS[li]]);
  return {step: li + 7 * oct, li, nacc};
}

/* 优先用「临时记号更少」的写法：音阶自身的拼写 vs 三度拼写，谁少用谁；
   平手时取三度拼写（这样 Cm 写成 C-Eb-G 而不是 C-D#-G，谱面不会造出假二度）。 */
function pickSpelling(li0, rootMidi, midi, alt){
  const a = spellTone(li0, rootMidi, midi);
  if(!alt) return a;
  return Math.abs(alt.nacc) < Math.abs(a.nacc) ? alt : a;   // 平手时用三度拼写
}

function staffChordGroups(){
  const m = activeMode(), t = tonicObj(), sp = spell(m, t);
  const n = m.pcs.length, base = 60 + t.pc, gs = [];
  for(let i = 0; i < n; i++){
    const v = chordVoicing(m, i);
    const r0 = base + m.pcs[i];
    const sh = staffShift(r0, v.off);
    const li0 = sp[i].li;
    const midis = [];
    const notes = v.off.map((o, k) => {
      const midi = r0 + o + sh, j = v.degs[k];
      midis.push(midi);
      const octS = octaveFor(sp[j].li, midi);
      return Object.assign(pickSpelling(li0, r0, midi, {step: sp[j].li + 7*octS, li: sp[j].li, nacc: sp[j].nacc}), {midi});
    });
    gs.push({label: sp[i].roman, sub: sp[i].name + (chordOf(m, i).sym || "") + (v.inv > 0 ? "/" + sp[v.degs[0]].name : ""), midis, notes});
  }
  return gs;
}

/* 调号：全部 60 条调式（含中古/衍生/和声/旋律/现代/民族）统一走 keyFifthsFor，
   按同主音本位自然大/小调定调号，变化音以显式临时升降号标出。 */
function modeKeyNotes(){
  const m = activeMode(), t = tonicObj();
  return keyNotesOfFifths(keyFifthsFor(m, t));
}
