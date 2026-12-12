/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 标准 MIDI 文件（format 0）编码 */

const TPQ = 480;

function vlq(n){
  // 负数或 >28-bit 整数会导致有符号移位死循环或超标；标准 MIDI VLQ 上限为 0x0FFFFFFF
  n = Math.floor(Number(n));
  if(!isFinite(n) || n < 0) n = 0;
  if(n > 0x0fffffff) n = 0x0fffffff;
  const o = [n & 0x7f]; n >>>= 7;
  while(n){ o.push((n & 0x7f) | 0x80); n >>>= 7; }
  return o.reverse();
}

function buildMidi(notes, bpm, name, opts){
  const evs = [];
  for(const n of (notes || [])){
    if(!n) continue;
    const rawM = Math.round(Number(n.m));
    if(!isFinite(rawM)) continue;
    const m = Math.max(0, Math.min(127, rawM));
    const rawV = n.v == null ? 96 : Math.round(Number(n.v));
    const v = (isFinite(rawV) && rawV > 0) ? Math.max(1, Math.min(127, rawV)) : 96;
    const t0 = Math.max(0, Math.round(Number(n.t) || 0));
    const dur = Math.max(0, Math.round(Number(n.d) || 0));
    evs.push({t: t0, k: 1, b: [0x90, m, v]});
    evs.push({t: t0 + dur, k: 0, b: [0x80, m, 0]});
  }
  evs.sort((a,b) => a.t - b.t || a.k - b.k);
  const trk = [];
  const rawBpm = Number(bpm);
  const safeBpm = (isFinite(rawBpm) && rawBpm > 0) ? Math.max(20, Math.min(300, rawBpm)) : 96;
  const us = Math.round(60000000 / safeBpm);
  trk.push(0x00, 0xFF, 0x51, 0x03, (us>>16)&255, (us>>8)&255, us&255);
  if(opts && opts.meter){
    const mt = typeof opts.meter === "string"
      ? (typeof meterOf === "function" ? meterOf(opts.meter) : null)
      : opts.meter;
    const beats = mt && Math.max(1, Math.min(32, Math.round(Number(mt.beats) || 4)));
    const unit  = mt && Math.round(Number(mt.unit) || 4);
    const dd = unit > 0 ? Math.max(0, Math.min(6, Math.round(Math.log2(unit)))) : 2;
    if(beats) trk.push(0x00, 0xFF, 0x58, 0x04, beats, dd, 24, 8);
  }
  const safeName = name == null ? "" : String(name);
  const nm = new TextEncoder().encode(safeName);
  // 轨道名长度是 VLQ：中文名按 UTF-8 往往超过 127 字节，直接 & 0x7f 会把长度截断成错数
  trk.push(0x00, 0xFF, 0x03, ...vlq(nm.length), ...nm);
  trk.push(0x00, 0xC0, 0x00);
  let last = 0;
  for(const e of evs){ trk.push(...vlq(e.t - last), ...e.b); last = e.t; }
  trk.push(0x00, 0xFF, 0x2F, 0x00);
  const L = trk.length;
  const head = [0x4D,0x54,0x68,0x64, 0,0,0,6, 0,0, 0,1, (TPQ>>8)&255, TPQ&255];
  const th = [0x4D,0x54,0x72,0x6B, (L>>>24)&255, (L>>>16)&255, (L>>>8)&255, L&255];
  return new Uint8Array([...head, ...th, ...trk]);
}
