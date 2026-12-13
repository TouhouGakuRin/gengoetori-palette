/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* 设置面板
   一个地方集中管「怎么响、长什么样」：
     · 音色（TIMBRES 里那五种）       → state.timbre，改完立刻能试听
     · 律制（平均律 / 纯律）          → state.tuning
     · A4 频率                        → state.a4
     · 持续主音                        → state.drone
     · 主题（深 / 浅）与 UI 主色       → state.theme / state.accent
   值都写进 store，所以刷新、换标签页、导出的链接都还能带着走。 */

const TIMBRE_GROUPS = [
  { label: "真实采样", ids: ["grand", "ep", "harpsi", "organ", "pad"] },
  { label: "波表与合成器", ids: ["analog", "fm_ep", "strings", "lead", "sine"] },
];
const TIMBRE_ORDER = ["grand", "ep", "harpsi", "organ", "pad", "analog", "fm_ep", "strings", "lead", "sine"];
const TIMBRE_DEFAULT = "grand";

const ACCENTS = [
  { id: "cobalt",    cn: "钴蓝", swatch: "#789ab8" },
  { id: "vermilion", cn: "朱砂", swatch: "#e07256" },
  { id: "celadon",   cn: "翠青", swatch: "#58b89d" },
  { id: "ochre",     cn: "赭金", swatch: "#dbb05c" },
];

const ACCENT_IDS = ACCENTS.map(a => a.id);

const THEME_OPTS = [
  { id: "light",  cn: "暖纸" },
  { id: "dark",   cn: "墨岩" },
  { id: "slate",  cn: "青石" },
  { id: "carbon", cn: "炭黑" },
];
const THEME_IDS = THEME_OPTS.map(t => t.id);

const TUNING_OPTS = [{ id: "et", cn: "平均律" }, { id: "just", cn: "纯律" }];
const A4_PRESETS = [432, 440, 442, 444];
const VOL_KEY = "mlab-volume";
const VOL_MIN = 0;
const VOL_MAX = 150;
const VOL_DEFAULT = 100;
const MUTED_KEY = "mlab-muted";
const REVERB_KEY = "mlab-reverb";
const REVERB_DEFAULT = 0.2;
const ATTACK_KEY = "mlab-attack";
const ATTACK_MIN = 5;
const ATTACK_MAX = 250;
const ATTACK_DEFAULT = 15;
const RELEASE_KEY = "mlab-release";
const RELEASE_MIN = 60;
const RELEASE_MAX = 2000;
const RELEASE_DEFAULT = 320;

function normalizeTheme(t){
  return THEME_IDS.indexOf(t) >= 0 ? t : "dark";
}

function normalizeAccent(a){
  if(ACCENT_IDS.indexOf(a) >= 0) return a;
  if(typeof migrateAccent === "function"){
    const migrated = migrateAccent(a);
    if(ACCENT_IDS.indexOf(migrated) >= 0) return migrated;
  }
  const fallbackMap = (typeof ACCENT_MIGRATE === "object" && ACCENT_MIGRATE)
    ? ACCENT_MIGRATE
    : { ice: "cobalt", blue: "cobalt", violet: "cobalt", mint: "celadon", amber: "ochre", rose: "vermilion" };
  if(a && Object.prototype.hasOwnProperty.call(fallbackMap, a)) return fallbackMap[a];
  return "cobalt";
}

function clampMasterVol(v){
  const n = Math.round(Number(v));
  if(!isFinite(n)) return VOL_DEFAULT;
  return Math.max(VOL_MIN, Math.min(VOL_MAX, n));
}

function curMasterVolume(){
  if(typeof state !== "undefined" && typeof state.volume === "number" && isFinite(state.volume)){
    return clampMasterVol(state.volume);
  }
  try{
    const raw = localStorage.getItem(VOL_KEY);
    if(raw !== null && raw !== ""){
      const v = parseFloat(raw);
      if(isFinite(v)) return clampMasterVol(v);
    }
  }catch(_){}
  if(typeof getMasterVolume === "function") return clampMasterVol(getMasterVolume());
  return VOL_DEFAULT;
}

function curMasterMuted(){
  if(typeof state !== "undefined" && typeof state.muted === "boolean"){
    return state.muted;
  }
  try{
    const raw = localStorage.getItem(MUTED_KEY);
    if(raw === "1" || raw === "true") return true;
    if(raw === "0" || raw === "false") return false;
  }catch(_){}
  if(typeof isMuted === "function") return !!isMuted();
  return false;
}

function applyMasterVolume(vol, muted){
  const nextVol = (vol === undefined || vol === null) ? curMasterVolume() : clampMasterVol(vol);
  const nextMuted = (muted === undefined || muted === null) ? curMasterMuted() : !!muted;
  if(typeof store !== "undefined" && typeof store.set === "function"){
    store.set("volume", nextVol);
    store.set("muted", nextMuted);
  }
  if(typeof state !== "undefined"){
    state.volume = nextVol;
    state.muted = nextMuted;
  }
  try{
    localStorage.setItem(VOL_KEY, String(nextVol));
    localStorage.setItem(MUTED_KEY, nextMuted ? "1" : "0");
  }catch(_){}
  if(typeof setMasterVolume === "function") setMasterVolume(nextVol);
  if(typeof setMuted === "function") setMuted(nextMuted);

  const isSilent = nextMuted || nextVol <= 0;
  const label = isSilent ? "静音" : `${nextVol}%`;
  const strVol = String(nextVol);
  const pctFill = `${Math.round((nextVol / VOL_MAX) * 100)}%`;

  if(typeof $ === "function"){
    const topWrap = $("#topVolWrap");
    if(topWrap && topWrap.classList && typeof topWrap.classList.toggle === "function"){
      topWrap.classList.toggle("is-muted", isSilent);
    }
    const topRange = $("#masterVol");
    if(topRange){
      if(document.activeElement !== topRange) topRange.value = strVol;
      if(topRange.style && typeof topRange.style.setProperty === "function"){
        topRange.style.setProperty("--pct", pctFill);
      }
    }
    const topVal = $("#masterVolVal");
    if(topVal) topVal.textContent = label;

    const btnMute = $("#btnMute");
    if(btnMute){
      if(btnMute.classList && typeof btnMute.classList.toggle === "function"){
        btnMute.classList.toggle("is-muted", isSilent);
      }
      if(typeof btnMute.setAttribute === "function"){
        btnMute.setAttribute("aria-pressed", isSilent ? "true" : "false");
        btnMute.setAttribute("aria-label", isSilent ? "取消静音" : "静音");
      }
      btnMute.title = isSilent ? "取消静音" : "静音";
      const ico = typeof icon === "function" ? icon(isSilent ? "volume-mute" : "volume") : "";
      if(ico) btnMute.innerHTML = ico;
    }

    const setVol = $("#setVol");
    if(setVol){
      if(document.activeElement !== setVol) setVol.value = strVol;
      if(setVol.style && typeof setVol.style.setProperty === "function"){
        setVol.style.setProperty("--pct", pctFill);
      }
    }
    const setVal = $("#setVolVal");
    if(setVal) setVal.textContent = label;

    const ptqVol = $("#ptqVol");
    if(ptqVol && document.activeElement !== ptqVol) ptqVol.value = strVol;
  }

  return { volume: nextVol, muted: nextMuted };
}

function clampReverb(v){
  const n = Number(v);
  if(!isFinite(n)) return REVERB_DEFAULT;
  const clamped = Math.max(0, Math.min(0.6, n));
  return Math.round(clamped * 100) / 100;
}

function curReverbMix(){
  if(typeof state !== "undefined" && typeof state.reverb === "number" && isFinite(state.reverb)){
    return clampReverb(state.reverb);
  }
  try{
    const raw = localStorage.getItem(REVERB_KEY);
    if(raw !== null && raw !== ""){
      const v = parseFloat(raw);
      if(isFinite(v)) return clampReverb(v);
    }
  }catch(_){}
  if(typeof getReverbMix === "function") return clampReverb(getReverbMix());
  return REVERB_DEFAULT;
}

function applyReverbMix(mix){
  const clamped = clampReverb(mix);
  if(typeof store !== "undefined" && typeof store.set === "function"){
    store.set("reverb", clamped);
  }
  if(typeof state !== "undefined") state.reverb = clamped;
  try{ localStorage.setItem(REVERB_KEY, String(clamped)); }catch(_){}
  if(typeof setReverbMix === "function") setReverbMix(clamped);
  const pct = String(Math.round(clamped * 100));
  const revEl = typeof $ === "function" ? $("#setReverb") : null;
  if(revEl && document.activeElement !== revEl) revEl.value = pct;
  const ptqEl = typeof $ === "function" ? $("#ptqReverb") : null;
  if(ptqEl && document.activeElement !== ptqEl) ptqEl.value = pct;
  return clamped;
}

function clampAttackMs(v){
  const n = Math.round(Number(v));
  if(!isFinite(n)) return ATTACK_DEFAULT;
  return Math.max(ATTACK_MIN, Math.min(ATTACK_MAX, n));
}

function clampReleaseMs(v){
  const n = Math.round(Number(v));
  if(!isFinite(n)) return RELEASE_DEFAULT;
  return Math.max(RELEASE_MIN, Math.min(RELEASE_MAX, n));
}

function curAttackMs(){
  if(typeof state !== "undefined" && typeof state.attackMs === "number" && isFinite(state.attackMs)){
    return clampAttackMs(state.attackMs);
  }
  try{
    const raw = localStorage.getItem(ATTACK_KEY);
    if(raw !== null && raw !== ""){
      const v = parseFloat(raw);
      if(isFinite(v)) return clampAttackMs(v);
    }
  }catch(_){}
  if(typeof getEnvAttack === "function") return clampAttackMs(getEnvAttack());
  return ATTACK_DEFAULT;
}

function curReleaseMs(){
  if(typeof state !== "undefined" && typeof state.releaseMs === "number" && isFinite(state.releaseMs)){
    return clampReleaseMs(state.releaseMs);
  }
  try{
    const raw = localStorage.getItem(RELEASE_KEY);
    if(raw !== null && raw !== ""){
      const v = parseFloat(raw);
      if(isFinite(v)) return clampReleaseMs(v);
    }
  }catch(_){}
  if(typeof getEnvRelease === "function") return clampReleaseMs(getEnvRelease());
  return RELEASE_DEFAULT;
}

function applyAttackMs(ms){
  const clamped = clampAttackMs(ms);
  if(typeof store !== "undefined" && typeof store.set === "function"){
    store.set("attackMs", clamped);
  }
  if(typeof state !== "undefined") state.attackMs = clamped;
  try{ localStorage.setItem(ATTACK_KEY, String(clamped)); }catch(_){}
  if(typeof setEnvAttack === "function") setEnvAttack(clamped);
  const str = String(clamped);
  const setEl = typeof $ === "function" ? $("#setAttack") : null;
  if(setEl && document.activeElement !== setEl) setEl.value = str;
  const ptqEl = typeof $ === "function" ? $("#ptqAttack") : null;
  if(ptqEl && document.activeElement !== ptqEl) ptqEl.value = str;
  return clamped;
}

function applyReleaseMs(ms){
  const clamped = clampReleaseMs(ms);
  if(typeof store !== "undefined" && typeof store.set === "function"){
    store.set("releaseMs", clamped);
  }
  if(typeof state !== "undefined") state.releaseMs = clamped;
  try{ localStorage.setItem(RELEASE_KEY, String(clamped)); }catch(_){}
  if(typeof setEnvRelease === "function") setEnvRelease(clamped);
  const str = String(clamped);
  const setEl = typeof $ === "function" ? $("#setRelease") : null;
  if(setEl && document.activeElement !== setEl) setEl.value = str;
  const ptqEl = typeof $ === "function" ? $("#ptqRelease") : null;
  if(ptqEl && document.activeElement !== ptqEl) ptqEl.value = str;
  return clamped;
}

function syncThemeBtn(theme){
  const cur = normalizeTheme(theme);
  if(typeof syncThemeButton === "function"){
    syncThemeButton(cur);
    return;
  }
  const bt = document.querySelector("#btnTheme");
  if(!bt) return;
  const opt = THEME_OPTS.find(x => x.id === cur) || THEME_OPTS[1];
  const label = opt.cn;
  const ico = typeof icon === "function" ? icon(cur === "light" ? "moon" : "sun") : "";
  if(ico) bt.innerHTML = `${ico} <span>${label}</span>`;
  else bt.textContent = label;
}

// 主题 / 主色落到 <html> 上；CSS 那边按 data-theme / data-accent 换变量
function applySkin(){
  const h = document.documentElement;
  const theme = normalizeTheme(state.theme);
  const accent = normalizeAccent(state.accent);
  if(state.theme !== theme) state.theme = theme;
  if(state.accent !== accent) state.accent = accent;
  h.dataset.theme = theme;
  h.dataset.accent = accent;
  syncThemeBtn(theme);
  if(typeof syncMap === "function") syncMap();
  if(typeof syncPianoStageTheme === "function") syncPianoStageTheme(theme);
}

// 一组「分段按钮」：给容器塞按钮，选中项挂 .on
function segInto(box, opts, cur, onPick){
  if(!box) return;
  box.innerHTML = opts.map(o =>
    `<button type="button" data-v="${o.id}" aria-pressed="${o.id === cur ? "true" : "false"}"${o.id === cur ? ' class="on"' : ""}>${o.cn}</button>`).join("");
  box.querySelectorAll("[data-v]").forEach(b => {
    b.onclick = () => onPick(b.dataset.v);
  });
}

function renderTimbreGroups(box, cur, onPick){
  if(!box) return;
  box.innerHTML = TIMBRE_GROUPS.map(g => {
    const btns = g.ids.map(k =>
      `<button type="button" data-v="${k}" aria-pressed="${k === cur ? "true" : "false"}"${k === cur ? ' class="on"' : ""}>${timbreName(k)}</button>`
    ).join("");
    return `<div class="timbre-group"><span class="timbre-glbl">${g.label}</span><div class="timbre-gbtns">${btns}</div></div>`;
  }).join("");
  box.querySelectorAll("[data-v]").forEach(b => {
    b.onclick = () => onPick(b.dataset.v);
  });
}

function syncAboutSection(){
  if(typeof $ !== "function") return;
  const ver = (typeof APP_VERSION === "string" && APP_VERSION && APP_VERSION !== "__VERSION__")
    ? APP_VERSION
    : "";
  const replaceVerToken = el => {
    if(!el || !ver) return;
    const cur = String(el.textContent || "");
    if(!cur.trim()) el.textContent = `v${ver}`;
    else if(cur.indexOf("__VERSION__") >= 0) el.textContent = cur.replaceAll("__VERSION__", ver);
  };
  const sec = $("#setAboutSec");
  if(sec){
    if(ver){
      if(sec.dataset) sec.dataset.version = ver;
      if(typeof sec.querySelectorAll === "function"){
        sec.querySelectorAll("[data-about-ver], .setver, .about-ver").forEach(replaceVerToken);
      }
      if(typeof sec.textContent === "string" && sec.textContent.indexOf("__VERSION__") >= 0){
        if(typeof sec.innerHTML === "string" && sec.innerHTML.indexOf("__VERSION__") >= 0){
          sec.innerHTML = sec.innerHTML.replaceAll("__VERSION__", ver);
        } else {
          sec.textContent = sec.textContent.replaceAll("__VERSION__", ver);
        }
      }
    }
  }
  replaceVerToken($("#setAboutVer"));
}

function renderSettings(){
  const curTimbre = state.timbre || TIMBRE_DEFAULT;
  renderTimbreGroups($("#setTimbre"), curTimbre, v => {
    store.set("timbre", v);
    if(state.timbre !== v) state.timbre = v;
    setTimbre(v);
    if(typeof SoundBankEngine !== "undefined" && SoundBankEngine
      && typeof SoundBankEngine.hasSample === "function" && SoundBankEngine.hasSample(v)){
      try{
        const ctx = typeof audio === "function" ? audio() : null;
        if(ctx && typeof SoundBankEngine.ensureLoaded === "function"){
          SoundBankEngine.ensureLoaded(ctx, v);
        }
      }catch(_){}
    }
    const ptqT = $("#ptqTimbre");
    if(ptqT && ptqT.value !== v) ptqT.value = v;
    renderSettings();
    previewTimbre();
  });
  const hint = $("#setTimbreHint");
  if(hint) hint.textContent = timbreOf(state.timbre || TIMBRE_DEFAULT).hint;

  const volEl = $("#setVol");
  const volValEl = $("#setVolVal");
  const curVol = curMasterVolume();
  const curMuted = curMasterMuted();
  if(volEl){
    if(document.activeElement !== volEl) volEl.value = String(curVol);
    if(volEl.style && typeof volEl.style.setProperty === "function"){
      volEl.style.setProperty("--pct", `${Math.round((curVol / VOL_MAX) * 100)}%`);
    }
    if(!volEl._volBound){
      volEl._volBound = true;
      const commitVol = raw => {
        const s = String(raw == null ? "" : raw).trim();
        if(!s || !isFinite(+s)){
          volEl.value = String(curMasterVolume());
          return;
        }
        const v = clampMasterVol(+s);
        applyMasterVolume(v, v === 0 ? true : false);
        volEl.value = String(v);
      };
      volEl.oninput = () => {
        const s = String(volEl.value || "").trim();
        if(!s || !isFinite(+s)) return;
        const v = clampMasterVol(+s);
        applyMasterVolume(v, v === 0 ? true : false);
      };
      volEl.onchange = () => commitVol(volEl.value);
      volEl.ondblclick = () => applyMasterVolume(VOL_DEFAULT, false);
      if(volEl.type === "number" && typeof bindScrubNumber === "function" && typeof volEl.addEventListener === "function"){
        bindScrubNumber(volEl, {
          min: VOL_MIN,
          max: VOL_MAX,
          step: 1,
          fineStep: 1,
          defaultVal: VOL_DEFAULT,
          onChange: v => applyMasterVolume(v, v === 0 ? true : false),
        });
      }
    }
  }
  if(volValEl) volValEl.textContent = (curMuted || curVol <= 0) ? "静音" : `${curVol}%`;

  const rev = $("#setReverb");
  if(rev){
    const mix = curReverbMix();
    if(document.activeElement !== rev) rev.value = String(Math.round(mix * 100));
    if(!rev._revBound){
      rev._revBound = true;
      const commitRev = raw => {
        const s = String(raw == null ? "" : raw).trim();
        if(!s || !isFinite(+s)){
          rev.value = String(Math.round(curReverbMix() * 100));
          return;
        }
        const pct = Math.max(0, Math.min(60, Math.round(+s)));
        applyReverbMix(pct / 100);
        rev.value = String(pct);
      };
      rev.oninput = () => {
        const s = String(rev.value || "").trim();
        if(!s || !isFinite(+s)) return;
        const pct = Math.max(0, Math.min(60, Math.round(+s)));
        applyReverbMix(pct / 100);
      };
      rev.onchange = () => commitRev(rev.value);
      if(typeof bindScrubNumber === "function" && typeof rev.addEventListener === "function"){
        bindScrubNumber(rev, {
          min: 0,
          max: 60,
          step: 1,
          fineStep: 1,
          defaultVal: 20,
          onChange: pct => applyReverbMix(pct / 100),
        });
      }
    }
  }

  const atk = $("#setAttack");
  if(atk){
    if(document.activeElement !== atk) atk.value = String(curAttackMs());
    if(!atk._atkBound){
      atk._atkBound = true;
      const commitAtk = raw => {
        const s = String(raw == null ? "" : raw).trim();
        if(!s || !isFinite(+s)){
          atk.value = String(curAttackMs());
          return;
        }
        const v = applyAttackMs(+s);
        atk.value = String(v);
      };
      atk.oninput = () => {
        const s = String(atk.value || "").trim();
        if(!s || !isFinite(+s)) return;
        applyAttackMs(+s);
      };
      atk.onchange = () => commitAtk(atk.value);
      if(typeof bindScrubNumber === "function" && typeof atk.addEventListener === "function"){
        bindScrubNumber(atk, {
          min: ATTACK_MIN,
          max: ATTACK_MAX,
          step: 1,
          fineStep: 1,
          defaultVal: ATTACK_DEFAULT,
          onChange: v => applyAttackMs(v),
        });
      }
    }
  }

  const rel = $("#setRelease");
  if(rel){
    if(document.activeElement !== rel) rel.value = String(curReleaseMs());
    if(!rel._relBound){
      rel._relBound = true;
      const commitRel = raw => {
        const s = String(raw == null ? "" : raw).trim();
        if(!s || !isFinite(+s)){
          rel.value = String(curReleaseMs());
          return;
        }
        const v = applyReleaseMs(+s);
        rel.value = String(v);
      };
      rel.oninput = () => {
        const s = String(rel.value || "").trim();
        if(!s || !isFinite(+s)) return;
        applyReleaseMs(+s);
      };
      rel.onchange = () => commitRel(rel.value);
      if(typeof bindScrubNumber === "function" && typeof rel.addEventListener === "function"){
        bindScrubNumber(rel, {
          min: RELEASE_MIN,
          max: RELEASE_MAX,
          step: 10,
          fineStep: 5,
          defaultVal: RELEASE_DEFAULT,
          onChange: v => applyReleaseMs(v),
        });
      }
    }
  }

  segInto($("#setTuning"), TUNING_OPTS, state.tuning || "et", v => {
    store.set("tuning", v);
    renderAll();          // 管线里会 setTuning + 重绘频率条 + 刷新本面板
  });

  const a4 = $("#setA4");
  if(a4 && document.activeElement !== a4){
    a4.value = state.a4;
    a4.onchange = () => {
      const raw = String(a4.value || "").trim();
      if(!raw || !isFinite(+raw)){
        a4.value = state.a4;
        return;
      }
      store.set("a4", +raw);
      a4.value = state.a4;
      renderAll();
    };
    if(!a4._a4ScrubBound && typeof bindScrubNumber === "function" && typeof a4.addEventListener === "function"){
      a4._a4ScrubBound = true;
      bindScrubNumber(a4, {
        min: 400,
        max: 480,
        step: 1,
        fineStep: 0.5,
        defaultVal: 440,
        onChange: v => {
          store.set("a4", v);
          renderAll();
        },
      });
    }
  }
  const pre = $("#setA4Presets");
  if(pre && !pre.dataset.done){
    pre.dataset.done = "1";
    pre.innerHTML = A4_PRESETS.map(v => `<button type="button" data-a4="${v}">${v}</button>`).join("");
    pre.querySelectorAll("[data-a4]").forEach(b => {
      b.onclick = () => {
        store.set("a4", +b.dataset.a4);
        if(a4) a4.value = state.a4;
        renderAll();
      };
    });
  }

  const dr = $("#setDrone");
  if(dr){
    dr.checked = !!state.drone;
    dr.onchange = () => {
      store.set("drone", dr.checked);
      if(dr.checked) droneOn(tonicObj().pc, state.a4);
      else droneOff();
      renderAll();
    };
  }

  const curTheme = normalizeTheme(state.theme);
  segInto($("#setTheme"), THEME_OPTS, curTheme, v => {
    const next = normalizeTheme(v);
    store.set("theme", next);
    if(state.theme !== next) state.theme = next;
    applySkin();
    renderSettings();
  });

  const sw = $("#setAccent");
  if(sw){
    const curAccent = normalizeAccent(state.accent);
    sw.innerHTML = ACCENTS.map(a =>
      `<button type="button" data-accent="${a.id}" title="${a.cn}"` +
      ` aria-pressed="${a.id === curAccent ? "true" : "false"}"` +
      ` style="background:${a.swatch}"${a.id === curAccent ? ' class="on"' : ""}></button>`).join("");
    sw.querySelectorAll("[data-accent]").forEach(b => {
      b.onclick = () => {
        const next = normalizeAccent(b.dataset.accent);
        store.set("accent", next);
        if(state.accent !== next) state.accent = next;
        applySkin();
        renderSettings();
      };
    });
  }

  syncAboutSection();
  if(typeof refreshDataPanel === "function") refreshDataPanel();
}

// 点音色时听一下：主和弦，别太吵
function previewTimbre(){
  try{
    const t = tonicObj().pc;
    playChord(t, [0, 4, 7, 11].map(x => (t + x) % 12), { dur: 0.7, vel: 0.85, base: 55 });
  }catch(e){}
}

function openSettings(){
  renderSettings();
  const d = $("#setDlg");
  if(d && !d.open) d.showModal();
}

function resetSettings(){
  const dflt = {
    a4: 440, timbre: TIMBRE_DEFAULT, tuning: "et", drone: false,
    theme: "dark", accent: "cobalt", reverb: REVERB_DEFAULT,
    attackMs: ATTACK_DEFAULT, releaseMs: RELEASE_DEFAULT,
    volume: VOL_DEFAULT, muted: false,
  };
  for(const k in dflt){
    store.set(k, dflt[k]);
    if(state[k] !== dflt[k]) state[k] = dflt[k];
  }
  setTimbre(TIMBRE_DEFAULT);
  setTuning("et", tonicObj().pc);
  applyMasterVolume(VOL_DEFAULT, false);
  applyReverbMix(REVERB_DEFAULT);
  applyAttackMs(ATTACK_DEFAULT);
  applyReleaseMs(RELEASE_DEFAULT);
  droneOff();
  applySkin();
  renderAll();
  renderSettings();
}

function bindSettings(){
  const btn = $("#btnSet");
  if(btn) btn.onclick = openSettings;
  const close = $("#setClose");
  if(close) close.onclick = () => $("#setDlg").close();
  const rst = $("#setReset");
  if(rst) rst.onclick = resetSettings;
  const pv = $("#setPreview");
  if(pv) pv.onclick = previewTimbre;
  if(typeof bindData === "function") bindData();
  applyMasterVolume(curMasterVolume(), curMasterMuted());
  applyReverbMix(curReverbMix());
  applyAttackMs(curAttackMs());
  applyReleaseMs(curReleaseMs());
  applySkin();
  syncAboutSection();
}

uiRegister("settings", renderSettings);
