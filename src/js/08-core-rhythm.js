/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 节拍与时值：拍号、时值分解、跨小节切分、八分符杠分组、休止符 —— 纯函数，不碰 DOM。

   时值统一用「四分音符为 1 拍」的拍数（quarter-beat）：
   4/4 一小节 = 4，3/4 = 3，2/4 = 2，6/8 = 3（[1.5, 1.5]），12/8 = 6（[1.5, 1.5, 1.5, 1.5]），
   5/4 = 5（[3, 2]），7/8 = 3.5（[1, 1, 1.5]）。跟 MIDI 的 TPQ、播放秒数都只差一个乘数。 */

const METERS = [
  {id: "4/4",  beats: 4,  unit: 4, num: 4,  den: 4, beatUnit: 1,   barLen: 4,   groups: [2, 2],             cn: "4/4"},
  {id: "3/4",  beats: 3,  unit: 4, num: 3,  den: 4, beatUnit: 1,   barLen: 3,   groups: [1, 1, 1],          cn: "3/4"},
  {id: "2/4",  beats: 2,  unit: 4, num: 2,  den: 4, beatUnit: 1,   barLen: 2,   groups: [1, 1],             cn: "2/4"},
  {id: "6/8",  beats: 6,  unit: 8, num: 6,  den: 8, beatUnit: 1.5, barLen: 3,   groups: [1.5, 1.5],         cn: "6/8"},
  {id: "12/8", beats: 12, unit: 8, num: 12, den: 8, beatUnit: 1.5, barLen: 6,   groups: [1.5, 1.5, 1.5, 1.5], cn: "12/8"},
  {id: "5/4",  beats: 5,  unit: 4, num: 5,  den: 4, beatUnit: 1,   barLen: 5,   groups: [3, 2],             cn: "5/4"},
  {id: "7/8",  beats: 7,  unit: 8, num: 7,  den: 8, beatUnit: 0.5, barLen: 3.5, groups: [1, 1, 1.5],        cn: "7/8"},
];

function meterOf(id){
  return METERS.find(m => m.id === id) || METERS[0];
}

// 一小节多少四分拍（例如 4/4 = 4, 6/8 = 3, 12/8 = 6, 5/4 = 5, 7/8 = 3.5）
function barBeats(meter){
  if(!meter) return 4;
  if(typeof meter.barLen === "number" && isFinite(meter.barLen) && meter.barLen > 0) return meter.barLen;
  const num = meter.num != null ? meter.num : meter.beats;
  const den = meter.den != null ? meter.den : meter.unit;
  return (Number(num) || 4) * (4 / (Number(den) || 4));
}

/* 拍数 → 记谱时值：支持八分(0.5) / 四分(1) / 附点四分(1.5) / 二分(2) / 附点二分(3) / 全音符(4)。 */
function noteValueOf(beats){
  const v = Math.round(Number(beats) * 2) / 2;
  if(v >= 4) return {v: 4, n: "whole", dots: 0};
  if(v >= 3) return {v: 3, n: "half", dots: 1};
  if(v >= 2) return {v: 2, n: "half", dots: 0};
  if(v >= 1.5) return {v: 1.5, n: "quarter", dots: 1};
  if(v >= 1) return {v: 1, n: "quarter", dots: 0};
  return {v: 0.5, n: "eighth", dots: 0};
}

const DUR_CN = {
  0.5: "八分音符",
  1: "四分音符",
  1.5: "附点四分",
  2: "二分音符",
  3: "附点二分",
  4: "全音符",
  6: "附点全音符",
  8: "二全音符"
};
function durationLabel(beats){
  const v = Math.round(Number(beats) * 2) / 2;
  return `${v} 拍 · ${DUR_CN[v] || "长音值"}`;
}

/* 把一段 [pos, pos+len) 切成「能记谱」的片段（内部用半拍整数运算，杜绝浮点误差）。
   规则：
     1. 绝不跨小节线 —— 跨了就前后各记一个、中间加连线；
     2. 附点二分（3 拍）只在小节头用；
     3. 全音符（4 拍）只在小节头用；
     4. 支持 0.5 拍八分与 1.5 拍附点四分（复拍子 6/8、12/8 及 7/8）；
     5. 休止符不用附点值（noDot），4/4 休止符不跨越第 2–3 拍中线。 */
function decomposeBeats(pos, len, barLen, opts){
  const noDot = !!(opts && opts.noDot);
  const barH = Math.max(1, Math.round((Number(barLen) || 4) * 2));
  const out = [];
  let pH = Math.round((Number(pos) || 0) * 2);
  let leftH = Math.round(Number(len) * 2);
  if(!isFinite(leftH) || leftH <= 0) leftH = 2;
  while(leftH > 0){
    const inBarH = ((pH % barH) + barH) % barH;
    const nH = Math.min(leftH, barH - inBarH);
    const onQuarter = (inBarH % 2 === 0);
    const onCompound = (barH % 3 === 0 && inBarH % 3 === 0);
    let vH;
    if(nH >= 8 && inBarH === 0 && leftH >= 8) vH = 8;                           // 整小节全音符/全休止（4 拍）
    else if(nH === 6 && inBarH === 0 && !noDot) vH = 6;                         // 小节头附点二分（3 拍）
    else if(noDot && barH === 8 && inBarH === 2) vH = Math.min(nH, 2);          // 4/4 第 2 拍休止不跨中线
    else if(!noDot && (nH === 3 || (onCompound && !onQuarter && nH >= 3)) && (onQuarter || onCompound)) vH = 3; // 附点四分（1.5 拍）
    else if(nH >= 4 && onQuarter) vH = 4;                                       // 二分（2 拍）
    else if(nH >= 2 && (onQuarter || nH === 2)) vH = 2;                         // 四分（1 拍）
    else vH = 1;                                                                // 八分（0.5 拍）
    out.push({pos: pH / 2, len: vH / 2});
    pH += vH;
    leftH -= vH;
  }
  return out;
}

/* 计算某个位置 pos 在给定拍号下的拍组键（"barIdx:groupIdx"），用于同拍组八分符杠分组 */
function meterGroupKey(pos, meter, bar){
  const barH = Math.max(1, Math.round(bar * 2));
  const pH = Math.round(pos * 2);
  const barIdx = Math.floor(pH / barH);
  const inBarH = pH - barIdx * barH;
  const groups = (meter && Array.isArray(meter.groups) && meter.groups.length) ? meter.groups : [bar];
  let acc = 0;
  for(let k = 0; k < groups.length; k++){
    acc += Math.round(groups[k] * 2);
    if(inBarH < acc) return barIdx + ":" + k;
  }
  return barIdx + ":" + (groups.length - 1);
}

/* 一串带时值的组 → 谱面事件。groups 每项要有 dur（拍数，支持 0.5/1/1.5/2/3/4…），可选 rest: true。
   tieIn / tieOut 标出长音中间段（休止绝不打延音线）。
   同拍组内连续 >=2 个非休止八分音符（len === 0.5）打上 beamGroup（正整数）与 beamPos（"start"|"mid"|"end"|null）。 */
function planMeter(groups, meter){
  const mt = typeof meter === "string" ? meterOf(meter) : (meter || METERS[0]);
  const bar = barBeats(mt);
  const items = [];
  let posH = 0;
  (groups || []).forEach((g, gi) => {
    const rawH = Math.round(Number(g.dur != null ? g.dur : 1) * 2);
    const lenH = (isFinite(rawH) && rawH >= 1) ? rawH : 2;
    const isRest = !!g.rest;
    const pieces = decomposeBeats(posH / 2, lenH / 2, bar, {noDot: isRest});
    pieces.forEach((p, k) => {
      items.push({
        g: g, gi: gi, pos: p.pos, len: p.len, rest: isRest,
        tieIn: !isRest && k > 0, tieOut: !isRest && k < pieces.length - 1,
        beamGroup: null, beamPos: null,
      });
    });
    posH += lenH;
  });

  // 为同拍组内连续非休止八分音符分组标符杠
  let nextBeam = 1;
  let i = 0;
  while(i < items.length){
    const it = items[i];
    if(it.rest || Math.round(it.len * 2) !== 1){ i++; continue; }
    const gk = meterGroupKey(it.pos, mt, bar);
    let j = i + 1;
    while(j < items.length){
      const nxt = items[j];
      if(nxt.rest || Math.round(nxt.len * 2) !== 1) break;
      if(meterGroupKey(nxt.pos, mt, bar) !== gk) break;
      const prevEndH = Math.round((items[j - 1].pos + items[j - 1].len) * 2);
      if(Math.round(nxt.pos * 2) !== prevEndH) break;
      j++;
    }
    const runLen = j - i;
    if(runLen >= 2){
      const bid = nextBeam++;
      for(let k = i; k < j; k++){
        items[k].beamGroup = bid;
        items[k].beamPos = (k === i) ? "start" : ((k === j - 1) ? "end" : "mid");
      }
    }
    i = j;
  }

  const barH = Math.max(1, Math.round(bar * 2));
  const total = posH / 2;
  return {items: items, total: total, bar: bar, bars: Math.max(1, Math.ceil(posH / barH))};
}

// 休止符落在哪：全休止挂第四条线，二分/四分/八分坐在中线
function restOfValue(len){
  const v = Math.round(Number(len) * 2) / 2;
  if(v >= 4) return {kind: "whole", line: "top"};
  if(v >= 2) return {kind: "half", line: "mid"};
  if(v >= 1.5) return {kind: "quarter", dots: 1, line: "mid"};
  if(v >= 1) return {kind: "quarter", line: "mid"};
  return {kind: "eighth", line: "mid"};
}

// 速度 → 一拍多少秒
function beatSeconds(bpm){ return 60 / Math.max(1, bpm || 96); }
