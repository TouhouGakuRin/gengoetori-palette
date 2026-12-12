/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4a. 调音：八度 + A4 参考频率 ---------- */

function setOct(v){
  store.set("oct", v);
  renderAll();
}

function setA4(v){
  store.set("a4", v);
  renderAll();
}

function renderTune(env){
  const { $, state } = env;

  const lbl = $("#octLbl");
  if(lbl) lbl.textContent = (state.oct > 0 ? "+" : "") + state.oct;

  const note = $("#octNote");
  if(note){
    const lo = 48 + state.oct * 12;
    note.textContent = `（${midiName(lo)} → ${midiName(lo + 12)}）`;
  }

  const inp = $("#a4In");
  if(inp){
    if(document.activeElement !== inp) inp.value = state.a4;
    if(!inp.dataset.scrubWired){
      inp.dataset.scrubWired = "1";
      if(typeof bindScrubNumber === "function"){
        bindScrubNumber(inp, {
          min: 400, max: 480, step: 0.5, fineStep: 0.1, defaultVal: 440,
          onChange(v){ setA4(v); },
          onCommit(v){ setA4(v); },
        });
      }
      inp.addEventListener("change", () => {
        const v = parseFloat(inp.value);
        if(isFinite(v)) setA4(v);
        else inp.value = state.a4;
      });
    }
  }

  document.querySelectorAll("[data-a4]").forEach(b =>
    b.classList.toggle("on", Math.abs(+b.dataset.a4 - state.a4) < 0.05));

  const fl = $("#freqLine");
  if(fl){
    const base = 60 + state.oct * 12;
    const just = state.tuning === "just";
    const tpc = tonicObj().pc;
    fl.innerHTML = `<span class="fq"><b>${just ? "基准 A4" : "A4"}</b> ${state.a4.toFixed(2)} Hz</span>`
      + PITCH_NAMES.map((n, i) => {
          const m = base + i;
          const hz = just ? justFreq(m, tpc, state.a4) : freqOf(m);
          const ct = just ? ` <i class="ct">${(justCents(m - tpc) >= 0 ? "+" : "")}${justCents(m - tpc).toFixed(1)}c</i>` : "";
          return `<span class="fq"><b>${n}${Math.floor(m / 12) - 1}</b> ${hz.toFixed(2)}${ct}</span>`;
        }).join("");
  }
  const sum = $("#toneSummary");
  if(sum){
    const tunS = state.tuning === "just" ? "纯律" : "十二平均律";
    const octS = state.oct ? ` · 八度 ${(state.oct > 0 ? "+" : "") + state.oct}` : "";
    const drS = state.drone ? " · 持续主音开" : "";
    sum.textContent = `调音与律制 · ${state.a4} Hz · ${tunS}${octS}${drS}`;
  }
  if(typeof syncTuneUI === "function") syncTuneUI();
}

// 十二个音的实际频率（给测试用，页面用上面的 renderTune）
function tuneFreqs(oct, a4){
  const base = 60 + (oct || 0) * 12;
  return PITCH_NAMES.map((n, i) => ({ name: n, midi: base + i, hz: freqOf(base + i, a4) }));
}

uiRegister("tune", renderTune);
