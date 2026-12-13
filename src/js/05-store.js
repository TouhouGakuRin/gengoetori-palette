/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 极简状态仓库：一个对象 + 订阅 + 持久化
   用法：
     const store = createStore({ a: 1 });
     const state = store.all();      // 直接读写 state.a 仍然有效（老代码不用改）
     store.set("a", 2);              // 走这里才会持久化 / 通知订阅者
   键的持久化名、类型、取值范围都集中在下面三张表里。 */

const PERSIST_KEY = {
  oct: "mlab-oct",
  a4: "mlab-a4",
  voicing: "mlab-voicing",
  spread: "mlab-spread",
  inv: "mlab-inv",
  theme: "mlab-theme",
  accent: "mlab-accent",
  timbre: "mlab-timbre",
  tuning: "mlab-tuning",
  drone: "mlab-drone",
  // v2.0 新增持久化键
  instView: "mlab-inst",
  reverb: "mlab-reverb",
  attackMs: "mlab-attack",
  releaseMs: "mlab-release",
  volume: "mlab-volume",
  muted: "mlab-muted",
  stagePinned: "mlab-stage-pinned",
  libCollapsed: "mlab-lib-col",
  stageSpan: "mlab-stage-span",
  stageGuide: "mlab-stage-guide",
  stageKeys: "mlab-stage-keys",
  accPref: "mlab-acc-pref",
  quizFixedTonic: "mlab-quiz-fixed",
  // v2.2 新增持久化键
  chordShowSymbol: "mlab-chord-show-symbol",
  chordShowFunc: "mlab-chord-show-func",
  funcKeyMode: "mlab-func-key-mode",
  funcNotation: "mlab-func-notation",
  trailMinNotes: "mlab-trail-min-notes",
  dockHidden: "mlab-dock-hidden",
  // 「你现在在看哪」也要记：以前这些值只活在内存里，重启永远回到 C 伊奥尼亚
  A: "mlab-A",
  tone: "mlab-tone",
  B: "mlab-B",
  chord: "mlab-chord",
  pentaChord: "mlab-penta-chord",
  b4: "mlab-b4",
  b7: "mlab-b7",
};

// 会话键：大多数被老代码直接赋值（state.A = …），不经过 set()，
// 所以由 renderAll 末尾的 scheduleSessionSave() 批量落盘。
const SESSION_KEYS = ["A", "tone", "B", "chord", "pentaChord", "b4", "b7"];

const PERSIST_TYPE = {
  oct: "int", a4: "num", inv: "int", drone: "bool",
  reverb: "num", attackMs: "int", releaseMs: "int",
  volume: "int", muted: "bool", stagePinned: "bool", libCollapsed: "bool",
  stageSpan: "int", stageGuide: "bool", stageKeys: "bool", quizFixedTonic: "bool",
  chordShowSymbol: "bool", chordShowFunc: "bool", trailMinNotes: "int", dockHidden: "bool",
  tone: "int", chord: "int", b4: "int", b7: "int",
};
const PERSIST_RANGE = {
  oct: [-2, 2], a4: [400, 480], inv: [0, 3],
  reverb: [0, 0.6], attackMs: [5, 250], releaseMs: [60, 2000], volume: [0, 150],
  tone: [0, 11], chord: [0, 11],
};
const PERSIST_ENUM = {
  voicing: ["3", "7"],
  spread: ["open", "close"],
  theme: ["light", "dark", "slate", "carbon"],
  accent: ["cobalt", "vermilion", "celadon", "ochre"],
  timbre: ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine", "piano", "tri"],
  instView: ["piano", "guitar", "strip"],
  stageSpan: [49, 61, 88],
  accPref: ["sharp", "flat"],
  pentaChord: ["tertian", "quintal"],
  tuning: ["et", "just"],
  funcKeyMode: ["major", "minor"],
  funcNotation: ["tsd", "roman"],
  trailMinNotes: [1, 3],
  b4: [0, 5, 6],
  b7: [0, 10, 11],
};

// v1.x 旧主色向 v2.0 矿物主色平滑迁移
const ACCENT_MIGRATE = {
  blue: "cobalt",
  ice: "cobalt",
  mint: "celadon",
  amber: "ochre",
  violet: "cobalt",
  rose: "vermilion",
};

const DEFAULTS = {
  accPref: "flat",
  chordShowSymbol: true,
  chordShowFunc: true,
  funcKeyMode: "major",
  funcNotation: "tsd",
  trailMinNotes: 1,
  dockHidden: false,
};

function migrateAccent(v){
  return Object.prototype.hasOwnProperty.call(ACCENT_MIGRATE, v) ? ACCENT_MIGRATE[v] : v;
}

function parseBoolValue(v){
  if(typeof v === "boolean") return v;
  if(v === 1 || v === 0) return v === 1;
  if(typeof v === "string"){
    const s = v.trim().toLowerCase();
    if(s === "1" || s === "true") return true;
    if(s === "0" || s === "false") return false;
  }
  return undefined;
}

function createStore(initial){
  const data = Object.assign({}, DEFAULTS, initial || {});
  if(data.accent !== undefined) data.accent = migrateAccent(data.accent);
  for(const k in DEFAULTS){
    if(PERSIST_TYPE[k] === "bool"){
      if(typeof data[k] !== "boolean") data[k] = DEFAULTS[k];
    } else if(PERSIST_ENUM[k]){
      const isInt = PERSIST_TYPE[k] === "int";
      const val = isInt
        ? (typeof data[k] === "boolean" || data[k] === null || data[k] === "" ? NaN : Number(data[k]))
        : data[k];
      const ok = (!isInt || Number.isInteger(val)) && PERSIST_ENUM[k].indexOf(val) >= 0;
      data[k] = ok ? val : DEFAULTS[k];
    }
  }
  if(data.chordShowSymbol === false && data.chordShowFunc === false){
    data.chordShowSymbol = true;
  }
  const subs = [];
  function clamp(k, v){
    if(PERSIST_TYPE[k] === "bool"){
      if(k === "chordShowSymbol" || k === "chordShowFunc" || k === "dockHidden"){
        const b = parseBoolValue(v);
        if(b === undefined) return data[k];
        if(b === false && k === "chordShowSymbol" && data.chordShowFunc === false) return data[k];
        if(b === false && k === "chordShowFunc" && data.chordShowSymbol === false) return data[k];
        return b;
      }
      return !!v;
    }
    if(PERSIST_RANGE[k]){
      const [lo, hi] = PERSIST_RANGE[k];
      const t = PERSIST_TYPE[k] === "int" ? Math.round(+v) : +v;
      if(!isFinite(t)) return data[k];
      return Math.max(lo, Math.min(hi, t));
    }
    if(PERSIST_ENUM[k]){
      let val = v;
      if(PERSIST_TYPE[k] === "int"){
        if(v === null || v === undefined || typeof v === "boolean" || (typeof v === "string" && !v.trim())){
          return data[k];
        }
        const n = Number(v);
        if(!isFinite(n)) return data[k];
        if(k === "trailMinNotes" && !Number.isInteger(n)) return data[k];
        val = Math.round(n);
      }
      if(k === "accent") val = migrateAccent(val);
      if(PERSIST_ENUM[k].indexOf(val) < 0) return data[k];
      return val;
    }
    return v;
  }

  const api = {
    all(){ return data; },
    get(k){ return data[k]; },

    set(k, v, opts){
      const val = clamp(k, v);
      if(data[k] === val) return data[k];
      const before = data[k];
      data[k] = val;
      if(!(opts && opts.persist === false)) persist(k, val);
      subs.forEach(f => f(k, val, before, data));
      return val;
    },

    setState(k, v, opts){
      if(k && typeof k === "object"){
        const o = v;
        for(const key in k) api.set(key, k[key], o);
        return data;
      }
      return api.set(k, v, opts);
    },

    subscribe(f){
      subs.push(f);
      return () => { const i = subs.indexOf(f); if(i >= 0) subs.splice(i, 1); };
    },

    // 从 localStorage 读回所有已知键（读不到 / 非法就保持默认值）
    load(){
      for(const k in PERSIST_KEY){
        const raw = read(k);
        if(raw !== undefined) data[k] = raw;
      }
      if(data.chordShowSymbol === false && data.chordShowFunc === false){
        data.chordShowSymbol = true;
        persist("chordShowSymbol", true);
      }
      // 调式 id 可能是旧版本留下的、或手工改过的；不在表里就回默认，别把界面带进不存在的调式
      if(typeof byId === "function"){
        if(data.A != null && !byId(data.A)) data.A = initial.A;
        if(data.B != null && !byId(data.B)) data.B = initial.B;
      }
      return data;
    },

    // 仅测试用：不碰 localStorage
    _reset(){
      sessionSuspended = false;
      for(const k in DEFAULTS) data[k] = DEFAULTS[k];
      for(const k in initial) data[k] = initial[k];
    },

    // 会话键批量落盘：这些值大多被老代码直接赋值，不经过 set()
    saveSession(){
      if(sessionSuspended) return;
      for(const k of SESSION_KEYS){
        if(k in data) persist(k, data[k]);
      }
    },

    // 恢复出厂 / 导入备份重载前调用：取消待落盘定时器并阻止 pagehide 覆写
    suspendSessionSave(){
      sessionSuspended = true;
      if(sessionTimer){
        clearTimeout(sessionTimer);
        sessionTimer = 0;
      }
    },
  };
  sessionSuspended = false;
  lastStore = api;
  return api;
}

// 只有一个仓库实例，调度器记住它就够；400ms 合并一次，拖滑杆也不会每帧都写
let lastStore = null;
let sessionTimer = 0;
let sessionSuspended = false;

function scheduleSessionSave(){
  if(sessionSuspended || typeof setTimeout !== "function" || sessionTimer) return;
  sessionTimer = setTimeout(function(){
    sessionTimer = 0;
    if(!sessionSuspended && lastStore) lastStore.saveSession();
  }, 400);
}

// 关窗口 / 切后台前补一次，别等 400ms 的定时器
if(typeof window !== "undefined" && typeof window.addEventListener === "function"){
  window.addEventListener("pagehide", function(){
    if(!sessionSuspended && lastStore) lastStore.saveSession();
  });
}

function persist(k, v){
  const key = PERSIST_KEY[k];
  if(!key) return;
  try{
    localStorage.setItem(key, PERSIST_TYPE[k] === "bool" ? (v ? "1" : "0") : String(v));
  }catch(e){}
}

function read(k){
  try{
    const s = localStorage.getItem(PERSIST_KEY[k]);
    if(s === null) return undefined;
    let v;
    const t = PERSIST_TYPE[k];
    if(t === "int"){
      const tr = s.trim();
      v = /^-?\d+$/.test(tr) ? Number(tr) : NaN;
      if(!isFinite(v)) return undefined;
    }
    else if(t === "num"){
      v = parseFloat(s);
      if(!isFinite(v)) return undefined;
    }
    else if(t === "bool"){
      v = parseBoolValue(s);
      if(v === undefined) return undefined;
    }
    else v = s;

    if(k === "accent") v = migrateAccent(v);
    if(PERSIST_RANGE[k]){
      const [lo, hi] = PERSIST_RANGE[k];
      if(!isFinite(v) || v < lo || v > hi) return undefined;
      return v;
    }
    if(PERSIST_ENUM[k] && PERSIST_ENUM[k].indexOf(v) < 0) return undefined;
    return v;
  }catch(e){ return undefined; }
}
