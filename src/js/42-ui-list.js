/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4b. 左栏：音阶库（60 条，初学者分组 / 来源 / 色彩 / 亮度） ---------- */

const LIST_SORTS = {
  // 亮度序：相对同主音大调的变化音数
  rank: (a, b) => (a.rankN || 999) - (b.rankN || 999) || a.cn.localeCompare(b.cn),
  // 离当前调式的距离
  dist: (a, b) => distance(byId(state.A), a).score - distance(byId(state.A), b).score,
  // 大调色彩 -> 属色彩 -> 小调色彩 -> 其他，组内仍按亮度
  color: (a, b) => {
    const w = {M:0, D:1, m:2, A:3, X:4, x:5};
    return (w[a.colorKey] ?? 6) - (w[b.colorKey] ?? 6) || (a.rankN || 999) - (b.rankN || 999);
  },
  // 按风格分组（古典 / 爵士 / 中国 / 中东……），组内按亮度
  style: (a, b) => {
    const i = STYLE_ORDER.indexOf(a.style), j = STYLE_ORDER.indexOf(b.style);
    return (i < 0 ? 99 : i) - (j < 0 ? 99 : j)
      || (a.rankN || 999) - (b.rankN || 999);
  },
  // 按来源分组，组内按旋法号（没有旋法的排后面，按音数）
  parent: (a, b) => (a.originOrder || 99) - (b.originOrder || 99)
    || (a.rot ?? 99) - (b.rot ?? 99)
    || a.pcs.length - b.pcs.length
    || a.cn.localeCompare(b.cn),
};

// 风格分组的先后：越「古典/民间」越靠前，越「实验」越靠后
const STYLE_ORDER = ["古典", "哥特古典", "凯尔特", "民谣", "蓝调", "异域", "悬", "哥特",
  "爵士", "布鲁斯", "吉普赛", "中国", "日本", "中东", "电影配乐", "二十世纪"];

let listBegFilter = "all";
let listFamFilter = "all";
let _lastListKey = "";

// 初学者快捷筛选：同时兼容 BEGINNER_GROUPS (bright/minor/exotic/tense) 与 DOM 胶囊 (church/penta/jazz/exotic)
function matchBeginnerFilter(m, beg){
  if(!beg || beg === "all") return true;
  if(typeof BEGINNER_GROUPS !== "undefined" && Array.isArray(BEGINNER_GROUPS)){
    const g = BEGINNER_GROUPS.find(x => x.id === beg);
    if(g) return g.ids.indexOf(m.id) >= 0;
  }
  if(beg === "church") return m.src === "church";
  if(beg === "penta") return m.pentRot != null || m.pcs.length === 5;
  if(beg === "jazz") return m.src === "jazz" || m.src === "melodic" || m.style === "爵士" || m.style === "布鲁斯";
  if(beg === "exotic") return m.src === "ethnic" || m.src === "harmonic" || m.src === "harmMaj" || m.style === "异域" || m.style === "中东" || m.style === "吉普赛";
  return true;
}

// 亮度色点（6px）：越亮越暖、越暗越冷
function brightnessDotColor(m){
  const n = MODES.length || 60;
  const t = m.rankN ? 1 - (m.rankN - 1) / Math.max(1, n - 1) : 0.5;
  if(t >= 0.72) return "var(--warm)";
  if(t >= 0.45) return "var(--good)";
  if(t >= 0.22) return "var(--accent)";
  return "var(--ch-min)";
}

// 搜索：中文名、英文名、来源、风格、色彩感受、性质标签、出处说明都能命中
function listFilter(q){
  const s = (q || "").trim().toLowerCase();
  return MODES.filter(m => {
    if(!matchBeginnerFilter(m, listBegFilter)) return false;
    if(listFamFilter && listFamFilter !== "all" && m.src !== listFamFilter) return false;
    if(!s) return true;
    const hay = [m.cn, m.n, m.origin.cn, m.origin.en, m.style, m.mood, m.colorCn, m.about]
      .concat(m.tags || []).join(" ").toLowerCase();
    return hay.includes(s);
  });
}

function listRows(q, sort){
  const rows = listFilter(q);
  rows.sort(LIST_SORTS[sort] || LIST_SORTS.rank);
  return rows;
}

const COLOR_LABEL = {M:"大调", D:"属", m:"小调", A:"增三", X:"混三", x:"无三度"};

function syncBeginnerFilterUI(){
  const bar = document.getElementById("begFilters");
  if(!bar) return;
  if(!bar.children.length){
    const pills = [{ id: "all", name: "全部", title: "显示全部 60 条音阶" }];
    if(typeof BEGINNER_GROUPS !== "undefined" && Array.isArray(BEGINNER_GROUPS)){
      for(const g of BEGINNER_GROUPS) pills.push({ id: g.id, name: g.name, title: g.feel || g.desc || "" });
    } else {
      pills.push(
        { id: "church", name: "教会七调", title: "西方七大教会调式" },
        { id: "penta", name: "五声民族", title: "五声与民族调式" },
        { id: "jazz", name: "爵士蓝调", title: "爵士与布鲁斯音阶" },
        { id: "exotic", name: "神秘异域", title: "戏剧与异域色彩" }
      );
    }
    bar.innerHTML = pills.map(p =>
      `<button type="button" class="beg-pill${p.id === listBegFilter ? " on" : ""}" data-beg="${p.id}" title="${escapeHtml(p.title)}" aria-pressed="${p.id === listBegFilter ? "true" : "false"}">${escapeHtml(p.name)}</button>`
    ).join("");
  } else {
    bar.querySelectorAll("[data-beg]").forEach(b => {
      const on = b.dataset.beg === listBegFilter;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  if(!bar.dataset.wired){
    bar.dataset.wired = "1";
    bar.addEventListener("click", e => {
      const btn = e.target.closest("[data-beg]");
      if(!btn) return;
      listBegFilter = btn.dataset.beg || "all";
      _lastListKey = "";
      renderList(uiEnv());
    });
  }
}

function syncFamFilterUI(){
  const bar = document.getElementById("famFilters");
  if(!bar) return;
  if(!bar.dataset.wired){
    bar.dataset.wired = "1";
    bar.addEventListener("click", e => {
      const btn = e.target.closest("[data-fam]");
      if(!btn) return;
      const f = btn.dataset.fam || "all";
      listFamFilter = (listFamFilter === f && f !== "all") ? "all" : f;
      _lastListKey = "";
      renderList(uiEnv());
    });
  }
  bar.querySelectorAll("[data-fam]").forEach(b => {
    const on = b.dataset.fam === listFamFilter;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function syncLibCollapseVisual(st){
  const lib = document.getElementById("libPanel");
  const btn = document.getElementById("btnLibCollapse");
  if(!lib) return;
  const inStage = typeof currentModule !== "undefined" && currentModule === "stage";
  const collapsed = inStage ? true : !!(st && st.libCollapsed);
  lib.classList.toggle("is-collapsed", collapsed);
  if(btn){
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    btn.title = collapsed ? "展开左侧音阶库" : "收起左侧音阶库";
  }
}

function renderList(env){
  const { $, state } = env;
  syncBeginnerFilterUI();
  syncFamFilterUI();
  syncLibCollapseVisual(state);

  const qEl = $("#search") || $("#q");
  const sortEl = $("#sortSel");
  const q = qEl ? (qEl.value || "") : "";
  const sort = sortEl ? (sortEl.value || "rank") : "rank";
  const box = $("#list");
  if(!box) return;

  // 若筛选与排序条件未变（且非按距当前调式排序），仅原位切换 A/B 高亮，避免 60 行 DOM 重建
  const structKey = `${q}|${sort}|${listBegFilter}|${listFamFilter}|${sort === "dist" ? state.A : ""}`;
  if(structKey === _lastListKey && box.querySelector(".row")){
    box.querySelectorAll(".row").forEach(row => {
      const id = row.dataset.id;
      const isA = id === state.A, isB = id === state.B;
      row.classList.toggle("a", isA);
      row.classList.toggle("b", isB);
      const ba = row.querySelector("[data-a]");
      const bb = row.querySelector("[data-b]");
      if(ba) ba.classList.toggle("on", isA);
      if(bb) bb.classList.toggle("onB", isB);
    });
    syncCompareQuickBar(state);
    return;
  }
  _lastListKey = structKey;

  const rows = listRows(q, sort);
  const parts = [];
  let lastK = null;
  for(const m of rows){
    if(sort === "parent" && m.src !== lastK){
      parts.push(`<div class="grp">${escapeHtml(m.origin.cn)}<span class="grpnote">${escapeHtml(m.origin.en)}</span></div>`);
      lastK = m.src;
    }
    if(sort === "style" && m.style !== lastK){
      const n = rows.filter(x => x.style === m.style).length;
      parts.push(`<div class="grp">${escapeHtml(m.style || "其他")}<span class="grpnote">${n} 条</span></div>`);
      lastK = m.style;
    }
    if(sort === "color" && m.colorKey !== lastK){
      const lb = {M:"大调色彩（大三度）", D:"属色彩（大三度 + 降七级）", m:"小调色彩（小三度）",
                  A:"增三色彩（大三度、没有纯五度）", X:"大小三度并存", x:"没有三度（五声/对称）"}[m.colorKey];
      parts.push(`<div class="grp">${lb || ""}</div>`);
      lastK = m.colorKey;
    }
    const isA = m.id === state.A, isB = m.id === state.B;
    const sub = [m.origin.short, COLOR_LABEL[m.colorKey] || m.colorCn, m.mood].filter(Boolean).join(" · ");
    const dotCol = brightnessDotColor(m);
    parts.push(`<div class="row${isA?" a":""}${isB?" b":""}" data-id="${m.id}" title="${escapeHtml(m.about || "")}">`
      + `<span class="bdot" style="background:${dotCol}" title="亮度序 #${m.rankN || ""}"></span>`
      + `<span class="rk" title="亮度序：相对同主音大调的变化音数">${m.rankN || ""}</span>`
      + `<span class="nm"><span class="nm1"><b>${escapeHtml(m.cn)}</b><i>${escapeHtml(m.n)}</i></span><span class="sub">${escapeHtml(sub)}</span></span>`
      + `<span class="tag${sort === "style" ? " off" : ""}" title="风格">${escapeHtml(m.style || "")}</span>`
      + `<button type="button" class="pick${isA?" on":""}" data-a="${m.id}">A</button>`
      + `<button type="button" class="pick${isB?" onB":""}" data-b="${m.id}">B</button>`
      + `</div>`);
  }

  box.innerHTML = parts.length ? parts.join("") : `<div class="grp">没有匹配</div>`;
  if(!box.dataset.wired){
    box.dataset.wired = "1";
    box.addEventListener("click", e => {
      const btnA = e.target.closest("[data-a]");
      if(btnA){
        e.stopPropagation();
        switchMode(btnA.dataset.a);
        closeLibOnNarrow();
        return;
      }
      const btnB = e.target.closest("[data-b]");
      if(btnB){
        e.stopPropagation();
        store.set("B", btnB.dataset.b);
        renderAll();
        if(typeof currentModule !== "undefined" && currentModule !== "compare" && typeof toast === "function"){
          const mb = byId(btnB.dataset.b);
          if(mb) toast(`已设对比 B：${mb.cn}（切到「对比」查看差异）`);
        }
        return;
      }
      const row = e.target.closest(".row");
      if(row){
        switchMode(row.dataset.id);
        closeLibOnNarrow();
      }
    });
  }
  syncCompareQuickBar(state);
}

function syncCompareQuickBar(st){
  const lib = document.getElementById("libPanel");
  if(!lib) return;
  let bar = document.getElementById("cmpQuickBar");
  const show = st.A && st.B && st.A !== st.B
    && (typeof currentModule === "undefined" || currentModule !== "compare");
  if(!show){
    if(bar) bar.hidden = true;
    return;
  }
  const ma = byId(st.A), mb = byId(st.B);
  if(!ma || !mb){ if(bar) bar.hidden = true; return; }
  if(!bar){
    bar = document.createElement("div");
    bar.id = "cmpQuickBar";
    bar.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;"
      + "margin-top:8px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;"
      + "background:var(--panel2);font-size:11.5px;color:var(--dim);";
    lib.appendChild(bar);
  }
  bar.hidden = false;
  const chev = typeof icon === "function" ? icon("chevron-right") : "";
  bar.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">A ${escapeHtml(ma.cn)} vs B ${escapeHtml(mb.cn)}</span>`
    + `<button type="button" class="ghost" style="padding:2px 8px;font-size:11px;flex:0 0 auto">去对比 ${chev}</button>`;
  const btn = bar.querySelector("button");
  if(btn) btn.onclick = () => {
    if(typeof showModule === "function") showModule("compare");
    closeLibOnNarrow();
  };
}

uiRegister("list", renderList);

/* ---------- 窄窗抽屉 + 桌面折叠：音阶库 ---------- */
function libSetOpen(on){
  const lib = document.getElementById("libPanel");
  if(!lib) return;
  const scrim = document.getElementById("libScrim");
  const btn = document.getElementById("btnLib");
  lib.classList.toggle("open", !!on);
  if(scrim) scrim.classList.toggle("on", !!on);
  if(btn) btn.setAttribute("aria-expanded", on ? "true" : "false");
  if(on){
    const cur = lib.querySelector(".row.a");
    if(cur) setTimeout(() => { try{ cur.scrollIntoView({ block: "nearest" }); }catch(_){} }, 80);
  }
}
function libIsOpen(){
  const lib = document.getElementById("libPanel");
  return !!(lib && lib.classList.contains("open"));
}
function closeLibOnNarrow(){
  if(window.matchMedia && matchMedia("(max-width:980px)").matches && libIsOpen()) libSetOpen(false);
}
(function bindLibToggle(){
  const btn = document.getElementById("btnLib");
  const scrim = document.getElementById("libScrim");
  const colBtn = document.getElementById("btnLibCollapse");
  if(btn) btn.onclick = () => libSetOpen(!libIsOpen());
  if(scrim) scrim.onclick = () => libSetOpen(false);
  if(colBtn) colBtn.onclick = () => {
    const next = !(typeof state !== "undefined" && state && state.libCollapsed);
    if(typeof store !== "undefined" && store && typeof store.set === "function"){
      store.set("libCollapsed", next);
    } else if(typeof state !== "undefined" && state){
      state.libCollapsed = next;
    }
    syncLibCollapseVisual(typeof state !== "undefined" ? state : { libCollapsed: next });
  };
})();

/* 列表键盘：上下键直接换音阶，不必用 Tab 走过一百多个可聚焦项 */
(function bindListKeys(){
  const box = document.getElementById("list");
  if(!box) return;
  box.tabIndex = 0;
  box.setAttribute("aria-label", "音阶列表：上下方向键切换音阶");
  box.addEventListener("keydown", e => {
    if(e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    const rows = [...box.querySelectorAll(".row")];
    if(!rows.length) return;
    e.preventDefault();
    let i = rows.findIndex(r => r.dataset.id === state.A);
    if(i < 0) i = 0;
    else if(e.key === "ArrowDown") i = Math.min(rows.length - 1, i + 1);
    else if(e.key === "ArrowUp") i = Math.max(0, i - 1);
    else if(e.key === "Home") i = 0;
    else if(e.key === "End") i = rows.length - 1;
    const id = rows[i].dataset.id;
    switchMode(id);
    const el = box.querySelector('.row[data-id="' + id + '"]');
    if(el) el.scrollIntoView({ block: "nearest" });
  });
})();
