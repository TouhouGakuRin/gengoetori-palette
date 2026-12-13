/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4c. 主区：标题徽标 / 乐器视图 / 五声预设 / 和弦卡 / 7 类高阶和声 ---------- */

// 换了调式、主音或和弦音数，「借来的和弦」里选中的那个就作废
let outsideStamp = "";
let activeHarmCat = "borrowed";

const HARM_TABS = [
  { id: "borrowed",         label: "平行调借用" },
  { id: "secondary",        label: "副属" },
  { id: "secDim",           label: "副导七" },
  { id: "tritoneSub",       label: "三全音代理" },
  { id: "neapolitanAug6",   label: "那不勒斯与增六" },
  { id: "modalInterchange", label: "调式互借" },
  { id: "negative",         label: "负和声镜像" },
];

function chordFunctionTag(m, degIdx){
  if(degIdx === 0) return { text: "主·稳定", cls: "fn-tonic" };
  const n = m.pcs.length;
  if(n === 7){
    if(degIdx === 3 || degIdx === 1) return { text: "下属·推进", cls: "fn-sub" };
    if(degIdx === 4) return { text: "属·回归", cls: "fn-dom" };
    if(degIdx === 6) return { text: "导·紧张", cls: "fn-dom" };
    if(degIdx === 5) return { text: "主·副主", cls: "fn-tonic" };
    return { text: "色彩·过渡", cls: "fn-bor" };
  }
  const rel = ((m.pcs[degIdx] % 12) + 12) % 12;
  if(rel === 5 || rel === 2) return { text: "下属·推进", cls: "fn-sub" };
  if(rel === 7) return { text: "属·回归", cls: "fn-dom" };
  if(rel === 11 || rel === 10 || rel === 6) return { text: "导·紧张", cls: "fn-dom" };
  return { text: "色彩·过渡", cls: "fn-bor" };
}

function renderInstrumentBox(m, t, sp, $){
  const instView = (state.instView === "guitar" || state.instView === "strip") ? state.instView : "piano";
  const seg = $("#segInst");
  if(seg){
    seg.querySelectorAll("[data-inst]").forEach(b => {
      const on = b.dataset.inst === instView;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if(!seg.dataset.wired){
      seg.dataset.wired = "1";
      seg.addEventListener("click", e => {
        const b = e.target.closest("[data-inst]");
        if(!b) return;
        store.set("instView", b.dataset.inst);
        renderAll();
      });
    }
  }

  const mount = $("#instMount");
  const stripBox = $("#strip");

  // 收集当前选中和弦的绝对音高类及组成音角色表（根/3音/5音/7音）
  const ROLE_LABELS = ["根", "3音", "5音", "7音"];
  let chordPcs = [];
  const chordMap = {};
  if(state.chordEx && Array.isArray(state.chordEx.tones)){
    chordPcs = state.chordEx.tones.map(p => ((p % 12) + 12) % 12);
    chordPcs.forEach((abs, idx) => {
      if(chordMap[abs] === undefined) chordMap[abs] = ROLE_LABELS[idx] || (idx + 1) + "音";
    });
  } else {
    const c = chordOf(m, clampDeg(state.chord || 0, m));
    if(c && Array.isArray(c.tones)){
      chordPcs = c.tones.map(p => ((t.pc + p) % 12 + 12) % 12);
      chordPcs.forEach((abs, idx) => {
        if(chordMap[abs] === undefined) chordMap[abs] = ROLE_LABELS[idx] || (idx + 1) + "音";
      });
    }
  }

  if(mount && typeof renderInstrumentStrip === "function" && instView !== "strip"){
    mount.hidden = false;
    mount.classList.toggle("hidden", false);
    if(stripBox){
      stripBox.hidden = true;
      stripBox.classList.toggle("hidden", true);
    }
    renderInstrumentStrip(mount, {
      mode: instView,
      modeObj: m,
      tonic: t,
      chordPcs,
      chordMap,
      oct: state.oct || 0,
      a4: state.a4 || 440,
      tuning: state.tuning || "et",
      staffEl: $("#staff"),
    });
    return;
  }

  if(mount){
    mount.hidden = true;
    mount.classList.toggle("hidden", true);
  }
  if(!stripBox) return;
  stripBox.hidden = false;
  stripBox.classList.toggle("hidden", false);

  // 经典 13 格半音条（主音 -> 高八度主音）
  let strip = "";
  const octShift = (state.oct || 0) * 12;
  const just = state.tuning === "just" && typeof justFreq === "function";
  for(let i = 0; i <= 12; i++){
    const pc = (t.pc + i) % 12;
    const rel = i === 12 ? 0 : i;
    const degIdx = m.pcs.indexOf(rel);
    const inS = degIdx >= 0;
    const deg = inS ? (i === 12 ? sp[degIdx].roman + "′" : sp[degIdx].roman) : "·";
    const nm = inS ? sp[degIdx].name : CHROM[pc];
    const isTonic = i === 0 || i === 12;
    const black = [1, 3, 6, 8, 10].includes(pc);
    const midi = 48 + t.pc + i;
    const hz = just ? justFreq(midi + octShift, t.pc, state.a4) : freqOf(midi + octShift, state.a4);
    strip += `<div class="cell${inS?" in":""}${isTonic?" tonic":""}${black?" black":""}" tabindex="0" role="button" data-midi="${midi}" title="${nm} · ${hz.toFixed(2)} Hz">`
      + `<div class="deg">${deg}</div><div class="nm">${nm}</div><div class="tick"></div></div>`;
  }
  stripBox.innerHTML = strip;
  if(!stripBox.dataset.wired){
    stripBox.dataset.wired = "1";
    const playCell = el => {
      audio(); stopVoices();
      tone(+el.dataset.midi + (state.oct || 0) * 12, 0, 0.6, 1);
    };
    stripBox.addEventListener("click", e => {
      const el = e.target.closest(".cell");
      if(el) playCell(el);
    });
    stripBox.addEventListener("keydown", e => {
      if(e.key !== "Enter" && e.key !== " ") return;
      const el = e.target.closest(".cell");
      if(!el) return;
      e.preventDefault();
      playCell(el);
    });
  }
}

function renderDetail(env){
  const { $, state, byId, tonicObj } = env;
  const m = activeMode(), t = tonicObj(), sp = spell(m, t);
  const br = brightness(m);

  const stamp = m.id + "|" + t.pc + "|" + (state.voicing || "7");
  if(stamp !== outsideStamp){
    // 首轮渲染的 stamp 必然变化，别把刚从 URL hash 解出来的借用和弦清掉
    if(typeof chordExPending !== "undefined" && chordExPending) chordExPending = false;
    else state.chordEx = null;
    outsideStamp = stamp;
  }

  const mt = $("#mTitle");
  if(mt) mt.innerHTML = `${escapeHtml(m.cn)}<small>${escapeHtml(m.n)} · 主音 ${noteName(t.li, t.acc)}</small>`;

  // 中国五声：七声一键预设 + 旋宫 + 偏音（只在这个调式出现）
  const po = $("#pentaOpts");
  if(po){
    const isPen = m.pentRot !== undefined;
    po.classList.toggle("hidden", !isPen);
    if(!isPen) po.innerHTML = "";
    if(isPen){
      const b4 = state.b4 || 0, b7 = state.b7 || 0;
      const qOK = m.pcs.length === 5;
      const model = qOK && state.pentaChord === "quintal" ? "quintal" : "tertian";
      const presets = (typeof PENTA_PRESETS !== "undefined" && Array.isArray(PENTA_PRESETS)) ? PENTA_PRESETS : [];
      const presetBtns = `<button type="button" data-preset="pure" class="${b4 === 0 && b7 === 0 ? "on" : ""}" title="不含偏音的传统五声">纯五声</button>`
        + presets.map(p =>
            `<button type="button" data-preset="${p.id}" class="${b4 === p.b4 && b7 === p.b7 ? "on" : ""}" title="${escapeHtml(p.desc || "")}">${escapeHtml(p.name)}</button>`
          ).join("");
      po.innerHTML = `<div class="pgrp" id="pentaPresets"><span class="plab">七声预设</span>${presetBtns}</div>`
        + `<div class="pgrp"><span class="plab">旋宫</span>`
        + PENTA_NAMES.map((nm, i) => `<button type="button" data-pen="${PENTA_IDS[i]}" class="${PENTA_IDS[i] === state.A ? "on" : ""}">${nm}调式</button>`).join("")
        + `</div><div class="pgrp"><span class="plab">偏音 · 清角一侧</span>`
        + [[0, "无"], [5, "清角"], [6, "变徵"]].map(([v, nm]) => `<button type="button" data-b4="${v}" class="${v === b4 ? "on" : ""}">${nm}</button>`).join("")
        + `</div><div class="pgrp"><span class="plab">偏音 · 变宫一侧</span>`
        + [[0, "无"], [10, "闰"], [11, "变宫"]].map(([v, nm]) => `<button type="button" data-b7="${v}" class="${v === b7 ? "on" : ""}">${nm}</button>`).join("")
        + `</div><div class="pgrp"><span class="plab">和弦构成</span>`
        + [["tertian", "三度叠置"], ["quintal", "五度叠置"]].map(([v, nm]) =>
            `<button type="button" data-model="${v}" class="${v === model ? "on" : ""}"`
            + (v === "quintal" && !qOK
                ? ` disabled title="加偏音后是 ${m.pcs.length} 声；五度叠置只适用于纯五声，现在按三度叠置"`
                : "")
            + `>${nm}</button>`).join("")
        + `</div>`;
    }
  }

  const ct = $("#cardsTitle");
  if(ct) ct.textContent = cardsTitleText(state.voicing || "7");
  if(typeof syncVoicingLabel === "function") syncVoicingLabel();
  const n = m.pcs.length, num = n === 7 ? "七个" : n + " 个";
  const bt = $("#btnStaffChords"); if(bt) bt.textContent = `${num}和弦`;
  const bp = $("#btnProg");
  if(bp){
    const playIco = typeof icon === "function" ? icon("play") : "";
    bp.innerHTML = `${playIco} 播放${num}和弦`;
  }

  // 乐谱扉页式克制副题（去 AI 味：告别 11 枚彩虹胶囊，改为自然分栏排印 + 唯一特征音轻提示签）
  const hept = m.pcs.length === 7;
  const originTxt = m.origin.cn + (m.rot ? " · 第 " + m.rot + " 旋法" : "");
  const moodParts = [m.colorCn, m.style, m.mood].filter(Boolean);
  const formula = sp.map(s => hept ? accStr(s.acc) + (s.i + 1) : s.name.replace(/[^A-G#b]/g, "")).join(" ");
  const structParts = [
    `<span class="meta-mono">${escapeHtml(formula)}</span>`,
    m.rankN ? `亮度 #${m.rankN}/${MODES.length}` : "",
    `三全音 ${tritones(m.pcs)}`,
    `主和弦 ${escapeHtml(chordOf(m, 0).sym || "大三")}`,
  ].filter(Boolean);

  let charPill = "";
  if(typeof charNotes === "function"){
    const ch = charNotes(m);
    if(ch && Array.isArray(ch.idx) && ch.idx.length){
      const cNames = ch.idx.map(idx => sp[idx] ? `${sp[idx].roman} (${sp[idx].name})` : "").filter(Boolean);
      if(cNames.length){
        charPill = `<span class="meta-char"><i class="meta-dot"></i>特征音 ${escapeHtml(cNames.join(" · "))}</span>`;
      }
    }
  }
  const mb = $("#mBadges");
  if(mb){
    mb.innerHTML = `<span class="meta-grp">${escapeHtml(originTxt)}</span>`
      + `<span class="meta-sep" aria-hidden="true">|</span>`
      + `<span class="meta-grp">${escapeHtml(moodParts.join(" · "))}</span>`
      + `<span class="meta-sep" aria-hidden="true">|</span>`
      + `<span class="meta-grp">${structParts.join(" · ")}</span>`
      + charPill;
  }

  const noteEl = $("#mNote");
  if(noteEl){
    noteEl.innerHTML = `<span class="src">${escapeHtml(m.origin.cn)}</span> —— ${escapeHtml(m.origin.note)}<br>${escapeHtml(m.about)}`;
    noteEl.classList.remove("hidden");
  }

  // 乐器可视化区（钢琴键盘 / 吉他指板 / 半音条）
  renderInstrumentBox(m, t, sp, $);

  // 本位和弦卡（带初学者中文功能标签 + icon("plus") 送槽）
  let cards = "";
  const nDeg = m.pcs.length;
  const plusIco = typeof icon === "function" ? icon("plus") : "+";
  for(let i = 0; i < nDeg; i++){
    const c = chordOf(m, i), s = sp[i];
    const li0 = s.li, rootMidi = 60 + s.abs;
    const names = c.tones.map(pc => {
      const abs = (t.pc + pc) % 12;
      const midi = rootMidi + ((abs - s.abs + 12) % 12);
      const k = sp.find(x => x.abs === abs);
      const alt = k ? {step: 0, li: k.li, nacc: k.nacc} : null;
      const nt = pickSpelling(li0, rootMidi, midi, alt);
      return LETTERS[nt.li] + accStr(nt.nacc);
    });
    const fn = chordFunctionTag(m, i);
    cards += `<div class="card${i===0?" tonic-card":""}${i===state.chord && !state.chordEx?" sel":""}" tabindex="0" role="button" data-i="${i}">`
      + `<button type="button" class="add" data-add="${i}" title="加到进行台" aria-label="将 ${s.roman} ${s.name}${c.sym} 加到进行台">${plusIco}</button>`
      + `<div class="deg">${s.roman}</div>`
      + `<div class="nm">${s.name}${c.sym}</div>`
      + `<div class="nt">${names.join(" ")}</div>`
      + `<span class="fn-tag ${fn.cls}">${fn.text}</span>`
      + `</div>`;
  }
  const cardsBox = $("#cards");
  if(cardsBox){
    cardsBox.innerHTML = cards;
    if(!cardsBox.dataset.wired){
      cardsBox.dataset.wired = "1";
      const pickCard = el => {
        if(typeof clearProgTimers === "function") clearProgTimers();
        const i = +el.dataset.i;
        const curM = activeMode(), curT = tonicObj();
        store.set("chord", i);
        state.chordEx = null;
        cardsBox.querySelectorAll(".card").forEach(x => x.classList.toggle("sel", +x.dataset.i === i));
        document.querySelectorAll(".bch.on").forEach(b => b.classList.remove("on"));
        renderChordStaff();
        renderInstrumentBox(curM, curT, spell(curM, curT), $);
        playDegree(curM, i, curT, { arp: $("#arp") ? $("#arp").checked : false, voiced: true });
      };
      cardsBox.addEventListener("click", e => {
        const addBtn = e.target.closest(".add");
        if(addBtn){
          e.stopPropagation();
          if(typeof deckAddDeg === "function") deckAddDeg(+addBtn.dataset.add);
          return;
        }
        const el = e.target.closest(".card");
        if(el) pickCard(el);
      });
      cardsBox.addEventListener("keydown", e => {
        if(e.key !== "Enter" && e.key !== " ") return;
        if(e.target.closest && e.target.closest(".add")) return;
        const el = e.target.closest(".card");
        if(!el) return;
        e.preventDefault();
        pickCard(el);
      });
    }
  }

  renderOutside(m, t);

  // 最近邻三个调式
  const nearBox = $("#nearList");
  if(nearBox){
    const near = MODES.filter(x => x.id !== m.id)
      .map(x => ({ x, d: distance(m, x).score }))
      .sort((p, q) => p.d - q.d).slice(0, 3);
    nearBox.innerHTML = near.map(({ x, d }) =>
      `<div class="nr" tabindex="0" role="button" data-id="${x.id}"><b>${escapeHtml(x.cn)}</b><span>${escapeHtml(x.n)} · 距离 ${d.toFixed(1)}</span></div>`
    ).join("");
    if(!nearBox.dataset.wired){
      nearBox.dataset.wired = "1";
      nearBox.addEventListener("click", e => {
        const el = e.target.closest(".nr");
        if(el) switchMode(el.dataset.id);
      });
      nearBox.addEventListener("keydown", e => {
        if(e.key !== "Enter" && e.key !== " ") return;
        const el = e.target.closest(".nr");
        if(!el) return;
        e.preventDefault();
        switchMode(el.dataset.id);
      });
    }
  }
}

/* 负和声镜像轴对照条（6 组主属对称映射） */
function renderNegAxis(t){
  const el = $("#negAxis");
  if(!el) return;
  if(activeHarmCat !== "negative"){
    el.hidden = true;
    el.classList.toggle("hidden", true);
    return;
  }
  el.hidden = false;
  el.classList.toggle("hidden", false);
  const tpc = ((t.pc % 12) + 12) % 12;
  const mirror = p => (((2 * tpc + 7 - p) % 12) + 12) % 12;
  const pName = pc => (typeof CHROM_FLAT !== "undefined" ? CHROM_FLAT[pc] : CHROM[pc]);
  const axisL = pName((tpc + 3) % 12);
  const axisR = pName((tpc + 4) % 12);
  const pairs = [];
  const seen = new Set();
  for(let i = 0; i < 12; i++){
    const a = (tpc + i) % 12;
    const b = mirror(a);
    const key = Math.min(a, b) + "-" + Math.max(a, b);
    if(seen.has(key)) continue;
    seen.add(key);
    pairs.push(`<span class="neg-pair"><b>${pName(a)}</b><i>↔</i><b>${pName(b)}</b></span>`);
  }
  el.innerHTML = `<span class="neg-head">镜像中轴 ${axisL} / ${axisR}</span><div class="neg-pairs">${pairs.join("")}</div>`;
}

/* 7 标签高阶和声工作台（联动 extendedHarmony()） */
function renderOutside(m, t){
  const g1 = $("#borrowGrid");
  if(!g1) return;
  const size = (state.voicing || "7") === "3" ? 3 : 4;
  const tabsEl = $("#harmTabs");
  const plusIco = typeof icon === "function" ? icon("plus") : "+";
  const empty = msg => `<div class="bempty">${msg}</div>`;
  const notHept = m.pcs.length !== 7;
  const sel = state.chordEx;

  // 新版 7 标签高阶和声工作台
  if(tabsEl && typeof extendedHarmony === "function"){
    const secGrp = $("#secondGroup");
    if(secGrp){
      secGrp.hidden = true;
      secGrp.classList.toggle("hidden", true);
    }
    const ext = extendedHarmony(m, t, size);
    const curTab = HARM_TABS.find(tb => tb.id === activeHarmCat) || HARM_TABS[0];
    const bt = $("#borrowFromTitle");
    if(bt){
      if(activeHarmCat === "borrowed" && typeof parallelScale === "function"){
        const par = parallelScale(m);
        bt.textContent = par ? `平行调借用 · ${par.cn}` : curTab.label;
      } else {
        bt.textContent = curTab.label;
      }
    }
    if(!tabsEl.querySelector("[data-hcat]")){
      tabsEl.innerHTML = HARM_TABS.map(tb =>
        `<button type="button" class="htab${tb.id === activeHarmCat ? " on" : ""}" data-hcat="${tb.id}" aria-pressed="${tb.id === activeHarmCat ? "true" : "false"}">${tb.label} <span class="hcnt"></span></button>`
      ).join("");
    }
    tabsEl.querySelectorAll("[data-hcat]").forEach(btn => {
      const cat = btn.dataset.hcat;
      const on = cat === activeHarmCat;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      const cnt = btn.querySelector(".hcnt");
      if(cnt){
        const list = ext[cat] || [];
        cnt.textContent = list.length ? String(list.length) : "";
      }
    });
    if(!tabsEl.dataset.wired){
      tabsEl.dataset.wired = "1";
      tabsEl.addEventListener("click", e => {
        const btn = e.target.closest("[data-hcat]");
        if(!btn) return;
        activeHarmCat = btn.dataset.hcat || "borrowed";
        renderOutside(activeMode(), tonicObj());
      });
    }

    renderNegAxis(t);

    const list = ext[activeHarmCat] || [];
    const card = (x, idx) => {
      const isOn = !!(sel && sel.key === x.key && sel.kind === x.kind);
      const resHtml = x.resolveTo ? `<span class="res-pill">→ ${escapeHtml(x.resolveTo)}</span>` : "";
      const tipHtml = x.tip ? `<span class="btip">${escapeHtml(x.tip)}</span>` : "";
      const titleParts = [
        [x.roman, x.symbol || x.name].filter(Boolean).join(" "),
        x.resolveTo ? `→ ${x.resolveTo}` : "",
        (x.names || []).join(" "),
        x.tip || "",
      ].filter(Boolean);
      return `<button type="button" class="bch${x.kind === "secondary" ? " sec" : ""}${isOn ? " on" : ""}" data-idx="${idx}" data-key="${x.key}" data-kind="${x.kind}" title="${escapeHtml(titleParts.join(" · "))}">`
        + `<span class="add" title="加到进行台">${plusIco}</span>`
        + `<div class="bch-top"><b>${escapeHtml(x.roman)}</b>${resHtml}</div>`
        + `<u>${escapeHtml(x.symbol || x.name)}</u>`
        + `<s>${escapeHtml((x.names || []).join(" "))}</s>`
        + tipHtml
        + `</button>`;
    };

    g1.innerHTML = notHept
      ? empty("只有七声音阶才适用高阶功能借用与负和声变换")
      : (list.length ? list.map(card).join("") : empty("当前调式在此分类下没有新的调外和弦"));

    g1._harmItems = list;
    if(!g1.dataset.harmWired){
      g1.dataset.harmWired = "1";
      g1.addEventListener("click", ev => {
        const el = ev.target.closest(".bch");
        if(!el) return;
        const items = g1._harmItems || [];
        const x = items[+el.dataset.idx];
        if(!x) return;
        if(ev.target.closest && ev.target.closest(".add")){
          ev.stopPropagation();
          if(typeof deckAddEx === "function") deckAddEx(x);
          return;
        }
        state.chordEx = x;
        g1.querySelectorAll(".bch").forEach(b => b.classList.remove("on"));
        el.classList.add("on");
        const cardsBox = $("#cards");
        if(cardsBox) cardsBox.querySelectorAll(".card").forEach(c => c.classList.remove("sel"));
        renderChordStaff();
        renderInstrumentBox(activeMode(), tonicObj(), spell(activeMode(), tonicObj()), $);
        playChord(x.root, x.tones, { arp: $("#arp") ? $("#arp").checked : false });
      });
    }
    return;
  }

  // 向下兼容旧版双栏 DOM（无 #harmTabs 时）
  const g2 = $("#secondGrid");
  const o = outsideChords(m, t, size);
  const bt = $("#borrowFromTitle");
  if(bt) bt.textContent = o.parallel.cn;
  const card = x => {
    const titleParts = [
      [x.roman, x.symbol].filter(Boolean).join(" "),
      (x.names || []).join(" "),
    ].filter(Boolean);
    return `<button type="button" class="bch${x.kind === "secondary" ? " sec" : ""}${sel && sel.key === x.key && sel.kind === x.kind ? " on" : ""}" data-key="${x.key}" data-kind="${x.kind}" title="${escapeHtml(titleParts.join(" · "))}">`
      + `<span class="add" title="加到进行台">${plusIco}</span>`
      + `<b>${escapeHtml(x.roman)}</b><u>${escapeHtml(x.symbol)}</u><s>${escapeHtml(x.names.join(" "))}</s></button>`;
  };

  g1.innerHTML = notHept ? empty("只有七声音阶才谈得上平行调借用")
    : (o.borrow.length ? o.borrow.map(card).join("") : empty("这条音阶的另一侧和它重合，借不出新和弦"));
  if(g2) g2.innerHTML = notHept ? empty("只有七声音阶才有副属和弦")
    : (o.second.length ? o.second.map(card).join("") : empty("没有副属和弦可用"));

  const items = o.borrow.concat(o.second);
  [g1, g2].forEach(box => {
    if(!box) return;
    box.querySelectorAll(".bch").forEach(el => {
      el.onclick = ev => {
        const x = items.find(y => y.key === el.dataset.key && y.kind === el.dataset.kind);
        if(!x) return;
        if(ev.target.closest && ev.target.closest(".add")){
          if(typeof deckAddEx === "function") deckAddEx(x);
          return;
        }
        state.chordEx = x;
        document.querySelectorAll(".bch").forEach(b => b.classList.remove("on"));
        el.classList.add("on");
        const cardsBox = $("#cards");
        if(cardsBox) cardsBox.querySelectorAll(".card").forEach(c => c.classList.remove("sel"));
        renderChordStaff();
        playChord(x.root, x.tones, { arp: $("#arp") ? $("#arp").checked : false });
      };
    });
  });
}

uiRegister("detail", renderDetail);
