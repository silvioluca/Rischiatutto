'use strict';

/* ============================================================
   CONFIG
   ============================================================ */
const CAT_COLORS = [
  '#4caf50', '#ff7043', '#5c6bc0',
  '#ffc107', '#ab47bc', '#00bcd4',
  '#ef5350', '#26a69a',
];

const POINTS = [10, 20, 25, 30, 40, 'RT'];

// Background alpha per point tier (dark theme)
const ALPHA = { 10: 0.14, 20: 0.22, 25: 0.30, 30: 0.44, 40: 0.62, RT: 0.18 };

/* ============================================================
   STATE
   ============================================================ */
let _id = 1;
const uid = () => String(_id++);

function defaultState() {
  return {
    categories: [
      { id: uid(), name: 'Categoria 1', color: CAT_COLORS[0] },
      { id: uid(), name: 'Categoria 2', color: CAT_COLORS[1] },
      { id: uid(), name: 'Categoria 3', color: CAT_COLORS[2] },
      { id: uid(), name: 'Categoria 4', color: CAT_COLORS[3] },
      { id: uid(), name: 'Categoria 5', color: CAT_COLORS[4] },
    ],
    questions: {},   // `${catId}_${pts}` → { question, answer }
    players:   [],   // { id, name, score }
    answered:  [],   // array of cell keys
    view:      'setup',
    setupTab:  'board',
  };
}

let S = loadState() || defaultState();

// Transient UI state — not persisted
let UI = {
  activeQ:    null,   // { key, catId, pts, question, answer }
  showAnswer: false,
  editCell:   null,   // { key, catId, pts }
};

function saveState() {
  try { localStorage.setItem('rischiatutto_v1', JSON.stringify(S)); } catch (_) {}
}

function loadState() {
  try {
    const raw = localStorage.getItem('rischiatutto_v1');
    if (!raw) return null;
    const s = JSON.parse(raw);
    // Advance UID counter past any loaded IDs so there are no collisions
    const allIds = [...(s.categories || []), ...(s.players || [])].map(x => parseInt(x.id) || 0);
    if (allIds.length) _id = Math.max(...allIds) + 1;
    return s;
  } catch (_) { return null; }
}

/* ============================================================
   HELPERS
   ============================================================ */
function cellKey(catId, pts)   { return `${catId}_${pts}`; }
function isAnswered(k)         { return S.answered.includes(k); }
function esc(s)                { return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function trunc(s, n)           { return s.length > n ? s.slice(0, n) + '…' : s; }
function $id(id)               { return document.getElementById(id); }

function hex2rgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
}

function cellBg(color, pts) {
  return `rgba(${hex2rgb(color)},${ALPHA[pts] ?? 0.2})`;
}
function cellBorder(color, pts) {
  return `rgba(${hex2rgb(color)},${pts === 'RT' ? 0.55 : 0.3})`;
}

/* ============================================================
   VIEW SWITCHER
   ============================================================ */
function setView(view) {
  $id('view-setup').classList.toggle('active', view === 'setup');
  $id('view-game').classList.toggle('active', view === 'game');
}

/* ============================================================
   SETUP — BOARD TAB
   ============================================================ */
function renderSetupGrid() {
  const grid = $id('setup-grid');
  grid.innerHTML = '';

  S.categories.forEach(cat => {
    const col = document.createElement('div');
    col.className = 'setup-col';

    // ── header ──
    const hdr = document.createElement('div');
    hdr.className = 'setup-col-hdr';
    hdr.style.background = cat.color;
    hdr.innerHTML = `
      <input class="setup-cat-input" value="${esc(cat.name)}" placeholder="Nome categoria" data-id="${cat.id}">
      <label class="color-btn" title="Cambia colore">
        <span class="color-dot" style="background:${cat.color}"></span>
        <input type="color" class="color-picker" value="${cat.color}" data-id="${cat.id}">
      </label>
      <button class="del-cat-btn" data-id="${cat.id}" ${S.categories.length <= 1 ? 'disabled' : ''} title="Elimina categoria">×</button>
    `;
    col.appendChild(hdr);

    // ── cells ──
    POINTS.forEach(pts => {
      const k = cellKey(cat.id, pts);
      const q = S.questions[k];

      const cell = document.createElement('div');
      cell.className = 'setup-cell' + (pts === 'RT' ? ' setup-cell-rt' : '');
      cell.style.borderColor = cellBorder(cat.color, pts);
      cell.innerHTML = `
        <div class="setup-pts">${pts === 'RT' ? 'Rischiatutto' : pts + ' pt'}</div>
        <div class="setup-preview">
          ${q?.question
            ? `<span class="has-q">${esc(trunc(q.question, 65))}</span>`
            : '<span class="no-q">Clicca per aggiungere...</span>'}
        </div>
      `;
      cell.addEventListener('click', () => openEditModal(cat.id, pts));
      col.appendChild(cell);
    });

    grid.appendChild(col);
  });

  // Events — category name
  grid.querySelectorAll('.setup-cat-input').forEach(inp => {
    inp.addEventListener('input', e => {
      const cat = S.categories.find(c => c.id === e.target.dataset.id);
      if (cat) { cat.name = e.target.value; saveState(); }
    });
  });

  // Events — color picker
  grid.querySelectorAll('.color-picker').forEach(inp => {
    inp.addEventListener('change', e => {
      const cat = S.categories.find(c => c.id === e.target.dataset.id);
      if (cat) { cat.color = e.target.value; saveState(); renderSetupGrid(); }
    });
    inp.addEventListener('click', e => e.stopPropagation());
  });

  // Events — delete category
  grid.querySelectorAll('.del-cat-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = btn.dataset.id;
      if (S.categories.length <= 1) return;
      S.categories = S.categories.filter(c => c.id !== id);
      POINTS.forEach(pts => delete S.questions[cellKey(id, pts)]);
      S.answered = S.answered.filter(k => !k.startsWith(id + '_'));
      saveState();
      renderSetupGrid();
    });
  });
}

/* ============================================================
   SETUP — PLAYERS TAB
   ============================================================ */
function renderPlayersSetup() {
  const list = $id('players-setup-list');
  list.innerHTML = '';

  if (!S.players.length) {
    list.innerHTML = '<p class="empty-msg">Nessun giocatore aggiunto. Clicca "+ Giocatore".</p>';
    return;
  }

  S.players.forEach(p => {
    const row = document.createElement('div');
    row.className = 'player-setup-row';
    row.innerHTML = `
      <input class="form-input player-name-inp" value="${esc(p.name)}" placeholder="Nome giocatore" data-pid="${p.id}">
      <button class="del-player-btn" data-pid="${p.id}" title="Rimuovi">×</button>
    `;
    list.appendChild(row);
  });

  list.querySelectorAll('.player-name-inp').forEach(inp => {
    inp.addEventListener('input', e => {
      const p = S.players.find(p => p.id === e.target.dataset.pid);
      if (p) { p.name = e.target.value; saveState(); }
    });
  });

  list.querySelectorAll('.del-player-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      S.players = S.players.filter(p => p.id !== btn.dataset.pid);
      saveState();
      renderPlayersSetup();
    });
  });
}

function renderSetupTabs() {
  document.querySelectorAll('#view-setup .tab-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === S.setupTab)
  );
  $id('tab-board').classList.toggle('active', S.setupTab === 'board');
  $id('tab-players').classList.toggle('active', S.setupTab === 'players');
}

/* ============================================================
   GAME — BOARD
   ============================================================ */
function renderBoard() {
  const board = $id('game-board');
  board.innerHTML = '';
  board.style.gridTemplateColumns = `repeat(${S.categories.length}, 1fr)`;

  // Header row
  S.categories.forEach(cat => {
    const hdr = document.createElement('div');
    hdr.className = 'board-hdr';
    hdr.style.background = cat.color;
    hdr.textContent = cat.name;
    board.appendChild(hdr);
  });

  // Point rows
  POINTS.forEach(pts => {
    S.categories.forEach(cat => {
      const k = cellKey(cat.id, pts);
      const answered = isAnswered(k);
      const hasQ = !!S.questions[k]?.question;

      const cell = document.createElement('div');
      cell.className = 'board-cell'
        + (answered ? ' answered' : '')
        + (pts === 'RT' ? ' rt-cell' : '')
        + (!hasQ && !answered ? ' no-q' : '');

      if (!answered) {
        cell.style.background   = cellBg(cat.color, pts);
        cell.style.borderColor  = cellBorder(cat.color, pts);
        cell.innerHTML = pts === 'RT'
          ? '<span class="cell-rt-text">Rischia<br>tutto</span>'
          : `<span class="cell-pts">${pts}</span>`;
        cell.addEventListener('click', () => openQuestionModal(cat.id, pts));
      }

      board.appendChild(cell);
    });
  });
}

/* ============================================================
   GAME — PLAYERS
   ============================================================ */
function renderPlayersGame() {
  const list = $id('players-list');
  list.innerHTML = '';

  if (!S.players.length) {
    list.innerHTML = '<span class="empty-msg">Nessun giocatore configurato</span>';
    return;
  }

  S.players.forEach(p => {
    const card = document.createElement('div');
    card.className = 'player-game-card';
    card.innerHTML = `
      <div class="pg-name">${esc(p.name)}</div>
      <div class="pg-score-row">
        <button class="pg-btn minus" data-pid="${p.id}">−</button>
        <div class="pg-score" id="pgs_${p.id}">${p.score}</div>
        <button class="pg-btn plus"  data-pid="${p.id}">+</button>
      </div>
    `;
    list.appendChild(card);
  });

  list.querySelectorAll('.pg-btn').forEach(btn => {
    btn.addEventListener('click', () =>
      adjustScore(btn.dataset.pid, btn.classList.contains('plus'))
    );
  });
}

function adjustScore(pid, positive) {
  const p = S.players.find(p => p.id === pid);
  if (!p) return;

  let amt;
  if (!UI.activeQ || UI.activeQ.pts === 'RT') {
    const raw = prompt(`Quanti punti per ${p.name}?`, '10');
    if (raw === null) return;
    amt = parseInt(raw, 10);
    if (isNaN(amt) || amt < 0) return;
  } else {
    amt = UI.activeQ.pts;
  }

  p.score = positive
    ? p.score + amt
    : Math.max(0, p.score - amt);

  saveState();

  // Update score wherever it's displayed without full re-render
  const els = document.querySelectorAll(`#pgs_${p.id}, #mps_${p.id}`);
  els.forEach(el => { el.textContent = p.score; });
}

/* ============================================================
   QUESTION MODAL
   ============================================================ */
function openQuestionModal(catId, pts) {
  const k   = cellKey(catId, pts);
  const q   = S.questions[k] || {};
  const cat = S.categories.find(c => c.id === catId);

  UI.activeQ    = { key: k, catId, pts, question: q.question || '', answer: q.answer || '' };
  UI.showAnswer = false;

  const rgb = hex2rgb(cat.color);
  const badge = $id('modal-cat-badge');
  badge.textContent = cat.name;
  badge.style.cssText = `background:rgba(${rgb},.15);color:${cat.color};border-color:rgba(${rgb},.3)`;

  $id('modal-pts-badge').textContent = pts === 'RT' ? 'Rischiatutto' : `${pts} pt`;
  $id('modal-question-text').textContent = q.question || '(Nessuna domanda inserita per questa cella)';
  $id('modal-answer-text').textContent   = q.answer   || '(Nessuna risposta inserita)';

  $id('modal-answer-section').classList.remove('visible');
  $id('btn-show-answer').textContent = 'Mostra risposta';

  renderModalPlayers();
  $id('question-modal').classList.remove('hidden');
}

function renderModalPlayers() {
  const container = $id('modal-players');
  container.innerHTML = '';

  S.players.forEach(p => {
    const row = document.createElement('div');
    row.className = 'modal-player-row';
    row.innerHTML = `
      <span class="modal-p-name">${esc(p.name)}</span>
      <button class="modal-p-btn minus" data-pid="${p.id}">−</button>
      <span class="modal-p-score" id="mps_${p.id}">${p.score}</span>
      <button class="modal-p-btn plus"  data-pid="${p.id}">+</button>
    `;
    container.appendChild(row);
  });

  container.querySelectorAll('.modal-p-btn').forEach(btn => {
    btn.addEventListener('click', () =>
      adjustScore(btn.dataset.pid, btn.classList.contains('plus'))
    );
  });
}

function closeQuestionModal() {
  if (UI.activeQ && !isAnswered(UI.activeQ.key)) {
    S.answered.push(UI.activeQ.key);
    saveState();
    renderBoard();
  }
  UI.activeQ = null;
  $id('question-modal').classList.add('hidden');
}

/* ============================================================
   EDIT MODAL
   ============================================================ */
function openEditModal(catId, pts) {
  const k   = cellKey(catId, pts);
  const cat = S.categories.find(c => c.id === catId);
  const q   = S.questions[k] || {};

  UI.editCell = { key: k, catId, pts };

  $id('edit-modal-title').textContent = `${cat?.name || '?'} — ${pts === 'RT' ? 'Rischiatutto' : pts + ' pt'}`;
  $id('edit-q').value = q.question || '';
  $id('edit-a').value = q.answer   || '';

  $id('edit-modal').classList.remove('hidden');
  $id('edit-q').focus();
}

function closeEditModal() {
  UI.editCell = null;
  $id('edit-modal').classList.add('hidden');
}

function saveEdit() {
  if (!UI.editCell) return;
  const question = $id('edit-q').value.trim();
  const answer   = $id('edit-a').value.trim();

  if (question || answer) {
    S.questions[UI.editCell.key] = { question, answer };
  } else {
    delete S.questions[UI.editCell.key];
  }

  saveState();
  closeEditModal();
  renderSetupGrid();
}

/* ============================================================
   THEME
   ============================================================ */
function toggleTheme() {
  const t = document.documentElement.dataset.theme;
  document.documentElement.dataset.theme = t === 'light' ? 'dark' : 'light';
}

/* ============================================================
   EVENT BINDING
   ============================================================ */
function bindAll() {
  // Setup tabs
  document.querySelectorAll('#view-setup .tab-btn').forEach(btn =>
    btn.addEventListener('click', () => {
      S.setupTab = btn.dataset.tab;
      renderSetupTabs();
    })
  );

  // Add category
  $id('btn-add-cat').addEventListener('click', () => {
    const color = CAT_COLORS[S.categories.length % CAT_COLORS.length];
    S.categories.push({ id: uid(), name: `Categoria ${S.categories.length + 1}`, color });
    saveState();
    renderSetupGrid();
  });

  // Add player
  $id('btn-add-player').addEventListener('click', () => {
    S.players.push({ id: uid(), name: `Giocatore ${S.players.length + 1}`, score: 0 });
    saveState();
    renderPlayersSetup();
  });

  // Start game
  $id('btn-start').addEventListener('click', () => {
    S.view = 'game';
    saveState();
    setView('game');
    renderBoard();
    renderPlayersGame();
  });

  // Back to setup
  $id('btn-back').addEventListener('click', () => {
    S.view = 'setup';
    saveState();
    setView('setup');
    renderSetupGrid();
    renderPlayersSetup();
    renderSetupTabs();
  });

  // Reset game
  $id('btn-reset').addEventListener('click', () => {
    if (!confirm('Vuoi ricominciare? Le domande verranno riaperte e i punteggi azzerati.')) return;
    S.answered = [];
    S.players.forEach(p => { p.score = 0; });
    saveState();
    renderBoard();
    renderPlayersGame();
  });

  // Question modal — close
  $id('btn-close-modal').addEventListener('click', closeQuestionModal);
  $id('question-modal').addEventListener('click', e => {
    if (e.target === $id('question-modal')) closeQuestionModal();
  });

  // Question modal — show/hide answer
  $id('btn-show-answer').addEventListener('click', () => {
    UI.showAnswer = !UI.showAnswer;
    $id('modal-answer-section').classList.toggle('visible', UI.showAnswer);
    $id('btn-show-answer').textContent = UI.showAnswer ? 'Nascondi risposta' : 'Mostra risposta';
  });

  // Edit modal — close / cancel / save
  $id('btn-close-edit').addEventListener('click',  closeEditModal);
  $id('btn-cancel-edit').addEventListener('click', closeEditModal);
  $id('btn-save-edit').addEventListener('click',   saveEdit);
  $id('edit-modal').addEventListener('click', e => {
    if (e.target === $id('edit-modal')) closeEditModal();
  });

  // Ctrl+Enter to save edit
  $id('edit-a').addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveEdit();
  });

  // Theme buttons
  $id('btn-theme-setup').addEventListener('click', toggleTheme);
  $id('btn-theme-game').addEventListener('click',  toggleTheme);
}

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  bindAll();
  setView(S.view);
  if (S.view === 'game') {
    renderBoard();
    renderPlayersGame();
  } else {
    renderSetupGrid();
    renderPlayersSetup();
    renderSetupTabs();
  }
});
