/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 借用与副属和弦：本音阶那七个和弦之外的两种「最常用外挂」（纯函数，不碰 DOM）

   借用和弦 = 从同主音的另一侧调借：大调借小调的 ♭III ♭VI ♭VII iv v、小调借大调的 IV V。
   副属和弦 = 对某个级数临时建的属和弦（V7/ii、V7/V…），用完要解决回去。

   两者的音高类都按绝对音高（0 = C）给出，跟 deckMidis 的口径一致。 */

// 相对主音的音程 → 级数记号（借用和弦用：C 大调里从 C 小调借来的 ♭III 得写成 bIII）
const DEG_ROMAN = ["I", "bII", "II", "bIII", "III", "IV", "bV", "V", "bVI", "VI", "bVII", "VII"];

// 三和弦/七和弦的骨架 → 级数的大小写与增减小圈（iv、ii°、III+）
function romanShape(base, iv){
  const third = iv.indexOf(3) >= 0 ? 3 : (iv.indexOf(4) >= 0 ? 4 : -1);
  let s = third === 3 ? base.toLowerCase() : base;
  /* 减三和弦必须「小三度 + 减五度」同时成立；增三和弦必须「大三度 + 增五度且无纯五度」。
     属七降五、挂二、含小六度的小和弦都不该错加 ° 或 +。 */
  if(third === 3 && iv.indexOf(6) >= 0) s += "°";
  else if(third === 4 && iv.indexOf(8) >= 0 && iv.indexOf(7) < 0) s += "+";
  return s;
}

/* 同主音的另一侧：按 isMinorRef（七声看第三级 pcs[2]===3，非七声看 keyColorOf），
   与特征音（charNotes）同一口径，不把含 ♯2 或蓝音的大调系误判为小调。 */
function parallelScale(mode){
  const minor = typeof isMinorRef === "function"
    ? isMinorRef(mode)
    : (mode.pcs.length === 7 ? mode.pcs[2] === 3 : mode.pcs.indexOf(3) >= 0);
  const id = minor ? "ion" : "aeo";
  const base = MODES.find(x => x.id === id);
  return {
    id: id,
    cn: id === "ion" ? "同主音大调" : "同主音小调",
    pcs: base ? base.pcs : (id === "ion" ? [0,2,4,5,7,9,11] : [0,2,3,5,7,8,10]),
  };
}

// 当前调号倾向：挂降号就用降号表拼外音（♭E 而不是 D♯）
function borrowFlat(mode, tonic){
  return typeof keyFifthsFor === "function" ? keyFifthsFor(mode, tonic) < 0 : false;
}

function pcNameIn(pc, flat){
  const table = flat ? CHROM_FLAT : CHROM_SHARP;
  return table[((pc % 12) + 12) % 12];
}

/* 从根音字母出发按三度推字母，得到每个和弦音的写法（C 上的属七 → C E G Bb）。
   ivs 是相对根音的半音数数组，rootName 是根音写法（可带升降）。 */
function tertianNames(rootPc, ivs, rootName){
  const li0 = LETTERS.indexOf(rootName[0]);
  return ivs.map(iv => {
    const target = ((rootPc + iv) % 12 + 12) % 12;
    const li = (li0 + TERTIAN_LETTER[iv]) % 7;
    let acc = (target - LPC[LETTERS[li]] + 12) % 12;
    if(acc > 6) acc -= 12;
    return LETTERS[li] + accStr(acc);
  });
}

// 这个和弦的音是不是全都落在本音阶里（全在就是本位和弦，不算「借来的」）
function allInScale(tones, mode, tonic){
  return tones.every(p => mode.pcs.indexOf((((p - tonic.pc) % 12) + 12) % 12) >= 0);
}

/* 借用和弦：把同主音另一侧的七个和弦过一遍，只留不属于本音阶的。
   size = 3 取三和弦，4 取七和弦。 */
function borrowChords(mode, tonic, size){
  if(mode.pcs.length !== 7) return [];
  const want = size || 4;
  const par = parallelScale(mode);
  const parSp = spell({ pcs: par.pcs }, tonic);
  const out = [], seen = {};
  for(let i = 0; i < 7; i++){
    const c = chordOf({ pcs: par.pcs }, i, want >= 4 ? "7" : "3", want);
    const tones = c.tones.map(pc => (((tonic.pc + pc) % 12) + 12) % 12);
    if(allInScale(tones, mode, tonic)) continue;
    const key = tones.slice().sort((a, b) => a - b).join(",");
    if(seen[key]) continue;
    seen[key] = 1;
    const rel = ((par.pcs[i] % 12) + 12) % 12;
    const rootName = parSp[i].name;
    out.push({
      kind: "borrow",
      roman: romanShape(DEG_ROMAN[rel], c.iv),
      symbol: rootName + c.sym,
      root: tones[0],
      tones: tones,
      ivs: c.iv,
      names: tertianNames(tones[0], c.iv, rootName),
      from: par.cn,
      fromId: par.id,
      key: key,
    });
  }
  // 按「离主音几个半音」从低到高排（C 大调就是 ♭II → ♭III → iv → v → ♭VI → ♭VII）
  const relOf = x => (((x.root - tonic.pc) % 12) + 12) % 12;
  return out.sort((a, b) => relOf(a) - relOf(b));
}

/* 副属和弦：对每个级数（不含主音）建一个大三和弦或属七和弦。
   本身属于本音阶的跳过（比如大调 V7/V 以外，V7/I 就是自己的 V7）。 */
function secondaryDominants(mode, tonic, size){
  if(mode.pcs.length !== 7) return [];
  const want = size || 4;
  const flat = borrowFlat(mode, tonic);
  const sp = spell(mode, tonic);
  const out = [];
  for(let i = 1; i < 7; i++){
    const deg = sp[i];
    const target = deg.abs;
    const root = (target + 7) % 12;
    const ivs = want >= 4 ? [0, 4, 7, 10] : [0, 4, 7];
    const tones = ivs.map(x => (root + x) % 12);
    if(allInScale(tones, mode, tonic)) continue;
    /* 副属根音从目标级数的拼写字母上推纯五度（+4 字母），确保 V7/iii(E#) 拼成 B#7 而非 C7；
       极端理论调若根音本身出现重升/重降（|acc|>=2，会导致和弦音叠出三重升号），则退回最简等音。 */
    const rootLi = (deg.li + 4) % 7;
    let rootAcc = (root - LPC[LETTERS[rootLi]] + 12) % 12;
    if(rootAcc > 6) rootAcc -= 12;
    const rootName = Math.abs(rootAcc) >= 2 ? pcNameIn(root, flat) : (LETTERS[rootLi] + accStr(rootAcc));
    // 被指向的级数直接取 spell 里的相对大调级数（#IV 不会错写成 bV），再按三度性质写大小写
    const baseRoman = (mode.degNames && mode.degNames[i]) ? (accStr(deg.acc) + ROMAN[i]) : deg.roman;
    const targetRoman = romanShape(baseRoman, chordOf(mode, i, want >= 4 ? "7" : "3", want).iv);
    out.push({
      kind: "secondary",
      roman: (want >= 4 ? "V7" : "V") + "/" + targetRoman,
      symbol: rootName + (want >= 4 ? "7" : ""),
      root: root,
      tones: tones,
      ivs: ivs,
      names: tertianNames(root, ivs, rootName),
      target: targetRoman,
      targetPc: target,
      key: tones.slice().sort((a, b) => a - b).join(","),
    });
  }
  return out;
}

// 向后兼容别名（v2.0 契约同时导出 borrowChords 与 borrowedChords）
function borrowedChords(mode, tonic, size){
  return borrowChords(mode, tonic, size);
}

// 两组一起要（旧界面继续兼容）
function outsideChords(mode, tonic, size){
  return {
    borrow: borrowChords(mode, tonic, size),
    second: secondaryDominants(mode, tonic, size),
    parallel: parallelScale(mode),
  };
}

/* ── v2.0 高阶和声：副导七、三全音代理、那不勒斯与增六、教会调式互借、负和声 ── */

function spellPitchWithLetter(pc, li, flat){
  const p = ((pc % 12) + 12) % 12;
  const idx = ((li % 7) + 7) % 7;
  let acc = (p - LPC[LETTERS[idx]] + 12) % 12;
  if(acc > 6) acc -= 12;
  if(Math.abs(acc) >= 2) return pcNameIn(p, flat);
  return LETTERS[idx] + accStr(acc);
}

const BORROW_TIPS = {
  "i":    ["主小和弦，由明转暗的戏剧性转折", "IV / bVI"],
  "I":    ["皮卡第大主和弦，小调结尾由暗转明", "IV / V"],
  "ii°":  ["降六级带来的半减/减二级，通向属和弦张力更强", "V"],
  "ii":   ["来自大调的温暖二级小和弦", "V"],
  "bIII": ["降三级大三和弦，开阔的史诗与电影配乐色彩", "IV / bVI / bVII"],
  "iii":  ["借自大调的三级小和弦，柔和过渡", "vi / IV"],
  "iv":   ["小下属和弦，带有柔和叹息感，经典回落主和弦", "I / V"],
  "IV":   ["多利亚/大调亮色下属和弦，提亮小调进行", "I / V"],
  "v":    ["自然小调小属和弦，柔和无导音牵引", "bVI / i"],
  "V":    ["带导音的大属和弦，强烈解决回主和弦", "i / I"],
  "bVI":  ["降六级大三和弦，浪漫梦幻感，常接 bVII 或 V", "bVII / V / I"],
  "vi":   ["借自大调的六级小和弦，温柔转向", "ii / IV"],
  "bVII": ["降七级大三和弦，摇滚与史诗进行标志（bVI-bVII-I）", "I"],
  "vii°": ["导音减和弦，强烈半音导引至主和弦", "I / i"]
};

function borrowTipAndResolve(roman){
  const hit = BORROW_TIPS[roman];
  if(hit) return {tip: hit[0], resolveTo: hit[1]};
  return {tip: "同主音平行调借用和弦，增添明暗对比色彩", resolveTo: "I / V"};
}

/* 负和声（Negative Harmony）：以主音与属音中轴（T+3.5 半音，如 C 大调的 Eb/E 轴）镜像翻转。
   mirror(p) = (2 * tonic.pc + 7 - p) mod 12。
   三和弦与七和弦镜像后，原顶部音（五音/七音）的镜像即为新和弦的三度叠置根音。 */
function negativeHarmony(mode, tonic, size){
  if(!mode || !tonic || !mode.pcs || mode.pcs.length !== 7) return [];
  const want = size || 4;
  const flat = true; // 负和声向降号侧（下属方向）偏转，用降号拼写更直观
  const sp = spell(mode, tonic);
  const tpc = ((tonic.pc % 12) + 12) % 12;
  const mirror = p => (((2 * tpc + 7 - p) % 12) + 12) % 12;
  const out = [];
  const seen = {};

  for(let i = 0; i < 7; i++){
    const src = chordOf(mode, i, want >= 4 ? "7" : "3", want);
    const srcAbs = src.tones.map(p => ((tpc + p) % 12 + 12) % 12);
    const mirRaw = srcAbs.map(mirror);
    // 顶部音（三和弦的五音 / 七和弦的七音）的镜像作为负和声三度叠置根音
    const newRoot = mirRaw[mirRaw.length - 1];
    const ivs = [...new Set(mirRaw.map(p => ((p - newRoot) % 12 + 12) % 12))].sort((a, b) => a - b);
    const tones = ivs.map(iv => (newRoot + iv) % 12);
    const key = tones.slice().sort((a, b) => a - b).join(",");
    if(seen[key]) continue;
    seen[key] = 1;

    const relRoot = ((newRoot - tpc) % 12 + 12) % 12;
    const rootName = pcNameIn(newRoot, flat);
    const symPart = symbolOf(ivs);
    const symbol = rootName + symPart;
    const roman = romanShape(DEG_ROMAN[relRoot], ivs);
    const baseSrcRoman = (mode.degNames && mode.degNames[i]) ? (accStr(sp[i].acc) + ROMAN[i]) : sp[i].roman;
    const srcRoman = romanShape(baseSrcRoman, src.iv);
    const resolveTo = i === 4 ? sp[0].roman : (i === 0 ? "iv / I" : sp[0].roman);

    out.push({
      roman,
      name: symbol,
      symbol,
      root: newRoot,
      tones,
      ivs,
      names: tertianNames(newRoot, ivs, rootName),
      kind: "negative",
      cat: "negative",
      sourceRoman: srcRoman,
      tip: `由 ${srcRoman} 沿主属中轴镜像得到的负和声，常作柔和暗色替代`,
      resolveTo,
      key,
    });
  }
  return out;
}

/* 副导七和弦（vii°7/x）：对调内可稳定解决的目标级数（含纯五度的大小三和弦级数）建低半音减七和弦 */
function secondaryDiminished(mode, tonic, size){
  if(!mode || !tonic || !mode.pcs || mode.pcs.length !== 7) return [];
  const want = size || 4;
  const flat = borrowFlat(mode, tonic);
  const sp = spell(mode, tonic);
  const out = [];
  for(let i = 1; i < 7; i++){
    const targetChord = chordOf(mode, i, "3", 3);
    // 跳过本身是减/增三和弦的目标级数（无稳定纯五度，不作为副导解决目标）
    if(targetChord.iv.indexOf(7) < 0) continue;
    const deg = sp[i];
    const target = deg.abs;
    const root = (target + 11) % 12;
    const ivs = want >= 4 ? [0, 3, 6, 9] : [0, 3, 6];
    const tones = ivs.map(x => (root + x) % 12);
    if(allInScale(tones, mode, tonic)) continue;

    const rootName = spellPitchWithLetter(root, (deg.li + 6) % 7, flat);
    const baseRoman = (mode.degNames && mode.degNames[i]) ? (accStr(deg.acc) + ROMAN[i]) : deg.roman;
    const targetRoman = romanShape(baseRoman, targetChord.iv);
    const roman = (want >= 4 ? "vii°7/" : "vii°/") + targetRoman;
    const symbol = rootName + (want >= 4 ? "dim7" : "dim");

    out.push({
      roman,
      name: symbol,
      symbol,
      root,
      tones,
      ivs,
      names: tertianNames(root, ivs, rootName),
      kind: "secDim",
      cat: "secDim",
      target: targetRoman,
      targetPc: target,
      tip: `副导${want >= 4 ? "七" : ""}和弦，以半音张力紧密导引至 ${targetRoman}`,
      resolveTo: targetRoman,
      key: tones.slice().sort((a, b) => a - b).join(","),
    });
  }
  return out;
}

/* 三全音代理（SubV7 与 SubV7/x）：与属七共享三全音导音，根音位于目标级数上方小二度，低音半音下行解决 */
function tritoneSubstitutions(mode, tonic, size){
  if(!mode || !tonic || !mode.pcs || mode.pcs.length !== 7) return [];
  const want = size || 4;
  const sp = spell(mode, tonic);
  const ivs = want >= 4 ? [0, 4, 7, 10] : [0, 4, 7];
  const out = [];
  const seen = {};

  for(let i = 0; i < 7; i++){
    if(i > 0){
      const tc = chordOf(mode, i, "3", 3);
      if(tc.iv.indexOf(7) < 0) continue;
    }
    const deg = sp[i];
    const target = deg.abs;
    const root = (target + 1) % 12;
    const tones = ivs.map(x => (root + x) % 12);
    if(allInScale(tones, mode, tonic)) continue;
    const key = tones.slice().sort((a, b) => a - b).join(",");
    if(seen[key]) continue;
    seen[key] = 1;

    const rootName = spellPitchWithLetter(root, (deg.li + 1) % 7, true);
    const baseRoman = (mode.degNames && mode.degNames[i]) ? (accStr(deg.acc) + ROMAN[i]) : deg.roman;
    const targetRoman = romanShape(baseRoman, chordOf(mode, i, "3", 3).iv);
    const roman = i === 0 ? (want >= 4 ? "SubV7" : "SubV") : ((want >= 4 ? "SubV7/" : "SubV/") + targetRoman);
    const symbol = rootName + (want >= 4 ? "7" : "");

    out.push({
      roman,
      name: symbol,
      symbol,
      root,
      tones,
      ivs,
      names: tertianNames(root, ivs, rootName),
      kind: "tritoneSub",
      cat: "tritoneSub",
      target: targetRoman,
      targetPc: target,
      tip: i === 0
        ? `替代 V7 的三全音代理属和弦，低音半音下行平滑落回 ${targetRoman}`
        : `替代 V7/${targetRoman} 的三全音代理，低音半音下行进入 ${targetRoman}`,
      resolveTo: targetRoman,
      key,
    });
  }
  return out;
}

/* 那不勒斯六和弦（bII6）与 意/法/德 增六和弦（It+6 / Fr+6 / Ger+6） */
function neapolitanAndAug6(mode, tonic){
  if(!mode || !tonic || !mode.pcs || mode.pcs.length !== 7) return [];
  const tpc = ((tonic.pc % 12) + 12) % 12;
  const li0 = tonic.li != null ? tonic.li : 0;
  const flat = borrowFlat(mode, tonic);

  const pc1  = tpc;
  const pcB2 = (tpc + 1) % 12;
  const pc2  = (tpc + 2) % 12;
  const pcB3 = (tpc + 3) % 12;
  const pc4  = (tpc + 5) % 12;
  const pcS4 = (tpc + 6) % 12;
  const pcB6 = (tpc + 8) % 12;

  const n1  = spellPitchWithLetter(pc1,  li0, flat);
  const nB2 = spellPitchWithLetter(pcB2, (li0 + 1) % 7, true);
  const n2  = spellPitchWithLetter(pc2,  (li0 + 1) % 7, flat);
  const nB3 = spellPitchWithLetter(pcB3, (li0 + 2) % 7, true);
  const n4  = spellPitchWithLetter(pc4,  (li0 + 3) % 7, flat);
  const nS4 = spellPitchWithLetter(pcS4, (li0 + 3) % 7, false);
  const nB6 = spellPitchWithLetter(pcB6, (li0 + 5) % 7, true);

  const n6Symbol = `${nB2}/${n4}`;
  return [
    {
      roman: "bII6",
      name: n6Symbol,
      symbol: n6Symbol,
      root: pcB2,
      bassPc: pc4,
      tones: [pcB2, pc4, pcB6],
      ivs: [0, 4, 7],
      names: [nB2, n4, nB6],
      kind: "neapolitanAug6",
      cat: "neapolitanAug6",
      tip: "那不勒斯六和弦（降二级第一转位），古典戏剧性下属前导，常接 V 或主四六和弦",
      resolveTo: "V",
      key: [pcB2, pc4, pcB6].sort((a, b) => a - b).join(","),
    },
    {
      roman: "It+6",
      name: "It+6",
      symbol: "It+6",
      root: pcB6,
      bassPc: pcB6,
      tones: [pcB6, pc1, pcS4],
      ivs: [0, 4, 10],
      names: [nB6, n1, nS4],
      kind: "neapolitanAug6",
      cat: "neapolitanAug6",
      tip: "意大利增六和弦（b6-1-#4），两外声部反向半音扩张至属音 V",
      resolveTo: "V",
      key: [pcB6, pc1, pcS4].sort((a, b) => a - b).join(","),
    },
    {
      roman: "Fr+6",
      name: "Fr+6",
      symbol: "Fr+6",
      root: pcB6,
      bassPc: pcB6,
      tones: [pcB6, pc1, pc2, pcS4],
      ivs: [0, 4, 6, 10],
      names: [nB6, n1, n2, nS4],
      kind: "neapolitanAug6",
      cat: "neapolitanAug6",
      tip: "法国增六和弦（b6-1-2-#4），含双三全音，色彩锐利神秘，解决至 V",
      resolveTo: "V",
      key: [pcB6, pc1, pc2, pcS4].sort((a, b) => a - b).join(","),
    },
    {
      roman: "Ger+6",
      name: "Ger+6",
      symbol: "Ger+6",
      root: pcB6,
      bassPc: pcB6,
      tones: [pcB6, pc1, pcB3, pcS4],
      ivs: [0, 4, 7, 10],
      names: [nB6, n1, nB3, nS4],
      kind: "neapolitanAug6",
      cat: "neapolitanAug6",
      tip: "德国增六和弦（b6-1-b3-#4），音响饱满，常经主四六和弦（I6/4）解决至 V",
      resolveTo: "V",
      key: [pcB6, pc1, pcB3, pcS4].sort((a, b) => a - b).join(","),
    }
  ];
}

/* 教会调式互借（Modal Interchange）：从利底亚 / 混合利底亚 / 多利亚 / 弗里几亚等教会调式借用特征色彩和弦 */
const MODAL_INTERCHANGE_SRC = [
  {id: "lyd", label: "利底亚",    picks: [1, 3],    tip: "借自利底亚调式的升四级明亮悬浮色彩", resolveTo: "I / V"},
  {id: "mix", label: "混合利底亚", picks: [4, 6],    tip: "借自混合利底亚的降七级属松弛色彩",   resolveTo: "I / IV"},
  {id: "dor", label: "多利亚",    picks: [3, 1],    tip: "借自多利亚的还原六级温暖民谣色彩",   resolveTo: "i / I"},
  {id: "phr", label: "弗里几亚",  picks: [1, 6],    tip: "借自弗里几亚的降二级异域压迫色彩",   resolveTo: "i / I"},
  {id: "aeo", label: "自然小调",  picks: [2, 3, 5], tip: "借自自然小调的柔和暗色互借和弦",     resolveTo: "I / V"},
  {id: "ion", label: "自然大调",  picks: [3, 4],    tip: "借自自然大调的明朗功能和弦",         resolveTo: "I / i"},
];

function modalInterchangeChords(mode, tonic, size){
  if(!mode || !tonic || !mode.pcs || mode.pcs.length !== 7) return [];
  const want = size || 4;
  const out = [];
  const seen = {};

  for(const src of MODAL_INTERCHANGE_SRC){
    if(src.id === mode.id) continue;
    const cm = MODES.find(x => x.id === src.id);
    if(!cm) continue;
    const cmSp = spell(cm, tonic);
    for(const degIdx of src.picks){
      const c = chordOf(cm, degIdx, want >= 4 ? "7" : "3", want);
      const tones = c.tones.map(pc => (((tonic.pc + pc) % 12) + 12) % 12);
      if(allInScale(tones, mode, tonic)) continue;
      const key = tones.slice().sort((a, b) => a - b).join(",");
      if(seen[key]) continue;
      seen[key] = 1;

      const rel = ((cm.pcs[degIdx] % 12) + 12) % 12;
      const rootName = cmSp[degIdx].name;
      const symbol = rootName + c.sym;
      const roman = romanShape(DEG_ROMAN[rel], c.iv);

      out.push({
        roman,
        name: symbol,
        symbol,
        root: tones[0],
        tones,
        ivs: c.iv,
        names: tertianNames(tones[0], c.iv, rootName),
        kind: "modalInterchange",
        cat: "modalInterchange",
        fromMode: cm.id,
        fromCn: src.label,
        tip: `${src.tip}（${src.label}）`,
        resolveTo: src.resolveTo,
        key,
      });
    }
  }
  return out;
}

/* 高阶和声总入口：一次返回 7 大类高阶和声，每项均含 roman, name, symbol, root, tones, ivs, names, kind, cat, tip, resolveTo */
function extendedHarmony(mode, tonic, size){
  if(!mode || !tonic || !mode.pcs || mode.pcs.length !== 7){
    return {
      borrowed: [],
      secondary: [],
      secDim: [],
      tritoneSub: [],
      neapolitanAug6: [],
      modalInterchange: [],
      negative: [],
    };
  }
  const want = size || 4;
  const borrowed = borrowChords(mode, tonic, want).map(x => {
    const tr = borrowTipAndResolve(x.roman);
    return Object.assign({}, x, {
      name: x.symbol,
      cat: "borrowed",
      tip: tr.tip,
      resolveTo: tr.resolveTo,
    });
  });
  const secondary = secondaryDominants(mode, tonic, want).map(x => Object.assign({}, x, {
    name: x.symbol,
    cat: "secondary",
    tip: `临时副属和弦，强烈牵引并解决至 ${x.target}`,
    resolveTo: x.target,
  }));
  return {
    borrowed,
    secondary,
    secDim: secondaryDiminished(mode, tonic, want),
    tritoneSub: tritoneSubstitutions(mode, tonic, want),
    neapolitanAug6: neapolitanAndAug6(mode, tonic),
    modalInterchange: modalInterchangeChords(mode, tonic, want),
    negative: negativeHarmony(mode, tonic, want),
  };
}
