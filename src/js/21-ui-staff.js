/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4c. 五线谱视图（纯绘制部分在 20-render-staff.js） ---------- */

let staffView = "scale";

function applyResponsiveStaffSvg(svg, r){
  if(!svg || !r) return;
  svg.setAttribute("viewBox", `0 0 ${r.W} ${r.H}`);
  svg.setAttribute("width", r.W);
  svg.setAttribute("height", r.H);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  if(svg.style){
    svg.style.maxWidth = "100%";
    svg.style.height = "auto";
  }
}

function renderStaff(){
  // 谱面整块重写前先撤掉旧的高亮定时器：否则播放途中换调式，剩余音符会点亮新谱面的错位
  if(typeof clearMarks === "function") clearMarks();
  const m = activeMode();
  const gs = staffView === "scale" ? staffScaleGroups() : staffChordGroups();
  const r = drawRows(gs, {slotW: staffView === "scale" ? 46 : 64, maxSlots: 8,
    keyNotes: modeKeyNotes(), mark: true});
  const svg = $("#staff");
  svg.innerHTML = r.markup;
  applyResponsiveStaffSvg(svg, r);
  $("#staffKey").textContent = `${m.cn} · 主音 ${curTonicName()} · 调号 ${keySigLabel(m, r.f)}`
    + (r.cost ? ` · 另 ${r.cost} 处临时记号` : "");
  $("#btnStaffScale").classList.toggle("on", staffView === "scale");
  $("#btnStaffChords").classList.toggle("on", staffView === "chords");
  bindStaffClicks();
  bindStaffHover();
  renderCharLine(m);
}

/* 点击五线谱上的音符/和弦直接试听（事件委托，只绑一次） */
function bindStaffClicks(){
  const svg = $("#staff");
  if(svg && !svg.dataset.clickWired){
    svg.dataset.clickWired = "1";
    svg.style.cursor = "pointer";
    svg.addEventListener("click", e => {
      const ch = e.target && e.target.closest ? e.target.closest(".ch[data-gi]") : null;
      if(!ch) return;
      const gi = parseInt(ch.dataset.gi, 10);
      if(!isFinite(gi)) return;
      if(typeof clearProgTimers === "function") clearProgTimers();
      const m = activeMode(), t = tonicObj();
      const arp = !!($("#arp") && $("#arp").checked);
      if(staffView === "scale"){
        const o = withTune({});
        const plan = planScale(m, t, o);
        const ev = plan[gi];
        if(!ev) return;
        const dur = Math.max(0.45, ev.dur || 0.45);
        playEvents([Object.assign({}, ev, {at: 0, dur: dur})], o.a4);
        markPlan([{at: 0, dur: dur}], () => gi);
      } else {
        const idx = clampDeg(gi, m);
        if(typeof store !== "undefined" && store.set) store.set("chord", idx);
        else state.chord = idx;
        state.chordEx = null;
        const cards = $("#cards");
        if(cards) cards.querySelectorAll(".card").forEach(x => x.classList.toggle("sel", +x.dataset.i === idx));
        document.querySelectorAll(".bch.on").forEach(b => b.classList.remove("on"));
        renderChordStaff();
        playDegree(m, idx, t, {arp: arp, voiced: true});
        markPlan([{at: 0, dur: 0.95}], () => idx);
      }
    });
  }
  const csvg = $("#chordStaff");
  if(csvg && !csvg.dataset.clickWired){
    csvg.dataset.clickWired = "1";
    csvg.style.cursor = "pointer";
    csvg.addEventListener("click", () => {
      if(typeof clearProgTimers === "function") clearProgTimers();
      const arp = !!($("#arp") && $("#arp").checked);
      if(state.chordEx && Array.isArray(state.chordEx.tones) && state.chordEx.tones.length){
        playChord(state.chordEx.root, state.chordEx.tones, {arp: arp});
        return;
      }
      const m = activeMode(), t = tonicObj();
      playDegree(m, clampDeg(state.chord || 0, m), t, {arp: arp, voiced: true});
    });
  }
}

/* 双向悬停高亮桥接：谱面悬停 -> 乐器（钢琴/吉他）亮键；乐器悬停 -> 谱面音符高亮 */
function parseMidisAttr(el){
  if(!el || !el.dataset || !el.dataset.midis) return [];
  return el.dataset.midis.split(",")
    .map(v => parseInt(v, 10))
    .filter(v => isFinite(v));
}

function emitStaffHoverMidi(midis, active, meta){
  const list = active && Array.isArray(midis) ? midis.filter(v => isFinite(v)) : [];
  const on = !!active && list.length > 0;
  if(typeof window === "undefined") return;
  if(typeof window.onStaffHoverMidi === "function"){
    try{ window.onStaffHoverMidi(list, on, meta || {source: "staff"}); }catch(_){}
  }
  if(typeof CustomEvent === "function" && typeof window.dispatchEvent === "function"){
    window.dispatchEvent(new CustomEvent("ml:hover-midi", {
      detail: {
        midis: list,
        midi: on ? list[0] : null,
        active: on,
        source: "staff",
        gi: meta && meta.gi != null ? meta.gi : null,
      },
    }));
  }
}

function highlightStaffMidi(midiOrList, on){
  if(typeof document === "undefined") return;
  const svg = $("#staff");
  if(!svg) return;
  svg.querySelectorAll(".ch.hl-hover").forEach(g => {
    g.classList.remove("hl-hover");
    if(!markTimers.length) g.classList.remove("hl");
  });
  const arr = Array.isArray(midiOrList)
    ? midiOrList.map(Number).filter(isFinite)
    : (typeof midiOrList === "number" && isFinite(midiOrList) ? [midiOrList] : []);
  if(on === false || !arr.length) return;
  const groups = Array.from(svg.querySelectorAll(".ch[data-midis]"));
  if(!groups.length) return;
  const midiSet = new Set(arr.map(v => Math.round(v)));
  const pcSet = new Set(arr.map(v => ((Math.round(v) % 12) + 12) % 12));
  let matched = groups.filter(g => parseMidisAttr(g).some(m => midiSet.has(m)));
  if(!matched.length){
    matched = groups.filter(g => parseMidisAttr(g).some(m => pcSet.has(((m % 12) + 12) % 12)));
  }
  matched.forEach(g => {
    g.classList.add("hl-hover");
    g.classList.add("hl");
  });
}

let staffHoverInboundWired = false;
function bindStaffHover(){
  const wireOne = (svg, tag) => {
    if(!svg || svg.dataset.hoverWired) return;
    svg.dataset.hoverWired = "1";
    let lastCh = null;
    const clearHover = () => {
      if(!lastCh) return;
      lastCh = null;
      emitStaffHoverMidi([], false, {source: tag, gi: null});
    };
    svg.addEventListener("mouseover", e => {
      const ch = e.target && e.target.closest ? e.target.closest(".ch[data-gi]") : null;
      if(ch === lastCh) return;
      if(!ch){ clearHover(); return; }
      lastCh = ch;
      const gi = parseInt(ch.dataset.gi, 10);
      const midis = parseMidisAttr(ch);
      if(midis.length){
        emitStaffHoverMidi(midis, true, {source: tag, gi: isFinite(gi) ? gi : null});
      }
    });
    svg.addEventListener("mouseleave", clearHover);
  };
  wireOne($("#staff"), "staff");
  wireOne($("#chordStaff"), "chordStaff");
  if(!staffHoverInboundWired && typeof window !== "undefined" && typeof window.addEventListener === "function"){
    staffHoverInboundWired = true;
    window.highlightStaffMidi = highlightStaffMidi;
    window.addEventListener("ml:hover-midi", e => {
      const d = e && e.detail;
      if(!d || d.source === "staff" || d.source === "chordStaff") return;
      const list = Array.isArray(d.midis) ? d.midis : (typeof d.midi === "number" ? [d.midi] : []);
      highlightStaffMidi(list, d.active !== false && list.length > 0);
    });
  }
}

/* 特征音那一行：把「这条音阶比本位多出来的音」写成人话，暖色和谱面上的染色对应 */
function renderCharLine(m){
  const el = $("#charLine");
  if(!el) return;
  if(staffView !== "scale"){ el.style.display = "none"; return; }
  el.style.display = "";
  const ch = charNotes(m);
  if(!ch.idx.length){
    el.innerHTML = `<span class="ck">特征音</span>没有 —— 它和本位${ch.refName}是同一个音集`;
    return;
  }
  const sp = spell(m, tonicObj());
  const names = ch.idx.map(i => sp[i].name).join(" ");
  el.innerHTML = `<span class="ck">特征音</span><b>${names}</b>`
    + ` 相对本位${ch.refName}改了 ${ch.idx.length} 个音（谱面上染成暖色）`;
}

/* 播放音阶时逐个点亮谱面：计划里的时间点是秒，换成定时器 */
let markTimers = [];
function clearMarks(){
  markTimers.forEach(t => clearTimeout(t));
  markTimers = [];
  if(typeof document === "undefined") return;
  const svg = $("#staff");
  if(svg) svg.querySelectorAll(".ch.hl").forEach(g => g.classList.remove("hl"));
  const dsvg = $("#deckStaff");
  if(dsvg) dsvg.querySelectorAll(".ch.hl").forEach(g => g.classList.remove("hl"));
}
function markPlan(plan, giOf){
  clearMarks();
  const svg = $("#staff");
  if(!svg || !plan || !plan.length) return;
  const groups = svg.querySelectorAll(".ch");
  if(!groups.length) return;
  const pick = giOf || (k => k);      // 谱面第 k 组 = 计划第 k 个音（末音是高八度主音）
  plan.forEach((e, k) => {
    const gi = pick(k);
    const t = setTimeout(() => {
      groups.forEach(g => g.classList.remove("hl"));
      svg.querySelectorAll(`.ch[data-gi="${gi}"]`).forEach(g => g.classList.add("hl"));
    }, Math.max(0, (e.at || 0) * 1000));
    markTimers.push(t);
  });
  const last = plan[plan.length - 1];
  markTimers.push(setTimeout(() => {
    groups.forEach(g => g.classList.remove("hl"));
  }, (last ? (last.at || 0) + (last.dur || 0.5) : 1) * 1000));
}

// 选中的和弦单独一行谱
function renderChordStaff(){
  if(state.chordEx){ renderOutsideStaff(state.chordEx); return; }
  const m = activeMode(), t = tonicObj(), sp = spell(m, t);
  const i = clampDeg(state.chord || 0, m);   // 切到音数更少的调式后别让 sp[i] 越界
  const c = chordOf(m, i);
  const v = chordVoicing(m, i);
  const r0 = 60 + t.pc + m.pcs[i];
  const sh = staffShift(r0, v.off);
  const li0 = sp[i].li;
  const midis = [];
  const notes = v.off.map((o, k) => {
    const midi = r0 + o + sh, j = v.degs[k];
    midis.push(midi);
    const octS = octaveFor(sp[j].li, midi);
    return Object.assign(pickSpelling(li0, r0, midi, {step: sp[j].li + 7*octS, li: sp[j].li, nacc: sp[j].nacc}), {midi});
  });
  const bassName = sp[v.degs[0]].name;
  const sym = (c.sym || "") + (v.inv > 0 ? "/" + bassName : "");
  const g = [{label: sp[i].roman, sub: sp[i].name + sym, midis, notes}];
  const r = drawStaff(g, {slotW: 120, scale: 2.0, keyNotes: modeKeyNotes(), mark: true});
  const svg = $("#chordStaff");
  svg.innerHTML = r.markup;
  applyResponsiveStaffSvg(svg, r);
  $("#chordStaffKey").textContent = `选中和弦 · ${sp[i].roman} · ${sp[i].name}${sym}`;
  const toneNames = notes.map(n => LETTERS[n.li] + accStr(n.nacc));
  $("#chordStaffHint").textContent = `${toneNames.join(" ")} · ${INV_LABEL[v.inv]} · ${v.open ? "开放排列" : "密集排列"}`;
  bindStaffClicks();
  bindStaffHover();
  syncVoicingUI();
}

/* 解析外部和弦自带的音名拼写（如增六和弦 F♯ / 降音 A♭ / 重升降），与目标 MIDI 匹配时优先保留，
   避免增六和弦的 ♯4 被按三度叠置错拼成 ♭5（例如 Ab–C–F# 错写成 Ab–C–Gb）。 */
function parseOutsideNoteSpelling(name, midi){
  if(typeof name !== "string" || !name.length || !isFinite(midi)) return null;
  const s = name.trim();
  const li = LETTERS.indexOf(s[0]);
  if(li < 0) return null;
  const tail = s.slice(1).replace(/♮/g, "");
  let acc = 0;
  for(const ch of tail){
    if(ch === "#" || ch === "♯") acc += 1;
    else if(ch === "b" || ch === "♭") acc -= 1;
    else if(ch === "𝄪" || ch === "x") acc += 2;
    else if(ch === "𝄫") acc -= 2;
    else return null;
  }
  if(Math.abs(acc) > 2) return null;
  const basePc = LPC[LETTERS[li]];
  if((((basePc + acc) % 12) + 12) % 12 !== (((midi % 12) + 12) % 12)) return null;
  const oct = Math.round((midi - basePc - acc) / 12) - 1;
  return {step: li + 7 * oct, li: li, nacc: acc, midi: midi};
}

function outsideChordMeta(ex, nameList, m){
  const kind = (ex && (ex.kind || ex.cat)) || "borrow";
  const fromTxt = ex && ex.from ? String(ex.from) : "平行调";
  const targetTxt = ex && ex.target ? String(ex.target) : "目标级数";
  const roman = (ex && ex.roman) ? String(ex.roman) : "";
  let kindCn;
  if(kind === "secondary") kindCn = "副属和弦";
  else if(kind === "secDim") kindCn = (ex.ivs && ex.ivs.length <= 3) ? "副导和弦" : "副导七和弦";
  else if(kind === "tritoneSub") kindCn = "三全音代理";
  else if(kind === "neapolitanAug6"){
    kindCn = roman === "bII6" ? "那不勒斯六和弦" : (/\+6/.test(roman) ? "增六和弦" : "那不勒斯与增六");
  } else if(kind === "modalInterchange"){
    kindCn = ex.fromCn ? ("调式互借 · " + String(ex.fromCn)) : "调式互借";
  } else if(kind === "negative"){
    kindCn = ex.sourceRoman ? ("负和声镜像 · 原 " + String(ex.sourceRoman)) : "负和声镜像";
  } else {
    kindCn = "借用 · " + fromTxt;
  }

  let hint;
  if(ex && ex.tip){
    hint = `${nameList} · ${ex.tip}${ex.resolveTo ? "（常解决至 " + ex.resolveTo + "）" : ""}`;
  } else if(kind === "secondary"){
    hint = `${nameList}${ex.target ? " · 用在 " + targetTxt + " 之前" : " · 离调属七解决"}`;
  } else if(kind === "secDim"){
    hint = `${nameList}${ex.target ? " · 半音导引至 " + targetTxt : " · 副导七解决"}`;
  } else if(kind === "tritoneSub"){
    hint = `${nameList}${ex.target ? " · 三全音代理解决至 " + targetTxt : " · 低音半音下行解决"}`;
  } else if(kind === "neapolitanAug6"){
    hint = `${nameList} · 戏剧性下属前导，常解决至 V`;
  } else if(kind === "modalInterchange"){
    hint = `${nameList} · 借自${ex.fromCn ? String(ex.fromCn) : "教会调式"}的色彩和弦`;
  } else if(kind === "negative"){
    hint = `${nameList} · 沿主属中轴镜像翻转的负和声`;
  } else {
    hint = `${nameList} · ${m ? m.cn : "本调式"} 里没有这几个音`;
  }
  return {kindCn, hint};
}

/* 借来的和弦 / 副属与高阶和声：同样一行谱，优先采用 ex.names 自带拼写（确保增六和弦 ♯4 不错拼为 ♭5），
   缺失时再按根音做三度叠置（C 上的 ♭VII 写成 Bb–D–F，不会变成 A#）。 */
function renderOutsideStaff(ex){
  if(!ex) return;
  const m = activeMode();
  const rootPc = ((parseInt(ex.root, 10) || 0) % 12 + 12) % 12;
  const base = 60 + rootPc;
  // URL/备份里的 ex 可能没带拼写（names:[]）或含非字母首字，回退到 CHROM[rootPc] 推导根音字母，避免 li=-1/NaN 或五重降号
  const rawFirst = (ex.names && ex.names[0] != null) ? String(ex.names[0])[0] : "";
  const parsedLi = LETTERS.indexOf(rawFirst);
  const li0 = parsedLi >= 0 ? parsedLi : Math.max(0, LETTERS.indexOf((CHROM[rootPc] || "C")[0]));
  let ivs = Array.isArray(ex.ivs) ? ex.ivs.filter(v => isFinite(+v)).map(v => Math.max(-24, Math.min(36, Math.round(+v)))) : [];
  if(!ivs.length && Array.isArray(ex.tones) && ex.tones.length){
    let prev = -1;
    ivs = ex.tones.map(p => {
      let iv = (((parseInt(p, 10) || 0) - rootPc) % 12 + 12) % 12;
      while(iv <= prev) iv += 12;
      prev = iv;
      return iv;
    });
  }
  const sh = ivs.length ? staffShift(base, ivs) : 0;
  const midis = ivs.map(iv => base + iv + sh);
  const notes = ivs.map((iv, idx) => {
    const midi = midis[idx];
    const fromName = (Array.isArray(ex.names) && ex.names[idx] != null)
      ? parseOutsideNoteSpelling(ex.names[idx], midi)
      : null;
    return fromName || Object.assign(spellTone(li0, base, midi), {midi: midi});
  });
  const roman = ex.roman || "";
  const symbol = ex.symbol || ex.name || "";
  const g = notes.length ? [{label: roman, sub: symbol, midis: midis, notes: notes}] : [];
  const r = drawStaff(g, {slotW: 120, scale: 2.0, keyNotes: modeKeyNotes(), mark: true});
  const svg = $("#chordStaff");
  svg.innerHTML = r.markup;
  applyResponsiveStaffSvg(svg, r);
  const nameList = (Array.isArray(ex.names) && ex.names.length)
    ? ex.names.join(" ")
    : notes.map(n => LETTERS[n.li] + accStr(n.nacc)).join(" ");
  const meta = outsideChordMeta(ex, nameList, m);
  $("#chordStaffKey").textContent = `${meta.kindCn}${roman ? " · " + roman : ""}${symbol ? " · " + symbol : ""}`;
  $("#chordStaffHint").textContent = meta.hint;
  bindStaffClicks();
  bindStaffHover();
}

uiRegister("staff", renderStaff);
uiRegister("chordStaff", renderChordStaff);
/* 音色/律制按钮的状态（按钮长什么样由这里定，逻辑由 60-main 绑） */
function syncTuneUI(){
  document.querySelectorAll("[data-tuning]").forEach(b =>
    b.classList.toggle("on", b.dataset.tuning === (state.tuning || "et")));
  const d = $("#btnDrone");
  if(d){
    d.classList.toggle("on", !!state.drone);
    d.setAttribute("aria-pressed", state.drone ? "true" : "false");
    d.textContent = state.drone ? "持续主音 · 开" : "持续主音";
  }
  const fl = $("#freqLine");
  if(fl) fl.classList.toggle("just", (state.tuning || "et") === "just");
}
