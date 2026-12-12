/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4d. A/B 对比：下拉框 + 差异面板 ---------- */

function renderSelects(env){
  const { $, state } = env;
  const selA = $("#selA"), selB = $("#selB");
  if(!selA || !selB) return;
  if(!selA.options || !selA.options.length){
    const opts = MODES.map(m => `<option value="${m.id}">${m.cn} · ${m.n}</option>`).join("");
    selA.innerHTML = opts;
    selB.innerHTML = opts;
  }
  selA.value = state.A;
  selB.value = state.B;
}

/* A/B 对比与「试听差异」看的是同一条音阶：旋宫偏音、变形滑杆都算进去，
   否则面板说「A 多一个音」，耳朵听到的却是没加偏音的那条（AUD-L9）。
   变形后两个级数可能滑到同一个音高，比较前按音高去重，免得「A 独有 N 个」把同一个音数两遍。 */
function compareModeA(){
  const m = (typeof activeMode === "function") ? activeMode()
    : (typeof byId === "function" ? byId(state.A) : null);
  if(!m || !m.pcs) return m;
  const seen = new Set(), pcs = [], degNames = [];
  for(let i = 0; i < m.pcs.length; i++){
    const p = m.pcs[i];
    if(seen.has(p)) continue;
    seen.add(p); pcs.push(p);
    if(m.degNames) degNames.push(m.degNames[i]);
  }
  const out = Object.assign({}, m, {pcs});
  if(m.degNames) out.degNames = degNames;
  return out;
}

function renderCompare(env){
  const { $, state, byId, tonicObj } = env;
  const body = $("#cmpBody");
  if(!body) return;
  const a = compareModeA() || byId(state.A), b = byId(state.B), d = distance(a, b), t = tonicObj();
  if(!a || !b) return;
  const spA = spell(a, t), spB = spell(b, t);

  const onlyA = a.pcs.filter(p => !b.pcs.includes(p));
  const onlyB = b.pcs.filter(p => !a.pcs.includes(p));
  const shared = a.pcs.filter(p => b.pcs.includes(p));
  // a.pcs / b.pcs 是相对主音的音程，spell() 的 abs 是绝对音高，取音名前必须先换回相对值
  const rel = s => ((s.abs - t.pc) % 12 + 12) % 12;
  const nm = pc => {
    const s = spA.find(x => rel(x) === pc) || spB.find(x => rel(x) === pc);
    return s ? s.name : CHROM[(pc + t.pc) % 12];
  };

  const isMorph = typeof morphActive === "function" && morphActive();
  const isPentaAlt = a.pentRot != null && ((state.b4 || 0) !== 0 || (state.b7 || 0) !== 0);
  const aTag = isMorph ? "（已变形）" : (isPentaAlt ? "（含偏音）" : "");

  // 共同和弦转调桥（Pivot Chords）：找 A、B 两调式在当前和弦音数下完全重合的本位和弦
  const pivots = [];
  const bMap = new Map();
  for(let j = 0; j < b.pcs.length; j++){
    const cb = chordOf(b, j, state.voicing);
    const sig = cb.tones.slice().sort((x, y) => x - y).join(",");
    if(!bMap.has(sig)) bMap.set(sig, { j, c: cb, s: spB[j] });
  }
  for(let i = 0; i < a.pcs.length; i++){
    const ca = chordOf(a, i, state.voicing);
    const sig = ca.tones.slice().sort((x, y) => x - y).join(",");
    const hit = bMap.get(sig);
    if(hit){
      pivots.push(`${spA[i].roman}→${hit.s.roman} (${spA[i].name}${ca.sym})`);
    }
  }

  const selA = $("#selA"), selB = $("#selB");
  if(selA) selA.value = a.id;
  if(selB) selB.value = b.id;

  const btnAB = $("#btnAB");
  if(btnAB && !btnAB.querySelector("svg") && typeof icon === "function"){
    btnAB.innerHTML = `${icon("play")} 试听差异`;
  }

  const cmpIco = typeof icon === "function" ? icon("compare") + " " : "";
  const linkIco = typeof icon === "function" ? icon("link") + " " : "";
  const esc = typeof escapeHtml === "function" ? escapeHtml : s => String(s == null ? "" : s);

  body.innerHTML = `
    <div class="box"><h4>${cmpIco}距离</h4><p class="big">${d.pct}<span style="font-size:12px;color:var(--dim2)"> / 100</span></p>
      <p style="color:var(--dim2);font-size:12px">A 独有 ${d.onlyA} 个音 · B 独有 ${d.onlyB} 个 · 三全音差 ${Math.abs(d.ta - d.tb)}</p></div>
    <div class="box"><h4>共同音（${shared.length}）</h4><p class="mono">${shared.map(nm).join(" ")}</p>
      <p style="color:var(--dim2);font-size:12px;margin-top:6px">A 三全音 ${d.ta} · B 三全音 ${d.tb}</p></div>
    <div class="box"><h4>${esc(a.cn)}${aTag} 独有（${onlyA.length}）</h4><p class="mono">${onlyA.map(nm).join(" ") || "—"}</p>
      <p style="color:var(--dim2);font-size:12px;margin-top:6px">主和弦 ${spA[0].name}${d.qa}</p></div>
    <div class="box"><h4>${esc(b.cn)} 独有（${onlyB.length}）</h4><p class="mono">${onlyB.map(nm).join(" ") || "—"}</p>
      <p style="color:var(--dim2);font-size:12px;margin-top:6px">主和弦 ${spB[0].name}${d.qb}</p></div>
    <div class="box"><h4>${linkIco}共同和弦转调桥（${pivots.length}）</h4><p class="mono">${pivots.join(" · ") || "—"}</p>
      <p style="color:var(--dim2);font-size:12px;margin-top:6px">${pivots.length ? "同音集本位和弦，可直接作为 A → B 转调中介" : "无完全重合本位和弦，可用半音中介或副属和弦过渡"}</p></div>`;
}

uiRegister("selects", renderSelects);
uiRegister("compare", renderCompare);
