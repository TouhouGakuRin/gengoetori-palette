/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 分享链接的编解码：把「进行台 8 格 + 借来的和弦」压成能塞进 #hash 的 JSON。
   单独成文件是为了能脱离 DOM 直接测（tests/link.test.mjs）。
   原则：解不出来就丢掉那一格，绝不猜一个近似的和弦顶上——猜错比缺失更难发现。 */

const URL_CODEC_VERSION = 2;
const URL_MAX_TONES = 7;
const URL_MAX_INV = 9;
const URL_IV_MIN = -24;
const URL_IV_MAX = 36;
const URL_EX_KINDS = [
  "borrow",
  "secondary",
  "secDim",
  "tritoneSub",
  "neapolitanAug6",
  "modalInterchange",
  "negative",
];

function urlMod12(n){
  const v = parseInt(n, 10);
  if(!isFinite(v)) return null;
  return ((v % 12) + 12) % 12;
}

function urlClampIv(x){
  const v = parseInt(x, 10);
  if(!isFinite(v)) return 0;
  return Math.max(URL_IV_MIN, Math.min(URL_IV_MAX, v));
}

function urlFallbackIvs(root, tones){
  const out = [];
  let prev = -1;
  for(let i = 0; i < tones.length; i++){
    let iv = ((tones[i] - root) % 12 + 12) % 12;
    while(i > 0 && iv <= prev) iv += 12;
    prev = iv;
    out.push(Math.min(URL_IV_MAX, iv));
  }
  return out;
}

function urlBeats(n){
  if(n === null || n === undefined || n === "") return null;
  const raw = Number(n);
  if(!isFinite(raw) || raw <= 0) return null;
  const v = Math.round(raw * 2) / 2;
  return Math.max(0.5, Math.min(8, v));
}

/* 借来的和弦 / 副属和弦：根音、音高集合、拼写、来源/目标都带着走，否则对方看到的是另一个和弦 */
function urlExToParam(ex){
  if(!ex || !Array.isArray(ex.tones) || !ex.tones.length) return null;
  const root = urlMod12(ex.root);
  const tones = ex.tones.slice(0, URL_MAX_TONES).map(urlMod12).filter(function(x){ return x !== null; });
  if(root === null || !tones.length) return null;
  const rawIvs = Array.isArray(ex.ivs) && ex.ivs.length ? ex.ivs.slice(0, URL_MAX_TONES).map(urlClampIv) : urlFallbackIvs(root, tones);
  const kindParam = ex.kind === "secondary"
    ? 1
    : ((!ex.kind || ex.kind === "borrow")
      ? 0
      : (URL_EX_KINDS.indexOf(ex.kind) >= 0 ? ex.kind : 0));
  const out = {
    r: root,
    t: tones,
    iv: rawIvs,
    nm: (ex.names || []).slice(0, URL_MAX_TONES).map(String),
    k: kindParam,
    rm: String(ex.roman || ""),
    sy: String(ex.symbol || ""),
  };
  if(ex.bassPc !== undefined && ex.bassPc !== null){
    const bp = urlMod12(ex.bassPc);
    if(bp !== null) out.bp = bp;
  }
  if(ex.from) out.fr = String(ex.from);
  if(ex.target) out.tg = String(ex.target);
  out.ky = ex.key ? String(ex.key) : tones.slice().sort(function(a, b){ return a - b; }).join(",");
  return out;
}

/* 分享链接 / 备份 JSON 里的级数记号会进 innerHTML 与 SVG 文本节点，
   入口先按乐谱记号白名单清洗（渲染层另有 escapeHtml 兜底）。
   只允许罗马数字、音名字母、升降增减号与常见分隔符，其余一律丢弃。 */
function urlSafeText(s, max){
  return String(s == null ? "" : s)
    .replace(/[^A-Za-z0-9IVXivx#b\u266D\u266F\u00B0\u00F8+\-\s/()\u00B7.,]/g, "")
    .slice(0, max || 24);
}

/* 来源说明（如「同主音小调」）允许中文与乐谱符号，剔除任何 HTML/脚本字符 */
function urlSafeLabel(s, max){
  return String(s == null ? "" : s)
    .replace(/[^A-Za-z0-9\u4E00-\u9FFF#b\u266D\u266F\u00B0\u00F8+\-\s/()\u00B7.,]/g, "")
    .slice(0, max || 24);
}

function urlExFromParam(o){
  if(!o || !Array.isArray(o.t) || !o.t.length) return null;
  const tones = o.t.slice(0, URL_MAX_TONES).map(urlMod12).filter(function(x){ return x !== null; });
  const root = urlMod12(o.r);
  if(root === null || !tones.length) return null;
  const ivs = (Array.isArray(o.iv) && o.iv.length)
    ? o.iv.slice(0, URL_MAX_TONES).map(urlClampIv)
    : urlFallbackIvs(root, tones);
  const canonicalKey = tones.slice().sort(function(a, b){ return a - b; }).join(",");
  const key = (typeof o.ky === "string" && /^\d+(,\d+)*$/.test(o.ky)) ? o.ky : canonicalKey;
  const kind = (o.k === 1 || o.k === "secondary")
    ? "secondary"
    : ((typeof o.k === "string" && URL_EX_KINDS.indexOf(o.k) >= 0) ? o.k : "borrow");
  const res = {
    root: root,
    tones: tones,
    ivs: ivs,
    names: Array.isArray(o.nm) ? o.nm.slice(0, URL_MAX_TONES).map(x => urlSafeText(x, 12)) : [],
    kind: kind,
    roman: urlSafeText(o.rm),
    symbol: urlSafeText(o.sy),
    from: o.fr ? urlSafeLabel(o.fr, 24) : "",
    target: o.tg ? urlSafeText(o.tg, 16) : "",
    key: key,
  };
  if(o.bp !== undefined && o.bp !== null){
    const bp = urlMod12(o.bp);
    if(bp !== null) res.bassPc = bp;
  }
  return res;
}

/* 进行台：整格整格地搬，ex 槽也按原样保留（旧版只写 s.m，借来的和弦会被还原成级数和弦） */
function urlDeckToParam(slots){
  const out = [];
  for(let i = 0; i < slots.length; i++){
    const s = slots[i];
    if(!s){ out.push(null); continue; }
    if(s.ex){
      out.push({x: urlExToParam(s.ex), b: s.beats || 0, r: s.rest ? 1 : 0});
    } else {
      out.push({
        m: s.m || "",
        d: s.d | 0,
        n: s.n || 0,
        i: s.inv || 0,
        sp: s.spread === "open" ? 1 : 0,
        b: s.beats || 0,
        r: s.rest ? 1 : 0,
      });
    }
  }
  return out;
}

/* modeLen(id) 可选：给出该槽位音阶的音数，用来把 d 收敛到音阶长度内。
   不传时保持旧口径（只验 0..11），供老链接与单元测试沿用。 */
function urlDeckFromParam(arr, isMode, modeLen){
  if(!Array.isArray(arr)) return null;
  const out = [];
  for(let i = 0; i < arr.length; i++){
    const o = arr[i];
    if(!o){ out.push(null); continue; }
    if(o.x){
      const ex = urlExFromParam(o.x);
      out.push(ex ? {m: null, d: 0, n: ex.tones.length, inv: 0, spread: "close",
        beats: urlBeats(o.b), rest: !!o.r, ex: ex} : null);
      continue;
    }
    const d = parseInt(o.d, 10);
    const cap = (typeof modeLen === "function") ? (parseInt(modeLen(o.m), 10) || 0) : 0;
    if(!isFinite(d) || d < 0 || d > 11 || (cap > 0 && d >= cap)){ out.push(null); continue; }
    const n = parseInt(o.n, 10);
    out.push({
      m: (typeof isMode === "function" && isMode(o.m)) ? o.m : null,
      d: d,
      n: (isFinite(n) && n >= 2) ? Math.min(URL_MAX_TONES, n) : null,
      inv: isFinite(parseInt(o.i, 10)) ? Math.max(0, Math.min(URL_MAX_INV, parseInt(o.i, 10))) : 0,
      spread: o.sp === 1 ? "open" : "close",
      beats: urlBeats(o.b),
      rest: !!o.r,
      ex: null,
    });
  }
  return out;
}
