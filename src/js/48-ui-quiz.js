/* 幻歌鸟调色盘 · Gengoetori Palette
 * © 2026 TouhouGakurin / 幻歌鸟与风声之乐 · MIT License
 * https://github.com/TouhouGakurin/gengoetori-palette
 */
/* ---------- 4h. 听辨测验 ---------- */
const QUIZ_SCOPES = [
  { id: "all",    cn: "全部七声" },
  { id: "church", cn: "教会七调式" },
  { id: "minor",  cn: "小调家族" },
  { id: "penta",  cn: "五声" },
  { id: "ab",     cn: "A-B 易混对" },
];

const QUIZ_STATS_KEY = "mlab-quiz-stats";
const QUIZ_FIXED_KEY = "mlab-quiz-fixed";

const quiz = {m:null, to:0, opts:[], answered:false, pick:null, score:0, n:0, scope:"all"};
let quizStats = loadQuizStats();
let quizDroneTimer = 0;

function quizIcon(name, cls){
  return typeof icon === "function" ? icon(name, cls) : "";
}

function defaultQuizStats(){
  return { correct: 0, total: 0, streak: 0, bestStreak: 0 };
}

function loadQuizStats(){
  try{
    const raw = localStorage.getItem(QUIZ_STATS_KEY);
    if(!raw) return defaultQuizStats();
    const d = JSON.parse(raw);
    if(!d || typeof d !== "object") return defaultQuizStats();
    const total = Math.max(0, Math.floor(Number(d.total) || 0));
    const correct = Math.max(0, Math.min(total, Math.floor(Number(d.correct) || 0)));
    const streak = Math.max(0, Math.floor(Number(d.streak) || 0));
    const bestStreak = Math.max(streak, Math.floor(Number(d.bestStreak) || 0));
    return { correct, total, streak, bestStreak };
  }catch(_){
    return defaultQuizStats();
  }
}

function saveQuizStats(){
  try{
    localStorage.setItem(QUIZ_STATS_KEY, JSON.stringify(quizStats));
  }catch(_){}
}

function resetQuizStats(){
  quizStats = defaultQuizStats();
  quiz.score = 0;
  quiz.n = 0;
  saveQuizStats();
  const sc = typeof $ === "function" ? $("#quizScore") : null;
  if(sc) sc.textContent = "0 / 0";
  renderQuizStats();
  if(typeof toast === "function") toast("已清空练耳成绩记录");
}

function isQuizFixedTonic(){
  if(typeof state !== "undefined" && typeof state.quizFixedTonic === "boolean"){
    return state.quizFixedTonic;
  }
  try{
    const raw = localStorage.getItem(QUIZ_FIXED_KEY);
    if(raw === "1" || raw === "true") return true;
  }catch(_){}
  return false;
}

function setQuizFixedTonic(on){
  const next = !!on;
  if(typeof store !== "undefined" && typeof store.set === "function"){
    store.set("quizFixedTonic", next);
  }
  if(typeof state !== "undefined") state.quizFixedTonic = next;
  try{ localStorage.setItem(QUIZ_FIXED_KEY, next ? "1" : "0"); }catch(_){}
  if(!quiz.answered){
    quiz.to = next
      ? ((typeof state !== "undefined" && TONICS[state.tone]) ? state.tone : 0)
      : Math.floor(Math.random() * 12);
  }
  syncQuizFixedBtn();
  renderQuiz();
}

function syncQuizFixedBtn(){
  const btn = typeof $ === "function" ? $("#btnQuizFixed") : null;
  if(!btn) return;
  const fixed = isQuizFixedTonic();
  const tIdx = (typeof state !== "undefined" && TONICS[state.tone]) ? state.tone : 0;
  const t = TONICS[tIdx];
  const tName = t ? noteName(t.li, t.acc) : "C";
  btn.classList.toggle("on", fixed);
  btn.setAttribute("aria-pressed", fixed ? "true" : "false");
  btn.innerHTML = fixed
    ? `${quizIcon("lock")} 固定主音（${tName}）`
    : `${quizIcon("unlock")} 随机主音`;
  if(!btn._quizFixedBound){
    btn._quizFixedBound = true;
    btn.onclick = () => setQuizFixedTonic(!isQuizFixedTonic());
  }
}

function renderQuizStats(){
  const el = typeof $ === "function" ? $("#quizStats") : null;
  if(!el) return;
  const acc = quizStats.total ? Math.round((quizStats.correct / quizStats.total) * 100) : 0;
  el.innerHTML = `<span class="qstats-meta">累计 <b>${quizStats.correct}/${quizStats.total}</b>`
    + ` · 正确率 <b>${acc}%</b>`
    + ` · 连对 <b>${quizStats.streak}</b>（最高 ${quizStats.bestStreak}）</span>`
    + `<button type="button" class="ghost sm" id="btnQuizStatsReset" title="清空累计成绩">${quizIcon("trash")} 清零</button>`;
  const rst = typeof $ === "function" ? $("#btnQuizStatsReset") : null;
  if(rst) rst.onclick = resetQuizStats;
}

function shuffleArray(arr){
  for(let i = arr.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  }
  return arr;
}

function quizPool(scope){
  const s = scope || quiz.scope || "all";
  if(s === "church") return MODES.filter(x => x.rot && x.src === "church");
  if(s === "minor") return MODES.filter(x => x.rot && (x.src === "melodic" || x.src === "harmonic"));
  if(s === "penta") return MODES.filter(x => x.pcs && x.pcs.length === 5);
  if(s === "ab"){
    const a = byId(state.A);
    let b = byId(state.B);
    if(a && (!b || b.id === a.id)){
      const near = MODES.filter(x => x.id !== a.id)
        .sort((x, y) => distance(a, x).score - distance(a, y).score);
      b = near[0] || a;
    }
    const pair = [];
    if(a) pair.push(a);
    if(b && (!a || b.id !== a.id)) pair.push(b);
    if(pair.length >= 2) return pair;
  }
  return MODES.filter(x => x.rot && ["church", "melodic", "harmonic"].includes(x.src));
}

function suspendDroneForQuiz(durationSec){
  if(quizDroneTimer){ clearTimeout(quizDroneTimer); quizDroneTimer = 0; }
  if(typeof state === "undefined" || !state.drone) return;
  if(typeof droneOff === "function") droneOff();
  const waitMs = Math.max(300, Math.ceil((durationSec + 0.2) * 1000));
  quizDroneTimer = setTimeout(() => {
    quizDroneTimer = 0;
    if(typeof state !== "undefined" && state.drone && typeof droneOn === "function"){
      droneOn(tonicObj().pc, state.a4);
    }
  }, waitMs);
}

function quizPlanForMode(mode, tonic, offsetSec){
  const off = offsetSec || 0;
  const o = withTune({});
  const scalePlan = planScale(mode, tonic, o).map(e => Object.assign({}, e, { at: (e.at || 0) + off }));
  const scaleEnd = scalePlan.reduce((mx, e) => Math.max(mx, (e.at || 0) + (e.dur || 0)), off);
  const chordWhen = scaleEnd + 0.25;
  const chordPlan = planDegree(mode, 0, tonic, Object.assign({}, o, { when: chordWhen, dur: 1.0, vel: 0.9 }));
  const events = scalePlan.concat(chordPlan);
  const end = events.reduce((mx, e) => Math.max(mx, (e.at || 0) + (e.dur || 0)), chordWhen + 1.0);
  return { events, end, a4: o.a4 };
}

function playQuizMode(mode){
  if(!mode) return;
  const t = TONICS[quiz.to];
  audio();
  const p = quizPlanForMode(mode, t, 0);
  suspendDroneForQuiz(p.end);
  // 第三个参数把纯律参照主音换成测验自己的随机主音，不改全局（否则纯律下音准全错）
  playEvents(p.events, p.a4, t.pc);
}

function playQuizCompare(pickMode, ansMode){
  if(!pickMode || !ansMode) return;
  const t = TONICS[quiz.to];
  audio();
  const p1 = quizPlanForMode(pickMode, t, 0);
  const p2 = quizPlanForMode(ansMode, t, p1.end + 0.45);
  suspendDroneForQuiz(p2.end);
  playEvents(p1.events.concat(p2.events), p1.a4, t.pc);
}

function newQuiz(){
  if(typeof stopVoices === "function") stopVoices();
  const pool = quizPool(quiz.scope);
  if(!pool.length) return;
  const m = pool[Math.floor(Math.random() * pool.length)];
  const fixed = isQuizFixedTonic();
  const to = fixed
    ? ((typeof state !== "undefined" && TONICS[state.tone]) ? state.tone : 0)
    : Math.floor(Math.random() * 12);
  const optCount = Math.min(4, pool.length);
  const opts = [m];
  const rest = shuffleArray(pool.filter(x => x.id !== m.id));
  for(let i = 0; i < rest.length && opts.length < optCount; i++){
    opts.push(rest[i]);
  }
  shuffleArray(opts);
  quiz.m = m; quiz.to = to; quiz.opts = opts;
  quiz.answered = false; quiz.pick = null;
  renderQuiz();
}

function playQuiz(){
  playQuizMode(quiz.m);
}

function quizScaleFormula(m, t){
  if(m.pcs.length === 7){
    return m.pcs.map((p, i) => accStr(p - IONIAN[i]) + (i + 1)).join(" ");
  }
  return spell(m, t).map(x => x.name).join(" ");
}

function renderQuiz(){
  syncQuizFixedBtn();
  renderQuizStats();
  const box = $("#quizBody");
  if(!box || !quiz.m) return;
  const fixed = isQuizFixedTonic();
  if(fixed && !quiz.answered && typeof state !== "undefined" && TONICS[state.tone]){
    quiz.to = state.tone;
  }
  const t = TONICS[quiz.to];
  let html = `<div class="qfilters" role="group" aria-label="题库范围">` + QUIZ_SCOPES.map(sc =>
    `<button type="button" class="ghost${quiz.scope === sc.id ? " on" : ""}" data-qscope="${sc.id}">${sc.cn}</button>`
  ).join("") + `</div>`;

  html += `<div class="qopts">` + quiz.opts.map(o => {
    let cls = "qopt";
    if(quiz.answered){
      if(o.id === quiz.m.id) cls += " ok";
      else if(o.id === quiz.pick) cls += " no";
    }
    return `<button type="button" class="${cls}" data-q="${o.id}">${o.cn}<small>${o.n}</small></button>`;
  }).join("") + `</div>`;

  if(quiz.answered){
    const ok = quiz.pick === quiz.m.id;
    const picked = byId(quiz.pick);
    const mark = ok ? `${quizIcon("check")} 对了` : `${quizIcon("close")} 错了`;
    html += `<p class="hint">${mark} —— 答案是 <b>${quiz.m.cn}</b>（${quiz.m.n}），`
      + `主音 ${noteName(t.li, t.acc)}，音阶 <span class="mono">${quizScaleFormula(quiz.m, t)}</span></p>`;
    html += `<div class="qreplay">`;
    if(!ok && picked){
      html += `<button type="button" class="ghost" id="btnQuizReplayPick">${quizIcon("play")} 重播我选（${picked.cn}）</button>`;
      html += `<button type="button" class="ghost" id="btnQuizReplayAns">${quizIcon("play")} 重播正解（${quiz.m.cn}）</button>`;
      html += `<button type="button" class="primary" id="btnQuizReplayCmp">${quizIcon("play")} 对照回放（我选 → 正解）</button>`;
    } else {
      html += `<button type="button" class="ghost" id="btnQuizReplayAns">${quizIcon("play")} 重播正解（${quiz.m.cn}）</button>`;
    }
    html += `</div>`;
  } else {
    const scopeHint = quiz.scope === "ab"
      ? "当前范围为 A / B 易混对。"
      : (fixed ? `当前已固定主音 ${noteName(t.li, t.acc)}，仅调式随机。` : "主音与调式都是随机的。");
    html += `<p class="hint">${scopeHint}先点「听题」听音阶和主和弦，再选一个。</p>`;
  }

  box.innerHTML = html;
  box.querySelectorAll("[data-qscope]").forEach(el => {
    el.onclick = () => {
      if(quiz.scope === el.dataset.qscope) return;
      quiz.scope = el.dataset.qscope;
      newQuiz();
    };
  });
  box.querySelectorAll("[data-q]").forEach(el => {
    el.onclick = () => {
      if(quiz.answered) return;
      quiz.answered = true; quiz.pick = el.dataset.q; quiz.n++;
      quizStats.total++;
      if(quiz.pick === quiz.m.id){
        quiz.score++;
        quizStats.correct++;
        quizStats.streak++;
        if(quizStats.streak > quizStats.bestStreak) quizStats.bestStreak = quizStats.streak;
      } else {
        quizStats.streak = 0;
      }
      saveQuizStats();
      const sc = $("#quizScore");
      if(sc) sc.textContent = `${quiz.score} / ${quiz.n}`;
      renderQuiz();
    };
  });
  const rp = $("#btnQuizReplayPick");
  if(rp) rp.onclick = () => playQuizMode(byId(quiz.pick));
  const ra = $("#btnQuizReplayAns");
  if(ra) ra.onclick = () => playQuizMode(quiz.m);
  const rc = $("#btnQuizReplayCmp");
  if(rc) rc.onclick = () => playQuizCompare(byId(quiz.pick), quiz.m);
}

uiRegister("quiz", renderQuiz);
