/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4j. 导出与分享：谱面 SVG / PNG、URL 状态 ----------
 *
 * 谱面在页面里是一段 <g> 标记 + 外链样式（.svstaff .nh 那些），
 * 直接 XMLSerializer 出来的文件到别处会丢样式、且 currentColor 无从解析。
 * 所以导出时重新拼一个自包含的 <svg>：内联一份去掉 .svstaff 前缀的样式、
 * 显式给 color 与背景色，再套上外框留白。
 * Bravura 字体以 base64 内嵌进 <style>（fonts/Bravura.otf 取得到时）——
 * SVG-as-<img> 与别处打开的 .svg 加载不了外部字体，不内嵌的话没装系统
 * Bravura 的机器上音符头全是豆腐块。
 *
 * PNG 走「blob URL → <img> → canvas」：比 toDataURL 稳。
 */

const EXPORT_TARGETS = { staff: "#staff", chord: "#chordStaff", deck: "#deckStaff" };
const EXPORT_PAD = 12;
const MUSICXML_MIME = "application/vnd.recordare.musicxml+xml;charset=utf-8";

/* applyHash 在首轮 renderAll 之前跑；renderDetail 的 stamp 变化会清掉 state.chordEx，
   用这个一次性标志让「链接带来的借用和弦」活过第一轮渲染（hashchange 二次触发不受影响）。 */
let chordExPending = false;

// 与 shell.html 里 .svstaff 那套规则同源，去掉前缀并把 currentColor 落到具体颜色；
// .brk（直连谱号两端短横）与 .warn（违规红点）以前漏了，导出后会丢样式。
// @WARN@ 按主题替换（深色 #ff8f7a / 浅色 #c0392b，同 var(--bad)）。
// @WARM@ 是特征音染色符头的暖色（同 var(--warm)）：PR#1 补了 .brk/.warn，这里漏了 .hi。
const EXPORT_CSS = [
  "svg{color:@FG@}",
  'text{font-family:Bravura,"Bravura Text",serif}',
  ".sl{stroke:currentColor;stroke-width:1.3;opacity:.55;stroke-linecap:butt}",
  ".bl{stroke:currentColor;stroke-width:1.6;opacity:.8;stroke-linecap:butt}",
  ".bl2{stroke:currentColor;stroke-width:3.4;opacity:.9;stroke-linecap:butt}",
  ".led{stroke:currentColor;stroke-width:1.6;opacity:.6;stroke-linecap:butt}",
  ".st{stroke:currentColor;stroke-width:1.2;opacity:.85;stroke-linecap:butt}",
  ".nh,.clef,.ksig,.acc,.ts,.rst,.dot{fill:currentColor;font-size:40px}",
  ".tie{fill:currentColor;opacity:.85}",
  ".brc{fill:currentColor;opacity:.95;font-size:40px}",
  ".brk{fill:none;stroke:currentColor;stroke-width:1.3;opacity:.9;stroke-linecap:round}",
  ".warn{fill:@WARN@;stroke:none}",
  ".nh.hi{fill:@WARM@}",
  '.lab,.cnm{font-family:ui-sans-serif,system-ui,"Microsoft YaHei",sans-serif;text-anchor:middle;fill:currentColor;opacity:.72;font-size:11px}',
].join("");

function exportPalette(){
  const theme = (document.documentElement.dataset.theme || "dark");
  if(theme === "light")  return { fg:"#28221d", bg:"#fffdf9", warn:"#b83227", warm:"#b55d12" };
  if(theme === "slate")  return { fg:"#e1e8ef", bg:"#1b222b", warn:"#e06c5f", warm:"#e6a95c" };
  if(theme === "carbon") return { fg:"#dfe7e4", bg:"#181b1c", warn:"#e06c5f", warm:"#e6a95c" };
  return { fg:"#e7e4de", bg:"#1e2023", warn:"#e06c5f", warm:"#e6a95c" };
}

/* Bravura 以 base64 内嵌进导出文件：SVG-as-<img> 和别处打开的 .svg 都加载不了
   外部字体，没装系统 Bravura 的机器上音符头会缺字形。取不到字体（file:// 的
   fetch 限制等）就返回空串，退回「依赖本机字体」的现状。结果缓存，只取一次。 */
let EXPORT_FONT_CSS = null;      // 成功后缓存 @font-face 字符串（失败为 ""）
let EXPORT_FONT_TRY = null;      // 进行中的 Promise

function exportFontCSS(){
  if(EXPORT_FONT_CSS !== null) return Promise.resolve(EXPORT_FONT_CSS);
  if(!EXPORT_FONT_TRY){
    EXPORT_FONT_TRY = (async () => {
      try{
        const res = await fetch("fonts/Bravura.otf");
        if(!res.ok) throw new Error("HTTP " + res.status);
        const buf = new Uint8Array(await res.arrayBuffer());
        let bin = "";
        for(let i = 0; i < buf.length; i += 0x8000)
          bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        EXPORT_FONT_CSS = '@font-face{font-family:Bravura;src:url(data:font/otf;base64,'
          + btoa(bin) + ') format("opentype")}';
      }catch(e){
        EXPORT_FONT_CSS = "";
      }
      return EXPORT_FONT_CSS;
    })();
  }
  return EXPORT_FONT_TRY;
}
exportFontCSS();   // 启动预热：等用户点导出时多半已经就绪

function escapeExportXml(s){
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* 页面里的谱面 <svg> → 自包含的 SVG 字符串（含内嵌字体；异步等字体取完） */
async function staffSnapshot(svg, pal){
  if(!svg) return null;
  pal = pal || exportPalette();
  const fontCSS = await exportFontCSS();
  const vb = (svg.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
  const w = vb[2] || parseFloat(svg.getAttribute("width")) || 320;
  const h = vb[3] || parseFloat(svg.getAttribute("height")) || 120;
  const W = w + EXPORT_PAD * 2, H = h + EXPORT_PAD * 2;
  const css = (fontCSS ? fontCSS : "")
    + EXPORT_CSS.replace(/@FG@/g, pal.fg).replace(/@WARN@/g, pal.warn).replace(/@WARM@/g, pal.warm);
  const m = typeof activeMode === "function" ? activeMode() : null;
  const t = typeof tonicObj === "function" ? tonicObj() : null;
  const what = (m ? m.cn : "谱面") + (t ? " · " + noteName(t.li, t.acc) : "");
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"'
    + ' viewBox="0 0 ' + W + ' ' + H + '" style="color:' + pal.fg + '">'
    + "<title>" + escapeExportXml(what) + " — 幻歌鸟调色盘</title>"
    + "<desc>幻歌鸟调色盘 Gengoetori Palette · © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License</desc>"
    + "<style>" + css + "</style>"
    + '<rect width="' + W + '" height="' + H + '" fill="' + pal.bg + '"/>'
    + '<g transform="translate(' + EXPORT_PAD + "," + EXPORT_PAD + ')">'
    + svg.innerHTML
    + "</g></svg>";
}

/* 文件名：幻歌鸟调色盘-多利亚-C-音阶-20261026 */
function exportName(tag, kind){
  const m = typeof activeMode === "function" ? activeMode() : null;
  const t = typeof tonicObj === "function" ? tonicObj() : null;
  const who = (m ? m.cn : "谱面") + (t ? "-" + noteName(t.li, t.acc) : "");
  const d = new Date();
  const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  return `幻歌鸟调色盘-${who}-${tag}-${stamp}.${kind}`;
}

function mimeForFilename(filename){
  const fn = String(filename || "").toLowerCase();
  if(fn.endsWith(".musicxml") || fn.endsWith(".xml")) return MUSICXML_MIME;
  if(fn.endsWith(".svg")) return "image/svg+xml;charset=utf-8";
  if(fn.endsWith(".png")) return "image/png";
  if(fn.endsWith(".mid") || fn.endsWith(".midi")) return "audio/midi";
  if(fn.endsWith(".json")) return "application/json;charset=utf-8";
  return "application/octet-stream";
}

function saveBlob(blob, filename){
  const data = (blob instanceof Blob)
    ? blob
    : new Blob([blob], { type: mimeForFilename(filename) });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
}

function svgToPngBlob(svgText, pxW, pxH, scale, done){
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svgText], { type:"image/svg+xml;charset=utf-8" }));
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = Math.round(pxW * scale);
    c.height = Math.round(pxH * scale);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    c.toBlob(b => { done(b); }, "image/png");
  };
  img.onerror = () => { URL.revokeObjectURL(url); done(null); };
  img.src = url;
}

function toast(msg){
  let el = document.getElementById("toast");
  if(!el){
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
  }
  const host = (typeof document !== "undefined" && document.querySelector)
    ? (document.querySelector("dialog[open]") || document.body)
    : null;
  if(host && el.parentNode !== host) host.appendChild(el);
  el.textContent = msg;
  el.classList.add("on");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.classList.remove("on");
    if(document.body && el.parentNode !== document.body && !document.querySelector("dialog[open]")){
      document.body.appendChild(el);
    }
  }, 2200);
}

async function exportStaff(which, kind){
  const sel = EXPORT_TARGETS[which];
  const svg = sel ? document.querySelector(sel) : null;
  if(!svg || !svg.innerHTML.trim()){ toast("这张谱面还没有内容"); return; }
  const text = await staffSnapshot(svg);
  if(!text){ toast("导出失败"); return; }
  if(kind === "svg"){
    saveBlob(new Blob([text], { type:"image/svg+xml;charset=utf-8" }), exportName("谱面", "svg"));
    toast("已导出 SVG（矢量，可再编辑）");
    return;
  }
  const m = text.match(/width="([\d.]+)" height="([\d.]+)"/);
  const pxW = m ? +m[1] : 600, pxH = m ? +m[2] : 300;
  const scale = Math.min(3, Math.max(1.5, 1400 / pxW));   // 窄的谱面放大到够清楚
  svgToPngBlob(text, pxW, pxH, scale, blob => {
    if(!blob){ toast("PNG 导出失败，换 SVG 试试"); return; }
    saveBlob(blob, exportName("谱面", "png"));
    const dim = Math.round(pxW * scale) + "×" + Math.round(pxH * scale);
    if(!EXPORT_FONT_CSS){
      toast("已导出 PNG（" + dim + "）；本地模式未内嵌谱面字体，若缺音符请改用 SVG 或桌面版");
    } else {
      toast("已导出 PNG（" + dim + "）");
    }
  });
}

function exportScaleMusicXml(){
  if(typeof buildMusicXmlScale !== "function"){
    toast("MusicXML 导出引擎未加载");
    return;
  }
  const m = typeof activeMode === "function" ? activeMode() : (typeof byId === "function" ? byId(state.A) : null);
  const t = typeof tonicObj === "function" ? tonicObj() : { pc: 0, li: 0, acc: 0 };
  if(!m){ toast("当前没有可导出的音阶"); return; }
  const xml = buildMusicXmlScale(m, t, {
    meter: (typeof deck !== "undefined" && deck && deck.meter) ? deck.meter : "4/4",
    bpm: typeof curBpm === "function" ? curBpm() : 96,
    octave: (typeof state !== "undefined" && state.oct) ? state.oct : 0,
  });
  saveBlob(new Blob([xml], { type: MUSICXML_MIME }), exportName("音阶", "musicxml"));
  toast("已导出音阶 MusicXML 4.0");
}

function exportDeckMusicXml(){
  if(typeof buildMusicXmlDeck !== "function"){
    toast("MusicXML 导出引擎未加载");
    return;
  }
  if(typeof deck === "undefined" || !deck || !Array.isArray(deck.slots) || !deck.slots.some(Boolean)){
    toast("进行台还没有和弦");
    return;
  }
  const m = typeof baseMode === "function" ? baseMode() : (typeof byId === "function" ? byId(state.A) : null);
  const t = typeof tonicObj === "function" ? tonicObj() : { pc: 0, li: 0, acc: 0 };
  const totalOct = ((typeof state !== "undefined" && state.oct) ? state.oct : 0) + (deck.oct || 0);
  const meter = typeof deckMeter === "function" ? deckMeter() : (deck.meter || "4/4");
  const layout = (deck.satb && deck.four) ? "satb4" : "grand";
  const xml = buildMusicXmlDeck(deck.slots, m, t, {
    meter,
    bpm: typeof curBpm === "function" ? curBpm() : 96,
    layout,
    satb: !!deck.satb,
    four: !!deck.four,
    oct: totalOct,
    octOffset: totalOct,
  });
  saveBlob(new Blob([xml], { type: MUSICXML_MIME }), exportName("进行", "musicxml"));
  toast("已导出进行台 MusicXML 4.0");
}

function copyShareLink(){
  syncHash();
  const hash = "#" + hashOfState();
  const base = (typeof location !== "undefined" && location.href)
    ? location.href.split("#")[0]
    : "";
  const url = base + hash;
  if(typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function"){
    navigator.clipboard.writeText(url).then(
      () => toast("已复制分享链接"),
      () => fallbackCopyText(url)
    );
    return;
  }
  fallbackCopyText(url);
}

function fallbackCopyText(text){
  try{
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    const host = document.querySelector("dialog[open]") || document.body;
    host.appendChild(ta);
    ta.select();
    const ok = typeof document.execCommand === "function" && document.execCommand("copy");
    ta.remove();
    toast(ok ? "已复制分享链接" : "复制失败，请手动复制地址栏链接");
  }catch(_){
    toast("复制失败，请手动复制地址栏链接");
  }
}

function openExportDialog(){
  if(typeof renderMidiHint === "function") renderMidiHint();
  const dlg = document.querySelector("#exportDlg");
  if(dlg && !dlg.open && typeof dlg.showModal === "function") dlg.showModal();
}

function bindExportDialog(){
  if(typeof document === "undefined" || typeof document.querySelector !== "function") return;
  const q = sel => document.querySelector(sel);
  const btnOpen = q("#btnExport");
  if(btnOpen && !btnOpen._expBound){
    btnOpen._expBound = true;
    btnOpen.onclick = openExportDialog;
  }
  const btnClose = q("#exportClose") || q("#expClose");
  if(btnClose && !btnClose._expBound){
    btnClose._expBound = true;
    btnClose.onclick = () => {
      const dlg = q("#exportDlg");
      if(dlg && typeof dlg.close === "function") dlg.close();
    };
  }
  const wire = (sel, fn) => {
    const el = q(sel);
    if(el && !el._expBound){ el._expBound = true; el.onclick = fn; }
  };
  wire("#btnExpScaleXml", exportScaleMusicXml);
  wire("#btnExpDeckXml", exportDeckMusicXml);
  wire("#btnDeckXml", exportDeckMusicXml);
  wire("#btnExpScaleSvg", () => exportStaff("staff", "svg"));
  wire("#btnExpScalePng", () => exportStaff("staff", "png"));
  wire("#btnExpDeckSvg", () => exportStaff("deck", "svg"));
  wire("#btnExpDeckPng", () => exportStaff("deck", "png"));
  wire("#btnCopyLink", copyShareLink);
}

/* ---------- URL 状态：一个链接复现现场 ---------- */

function safeDecodeParam(s){
  if(s == null) return "";
  try{ return decodeURIComponent(s); }catch(_){ return null; }
}

function hashOfState(){
  const parts = ["m=" + state.A, "t=" + state.tone, "v=" + state.voicing,
    "o=" + (state.oct || 0), "sv=" + URL_CODEC_VERSION];
  if(state.b4) parts.push("b4=" + state.b4);
  if(state.b7) parts.push("b7=" + state.b7);
  if(state.pentaChord === "quintal") parts.push("pc=quintal");
  // 借来的和弦要连根音和拼写一起带上，否则对方看到的是另一个和弦
  if(state.chordEx){
    const ex = urlExToParam(state.chordEx);
    if(ex) parts.push("x=" + encodeURIComponent(JSON.stringify(ex)));
  }
  if(typeof deck !== "undefined" && deck.slots.some(Boolean)){
    // d2 是完整 JSON（含 ex 槽）；老的 d= 只写 s.m，借来的和弦会被还原成级数和弦
    parts.push("d2=" + encodeURIComponent(JSON.stringify(urlDeckToParam(deck.slots))));
    parts.push("mt=" + encodeURIComponent(deck.meter || "4/4"));
    if(deck.satb) parts.push("ds=1");
    if(deck.four) parts.push("df=1");
    if(deck.oct) parts.push("do=" + deck.oct);
  }
  return parts.join("&");
}

let hashLast = "";

function syncHash(){
  if(!window.history || !history.replaceState) return;
  const q = hashOfState();
  if(q === hashLast) return;
  hashLast = q;
  try{ history.replaceState(null, "", "#" + q); }catch(_){}
}

function applyHash(){
  const raw = (location.hash || "").replace(/^#/, "");
  if(!raw) return false;
  const map = Object.create(null);
  raw.split("&").forEach(kv => {
    const i = kv.indexOf("=");
    if(i > 0){
      const k = kv.slice(0, i);
      if(k !== "__proto__" && k !== "constructor" && k !== "prototype"){
        map[k] = kv.slice(i + 1);
      }
    }
  });
  let hit = false;
  const mVal = map.m ? safeDecodeParam(map.m) : null;
  if(mVal && byId(mVal)){ state.A = mVal; hit = true; }
  const tn = parseInt(map.t, 10);
  if(isFinite(tn) && TONICS[tn]){ state.tone = tn; hit = true; }
  // 走 store.set 才会持久化：这些键不在 SESSION_KEYS 里，直接赋值刷新后会回旧值
  if(map.v === "3" || map.v === "7"){ store.set("voicing", map.v); hit = true; }
  const oc = parseInt(map.o, 10);
  if(isFinite(oc)){ store.set("oct", Math.max(-2, Math.min(2, oc))); hit = true; }

  if(map.b4 !== undefined){
    const b4 = parseInt(map.b4, 10);
    if(b4 === 0 || b4 === 5 || b4 === 6){ store.set("b4", b4); hit = true; }
  } else if(state.b4){
    store.set("b4", 0); hit = true;
  }
  if(map.b7 !== undefined){
    const b7 = parseInt(map.b7, 10);
    if(b7 === 0 || b7 === 10 || b7 === 11){ store.set("b7", b7); hit = true; }
  } else if(state.b7){
    store.set("b7", 0); hit = true;
  }
  if(map.pc === "tertian" || map.pc === "quintal"){
    store.set("pentaChord", map.pc); hit = true;
  } else if(state.pentaChord && state.pentaChord !== "tertian"){
    store.set("pentaChord", "tertian"); hit = true;
  }

  if(map.d2 || map.d){
    if(typeof deck !== "undefined"){
      let slots = null;
      const fallbackMode = () => (typeof baseMode === "function" ? baseMode() : byId(state.A));
      if(map.d2){
        // 槽位级数 d 要按槽位音阶的实际音数收敛；未知 o.m 回落 null 时按当前音阶长度收敛
        const modeLen = id => {
          const m = (id && byId(id)) || fallbackMode();
          return m ? m.pcs.length : 0;
        };
        try{
          const dec = safeDecodeParam(map.d2);
          if(dec !== null) slots = urlDeckFromParam(JSON.parse(dec), byId, modeLen);
        }catch(_){}
      }
      if(!slots && map.d){
        const decD = safeDecodeParam(map.d);
        if(decD !== null) slots = legacyDeckSlots(decD);   // 老链接照旧能开
      }
      if(slots){
        deck.slots = new Array(DECK_N).fill(null);
        slots.slice(0, DECK_N).forEach((s, i) => {
          if(s && !s.ex){
            const sm = (s.m && byId(s.m)) || fallbackMode();
            if(sm && s.d >= sm.pcs.length){
              s.d = typeof clampDeg === "function" ? clampDeg(s.d, sm) : Math.max(0, Math.min(sm.pcs.length - 1, s.d));
            }
          }
          deck.slots[i] = s || null;
        });
        if(map.mt){
          const mt = safeDecodeParam(map.mt);
          if(mt && METERS.some(x => x.id === mt)) deck.meter = mt;
        }
        deck.satb = map.ds === "1";
        deck.four = map.df === "1";
        if(map.do !== undefined){
          const doc = parseInt(map.do, 10);
          deck.oct = isFinite(doc) ? Math.max(-2, Math.min(2, doc)) : 0;
        } else {
          deck.oct = 0;
        }
        if(deck.slots.some(Boolean)) hit = true;
        if(typeof saveDeck === "function") saveDeck();
      }
    }
  }
  if(map.x){
    try{
      const decX = safeDecodeParam(map.x);
      const ex = decX !== null ? urlExFromParam(JSON.parse(decX)) : null;
      if(ex){ state.chordEx = ex; chordExPending = true; hit = true; }
    }catch(_){}
  } else {
    if(state.chordEx){ state.chordEx = null; hit = true; }
    chordExPending = false;
  }
  hashLast = raw;
  return hit;
}

/* v1 的 d= 格式：m.d.n.inv.spread.beats.rest，用 ~ 分格。留着只为老链接还能打开。 */
function legacyDeckSlots(str){
  const out = new Array(DECK_N).fill(null);
  str.split("~").slice(0, DECK_N).forEach((s, i) => {
    if(!s) return;
    const f = s.split(".");
    const d = parseInt(f[1], 10);
    if(!isFinite(d)){
      if(f[0] === "-" && f[5] === "1") return;   // 空槽
      return;
    }
    const mId = (f[0] && f[0] !== "-" && byId(f[0])) ? f[0] : null;
    const sm = mId ? byId(mId) : (typeof byId === "function" ? byId(state.A) : null);
    const deg = (typeof clampDeg === "function" && sm)
      ? clampDeg(d, sm)
      : Math.max(0, Math.min(sm ? sm.pcs.length - 1 : 11, d));
    const nRaw = parseInt(f[2], 10);
    const invRaw = parseInt(f[3], 10);
    const beatsVal = f[5] ? urlBeats(f[5]) : null;
    out[i] = {
      m: mId,
      d: deg,
      n: (f[2] && isFinite(nRaw)) ? Math.max(2, Math.min(CHORD_MAX, nRaw)) : null,
      inv: (f[3] && isFinite(invRaw)) ? Math.max(0, Math.min(9, invRaw)) : 0,
      spread: f[4] === "o" ? "open" : "close",
      beats: beatsVal,
      rest: f[6] === "1",
      ex: null,
    };
  });
  return out;
}

/* 事件：导出按钮（详情谱面 / 和弦谱面 / 进行台谱面） */
document.addEventListener("click", e => {
  const b = e.target.closest("[data-exp]");
  if(!b) return;
  e.preventDefault();
  exportStaff(b.dataset.exp, b.dataset.kind === "png" ? "png" : "svg");
});

window.addEventListener("hashchange", () => {
  if(applyHash()){
    renderAll();
    chordExPending = false;
  }
});

bindExportDialog();
