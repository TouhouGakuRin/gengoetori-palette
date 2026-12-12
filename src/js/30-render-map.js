/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 调式地图：距离矩阵 → 二维坐标（MDS）→ SVG
   核心想法：位置就是距离。用 SMACOF 做经典多维缩放，让「图上两点相距多远」
   尽量等于「两条调式的距离分」，因此地图本身就是一张距离图。 */

const MAP_VIEW = { w: 920, h: 540 };     // 视口（viewBox 尺寸）
const MAP_PAD = 90;

/* 每个来源一种颜色（4 套主题：dark / slate / carbon / light，均与音阶库分组一一对应） */
const MAP_FAM = {
  church:    "#6fc3ff",
  melodic:   "#7ee0a8",
  harmonic:  "#ffb86b",
  harmMajor: "#d49a6a",
  neap:      "#ff8f7a",
  jazz:      "#e6c35c",
  folk:      "#f08ac0",
  symm:      "#5bd6c8",
};
const MAP_FAM_SLATE = {
  church:    "#7cc4fa",
  melodic:   "#6ee7b7",
  harmonic:  "#fbbf77",
  harmMajor: "#dba574",
  neap:      "#fca5a5",
  jazz:      "#fcd34d",
  folk:      "#f497c8",
  symm:      "#5eead4",
};
const MAP_FAM_CARBON = {
  church:    "#58b8ff",
  melodic:   "#5ce89b",
  harmonic:  "#ffaa4c",
  harmMajor: "#cc905c",
  neap:      "#ff756b",
  jazz:      "#f2c94c",
  folk:      "#f778ba",
  symm:      "#3cdbc8",
};
const MAP_FAM_LIGHT = {
  church:    "#1565b8",
  melodic:   "#147a47",
  harmonic:  "#b8580a",
  harmMajor: "#9c5a28",
  neap:      "#b83227",
  jazz:      "#8a6500",
  folk:      "#a62468",
  symm:      "#0e7a72",
};
const MAP_FAM_THEMES = {
  dark: MAP_FAM,
  slate: MAP_FAM_SLATE,
  carbon: MAP_FAM_CARBON,
  light: MAP_FAM_LIGHT,
};

const MAP_COLOR_MODES = ["family", "brightness", "tension"];

const MAP_BRIGHT_RAMPS = {
  dark:   ["#4e6ef2", "#58a6d8", "#96c7b4", "#e8b86d", "#ff9e5e"],
  slate:  ["#647dee", "#67b7e1", "#a3d1c2", "#f0c27b", "#ffad6e"],
  carbon: ["#4466ff", "#49b4f2", "#88d4b8", "#f5be58", "#ff8c42"],
  light:  ["#283fa8", "#1a6fa8", "#2d7d6e", "#b56c0d", "#c44210"],
};

const MAP_TENSION_RAMPS = {
  dark:   ["#5bd6c8", "#7ee0a8", "#e8c45e", "#ff8f5a", "#f2556b"],
  slate:  ["#5eead4", "#86efac", "#f3ce6b", "#fb9260", "#f46276"],
  carbon: ["#3cdbc8", "#5ce89b", "#f2c94c", "#ff7f45", "#ff4760"],
  light:  ["#0d7a72", "#167a47", "#9a6c00", "#c24e0a", "#b81d38"],
};

const MAP_PATH_PALETTE = {
  dark:   { stroke: "#ffb86b", badgeBg: "#ffb86b", badgeFg: "#10131a" },
  slate:  { stroke: "#f5c27a", badgeBg: "#f5c27a", badgeFg: "#141a24" },
  carbon: { stroke: "#ffaa4c", badgeBg: "#ffaa4c", badgeFg: "#0b0c0e" },
  light:  { stroke: "#c46d13", badgeBg: "#c46d13", badgeFg: "#ffffff" },
};

function getMapTheme(){
  if(typeof document !== "undefined" && document.documentElement){
    const t = document.documentElement.dataset.theme;
    if(t && MAP_FAM_THEMES[t]) return t;
  }
  return "dark";
}
function isMapLight(){
  return getMapTheme() === "light";
}
function resolveMapTheme(themeOrLight){
  if(typeof themeOrLight === "string" && MAP_FAM_THEMES[themeOrLight]) return themeOrLight;
  if(typeof themeOrLight === "boolean") return themeOrLight ? "light" : "dark";
  return getMapTheme();
}
function mapFamColor(fam, themeOrLight){
  const th = resolveMapTheme(themeOrLight);
  const pal = MAP_FAM_THEMES[th] || MAP_FAM;
  return pal[fam] || (th === "light" ? "#4a5264" : "#888");
}
function lerpHex(c1, c2, t){
  const k = Math.max(0, Math.min(1, t));
  const a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * k);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}
function sampleColorRamp(stops, t){
  const k = Math.max(0, Math.min(1, t));
  const seg = k * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(seg));
  return lerpHex(stops[i], stops[i + 1], seg - i);
}
function mapNodeColor(node, L, colorMode, themeOrLight){
  const th = resolveMapTheme(themeOrLight);
  const mode = MAP_COLOR_MODES.includes(colorMode) ? colorMode : "family";
  if(mode === "brightness"){
    const bMin = (L && typeof L.brightMin === "number") ? L.brightMin : -12;
    const bMax = (L && typeof L.brightMax === "number") ? L.brightMax : 12;
    const val = typeof node.bright === "number" ? node.bright : 0;
    const t = bMax > bMin ? (val - bMin) / (bMax - bMin) : 0.5;
    return sampleColorRamp(MAP_BRIGHT_RAMPS[th] || MAP_BRIGHT_RAMPS.dark, t);
  }
  if(mode === "tension"){
    const tr = typeof node.tritones === "number" ? node.tritones : 0;
    const t = Math.min(1, Math.max(0, tr / 4));
    return sampleColorRamp(MAP_TENSION_RAMPS[th] || MAP_TENSION_RAMPS.dark, t);
  }
  return mapFamColor(node.p, th);
}
function mapLabelWidth(label){
  let w = 6;
  for(const ch of String(label || "")){
    w += ch.charCodeAt(0) > 255 ? 9.5 : 5.4;
  }
  return w;
}

const MAP_ABBR = {
  ion: "Ion", dor: "Dor", phr: "Phr", lyd: "Lyd", mix: "Mix", aeo: "Aeo", loc: "Loc",
  loc2: "Loc n2", loc6: "Loc n6", uloc: "UltraLoc", sloc: "SuperLoc", lyd5: "Lyd+5", ion5: "Ion+5",
  lyd2: "Lyd+2", dor4: "Dor+4", phr3: "Phr n3", phr4: "Phr b4", lydb3: "Lyd b3", dor5: "Dor b5",
  mixb2: "Mix b2", lyda2: "Lyd+5+2", locb7: "Loc bb7", ionb2: "Ion b2",
  napoM: "Neap M", napoN: "Neap m", byz: "Byz", hma: "Harm M", hm: "Harm m", mm: "Mel m",
  ld: "Lyd Dom", mixb6: "Mix b6", dor2: "Dor b2",
  // 非七声
  wt0: "Whole", wt1: "Whole+1",
  aug1: "Aug A", aug2: "Aug B",
  dimWH: "Dim W-H", dimHW: "Dim H-W",
  penG: "\u5bab", penS: "\u5546", penJ: "\u89d2", penZ: "\u5f73", penY: "\u7fbd",
  in: "Miyako", hira: "Hira", iwato: "Iwato",
  blues: "Blues", mblues: "MajBlues", hung: "Hung", hungM: "Hung M",
  bop7: "Bop7", bopM: "BopM", bopm: "Bopm", bopd: "Bop \u266f4",
  mes3: "M3", mes4: "M4", mes5: "M5", mes6: "M6", mes7: "M7",
  chrom: "Chrom",
};

// 33 × 33 的距离矩阵（score：0 ~ 8 左右）
function mapDistanceMatrix(modes){
  const n = modes.length;
  const D = Array.from({ length: n }, () => new Array(n).fill(0));
  for(let i = 0; i < n; i++) for(let j = i + 1; j < n; j++){
    const d = distance(modes[i], modes[j]).score;
    D[i][j] = d;
    D[j][i] = d;
  }
  return D;
}

// SMACOF（Guttman 变换）：最小化 Σ(‖xi−xj‖ − d_ij)²
// 初始位置用黄金角螺旋，无随机数 ⇒ 每次打开都一模一样
function mapMDS(D, o){
  o = o || {};
  const n = D.length;
  if(n <= 1) return { x: new Array(n).fill(0), y: new Array(n).fill(0) };
  const iters = o.iters || 240;
  const px = new Array(n), py = new Array(n);
  for(let i = 0; i < n; i++){
    const r = Math.sqrt((i + 0.5) / n);
    const th = i * 2.39996323;
    px[i] = r * Math.cos(th);
    py[i] = r * Math.sin(th);
  }
  const nx = new Array(n), ny = new Array(n);
  for(let it = 0; it < iters; it++){
    for(let i = 0; i < n; i++){
      let sx = 0, sy = 0;
      for(let j = 0; j < n; j++){
        if(i === j) continue;
        let dx = px[i] - px[j], dy = py[i] - py[j];
        const dl = Math.hypot(dx, dy) || 1e-9;
        const d = D[i][j] || 1e-9;
        sx += px[j] + d * dx / dl;
        sy += py[j] + d * dy / dl;
      }
      nx[i] = sx / (n - 1);
      ny[i] = sy / (n - 1);
    }
    for(let i = 0; i < n; i++){ px[i] = nx[i]; py[i] = ny[i]; }
    if(it % 16 === 0){
      let cx = 0, cy = 0;
      for(let i = 0; i < n; i++){ cx += px[i]; cy += py[i]; }
      cx /= n; cy /= n;
      for(let i = 0; i < n; i++){ px[i] -= cx; py[i] -= cy; }
    }
  }
  return { x: px, y: py };
}

// 拟合优度：0 = 完美还原距离，越大越差
function mapStress(D, xs, ys){
  let num = 0, den = 0;
  const n = D.length;
  for(let i = 0; i < n; i++) for(let j = i + 1; j < n; j++){
    const g = Math.hypot(xs[i] - xs[j], ys[i] - ys[j]);
    const t = D[i][j];
    num += (g - t) * (g - t);
    den += t * t;
  }
  return den > 0 ? Math.sqrt(num / den) : 0;
}

// 皮尔逊相关：距离矩阵 vs 图上距离（越接近 +1 越好：乐理上近 = 图上近）
function mapCorrelation(D, xs, ys){
  const n = D.length;
  const a = [], b = [];
  for(let i = 0; i < n; i++) for(let j = i + 1; j < n; j++){
    a.push(D[i][j]);
    b.push(Math.hypot(xs[i] - xs[j], ys[i] - ys[j]));
  }
  const m = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / m, mb = b.reduce((s, v) => s + v, 0) / m;
  let sab = 0, saa = 0, sbb = 0;
  for(let k = 0; k < m; k++){
    sab += (a[k] - ma) * (b[k] - mb);
    saa += (a[k] - ma) * (a[k] - ma);
    sbb += (b[k] - mb) * (b[k] - mb);
  }
  return sab / Math.sqrt(saa * sbb || 1);
}

// 布局：MDS → 统一等比缩放（不拉扁）→ 居中进世界画布
function layoutMap(modes, o){
  o = o || {};
  const D = o.D || mapDistanceMatrix(modes);
  const { x, y } = mapMDS(D, o);
  const n = modes.length;

  const stressBefore = mapStress(D, x, y);
  const corr = mapCorrelation(D, x, y);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for(let i = 0; i < n; i++){
    minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i]);
    minY = Math.min(minY, y[i]); maxY = Math.max(maxY, y[i]);
  }
  const spanX = maxX - minX || 1, spanY = maxY - minY || 1;
  // 等比缩放：让最长的一边铺满 TARGET 个世界单位（x/y 同一比例，绝不拉扁）
  // TARGET 要比视口大不少，才有余地把任意节点平移到正中
  const TARGET = 1000;
  const k = TARGET / Math.max(spanX, spanY);
  const offX = MAP_PAD, offY = MAP_PAD;
  const W = Math.round(spanX * k + MAP_PAD * 2);
  const H = Math.round(spanY * k + MAP_PAD * 2);

  const nodes = modes.map((m, i) => ({
    id: m.id, cn: m.cn, n: m.n, p: m.src,
    bright: typeof m.bright === "number" ? m.bright : (typeof brightScore === "function" ? brightScore(m) : 0),
    tritones: typeof tritones === "function" ? tritones(m.pcs || []) : 0,
    x: offX + (x[i] - minX) * k,
    y: offY + (y[i] - minY) * k,
  }));
  let brightMin = Infinity, brightMax = -Infinity, tritoneMax = 0;
  for(const nd of nodes){
    if(nd.bright < brightMin) brightMin = nd.bright;
    if(nd.bright > brightMax) brightMax = nd.bright;
    if(nd.tritones > tritoneMax) tritoneMax = nd.tritones;
  }
  if(!isFinite(brightMin)){ brightMin = -1; brightMax = 1; }

  // 60 个节点里有几对几乎重合（两个调式只差一个音，距离分接近 0）。
  // 按最小间距轻轻推开，只动几乎贴住的那几对，不破坏「位置就是距离」。
  const MIND = 30;
  for(let it = 0; it < 60; it++){
    let moved = false;
    for(let i = 0; i < n; i++) for(let j = i + 1; j < n; j++){
      let dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y;
      let d = Math.hypot(dx, dy);
      if(d >= MIND) continue;
      if(d < 1e-6){ dx = (i % 2 ? 1 : -1) * 0.7; dy = 0.7; d = 1; }
      const push = (MIND - d) * 0.25, ux = dx / d, uy = dy / d;
      nodes[i].x -= ux * push; nodes[i].y -= uy * push;
      nodes[j].x += ux * push; nodes[j].y += uy * push;
      moved = true;
    }
    if(!moved) break;
  }
  for(const nd of nodes){
    nd.x = Math.max(MAP_PAD * 0.5, Math.min(W - MAP_PAD * 0.5, nd.x));
    nd.y = Math.max(MAP_PAD * 0.5, Math.min(H - MAP_PAD * 0.5, nd.y));
  }

  return {
    nodes, D, W, H,
    unit: k,                 // 1 个距离分 = k 个世界单位
    stress: stressBefore,    // 用 score 单位算，与缩放无关
    corr,
    brightMin, brightMax, tritoneMax,
  };
}

/* 最短半音演进路径：基于地图邻接边图（默认 d <= 4，自动兜底放宽）运行 Dijkstra，
   用凸权重 d^2 偏好逐步单音演进（如 Lyd -> Ion -> Mix -> Dor -> Aeo -> Phr -> Loc）。 */
function findMapPath(fromId, toId, opts){
  opts = opts || {};
  const L = opts.layout || mapState.pos || (typeof MODES !== "undefined" ? getCachedMapLayout(MODES) : null);
  if(!L || !L.nodes || !L.nodes.length) return [];
  const s = L.nodes.findIndex(n => n.id === fromId);
  const t = L.nodes.findIndex(n => n.id === toId);
  if(s < 0 || t < 0) return [];
  if(s === t) return [fromId];

  const n = L.nodes.length;
  const runDijkstra = maxEdge => {
    const dist = new Array(n).fill(Infinity);
    const prev = new Array(n).fill(-1);
    const vis = new Array(n).fill(false);
    dist[s] = 0;
    for(let step = 0; step < n; step++){
      let u = -1;
      for(let i = 0; i < n; i++){
        if(!vis[i] && (u < 0 || dist[i] < dist[u])) u = i;
      }
      if(u < 0 || dist[u] === Infinity || u === t) break;
      vis[u] = true;
      for(let v = 0; v < n; v++){
        if(vis[v] || u === v) continue;
        const d = L.D[u][v];
        if(d > maxEdge) continue;
        const w = d * d + 1e-4;
        if(dist[u] + w < dist[v]){
          dist[v] = dist[u] + w;
          prev[v] = u;
        }
      }
    }
    if(prev[t] < 0) return null;
    const out = [];
    for(let c = t; c >= 0; c = prev[c]) out.push(L.nodes[c].id);
    return out.reverse();
  };

  const baseMax = opts.edgesMax !== undefined ? opts.edgesMax : 4;
  return runDijkstra(baseMax) || runDijkstra(6) || runDijkstra(Infinity) || [];
}

/* ---------- 画：纯函数，输入布局 + 选中项，输出 SVG 字符串 ---------- */

function mapSVG(L, o){
  o = o || {};
  const sel = o.sel || null;
  const showVectors = o.vectors !== false && sel !== null;
  const edgesMax = o.edgesMax === undefined ? 4 : o.edgesMax;
  const k = o.k || 1;                       // = 1/zoom：几何随缩放走，标记与字保持原大
  const theme = o.theme !== undefined
    ? resolveMapTheme(o.theme)
    : (o.light !== undefined ? resolveMapTheme(!!o.light) : getMapTheme());
  const colorMode = MAP_COLOR_MODES.includes(o.colorMode)
    ? o.colorMode
    : (mapState.colorMode || "family");
  const rawPath = Array.isArray(o.path) ? o.path : (mapState.path || []);
  const byId = {};
  L.nodes.forEach((n, i) => { byId[n.id] = { n, i }; });
  const validPath = rawPath.filter(id => byId[id]);
  const pathStepOf = {};
  validPath.forEach((id, idx) => { pathStepOf[id] = idx + 1; });

  let edges = "";
  for(let i = 0; i < L.nodes.length; i++){
    for(let j = i + 1; j < L.nodes.length; j++){
      const d = L.D[i][j];
      if(d > edgesMax) continue;
      const A = L.nodes[i], B = L.nodes[j];
      const near = d <= 2;
      edges += `<line class="edge${near ? " d0" : ""}" vector-effect="non-scaling-stroke" x1="${A.x.toFixed(1)}" y1="${A.y.toFixed(1)}" x2="${B.x.toFixed(1)}" y2="${B.y.toFixed(1)}"/>`;
    }
  }

  let vectors = "", rings = "";
  if(showVectors && byId[sel]){
    const si = byId[sel].i, S = L.nodes[si];
    const accent = mapNodeColor(S, L, colorMode, theme);
    const labFont = (10 * k).toFixed(2);
    // 距离环：半径 = 2 / 4 / 6 个距离分；内联 style 覆盖 CSS，缩放字号真正生效
    [2, 4, 6].forEach(rr => {
      const r = (rr * L.unit).toFixed(1);
      if(+r > 900) return;
      rings += `<circle class="ring" vector-effect="non-scaling-stroke" cx="${S.x.toFixed(1)}" cy="${S.y.toFixed(1)}" r="${r}"/>`
             + `<text class="ringlab" style="font-size:${labFont}px" x="${(+S.x + +r + 4 * k).toFixed(1)}" y="${S.y.toFixed(1)}">${rr}</text>`;
    });
    for(let j = 0; j < L.nodes.length; j++){
      if(j === si) continue;
      const d = L.D[si][j];
      if(d > edgesMax) continue;
      const A = L.nodes[si], B = L.nodes[j];
      const dx = B.x - A.x, dy = B.y - A.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      // 向量起止缩进随 k 缩放，放大时箭头不再悬空远离节点圆
      const pad = Math.min(len * 0.35, 9 * k);
      const x1 = A.x + ux * pad, y1 = A.y + uy * pad;
      const x2 = B.x - ux * pad, y2 = B.y - uy * pad;
      const op = Math.max(0.28, 1 - d / (edgesMax + 0.6)).toFixed(2);
      const col = mapNodeColor(B, L, colorMode, theme);
      vectors += `<line class="vec" vector-effect="non-scaling-stroke" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-opacity="${op}"/>`;
      // 箭头
      const ah = 6 * k;
      vectors += `<polygon class="ahead" points="${(x2).toFixed(1)},${(y2).toFixed(1)} `
        + `${(x2 - ux * ah - uy * ah * 0.55).toFixed(1)},${(y2 - uy * ah + ux * ah * 0.55).toFixed(1)} `
        + `${(x2 - ux * ah + uy * ah * 0.55).toFixed(1)},${(y2 - uy * ah - ux * ah * 0.55).toFixed(1)}" `
        + `fill="${col}" fill-opacity="${op}"/>`;
      if(d <= 3){
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        vectors += `<text class="veclab" style="font-size:${labFont}px" x="${mx.toFixed(1)}" y="${(my - 3 * k).toFixed(1)}">${d.toFixed(d % 1 ? 1 : 0)}</text>`;
      }
    }
    vectors = `<circle class="selhalo" vector-effect="non-scaling-stroke" cx="${S.x.toFixed(1)}" cy="${S.y.toFixed(1)}" r="${(22 * k).toFixed(1)}" fill="none" stroke="${accent}"/>`
      + rings + vectors;
  }

  /* 最短演进路径高亮：连线 + 方向箭头 + 节点光环 + 步序徽章 */
  let pathSvg = "";
  if(validPath.length){
    const pp = MAP_PATH_PALETTE[theme] || MAP_PATH_PALETTE.dark;
    for(let s = 0; s < validPath.length - 1; s++){
      const A = byId[validPath[s]].n, B = byId[validPath[s + 1]].n;
      const dx = B.x - A.x, dy = B.y - A.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const pad = Math.min(len * 0.35, 9 * k);
      const x1 = A.x + ux * pad, y1 = A.y + uy * pad;
      const x2 = B.x - ux * pad, y2 = B.y - uy * pad;
      const ah = 7.5 * k;
      pathSvg += `<line class="path-edge" vector-effect="non-scaling-stroke" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${pp.stroke}" stroke-width="2.6" stroke-linecap="round"/>`;
      pathSvg += `<polygon class="path-arrow" points="${x2.toFixed(1)},${y2.toFixed(1)} `
        + `${(x2 - ux * ah - uy * ah * 0.55).toFixed(1)},${(y2 - uy * ah + ux * ah * 0.55).toFixed(1)} `
        + `${(x2 - ux * ah + uy * ah * 0.55).toFixed(1)},${(y2 - uy * ah - ux * ah * 0.55).toFixed(1)}" `
        + `fill="${pp.stroke}"/>`;
    }
    validPath.forEach((id, idx) => {
      const nd = byId[id].n;
      const bx = (nd.x + 9 * k).toFixed(1), by = (nd.y - 9 * k).toFixed(1);
      pathSvg += `<circle class="path-ring" vector-effect="non-scaling-stroke" cx="${nd.x.toFixed(1)}" cy="${nd.y.toFixed(1)}" r="${(10.5 * k).toFixed(1)}" fill="none" stroke="${pp.stroke}" stroke-width="1.8"/>`;
      pathSvg += `<g class="path-step" data-step="${idx + 1}" transform="translate(${bx},${by}) scale(${k.toFixed(3)})">`
        + `<circle r="6.5" fill="${pp.badgeBg}" stroke="none"/>`
        + `<text x="0" y="3" text-anchor="middle" font-size="8.5" font-weight="700" fill="${pp.badgeFg}">${idx + 1}</text></g>`;
    });
  }

  /* 标签避让：选中项先抢默认位（正下方），其次最拥挤的节点先摆；
     但绘制顺序把选中节点放最后置顶，保证最高视觉层级与点击命中优先级。 */
  const boxes = [];
  const kk = k;                                   // 标签在组内按 k 缩放，碰撞盒要用世界单位
  const nodeR = 6 * kk;                           // 节点圆的半径（世界单位）
  const boxOf = (cx, cy, w, h) => ({ x: cx, y: cy, w, h });
  const overlapArea = (a, b) => {
    const ox = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
    const oy = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
    return (ox > 0 && oy > 0) ? ox * oy : 0;
  };
  // 所有节点圆先当作障碍
  L.nodes.forEach(n => boxes.push(boxOf(n.x, n.y, nodeR * 2, nodeR * 2)));
  // 拥挤度：附近节点越多，越要先摆
  const crowd = L.nodes.map(n => L.nodes.filter(m => m !== n && Math.hypot(m.x - n.x, m.y - n.y) < 70 * kk).length);
  const order = L.nodes.map((n, i) => ({ n, i }))
    .sort((a, b) => (sel === b.n.id) - (sel === a.n.id) || crowd[b.i] - crowd[a.i])
    .map(o => o.n);

  const esc = typeof escapeHtml === "function" ? escapeHtml : s => String(s == null ? "" : s);
  const ndParts = [];
  let selPart = "";

  for(const n of order){
    const col = mapNodeColor(n, L, colorMode, theme);
    const isSel = sel === n.id;
    const stepNum = pathStepOf[n.id] || 0;
    const cls = "node" + (isSel ? " sel" : "") + (stepNum ? " in-path" : "");
    const label = MAP_ABBR[n.id] || n.n;
    const tw = mapLabelWidth(label);              // 组内坐标（含中文字宽）
    const th = 12;
    const w = tw * kk, h = th * kk;
    // 候选位：[组内 x 偏移, 基线 y]，由近到远铺三圈 —— 正下/正上最优先，其次左右，再往外推
    const tw2 = tw / 2;
    const cands = [
      [0, 19], [0, -13], [0, 31], [0, -25],
      [tw2 + 10, 4], [-(tw2 + 10), 4],
      [tw2 + 8, 19], [-(tw2 + 8), 19],
      [tw2 + 8, -13], [-(tw2 + 8), -13],
      [0, 43], [0, -37],
    ];
    for(const d of [1, 2, 3]){
      const dy = 19 + d * 13, dx = tw2 + 10 + d * 12;
      cands.push([0, dy], [0, -dy + 6]);
      cands.push([dx, 4], [-dx, 4]);
      cands.push([dx, 19 + d * 9], [-dx, 19 + d * 9]);
      cands.push([dx, -13 - d * 9], [-dx, -13 - d * 9]);
    }
    let best = null, bestScore = Infinity, bestBox = null;
    for(const [lx, ly] of cands){
      const cx = n.x + lx * kk, cy = n.y + ly * kk - h / 2;
      const box = boxOf(cx, cy, w, h);
      let ov = 0;
      for(const b of boxes) ov += overlapArea(box, b);
      const score = ov + (Math.abs(lx) + Math.abs(ly)) * 0.35 * kk * kk;   // 同等条件下越近越好
      if(score < bestScore){ bestScore = score; best = [lx, ly]; bestBox = box; }
      // 候选位由近到远排，第一个完全干净的位直接定案（距离惩罚不能把干净位挤掉）
      if(ov === 0){ best = [lx, ly]; bestBox = box; break; }
    }
    boxes.push(bestBox);
    const aria = `${n.cn}（${n.n}）${isSel ? "，当前选中" : ""}${stepNum ? `，路径第 ${stepNum} 步` : ""}`;
    const stepAttr = stepNum ? ` data-step="${stepNum}"` : "";
    const frag = `<g class="${cls}" data-id="${esc(n.id)}" transform="translate(${n.x.toFixed(1)},${n.y.toFixed(1)}) scale(${k.toFixed(3)})" tabindex="0" role="button" aria-label="${esc(aria)}" aria-pressed="${isSel ? "true" : "false"}"${stepAttr}>`
      + `<circle class="hit" r="13" cy="2" fill="transparent"/>`
      + `<circle r="6" stroke="${col}"/><text x="${best[0].toFixed(1)}" y="${best[1].toFixed(1)}">${esc(label)}</text>`
      + `<title>${esc(n.cn)} · ${esc(n.n)}</title></g>`;
    if(isSel) selPart = frag;
    else ndParts.push(frag);
  }
  const nd = ndParts.join("") + selPart;

  return `<g class="map-edges">${edges}</g><g class="map-vectors">${vectors}</g>`
    + (pathSvg ? `<g class="map-path">${pathSvg}</g>` : "")
    + `<g class="map-nodes">${nd}</g>`;
}

/* ---------- 6. 挂载、镜头、拖拽缩放 ---------- */
const MAP_ZOOM_MIN = 0.65, MAP_ZOOM_MAX = 3.4;
const mapState = {pos:null, cx:0, cy:0, zoom:1, anim:null, drag:null, moved:false,
  bound:false, dirty:true, inited:false, lastTheme:null, zoomRaf:0, pendingZoom:null,
  colorMode:"family", path:[]};
const mapLayoutCache = {};

function getMapColorMode(){
  return mapState.colorMode || "family";
}

function setMapColorMode(mode){
  if(MAP_COLOR_MODES.includes(mode)){
    mapState.colorMode = mode;
    if(mapState.pos){
      paintMap();
      renderMapLegend();
    }
  }
  return mapState.colorMode;
}

function setMapPath(ids){
  const list = Array.isArray(ids)
    ? ids
    : (ids && Array.isArray(ids.path) ? ids.path : []);
  mapState.path = list.filter(id => typeof id === "string" && id.length > 0);
  if(mapState.pos) paintMap();
  return mapState.path.slice();
}

function getCachedMapLayout(modes){
  const vKey = (typeof state !== "undefined" && state && state.voicing) ? state.voicing : "7";
  const key = vKey + ":" + (modes ? modes.length : 0);
  if(!mapLayoutCache[key]) mapLayoutCache[key] = layoutMap(modes);
  return mapLayoutCache[key];
}

function mapViewBox(){
  const w = MAP_VIEW.w / mapState.zoom, h = MAP_VIEW.h / mapState.zoom;
  return { x: mapState.cx - w / 2, y: mapState.cy - h / 2, w, h };
}
function mapApplyViewBox(){
  if(typeof $ !== "function") return;
  const svg = $("#map");
  if(!svg) return;
  const v = mapViewBox();
  svg.setAttribute("viewBox", `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.w.toFixed(2)} ${v.h.toFixed(2)}`);
}
function mapApply(){
  mapApplyViewBox();
  // 已经画好的节点带的是旧 k，缩放时整块重画一次（布局结果缓存，不会重排）
  if(mapState.pos) paintMap();
}
function mapClamp(){
  const L = mapState.pos || {W: MAP_VIEW.w, H: MAP_VIEW.h};
  const v = mapViewBox();
  const halfW = v.w / 2, halfH = v.h / 2;
  // 视口大于世界画布时（如 zoom=0.65）居中锁死，避免上下界反转把镜头甩偏
  if(L.W <= v.w) mapState.cx = L.W / 2;
  else mapState.cx = Math.min(L.W - halfW, Math.max(halfW, mapState.cx));
  if(L.H <= v.h) mapState.cy = L.H / 2;
  else mapState.cy = Math.min(L.H - halfH, Math.max(halfH, mapState.cy));
}
function mapSetZoom(z, clientX, clientY){
  const svg = $("#map");
  if(!svg) return;
  const r = svg.getBoundingClientRect();
  if(!r.width || !r.height) return;
  const v = mapViewBox();
  const fx = clientX === undefined ? 0.5 : (clientX - r.left) / r.width;
  const fy = clientY === undefined ? 0.5 : (clientY - r.top) / r.height;
  const wx = v.x + fx * v.w, wy = v.y + fy * v.h;      // 指针下的世界点
  const nz = Math.min(MAP_ZOOM_MAX, Math.max(MAP_ZOOM_MIN, z));
  if(Math.abs(nz - mapState.zoom) < 1e-4) return;
  const w2 = MAP_VIEW.w / nz, h2 = MAP_VIEW.h / nz;
  mapState.zoom = nz;
  mapState.cx = wx + (0.5 - fx) * w2;                  // 让那个世界点停在指针下
  mapState.cy = wy + (0.5 - fy) * h2;
  mapClamp();
  mapApply();
}

function renderMapLegend(){
  if(typeof $ !== "function") return;
  const leg = $("#mapLegend");
  if(!leg || !mapState.pos) return;
  const theme = getMapTheme();
  const mode = getMapColorMode();
  const esc = typeof escapeHtml === "function" ? escapeHtml : s => String(s == null ? "" : s);
  if(mode === "brightness"){
    const ramp = MAP_BRIGHT_RAMPS[theme] || MAP_BRIGHT_RAMPS.dark;
    const labels = ["暗冷", "偏暗", "中性", "偏明", "明暖"];
    leg.innerHTML = labels.map((lb, idx) =>
      `<span><i style="background:${ramp[idx]}"></i>${lb}</span>`).join("");
  } else if(mode === "tension"){
    const ramp = MAP_TENSION_RAMPS[theme] || MAP_TENSION_RAMPS.dark;
    const labels = ["0 三全音", "1 三全音", "2 三全音", "3 三全音", "4+ 高张力"];
    leg.innerHTML = labels.map((lb, idx) =>
      `<span><i style="background:${ramp[idx]}"></i>${lb}</span>`).join("");
  } else {
    const fams = ORIGIN_ORDER.filter(f => mapState.pos.nodes.some(n => n.p === f));
    leg.innerHTML = fams.map(k => {
      const o = ORIGIN_OF[k];
      return `<span title="${esc(o ? o.note : "")}"><i style="background:${mapFamColor(k, theme)}"></i>${esc(o ? o.cn : k)}</span>`;
    }).join("");
  }
  mapState.lastTheme = theme + ":" + mode;
}

function mapIsVisible(){
  if(typeof document === "undefined") return true;
  const sec = document.getElementById("secMap");
  if(!sec) return true;
  return sec.classList.contains("on");
}

function renderMap(){
  mapState.pos = getCachedMapLayout(MODES);
  const cur = mapState.pos.nodes.find(n => n.id === state.A) || mapState.pos.nodes[0];
  if(!mapState.inited){
    mapState.cx = cur.x; mapState.cy = cur.y; mapState.zoom = 1;
    mapState.inited = true;
  } else if(mapState.dirty){
    mapState.cx = cur.x; mapState.cy = cur.y;
  }
  mapClamp();
  mapState.dirty = false;
  mapApply();          // 同步 viewBox 并只调用一次 paintMap
  renderMapLegend();
  bindMapGestures();
}

function paintMap(){
  if(!mapState.pos || typeof $ !== "function") return;
  const svg = $("#map");
  if(!svg) return;
  const k = 1 / mapState.zoom;
  const theme = getMapTheme();
  const colorMode = getMapColorMode();
  svg.innerHTML = mapSVG(mapState.pos, {
    sel: state.A, k, theme, colorMode, path: mapState.path,
  });
  if(mapState.lastTheme !== (theme + ":" + colorMode)) renderMapLegend();
}

function bindMapGestures(){
  if(mapState.bound || typeof $ !== "function") return;
  const svg = $("#map");
  if(!svg) return;
  mapState.bound = true;

  // 单容器事件委托替代每次 paintMap 重绑 60 个节点监听
  svg.addEventListener("click", e => {
    const g = e.target && e.target.closest ? e.target.closest(".node[data-id]") : null;
    if(!g) return;
    if(mapState.moved){ mapState.moved = false; return; }   // 拖拽结束的那一下不算点击
    switchMode(g.dataset.id);
  });

  // 键盘无障碍：焦点落在任意调式节点上按 Enter / Space 切换调式
  svg.addEventListener("keydown", e => {
    if(e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
    const g = e.target && e.target.closest ? e.target.closest(".node[data-id]") : null;
    if(!g) return;
    e.preventDefault();
    if(typeof switchMode === "function") switchMode(g.dataset.id);
  });

  // 注意：这里**不能**用 setPointerCapture —— 它会把随后的 click 重定向到 <svg>，
  // 改用 window 上挂移动/抬起并按 pointerId 隔离多指触控。
  const onMove = e => {
    const d = mapState.drag;
    if(!d || e.pointerId !== d.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if(!d.moved && Math.hypot(dx, dy) < 7) return;            // 7px 以内都当点击（手抖不算拖）
    d.moved = true;
    const v = mapViewBox();
    mapState.cx = d.cx - dx * (v.w / d.w);
    mapState.cy = d.cy - dy * (v.h / d.h);
    mapClamp();
    mapApplyViewBox();
  };

  const endDrag = e => {
    const d = mapState.drag;
    if(d && e && e.pointerId !== undefined && e.pointerId !== d.pointerId) return;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", endDrag);
    window.removeEventListener("pointercancel", endDrag);
    if(!d) return;
    mapState.moved = d.moved;
    mapState.drag = null;
    svg.classList.remove("dragging");
    if(d.moved) setTimeout(() => { mapState.moved = false; }, 0);   // 让紧随其后的 click 先读到 moved
  };

  svg.addEventListener("pointerdown", e => {
    if(e.button !== 0 || mapState.drag) return;
    cancelAnimationFrame(mapState.anim);
    const r = svg.getBoundingClientRect();
    if(!r.width || !r.height) return;
    mapState.drag = {
      pointerId: e.pointerId,
      x: e.clientX, y: e.clientY,
      cx: mapState.cx, cy: mapState.cy,
      w: r.width, h: r.height, moved: false,
    };
    mapState.moved = false;
    svg.classList.add("dragging");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  });

  // 滚轮缩放经 rAF 合并节流，每帧最多重绘一次 SVG
  svg.addEventListener("wheel", e => {
    e.preventDefault();
    const f = Math.exp(-e.deltaY * 0.0016);
    if(!mapState.pendingZoom){
      mapState.pendingZoom = { factor: f, x: e.clientX, y: e.clientY };
    } else {
      mapState.pendingZoom.factor *= f;
      mapState.pendingZoom.x = e.clientX;
      mapState.pendingZoom.y = e.clientY;
    }
    if(!mapState.zoomRaf){
      mapState.zoomRaf = requestAnimationFrame(() => {
        mapState.zoomRaf = 0;
        const p = mapState.pendingZoom;
        mapState.pendingZoom = null;
        if(p) mapSetZoom(mapState.zoom * p.factor, p.x, p.y);
      });
    }
  }, { passive: false });

  svg.addEventListener("dblclick", e => {
    e.preventDefault();
    mapState.zoom = 1;
    mapClamp();
    mapApply();
    centerMapOn(state.A, 260);
  });
}

function centerMapOn(id, dur){
  const L = mapState.pos;
  if(!L || !mapIsVisible()){ mapState.dirty = true; return; }
  const node = L.nodes.find(n => n.id === id);
  if(!node) return;
  cancelAnimationFrame(mapState.anim);
  const fx = mapState.cx, fy = mapState.cy;
  const tx = node.x, ty = node.y;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(reduce || (Math.abs(fx - tx) < 0.5 && Math.abs(fy - ty) < 0.5)){
    mapState.cx = tx; mapState.cy = ty; mapClamp(); mapApplyViewBox(); return;
  }
  const t0 = performance.now(), d = dur || 380;
  const ease = x => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  const step = now => {
    const k = Math.min(1, (now - t0) / d), e2 = ease(k);
    mapState.cx = fx + (tx - fx) * e2;
    mapState.cy = fy + (ty - fy) * e2;
    mapApplyViewBox();
    if(k < 1) mapState.anim = requestAnimationFrame(step);
    else { mapClamp(); mapApplyViewBox(); }
  };
  mapState.anim = requestAnimationFrame(step);
}

// 切换调式/三七和弦时：地图不可见则只标脏跳过，切入时按需刷新
function syncMap(){
  if(!mapState.pos) return;
  if(!mapIsVisible()){ mapState.dirty = true; return; }
  const next = getCachedMapLayout(MODES);
  if(next !== mapState.pos){
    mapState.pos = next;
    mapClamp();
    mapApplyViewBox();
  }
  mapState.dirty = false;
  paintMap();
}

uiRegister("map", syncMap);
