/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 0c. 模块清单与视图路由 ----------
 * 页面上一次只显示一个模块，左栏音阶库始终保留：切到地图、进行台时仍能换音阶。
 * 视图不写进 URL —— #m=…&t=… 已经用来分享音阶状态，加路由会打断老链接。
 *
 * 模块契约（U1）：
 *   { id, label, hint, targets, enter(ctx), leave(ctx) }
 *   - enter 在切换完成后 30ms 调用（此时新 section 已可见，能量尺寸）
 *   - leave 在离开前调用，用来收绳较重的临时状态
 *   - ctx = { from } / { to }
 */

const MODULES = [
  { id: "scale",   label: "音阶",   hint: "选音阶、看谱面与和弦", targets: [] },
  { id: "compare", label: "对比",   hint: "A / B 两个音阶并排比较", targets: ["secCmp"] },
  { id: "morph",   label: "变形",   hint: "把某一级升降半音，看它变成谁", targets: ["secMorph"] },
  { id: "map",     label: "星图",   hint: "调式地图：拖动、滚轮缩放、双击回中", targets: ["secMap"],
    enter: () => { if(typeof renderMap === "function") renderMap(); } },
  { id: "quiz",    label: "练耳",   hint: "听一段，选出调式", targets: ["secQuiz"] },
  { id: "stage",   label: "演奏台", hint: "PianoTeq 实时钢琴演奏台", targets: ["secStage"],
    enter: () => {
      const lib = document.getElementById("libPanel");
      if(lib) lib.classList.add("is-collapsed");
      if(typeof renderPianoStage === "function") renderPianoStage();
    },
    leave: () => {
      if(typeof stageAllNotesOff === "function") stageAllNotesOff();
      else if(typeof allLiveNotesOff === "function") allLiveNotesOff(0.03);
      const wantCol = (typeof state !== "undefined" && state) ? !!state.libCollapsed : false;
      const lib = document.getElementById("libPanel");
      if(lib) lib.classList.toggle("is-collapsed", wantCol);
      if(typeof state !== "undefined" && state && state.stagePinned && typeof renderPianoStage === "function"){
        renderPianoStage();
      }
    } },
];

const VIEW_KEY = "mlab-view";

let currentModule = null;
let enterTimer = 0;

function moduleById(id){
  return MODULES.find(m => m.id === id) || MODULES[0];
}

function moduleIndexOf(id){
  const i = MODULES.findIndex(m => m.id === id);
  return i < 0 ? 0 : i;
}

/* opts.quiet: 不写 localStorage（启动还原时用）；opts.noScroll: 不跳到顶部 */
function showModule(id, opts){
  const o = opts || {};

  // 兼容旧路由：showModule("deck") 改触发展开底部常驻进行台 #deckDock
  if(id === "deck"){
    if(!currentModule) showModule("scale", { quiet: true, noScroll: true });
    if(typeof deckExpand === "function"){
      deckExpand(true);
    } else {
      const dock = document.getElementById("deckDock");
      if(dock) dock.classList.add("is-expanded");
      const sec = document.getElementById("secDeck");
      if(sec) sec.classList.add("on");
    }
    if(typeof renderDeckStaff === "function") renderDeckStaff();
    return;
  }

  // 兼容旧路由：showModule("midi") 改打开统一导出弹窗 #exportDlg
  if(id === "midi"){
    if(!currentModule) showModule("scale", { quiet: true, noScroll: true });
    const dlg = document.getElementById("exportDlg");
    if(dlg && typeof dlg.showModal === "function"){
      if(!dlg.open) dlg.showModal();
    }
    return;
  }

  const mod = moduleById(id);
  const prev = currentModule ? moduleById(currentModule) : null;

  if(prev && prev.id !== mod.id && typeof prev.leave === "function"){
    try { prev.leave({ to: mod.id }); } catch(_){}
  }

  currentModule = mod.id;
  document.body.setAttribute("data-view", mod.id);
  MODULES.forEach(m => {
    const on = m.id === mod.id;
    (m.targets || []).forEach(t => {
      const el = document.getElementById(t);
      if(el) el.classList.toggle("on", on);
    });
  });
  document.querySelectorAll("[data-mod]").forEach(b => {
    const on = b.dataset.mod === mod.id;
    b.classList.toggle("on", on);
    if(on) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  if(!o.quiet){
    try{ localStorage.setItem(VIEW_KEY, mod.id); }catch(_){}
  }
  if(!o.noScroll) window.scrollTo(0, 0);
  if(enterTimer){
    clearTimeout(enterTimer);
    enterTimer = 0;
  }
  if(typeof mod.enter === "function"){
    const fromId = prev ? prev.id : null;
    enterTimer = setTimeout(() => {
      enterTimer = 0;
      if(currentModule !== mod.id) return;
      try { mod.enter({ from: fromId }); } catch(_){}
    }, 30);
  }
}

function savedModule(){
  try{
    const v = localStorage.getItem(VIEW_KEY) || "scale";
    return MODULES.some(m => m.id === v) ? v : "scale";
  }catch(_){ return "scale"; }
}
