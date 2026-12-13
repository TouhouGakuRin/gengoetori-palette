/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 0d. 线性工作室 SVG 图标库 & 可拖调数值控件 ---------- */

const ICONS = Object.freeze({
  play: '<polygon points="4.5 3 13 8 4.5 13 4.5 3"/>',
  pause: '<line x1="5.5" y1="3.5" x2="5.5" y2="12.5"/><line x1="10.5" y1="3.5" x2="10.5" y2="12.5"/>',
  stop: '<rect x="4" y="4" width="8" height="8" rx="1.2"/>',
  loop: '<polyline points="11.5 2.5 13.5 4.5 11.5 6.5"/><path d="M2.5 7.5V6a1.5 1.5 0 0 1 1.5-1.5h9.5"/><polyline points="4.5 13.5 2.5 11.5 4.5 9.5"/><path d="M13.5 8.5V10a1.5 1.5 0 0 1-1.5 1.5H2.5"/>',
  metronome: '<path d="M5.5 2.5h5L13 13.5H3L5.5 2.5z"/><line x1="8" y1="11.5" x2="12.5" y2="4.5"/><circle cx="10.5" cy="7.5" r="1"/>',
  piano: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><line x1="6" y1="3" x2="6" y2="13"/><line x1="10" y1="3" x2="10" y2="13"/><path d="M5 3v5h2V3M9 3v5h2V3" fill="currentColor" stroke="none"/>',
  guitar: '<rect x="2" y="4" width="12" height="8" rx="1.2"/><line x1="5" y1="4" x2="5" y2="12"/><line x1="8.5" y1="4" x2="8.5" y2="12"/><line x1="11.5" y1="4" x2="11.5" y2="12"/><line x1="2" y1="6.7" x2="14" y2="6.7"/><line x1="2" y1="9.3" x2="14" y2="9.3"/>',
  strip: '<rect x="2" y="4" width="12" height="8" rx="1.5"/><line x1="5" y1="4" x2="5" y2="12"/><line x1="8" y1="4" x2="8" y2="12"/><line x1="11" y1="4" x2="11" y2="12"/>',
  scale: '<line x1="2.5" y1="12.5" x2="5.5" y2="12.5"/><line x1="5.5" y1="9.5" x2="8.5" y2="9.5"/><line x1="8.5" y1="6.5" x2="11.5" y2="6.5"/><line x1="11.5" y1="3.5" x2="13.5" y2="3.5"/><circle cx="4" cy="12.5" r="0.9"/><circle cx="7" cy="9.5" r="0.9"/><circle cx="10" cy="6.5" r="0.9"/><circle cx="12.5" cy="3.5" r="0.9"/>',
  compare: '<rect x="2" y="3" width="5" height="10" rx="1"/><rect x="9" y="3" width="5" height="10" rx="1"/>',
  morph: '<circle cx="4.5" cy="8" r="2.2"/><rect x="9.5" y="5.8" width="4.4" height="4.4" rx="0.8"/><path d="M6.5 4.2a4.5 4.5 0 0 1 3 0"/><path d="M9.5 11.8a4.5 4.5 0 0 1-3 0"/>',
  map: '<circle cx="4" cy="11.5" r="1.8"/><circle cx="8" cy="4.2" r="1.8"/><circle cx="12.2" cy="10.8" r="1.8"/><line x1="5.1" y1="9.9" x2="7.1" y2="5.8"/><line x1="9.1" y1="5.8" x2="11.2" y2="9.2"/><line x1="5.8" y1="11.3" x2="10.4" y2="11"/>',
  quiz: '<circle cx="8" cy="8" r="6"/><path d="M6.2 6.2a1.9 1.9 0 0 1 3.5 1c0 1.2-1.7 1.4-1.7 2.4"/><line x1="8" y1="11.8" x2="8.01" y2="11.8"/>',
  stage: '<path d="M2.5 11.5h11"/><path d="M4 11.5V6.5a4 4 0 0 1 8 0v5"/><line x1="8" y1="2.5" x2="8" y2="4.5"/><line x1="5.5" y1="8.5" x2="10.5" y2="8.5"/>',
  deck: '<rect x="2" y="3.5" width="3.5" height="9" rx="0.9"/><rect x="6.25" y="3.5" width="3.5" height="9" rx="0.9"/><rect x="10.5" y="3.5" width="3.5" height="9" rx="0.9"/>',
  midi: '<circle cx="8" cy="8" r="6"/><circle cx="5" cy="8.5" r="0.6" fill="currentColor"/><circle cx="6.2" cy="10.5" r="0.6" fill="currentColor"/><circle cx="8" cy="11.2" r="0.6" fill="currentColor"/><circle cx="9.8" cy="10.5" r="0.6" fill="currentColor"/><circle cx="11" cy="8.5" r="0.6" fill="currentColor"/>',
  export: '<path d="M8 2.5v7.5"/><polyline points="5 5.5 8 2.5 11 5.5"/><path d="M3 10.5v2a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-2"/>',
  settings: '<circle cx="8" cy="8" r="2.2"/><path d="M8 2.2v1.4M8 12.4v1.4M2.2 8h1.4M12.4 8h1.4M3.9 3.9l1 1M11.1 11.1l1 1M12.1 3.9l-1 1M4.9 11.1l-1 1"/>',
  sun: '<circle cx="8" cy="8" r="2.8"/><line x1="8" y1="1.8" x2="8" y2="3.2"/><line x1="8" y1="12.8" x2="8" y2="14.2"/><line x1="1.8" y1="8" x2="3.2" y2="8"/><line x1="12.8" y1="8" x2="14.2" y2="8"/><line x1="3.6" y1="3.6" x2="4.6" y2="4.6"/><line x1="11.4" y1="11.4" x2="12.4" y2="12.4"/><line x1="12.4" y1="3.6" x2="11.4" y2="4.6"/><line x1="4.6" y1="11.4" x2="3.6" y2="12.4"/>',
  moon: '<path d="M12.8 9.8A5.2 5.2 0 1 1 6.2 3.2a4.2 4.2 0 0 0 6.6 6.6z"/>',
  plus: '<line x1="8" y1="3" x2="8" y2="13"/><line x1="3" y1="8" x2="13" y2="8"/>',
  close: '<line x1="4" y1="4" x2="12" y2="12"/><line x1="12" y1="4" x2="4" y2="12"/>',
  trash: '<polyline points="3 4.5 13 4.5"/><path d="M5.5 4.5V3.2A.7.7 0 0 1 6.2 2.5h3.6a.7.7 0 0 1 .7.7v1.3"/><path d="M4.2 4.5l.6 8.3a1 1 0 0 0 1 .9h4.4a1 1 0 0 0 1-.9l.6-8.3"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.3"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
  unlock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.3"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.6-1.3"/>',
  fix: '<path d="M10.5 2.8a3.2 3.2 0 0 0-3.9 4.5L3 10.9a1.4 1.4 0 1 0 2 2l3.6-3.6a3.2 3.2 0 0 0 4.5-3.9l-1.7 1.7-1.7-1.7 1.7-1.7z"/>',
  up: '<polyline points="4 10 8 6 12 10"/>',
  down: '<polyline points="4 6 8 10 12 6"/>',
  volume: '<polygon points="2.5 6.2 5.5 6.2 9 3.5 9 12.5 5.5 9.8 2.5 9.8"/><path d="M11.2 5.8a3.2 3.2 0 0 1 0 4.4"/><path d="M13 4a5.6 5.6 0 0 1 0 8"/>',
  "volume-mute": '<polygon points="2.5 6.2 5.5 6.2 9 3.5 9 12.5 5.5 9.8 2.5 9.8"/><line x1="11.2" y1="6.2" x2="14.2" y2="9.8"/><line x1="14.2" y1="6.2" x2="11.2" y2="9.8"/>',
  pin: '<path d="M5.5 3h5l-.8 3.6 1.8 1.9v1H4.5v-1l1.8-1.9L5.5 3z"/><line x1="8" y1="9.5" x2="8" y2="14"/>',
  keyboard: '<rect x="1.8" y="4" width="12.4" height="8" rx="1.4"/><line x1="4.5" y1="6.8" x2="5.5" y2="6.8"/><line x1="7.5" y1="6.8" x2="8.5" y2="6.8"/><line x1="10.5" y1="6.8" x2="11.5" y2="6.8"/><line x1="5" y1="9.6" x2="11" y2="9.6"/>',
  link: '<path d="M6.8 9.2a2.8 2.8 0 0 0 4 0l1.8-1.8a2.8 2.8 0 0 0-4-4L7.7 4.3"/><path d="M9.2 6.8a2.8 2.8 0 0 0-4 0L3.4 8.6a2.8 2.8 0 0 0 4 4l.9-.9"/>',
  backup: '<path d="M8 10.5V3"/><polyline points="5 7.5 8 10.5 11 7.5"/><path d="M3 10.5v2a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-2"/>',
  info: '<circle cx="8" cy="8" r="6"/><line x1="8" y1="7.4" x2="8" y2="11.2"/><line x1="8" y1="5" x2="8.01" y2="5"/>',
  search: '<circle cx="7.2" cy="7.2" r="4.4"/><line x1="10.5" y1="10.5" x2="13.8" y2="13.8"/>',
  check: '<polyline points="3.2 8.4 6.5 11.6 12.8 4.8"/>',
  warning: '<path d="M8 2.5L13.8 12.8a.8.8 0 0 1-.7 1.2H2.9a.8.8 0 0 1-.7-1.2L8 2.5z"/><line x1="8" y1="6.4" x2="8" y2="9.6"/><line x1="8" y1="11.6" x2="8.01" y2="11.6"/>',
  "chevron-right": '<polyline points="6 4 10 8 6 12"/>',
  capture: '<path d="M3 6V3.8a.8.8 0 0 1 .8-.8H6M10 3h2.2a.8.8 0 0 1 .8.8V6M13 10v2.2a.8.8 0 0 1-.8.8H10M6 13H3.8a.8.8 0 0 1-.8-.8V10"/><circle cx="8" cy="8" r="1.4"/>',
  sliders: '<line x1="2.5" y1="4.5" x2="13.5" y2="4.5"/><circle cx="5.5" cy="4.5" r="1.2" fill="var(--panel, #171a22)"/><line x1="2.5" y1="8" x2="13.5" y2="8"/><circle cx="10.5" cy="8" r="1.2" fill="var(--panel, #171a22)"/><line x1="2.5" y1="11.5" x2="13.5" y2="11.5"/><circle cx="7" cy="11.5" r="1.2" fill="var(--panel, #171a22)"/>',
});

function _escapeAttr(s){
  if(typeof escapeHtml === "function") return escapeHtml(s);
  return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}

function icon(name, cls){
  const body = ICONS[name];
  if(!body) return "";
  const extra = cls ? " " + _escapeAttr(String(cls).trim()) : "";
  return `<svg class="ico${extra}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/* ---------- chlora-ui 风格可拖调数值控件 ----------
 * 支持垂直（向上增、向下减）与水平（向右增、向左减）指针拖调：
 * - 3px 启动阈值：轻点仍是正常聚焦输入，不会误触拖动
 * - Shift 精细步进：优先用 fineStep，未指定则降低像素灵敏度 4x
 * - 双击恢复 defaultVal
 * - Escape 回滚编辑前值
 * - 自动夹取至 [min, max]，并应用 ns-resize 光标与 tabular-nums
 */
function _stepDecimals(step){
  if(!isFinite(step) || step <= 0) return 0;
  const s = String(step);
  if(s.indexOf("e-") >= 0) return parseInt(s.split("e-")[1], 10) || 0;
  const dot = s.indexOf(".");
  return dot >= 0 ? s.length - dot - 1 : 0;
}

function _dispatchSimpleEvent(el, type){
  if(!el || typeof el.dispatchEvent !== "function") return;
  try{
    if(typeof Event === "function"){
      el.dispatchEvent(new Event(type, { bubbles: true }));
      return;
    }
  }catch(_){}
  try{ el.dispatchEvent({ type: type, bubbles: true, target: el }); }catch(_){}
}

function bindScrubNumber(inputEl, opts){
  if(!inputEl) return null;
  const o = opts || {};
  const attrMin = inputEl.min !== undefined && inputEl.min !== "" ? Number(inputEl.min) : -Infinity;
  const attrMax = inputEl.max !== undefined && inputEl.max !== "" ? Number(inputEl.max) : Infinity;
  const attrStep = inputEl.step !== undefined && inputEl.step !== "" && inputEl.step !== "any" ? Number(inputEl.step) : 1;

  const min = o.min != null && isFinite(Number(o.min)) ? Number(o.min) : (isFinite(attrMin) ? attrMin : -Infinity);
  const max = o.max != null && isFinite(Number(o.max)) ? Number(o.max) : (isFinite(attrMax) ? attrMax : Infinity);
  const step = o.step != null && Number(o.step) > 0 ? Number(o.step) : (isFinite(attrStep) && attrStep > 0 ? attrStep : 1);
  const fineStep = o.fineStep != null && Number(o.fineStep) > 0 ? Number(o.fineStep) : null;
  const threshold = o.threshold != null && Number(o.threshold) >= 0 ? Number(o.threshold) : 3;
  const pxPerStep = o.pxPerStep != null && Number(o.pxPerStep) > 0 ? Number(o.pxPerStep) : 4;
  const axis = o.axis === "x" || o.axis === "y" ? o.axis : "both";
  const parsedInit = Number(inputEl.value);
  const defaultVal = o.defaultVal != null && isFinite(Number(o.defaultVal))
    ? Number(o.defaultVal)
    : (isFinite(parsedInit) ? parsedInit : (isFinite(min) ? min : 0));

  const clampVal = v => {
    let n = Number(v);
    if(!isFinite(n)) n = defaultVal;
    if(n < min) n = min;
    if(n > max) n = max;
    return n;
  };
  const roundToStep = (v, s) => {
    const dec = _stepDecimals(s);
    const factor = Math.pow(10, dec);
    const rounded = Math.round(v * factor) / factor;
    return Object.is(rounded, -0) ? 0 : rounded;
  };
  const formatVal = (v, s) => {
    const dec = _stepDecimals(s);
    return dec > 0 ? Number(v).toFixed(dec) : String(Math.round(v));
  };

  if(inputEl.style){
    inputEl.style.cursor = axis === "x" ? "ew-resize" : "ns-resize";
    inputEl.style.fontVariantNumeric = "tabular-nums";
  }
  if(inputEl.classList && typeof inputEl.classList.add === "function"){
    inputEl.classList.add("scrub-num");
  }

  let preEditVal = clampVal(inputEl.value);
  let dragging = false;
  let activePointer = false;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startVal = preEditVal;
  let lastVal = preEditVal;
  let activeStep = step;

  const hostTarget = (typeof window !== "undefined" && window && typeof window.addEventListener === "function")
    ? window
    : inputEl;

  function applyValue(next, usedStep, source, emitChange){
    const s = usedStep || step;
    const clamped = roundToStep(clampVal(next), s);
    const str = formatVal(clamped, s);
    const changed = clamped !== lastVal || String(inputEl.value) !== str;
    lastVal = clamped;
    inputEl.value = str;
    if(changed){
      _dispatchSimpleEvent(inputEl, "input");
      if(typeof o.onChange === "function") o.onChange(clamped, { source: source });
    }
    if(emitChange){
      _dispatchSimpleEvent(inputEl, "change");
      if(typeof o.onCommit === "function") o.onCommit(clamped, { source: source });
    }
    return clamped;
  }

  function onPointerMove(e){
    if(!activePointer) return;
    const cx = Number(e.clientX) || 0;
    const cy = Number(e.clientY) || 0;
    const dx = cx - startX;
    const dy = startY - cy; // 向上拖为增
    if(!dragging){
      if(Math.hypot(dx, dy) < threshold) return;
      dragging = true;
      if(inputEl.classList && typeof inputEl.classList.add === "function"){
        inputEl.classList.add("scrubbing");
      }
      if(pointerId != null && typeof inputEl.setPointerCapture === "function"){
        try{ inputEl.setPointerCapture(pointerId); }catch(_){}
      }
      if(typeof inputEl.blur === "function"){
        try{ inputEl.blur(); }catch(_){}
      }
    }
    if(typeof e.preventDefault === "function") e.preventDefault();
    const deltaPx = axis === "x" ? dx : (axis === "y" ? dy : (Math.abs(dy) >= Math.abs(dx) ? dy : dx));
    let usedStep = step;
    let pps = pxPerStep;
    if(e.shiftKey){
      if(fineStep != null) usedStep = fineStep;
      else pps = pxPerStep * 4;
    }
    activeStep = usedStep;
    const steps = Math.round(deltaPx / pps);
    const raw = startVal + steps * usedStep;
    applyValue(raw, usedStep, "scrub", false);
  }

  function endPointer(){
    if(!activePointer) return;
    activePointer = false;
    const wasDragging = dragging;
    dragging = false;
    hostTarget.removeEventListener("pointermove", onPointerMove);
    hostTarget.removeEventListener("pointerup", endPointer);
    hostTarget.removeEventListener("pointercancel", endPointer);
    if(inputEl.classList && typeof inputEl.classList.remove === "function"){
      inputEl.classList.remove("scrubbing");
    }
    if(pointerId != null && typeof inputEl.releasePointerCapture === "function"){
      try{ inputEl.releasePointerCapture(pointerId); }catch(_){}
    }
    pointerId = null;
    if(wasDragging){
      preEditVal = lastVal;
      _dispatchSimpleEvent(inputEl, "change");
      if(typeof o.onCommit === "function") o.onCommit(lastVal, { source: "scrub" });
    }
  }

  function onPointerDown(e){
    if(e.button != null && e.button !== 0) return;
    activePointer = true;
    dragging = false;
    pointerId = e.pointerId != null ? e.pointerId : null;
    startX = Number(e.clientX) || 0;
    startY = Number(e.clientY) || 0;
    startVal = clampVal(inputEl.value);
    preEditVal = startVal;
    lastVal = startVal;
    activeStep = step;
    hostTarget.addEventListener("pointermove", onPointerMove);
    hostTarget.addEventListener("pointerup", endPointer);
    hostTarget.addEventListener("pointercancel", endPointer);
  }

  function onDblClick(e){
    if(typeof e.preventDefault === "function") e.preventDefault();
    const v = applyValue(defaultVal, step, "reset", true);
    preEditVal = v;
  }

  function onFocus(){
    preEditVal = clampVal(inputEl.value);
    lastVal = preEditVal;
  }

  function onKeyDown(e){
    if(e.key === "Escape"){
      if(typeof e.preventDefault === "function") e.preventDefault();
      if(activePointer) endPointer();
      applyValue(preEditVal, activeStep, "escape", true);
      if(typeof inputEl.blur === "function"){
        try{ inputEl.blur(); }catch(_){}
      }
    }
  }

  function onBlurOrChange(){
    const raw = Number(inputEl.value);
    const target = isFinite(raw) ? raw : preEditVal;
    const precStep = (fineStep != null && _stepDecimals(fineStep) > _stepDecimals(activeStep))
      ? fineStep
      : activeStep;
    const clamped = roundToStep(clampVal(target), precStep);
    const str = _stepDecimals(precStep) > 0 && clamped % 1 !== 0
      ? formatVal(clamped, precStep)
      : formatVal(clamped, step);
    lastVal = clamped;
    preEditVal = clamped;
    if(String(inputEl.value) !== str) inputEl.value = str;
  }

  inputEl.addEventListener("pointerdown", onPointerDown);
  inputEl.addEventListener("dblclick", onDblClick);
  inputEl.addEventListener("focus", onFocus);
  inputEl.addEventListener("keydown", onKeyDown);
  inputEl.addEventListener("blur", onBlurOrChange);
  inputEl.addEventListener("change", onBlurOrChange);

  return {
    getValue(){ return clampVal(inputEl.value); },
    setValue(v, source){
      const res = applyValue(v, step, source || "api", true);
      preEditVal = res;
      return res;
    },
    reset(){
      const res = applyValue(defaultVal, step, "reset", true);
      preEditVal = res;
      return res;
    },
    destroy(){
      endPointer();
      inputEl.removeEventListener("pointerdown", onPointerDown);
      inputEl.removeEventListener("dblclick", onDblClick);
      inputEl.removeEventListener("focus", onFocus);
      inputEl.removeEventListener("keydown", onKeyDown);
      inputEl.removeEventListener("blur", onBlurOrChange);
      inputEl.removeEventListener("change", onBlurOrChange);
    },
  };
}
