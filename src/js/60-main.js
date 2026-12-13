/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 5. 启动：全局事件 + 四主题 + 星图路径 + WebMIDI 状态 + 初始化 ---------- */

/* 「播放和弦进行 / 星图路径」的高亮定时器要能撤销：播放中点了别的播放按钮 / 和弦卡，
   旧定时器不该继续改 state.chord 抢回选中态。 */
let progTimers = [];
function clearProgTimers(){
  progTimers.forEach(t => clearTimeout(t));
  progTimers = [];
}

const THEME_CYCLE = ["dark", "slate", "carbon", "light"];
const THEME_NAMES = { dark: "墨岩", slate: "青石", carbon: "炭黑", light: "暖纸" };

function syncThemeButton(theme){
  const btn = $("#btnTheme");
  if(!btn) return;
  const cur = theme || state.theme || "dark";
  const idx = THEME_CYCLE.indexOf(cur);
  const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
  const icoName = cur === "light" ? "moon" : "sun";
  const ico = typeof icon === "function" ? icon(icoName) : "";
  btn.innerHTML = `${ico} <span>${THEME_NAMES[cur] || cur}</span>`;
  btn.title = `当前主题：${THEME_NAMES[cur] || cur}（点击切至 ${THEME_NAMES[next] || next}）`;
  btn.setAttribute("aria-label", btn.title);
}

/* 卡片区标题随音阶音数变化（七声写「七个」，其余写「六个 / 八个 / 十二个」） */
function cardsTitleText(v){
  const m = activeMode(), n = m.pcs.length;
  const num = n === 7 ? "七个" : n + " 个";
  if(n === 5 && typeof state !== "undefined" && state.pentaChord === "quintal"){
    return `${num}五度叠置和弦 · 在五声纵合链上取相邻音`;
  }
  return v === "3" ? `${num}三和弦 · 在音阶内叠两次三度` : `${num}和弦 · 在音阶内叠三度`;
}

// 五度叠置时，三/七和弦的开关改叫「三音 / 四音」（它只管叠几个音）
function syncVoicingLabel(){
  const m = activeMode();
  const q = m.pcs.length === 5 && typeof state !== "undefined" && state.pentaChord === "quintal";
  document.querySelectorAll(".vseg button[data-v]").forEach(b => {
    b.textContent = q ? (b.dataset.v === "3" ? "三音" : "四音") : (b.dataset.v === "3" ? "三和弦" : "七和弦");
  });
}

/* 变体开关：三和弦 / 七和弦、排列、转位 */
function setVoicing(v){
  store.set("voicing", v);
  document.querySelectorAll(".vseg button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
  const ti = $("#cardsTitle");
  if(ti) ti.textContent = cardsTitleText(v);
  syncVoicingUI();
  renderAll();
}

// 排列 / 转位按钮状态 + 可用转位数（三和弦只有一转、二转）
function syncVoicingUI(){
  const n = chordDegrees(state.chord || 0).length;
  state.inv = Math.min(Math.max(state.inv || 0, 0), n - 1);
  document.querySelectorAll("#segSpread button").forEach(b =>
    b.classList.toggle("on", b.dataset.spread === state.spread));
  document.querySelectorAll("#segInv button").forEach(b => {
    const i = +b.dataset.inv;
    b.disabled = i > n - 1;
    b.classList.toggle("on", i === state.inv);
  });
}

function setSpread(v){
  store.set("spread", v);
  syncVoicingUI();
  if(typeof renderStaff === "function") renderStaff();
  if(typeof renderChordStaff === "function") renderChordStaff();
  playDegree(activeMode(), state.chord || 0, tonicObj(), { voiced: true, dur: 0.9 });
}

function setInv(v){
  const n = chordDegrees(state.chord || 0).length;
  store.set("inv", Math.min(Math.max(+v || 0, 0), n - 1));
  syncVoicingUI();
  if(typeof renderStaff === "function") renderStaff();
  if(typeof renderChordStaff === "function") renderChordStaff();
  playDegree(activeMode(), state.chord || 0, tonicObj(), { voiced: true });
}

/* 顶部主音条的点击在 45-ui-tonic.js，其余事件集中在这里 */

// 中国五声的内部选项：七声预设 / 旋宫 / 偏音（按钮是现生成的，用事件委托）
document.addEventListener("click", (e) => {
  const b = e.target.closest("#pentaOpts button");
  if(!b) return;
  if(b.dataset.preset !== undefined){
    const pid = b.dataset.preset;
    if(pid === "pure"){
      store.set("b4", 0);
      store.set("b7", 0);
    } else if(typeof PENTA_PRESETS !== "undefined" && Array.isArray(PENTA_PRESETS)){
      const hit = PENTA_PRESETS.find(p => p.id === pid);
      if(hit){
        store.set("b4", hit.b4);
        store.set("b7", hit.b7);
      }
    }
    renderAll();
    return;
  }
  if(b.dataset.pen !== undefined){ switchMode(b.dataset.pen); return; }
  if(b.dataset.model !== undefined) store.set("pentaChord", b.dataset.model);
  else if(b.dataset.b4 !== undefined) store.set("b4", +b.dataset.b4);
  else if(b.dataset.b7 !== undefined) store.set("b7", +b.dataset.b7);
  else return;
  renderAll();
});

const _searchEl = $("#search") || $("#q");
if(_searchEl) _searchEl.oninput = () => renderAll();
const _sortEl = $("#sortSel");
if(_sortEl) _sortEl.onchange = () => renderAll();
const _segSpread = $("#segSpread");
if(_segSpread) _segSpread.onclick = e => { const b = e.target.closest("button"); if(b) setSpread(b.dataset.spread); };
const _segInv = $("#segInv");
if(_segInv) _segInv.onclick = e => { const b = e.target.closest("button"); if(b && !b.disabled) setInv(b.dataset.inv); };
const _selA = $("#selA");
if(_selA) _selA.onchange = e => switchMode(e.target.value);
const _selB = $("#selB");
if(_selB) _selB.onchange = e => { store.set("B", e.target.value); renderAll(); };

/* 播放音阶：走一遍 plan，再把同一份计划交给谱面做同步高亮 */
function playScaleMarked(){
  clearProgTimers();
  const m = activeMode(), t = tonicObj();
  const o = withTune({ arp: $("#arp") ? $("#arp").checked : false });
  const plan = planScale(m, t, o);
  playEvents(plan, o.a4);
  if(typeof staffView !== "undefined" && staffView === "scale" && typeof markPlan === "function") markPlan(plan);
}

const _btnScale = $("#btnScale");
if(_btnScale) _btnScale.onclick = playScaleMarked;

const _btnTonic = $("#btnTonic");
if(_btnTonic) _btnTonic.onclick = () => {
  clearProgTimers();
  const m = activeMode(), t = tonicObj();
  state.chord = 0;
  state.chordEx = null;
  document.querySelectorAll(".bch.on").forEach(b => b.classList.remove("on"));
  const cardsBox = $("#cards");
  if(cardsBox) cardsBox.querySelectorAll(".card").forEach(x => x.classList.toggle("sel", +x.dataset.i === 0));
  if(typeof renderChordStaff === "function") renderChordStaff();
  playDegree(m, 0, t, { arp: $("#arp") ? $("#arp").checked : false, dur: 1.0, voiced: true });
};

const _btnProg = $("#btnProg");
if(_btnProg) _btnProg.onclick = () => {
  clearProgTimers();
  const m = activeMode(), t = tonicObj();
  state.chordEx = null;
  document.querySelectorAll(".bch.on").forEach(b => b.classList.remove("on"));
  audio();
  const o = withTune({ arp: $("#arp") ? $("#arp").checked : false });
  let plan = [];
  for(let i = 0; i < m.pcs.length; i++){
    plan = plan.concat(planDegree(m, i, t, Object.assign({}, o, {
      when: i * 0.62, dur: 0.4, vel: 0.85, voiced: true })));
  }
  playEvents(plan, o.a4);
  for(let i = 0; i < m.pcs.length; i++){
    progTimers.push(setTimeout(() => {
      if(i >= activeMode().pcs.length) return;
      state.chord = i;
      state.chordEx = null;
      const cardsBox = $("#cards");
      if(cardsBox) cardsBox.querySelectorAll(".card").forEach(x => x.classList.toggle("sel", +x.dataset.i === i));
      if(typeof renderChordStaff === "function") renderChordStaff();
    }, i * 620));
  }
};

const _btnAB = $("#btnAB");
if(_btnAB) _btnAB.onclick = () => {
  clearProgTimers();
  const a = (typeof compareModeA === "function" ? compareModeA() : byId(state.A));
  const b = byId(state.B), t = tonicObj();
  audio();
  const o = withTune({});
  playEvents(planDegree(a, 0, t, Object.assign({}, o, { dur: 0.9, vel: 0.9, voiced: true }))
    .concat(planDegree(b, 0, t, Object.assign({}, o, { when: 1.3, dur: 0.9, vel: 0.9, voiced: true }))), o.a4);
  const onlyA = a.pcs.filter(p => !b.pcs.includes(p));
  const onlyB = b.pcs.filter(p => !a.pcs.includes(p));
  const base = 48 + (o.oct || 0) * 12;
  let w = 2.7;
  onlyA.forEach((p, i) => { tone(base + t.pc + p, w + i * 0.16, 0.5, 1); });
  w += onlyA.length * 0.16 + 0.25;
  onlyB.forEach((p, i) => { tone(base + t.pc + p, w + i * 0.16, 0.5, 1); });
};

/* ---------- 四主题切换（dark -> slate -> carbon -> light） ---------- */
const _btnTheme = $("#btnTheme");
if(_btnTheme) _btnTheme.onclick = () => {
  const cur = document.documentElement.dataset.theme || state.theme || "dark";
  const idx = THEME_CYCLE.indexOf(cur);
  const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
  store.set("theme", next);
  if(typeof applySkin === "function") applySkin();
  syncThemeButton(next);
  if(typeof renderSettings === "function") renderSettings();
  if(typeof syncMap === "function") syncMap();
  if(typeof syncPianoStageTheme === "function") syncPianoStageTheme(next);
};

/* ---------- 进行台彻底隐藏 / 顶栏开关 / 右下角浮标召回 ---------- */
const _btnTopDock = $("#btnTopDock");
if(_btnTopDock) _btnTopDock.onclick = () => {
  if(typeof setDockHidden === "function") setDockHidden();
};
const _dockRecallFab = $("#dockRecallFab");
if(_dockRecallFab) _dockRecallFab.onclick = () => {
  if(typeof setDockHidden === "function") setDockHidden(false);
};

/* 主音切换时联动演奏台和声功能参照主音徽标 */
if(typeof store !== "undefined" && store && typeof store.subscribe === "function"){
  store.subscribe(k => {
    if(k === "tone" && typeof syncStageFuncControls === "function"){
      syncStageFuncControls();
    }
  });
}

/* ---------- 弹窗：数据说明 / 统一导出 ---------- */
const _btnDoc = $("#btnDoc");
if(_btnDoc) _btnDoc.onclick = () => { const d = $("#dlg"); if(d && d.showModal) d.showModal(); };
const _dlgClose = $("#dlgClose");
if(_dlgClose) _dlgClose.onclick = () => { const d = $("#dlg"); if(d && d.close) d.close(); };

const _btnExport = $("#btnExport");
if(_btnExport) _btnExport.onclick = () => {
  const d = $("#exportDlg");
  if(d && typeof d.showModal === "function") d.showModal();
};
const _expDlg = $("#exportDlg");
if(_expDlg){
  _expDlg.addEventListener("click", e => {
    if(e.target === _expDlg || e.target.closest("#exportDlgClose,[data-close='exportDlg']")){
      _expDlg.close();
    }
  });
}

/* ---------- 全局实时弹奏广播（驱动音阶键盘 + 五线谱同步高亮 + #instLivePill） ---------- */
let _mainLivePillTimer = 0;

function notifyGlobalLiveMidis(activeMidis, meta){
  const arr = Array.isArray(activeMidis)
    ? activeMidis.map(Number).filter(Number.isFinite)
    : (activeMidis && typeof activeMidis[Symbol.iterator] === "function"
        ? [...activeMidis].map(Number).filter(Number.isFinite)
        : []);

  const mount = $("#instMount");
  if(mount && typeof setInstrumentLiveMidis === "function"){
    try{ setInstrumentLiveMidis(mount, arr, meta || {}); }catch(_){}
  }

  if(typeof highlightStaffMidi === "function"){
    try{ highlightStaffMidi(arr, arr.length > 0); }catch(_){}
  }

  // 若 35-ui-instruments 未接管 #instLivePill，这里保底更新实时弹奏提示牌
  const pill = $("#instLivePill");
  if(pill && typeof setInstrumentLiveMidis !== "function"){
    clearTimeout(_mainLivePillTimer);
    if(arr.length){
      const sorted = arr.slice().sort((a, b) => a - b);
      if(sorted.length === 1){
        pill.textContent = `正在发声：${typeof midiName === "function" ? midiName(sorted[0]) : sorted[0]}`;
      } else if(typeof identifyChord === "function"){
        const preferFlat = (typeof state !== "undefined" && state && state.accPref) ? state.accPref !== "sharp" : true;
        const ch = identifyChord(sorted, typeof tonicObj === "function" ? tonicObj().pc : 0, { flat: preferFlat });
        pill.textContent = ch ? `实时和弦：${ch.symbol}` : `正在发声：${sorted.length} 音`;
      }
      pill.classList.add("is-live");
    } else {
      _mainLivePillTimer = setTimeout(() => {
        pill.classList.remove("is-live");
      }, 900);
    }
  }
}
if(typeof window !== "undefined") window.onGlobalLiveMidisChanged = notifyGlobalLiveMidis;

/* ---------- 顶栏全局音量条（与设置弹窗 / 演奏台三处联动） ---------- */
function _setGlobalVolume(vol, muted){
  if(typeof applyMasterVolume === "function"){
    applyMasterVolume(vol, muted);
    return;
  }
  const v = Math.max(0, Math.min(150, Math.round(Number(vol) || 0)));
  const m = !!muted;
  store.set("volume", v);
  store.set("muted", m);
  if(typeof setMasterVolume === "function") setMasterVolume(v);
  if(typeof setMuted === "function") setMuted(m);
  const sl = $("#masterVol"), lb = $("#masterVolVal"), bm = $("#btnMute");
  if(sl && document.activeElement !== sl) sl.value = String(v);
  if(lb) lb.textContent = m ? "静音" : `${v}%`;
  if(bm){
    bm.classList.toggle("is-muted", m);
    bm.setAttribute("aria-pressed", m ? "true" : "false");
    if(typeof icon === "function") bm.innerHTML = icon(m || v === 0 ? "volume-mute" : "volume");
  }
}

(function bindTopVolume(){
  const btnMute = $("#btnMute");
  const slider = $("#masterVol");
  if(btnMute){
    btnMute.onclick = () => _setGlobalVolume(state.volume != null ? state.volume : 100, !state.muted);
  }
  if(slider){
    slider.addEventListener("input", () => {
      const v = Math.max(0, Math.min(150, Math.round(+slider.value || 0)));
      _setGlobalVolume(v, v === 0);
    });
    slider.addEventListener("wheel", e => {
      e.preventDefault();
      const cur = state.volume != null ? state.volume : 100;
      const step = e.deltaY < 0 ? 5 : -5;
      const next = Math.max(0, Math.min(150, cur + step));
      _setGlobalVolume(next, next === 0);
    }, { passive: false });
    slider.addEventListener("dblclick", () => _setGlobalVolume(100, false));
  }
})();

/* ---------- WebMIDI 顶栏状态灯、自动初始化与全局常驻 MIDI 监听 ---------- */
const globalMidiHeld = new Set();
const globalMidiSustained = new Set();
let globalMidiSustain = false;
let _midiPulseTimer = 0;

function _flashMidiDot(){
  const dot = $("#midiDot");
  if(!dot) return;
  dot.classList.add("pulse");
  clearTimeout(_midiPulseTimer);
  _midiPulseTimer = setTimeout(() => { dot.classList.remove("pulse"); }, 180);
}

function _broadcastGlobalMidi(){
  const active = new Set([...globalMidiHeld, ...globalMidiSustained]);
  notifyGlobalLiveMidis([...active], { source: "midi" });
}

function syncMidiStatusUI(snap){
  const btn = $("#btnMidiStatus");
  const dot = $("#midiDot");
  if(!btn && !dot) return;
  const s = snap || (typeof WebMidiBridge !== "undefined" && WebMidiBridge.getState ? WebMidiBridge.getState() : null);
  let stateCls = "idle";
  let title = "WebMIDI：点击进入演奏台配置硬件设备";
  if(!s || !s.supported){
    stateCls = "off";
    title = "当前环境不支持 WebMIDI（可在演奏台使用电脑键盘与鼠标）";
  } else if(s.error){
    stateCls = "err";
    title = `WebMIDI 未就绪：${s.error}`;
  } else if(s.hasInput || s.hasOutput){
    stateCls = "active";
    title = `WebMIDI 已连接（输入 ${s.inputs.length} · 输出 ${s.outputs.length}）`;
  } else if(s.ready){
    stateCls = "ready";
    title = `WebMIDI 就绪（检测到 ${s.inputs.length} 输入 / ${s.outputs.length} 输出）`;
  }
  if(dot){
    dot.classList.toggle("connected", stateCls === "active" || stateCls === "ready");
    dot.classList.toggle("pulse", stateCls === "active");
    dot.classList.toggle("err", stateCls === "err");
  }
  if(btn){
    btn.classList.toggle("on", stateCls === "active");
    btn.title = title;
    btn.setAttribute("aria-label", title);
  }
}

(function bindMidiStatus(){
  if(typeof WebMidiBridge !== "undefined" && WebMidiBridge){
    if(typeof WebMidiBridge.onStatus === "function"){
      WebMidiBridge.onStatus(snap => syncMidiStatusUI(snap));
    }
    if(typeof WebMidiBridge.onInput === "function"){
      WebMidiBridge.onInput(ev => {
        if(!ev) return;
        _flashMidiDot();
        // 全屏或底部常驻演奏台已激活时，让位给 47b-ui-piano-stage.js 单点发声防双响；
        // 让位前先主动清理此前由全局监听器保持的音符/踏板，防切换归属时卡音或残留高亮
        if(typeof isStageHandlingMidi === "function" && isStageHandlingMidi()){
          if(globalMidiHeld.size > 0 || globalMidiSustained.size > 0 || globalMidiSustain){
            if(typeof liveNoteOff === "function"){
              globalMidiHeld.forEach(m => liveNoteOff(m, { fromMidi: true }));
              globalMidiSustained.forEach(m => liveNoteOff(m, { fromMidi: true }));
            }
            if(globalMidiSustain && typeof setSustainPedal === "function"){
              setSustainPedal(false, { fromMidi: true });
            }
            if(typeof allLiveNotesOff === "function"){
              allLiveNotesOff(0.03, { fromMidi: true });
            }
            globalMidiHeld.clear();
            globalMidiSustained.clear();
            globalMidiSustain = false;
            _broadcastGlobalMidi();
          }
          return;
        }
        if(ev.type === "noteon"){
          globalMidiHeld.add(ev.midi);
          globalMidiSustained.delete(ev.midi);
          if(typeof liveNoteOn === "function") liveNoteOn(ev.midi, ev.velocity, { fromMidi: true });
          _broadcastGlobalMidi();
        } else if(ev.type === "noteoff"){
          globalMidiHeld.delete(ev.midi);
          if(globalMidiSustain) globalMidiSustained.add(ev.midi);
          if(typeof liveNoteOff === "function") liveNoteOff(ev.midi, { fromMidi: true });
          _broadcastGlobalMidi();
        } else if(ev.type === "sustain"){
          globalMidiSustain = !!ev.down;
          if(!globalMidiSustain) globalMidiSustained.clear();
          if(typeof setSustainPedal === "function") setSustainPedal(globalMidiSustain, { fromMidi: true });
          _broadcastGlobalMidi();
        } else if(ev.type === "allnotesoff"){
          globalMidiHeld.clear();
          globalMidiSustained.clear();
          globalMidiSustain = false;
          if(typeof allLiveNotesOff === "function") allLiveNotesOff(0.03, { fromMidi: true });
          _broadcastGlobalMidi();
        } else if(ev.type === "pitchbend"){
          if(typeof setPitchBend === "function") setPitchBend(ev.semitones);
        }
      });
    }
    syncMidiStatusUI(WebMidiBridge.getState());
  }
  const btn = $("#btnMidiStatus");
  if(btn){
    btn.onclick = () => {
      if(typeof WebMidiBridge !== "undefined" && WebMidiBridge && WebMidiBridge.isSupported && WebMidiBridge.isSupported()){
        const st = WebMidiBridge.getState();
        if(!st.ready && typeof WebMidiBridge.init === "function"){
          WebMidiBridge.init().then(syncMidiStatusUI);
        }
      }
      if(typeof showModule === "function") showModule("stage");
    };
  }
})();

/* ---------- 星图 3 维着色 + 最短演进路径导航与试听 ---------- */
let activeMapPath = [];

function updateMapPathBar(pathIds){
  activeMapPath = Array.isArray(pathIds) ? pathIds.slice() : [];
  if(typeof setMapPath === "function") setMapPath(activeMapPath);
  const bar = $("#mapPathBar");
  const txt = $("#mapPathTxt");
  if(!bar) return;
  if(activeMapPath.length < 2){
    bar.hidden = true;
    bar.classList.toggle("hidden", true);
    if(txt) txt.textContent = "";
    return;
  }
  bar.hidden = false;
  bar.classList.toggle("hidden", false);
  if(txt){
    const names = activeMapPath.map(id => {
      const m = byId(id);
      return m ? m.cn : id;
    });
    txt.textContent = `演进路径（${activeMapPath.length} 步）：${names.join(" → ")}`;
  }
}

function playMapPath(){
  if(!activeMapPath.length) return;
  clearProgTimers();
  const t = tonicObj();
  const o = withTune({});
  let plan = [];
  const stepDur = 1.65;
  activeMapPath.forEach((id, idx) => {
    const m = byId(id);
    if(!m) return;
    const startAt = idx * stepDur;
    const sc = planScale(m, t, Object.assign({}, o, { when: startAt, gap: 0.12, dur: 0.14 }));
    const last = sc[sc.length - 1];
    const chAt = last ? last.at + 0.16 : startAt + 1.0;
    const ch = planDegree(m, 0, t, Object.assign({}, o, { when: chAt, dur: 0.45, vel: 0.85, voiced: true }));
    plan = plan.concat(sc, ch);
    progTimers.push(setTimeout(() => {
      if(typeof switchMode === "function") switchMode(id);
    }, Math.round(startAt * 1000)));
  });
  if(plan.length) playEvents(plan, o.a4);
}

(function bindMapControls(){
  const seg = $("#segMapColor");
  if(seg){
    const syncColorBtns = mode => {
      seg.querySelectorAll("[data-mcol]").forEach(b => {
        const on = b.dataset.mcol === mode;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    };
    if(typeof getMapColorMode === "function") syncColorBtns(getMapColorMode());
    seg.addEventListener("click", e => {
      const b = e.target.closest("[data-mcol]");
      if(!b) return;
      const next = typeof setMapColorMode === "function" ? setMapColorMode(b.dataset.mcol) : b.dataset.mcol;
      syncColorBtns(next);
    });
  }

  const mapSvg = $("#map");
  if(mapSvg){
    // 捕获阶段监听星图节点点击：若点选远端节点（距离 > 2）或按住 Shift，自动计算并高亮最短半音演进路径
    mapSvg.addEventListener("click", e => {
      const g = e.target && e.target.closest ? e.target.closest(".node[data-id]") : null;
      if(!g) return;
      if(typeof mapState !== "undefined" && mapState && mapState.moved) return;
      const targetId = g.dataset.id;
      if(!targetId || targetId === state.A) return;
      const curM = byId(state.A), tgtM = byId(targetId);
      if(!curM || !tgtM || typeof findMapPath !== "function") return;
      const dist = distance(curM, tgtM).score;
      if(e.shiftKey || dist > 2){
        const path = findMapPath(state.A, targetId);
        if(path && path.length >= 2) updateMapPathBar(path);
        if(e.shiftKey){
          e.stopPropagation();
          return;
        }
      } else if(activeMapPath.length){
        updateMapPathBar([]);
      }
    }, true);
  }

  const btnPlay = $("#btnMapPathPlay");
  if(btnPlay){
    if(!btnPlay.querySelector("svg") && typeof icon === "function"){
      btnPlay.innerHTML = `${icon("play")} 顺次试听路径`;
    }
    btnPlay.onclick = playMapPath;
  }
  const btnClear = $("#btnMapPathClear");
  if(btnClear){
    btnClear.onclick = () => {
      clearProgTimers();
      updateMapPathBar([]);
    };
  }
})();

/* 模块切换：一次只显示一个模块，左栏音阶库不跟着消失 */
document.querySelectorAll("[data-mod]").forEach(b => {
  if(typeof moduleById === "function"){
    const m = moduleById(b.dataset.mod);
    if(m && m.hint) b.title = `${m.hint}（Alt+${moduleIndexOf(m.id) + 1}）`;
  }
  b.onclick = () => {
    if(typeof showModule === "function") showModule(b.dataset.mod);
    if(typeof libSetOpen === "function") libSetOpen(false);
  };
});

/* ---------- 听：持续主音 + 律制 ---------- */

const _btnDrone = $("#btnDrone");
if(_btnDrone) _btnDrone.onclick = () => {
  const on = !state.drone;
  store.set("drone", on);
  if(on) droneOn(tonicObj().pc, state.a4);
  else droneOff();
  renderAll();
};

document.querySelectorAll("[data-tuning]").forEach(b => {
  b.onclick = () => {
    store.set("tuning", b.dataset.tuning);
    setTuning(state.tuning, tonicObj().pc);
    renderAll();
    if(state.drone) droneOn(tonicObj().pc, state.a4);
  };
});

const _btnMorphReset = $("#btnMorphReset");
if(_btnMorphReset) _btnMorphReset.onclick = () => morphReset();
const _btnQuizNew = $("#btnQuizNew") || $("#btnQuizNext");
if(_btnQuizNew) _btnQuizNew.onclick = () => newQuiz();
const _btnQuizPlay = $("#btnQuizPlay");
if(_btnQuizPlay) _btnQuizPlay.onclick = () => playQuiz();

/* 键盘：空格试听当音阶，← → 换调式，Esc 关弹窗；钢琴演奏台激活时优先放行弹奏键与 Space */
document.addEventListener("keydown", e => {
  const openDlg = document.querySelector("dialog[open]");
  if(openDlg){
    if(e.key === "Escape") openDlg.close();
    return;
  }
  const tag = (e.target.tagName || "").toLowerCase();
  if(tag === "input" || tag === "select" || tag === "textarea") return;
  if(e.target.closest && e.target.closest("button,a,[role=button],[contenteditable=true]")) return;

  // Alt+1…6 直接切模块（与顶部按钮顺序一致）
  if(e.altKey && /^[1-9]$/.test(e.key) && typeof MODULES !== "undefined"){
    const m = MODULES[Number(e.key) - 1];
    if(m){ e.preventDefault(); showModule(m.id); return; }
  }

  if(e.key === "Escape"){
    if(typeof libSetOpen === "function") libSetOpen(false);
    return;
  }

  // 钢琴演奏台激活时，把 Space（延音踏板）与 QWERTY 弹奏键完全交由演奏台处理
  if(typeof isPianoStageActive === "function" && isPianoStageActive()){
    return;
  }

  if(e.code === "Space"){ e.preventDefault(); playScaleMarked(); return; }
  if((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey){
    const i = MODES.findIndex(m => m.id === state.A);
    if(i < 0) return;
    const n = (i + (e.key === "ArrowRight" ? 1 : -1) + MODES.length) % MODES.length;
    switchMode(MODES[n].id);
  }
});

/* 启动 */
(function init(){
  // 升级前的老数据没有 mlab-tone：进行台里记下的主音是唯一线索
  let hadTone = false;
  try{ hadTone = localStorage.getItem("mlab-tone") !== null; }catch(_){}
  store.load();
  if(typeof loadDeck === "function") loadDeck();
  if(!hadTone && typeof deck !== "undefined" && deck && deck.savedTone != null && deck.slots && deck.slots.some(Boolean)){
    state.tone = deck.savedTone;
    setTimeout(() => {
      if(typeof toast === "function"){
        const t = TONICS[deck.savedTone];
        toast(`已按进行台保存时的主音打开：${noteName(t.li, t.acc)}`);
      }
    }, 700);
  }
  if(typeof applyHash === "function") applyHash();       // 链接里带了 #m=…&t=… 就先按链接来
  if(typeof applySkin === "function") applySkin();       // 主题 + 主色
  syncThemeButton(state.theme);
  if(typeof bindSettings === "function") bindSettings();
  document.querySelectorAll(".vseg button").forEach(b => b.classList.toggle("on", b.dataset.v === state.voicing));
  syncVoicingUI();
  const ct = $("#cardsTitle");
  if(ct) ct.textContent = cardsTitleText(state.voicing);
  renderAll();
  if(typeof renderMap === "function") renderMap();
  if(typeof newQuiz === "function") newQuiz();

  // 窗口拉宽到双栏时，把还开着的抽屉收回去；进行台展开时按新宽度重折行
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    if(!window.matchMedia || !matchMedia("(max-width:980px)").matches){
      if(typeof libSetOpen === "function") libSetOpen(false);
    }
    const dock = document.getElementById("deckDock");
    const dockOpen = (dock && dock.classList.contains("is-expanded"))
      || (typeof currentModule !== "undefined" && currentModule === "deck");
    if(dockOpen && typeof renderDeckStaff === "function"){
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { try{ renderDeckStaff(); }catch(_){} }, 120);
    }
  }, { passive: true });

  // 回到上次停下的模块；第一次打开就是音阶页
  if(typeof showModule === "function") showModule(savedModule(), { quiet: true, noScroll: true });

  // 恢复全局音量 UI、进行台隐藏态与底部常驻演奏台状态
  _setGlobalVolume(state.volume != null ? state.volume : 100, !!state.muted);
  if(typeof setDockHidden === "function") setDockHidden(!!state.dockHidden);
  if(state.stagePinned && typeof setStagePinned === "function") setStagePinned(true);
  if(typeof syncStageFuncControls === "function") syncStageFuncControls();

  // 自动初始化 WebMIDI（并在首次用户手势时兜底再试一次）
  const tryAutoMidi = () => {
    if(typeof WebMidiBridge !== "undefined" && WebMidiBridge && typeof WebMidiBridge.autoInit === "function"){
      try{ WebMidiBridge.autoInit(); }catch(_){}
    }
  };
  tryAutoMidi();
  const wakeMidi = () => {
    document.removeEventListener("pointerdown", wakeMidi);
    document.removeEventListener("keydown", wakeMidi);
    tryAutoMidi();
  };
  document.addEventListener("pointerdown", wakeMidi, { passive: true });
  document.addEventListener("keydown", wakeMidi, { passive: true });
})();
