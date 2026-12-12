/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4e. 顶部主音条（12 键）+ 调性锚点 ---------- */

function renderTonic(env){
  const { $, state } = env;
  const bar = $("#tonicBar");
  if(bar){
    bar.innerHTML = TONICS.map((t, i) =>
      `<div class="note${i === state.tone ? " on" : ""}" tabindex="0" role="button" aria-pressed="${i === state.tone ? "true" : "false"}" data-i="${i}">${noteName(t.li, t.acc)}</div>`
    ).join("");
    if(!bar.dataset.wired){
      bar.dataset.wired = "1";
      const pick = el => { store.set("tone", +el.dataset.i); renderAll(); };
      bar.addEventListener("click", e => {
        const el = e.target.closest(".note");
        if(el) pick(el);
      });
      bar.addEventListener("keydown", e => {
        if(e.key !== "Enter" && e.key !== " ") return;
        const el = e.target.closest(".note");
        if(!el) return;
        e.preventDefault();
        pick(el);
      });
    }
  }

  const anchor = $("#tonicAnchor");
  if(anchor && typeof activeMode === "function" && typeof tonicObj === "function"){
    const m = activeMode(), t = tonicObj();
    if(m && t){
      const pieces = [noteName(t.li, t.acc) + " " + m.cn];
      if(m.colorCn) pieces.push(m.colorCn);
      if(m.mood) pieces.push(m.mood);
      anchor.textContent = pieces.join(" · ");
      anchor.title = `${m.cn}（${m.n}）· 主音 ${noteName(t.li, t.acc)}`;
    }
  }
}

uiRegister("tonic", renderTonic);
