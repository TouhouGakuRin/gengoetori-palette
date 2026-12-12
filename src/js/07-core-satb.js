/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 四部和声：把任意和弦摊成 S/A/T/B 四个声部，并做基本检查 */

// 四个声部的常用音域（midi）
const SATB_RANGE = {S:[60,81], A:[55,74], T:[48,67], B:[40,62]};
// 各声部的「舒适中心」，用于在多个可行解里挑最像合唱歌谱的那种
const SATB_TARGET = {S:71, A:64, T:57, B:47};
const SATB_NAMES = ["S", "A", "T", "B"];

function midiOfPcIn(pc, range){
  const out = [];
  for(let m = range[0]; m <= range[1]; m++) if(((m % 12) + 12) % 12 === ((pc % 12) + 12) % 12) out.push(m);
  return out;
}

/* 校验锁音 MIDI 的音高类是否仍属于当前和弦音集；移调或改槽后过期锁音自动忽略，不强塞错音 */
function validSatbLock(lockMidi, pcs){
  if(lockMidi == null || !isFinite(Number(lockMidi))) return null;
  const m = Math.round(Number(lockMidi));
  const pc = ((m % 12) + 12) % 12;
  return pcs.indexOf(pc) >= 0 ? m : null;
}

/* tones: 绝对音高类数组（0-11，已在调上）；bassPc: 低音要落的音级
   opts: 可选 {lockS: MIDI, lockB: MIDI} 锁定女高音或低音绝对音高（须属于当前和弦音集）
   返回按「内部分数」排好序的候选，每个 {S,A,T,B,sc} */
function satbCandidates(tones, bassPc, limit, opts){
  opts = opts || {};
  const pcs = [...new Set(tones.map(t => ((t % 12) + 12) % 12))];
  if(!pcs.length) return [];
  const lockSVal = validSatbLock(opts.lockS, pcs);
  const lockBVal = validSatbLock(opts.lockB, pcs);
  const hasLockS = lockSVal !== null;
  const hasLockB = lockBVal !== null;
  const bass = hasLockB ? (((lockBVal % 12) + 12) % 12) : (((bassPc % 12) + 12) % 12);
  const bCands = hasLockB ? [lockBVal] : midiOfPcIn(bass, SATB_RANGE.B);
  if(!bCands.length) return [];

  const root = pcs[0];
  /* 三音/五音（含 ♭5/♯5）/七音（含减七 𝄫7）按音集里实际音程实判——
     五度叠置顺序的音集 pcs[2] 不是五音，属七是小七度，减七和弦有 ♭5(6) 与 𝄫7(9)，
     变音五度与减七度决定和弦性质，绝不可省略。 */
  const ivOf = p => ((p - root) % 12 + 12) % 12;
  const thirdPc = pcs.find(p => { const iv = ivOf(p); return iv === 3 || iv === 4; });
  const fifthPc = pcs.find(p => ivOf(p) === 7);
  const altFifthPc = pcs.find(p => { const iv = ivOf(p); return iv === 6 || iv === 8; });
  const isDimTriad = thirdPc !== undefined && ivOf(thirdPc) === 3
    && altFifthPc !== undefined && ivOf(altFifthPc) === 6;
  const sevPc = pcs.find(p => {
    const iv = ivOf(p);
    return iv === 10 || iv === 11 || (iv === 9 && isDimTriad);
  });

  const collect = (allowEqual) => {
    const out = [];
    for(const b of bCands){
      const tOpt = pcs.flatMap(pc => midiOfPcIn(pc, SATB_RANGE.T).filter(m => allowEqual ? m >= b : m > b));
      const aOpt = pcs.flatMap(pc => midiOfPcIn(pc, SATB_RANGE.A));
      const sOpt = hasLockS ? [lockSVal] : pcs.flatMap(pc => midiOfPcIn(pc, SATB_RANGE.S));
      for(const t of tOpt){
        for(const a of aOpt){
          if(allowEqual ? (a < t) : (a <= t)) continue;
          for(const s of sOpt){
            if(allowEqual ? (s < a) : (s <= a)) continue;
            let sc = Math.abs(s - SATB_TARGET.S) + Math.abs(a - SATB_TARGET.A)
                   + Math.abs(t - SATB_TARGET.T) + Math.abs(b - SATB_TARGET.B);
            if(allowEqual && (s === a || a === t || t === b)) sc += 6;
            if(s - a > 12) sc += (s - a - 12) * 2;
            if(a - t > 12) sc += (a - t - 12) * 2;
            if(t - b > 19) sc += (t - b - 19) * 3;
            const pcsUsed = [((s % 12) + 12) % 12, ((a % 12) + 12) % 12, ((t % 12) + 12) % 12, ((b % 12) + 12) % 12];
            const dup = {};
            pcsUsed.forEach(p => dup[p] = (dup[p] || 0) + 1);
            for(const p in dup){
              if(dup[p] > 1){
                const pi = +p;
                if(pi === thirdPc) sc += 6 * (dup[p] - 1);          // 三音重复
                else if(pi === sevPc) sc += 9 * (dup[p] - 1);       // 七音（含减七）重复
                else if(pi === altFifthPc) sc += 8 * (dup[p] - 1);  // 变音五度不宜重复
                else if(pi === fifthPc) sc += dup[p] === 2 ? -2 : 6;// 重复五音一次稍好，三重扣分
                else if(pi === root) sc += dup[p] === 2 ? -3 : 6;   // 重复根音一次最好，三重扣分
                else sc += 4 * (dup[p] - 1);
              }
            }
            // 缺关键音：三音、七音（含减七）、变音五度（♭5/♯5）绝不可省；三音和弦也尽量保留纯五度
            if(thirdPc !== undefined && !(thirdPc in dup)) sc += 18;
            if(sevPc !== undefined && !(sevPc in dup)) sc += 18;
            if(altFifthPc !== undefined && !(altFifthPc in dup)) sc += 18;
            if(pcs.length === 3 && fifthPc !== undefined && !(fifthPc in dup)) sc += 12;
            out.push({S:s, A:a, T:t, B:b, sc});
          }
        }
      }
    }
    return out;
  };

  let out = collect(false);
  if(!out.length && (hasLockS || hasLockB)) out = collect(true);
  out.sort((x, y) => x.sc - y.sc);
  return limit ? out.slice(0, limit) : out;
}

function satbVoicing(tones, bassPc, opts){
  const c = satbCandidates(tones, bassPc, 1, opts);
  if(!c.length) return null;
  const {S, A, T, B} = c[0];
  return {S, A, T, B};
}

/* 整条进行：用动态规划挑解，把「平行五/八度、隐伏五/八度、导音不解决、七音不解决、间距过大」
   都算进代价里，让自动写出来的四声部尽量不自相矛盾。
   贪心只看前一步，会在 V→I 这种地方写出平行八度；整条一起求最优就不会。
   specs = [{tones:[绝对音级], bassPc}]，返回等长的 voicing 数组（解不出时给 null） */
// 温和声部进行平滑代价：上三声部偏好共同音保持与级进，避免无谓大跳，权重远小于硬违规
function voiceLeadingCost(prev, cur){
  let c = 0;
  for(const v of ["S", "A", "T"]){
    const d = Math.abs(cur[v] - prev[v]);
    if(d === 0) c -= 1;
    else if(d <= 2) c += d * 0.5;
    else c += d * 1.2;
  }
  const db = Math.abs(cur.B - prev.B);
  if(db > 7) c += (db - 7) * 0.8;
  return c;
}

function satbSequence(specs, opts){
  opts = opts || {};
  const POOL = 36, n = (specs || []).length;
  const pools = [], tones = [], sevens = [];
  for(const sp of (specs || [])){
    if(!sp || !sp.tones || !sp.tones.length){ pools.push(null); tones.push(null); sevens.push(null); continue; }
    const tn = sp.tones.map(x => ((x % 12) + 12) % 12);
    const lockS = validSatbLock(sp.lockS, tn);
    const lockB = validSatbLock(sp.lockB, tn);
    const effBass = lockB !== null ? (((lockB % 12) + 12) % 12) : sp.bassPc;
    const p = satbCandidates(sp.tones, effBass, POOL, {lockS, lockB});
    pools.push(p.length ? p : null);
    tones.push(tn);
    sevens.push(seventhOf(tn));
  }

  // cost[i][j]：走到第 i 槽、取第 j 个候选时的最小总代价；back[i][j]：上一槽取第几个
  const cost = [], back = [];
  for(let i = 0; i < n; i++){
    cost.push(pools[i] ? pools[i].map(c => c.sc) : []);
    back.push(pools[i] ? pools[i].map(() => -1) : []);
  }
  // 任意段首槽（含首槽与休止后的首个和弦）都没有 prev，统一补一次间距硬罚
  for(let i = 0; i < n; i++){
    if(pools[i] && (i === 0 || !pools[i - 1])){
      for(let j = 0; j < pools[i].length; j++){
        cost[i][j] += spacingViolations(pools[i][j])
          .reduce((s, h) => s + (SATB_WEIGHT[h.kind] || 20), 0);
      }
    }
  }
  for(let i = 1; i < n; i++){
    if(!pools[i] || !pools[i - 1]) continue;
    for(let b = 0; b < pools[i].length; b++){
      let bestK = -1, bestV = Infinity;
      for(let a = 0; a < pools[i - 1].length; a++){
        let pen = voiceLeadingCost(pools[i - 1][a], pools[i][b]);
        for(const h of satbCheck(pools[i - 1][a], pools[i][b],
          {tonic: opts.tonic, seven: sevens[i - 1], nextTones: tones[i]}))
          pen += SATB_WEIGHT[h.kind] || 20;
        const v = cost[i - 1][a] + pen;
        if(v < bestV){ bestV = v; bestK = a; }
      }
      if(bestK >= 0){ cost[i][b] = pools[i][b].sc + bestV; back[i][b] = bestK; }
    }
  }

  // 从头往后回溯：每段（中间被休止/解不出切断）取段尾最优，再顺着 back 往回走
  const out = new Array(n).fill(null);
  let j = -1;
  for(let i = n - 1; i >= 0; i--){
    if(!pools[i]){ j = -1; continue; }
    if(j < 0){
      j = 0;
      for(let x = 1; x < pools[i].length; x++) if(cost[i][x] < cost[i][j]) j = x;
    }
    const v = pools[i][j];
    out[i] = {S: v.S, A: v.A, T: v.T, B: v.B};
    j = back[i][j];
  }
  return out;
}

/* 和弦音里的七音（四个音按三度叠置时，第四个与根音成十度或十一度），
   没有七音就 null。作为「七音必须下行级进」的判据。 */
function seventhOf(tones){
  const t = [...new Set(tones.map(p => ((p % 12) + 12) % 12))];
  if(t.length < 4) return null;
  const iv = ((t[3] - t[0]) % 12 + 12) % 12;
  if(iv === 10 || iv === 11) return t[3];
  // 9 = 减七度仅在减七和弦（含小三度 3 与减五度 6）里成立，避免把 C6/Cm6/五声五度误判为七和弦
  if(iv === 9){
    const ivs = t.map(p => ((p - t[0]) % 12 + 12) % 12);
    if(ivs.includes(3) && ivs.includes(6)) return t[3];
  }
  return null;
}

// 每条违规的罚分。硬规矩（平行五八、导音、间距）压过候选本身十几分的软分差，
// 隐伏五八与七音给中等罚分（现实写作里偶尔可接受，但能避开就避开）。
const SATB_WEIGHT = {
  "平行五度": 140, "平行八度": 140,
  "导音未解决": 120, "间距过大": 100,
  "七音未解决": 80,
  "三全音跳进": 30,
  "隐伏八度": 20, "隐伏五度": 16,
};

function makeSatbViolation(kind, v1, v2, detail){
  const voices = (v2 && v2 !== v1) ? (v1 + "/" + v2) : v1;
  const pair = [v1, v2 || v1];
  const msg = `${kind}（${voices}）：${detail}`;
  return {kind, voices, pair, detail, msg};
}

// 上三声部相邻不超过八度，男高音与男低音不超过十二度。
// 抽成独立函数：satbCheck 只查 cur，而 DP 的首槽与体检的首个 voicing 没有 prev，
// 以前从不被硬规矩检查，导致同一 voicing 因位置不同得分不同。
const SATB_GAPS = [["S","A",12,"上两声部不超过八度"],
  ["A","T",12,"中两声部不超过八度"], ["T","B",19,"T–B 不超过十二度"]];
function spacingViolations(v){
  const out = [];
  if(!v) return out;
  for(const [x, y, mx, why] of SATB_GAPS){
    const g = v[x] - v[y];
    if(g > mx) out.push(makeSatbViolation("间距过大", x, y, `${g} 半音 · ${why}`));
  }
  return out;
}

/* 相邻两个和弦的检查。opts = {tonic: 主音 pc, seven: 上一和弦七音 pc, nextTones: 这一和弦的音级}
   返回 [{kind, voices, pair, detail, msg}]，空数组表示没查到大问题。
   查的东西：平行五/八度、隐伏五/八度（外声部同向进入纯音程且高音跳进）、
   导音解决（外声部的导音必须上行小二度到主音）、七音解决（下行级进）、间距。 */
function satbCheck(prev, cur, opts){
  opts = opts || {};
  const out = [];
  if(!prev || !cur) return out;
  const pcOf = m => ((m % 12) + 12) % 12;

  // 1. 平行五度 / 平行八度：任两声部之间，两个纯音程同向同度进行
  const pairs = [["S","A"],["S","T"],["S","B"],["A","T"],["A","B"],["T","B"]];
  let sbParallel = false;
  for(const [x, y] of pairs){
    const p0 = prev[x] - prev[y], p1 = cur[x] - cur[y];
    if(p0 <= 0 || p1 <= 0) continue;                          // 交叉或同度，不归这一条管
    const d0 = pcOf(p0), d1 = pcOf(p1);
    if(d0 !== d1) continue;
    /* 平行五/八度的定义要求两个声部「同向运动」：静止（oblique）、
       斜行、反行到同类纯音程都不算平行，以前漏了这条判据会重罚合法进行。 */
    const dx = cur[x] - prev[x], dy = cur[y] - prev[y];
    if(dx === 0 || dy === 0 || Math.sign(dx) !== Math.sign(dy)) continue;
    if(d0 === 7){
      out.push(makeSatbViolation("平行五度", x, y, "两声部同向进到纯五度"));
      if(x === "S" && y === "B") sbParallel = true;
    }else if(d0 === 0){
      out.push(makeSatbViolation("平行八度", x, y, "两声部同向进到纯八度"));
      if(x === "S" && y === "B") sbParallel = true;
    }
  }

  // 2. 隐伏五度 / 隐伏八度：起始非纯五/八度时，外声部（S、B）同向进入纯五度或纯八度，
  //    且高声部是跳进（若 S/B 已构成平行五/八度则不重复计为隐伏）
  const ds = cur.S - prev.S, db = cur.B - prev.B;
  if(!sbParallel && ds && db && Math.sign(ds) === Math.sign(db) && Math.abs(ds) > 2){
    const iv = pcOf(cur.S - cur.B);
    if(iv === 7) out.push(makeSatbViolation("隐伏五度", "S", "B", "外声部同向 + 高音跳进"));
    else if(iv === 0) out.push(makeSatbViolation("隐伏八度", "S", "B", "外声部同向 + 高音跳进"));
  }

  // 3. 导音解决：外声部（S、B）上的导音在进向含主音的和弦时须上行小二度到主音
  //    （若该音本身是上一和弦的七音如 Imaj7、或同音保持如 V→V7、或下一和弦不含主音，不硬判冲突）
  if(opts.tonic != null){
    const ton = pcOf(opts.tonic), lt = pcOf(ton + 11);
    const isSevenLt = opts.seven != null && pcOf(opts.seven) === lt;
    const nextHasTonic = !opts.nextTones || opts.nextTones.some(p => pcOf(p) === ton);
    if(!isSevenLt && nextHasTonic){
      for(const v of ["S", "B"]){
        if(pcOf(prev[v]) !== lt) continue;
        if(cur[v] === prev[v]) continue;                        // 同音保持，不算未解决
        if(cur[v] === prev[v] + 1) continue;                    // 上行小二度，正解
        out.push(makeSatbViolation("导音未解决", v, v, "导音该上行小二度到主音"));
      }
    }
  }

  // 4. 七音解决：和弦七音下行级进（小二度或大二度）；或作为新和弦共同音保持静止（step === 0）
  if(opts.seven != null){
    for(const v of ["S","A","T","B"]){
      if(pcOf(prev[v]) !== pcOf(opts.seven)) continue;
      const step = cur[v] - prev[v];
      if(step === -1 || step === -2) continue;
      if(step === 0 && (!opts.nextTones || opts.nextTones.some(p => pcOf(p) === pcOf(prev[v])))) continue;
      out.push(makeSatbViolation("七音未解决", v, v, "和弦七音该下行级进"));
    }
  }

  // 5. 间距：只查当前 voicing（每个 voicing 在转移里恰好查一次，不重复计罚）
  out.push(...spacingViolations(cur));

  // 6. 旋律里的三全音跳进（增四度/减五度），传统四部写作要避免
  for(const v of ["S","A","T","B"]){
    if(Math.abs(cur[v] - prev[v]) === 6) out.push(makeSatbViolation("三全音跳进", v, v, "旋律里的增四度/减五度"));
  }
  return out;
}

/* 整条进行一次性体检：voicings 是 [{S,A,T,B}] 数组，
   opts = {tonic, sevenths:[pc|null], tones:[[pc]]}。
   返回 [{from, to, kind, voices, pair, detail, msg}]，供界面显示与红弧绘制。 */
function satbViolations(voicings, opts){
  opts = opts || {};
  const out = [];
  const list = voicings || [];
  for(let k = 0; k < list.length; k++){
    const b = list[k];
    if(!b) continue;
    const a = k > 0 ? list[k - 1] : null;
    if(!a){
      // 首槽或休止后的首个和弦无前驱，同样要查声部间距
      for(const h of spacingViolations(b)) out.push(Object.assign({from: k, to: k}, h));
      continue;
    }
    const seven = opts.sevenths ? opts.sevenths[k - 1] : null;
    const nextTones = opts.tones ? opts.tones[k] : null;
    for(const h of satbCheck(a, b, {tonic: opts.tonic, seven, nextTones}))
      out.push(Object.assign({from: k - 1, to: k}, h));
  }
  return out;
}

/* 单槽违规修复建议：为 specs[slotIdx] 搜索至多 3 个零/低违规替代配声方案（含保持低音重排与转位建议）。
   opts = {tonic, voicings, limit}，返回 [{voicing, bassPc, invIdx, label, score, violations}]。 */
const SATB_INV_CN = ["原位", "第一转位", "第二转位", "第三转位"];
function satbSuggestFixes(specs, slotIdx, opts){
  opts = opts || {};
  if(!Array.isArray(specs) || slotIdx < 0 || slotIdx >= specs.length) return [];
  const sp = specs[slotIdx];
  if(!sp || !Array.isArray(sp.tones) || !sp.tones.length) return [];

  const pcNorm = x => ((Math.round(Number(x)) % 12) + 12) % 12;
  const tones = [...new Set(sp.tones.map(pcNorm))];
  const validLockS = validSatbLock(sp.lockS, tones);
  const validLockB = validSatbLock(sp.lockB, tones);
  const hasLockB = validLockB !== null;
  const origBass = hasLockB ? pcNorm(validLockB) : (sp.bassPc != null ? pcNorm(sp.bassPc) : tones[0]);

  const baseVs = Array.isArray(opts.voicings) ? opts.voicings : satbSequence(specs, opts);
  const curV = baseVs[slotIdx] || null;
  const prevV = slotIdx > 0 ? (baseVs[slotIdx - 1] || null) : null;
  const nextV = slotIdx + 1 < specs.length ? (baseVs[slotIdx + 1] || null) : null;

  const prevSeven = (slotIdx > 0 && specs[slotIdx - 1] && specs[slotIdx - 1].tones)
    ? seventhOf(specs[slotIdx - 1].tones) : null;
  const curSeven = seventhOf(tones);
  const nextTones = (slotIdx + 1 < specs.length && specs[slotIdx + 1] && specs[slotIdx + 1].tones)
    ? specs[slotIdx + 1].tones.map(pcNorm) : null;

  const curKey = curV ? `${curV.S},${curV.A},${curV.T},${curV.B}` : "";
  const bassChoices = hasLockB
    ? [{bassPc: origBass, invIdx: Math.max(0, tones.indexOf(origBass)), changed: false}]
    : tones.map((p, idx) => ({bassPc: p, invIdx: idx, changed: p !== origBass}));

  // 确保原始低音排在最前
  bassChoices.sort((a, b) => (a.changed ? 1 : 0) - (b.changed ? 1 : 0));

  const seen = new Set();
  const ranked = [];
  for(const bc of bassChoices){
    const cands = satbCandidates(tones, bc.bassPc, 24, {
      lockS: validLockS,
      lockB: bc.changed ? undefined : validLockB
    });
    for(const c of cands){
      const key = `${c.S},${c.A},${c.T},${c.B}`;
      if(seen.has(key)) continue;
      seen.add(key);

      const vPrev = prevV
        ? satbCheck(prevV, c, {tonic: opts.tonic, seven: prevSeven, nextTones: tones})
            .map(h => Object.assign({from: slotIdx - 1, to: slotIdx}, h))
        : spacingViolations(c).map(h => Object.assign({from: slotIdx, to: slotIdx}, h));
      const vNext = nextV
        ? satbCheck(c, nextV, {tonic: opts.tonic, seven: curSeven, nextTones})
            .map(h => Object.assign({from: slotIdx, to: slotIdx + 1}, h))
        : [];
      const violations = vPrev.concat(vNext);
      const violPen = violations.reduce((s, h) => s + (SATB_WEIGHT[h.kind] || 20), 0);
      const vlPen = (prevV ? voiceLeadingCost(prevV, c) : 0) + (nextV ? voiceLeadingCost(c, nextV) : 0);
      const cost = violPen + vlPen + c.sc * 0.45 + (bc.changed ? 3 : 0);
      const score = Math.max(0, Math.min(100, Math.round(100 - Math.max(0, cost) * 0.4)));

      const invName = SATB_INV_CN[bc.invIdx] || `第${bc.invIdx}转位`;
      const action = bc.changed ? `改用${invName}` : `${invName}重排`;
      const status = violations.length === 0 ? "零违规" : `${violations.length} 处提示`;

      ranked.push({
        voicing: {S: c.S, A: c.A, T: c.T, B: c.B},
        bassPc: bc.bassPc,
        invIdx: bc.invIdx,
        label: `${action} · ${status}`,
        score,
        violations,
        _isCur: key === curKey,
        _violPen: violPen,
        _cost: cost,
        _changed: bc.changed
      });
    }
  }

  // 优先排除当前有违规的原配声，使建议真正给出修复方案
  const curHasViol = ranked.some(r => r._isCur && r.violations.length > 0);
  const pool = ranked.filter(r => !(curHasViol && r._isCur));
  pool.sort((a, b) =>
    (a.violations.length === 0 ? 0 : 1) - (b.violations.length === 0 ? 0 : 1)
    || a._violPen - b._violPen
    || a._cost - b._cost
    || b.score - a.score
  );

  const maxOut = Math.max(1, Math.min(3, opts.limit || 3));
  const picked = [];
  const usedBass = new Set();
  // 第一轮：优先挑出最佳方案及不同低音/转位的多样化低违规方案
  for(const r of pool){
    if(picked.length >= maxOut) break;
    if(picked.length === 0 || !usedBass.has(r.bassPc)){
      picked.push(r);
      usedBass.add(r.bassPc);
    }
  }
  // 第二轮：若不足 maxOut，按综合排序补足
  for(const r of pool){
    if(picked.length >= maxOut) break;
    if(picked.indexOf(r) < 0) picked.push(r);
  }
  picked.sort((a, b) =>
    (a.violations.length === 0 ? 0 : 1) - (b.violations.length === 0 ? 0 : 1)
    || a._violPen - b._violPen
    || a._cost - b._cost
    || b.score - a.score
  );

  return picked.map(({voicing, bassPc, invIdx, label, score, violations}) =>
    ({voicing, bassPc, invIdx, label, score, violations})
  );
}
