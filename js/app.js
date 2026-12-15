// =====================================================================
// MATÉRIAS — para adicionar uma nova, crie questoes-xxx.js (veja
// questoes-ia.js), inclua o <script> no index.html e registre aqui.
// =====================================================================
const SUBJECTS = {
  arq: { name: "Arquitetura de Computadores", questions: QUESTIONS_ARQ, storageKey: "quizArqComp_v2" },
  ia:  { name: "Inteligência Artificial",     questions: QUESTIONS_IA,  storageKey: "quizIA_v1" }
};
const SUBJECT_KEY = "quizSubject";

// =====================================================================
// CONFIGURAÇÃO
// =====================================================================
const ERROR_GAP = 10;               // questão errada volta 10 questões depois
const LETTERS = ["A", "B", "C", "D", "E", "F"];

let SUBJECT, QUESTIONS, STORAGE_KEY, TOTAL, byId;

// =====================================================================
// NÚMEROS DECIMAIS — "1,5" vira um bloquinho único na tela, pra não
// confundir a vírgula decimal com a vírgula que separa valores.
// =====================================================================
const DECIMAL_RE = /(?<![\p{L}\d])[−-]?\d+,\d+/gu;
function setRich(node, text) {
  node.textContent = "";
  let last = 0;
  for (const m of String(text).matchAll(DECIMAL_RE)) {
    if (m.index > last) node.append(text.slice(last, m.index));
    const span = document.createElement("span");
    span.className = "num";
    span.textContent = m[0];
    node.append(span);
    last = m.index + m[0].length;
  }
  if (last < text.length) node.append(text.slice(last));
}

function applySubject(id) {
  SUBJECT = SUBJECTS[id] ? id : "arq";
  const s = SUBJECTS[SUBJECT];
  QUESTIONS = s.questions;
  STORAGE_KEY = s.storageKey;
  TOTAL = QUESTIONS.length;
  byId = new Map(QUESTIONS.map(q => [q.id, q]));
}

let savedSubject = null;
try { savedSubject = localStorage.getItem(SUBJECT_KEY); } catch (e) {}
applySubject(savedSubject);

// =====================================================================
// EMBARALHAMENTO SEM REPETIR POSIÇÃO
// order[i] = índice original da alternativa exibida na posição i.
// Na reaparição, nenhuma alternativa pode cair na mesma posição da vez
// anterior (permutação "desarranjo" em relação à ordem anterior).
// =====================================================================
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function newOrder(n, prevOrder) {
  const base = Array.from({ length: n }, (_, i) => i);
  if (!prevOrder || prevOrder.length !== n || n < 2) return shuffle(base);
  // Sorteia até achar uma ordem em que nenhuma posição se repete.
  // Com 4 alternativas ~37% das tentativas servem, então é instantâneo.
  for (let tries = 0; tries < 1000; tries++) {
    const cand = shuffle(base);
    if (cand.every((opt, pos) => opt !== prevOrder[pos])) return cand;
  }
  // Garantia: rotação simples também nunca repete posição.
  return prevOrder.map((_, pos) => prevOrder[(pos + 1) % n]);
}

// =====================================================================
// ESTADO (salvo no navegador, um por matéria)
// =====================================================================
function freshState() {
  const stats = {};
  QUESTIONS.forEach(q => { stats[q.id] = { seen: 0, hits: 0, lastOrder: null }; });
  return {
    queue: shuffle(QUESTIONS.map(q => q.id)),
    stats,
    streak: 0,
    record: 0,
    totalHits: 0,
    congratsShown: false
  };
}

function loadState() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { s = null; }
  if (!s || !Array.isArray(s.queue) || !s.stats) return freshState();

  // Sincroniza com o banco atual (questões adicionadas ou removidas).
  s.queue = s.queue.filter(id => byId.has(id));
  QUESTIONS.forEach(q => {
    if (!s.stats[q.id]) s.stats[q.id] = { seen: 0, hits: 0, lastOrder: null };
    if (!s.queue.includes(q.id)) s.queue.push(q.id);
  });
  if (!s.queue.length) return freshState();
  return s;
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* sem storage: segue em memória */ }
}

let state = loadState();
let current = null;      // { q, order, answered, pickedPos }

// =====================================================================
// ELEMENTOS
// =====================================================================
const $ = id => document.getElementById(id);
const el = {
  streak: $("statStreak"), record: $("statRecord"), hits: $("statHits"),
  masteryText: $("masteryText"), masteryPct: $("masteryPct"), progressFill: $("progressFill"),
  topic: $("topicBadge"), history: $("historyBadge"), prompt: $("qPrompt"), options: $("optionsList"),
  feedbackBar: $("feedbackBar"), feedbackMsg: $("feedbackMsg"), feedbackSub: $("feedbackSub"),
  btnNext: $("btnNext"), btnReset: $("btnReset"), btnWeak: $("btnWeakPoints"),
  weakModal: $("weakModal"), weakList: $("weakList"), btnCloseWeak: $("btnCloseWeak"),
  congratsModal: $("congratsModal"), modalDesc: $("modalDesc"),
  btnKeepGoing: $("btnKeepGoing"), btnModalReset: $("btnModalReset"),
  hintArea: $("hintArea"), btnHint: $("btnHint"), hintText: $("hintText")
};

// =====================================================================
// RENDERIZAÇÃO
// =====================================================================
function renderStats() {
  el.streak.textContent = `${state.streak} / ${TOTAL}`;
  el.record.textContent = state.record;
  el.hits.textContent = state.totalHits;
  const mastered = QUESTIONS.filter(q => state.stats[q.id].hits > 0).length;
  const pct = Math.round((mastered / TOTAL) * 100);
  el.masteryText.textContent = `Questões acertadas ao menos 1x: ${mastered} de ${TOTAL}`;
  el.masteryPct.textContent = `${pct}%`;
  el.progressFill.style.width = `${pct}%`;
}

function renderHistory(q) {
  const st = state.stats[q.id];
  el.history.className = "q-history";
  if (st.seen === 0) {
    el.history.classList.add("first-time");
    el.history.textContent = "1ª vez nesta questão";
    return;
  }
  const rate = st.hits / st.seen;
  el.history.classList.add(rate >= 0.75 ? "high" : rate >= 0.4 ? "mid" : "low");
  el.history.textContent = `Acertou ${st.hits} de ${st.seen} (${Math.round(rate * 100)}%)`;
}

function loadQuestion() {
  const q = byId.get(state.queue[0]);
  const st = state.stats[q.id];
  const order = newOrder(q.options.length, st.lastOrder);
  current = { q, order, answered: false, pickedPos: null };

  el.topic.textContent = q.topic;
  setRich(el.prompt, q.prompt);
  renderHistory(q);

  // Dica (Pescar)
  if (q.hint) {
    el.hintArea.style.display = "";
    setRich(el.hintText, q.hint);
    el.hintText.classList.remove("show");
    el.btnHint.textContent = "Pescar";
    el.btnHint.disabled = false;
  } else {
    el.hintArea.style.display = "none";
  }

  el.feedbackBar.className = "feedback-bar";
  el.options.innerHTML = "";

  order.forEach((origIdx, pos) => {
    const opt = q.options[origIdx];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option-card";
    btn.dataset.pos = pos;
    btn.innerHTML = `
      <div class="opt-top">
        <div class="opt-left">
          <span class="opt-letter">${LETTERS[pos]}</span>
          <span class="opt-text"></span>
        </div>
        <div class="opt-tags"></div>
      </div>
      <div class="opt-explain"></div>`;
    setRich(btn.querySelector(".opt-text"), opt.text);
    setRich(btn.querySelector(".opt-explain"), opt.explain);
    btn.addEventListener("click", () => answer(pos));
    el.options.appendChild(btn);
  });

  renderStats();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// =====================================================================
// RESPOSTA E FILA
// =====================================================================
function answer(pos) {
  if (!current || current.answered) return;
  const { q, order } = current;
  const st = state.stats[q.id];
  const isRight = order[pos] === q.correct;

  current.answered = true;
  current.pickedPos = pos;
  st.seen++;
  st.lastOrder = order;                 // a próxima ordem não pode repetir esta

  // Fila: tira a atual da frente e reposiciona.
  state.queue.shift();
  if (isRight) {
    st.hits++;
    state.totalHits++;
    state.streak++;
    state.record = Math.max(state.record, state.streak);
    state.queue.push(q.id);                                   // fim da fila
  } else {
    state.streak = 0;
    state.congratsShown = false;
    const idx = Math.min(ERROR_GAP - 1, state.queue.length);  // volta na 10ª questão seguinte
    state.queue.splice(idx, 0, q.id);
  }
  saveState();

  // Visual das alternativas
  [...el.options.children].forEach((btn, i) => {
    btn.classList.add("locked", "revealed");
    const tags = btn.querySelector(".opt-tags");
    const correctHere = order[i] === q.correct;
    if (correctHere) {
      btn.classList.add("correct-opt");
      tags.insertAdjacentHTML("beforeend", `<span class="tag right">Correta</span>`);
    } else if (i === pos) {
      btn.classList.add("wrong-opt");
      tags.insertAdjacentHTML("beforeend", `<span class="tag wrong">Errada</span>`);
    } else {
      btn.classList.add("dimmed-opt");
    }
    if (i === pos) tags.insertAdjacentHTML("afterbegin", `<span class="tag picked">Sua escolha</span>`);
  });

  const correctPos = order.indexOf(q.correct);
  el.feedbackBar.className = "feedback-bar show " + (isRight ? "is-ok" : "is-err");
  if (isRight) {
    el.feedbackMsg.textContent = "Acertou! ✅";
    el.feedbackSub.textContent = "Foi pro fim da fila.";
  } else {
    const back = Math.min(ERROR_GAP, state.queue.length);
    el.feedbackMsg.textContent = `Errou. A correta era a ${LETTERS[correctPos]}.`;
    el.feedbackSub.textContent = `Ela volta daqui a ${back} ${back === 1 ? "questão" : "questões"}, com as alternativas em outra ordem.`;
  }

  renderStats();
  renderHistory(q);
  el.btnNext.focus({ preventScroll: true });
  // Desce a tela até o feedback e o botão "Próxima questão"
  requestAnimationFrame(() => {
    el.feedbackBar.scrollIntoView({ behavior: "smooth", block: "end" });
  });

  if (state.streak >= TOTAL && !state.congratsShown) {
    state.congratsShown = true;
    saveState();
    el.modalDesc.textContent = `Você acertou todas as ${TOTAL} questões teóricas em sequência sem errar nenhuma no meio.`;
    el.congratsModal.classList.add("show");
  }
}

// =====================================================================
// PONTOS FRACOS
// =====================================================================
function openWeak() {
  const topics = new Map();
  QUESTIONS.forEach(q => {
    const st = state.stats[q.id];
    const t = topics.get(q.topic) || { name: q.topic, seen: 0, hits: 0, count: 0 };
    t.seen += st.seen; t.hits += st.hits; t.count++;
    topics.set(q.topic, t);
  });
  const list = [...topics.values()].map(t => ({
    ...t, errors: t.seen - t.hits, rate: t.seen ? t.hits / t.seen : null
  })).sort((a, b) => {
    if (a.rate === null && b.rate === null) return 0;
    if (a.rate === null) return 1;
    if (b.rate === null) return -1;
    return a.rate - b.rate || b.errors - a.errors;
  });

  el.weakList.innerHTML = "";
  list.forEach(t => {
    const pct = t.rate === null ? 0 : Math.round(t.rate * 100);
    const color = t.rate === null ? "var(--text-dim)" : t.rate >= 0.75 ? "var(--ok)" : t.rate >= 0.4 ? "var(--warn)" : "var(--err)";
    const item = document.createElement("div");
    item.className = "weak-item";
    item.innerHTML = `
      <div class="weak-top"><span class="name"></span><span style="color:${color}">${t.rate === null ? "—" : pct + "%"}</span></div>
      <div class="weak-meta">${t.rate === null ? "Ainda não respondido" : `${t.hits} acertos • ${t.errors} erros • ${t.count} questões`}</div>
      <div class="weak-bar"><div class="weak-fill" style="width:${pct}%;background:${color}"></div></div>`;
    item.querySelector(".name").textContent = t.name;
    el.weakList.appendChild(item);
  });
  el.weakModal.classList.add("show");
}

// =====================================================================
// EVENTOS
// =====================================================================
function resetAll() {
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  state = freshState();
  saveState();
  el.congratsModal.classList.remove("show");
  loadQuestion();
}

el.btnNext.addEventListener("click", () => { if (current && current.answered) loadQuestion(); });
// Confirmação em dois cliques (alert/confirm não funcionam em todo lugar)
let resetArmed = null;
el.btnReset.addEventListener("click", () => {
  if (resetArmed) {
    clearTimeout(resetArmed); resetArmed = null;
    el.btnReset.textContent = "Reiniciar fila";
    resetAll();
    return;
  }
  el.btnReset.textContent = "Toque de novo p/ apagar tudo";
  resetArmed = setTimeout(() => { resetArmed = null; el.btnReset.textContent = "Reiniciar fila"; }, 3000);
});
el.btnWeak.addEventListener("click", openWeak);
el.btnHint.addEventListener("click", () => {
  el.hintText.classList.add("show");
  el.btnHint.textContent = "Dica revelada";
  el.btnHint.disabled = true;
});
el.btnCloseWeak.addEventListener("click", () => el.weakModal.classList.remove("show"));
el.weakModal.addEventListener("click", e => { if (e.target === el.weakModal) el.weakModal.classList.remove("show"); });
el.btnKeepGoing.addEventListener("click", () => el.congratsModal.classList.remove("show"));
el.btnModalReset.addEventListener("click", resetAll);

// Teclado: A–D ou 1–4 para responder, Enter para a próxima
document.addEventListener("keydown", e => {
  if (el.weakModal.classList.contains("show") || el.congratsModal.classList.contains("show")) return;
  if (!current) return;
  const k = e.key.toUpperCase();
  if (!current.answered) {
    let pos = LETTERS.indexOf(k);
    if (pos === -1 && /^[1-9]$/.test(k)) pos = Number(k) - 1;
    if (pos >= 0 && pos < current.order.length) answer(pos);
  } else if (e.key === "Enter") {
    e.preventDefault();
    loadQuestion();
  }
});

// =====================================================================
// SELETOR DE MATÉRIA
// =====================================================================
const subjectBar = $("subjectBar");

function renderSubjectUI() {
  const name = SUBJECTS[SUBJECT].name;
  $("appTitle").textContent = `Quiz Teórico — ${name}`;
  document.title = `Quiz Teórico — ${name}`;
  [...subjectBar.children].forEach(b => {
    const on = b.dataset.subject === SUBJECT;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
}

function switchSubject(id) {
  if (id === SUBJECT) return;
  try { localStorage.setItem(SUBJECT_KEY, id); } catch (e) {}
  applySubject(id);
  state = loadState();
  el.weakModal.classList.remove("show");
  el.congratsModal.classList.remove("show");
  renderSubjectUI();
  loadQuestion();
}

Object.entries(SUBJECTS).forEach(([id, s]) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "subject-tab";
  b.setAttribute("role", "tab");
  b.dataset.subject = id;
  b.textContent = `${s.name} (${s.questions.length})`;
  b.addEventListener("click", () => switchSubject(id));
  subjectBar.appendChild(b);
});

renderSubjectUI();
loadQuestion();

// =====================================================================
// MODAL DE BOAS-VINDAS (aparece na primeira visita, sem matéria salva)
// =====================================================================
const welcomeModal = $("welcomeModal");
const welcomeSubjects = $("welcomeSubjects");

Object.entries(SUBJECTS).forEach(([id, s]) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "welcome-subject-btn";
  btn.innerHTML = `
    <span class="welcome-subject-name">${s.name}</span>
    <span class="welcome-subject-count">${s.questions.length} questões</span>`;
  btn.addEventListener("click", () => {
    welcomeModal.classList.remove("show");
    switchSubject(id);
  });
  welcomeSubjects.appendChild(btn);
});

if (savedSubject === null) welcomeModal.classList.add("show");

welcomeModal.addEventListener("click", e => {
  if (e.target === welcomeModal) welcomeModal.classList.remove("show");
});
