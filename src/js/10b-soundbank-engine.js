/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 自研 MIT 轻量多键区采样播放器（SoundBankEngine）
   - 离线直解内嵌的 MIT 许可 FluidR3_GM Base64-MP3 分区采样（零 fetch / 零 CORS / 零 GPL）
   - 支持多键区 keyRangeLow..keyRangeHigh 精准匹配、A4 / 纯律 / 弯音实时 playbackRate
   - 支持 loopStart / loopEnd 延音循环、速度映射温暖低通、零爆音 Attack / 延伸 Release / 归零晚停
   - 当采样全局对象不存在（如 Node 单测）或异步解码尚未完成时安全返回 false，由 10-audio-engine.js 无缝回退至高保真波表合成器 */

const SoundBankEngine = (function(){
  const ZERO_TAIL_SEC = 0.015;
  const STOP_GUARD_SEC = 0.028;

  // 音色 ID -> MIT FluidR3_GM 分区采样全局变量与声学调校参数
  const BANK_MAP = {
    grand: {
      varName: "_tone_0000_FluidR3_GM_sf2_file",
      gain: 0.52,
      cutoff: 5600,
      velBright: 0.90,
      filterDecay: 1.10,
      loopEnabled: true,
      holdRatio: 0.96,
      naturalDecay: 0,
    },
    piano: {
      varName: "_tone_0000_FluidR3_GM_sf2_file",
      gain: 0.52,
      cutoff: 7200,
      velBright: 0.80,
      filterDecay: 0.95,
      loopEnabled: true,
      holdRatio: 0.96,
      naturalDecay: 0,
    },
    ep: {
      varName: "_tone_0040_FluidR3_GM_sf2_file",
      gain: 0.54,
      cutoff: 5000,
      velBright: 0.72,
      filterDecay: 0.90,
      loopEnabled: true,
      holdRatio: 0.96,
      naturalDecay: 0,
    },
    harpsi: {
      varName: "_tone_0060_FluidR3_GM_sf2_file",
      gain: 0.44,
      cutoff: 8200,
      velBright: 0.35,
      filterDecay: 0.55,
      loopEnabled: false,
      holdRatio: 0.94,
      naturalDecay: 0,
    },
    organ: {
      varName: "_tone_0160_FluidR3_GM_sf2_file",
      gain: 0.40,
      cutoff: 6800,
      velBright: 0.22,
      filterDecay: 0,
      loopEnabled: true,
      holdRatio: 1.0,
      naturalDecay: 0,
    },
    pad: {
      varName: "_tone_0880_FluidR3_GM_sf2_file",
      gain: 0.46,
      cutoff: 3800,
      velBright: 0.45,
      filterDecay: 0,
      loopEnabled: true,
      holdRatio: 1.0,
      naturalDecay: 0,
    },
  };

  // 按 AudioContext 隔离解码缓存（支持关闭重建与独立测试实例）
  const ctxCaches = typeof WeakMap === "function" ? new WeakMap() : null;
  let fallbackCacheCtx = null;
  let fallbackCacheMap = new Map();

  function getCtxMap(ctx){
    if(!ctx) return null;
    if(ctxCaches){
      let m = ctxCaches.get(ctx);
      if(!m){ m = new Map(); ctxCaches.set(ctx, m); }
      return m;
    }
    if(fallbackCacheCtx !== ctx){
      fallbackCacheCtx = ctx;
      fallbackCacheMap = new Map();
    }
    return fallbackCacheMap;
  }

  function lookupRawBank(varName){
    if(!varName) return null;
    if(typeof globalThis !== "undefined" && globalThis[varName]) return globalThis[varName];
    if(typeof window !== "undefined" && window[varName]) return window[varName];
    // 兼容打包单文件作用域内顶层 var 声明
    try{
      if(varName === "_tone_0000_FluidR3_GM_sf2_file" && typeof _tone_0000_FluidR3_GM_sf2_file !== "undefined") return _tone_0000_FluidR3_GM_sf2_file;
      if(varName === "_tone_0040_FluidR3_GM_sf2_file" && typeof _tone_0040_FluidR3_GM_sf2_file !== "undefined") return _tone_0040_FluidR3_GM_sf2_file;
      if(varName === "_tone_0060_FluidR3_GM_sf2_file" && typeof _tone_0060_FluidR3_GM_sf2_file !== "undefined") return _tone_0060_FluidR3_GM_sf2_file;
      if(varName === "_tone_0160_FluidR3_GM_sf2_file" && typeof _tone_0160_FluidR3_GM_sf2_file !== "undefined") return _tone_0160_FluidR3_GM_sf2_file;
      if(varName === "_tone_0880_FluidR3_GM_sf2_file" && typeof _tone_0880_FluidR3_GM_sf2_file !== "undefined") return _tone_0880_FluidR3_GM_sf2_file;
    }catch(_){}
    return null;
  }

  function profileFor(timbreId){
    return BANK_MAP[timbreId] || null;
  }

  function hasSample(timbreId){
    const prof = profileFor(timbreId);
    if(!prof) return false;
    const raw = lookupRawBank(prof.varName);
    return !!(raw && Array.isArray(raw.zones) && raw.zones.length > 0);
  }

  function base64ToArrayBuffer(b64){
    if(typeof b64 !== "string" || !b64.length) return null;
    try{
      if(typeof atob === "function"){
        const bin = atob(b64);
        const len = bin.length;
        const bytes = new Uint8Array(len);
        for(let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        return bytes.buffer;
      }
      if(typeof Buffer !== "undefined"){
        const buf = Buffer.from(b64, "base64");
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      }
    }catch(_){}
    return null;
  }

  function decodeBufferCompat(ctx, arrayBuf){
    if(!ctx || typeof ctx.decodeAudioData !== "function" || !arrayBuf) {
      return Promise.resolve(null);
    }
    return new Promise(resolve => {
      let settled = false;
      const done = buf => {
        if(!settled){ settled = true; resolve(buf || null); }
      };
      try{
        const p = ctx.decodeAudioData(arrayBuf.slice(0), done, () => done(null));
        if(p && typeof p.then === "function"){
          p.then(done, () => done(null));
        }
      }catch(_){
        done(null);
      }
    });
  }

  function ensureLoaded(ctx, timbreId){
    const prof = profileFor(timbreId);
    if(!ctx || !prof || typeof ctx.createBufferSource !== "function") {
      return Promise.resolve(false);
    }
    const raw = lookupRawBank(prof.varName);
    if(!raw || !Array.isArray(raw.zones) || !raw.zones.length){
      return Promise.resolve(false);
    }
    const map = getCtxMap(ctx);
    if(!map) return Promise.resolve(false);

    let entry = map.get(prof.varName);
    if(entry){
      if(entry.ready) return Promise.resolve(true);
      if(entry.promise) return entry.promise;
    }

    const decodedZones = raw.zones.map(z => ({
      meta: z,
      buffer: z.buffer || null,
    }));

    entry = {
      varName: prof.varName,
      zones: decodedZones,
      ready: false,
      promise: null,
    };

    const tasks = decodedZones.map(item => {
      if(item.buffer) return Promise.resolve(true);
      if(!item.meta || !item.meta.file) return Promise.resolve(false);
      const ab = base64ToArrayBuffer(item.meta.file);
      if(!ab) return Promise.resolve(false);
      return decodeBufferCompat(ctx, ab).then(buf => {
        if(buf) item.buffer = buf;
        return !!buf;
      });
    });

    entry.promise = Promise.all(tasks).then(results => {
      const okCount = results.filter(Boolean).length;
      entry.ready = okCount > 0;
      return entry.ready;
    }, () => {
      entry.ready = false;
      return false;
    });

    map.set(prof.varName, entry);
    return entry.promise;
  }

  function zoneOrigMidi(meta){
    const rawOrig = isFinite(Number(meta.originalPitch)) ? Number(meta.originalPitch) : 6000;
    return rawOrig > 127 ? (rawOrig / 100) : rawOrig;
  }

  function findZoneEntry(ctx, timbreId, midi){
    const prof = profileFor(timbreId);
    if(!ctx || !prof) return null;
    const map = getCtxMap(ctx);
    if(!map) return null;
    const entry = map.get(prof.varName);
    if(!entry || !entry.zones || !entry.zones.length) return null;

    let bestHit = null;
    let bestHitSpan = Infinity;
    let bestHitPitchDist = Infinity;

    let bestFallback = null;
    let bestFallbackDist = Infinity;
    let bestFallbackPitchDist = Infinity;

    for(const item of entry.zones){
      if(!item.buffer || !item.meta) continue;
      const lo = isFinite(Number(item.meta.keyRangeLow)) ? Number(item.meta.keyRangeLow) : 0;
      const hi = isFinite(Number(item.meta.keyRangeHigh)) ? Number(item.meta.keyRangeHigh) : 127;
      const pitchDist = Math.abs(zoneOrigMidi(item.meta) - midi);
      if(midi >= lo && midi <= hi){
        const span = hi - lo;
        if(span < bestHitSpan || (span === bestHitSpan && pitchDist < bestHitPitchDist)){
          bestHit = item;
          bestHitSpan = span;
          bestHitPitchDist = pitchDist;
        }
        continue;
      }
      const dist = midi < lo ? (lo - midi) : (midi - hi);
      if(dist < bestFallbackDist || (dist === bestFallbackDist && pitchDist < bestFallbackPitchDist)){
        bestFallback = item;
        bestFallbackDist = dist;
        bestFallbackPitchDist = pitchDist;
      }
    }
    return bestHit || bestFallback;
  }

  function computeBaseRate(meta, targetFreq){
    const rawOrig = isFinite(Number(meta.originalPitch)) ? Number(meta.originalPitch) : 6000;
    const origCents = rawOrig > 127 ? rawOrig : rawOrig * 100;
    const coarse = isFinite(Number(meta.coarseTune)) ? Number(meta.coarseTune) : 0;
    const fine = isFinite(Number(meta.fineTune)) ? Number(meta.fineTune) : 0;
    const baseMidi = (origCents - coarse * 100 - fine) / 100;
    const baseFreq = 440 * Math.pow(2, (baseMidi - 69) / 12);
    const rate = targetFreq / baseFreq;
    return Math.max(0.125, Math.min(8, isFinite(rate) && rate > 0 ? rate : 1));
  }

  function applyZoneLoop(src, meta, buffer, prof){
    if(!prof.loopEnabled || !meta) return;
    const lsRaw = Number(meta.loopStart);
    const leRaw = Number(meta.loopEnd);
    if(!isFinite(lsRaw) || !isFinite(leRaw) || leRaw <= lsRaw) return;
    const sr = (isFinite(Number(meta.sampleRate)) && Number(meta.sampleRate) > 0)
      ? Number(meta.sampleRate)
      : (buffer.sampleRate || 44100);
    const ls = lsRaw / sr;
    const le = leRaw / sr;
    const dur = isFinite(buffer.duration) && buffer.duration > 0
      ? buffer.duration
      : (buffer.length && buffer.sampleRate ? buffer.length / buffer.sampleRate : 0);
    // 兼容 0880 等短单周期波表循环（1.1..4.5ms），有效循环窗下限 0.5ms
    if(dur > 0.004 && ls >= 0 && ls < dur - 0.001 && le > ls + 0.0005){
      src.loop = true;
      src.loopStart = ls;
      src.loopEnd = Math.min(le, dur - 0.0002);
    }
  }

  function createSampleFilter(ctx, prof, f, safeVel, t, k){
    const filt = ctx.createBiquadFilter();
    filt.type = "lowpass";
    const baseCut = prof.cutoff + f * 0.9;
    const velFactor = prof.velBright
      ? (0.42 + 0.58 * Math.pow(Math.min(1, safeVel), 0.85)) * (1 + prof.velBright * Math.max(0, safeVel - 0.5))
      : 1;
    const startCut = Math.min(18000, Math.max(420, baseCut * velFactor));
    filt.frequency.value = startCut;
    if(prof.filterDecay && typeof filt.frequency.setValueAtTime === "function" && typeof filt.frequency.exponentialRampToValueAtTime === "function"){
      const endCut = Math.max(480, startCut * 0.62);
      filt.frequency.setValueAtTime(startCut, t);
      filt.frequency.exponentialRampToValueAtTime(endCut, t + Math.max(0.12, prof.filterDecay * k));
    }
    return filt;
  }

  function playSampleTone(ctx, dest, opts){
    if(!ctx || !dest || !opts || typeof ctx.createBufferSource !== "function") return false;
    const prof = profileFor(opts.timbre);
    if(!prof || !hasSample(opts.timbre)) return false;

    const midi = Math.round(Number(opts.midi));
    const item = findZoneEntry(ctx, opts.timbre, midi);
    if(!item || !item.buffer){
      // 尚未解码完成：后台启动解码并立即返回 false 供波表引擎无缝兜底
      ensureLoaded(ctx, opts.timbre);
      return false;
    }

    const now = ctx.currentTime;
    const t = isFinite(opts.start) ? opts.start : (now + 0.01);
    const len = Math.max(0.14, isFinite(opts.dur) ? opts.dur : 0.4);
    const safeVel = isFinite(opts.vel) ? Math.max(0, opts.vel) : 0.9;
    const pScale = (isFinite(opts.polyScale) && opts.polyScale > 0) ? opts.polyScale : 1;
    const targetFreq = isFinite(opts.freq) && opts.freq > 0 ? opts.freq : (440 * Math.pow(2, (midi - 69) / 12));
    const bend = isFinite(opts.pitchBend) ? opts.pitchBend : 0;
    const k = Math.max(0.4, Math.min(1.6, 440 / targetFreq));

    const src = ctx.createBufferSource();
    src.buffer = item.buffer;
    const baseRate = computeBaseRate(item.meta, targetFreq);
    src._baseRate = baseRate;
    const rate = Math.max(0.125, Math.min(8, baseRate * (bend ? Math.pow(2, bend / 12) : 1)));
    if(src.playbackRate) src.playbackRate.value = rate;
    applyZoneLoop(src, item.meta, item.buffer, prof);

    const filt = createSampleFilter(ctx, prof, targetFreq, safeVel, t, k);
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setValueAtTime(0, now);
    if(t > now) g.gain.setValueAtTime(0, t);

    src.connect(filt);
    filt.connect(g);
    g.connect(dest);

    const peak = Math.max(0.0002, prof.gain * safeVel * pScale);
    const att = Math.max(0.005, Math.min(isFinite(opts.attackSec) ? opts.attackSec : 0.015, len * 0.85));
    const attEnd = t + att;
    const gateEnd = t + len;
    const sustainEnd = Math.max(attEnd + 0.005, gateEnd);
    const rel = Math.max(0.06, isFinite(opts.releaseSec) ? opts.releaseSec : 0.32);
    const relEnd = sustainEnd + rel;
    const zeroEnd = relEnd + ZERO_TAIL_SEC;
    const stopAt = zeroEnd + STOP_GUARD_SEC;
    const holdVal = Math.max(0.0002, peak * (prof.holdRatio || 0.96));

    g.gain.linearRampToValueAtTime(peak, attEnd);
    if(sustainEnd > attEnd){
      g.gain.exponentialRampToValueAtTime(holdVal, sustainEnd);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, relEnd);
    g.gain.linearRampToValueAtTime(0, zeroEnd);

    const voice = {
      midi: midi,
      isSample: true,
      g: g,
      oscs: [src],
      ogs: [],
      filt: filt,
      extraSources: null,
      extraNodes: null,
      start: t,
      gateEnd: gateEnd,
      relEnd: relEnd,
      zeroEnd: zeroEnd,
      stopAt: stopAt,
      end: stopAt + 0.02,
      stopScheduled: false,
      cleaned: false,
    };

    src.start(t, 0);
    src.stop(stopAt);
    return voice;
  }

  function playSampleLive(ctx, dest, opts){
    if(!ctx || !dest || !opts || typeof ctx.createBufferSource !== "function") return false;
    const prof = profileFor(opts.timbre);
    if(!prof || !hasSample(opts.timbre)) return false;

    const midi = Math.round(Number(opts.midi));
    const item = findZoneEntry(ctx, opts.timbre, midi);
    if(!item || !item.buffer){
      ensureLoaded(ctx, opts.timbre);
      return false;
    }

    const now = ctx.currentTime;
    const t = isFinite(opts.start) ? opts.start : (now + 0.004);
    const safeVel = isFinite(opts.vel) ? Math.max(0, opts.vel) : 0.85;
    const pScale = (isFinite(opts.polyScale) && opts.polyScale > 0) ? opts.polyScale : 1;
    const targetFreq = isFinite(opts.freq) && opts.freq > 0 ? opts.freq : (440 * Math.pow(2, (midi - 69) / 12));
    const bend = isFinite(opts.pitchBend) ? opts.pitchBend : 0;
    const k = Math.max(0.4, Math.min(1.6, 440 / targetFreq));

    const src = ctx.createBufferSource();
    src.buffer = item.buffer;
    const baseRate = computeBaseRate(item.meta, targetFreq);
    src._baseRate = baseRate;
    const rate = Math.max(0.125, Math.min(8, baseRate * (bend ? Math.pow(2, bend / 12) : 1)));
    if(src.playbackRate) src.playbackRate.value = rate;
    applyZoneLoop(src, item.meta, item.buffer, prof);

    const filt = createSampleFilter(ctx, prof, targetFreq, safeVel, t, k);
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setValueAtTime(0, now);
    g.gain.setValueAtTime(0, t);

    src.connect(filt);
    filt.connect(g);
    g.connect(dest);

    const peak = Math.max(0.0002, prof.gain * safeVel * pScale);
    const att = Math.max(0.005, isFinite(opts.attackSec) ? opts.attackSec : 0.015);
    g.gain.linearRampToValueAtTime(peak, t + att);

    const voice = {
      midi: midi,
      isSample: true,
      timbreKey: opts.timbre,
      release: Math.max(0.06, isFinite(opts.releaseSec) ? opts.releaseSec : 0.32),
      velocity: safeVel,
      g: g,
      oscs: [src],
      ogs: [],
      filt: filt,
      extraSources: null,
      extraNodes: null,
      start: t,
      held: true,
      sustained: false,
      releasing: false,
      releaseEnd: 0,
      stopScheduled: false,
      cleaned: false,
    };

    src.start(t, 0);
    return voice;
  }

  return {
    BANK_MAP: BANK_MAP,
    hasSample: hasSample,
    ensureLoaded: ensureLoaded,
    playSampleTone: playSampleTone,
    playSampleLive: playSampleLive,
    computeBaseRate: computeBaseRate,
  };
})();
