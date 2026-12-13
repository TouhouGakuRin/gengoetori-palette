/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 叠三度、三/七和弦、转位与开放排列 */

const QUAL = {
  "0,4,7":"", "0,3,7":"m", "0,3,6":"dim", "0,4,8":"aug",
  "0,2,7":"sus2", "0,5,7":"sus4", "0,2,6":"dim(sus2)", "0,4,6":"(b5)", "0,3,8":"m(#5)",
  "0,1,7":"?", "0,1,6":"?", "0,5,6":"?", "0,4,9":"?",
  "0,4,7,11":"maj7", "0,3,7,11":"m(maj7)", "0,4,7,10":"7", "0,3,7,10":"m7",
  "0,3,6,10":"m7b5", "0,3,6,9":"dim7", "0,4,8,11":"maj7(#5)", "0,4,8,10":"7(#5)",
  "0,4,6,10":"7(b5)", "0,3,8,10":"m7(#5)", "0,5,7,10":"7sus4", "0,2,7,10":"7sus2",
  "0,4,7,9":"6", "0,3,7,9":"m6", "0,2,7,9":"6sus2", "0,5,7,11":"maj7sus4",
  "0,2,7,11":"maj7sus2", "0,3,6,11":"dim(maj7)", "0,2,6,10":"?", "0,1,6,10":"?",
  "0,4,6,9":"?", "0,3,7,8":"?"
};

// 查不到现成名字时用的兜底：把音程写成 9 / 11 / 13 这类通用叫法
// 延伸音的叫法（9 / 11 / 13 才是和弦上的说法；b5 在这里其实是 #11）
const EXT_LABEL = { 1:"b9", 2:"9", 3:"#9", 5:"11", 6:"#11", 8:"b13", 9:"13" };
const IV_LABEL = { 1:"b9", 2:"9", 3:"m3", 4:"M3", 5:"11", 6:"b5", 7:"5", 8:"b13", 9:"13", 10:"b7", 11:"M7" };
function ivLabel(iv){
  return iv.slice(1).map(x => IV_LABEL[x] || x).join("·");
}

// 双音（只有两个音时）
const DYAD = { "0,7":"5", "0,4":"(3)", "0,3":"m(3)", "0,5":"(4)", "0,2":"(2)", "0,6":"(b5)", "0,1":"(b2)", "0,8":"(m6)" };

// 音数上限：最多叠到十三和弦（7 个音）
// 「隔一个音」能取到多少个不同的音：偶数音数 n 只有 n/2 个（全音阶 6 个音只能叠出 3 个），
// 奇数音数才有 n 个。超过这个数必然绕回来重复，所以上限得按这个算。
const CHORD_MAX = 7;
function chordDegreeMax(n){
  return Math.min(CHORD_MAX, n % 2 ? n : n / 2);
}
function sizeLabel(n){
  return ({2:"二音", 3:"三和弦", 4:"七和弦", 5:"九和弦", 6:"十一和弦", 7:"十三和弦"})[n] || (n + " 音");
}
function sizeCap(mode){
  return chordDegreeMax(mode ? mode.pcs.length : 7);
}

/* 级数收敛：URL / 备份 / 切调式都可能留下比当前音阶还大的 d。
   上界钳到最后一个音，负数按环绕归一，避免 pcs[idx] 取到 undefined 后整条音集变 NaN。 */
function clampDeg(idx, mode){
  const n = (mode && mode.pcs && mode.pcs.length) ? mode.pcs.length : 7;
  const i = Math.round(Number(idx));
  if(!isFinite(i)) return 0;
  if(i < 0) return ((i % n) + n) % n;
  return Math.min(i, n - 1);
}

// 和弦音数：七声取 4（七和弦），五/六声只有 3 个不重复的「隔一音」位置；
// 五声 + 五度叠置时按「三音/四音」开关取 3/4（与筹码的默认路径同一个口径）
function chordSize(mode, voicing, opts){
  const n = mode.pcs.length;
  const o = opts || {};
  const v = voicing || o.voicing || (typeof state !== "undefined" ? state.voicing : "7") || "7";
  const pcMode = o.pentaChord !== undefined ? o.pentaChord : (typeof state !== "undefined" ? state.pentaChord : "tertian");
  if(n === 5 && pcMode === "quintal") return v === "3" ? 3 : 4;
  if(v === "3") return Math.min(3, Math.ceil(n / 2));
  return Math.min(4, Math.max(3, Math.ceil(n / 2)));
}

// voicing: "3" = 三和弦，"7" = 七和弦；不传时取界面上的默认值
// 五声纵合：在音阶内按纯五度往上叠（宫 → 徵 → 商 → 羽）
// 三度叠置在五声音阶里会得到 1-3-6 这种「缺一个音」的和弦，五度叠置才是它的本色。
function quintalDegrees(m, idx, size){
  // 五度相生链：宫 → 徵 → 商 → 羽 → 角，在这个链上取相邻的若干音
  // （从 宫 起 C G D / G D A / D A E / A E C / E C G，每个都是站得住的三音和弦）
  const pcs = m.pcs;
  const want = Math.max(2, Math.min(pcs.length, Math.round(size || 3)));
  const names = m.degNames || [];
  const chain = ["宫", "徵", "商", "羽", "角"].map(nm => names.indexOf(nm)).filter(i => i >= 0);
  if(chain.length === 5){
    const k = chain.indexOf(idx);
    if(k >= 0){
      const out = [];
      for(let i = 0; i < want; i++) out.push(chain[(k + i) % 5]);
      return out;
    }
  }
  // 兜底（没有宫商角徵羽标记的五声音阶）：按纯五度往上找
  const out = [idx];
  let cur = pcs[idx];
  for(let k = 1; k < want; k++){
    const j = pcs.indexOf(((cur + 7) % 12 + 12) % 12);
    if(j < 0 || out.indexOf(j) >= 0) break;
    out.push(j);
    cur = pcs[j];
  }
  /* 日本五声（都节/平调子/岩户）里连续纯五度常常不足请求音数，
     以前在 size=4/3 音链时被截断、size=2 时被撑成 3 音；凑不满请求音数就退回默认叠法按 want 取齐。 */
  if(out.length < want){
    const alt = [], n = pcs.length, cap = Math.min(want, chordDegreeMax(n));
    for(let k = 0; k < cap; k++){
      const j = (idx + 2 * k) % n;
      if(alt.indexOf(j) >= 0) break;
      alt.push(j);
    }
    return alt;
  }
  return out;
}

// 取「隔一个音阶音」的 n 个下标：i, i+2, i+4 …（对任意音数都成立，偶数音数也不会重复）
// 五声且用户选了「五度叠置」时，改走 quintalDegrees —— 显式给的音数也走五度链，
// 否则进行台槽位（显式音数）会和筹码（默认路径）取到两组不同的音。
function chordDegrees(idx, voicing, mode, size, opts){
  const o = opts || {};
  const m = mode
    || (typeof baseMode === "function" ? baseMode() : null)
    || (typeof byId === "function" && typeof state !== "undefined" ? byId(state.A) : null);
  const n = m ? m.pcs.length : 7;
  idx = clampDeg(idx, m);          // 外部传入的级数先收敛，负数取模也不再出错
  const cap = Math.min(CHORD_MAX, n);
  const want = size ? Math.max(2, Math.min(cap, Math.round(size))) : 0;
  const effV = voicing || o.voicing || (typeof state !== "undefined" ? state.voicing : "7") || "7";
  const pcMode = o.pentaChord !== undefined ? o.pentaChord : (typeof state !== "undefined" ? state.pentaChord : "tertian");
  const useQ = m && n === 5 && pcMode === "quintal";
  if(useQ){
    return quintalDegrees(m, idx, want || (effV === "3" ? 3 : 4));
  }
  const s = want || chordSize(m || {pcs: new Array(7).fill(0)}, effV, o);
  /* 隔一个音取和弦音：绕回同一个音就停（音阶只有 6 个音时，第 4 个音会绕回根音，
     以前会叠出 0-4-8-0 这种重复音的和弦）。 */
  const out = [];
  for(let k = 0; k < Math.min(s, chordDegreeMax(n)); k++){
    const j = (idx + 2 * k) % n;
    if(out.indexOf(j) >= 0) break;
    out.push(j);
  }
  return out;
}

// 从一堆音程里挑出「三度叠起来的那几个」当骨架，剩下的当延伸音
function splitCore(iv){
  const has = x => iv.indexOf(x) >= 0;
  const third = [4,3].find(has), fifth = [7,6,8].find(has), sev = [10,11,9].find(has);
  if(third !== undefined && fifth !== undefined && sev !== undefined){
    const core = [0, third, fifth, sev];
    const k = QUAL[core.join(",")];
    if(k !== undefined && k !== "?" && k.indexOf("?") < 0){
      return {core, rest: iv.filter(x => core.indexOf(x) < 0)};
    }
  }
  if(third !== undefined && fifth !== undefined){
    const core = [0, third, fifth];
    const k = QUAL[core.join(",")];
    if(k !== undefined && k !== "?" && k.indexOf("?") < 0){
      return {core, rest: iv.filter(x => core.indexOf(x) < 0)};
    }
  }
  return null;
}

// 音集 → 和弦名：3/4 音查表，2 音查双音表，5 音以上「基础和弦(延伸音)」
function symbolOf(iv){
  const key = iv.join(",");
  if(iv.length === 2){
    const d = DYAD[key];
    return d !== undefined ? d : "(" + ivLabel(iv) + ")";
  }
  if(iv.length >= 5){
    const sc = splitCore(iv);
    if(sc && sc.rest.length){
      return QUAL[sc.core.join(",")] + "(" + sc.rest.map(x => EXT_LABEL[x] || x).join("·") + ")";
    }
    if(sc) return QUAL[sc.core.join(",")];
    return "(" + ivLabel(iv) + ")";
  }
  let sym = QUAL[key];
  if(sym === undefined || sym === "?"){
    const tri = QUAL[iv.slice(0,3).join(",")];
    if(tri !== undefined && tri !== "?" && iv.length === 4){
      const extra = IV_LABEL[iv[3]] || EXT_LABEL[iv[3]] || String(iv[3]);
      if(!tri) sym = `(add${extra})`;
      else if(tri.endsWith(")")) sym = tri.slice(0, -1) + "·" + extra + ")";
      else sym = `${tri}(${extra})`;
    } else {
      sym = "(" + ivLabel(iv) + ")";
    }
  } else if(sym.indexOf("?") >= 0){
    sym = sym.replace("?", ivLabel(iv));
  }
  return sym;
}

function chordOf(mode, idx, voicing, size, opts){
  const o = opts || {};
  const v = voicing || o.voicing || (typeof state !== "undefined" ? state.voicing : "7") || "7";
  const pcs = mode.pcs;
  idx = clampDeg(idx, mode);       // degs 按归一后的 idx 生成，pcs[idx] 必须是同一个
  const idxs = chordDegrees(idx, v, mode, size, o);
  const iv = idxs.map(j => (pcs[j] - pcs[idx] + 12) % 12).sort((a,b)=>a-b);
  return {idx, tones: idxs.map(j => pcs[j]), iv, sym: symbolOf(iv), key: iv.join(","), degs: idxs};
}

function chordVoicing(mode, idx, opts){
  const o = opts || {};
  idx = clampDeg(idx, mode);
  const degs = chordDegrees(idx, o.voicing, mode, o.size, o);
  const n = degs.length;
  const rawInv = o.inv !== undefined ? o.inv : (typeof state !== "undefined" ? (state.inv || 0) : 0);
  const invNum = Math.round(Number(rawInv));
  const inv = isFinite(invNum) ? Math.min(Math.max(invNum, 0), n - 1) : 0;
  const open = (o.spread || (typeof state !== "undefined" ? state.spread : "close")) === "open";
  const rels = degs.map(j => (mode.pcs[j] - mode.pcs[idx] + 12) % 12);
  const order = [];
  for(let k = 0; k < n; k++) order.push((k + inv) % n);
  const off = [0];
  for(let k = 1; k < n; k++){
    let d = ((rels[order[k]] - rels[order[k-1]]) % 12 + 12) % 12;
    if(d === 0) d = 12;
    off.push(off[k-1] + d);
  }
  // 开放排列：低音不动，上方声部「隔一个和弦音」往上叠（3 度 → 5/6 度），根位时就是教科书式的开放排列
  // 注意：degs 必须跟着一起换序，否则音名和音高会对不上
  const degList = order.map(k => degs[k]);
  let lifted, degOut;
  if(open && n >= 3){
    const seq = [0];
    for(let k = 2; k < n; k += 2) seq.push(k);
    for(let k = 1; k < n; k += 2) seq.push(k);
    /* 低音不动，其余按「隔一个和弦音」往上叠。光加 12 不够：13 和弦有 7 个音时，
       第 9 音 +12 会落到第 13 音底下（0 7 14 21 16 …），所以逐个抬到比前一个高为止。 */
    let prev = -Infinity;
    lifted = seq.map(k => {
      let v = off[k] + (k % 2 === 1 ? 12 : 0);
      while(v <= prev) v += 12;
      prev = v;
      return v;
    });
    degOut = seq.map(k => degList[k]);
  } else {
    lifted = off.slice();
    degOut = degList.slice();
  }
  // 再加上低音相对根音的音程，改成相对根音
  const bass = rels[order[0]];
  const absOff = lifted.map(o => o + bass);
  return {degs: degOut, off: absOff, inv, open, n};
}

const INV_LABEL = ["原位", "第一转位", "第二转位", "第三转位"];

/* ── 实时和弦识别：任意按下的 MIDI 音符集合 → 和弦记号、根音、斜杠低音、品质与调内级数 ── */
const ID_CHROM_DEFAULT = ["C","C#","D","Eb","E","F","F#","G","Ab","A","Bb","B"];
const ID_CHROM_SHARP   = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const ID_CHROM_FLAT    = ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
const ID_DEG_ROMAN     = ["I","bII","II","bIII","III","IV","#IV","V","bVI","VI","bVII","VII"];
const ID_FLAT_TONICS   = [5, 10, 3, 8];

// 音程模式表：{ sym: 和弦后缀, quality: 标准品质名, cn: 中文品质名, pri: 匹配优先级, minor: 级数是否小写, romanSuffix: 级数后缀 }
const CHORD_ID_TABLE = {
  // 三和弦与挂留
  "0,4,7":        {sym:"",              quality:"major",           cn:"大三和弦",         pri:100, minor:false, rs:""},
  "0,3,7":        {sym:"m",             quality:"minor",           cn:"小三和弦",         pri:100, minor:true,  rs:""},
  "0,3,6":        {sym:"dim",           quality:"dim",             cn:"减三和弦",         pri:92,  minor:true,  rs:"°"},
  "0,4,8":        {sym:"aug",           quality:"aug",             cn:"增三和弦",         pri:90,  minor:false, rs:"+"},
  "0,5,7":        {sym:"sus4",          quality:"sus4",            cn:"挂四和弦",         pri:86,  minor:false, rs:"sus4"},
  "0,2,7":        {sym:"sus2",          quality:"sus2",            cn:"挂二和弦",         pri:84,  minor:false, rs:"sus2"},
  "0,4,6":        {sym:"(b5)",          quality:"major(b5)",       cn:"大三降五",         pri:72,  minor:false, rs:"(b5)"},
  // 省五音/省三音壳式和弦与常见 Tension 壳式和弦
  "0,4,10":       {sym:"7(no5)",        quality:"dom7",            cn:"属七(省五)",       pri:82,  minor:false, rs:"7"},
  "0,4,11":       {sym:"maj7(no5)",     quality:"maj7",            cn:"大七(省五)",       pri:80,  minor:false, rs:"maj7"},
  "0,3,10":       {sym:"m7(no5)",       quality:"m7",              cn:"小七(省五)",       pri:80,  minor:true,  rs:"7"},
  "0,7,10":       {sym:"7(omit3)",      quality:"dom7(omit3)",     cn:"属七(省三)",       pri:86,  minor:false, rs:"7(omit3)"},
  "0,7,11":       {sym:"maj7(omit3)",   quality:"maj7(omit3)",     cn:"大七(省三)",       pri:86,  minor:false, rs:"maj7(omit3)"},
  "0,7,9":        {sym:"6(omit3)",      quality:"6(omit3)",        cn:"大六(省三)",       pri:84,  minor:false, rs:"6(omit3)"},
  "0,1,4,10":     {sym:"7(b9)",         quality:"dom7(b9)",        cn:"属七降九",         pri:100, minor:false, rs:"7(b9)"},
  "0,3,4,10":     {sym:"7(#9)",         quality:"dom7(#9)",        cn:"属七升九",         pri:100, minor:false, rs:"7(#9)"},
  "0,4,6,11":     {sym:"maj7(#11)",     quality:"maj7(#11)",       cn:"大七升十一",       pri:100, minor:false, rs:"maj7(#11)"},
  // 七和弦与六和弦、加九和弦
  "0,4,7,11":     {sym:"maj7",          quality:"maj7",            cn:"大七和弦",         pri:106, minor:false, rs:"maj7"},
  "0,4,7,10":     {sym:"7",             quality:"dom7",            cn:"属七和弦",         pri:106, minor:false, rs:"7"},
  "0,3,7,10":     {sym:"m7",            quality:"m7",              cn:"小七和弦",         pri:106, minor:true,  rs:"7"},
  "0,3,6,10":     {sym:"m7b5",          quality:"half-dim7",       cn:"半减七和弦",       pri:102, minor:true,  rs:"ø7"},
  "0,3,6,9":      {sym:"dim7",          quality:"dim7",            cn:"减七和弦",         pri:98,  minor:true,  rs:"°7"},
  "0,3,7,11":     {sym:"m(maj7)",       quality:"m(maj7)",         cn:"小大七和弦",       pri:98,  minor:true,  rs:"(maj7)"},
  "0,4,8,11":     {sym:"maj7(#5)",      quality:"maj7(#5)",        cn:"增大七和弦",       pri:94,  minor:false, rs:"+maj7"},
  "0,4,8,10":     {sym:"7(#5)",         quality:"dom7(#5)",        cn:"增属七和弦",       pri:94,  minor:false, rs:"+7"},
  "0,4,6,10":     {sym:"7(b5)",         quality:"dom7(b5)",        cn:"属七降五",         pri:94,  minor:false, rs:"7(b5)"},
  "0,5,7,10":     {sym:"7sus4",         quality:"7sus4",           cn:"属七挂四",         pri:96,  minor:false, rs:"7sus4"},
  "0,2,7,10":     {sym:"9(omit3)",      quality:"dom9(omit3)",     cn:"属九(省三)",       pri:98,  minor:false, rs:"9(omit3)"},
  "0,5,7,11":     {sym:"maj7sus4",      quality:"maj7sus4",        cn:"大七挂四",         pri:92,  minor:false, rs:"maj7sus4"},
  "0,2,7,11":     {sym:"maj9(omit3)",   quality:"maj9(omit3)",     cn:"大九(省三)",       pri:98,  minor:false, rs:"maj9(omit3)"},
  "0,2,7,9":      {sym:"6/9(omit3)",    quality:"6/9(omit3)",      cn:"六九(省三)",       pri:92,  minor:false, rs:"6/9(omit3)"},
  "0,2,6,9":      {sym:"6/9(#11,omit3)",quality:"6/9(#11,omit3)",  cn:"六九升十一(省三)", pri:84,  minor:false, rs:"6/9(#11,omit3)"},
  "0,4,7,9":      {sym:"6",             quality:"6",               cn:"大六和弦",         pri:90,  minor:false, rs:"6"},
  "0,3,7,9":      {sym:"m6",            quality:"m6",              cn:"小六和弦",         pri:90,  minor:true,  rs:"6"},
  "0,2,4,7":      {sym:"add9",          quality:"add9",            cn:"加九大三",         pri:94,  minor:false, rs:"add9"},
  "0,2,3,7":      {sym:"m(add9)",       quality:"m(add9)",         cn:"加九小三",         pri:94,  minor:true,  rs:"add9"},
  "0,4,5,7":      {sym:"add11",         quality:"add11",           cn:"加十一大三",       pri:84,  minor:false, rs:"add11"},
  "0,4,6,7":      {sym:"(add#11)",      quality:"add#11",          cn:"大三加升十一",     pri:84,  minor:false, rs:"(add#11)"},
  "0,3,5,7":      {sym:"m(add11)",      quality:"m(add11)",        cn:"加十一小三",       pri:84,  minor:true,  rs:"add11"},
  // 九/十一/十三与 Tension / sus / omit3 / 变化属和弦
  "0,2,4,7,11":   {sym:"maj9",          quality:"maj9",            cn:"大九和弦",         pri:110, minor:false, rs:"maj9"},
  "0,2,4,11":     {sym:"maj9",          quality:"maj9",            cn:"大九和弦",         pri:102, minor:false, rs:"maj9"},
  "0,2,4,7,10":   {sym:"9",             quality:"dom9",            cn:"属九和弦",         pri:110, minor:false, rs:"9"},
  "0,2,4,10":     {sym:"9",             quality:"dom9",            cn:"属九和弦",         pri:102, minor:false, rs:"9"},
  "0,2,3,7,10":   {sym:"m9",            quality:"m9",              cn:"小九和弦",         pri:110, minor:true,  rs:"9"},
  "0,2,3,10":     {sym:"m9",            quality:"m9",              cn:"小九和弦",         pri:102, minor:true,  rs:"9"},
  "0,1,4,7,10":   {sym:"7(b9)",         quality:"dom7(b9)",        cn:"属七降九",         pri:105, minor:false, rs:"7(b9)"},
  "0,3,4,7,10":   {sym:"7(#9)",         quality:"dom7(#9)",        cn:"属七升九",         pri:105, minor:false, rs:"7(#9)"},
  "0,4,6,7,11":   {sym:"maj7(#11)",     quality:"maj7(#11)",       cn:"大七升十一",       pri:106, minor:false, rs:"maj7(#11)"},
  "0,4,6,7,10":   {sym:"7(#11)",        quality:"dom7(#11)",       cn:"属七升十一",       pri:106, minor:false, rs:"7(#11)"},
  "0,4,7,8,10":   {sym:"7(b13)",        quality:"dom7(b13)",       cn:"属七降十三",       pri:105, minor:false, rs:"7(b13)"},
  "0,1,3,4,7,10": {sym:"7(b9·#9)",      quality:"dom7(b9#9)",      cn:"属七升降九",       pri:106, minor:false, rs:"7(b9#9)"},
  "0,1,3,4,10":   {sym:"7(b9·#9)",      quality:"dom7(b9#9)",      cn:"属七升降九",       pri:102, minor:false, rs:"7(b9#9)"},
  "0,1,4,7,8,10": {sym:"7(b9·b13)",     quality:"dom7(b9b13)",     cn:"属七降九降十三",   pri:106, minor:false, rs:"7(b9b13)"},
  "0,1,4,8,10":   {sym:"7(b9·#5)",      quality:"dom7(b9#5)",      cn:"属七降九升五",     pri:102, minor:false, rs:"7(b9#5)"},
  "0,3,4,7,8,10": {sym:"7(#9·b13)",     quality:"dom7(#9b13)",     cn:"属七升九降十三",   pri:106, minor:false, rs:"7(#9b13)"},
  "0,3,4,8,10":   {sym:"7(#9·#5)",      quality:"dom7(#9#5)",      cn:"属七升九升五",     pri:102, minor:false, rs:"7(#9#5)"},
  "0,1,4,6,7,10": {sym:"7(b9·#11)",     quality:"dom7(b9#11)",     cn:"属七降九升十一",   pri:106, minor:false, rs:"7(b9#11)"},
  "0,3,4,6,7,10": {sym:"7(#9·#11)",     quality:"dom7(#9#11)",     cn:"属七升九升十一",   pri:106, minor:false, rs:"7(#9#11)"},
  "0,1,4,6,10":   {sym:"7(b9·b5)",      quality:"dom7(b9b5)",      cn:"属七降九降五",     pri:102, minor:false, rs:"7(b9b5)"},
  "0,3,4,6,10":   {sym:"7(#9·b5)",      quality:"dom7(#9b5)",      cn:"属七升九降五",     pri:102, minor:false, rs:"7(#9b5)"},
  "0,4,6,8,10":   {sym:"7alt",          quality:"dom7alt",         cn:"变化属七",         pri:104, minor:false, rs:"7alt"},
  "0,1,4,6,8,10": {sym:"7alt",          quality:"dom7alt",         cn:"变化属七",         pri:106, minor:false, rs:"7alt"},
  "0,3,4,6,8,10": {sym:"7alt",          quality:"dom7alt",         cn:"变化属七",         pri:106, minor:false, rs:"7alt"},
  "0,1,3,4,6,8,10":{sym:"7alt",         quality:"dom7alt",         cn:"变化属七",         pri:108, minor:false, rs:"7alt"},
  "0,2,4,7,9":    {sym:"6/9",           quality:"6/9",             cn:"六九和弦",         pri:98,  minor:false, rs:"6/9"},
  "0,2,3,7,9":    {sym:"m6/9",          quality:"m6/9",            cn:"小六九和弦",       pri:96,  minor:true,  rs:"6/9"},
  "0,2,6,7,9":    {sym:"6/9(#11,omit3)",quality:"6/9(#11,omit3)",  cn:"六九升十一(省三)", pri:98,  minor:false, rs:"6/9(#11,omit3)"},
  // sus4 / omit3 高叠族（Berklee H4 混合结构核心）
  "0,2,5,7,10":   {sym:"9sus4",         quality:"9sus4",           cn:"属九挂四",         pri:104, minor:false, rs:"9sus4"},
  "0,2,5,10":     {sym:"9sus4",         quality:"9sus4",           cn:"属九挂四",         pri:98,  minor:false, rs:"9sus4"},
  "0,1,5,7,10":   {sym:"7sus4(b9)",     quality:"7sus4(b9)",       cn:"属七挂四降九",     pri:102, minor:false, rs:"7sus4(b9)"},
  "0,1,5,10":     {sym:"7sus4(b9)",     quality:"7sus4(b9)",       cn:"属七挂四降九",     pri:98,  minor:false, rs:"7sus4(b9)"},
  "0,1,5,8,10":   {sym:"7sus4(b9)",     quality:"7sus4(b9)",       cn:"属七挂四降九",     pri:102, minor:false, rs:"7sus4(b9)"},
  "0,1,5,7,8,10": {sym:"7sus4(b9·b13)", quality:"7sus4(b9b13)",    cn:"属七挂四降九降十三",pri:102,minor:false, rs:"7sus4(b9b13)"},
  "0,2,5,7,11":   {sym:"maj9sus4",      quality:"maj9sus4",        cn:"大九挂四",         pri:102, minor:false, rs:"maj9sus4"},
  "0,2,5,11":     {sym:"maj9sus4",      quality:"maj9sus4",        cn:"大九挂四",         pri:96,  minor:false, rs:"maj9sus4"},
  "0,2,6,7,11":   {sym:"maj9(#11,omit3)",quality:"maj9(#11,omit3)",cn:"大九升十一(省三)", pri:98,  minor:false, rs:"maj9(#11,omit3)"},
  "0,2,5,7,9,10": {sym:"13sus4",        quality:"13sus4",          cn:"属十三挂四",       pri:106, minor:false, rs:"13sus4"},
  "0,2,5,9,10":   {sym:"13sus4",        quality:"13sus4",          cn:"属十三挂四",       pri:102, minor:false, rs:"13sus4"},
  "0,5,7,9,10":   {sym:"13sus4",        quality:"13sus4",          cn:"属十三挂四",       pri:102, minor:false, rs:"13sus4"},
  "0,5,9,10":     {sym:"13sus4(no5)",   quality:"13sus4",          cn:"属十三挂四(省五)", pri:94,  minor:false, rs:"13sus4"},
  "0,1,5,7,9,10": {sym:"13b9sus4",      quality:"13b9sus4",        cn:"属十三降九挂四",   pri:104, minor:false, rs:"13b9sus4"},
  "0,1,5,9,10":   {sym:"13b9sus4",      quality:"13b9sus4",        cn:"属十三降九挂四",   pri:100, minor:false, rs:"13b9sus4"},
  "0,2,7,9,10":   {sym:"13(omit3)",     quality:"dom13(omit3)",    cn:"属十三(省三)",     pri:102, minor:false, rs:"13(omit3)"},
  "0,2,9,10":     {sym:"13(omit3)",     quality:"dom13(omit3)",    cn:"属十三(省三)",     pri:94,  minor:false, rs:"13(omit3)"},
  "0,7,9,10":     {sym:"13(omit3)",     quality:"dom13(omit3)",    cn:"属十三(省三)",     pri:96,  minor:false, rs:"13(omit3)"},
  "0,1,7,9,10":   {sym:"13(b9,omit3)",  quality:"dom13(b9,omit3)", cn:"属十三降九(省三)", pri:100, minor:false, rs:"13(b9,omit3)"},
  "0,2,6,7,9,10": {sym:"13(#11,omit3)", quality:"dom13(#11,omit3)",cn:"属十三升十一(省三)",pri:102,minor:false, rs:"13(#11,omit3)"},
  "0,2,6,9,10":   {sym:"13(#11,omit3)", quality:"dom13(#11,omit3)",cn:"属十三升十一(省三)",pri:98, minor:false, rs:"13(#11,omit3)"},
  "0,6,7,9,10":   {sym:"13(#11,omit3)", quality:"dom13(#11,omit3)",cn:"属十三升十一(省三)",pri:98, minor:false, rs:"13(#11,omit3)"},
  "0,2,5,7,9,11": {sym:"maj13sus4",     quality:"maj13sus4",       cn:"大十三挂四",       pri:104, minor:false, rs:"maj13sus4"},
  "0,2,5,9,11":   {sym:"maj13sus4",     quality:"maj13sus4",       cn:"大十三挂四",       pri:100, minor:false, rs:"maj13sus4"},
  "0,5,7,9,11":   {sym:"maj13sus4",     quality:"maj13sus4",       cn:"大十三挂四",       pri:100, minor:false, rs:"maj13sus4"},
  "0,2,7,9,11":   {sym:"maj13(omit3)",  quality:"maj13(omit3)",    cn:"大十三(省三)",     pri:102, minor:false, rs:"maj13(omit3)"},
  "0,2,9,11":     {sym:"maj13(omit3)",  quality:"maj13(omit3)",    cn:"大十三(省三)",     pri:94,  minor:false, rs:"maj13(omit3)"},
  "0,7,9,11":     {sym:"maj13(omit3)",  quality:"maj13(omit3)",    cn:"大十三(省三)",     pri:96,  minor:false, rs:"maj13(omit3)"},
  "0,2,6,7,9,11": {sym:"maj13(#11,omit3)",quality:"maj13(#11,omit3)",cn:"大十三升十一(省三)",pri:102,minor:false,rs:"maj13(#11,omit3)"},
  "0,2,6,9,11":   {sym:"maj13(#11,omit3)",quality:"maj13(#11,omit3)",cn:"大十三升十一(省三)",pri:98, minor:false,rs:"maj13(#11,omit3)"},
  "0,6,7,9,11":   {sym:"maj13(#11,omit3)",quality:"maj13(#11,omit3)",cn:"大十三升十一(省三)",pri:98, minor:false,rs:"maj13(#11,omit3)"},
  // 完整十一/十三和弦
  "0,2,4,6,7,11": {sym:"maj9(#11)",     quality:"maj9(#11)",       cn:"大九升十一",       pri:108, minor:false, rs:"maj9(#11)"},
  "0,2,4,6,7,10": {sym:"9(#11)",        quality:"dom9(#11)",       cn:"属九升十一",       pri:108, minor:false, rs:"9(#11)"},
  "0,2,4,5,7,10": {sym:"11",            quality:"dom11",           cn:"属十一和弦",       pri:106, minor:false, rs:"11"},
  "0,4,5,7,10":   {sym:"11",            quality:"dom11",           cn:"属十一和弦",       pri:102, minor:false, rs:"11"},
  "0,2,3,5,7,10": {sym:"m11",           quality:"m11",             cn:"小十一和弦",       pri:108, minor:true,  rs:"11"},
  "0,3,5,7,10":   {sym:"m11",           quality:"m11",             cn:"小十一和弦",       pri:102, minor:true,  rs:"11"},
  "0,2,3,5,10":   {sym:"m11",           quality:"m11",             cn:"小十一和弦",       pri:100, minor:true,  rs:"11"},
  "0,2,4,5,7,9,10":{sym:"13",           quality:"dom13",           cn:"属十三和弦",       pri:110, minor:false, rs:"13"},
  "0,2,4,6,7,9,10":{sym:"13(#11)",      quality:"dom13(#11)",      cn:"属十三升十一",     pri:110, minor:false, rs:"13(#11)"},
  "0,4,6,7,9,10": {sym:"13(#11)",       quality:"dom13(#11)",      cn:"属十三升十一",     pri:106, minor:false, rs:"13(#11)"},
  "0,2,4,7,9,10": {sym:"13",            quality:"dom13",           cn:"属十三和弦",       pri:108, minor:false, rs:"13"},
  "0,4,7,9,10":   {sym:"13",            quality:"dom13",           cn:"属十三和弦",       pri:104, minor:false, rs:"13"},
  "0,2,4,9,10":   {sym:"13",            quality:"dom13",           cn:"属十三和弦",       pri:104, minor:false, rs:"13"},
  "0,4,9,10":     {sym:"13",            quality:"dom13",           cn:"属十三和弦",       pri:100, minor:false, rs:"13"},
  "0,2,4,6,7,9,11":{sym:"maj13(#11)",   quality:"maj13(#11)",      cn:"大十三升十一",     pri:110, minor:false, rs:"maj13(#11)"},
  "0,4,6,7,9,11": {sym:"maj13(#11)",    quality:"maj13(#11)",      cn:"大十三升十一",     pri:106, minor:false, rs:"maj13(#11)"},
  "0,2,4,5,7,9,11":{sym:"maj13",        quality:"maj13",           cn:"大十三和弦",       pri:108, minor:false, rs:"maj13"},
  "0,2,4,7,9,11": {sym:"maj13",         quality:"maj13",           cn:"大十三和弦",       pri:108, minor:false, rs:"maj13"},
  "0,4,7,9,11":   {sym:"maj13",         quality:"maj13",           cn:"大十三和弦",       pri:102, minor:false, rs:"maj13"},
  "0,2,4,9,11":   {sym:"maj13",         quality:"maj13",           cn:"大十三和弦",       pri:104, minor:false, rs:"maj13"},
  "0,4,9,11":     {sym:"maj13",         quality:"maj13",           cn:"大十三和弦",       pri:100, minor:false, rs:"maj13"},
  "0,2,3,5,7,9,10":{sym:"m13",          quality:"m13",             cn:"小十三和弦",       pri:110, minor:true,  rs:"13"},
  "0,3,5,7,9,10": {sym:"m13",           quality:"m13",             cn:"小十三和弦",       pri:106, minor:true,  rs:"13"},
  "0,2,3,7,9,10": {sym:"m13",           quality:"m13",             cn:"小十三和弦",       pri:108, minor:true,  rs:"13"},
  "0,3,7,9,10":   {sym:"m13",           quality:"m13",             cn:"小十三和弦",       pri:102, minor:true,  rs:"13"},
  "0,2,3,9,10":   {sym:"m13",           quality:"m13",             cn:"小十三和弦",       pri:102, minor:true,  rs:"13"}
};

function idInversionOf(rootPc, bassPc, iv){
  if(rootPc === bassPc) return 0;
  const rel = ((bassPc - rootPc) % 12 + 12) % 12;
  const idx = iv.indexOf(rel);
  if(idx <= 0) return -1;
  return Math.min(idx, 3);
}

// 判定低音相对候选根音是否为延伸张力（低音非张力公理：排除合法 3/5/7 音与六/减七和弦 6 音转位）
function idIsBassTension(rootPc, bassPc, iv, quality, symPart){
  if(rootPc === bassPc) return false;
  const rel = ((bassPc - rootPc) % 12 + 12) % 12;
  if(rel === 0 || rel === 3 || rel === 4 || rel === 7 || rel === 10 || rel === 11) return false;
  const tag = String(quality || "") + " " + String(symPart || "");
  if(rel === 6) return !(iv.indexOf(7) < 0 && /dim|b5|ø|°/.test(tag));
  if(rel === 8) return !(iv.indexOf(7) < 0 && /aug|#5|\+/.test(tag));
  if(rel === 9) return !(/\b(m?6|m?6\/9|dim7)\b/.test(tag) || /^m?6(\/9)?$/.test(String(symPart || "")));
  return true; // 1(b9), 2(9), 5(11)
}

function idGetOnset(onsetMap, midi){
  if(!onsetMap) return null;
  let v;
  if(typeof onsetMap.get === "function") v = onsetMap.get(midi);
  else v = onsetMap[midi];
  return typeof v === "number" && isFinite(v) ? v : null;
}

function idNormalizePc(v){
  if(v === undefined || v === null || v === "" || !isFinite(Number(v))) return null;
  return ((Math.round(Number(v)) % 12) + 12) % 12;
}

function idAnalyzeBehavior(sorted, behavior){
  const res = {
    bassBeforeUpper: false,
    upperBeforeBass: false,
    bassSustainedOnly: false,
    upperSustainedOnly: false,
    prevRootPc: null,
    prevBassPc: null
  };
  if(!behavior || typeof behavior !== "object") return res;
  res.prevRootPc = idNormalizePc(behavior.prevRootPc);
  res.prevBassPc = idNormalizePc(behavior.prevBassPc);

  const onsetMap = behavior.onsetMap || null;
  if(onsetMap && sorted.length >= 2){
    const bassOnset = idGetOnset(onsetMap, sorted[0]);
    const upperOnsets = [];
    for(let i = 1; i < sorted.length; i++){
      const t = idGetOnset(onsetMap, sorted[i]);
      if(t !== null) upperOnsets.push(t);
    }
    if(bassOnset !== null && upperOnsets.length > 0){
      const minUp = Math.min.apply(null, upperOnsets);
      const maxUp = Math.max.apply(null, upperOnsets);
      const avgUp = upperOnsets.reduce((s, x) => s + x, 0) / upperOnsets.length;
      if(minUp - bassOnset >= 55){
        res.bassBeforeUpper = true;
      } else if(upperOnsets.length === sorted.length - 1){
        let nonDec = true, strict = false;
        let prev = bassOnset;
        for(const t of upperOnsets){
          if(t < prev) { nonDec = false; break; }
          if(t > prev) strict = true;
          prev = t;
        }
        if(nonDec && strict && maxUp - bassOnset >= 55 && avgUp - bassOnset >= 25){
          res.bassBeforeUpper = true;
        }
      }
      if(!res.bassBeforeUpper && bassOnset - avgUp >= 55 && bassOnset - minUp >= 55){
        res.upperBeforeBass = true;
      }
    }
  }

  if(behavior.sustainedMidis && sorted.length >= 2){
    const susSet = new Set();
    for(const m of behavior.sustainedMidis){
      if(isFinite(Number(m))) susSet.add(Math.round(Number(m)));
    }
    if(susSet.size > 0){
      const bassSus = susSet.has(Math.round(sorted[0]));
      let upperSusCnt = 0;
      for(let i = 1; i < sorted.length; i++){
        if(susSet.has(Math.round(sorted[i]))) upperSusCnt++;
      }
      if(bassSus && upperSusCnt === 0) res.bassSustainedOnly = true;
      if(!bassSus && upperSusCnt >= Math.min(2, sorted.length - 1)) res.upperSustainedOnly = true;
    }
  }
  return res;
}

function identifyChord(midis, tonicPc, opts){
  if(!Array.isArray(midis) || !midis.length) return null;
  const sorted = midis.map(Number).filter(isFinite).sort((a, b) => a - b);
  if(!sorted.length) return null;
  const o = opts || {};
  const rawT = (tonicPc && typeof tonicPc === "object") ? tonicPc.pc : tonicPc;
  const hasTonic = rawT !== undefined && rawT !== null && rawT !== "" && isFinite(Number(rawT));
  const tpc = hasTonic ? (((Math.round(Number(rawT)) % 12) + 12) % 12) : null;
  const names = o.flat === true
    ? ID_CHROM_FLAT
    : (o.flat === false
      ? ID_CHROM_SHARP
      : (hasTonic && ID_FLAT_TONICS.indexOf(tpc) >= 0 ? ID_CHROM_FLAT : ID_CHROM_DEFAULT));

  const bassPc = ((Math.round(sorted[0]) % 12) + 12) % 12;
  const pcs = [];
  for(const m of sorted){
    const pc = ((Math.round(m) % 12) + 12) % 12;
    if(pcs.indexOf(pc) < 0) pcs.push(pc);
  }

  const formatDegree = (rootPc, minor, rs) => {
    if(!hasTonic) return "";
    const rel = ((rootPc - tpc) % 12 + 12) % 12;
    let base = ID_DEG_ROMAN[rel];
    if(minor) base = base.toLowerCase();
    return base + (rs || "");
  };

  // 单音
  if(pcs.length === 1){
    const rn = names[bassPc];
    const deg = formatDegree(bassPc, false, "");
    return {
      symbol: rn,
      rootPc: bassPc,
      bassPc: bassPc,
      quality: "note",
      degrees: deg,
      inversion: 0,
      label: deg ? `${rn} · 单音 · ${deg}` : `${rn} · 单音`,
      rootSource: "default",
      alternates: []
    };
  }

  // 双音
  if(pcs.length === 2){
    const iv = [0, ((pcs[1] - bassPc) % 12 + 12) % 12];
    const symPart = symbolOf(iv);
    const isPower = iv[1] === 7;
    const isMin3 = iv[1] === 3;
    const rn = names[bassPc];
    const symbol = rn + symPart;
    const quality = isPower ? "5" : ("dyad" + symPart);
    const cn = isPower ? "五度和弦" : (isMin3 ? "小三度双音" : (iv[1] === 4 ? "大三度双音" : "双音"));
    const deg = formatDegree(bassPc, isMin3, isPower ? "5" : "");
    return {
      symbol,
      rootPc: bassPc,
      bassPc: bassPc,
      quality,
      degrees: deg,
      inversion: 0,
      label: deg ? `${symbol} · ${cn} · ${deg}` : `${symbol} · ${cn}`,
      rootSource: "default",
      alternates: []
    };
  }

  // 三音及以上：低音非张力公理 + 声部几何 + 弹奏行为（时序/持续/前序连续性）综合评分
  const beh = idAnalyzeBehavior(sorted, o.behavior);
  const d01 = sorted.length >= 2 ? (sorted[1] - sorted[0]) : 0;
  const isBassShellInterval = d01 === 7 || d01 === 12 || d01 === 10 || d01 === 11;
  const upperMidis = sorted.slice(1);
  const upperLowestPc = upperMidis.length ? (((Math.round(upperMidis[0]) % 12) + 12) % 12) : -1;
  const upperSpan = upperMidis.length >= 2 ? (upperMidis[upperMidis.length - 1] - upperMidis[0]) : 0;
  const upperPcs = [];
  for(const m of upperMidis){
    const pc = ((Math.round(m) % 12) + 12) % 12;
    if(upperPcs.indexOf(pc) < 0) upperPcs.push(pc);
  }
  const bassIsolatedFromUpper = d01 >= 9 && !isBassShellInterval && upperMidis.length >= 3 && upperSpan <= 16;

  // 预检低音根音候选是否被词典识别以及是否缺少三音
  const bassIv = pcs.map(p => ((p - bassPc) % 12 + 12) % 12).sort((a, b) => a - b);
  const bassHit = CHORD_ID_TABLE[bassIv.join(",")] || null;
  const bassSc = bassHit ? null : splitCore(bassIv);
  const bassIsRecognized = Boolean(bassHit || bassSc);
  const bassLacks3rd = bassIv.indexOf(3) < 0 && bassIv.indexOf(4) < 0;

  const candidates = [];
  const scoreAndPush = (cand) => {
    const isBassRoot = cand.rootPc === bassPc;
    const isTensionBass = !isBassRoot && idIsBassTension(cand.rootPc, bassPc, cand.iv, cand.quality, cand.symPart);
    let score = cand.pri;
    const flags = {
      bassShell: false,
      temporalBass: false,
      temporalUpper: false,
      upperSlash: false,
      continuity: false,
      isTensionBass
    };

    if(isBassRoot){
      score += cand.isRecognized ? 20 : 4;
      if(isBassShellInterval && cand.isRecognized && !beh.upperBeforeBass){
        score += (d01 === 7 || d01 === 12) ? 16 : 14;
        flags.bassShell = true;
      }
      if(beh.bassBeforeUpper && cand.isRecognized){
        score += 36;
        flags.temporalBass = true;
      } else if(beh.bassSustainedOnly && cand.isRecognized){
        score += 12;
      }
      if(beh.prevRootPc !== null && cand.rootPc === beh.prevRootPc && cand.isRecognized){
        score += 22;
        flags.continuity = true;
      }
    } else {
      if(isTensionBass){
        score -= bassIsRecognized ? 38 : 12;
      }
      const isCompactRootUpper = bassIsolatedFromUpper
        && isTensionBass
        && cand.rootPc === upperLowestPc
        && cand.has3rd
        && cand.inTable
        && (!cand.hasUpperSlashSibling || cand.isUpperSlash);
      if(isCompactRootUpper){
        score += bassLacks3rd ? 60 : 28;
        flags.upperSlash = true;
      }
      if(cand.isUpperSlash && isTensionBass && (bassIsolatedFromUpper || beh.upperBeforeBass || beh.prevRootPc === cand.rootPc || (cand.fullIv && cand.fullIv.length <= 5))){
        score += 8;
      }
      if(beh.upperBeforeBass && cand.isRecognized){
        if(cand.rootPc === upperLowestPc){
          score += 72;
          flags.temporalUpper = true;
        } else if(cand.isUpperSlash){
          score += 24;
          flags.temporalUpper = true;
        }
      } else if(beh.upperSustainedOnly && cand.isRecognized){
        if(cand.rootPc === upperLowestPc) score += 28;
        else if(cand.isUpperSlash) score += 14;
      }
      if(beh.prevRootPc !== null && cand.rootPc === beh.prevRootPc && cand.isRecognized){
        if(bassLacks3rd && cand.rootPc === upperLowestPc){
          score += 74;
        } else {
          score += 22;
        }
        flags.continuity = true;
      }
    }

    let reason = "default";
    if(flags.temporalUpper) reason = "temporal-upper";
    else if(flags.temporalBass) reason = "temporal-bass";
    else if(flags.continuity) reason = "continuity";
    else if(flags.upperSlash) reason = "upper-slash";
    else if(flags.bassShell) reason = "bass-shell";
    else if(!isBassRoot) reason = isTensionBass ? "upper-slash" : "inversion";

    candidates.push(Object.assign({}, cand, {score, flags, reason}));
  };

  for(const candRoot of pcs){
    const iv = pcs.map(p => ((p - candRoot) % 12 + 12) % 12).sort((a, b) => a - b);
    const key = iv.join(",");
    const hit = CHORD_ID_TABLE[key];
    let symPart, quality, cn, pri, minor, rs, isRecognized, inTable;
    if(hit){
      symPart = hit.sym;
      quality = hit.quality;
      cn = hit.cn;
      pri = hit.pri;
      minor = hit.minor;
      rs = hit.rs;
      isRecognized = true;
      inTable = true;
    } else {
      symPart = symbolOf(iv);
      const sc = splitCore(iv);
      const hasMin3 = iv.indexOf(3) >= 0 && iv.indexOf(4) < 0;
      const hasMaj3 = iv.indexOf(4) >= 0;
      quality = symPart || "major";
      cn = sc ? "复合和弦" : "音簇和弦";
      pri = sc ? 74 : (QUAL[key] !== undefined && QUAL[key] !== "?" ? 68 : 40);
      minor = hasMin3 && !hasMaj3;
      rs = symPart;
      isRecognized = Boolean(sc);
      inTable = false;
    }

    // 预判是否存在上声部斜杠候选（仅当 bassPc 为非和弦音/张力低音时启用，严禁剥离合法七/三和弦转位如 G7/F → G/F）
    let upperCand = null;
    const fullIsTensionBass = candRoot !== bassPc && idIsBassTension(candRoot, bassPc, iv, quality, symPart);
    if(fullIsTensionBass && upperPcs.length >= 3 && upperPcs.indexOf(bassPc) < 0){
      const upperIv = upperPcs.map(p => ((p - candRoot) % 12 + 12) % 12).sort((a, b) => a - b);
      const upperKey = upperIv.join(",");
      const uHit = CHORD_ID_TABLE[upperKey];
      const uHas3rd = upperIv.indexOf(3) >= 0 || upperIv.indexOf(4) >= 0;
      const allowUpperSlash = bassIsRecognized
        || bassIsolatedFromUpper
        || beh.upperBeforeBass
        || beh.upperSustainedOnly
        || (beh.prevRootPc !== null && candRoot === beh.prevRootPc);
      if(uHit && uHas3rd && allowUpperSlash && uHit.sym !== symPart){
        // 若完整音集已命中 6 音高叠词典（如 Gm11/C）且非孤立低音/上声部先奏/前序延续，微降上层精简版 3 分以保留 Gm11/C 为首备选
        const upperBias = (inTable && !bassIsolatedFromUpper && !beh.upperBeforeBass && beh.prevRootPc !== candRoot && iv.length >= 6) ? -3 : 0;
        upperCand = {
          rootPc: candRoot,
          iv: upperIv,
          fullIv: iv,
          symPart: uHit.sym,
          quality: uHit.quality,
          cn: uHit.cn,
          pri: uHit.pri + upperBias,
          minor: uHit.minor,
          rs: uHit.rs,
          isRecognized: true,
          inTable: true,
          has3rd: true,
          isUpperSlash: true,
          hasUpperSlashSibling: true
        };
      }
    }

    scoreAndPush({
      rootPc: candRoot,
      iv,
      fullIv: iv,
      symPart,
      quality,
      cn,
      pri,
      minor,
      rs,
      isRecognized,
      inTable,
      has3rd: iv.indexOf(3) >= 0 || iv.indexOf(4) >= 0,
      isUpperSlash: false,
      hasUpperSlashSibling: Boolean(upperCand)
    });
    if(upperCand) scoreAndPush(upperCand);
  }

  candidates.sort((a, b) => {
    if(b.score !== a.score) return b.score - a.score;
    if((b.rootPc === bassPc) !== (a.rootPc === bassPc)) return (b.rootPc === bassPc) ? 1 : -1;
    return b.pri - a.pri;
  });

  const formatCandidate = (c) => {
    const rootName = names[c.rootPc];
    const bassName = names[bassPc];
    const isSlash = bassPc !== c.rootPc;
    const symbol = rootName + c.symPart + (isSlash ? "/" + bassName : "");
    const inv = idInversionOf(c.rootPc, bassPc, c.fullIv || c.iv);
    const invText = inv > 0 && INV_LABEL[inv] && !c.flags.isTensionBass ? INV_LABEL[inv] : (isSlash ? "斜杠低音" : "");
    const deg = formatDegree(c.rootPc, c.minor, c.rs);
    const parts = [symbol, c.cn];
    if(deg) parts.push(deg);
    if(invText) parts.push(invText);
    return {
      symbol,
      rootPc: c.rootPc,
      bassPc,
      quality: c.quality,
      degrees: deg,
      inversion: c.flags.isTensionBass ? -1 : inv,
      label: parts.join(" · "),
      score: c.score,
      reason: c.reason
    };
  };

  const best = candidates[0];
  const primary = formatCandidate(best);
  const alternates = [];
  const seenSyms = new Set([primary.symbol]);
  const seenRoots = new Set([best.rootPc]);
  // 常规原位完整 4 音七和弦（含 3 音、非高叠、非先弹上声部）不塞入上层 3-5-7 三和弦噪声（如 D7→Gbdim/D、Cmaj7→Em/C）
  const suppressPlainSeventhUpperNoise = best.rootPc === bassPc
    && pcs.length === 4
    && best.has3rd
    && !beh.upperBeforeBass;
  for(let i = 1; i < candidates.length && alternates.length < 3; i++){
    const c = candidates[i];
    if(!c.inTable || c.score < 55) continue;
    if(suppressPlainSeventhUpperNoise && c.isUpperSlash && c.flags.isTensionBass) continue;
    if(seenRoots.has(c.rootPc)) continue;
    const fmt = formatCandidate(c);
    if(seenSyms.has(fmt.symbol)) continue;
    seenRoots.add(c.rootPc);
    seenSyms.add(fmt.symbol);
    alternates.push(fmt);
  }

  return {
    symbol: primary.symbol,
    rootPc: primary.rootPc,
    bassPc: primary.bassPc,
    quality: primary.quality,
    degrees: primary.degrees,
    inversion: primary.inversion,
    label: primary.label,
    rootSource: best.reason,
    alternates
  };
}

/* ── 统一和弦/音名/五线谱拼写单一真源（含三度拼写保底防错机制） ── */
const SC_LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const SC_LPC = [0, 2, 4, 5, 7, 9, 11];
const SC_PC_SHARP = [[0,0],[0,1],[1,0],[1,1],[2,0],[3,0],[3,1],[4,0],[4,1],[5,0],[5,1],[6,0]];
const SC_PC_FLAT  = [[0,0],[1,-1],[1,0],[2,-1],[2,0],[3,0],[4,-1],[4,0],[5,-1],[5,0],[6,-1],[6,0]];
const SC_ROOT_CANDS = [
  [[0, 0]],             // 0: C
  [[0, 1], [1, -1]],    // 1: C# / Db
  [[1, 0]],             // 2: D
  [[1, 1], [2, -1]],    // 3: D# / Eb
  [[2, 0]],             // 4: E
  [[3, 0]],             // 5: F
  [[3, 1], [4, -1]],    // 6: F# / Gb
  [[4, 0]],             // 7: G
  [[4, 1], [5, -1]],    // 8: G# / Ab
  [[5, 0]],             // 9: A
  [[5, 1], [6, -1]],    // 10: A# / Bb
  [[6, 0]],             // 11: B
];

function scFallbackOctave(li, midi){
  const basePc = SC_LPC[li] || 0;
  let best = {o: 4, d: Infinity};
  for(let o = -1; o <= 9; o++){
    const d = Math.abs(midi - (12 * (o + 1) + basePc));
    if(d < best.d) best = {o, d};
  }
  return best.o;
}

function scDisplayAcc(nacc){
  return nacc > 0 ? "♯".repeat(nacc) : (nacc < 0 ? "♭".repeat(-nacc) : "");
}

function scAsciiAcc(nacc){
  return nacc > 0 ? "#".repeat(nacc) : (nacc < 0 ? "b".repeat(-nacc) : "");
}

function scIsWhiteKeyAcc(li, nacc){
  return (li === 2 && nacc === 1) || (li === 6 && nacc === 1)
      || (li === 3 && nacc === -1) || (li === 0 && nacc === -1);
}

// 当无纯五度且 iv=6 与 iv=8 同现（如 7alt）时，决定配对方向：升向 (#11=+3, #5=+4) 或降向 (b5=+4, b13=+5)
function scAlt68PairIsSharp(symPart, quality, accPref){
  const tag = String(symPart || "") + " " + String(quality || "");
  const wantSharp = /#11|#5|aug|\+/.test(tag);
  const wantFlat  = /b5|b13|dim|ø|°/.test(tag);
  if(wantSharp && !wantFlat) return true;
  if(wantFlat && !wantSharp) return false;
  return accPref === "sharp";
}

// 标准三度与 Tension 和弦音程 → 字母偏移表（0..11 半音 → 0..6 字母步，符号与度数 1-to-1 强锁定）
function chordIntervalLetterOffset(iv, allIvs, quality, symPart, accPref){
  const i = ((iv % 12) + 12) % 12;
  const ivs = Array.isArray(allIvs) ? allIvs : [];
  const q = String(quality || "");
  const sp = String(symPart || "");
  const tag = sp + " " + q;
  const has4 = ivs.indexOf(4) >= 0;
  const has6 = ivs.indexOf(6) >= 0;
  const has7 = ivs.indexOf(7) >= 0;
  const has8 = ivs.indexOf(8) >= 0;
  const both68No5 = !has7 && has6 && has8;

  if(i === 0) return 0;
  if(i === 1 || i === 2) return 1;
  if(i === 3) return (/#9/.test(tag) || has4) ? 1 : 2;
  if(i === 4) return 2;
  if(i === 5) return 3;
  if(i === 6){
    if(both68No5) return scAlt68PairIsSharp(sp, q, accPref) ? 3 : 4;
    if(/#11/.test(tag) || has7) return 3;
    if(/b5|dim|ø|°/.test(tag)) return 4;
    return 4;
  }
  if(i === 7) return 4;
  if(i === 8){
    if(both68No5) return scAlt68PairIsSharp(sp, q, accPref) ? 4 : 5;
    if(/b13|b6/.test(tag) || has7) return 5;
    if(/#5|aug|\+/.test(tag) || (has4 && !has7)) return 4;
    return 5;
  }
  if(i === 9) return (q === "dim7" || /dim7|°7/.test(tag) || ivs.join(",") === "0,3,6,9") ? 6 : 5;
  return 6; // 10, 11
}

// 对 7alt 这类同时含 iv=6 与 iv=8 且无纯五度的和弦，按配对方向校准后缀，确保符号与实际音名零冲突
function scCalibrateAltSymPart(symPart, allIvs, quality, accPref){
  const ivs = Array.isArray(allIvs) ? allIvs : [];
  const both68No5 = ivs.indexOf(7) < 0 && ivs.indexOf(6) >= 0 && ivs.indexOf(8) >= 0;
  if(!both68No5) return symPart;
  if(symPart !== "7alt" && !/\(b5.*#5|#5.*b5\)/.test(symPart)) return symPart;
  const sharpPair = scAlt68PairIsSharp(symPart, quality, accPref);
  const tens = [];
  if(ivs.indexOf(1) >= 0) tens.push("b9");
  if(ivs.indexOf(3) >= 0) tens.push("#9");
  if(sharpPair) tens.push("#11", "#5");
  else tens.push("b5", "b13");
  return "7(" + tens.join("·") + ")";
}

function scExtractSymPart(rawSymbol, isSlash){
  let s = String(rawSymbol || "");
  if(isSlash) s = s.replace(/\/[A-G][#b♯♭]*$/, "");
  return s.replace(/^[A-G][#b♯♭]*/, "");
}

function spellChordCollection(midis, opts){
  const o = opts || {};
  const accPref = o.accPref === "sharp" ? "sharp" : "flat";
  const sorted = Array.from(new Set(
    (Array.isArray(midis) ? midis : [])
      .map(Number)
      .filter(n => isFinite(n) && n >= 0 && n <= 127)
      .map(Math.round)
  )).sort((a, b) => a - b);

  if(!sorted.length){
    return {id: null, symbol: "", notes: [], noteStr: "", compactSub: "", treble: [], bass: []};
  }

  const followKey = !!o.followKey;
  const hasFixedF = o.fixedF !== undefined && o.fixedF !== null && isFinite(Number(o.fixedF));
  const fixedFVal = hasFixedF ? Number(o.fixedF) : 0;
  const tonicObj = o.tonic && typeof o.tonic === "object" ? o.tonic : null;
  const tonicPc = (o.tonicPc !== undefined && o.tonicPc !== null && isFinite(Number(o.tonicPc)))
    ? (((Math.round(Number(o.tonicPc)) % 12) + 12) % 12)
    : (tonicObj && typeof tonicObj.pc === "number" ? (((Math.round(tonicObj.pc) % 12) + 12) % 12) : undefined);

  const mode = o.mode || null;
  const charPcSet = new Set();
  if(followKey && mode && tonicPc !== undefined && typeof charNotes === "function"){
    const ch = charNotes(mode);
    if(ch && Array.isArray(ch.pcs)){
      for(const p of ch.pcs) charPcSet.add(((tonicPc + p) % 12 + 12) % 12);
    }
  }

  const pcs = [];
  for(const m of sorted){
    const pc = ((m % 12) + 12) % 12;
    if(pcs.indexOf(pc) < 0) pcs.push(pc);
  }

  const rawId = identifyChord(sorted, tonicPc, {flat: accPref !== "sharp", behavior: o.behavior});
  const makeNote = (midi, li) => {
    const oct = typeof octaveFor === "function" ? octaveFor(li, midi) : scFallbackOctave(li, midi);
    const nacc = midi - (12 * (oct + 1) + SC_LPC[li]);
    const shortName = SC_LETTERS[li] + scDisplayAcc(nacc);
    const pc = ((midi % 12) + 12) % 12;
    return {
      midi,
      li,
      nacc,
      oct,
      step: li + 7 * oct,
      name: shortName + oct,
      shortName,
      hi: charPcSet.has(pc)
    };
  };

  let isStandardChord = false;
  let allIvs = null;
  if(pcs.length >= 3 && rawId && rawId.quality !== "note"){
    allIvs = pcs.map(p => ((p - rawId.rootPc) % 12 + 12) % 12).sort((a, b) => a - b);
    const ivKey = allIvs.join(",");
    isStandardChord = Boolean(
      CHORD_ID_TABLE[ivKey]
      || splitCore(allIvs) !== null
      || (QUAL[ivKey] !== undefined && QUAL[ivKey] !== "?" && QUAL[ivKey].indexOf("?") < 0)
    );
  }

  let notes = null;
  let symbol = "";

  if(isStandardChord){
    const rootPc = rawId.rootPc;
    const isSlash = rawId.bassPc !== rawId.rootPc;
    const rawSymPart = scExtractSymPart(rawId.symbol, isSlash);
    const symPart = scCalibrateAltSymPart(rawSymPart, allIvs, rawId.quality, accPref);
    const cands = SC_ROOT_CANDS[rootPc] || [[0, 0]];
    let bestCand = null;

    for(const [rLi, rAcc] of cands){
      let cost = 0;
      const pcToLi = {};
      for(const iv of allIvs){
        const pc = (rootPc + iv) % 12;
        const li = (rLi + chordIntervalLetterOffset(iv, allIvs, rawId.quality, symPart, accPref)) % 7;
        pcToLi[pc] = li;
        let nacc = (pc - SC_LPC[li] + 12) % 12;
        if(nacc > 6) nacc -= 12;
        if(Math.abs(nacc) >= 2) cost += 100;
        if(scIsWhiteKeyAcc(li, nacc)) cost += 12;
        if(followKey && hasFixedF && typeof keySigAcc === "function"){
          cost += Math.abs(nacc - keySigAcc(fixedFVal, li));
        } else {
          cost += Math.abs(nacc);
        }
      }
      const prefTie = accPref === "sharp" ? (rAcc > 0 ? 0 : 1) : (rAcc < 0 ? 0 : 1);
      if(!bestCand || cost < bestCand.cost || (cost === bestCand.cost && prefTie < bestCand.prefTie)){
        bestCand = {rLi, rAcc, pcToLi, cost, prefTie};
      }
    }

    notes = sorted.map(m => {
      const pc = ((m % 12) + 12) % 12;
      const li = bestCand.pcToLi[pc] !== undefined ? bestCand.pcToLi[pc] : SC_PC_FLAT[pc][0];
      return makeNote(m, li);
    });

    const winRootAscii = SC_LETTERS[bestCand.rLi] + scAsciiAcc(bestCand.rAcc);
    const bassNote = notes[0];
    const winBassAscii = SC_LETTERS[bassNote.li] + scAsciiAcc(bassNote.nacc);
    symbol = winRootAscii + symPart + (isSlash ? "/" + winBassAscii : "");
  } else {
    // 单音、双音或非三度音簇：调内音（开启 followKey 时）沿用调式真实拼写，其余严格遵循 accPref
    const scaleSpellByPc = {};
    if(followKey && mode && tonicObj && typeof spell === "function"){
      const sp = spell(mode, tonicObj);
      if(Array.isArray(sp)){
        for(const s of sp){
          if(s && typeof s.abs === "number" && typeof s.li === "number"){
            scaleSpellByPc[((s.abs % 12) + 12) % 12] = s.li;
          }
        }
      }
    }
    const fallbackTbl = accPref === "sharp" ? SC_PC_SHARP : SC_PC_FLAT;
    notes = sorted.map(m => {
      const pc = ((m % 12) + 12) % 12;
      const li = scaleSpellByPc[pc] !== undefined ? scaleSpellByPc[pc] : fallbackTbl[pc][0];
      return makeNote(m, li);
    });

    if(rawId){
      const isSlash = rawId.bassPc !== rawId.rootPc;
      const symPart = scExtractSymPart(rawId.symbol, isSlash);
      const rootNote = notes.find(n => (((n.midi % 12) + 12) % 12) === rawId.rootPc) || notes[0];
      const bassNote = notes[0];
      const rootAscii = SC_LETTERS[rootNote.li] + scAsciiAcc(rootNote.nacc);
      const bassAscii = SC_LETTERS[bassNote.li] + scAsciiAcc(bassNote.nacc);
      symbol = rootAscii + symPart + (isSlash ? "/" + bassAscii : "");
    } else {
      symbol = notes.map(n => SC_LETTERS[n.li] + scAsciiAcc(n.nacc)).join(" ");
    }
  }

  const idOut = rawId ? Object.assign({}, rawId, {symbol}) : null;
  const noteStr = notes.map(n => n.name).join(" ");
  const compactSub = Array.from(new Set(notes.map(n => n.shortName))).join(" ");
  const treble = notes.filter(n => n.midi >= 60);
  const bass = notes.filter(n => n.midi < 60);

  return {id: idOut, symbol, notes, noteStr, compactSub, treble, bass};
}
