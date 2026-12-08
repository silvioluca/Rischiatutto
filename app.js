'use strict';

/* ============================================================
   COSTANTI
   ============================================================ */
const STORE_KEY = 'rischiatutto_v2';
const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐯', '🐵', '🐧', '🐨', '🐻', '🐰', '🐲', '🦉'];
const MAX_PLAYERS = 10;
const PALETTE = Importer.PALETTE;
const DEFAULT_SETTINGS = {
  multi: false,      // più giocatori per la stessa domanda (nel Rischia tutto sempre)
  hintChance: 25,    // slot: probabilità (%) di tre simboli uguali, cioè dell'indizio
  noBankrupt: false, // la ruota non si ferma mai su BANCAROTTA
  rtWin: 50,         // Rischia tutto: punti se corretta
  rtLose: 50,        // Rischia tutto: punti persi se sbagliata
};
const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/* ============================================================
   UTILITÀ
   ============================================================ */
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ptsLabel = p => p === 'RT' ? '★ Rischia tutto' : `${p} punti`;

function luminance(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// testo bianco se ha contrasto sufficiente (testi grandi), altrimenti scuro
function textOn(hex) {
  try { return 1.05 / (luminance(hex) + 0.05) >= 2.9 ? '#ffffff' : '#1d2433'; }
  catch { return '#ffffff'; }
}
const catVars = color => {
  const t = textOn(color);
  return `--c:${color};--ct:${t};--cs:${t === '#ffffff' ? '#ffd23f' : '#1d2433'}`;
};

/* ============================================================
   STATO
   ============================================================ */
function freshState() {
  return {
    board: Importer.parse(DEMO_TEXT, 'esempio.txt').board,
    players: [],
    // hint: true se per questo esercizio è uscito l'indizio
    // idEsercizio → { hint, results: { idGiocatore: { r, amt, d, t } } }
    // r: null (da valutare) | 'ok' | 'ko' · amt: punti standard · d: punti effettivi · t: quando
    // custom: punti (con segno) scelti a mano per questa risposta, al posto di quelli standard
    played: {},
    log: [],      // altri eventi: { id, type: 'bankrupt' | 'manual', pid, t, amt, d }
    settings: { ...DEFAULT_SETTINGS },
    wheelSeed: newSeed(), // ordine degli spicchi della ruota
    sound: true,
    mode: 'board', // 'board' (tabellone) | 'wheel' (ruota) | 'slot' (slot machine)
  };
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch { /* storage pieno o bloccato */ }
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (s && s.board && Array.isArray(s.board.categories) && s.board.categories.length) {
      s.players = Array.isArray(s.players) ? s.players : [];
      s.played = s.played && typeof s.played === 'object' ? s.played : {};
      s.sound = s.sound !== false;
      s.mode = ['wheel', 'slot'].includes(s.mode) ? s.mode : 'board';
      s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
      if (!Number.isFinite(s.wheelSeed)) s.wheelSeed = newSeed();
      return s;
    }
  } catch { /* ignora */ }
  return migrateV1();
}

// Recupera gli esercizi inseriti con la versione precedente dell'app
function migrateV1() {
  try {
    const old = JSON.parse(localStorage.getItem('rischiatutto_v1') || 'null');
    if (!old || !Array.isArray(old.categories)) return null;
    const qs = old.questions || {};
    const cats = old.categories.map(c => ({
      name: c.name,
      color: c.color,
      questions: [10, 20, 25, 30, 40, 'RT']
        .filter(p => qs[`${c.id}_${p}`]?.question)
        .map(p => ({ points: p, question: qs[`${c.id}_${p}`].question, answer: qs[`${c.id}_${p}`].answer || '' })),
    })).filter(c => c.questions.length);
    if (!cats.length) return null;
    const st = freshState();
    st.board = Importer.fromBoard({ title: 'Il mio tabellone', categories: cats });
    (old.players || []).forEach((p, i) => st.players.push(newPlayer(p.name || '', i, st.players)));
    return st;
  } catch { return null; }
}

let S = load() || freshState();

const UI = {
  q: null,             // { id, wasPlayed, hint }
  detail: null,        // giocatore mostrato nella scheda
  finished: false,     // classifica già mostrata
  spinning: false,     // ruota o slot in movimento
  draft: [],           // giocatori in modifica
  playersMode: 'start',
  importResult: null,
  importFile: '',
  importedImages: new Map(), // immagini dei .json già salvate (nome → dati)
};

/* ============================================================
   MODELLO
   ============================================================ */
function newPlayer(name, i, taken) {
  const used = new Set(taken.map(p => p.emoji));
  const emoji = AVATARS.find(a => !used.has(a)) || AVATARS[i % AVATARS.length];
  const usedC = new Set(taken.map(p => p.color));
  const color = PALETTE.find(c => !usedC.has(c)) || PALETTE[i % PALETTE.length];
  return { id: uid(), name, emoji, color, score: 0 };
}

function allQuestions(board = S.board) {
  return board.categories.flatMap(c => c.questions.map(q => ({ cat: c, q })));
}
function findQ(id) { return allQuestions().find(x => x.q.id === id) || null; }
const countQ = board => board.categories.reduce((n, c) => n + c.questions.length, 0);
const hasProgress = () => Object.keys(S.played).length > 0 || S.log.length > 0 || S.players.some(p => p.score !== 0);
const questionsLeft = () => allQuestions().filter(x => !S.played[x.q.id]);
const isComplete = () => allQuestions().every(x => S.played[x.q.id]);

/* ---------- Eventi e punteggi ----------
   Il punteggio non si somma "al volo": si ricava ripercorrendo in ordine di tempo
   risposte, bancarotte e correzioni manuali. Così una risposta si può valutare (o
   cambiare) in qualsiasi momento e il totale resta coerente. Mai sotto zero. */
let lastStamp = 0;
const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1));

function timeline() {
  const events = [];
  const ids = new Set(S.players.map(p => p.id));
  allQuestions().forEach(({ cat, q }) => {
    Object.entries(S.played[q.id]?.results || {}).forEach(([pid, ref]) => {
      events.push({ type: 'answer', pid, cat, q, ref, t: ref.t || 0 });
    });
  });
  S.log.forEach(ref => events.push({ type: ref.type, pid: ref.pid, ref, t: ref.t || 0 }));
  return events.filter(e => ids.has(e.pid)).sort((a, b) => a.t - b.t);
}

const pendingCount = pid => timeline().filter(e => e.type === 'answer' && !e.ref.r && (!pid || e.pid === pid)).length;
const isFinished = () => S.players.length > 0 && isComplete() && !pendingCount();

// Punti (con segno) assegnati a una risposta, prima del limite "mai sotto zero"
const standardPoints = r => r.r === 'ok' ? r.amt : r.r === 'ko' && r.amt ? -r.amt : 0;
const answerPoints = r => r.r && r.custom !== undefined ? r.custom : standardPoints(r);

function recalc() {
  const before = new Map(S.players.map(p => [p.id, p.score]));
  const byId = new Map(S.players.map(p => [p.id, p]));
  S.players.forEach(p => { p.score = 0; });
  timeline().forEach(({ type, pid, ref }) => {
    const p = byId.get(pid);
    const change = type === 'bankrupt' ? -p.score
      : type === 'manual' ? ref.amt
      : answerPoints(ref);
    const next = Math.max(0, p.score + change);
    ref.d = next - p.score;
    p.score = next;
  });
  return S.players
    .map(p => ({ pid: p.id, delta: p.score - before.get(p.id) }))
    .filter(x => x.delta);
}

// Mantiene i punteggi indicati anche se gli eventi non bastano a spiegarli
// (partite salvate con la versione precedente, import che conserva i punti)
function keepScores(scores) {
  recalc();
  S.players.forEach(p => {
    const diff = (scores.get(p.id) || 0) - p.score;
    if (diff) S.log.push({ id: uid(), type: 'manual', pid: p.id, amt: diff, t: stamp() });
  });
  recalc();
}
const currentScores = () => new Map(S.players.map(p => [p.id, p.score]));

// La classifica compare quando tutto è giocato E valutato
function checkFinished() {
  const now = isFinished() && !UI.q;
  if (now && !UI.finished) setTimeout(() => { if (isFinished()) showWinner(); }, 650);
  UI.finished = now;
}

// Righe del tabellone: ogni valore di punti (RT in fondo), ripetuto se serve
function boardRows(board) {
  const counts = new Map();
  board.categories.forEach(c => {
    const local = new Map();
    c.questions.forEach(q => local.set(q.points, (local.get(q.points) || 0) + 1));
    local.forEach((n, p) => counts.set(p, Math.max(counts.get(p) || 0, n)));
  });
  const cmp = (a, b) => a === 'RT' ? (b === 'RT' ? 0 : 1) : b === 'RT' ? -1 : a - b;
  const rows = [];
  [...counts.keys()].sort(cmp).forEach(p => { for (let k = 0; k < counts.get(p); k++) rows.push({ p, k }); });
  return rows;
}
const cellQuestion = (cat, p, k) => cat.questions.filter(q => q.points === p)[k] || null;

/* ============================================================
   EFFETTI: SUONI, CORIANDOLI, TOAST
   ============================================================ */
const Sfx = (() => {
  let ctx = null;
  const ac = () => {
    if (!S.sound) return null;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch { return null; }
  };
  function tone(f, t0, dur, { type = 'triangle', vol = 0.16, slide } = {}) {
    const c = ac();
    if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    const t = c.currentTime + t0;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  return {
    open: () => { tone(392, 0, 0.12); tone(587, 0.08, 0.2); },
    reveal: () => tone(440, 0, 0.35, { type: 'sine', slide: 880, vol: 0.1 }),
    ok: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.07, 0.22)),
    ko: () => tone(220, 0, 0.32, { type: 'sawtooth', vol: 0.06, slide: 110 }),
    undo: () => tone(500, 0, 0.08, { type: 'square', vol: 0.04 }),
    start: () => [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.25)),
    win: () => [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.12, 0.3, { vol: 0.14 })),
    tick: () => tone(1500, 0, 0.025, { type: 'square', vol: 0.03 }),
    bankrupt: () => [392, 330, 262, 165].forEach((f, i) => tone(f, i * 0.16, 0.34, { type: 'sawtooth', vol: 0.07 })),
    lever: () => tone(240, 0, 0.22, { type: 'sawtooth', vol: 0.05, slide: 90 }),
    stop: () => tone(150, 0, 0.09, { type: 'square', vol: 0.08, slide: 80 }),
    jackpot: () => [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) => tone(f, i * 0.1, 0.24, { vol: 0.14 })),
    land: () => [659, 988, 1318].forEach((f, i) => tone(f, i * 0.09, 0.28, { vol: 0.13 })),
  };
})();

const Confetti = (() => {
  const cv = document.getElementById('confetti');
  const cx = cv.getContext('2d');
  const COLORS = [...PALETTE, '#FFD23F'];
  let parts = [], raf = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    cv.width = innerWidth * dpr;
    cv.height = innerHeight * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function burst(x, y, n = 70, power = 1) {
    if (reducedMotion()) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (3 + Math.random() * 8) * power;
      parts.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5 * power,
        g: 0.28 + Math.random() * 0.12, w: 6 + Math.random() * 6, h: 4 + Math.random() * 6,
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        c: COLORS[i % COLORS.length], life: 0, max: 90 + Math.random() * 70, round: Math.random() < 0.3,
      });
    }
    if (!raf) { resize(); raf = requestAnimationFrame(tick); }
  }
  function tick() {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(p => p.life < p.max && p.y < innerHeight + 40);
    for (const p of parts) {
      p.life++;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + p.g;
      p.x += p.vx; p.y += p.vy; p.r += p.vr;
      cx.save();
      cx.globalAlpha = Math.min(1, (p.max - p.life) / 25);
      cx.translate(p.x, p.y);
      cx.rotate(p.r);
      cx.fillStyle = p.c;
      if (p.round) { cx.beginPath(); cx.arc(0, 0, p.w / 2.4, 0, Math.PI * 2); cx.fill(); }
      else cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life * 0.15)) + 1);
      cx.restore();
    }
    if (parts.length) raf = requestAnimationFrame(tick);
    else { cx.clearRect(0, 0, innerWidth, innerHeight); raf = 0; }
  }
  addEventListener('resize', () => { if (raf) resize(); });
  return {
    burst,
    at(el, n, power) {
      const r = el.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, n, power);
    },
    rain() {
      for (let i = 0; i < 6; i++) {
        setTimeout(() => burst(innerWidth * (0.12 + 0.76 * Math.random()), innerHeight * (0.2 + 0.2 * Math.random()), 80, 1.2), i * 280);
      }
    },
  };
})();

let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ============================================================
   IMMAGINI DEGLI ESERCIZI
   Restano nel browser (IndexedDB: localStorage sarebbe troppo piccolo).
   Negli esercizi si richiamano per nome: \includegraphics{nome}
   ============================================================ */
const Images = (() => {
  const mem = new Map();                                     // nome → { blob, url }
  const builtin = new Map(Object.entries(typeof DEMO_IMAGES === 'object' ? DEMO_IMAGES : {})); // immagini del tabellone d'esempio
  let db = null, warned = false;

  const request = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const store = mode => db.transaction('images', mode).objectStore('images');

  function remember(name, blob) {
    if (mem.has(name)) URL.revokeObjectURL(mem.get(name).url);
    mem.set(name, { blob, url: URL.createObjectURL(blob) });
  }
  function storageFailed() {
    if (warned) return;
    warned = true;
    toast('Il browser non permette di salvare le immagini: resteranno solo finché la pagina è aperta.');
  }

  return {
    async load() {
      try {
        const open = indexedDB.open('rischiatutto', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('images');
        db = await request(open);
        const [keys, blobs] = await Promise.all([request(store('readonly').getAllKeys()), request(store('readonly').getAll())]);
        keys.forEach((k, i) => remember(k, blobs[i]));
      } catch { db = null; }
    },
    async put(name, blob) {
      remember(name, blob);
      if (!db) return storageFailed();
      try { await request(store('readwrite').put(blob, name)); } catch { storageFailed(); }
    },
    async remove(name) {
      if (mem.has(name)) URL.revokeObjectURL(mem.get(name).url);
      mem.delete(name);
      if (db) try { await request(store('readwrite').delete(name)); } catch { /* niente da fare */ }
    },
    url: name => mem.get(name)?.url || builtin.get(name) || null,
    has: name => mem.has(name) || builtin.has(name),
    names: () => [...mem.keys()].sort((a, b) => a.localeCompare(b)),
    size: name => mem.get(name)?.blob.size,
    // per allegarla al .json
    async dataUrl(name) {
      const e = mem.get(name);
      if (!e) return builtin.get(name) || null;
      return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(e.blob); });
    },
  };
})();
TeX.setImageResolver(Images.url);

const cleanImageName = name => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-(?=\.)/g, '') || 'immagine';

// Nome per un'immagine incollata: dal contenuto, così la stessa immagine ha sempre lo stesso nome
async function contentName(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/\+.*/, '');
  return `immagine-${(h >>> 0).toString(16).padStart(8, '0')}.${ext}`;
}

// Foto molto grandi: ridotte a 2000 px per lato. Disegni (SVG) e GIF restano come sono.
async function prepareImage(file) {
  if (/svg|gif/.test(file.type)) return file;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size <= 1_500_000) { bmp.close(); return file; }
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return new Promise(res => cv.toBlob(b => res(b || file), 'image/webp', 0.9));
}

const isImageFile = f => /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(f.name);

// Salva le immagini. Con insert, le richiama nel testo dove si trova il cursore.
async function addImages(files, { insert = false, pasted = false } = {}) {
  const names = [];
  for (const file of files) {
    if (file.size > 30_000_000) { toast(`«${file.name}» è troppo grande.`); continue; }
    try {
      const blob = await prepareImage(file);
      const name = pasted || !file.name ? await contentName(file) : cleanImageName(file.name);
      await Images.put(name, blob);
      names.push(name);
    } catch {
      toast(`«${file.name}» non è un'immagine che il browser sa aprire (prova a salvarla come PNG o JPG).`);
    }
  }
  if (!names.length) return names;
  if (insert) insertAtCaret($('#imp-text'), names.map(n => `\\includegraphics{${n}}`).join('\n'));
  renderImageStrip();
  runImportParse();
  toast(names.length === 1 ? `Immagine «${names[0]}» pronta` : `${names.length} immagini pronte`);
  return names;
}

// Inserisce su una riga a sé, al posto della selezione
function insertAtCaret(ta, text) {
  const { selectionStart: a, selectionEnd: b, value: v } = ta;
  const pre = a > 0 && v[a - 1] !== '\n' ? '\n' : '';
  const post = b < v.length && v[b] !== '\n' ? '\n' : '';
  ta.focus();
  ta.setRangeText(pre + text + post, a, b, 'end');
}

const boardImageNames = board => [...new Set(allQuestions(board).flatMap(({ q }) =>
  [q.question, q.hint, q.answer].flatMap(TeX.imageNames)))];

// Le immagini caricate, sotto il testo: un clic le inserisce, ✕ le elimina
function renderImageStrip() {
  const names = Images.names();
  const box = $('#imp-images');
  box.hidden = !names.length;
  box.innerHTML = `<div class="imp-images-head">Immagini caricate · clicca per inserirla nel testo</div>
    <div class="imp-images-list">${names.map(n => `
      <div class="imp-image">
        <button class="imp-image-use" data-insert-image="${esc(n)}" title="Inserisci «${esc(n)}» nel testo">
          <img src="${esc(Images.url(n))}" alt=""><span>${esc(n)}</span>
        </button>
        <button class="imp-image-del" data-delete-image="${esc(n)}" aria-label="Elimina ${esc(n)}" title="Elimina">✕</button>
      </div>`).join('')}</div>`;
}

async function deleteImage(name) {
  const used = allQuestions().filter(({ q }) => [q.question, q.hint, q.answer].some(t => TeX.imageNames(t).includes(name))).length;
  if (used && !confirm(`«${name}» è usata in ${used === 1 ? '1 esercizio' : `${used} esercizi`}: senza, al suo posto comparirà un avviso. Eliminarla?`)) return;
  await Images.remove(name);
  renderImageStrip();
  runImportParse();
}

// Ingrandimento a tutto schermo (clic sull'immagine durante il gioco)
function zoomImage(img) {
  const z = $('#img-zoom');
  z.replaceChildren(Object.assign(new Image(), { src: img.src, alt: img.alt }));
  z.hidden = false;
  z.focus();
}

/* ============================================================
   MODALI (apertura/chiusura animate)
   ============================================================ */
function openOverlay(id, fromEl) {
  const ov = document.getElementById(id);
  const dlg = ov.querySelector('.dialog');
  ov.hidden = false;
  ov.classList.remove('is-closing');
  if (reducedMotion()) return;
  ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
  if (fromEl) {
    const r = fromEl.getBoundingClientRect(), d = dlg.getBoundingClientRect();
    const dx = (r.left + r.width / 2) - (d.left + d.width / 2);
    const dy = (r.top + r.height / 2) - (d.top + d.height / 2);
    const s = Math.max(0.08, Math.min(r.width / d.width, r.height / d.height));
    dlg.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(-6deg)`, opacity: 0.6 }, { transform: 'none', opacity: 1 }],
      { duration: 520, easing: 'cubic-bezier(.2,.9,.25,1.12)' },
    );
  } else {
    dlg.animate(
      [{ transform: 'translateY(24px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1.25)' },
    );
  }
}

function closeOverlay(id) {
  const ov = document.getElementById(id);
  if (ov.hidden) return;
  if (reducedMotion()) { ov.hidden = true; return; }
  ov.classList.add('is-closing');
  const a = ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in' });
  ov.querySelector('.dialog').animate([{ transform: 'none' }, { transform: 'scale(.94)' }], { duration: 160 });
  a.onfinish = () => { if (ov.classList.contains('is-closing')) { ov.hidden = true; ov.classList.remove('is-closing'); } };
}

const isOpen = id => !document.getElementById(id).hidden && !document.getElementById(id).classList.contains('is-closing');

/* ============================================================
   TABELLONE
   ============================================================ */
function renderTitle() {
  const t = $('#board-title');
  t.textContent = S.board.title || '';
  t.hidden = !S.board.title;
}

function renderBoard({ intro = false, flip = null } = {}) {
  const el = $('#board');
  const cats = S.board.categories;
  const rows = boardRows(S.board);
  el.style.setProperty('--cols', cats.length);
  el.style.setProperty('--rows', rows.length);
  el.classList.toggle('board--intro', intro && !reducedMotion());

  let html = '';
  cats.forEach((c, ci) => {
    html += `<div class="cat" style="${catVars(c.color)};--i:${ci}"><span>${esc(c.name)}</span></div>`;
  });
  rows.forEach((r, ri) => cats.forEach((c, ci) => {
    const q = cellQuestion(c, r.p, r.k);
    const i = (ri + 1) * cats.length + ci;
    const tilt = (ci + ri) % 2 ? 1.4 : -1.4;
    if (!q) { html += `<div class="tile tile--empty" style="--i:${i}"></div>`; return; }
    const rt = q.points === 'RT';
    const vars = `${catVars(c.color)};--i:${i};--tilt:${tilt}deg`;
    const played = S.played[q.id];
    if (played) {
      const who = Object.entries(played.results || {})
        .map(([pid, r]) => ({ p: S.players.find(x => x.id === pid), r }))
        .filter(x => x.p);
      html += `<button class="tile tile--played${flip === q.id ? ' tile--flip' : ''}" data-q="${q.id}" style="${vars}"
        aria-label="${esc(c.name)}, ${ptsLabel(q.points)} (già giocato)">
        <span class="tile-pts">${rt ? '★' : q.points}</span>
        <span class="tile-winners">${who.length
          ? who.map(({ p, r }) => `<span class="mini-av ${stateClass(r)}" style="--pc:${p.color}" title="${esc(p.name)}: ${resultText(r)}">${p.emoji}</span>`).join('')
          : '<span class="tile-nobody">nessuno</span>'}</span>
      </button>`;
    } else {
      html += `<button class="tile${rt ? ' tile--rt' : ''}" data-q="${q.id}" style="${vars}" aria-label="${esc(c.name)}, ${ptsLabel(q.points)}">
        ${rt ? '<span class="tile-star" aria-hidden="true">★</span><span class="tile-rt">Rischia<br>tutto!</span>' : `<span class="tile-pts">${q.points}</span>`}
      </button>`;
    }
  }));
  el.innerHTML = html;
  if (intro) setTimeout(() => el.classList.remove('board--intro'), 2500);
}

/* ============================================================
   MODALITÀ: TABELLONE, RUOTA o SLOT
   ============================================================ */
const MODES = {
  board: { icon: '🎯', name: 'Tabellone', start: 'Si parte!' },
  wheel: { icon: '🎡', name: 'Ruota', start: 'Gira la ruota!' },
  slot: { icon: '🎰', name: 'Slot machine', start: 'Tira la leva!' },
};

function renderGame(opts = {}) {
  const mode = S.mode;
  const draws = mode !== 'board';               // la domanda la sceglie la sorte
  const done = draws && !questionsLeft().length;
  $('#board').hidden = draws;
  $('#wheel-view').hidden = mode !== 'wheel' || done;
  $('#slot-view').hidden = mode !== 'slot' || done;
  $('#draw-empty').hidden = !done;
  $('#draw-side').hidden = !draws;
  renderModeMenu();
  if (draws) renderDrawSide();
  if (!draws) renderBoard(opts);
  else if (!done) (mode === 'wheel' ? renderWheel : renderSlot)(opts);
}

// Pannello comune a ruota e slot: pulsante, avanzamento, categorie
function renderDrawSide() {
  const total = countQ(S.board), left = questionsLeft().length;
  $('#draw-spin').textContent = `${MODES[S.mode].icon} ${MODES[S.mode].start}`;
  ['#draw-spin', '#wheel-hub', '#slot-lever'].forEach(sel => { $(sel).disabled = !left; });
  $('#draw-count').innerHTML = `<b>${left}</b> ${left === 1 ? 'domanda rimasta' : 'domande rimaste'} su ${total}`;
  $('#draw-bar').style.width = `${total ? (1 - left / total) * 100 : 0}%`;
  $('#draw-legend').innerHTML = S.board.categories.map(c => {
    const rem = c.questions.filter(q => !S.played[q.id]).length;
    return `<span class="wl-chip${rem ? '' : ' is-done'}" style="--c:${c.color}"
      title="${rem === 1 ? 'Ne resta 1' : `Ne restano ${rem}`}">${esc(c.name)}</span>`;
  }).join('');
}

// Durante il giro il resto della pagina non è cliccabile, così il risultato non va perso.
// I pulsanti per girare si riattivano con renderDrawSide().
function setSpinning(on) {
  UI.spinning = on;
  ['.topbar', '.side', '.scorebar'].forEach(sel => { $(sel).inert = on; });
  if (on) ['#draw-spin', '#wheel-hub', '#slot-lever'].forEach(sel => { $(sel).disabled = true; });
}

function spin() {
  if (S.mode === 'wheel') spinWheel();
  else if (S.mode === 'slot') spinSlot();
}

function renderModeMenu() {
  $('#btn-mode-icon').textContent = MODES[S.mode].icon;
  $('#btn-mode-label').textContent = MODES[S.mode].name;
  $('#mode-menu').innerHTML = Object.entries(MODES).map(([id, m]) =>
    `<button class="mode-item" role="menuitemradio" aria-checked="${id === S.mode}" data-set-mode="${id}">
      <span aria-hidden="true">${m.icon}</span>${m.name}</button>`).join('');
}

function toggleModeMenu(show) {
  $('#mode-menu').hidden = !show;
  $('#btn-mode').setAttribute('aria-expanded', String(show));
  if (show) $('#mode-menu [aria-checked="true"]').focus();
}

function setMode(mode) {
  toggleModeMenu(false);
  $('#btn-mode').focus();
  if (UI.spinning || mode === S.mode) return;
  S.mode = mode;
  save();
  renderGame({ intro: true });
  Sfx.start();
  // il focus torna alla pagina, così la barra spaziatrice fa girare ruota e slot
  $('#btn-mode').blur();
}

/* ============================================================
   RUOTA
   ============================================================ */
const WHEEL_R = 92;     // raggio degli spicchi (viewBox -100..100)
const LABEL_R = 70;     // raggio a cui sono scritti i punti
const BANKRUPT_COLOR = '#14161c';
const Wheel = { angle: 0, items: [] };

// Generatore pseudo-casuale: stesso seme → stesso ordine
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Spicchi della ruota: domande mescolate + BANCAROTTA. L'ordine dipende solo dal seme
// della partita e viene calcolato su tutte le domande: quando una esce, le altre restano al loro posto.
function wheelItems() {
  const rnd = seeded(S.wheelSeed);
  const pool = allQuestions();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // evita, finché si può, spicchi vicini con lo stesso punteggio o la stessa categoria
  const order = [];
  while (pool.length) {
    const last = order[order.length - 1];
    let k = last ? pool.findIndex(x => x.cat !== last.cat && x.q.points !== last.q.points) : 0;
    if (k < 0) k = pool.findIndex(x => x.q.points !== last.q.points);
    order.push(pool.splice(Math.max(0, k), 1)[0]);
  }
  order.splice(Math.floor(rnd() * (order.length + 1)), 0, { bankrupt: true });
  const left = order.filter(x => x.bankrupt || !S.played[x.q.id]);
  return left.length > 1 ? left : []; // resta solo BANCAROTTA: la ruota è finita
}

// Sceglie lo spicchio su cui fermarsi, rispettando le impostazioni
function pickTarget(items) {
  const allowed = items.map((_, i) => i).filter(i => !(S.settings.noBankrupt && items[i].bankrupt));
  return allowed[Math.floor(Math.random() * allowed.length)];
}

const polar = (deg, r) => {
  const a = deg * Math.PI / 180;
  return `${(r * Math.sin(a)).toFixed(3)} ${(-r * Math.cos(a)).toFixed(3)}`;
};
const segPath = (a0, a1, r) => `M0 0 L${polar(a0, r)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${polar(a1, r)}Z`;

function renderBulbs() {
  const n = 28;
  $('#wheel-bulbs').innerHTML = Array.from({ length: n }, (_, i) => {
    const [x, y] = polar(i * 360 / n, 96).split(' ');
    return `<circle class="bulb ${i % 2 ? 'b' : 'a'}" cx="${x}" cy="${y}" r="1.9"></circle>`;
  }).join('');
}

function renderWheel({ intro = false } = {}) {
  const items = wheelItems();
  Wheel.items = items;
  if (!items.length) return;

  const n = items.length, seg = 360 / n;
  const width = r => 2 * Math.PI * r / n;            // larghezza dello spicchio al raggio r

  $('#wheel-rot').innerHTML = items.map((it, i) => {
    const a0 = i * seg, mid = a0 + seg / 2;
    const color = it.bankrupt ? BANKRUPT_COLOR : it.cat.color;
    let label;
    if (it.bankrupt) {
      const size = Math.max(3, Math.min(7, width(55) * 0.6));
      label = `<text class="wb" transform="rotate(90)" x="${-(WHEEL_R - 12)}" text-anchor="start" dominant-baseline="central"
        fill="#fff" font-size="${size.toFixed(2)}">BANCAROTTA</text>`;
    } else {
      const pts = it.q.points === 'RT' ? '★' : String(it.q.points);
      const size = Math.max(4, Math.min(20, width(LABEL_R) * 0.82 / Math.max(1.1, pts.length * 0.62)));
      label = `<text y="${-LABEL_R}" text-anchor="middle" dominant-baseline="central"
        fill="${textOn(color)}" font-size="${size.toFixed(2)}">${pts}</text>`;
    }
    const cls = it.bankrupt ? ' wseg--bankrupt' : it.q.points === 'RT' ? ' wseg--rt' : '';
    return `<g class="wseg${cls}" data-i="${i}">
      <g class="wseg-shape" fill="${color}"><path d="${segPath(a0, a0 + seg, WHEEL_R)}"></path></g>
      <g transform="rotate(${mid.toFixed(3)})">${label}</g>
    </g>`;
  }).join('');
  setWheelAngle(Wheel.angle);

  const view = $('#wheel-view');
  view.classList.toggle('wheel-view--intro', intro && !reducedMotion());
  if (intro) setTimeout(() => view.classList.remove('wheel-view--intro'), 1200);
}

function setWheelAngle(a) {
  $('#wheel-rot').setAttribute('transform', `rotate(${a.toFixed(3)})`);
}

function anyOverlayOpen() {
  return [...document.querySelectorAll('.overlay')].some(o => isOpen(o.id));
}

function spinWheel() {
  if (UI.spinning || anyOverlayOpen()) return;
  const items = wheelItems();
  if (!items.length) return;
  Wheel.items = items;
  const n = items.length, seg = 360 / n;
  const target = pickTarget(items);
  const jitter = (Math.random() - 0.5) * seg * 0.6;
  const start = Wheel.angle;
  // l'indicatore è in alto: lo spicchio "target" deve finire a -centro
  const offset = ((-((target + 0.5) * seg + jitter) - start) % 360 + 360) % 360;
  const end = start + 360 * (5 + Math.floor(Math.random() * 3)) + offset;
  const dur = reducedMotion() ? 700 : 5200 + Math.random() * 1400;
  const ease = t => 1 - Math.pow(1 - t, 4);
  const idxAt = a => Math.floor(((((-a) % 360) + 360) % 360) / seg);
  const pointer = $('#wheel-pointer');
  let last = idxAt(start), lastTick = 0;

  setSpinning(true);
  $('#wheel-stage').classList.add('is-spinning');
  document.querySelectorAll('.wseg.is-landed').forEach(x => x.classList.remove('is-landed'));

  const t0 = performance.now();
  const frame = now => {
    const t = Math.min(1, Math.max(0, (now - t0) / dur));
    const a = start + (end - start) * ease(t);
    setWheelAngle(a);
    const idx = idxAt(a);
    if (idx !== last) {
      last = idx;
      if (now - lastTick > 45) {
        lastTick = now;
        Sfx.tick();
        if (!reducedMotion()) pointer.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-22deg)' }, { transform: 'rotate(0)' }], { duration: 120 });
      }
    }
    if (t < 1) requestAnimationFrame(frame);
    else landWheel(target, end);
  };
  requestAnimationFrame(frame);
}

function landWheel(target, end) {
  Wheel.angle = end % 360;
  setWheelAngle(Wheel.angle);
  $('#wheel-stage').classList.remove('is-spinning');
  const item = Wheel.items[target];
  const segEl = document.querySelector(`.wseg[data-i="${target}"]`);
  segEl?.classList.add('is-landed');
  if (item.bankrupt) Sfx.bankrupt();
  else {
    Sfx.land();
    const ptr = $('#wheel-pointer').getBoundingClientRect();
    Confetti.burst(ptr.left + ptr.width / 2, ptr.bottom, 40, 0.8);
  }
  setTimeout(() => {
    setSpinning(false);
    if (item.bankrupt) openBankrupt();
    else openQuestion(item.q.id, segEl || $('#wheel-hub'));
  }, 900);
}

/* ============================================================
   BANCAROTTA
   ============================================================ */
function openBankrupt() {
  $('#bk-players').innerHTML = S.players.map(p => `
    <button class="qp-pick" data-bankrupt="${p.id}" style="--pc:${p.color};--pt:${textOn(p.color)}">
      <span class="avatar sm">${p.emoji}</span>
      <span class="qp-name">${esc(p.name)}</span>
      <span class="bk-score">${p.score} pt</span>
    </button>`).join('');
  openOverlay('bankrupt-modal');
}

function closeBankrupt() {
  closeOverlay('bankrupt-modal');
  renderGame(); // riattiva i pulsanti per girare
}

function goBankrupt(pid) {
  const p = S.players.find(x => x.id === pid);
  if (!p) return;
  const lost = p.score;
  S.log.push({ id: uid(), type: 'bankrupt', pid, t: stamp() });
  closeOverlay('bankrupt-modal');
  refresh();
  toast(lost ? `Bancarotta: ${p.name} perde ${lost} punti` : `Bancarotta: ${p.name} non aveva punti da perdere`);
}

function undoBankrupt(id) {
  S.log = S.log.filter(x => x.id !== id);
  Sfx.undo();
  refresh();
}

/* ============================================================
   SLOT MACHINE
   Rullo 1: categoria · Rullo 2: punti · Rullo 3: solo il simbolo.
   Ogni casella ha anche un simbolo: se il terzo è uguale ai primi due, c'è l'indizio.
   ============================================================ */
const SYMBOLS = [
  { id: 'cherry', many: 'Tre ciliegie' },
  { id: 'lemon', many: 'Tre limoni' },
  { id: 'melon', many: 'Tre angurie' },
  { id: 'bell', many: 'Tre campane' },
  { id: 'gem', many: 'Tre diamanti' },
  { id: 'bar', many: 'Tre BAR' },
  { id: 'seven', many: 'Tre sette' },
];
const IDLE_TEXT = 'Tira la leva!';
// cells: per ogni rullo 4 caselle [riserva, sopra, centrale, sotto]. La riserva copre il rimbalzo finale.
// fit: quanto rimpicciolire il nome di ogni categoria (1 = dimensione piena)
const Slot = { cells: null, hit: false, text: IDLE_TEXT, fit: new Map() };
const REST = 1; // posizione del rullo da fermo: la riserva resta nascosta

const pickOne = list => list[Math.floor(Math.random() * list.length)];

function resetSlot() {
  Slot.cells = null;
  Slot.hit = false;
  Slot.text = IDLE_TEXT;
}

// Estrae la domanda (prima la categoria, poi una delle sue domande rimaste) e i tre simboli.
// I simboli sono tutti uguali se e solo se esce l'indizio.
function drawSlot() {
  const left = questionsLeft();
  const cat = pickOne([...new Set(left.map(x => x.cat))]);
  const item = pickOne(left.filter(x => x.cat === cat));
  const hint = Math.random() * 100 < S.settings.hintChance;
  const symbols = [pickOne(SYMBOLS), pickOne(SYMBOLS), pickOne(SYMBOLS)];
  if (hint) symbols.fill(symbols[0]);
  else if (symbols[0] === symbols[1]) symbols[2] = pickOne(SYMBOLS.filter(s => s !== symbols[0]));
  return { item, hint, symbols };
}

function randomCell() {
  return { symbol: pickOne(SYMBOLS), cat: pickOne(S.board.categories), points: pickOne(allQuestions()).q.points };
}

// Stessa struttura in tutti i rulli: simbolo sopra, scritta sotto (vuota nel terzo)
function slotCellHtml(reel, cell, cls = '') {
  const label = reel === 0 ? slotCatHtml(cell.cat)
    : reel === 1 ? `<span class="slot-pts">${cell.points === 'RT' ? '★' : cell.points}</span>` : '';
  return `<div class="slot-cell${cls}">
    <svg class="slot-sym" viewBox="0 0 64 64"><use href="#sym-${cell.symbol.id}"></use></svg>
    <span class="slot-label">${label}</span>
  </div>`;
}
const slotCatHtml = cat =>
  `<span class="slot-cat" style="${catVars(cat.color)};--fit:${Slot.fit.get(cat.name) || 1}">${esc(softHyphens(cat.name))}</span>`;

// Punti in cui una parola lunga può andare a capo (vocale | consonante + vocale), usati solo se serve
const SHY = String.fromCharCode(0xAD);
const softHyphens = text => text.replace(/\p{L}{12,}/gu, word =>
  word.replace(/([aeiouàèéìòù])(?=[bcdfglmnpqrstvz][aeiouàèéìòù])/gi, (v, _, i) =>
    i >= 2 && word.length - i > 3 ? v + SHY : v));

// Nomi di categoria: vanno a capo e si rimpiccioliscono finché entrano interi nello spazio.
// Se diventano troppo piccoli, lo spazio della scritta aumenta in tutti i rulli.
function fitSlotLabels() {
  const stage = $('.slot-stage');
  stage.classList.remove('has-long');
  if (measureSlotLabels() < 0.8) {
    stage.classList.add('has-long');
    measureSlotLabels();
  }
}

// Aggiorna Slot.fit e restituisce il valore più piccolo
function measureSlotLabels() {
  const probe = document.createElement('div');
  probe.className = 'slot-cell slot-probe';
  $('#reel-0').parentElement.append(probe);
  Slot.fit.clear();
  S.board.categories.forEach(cat => {
    probe.innerHTML = `<span class="slot-label">${slotCatHtml(cat)}</span>`;
    const box = probe.firstElementChild, text = box.firstElementChild;
    let fit = 1;
    const overflows = () => text.offsetHeight > box.clientHeight || text.scrollWidth > text.clientWidth;
    while (overflows() && fit > 0.35) {
      fit -= 0.05;
      text.style.setProperty('--fit', fit.toFixed(2));
    }
    Slot.fit.set(cat.name, fit.toFixed(2));
  });
  probe.remove();
  return Math.min(...Slot.fit.values());
}

function setReel(reel, cells, pos, hit = false) {
  const strip = $(`#reel-${reel}`);
  strip.innerHTML = cells.map((c, i) => slotCellHtml(reel, c, hit && i === REST + 1 ? ' is-hit' : '')).join('');
  moveReel(strip, pos);
}
const moveReel = (strip, pos) => { strip.style.transform = `translateY(calc(var(--cell) * ${(-pos).toFixed(4)}))`; };

function setSlotText(text) {
  Slot.text = text;
  $('#slot-display').textContent = text;
}

function renderSlot({ intro = false } = {}) {
  if (!Slot.cells) {
    Slot.cells = [0, 1, 2].map(() => [randomCell(), randomCell(), randomCell(), randomCell()]);
    // da ferma, all'inizio, non deve sembrare una vincita
    const [a, b, c] = Slot.cells.map(cells => cells[REST + 1]);
    if (a.symbol === b.symbol) c.symbol = pickOne(SYMBOLS.filter(s => s !== a.symbol));
  }
  fitSlotLabels();
  Slot.cells.forEach((cells, k) => setReel(k, cells, REST, Slot.hit));
  setSlotText(Slot.text);
  const view = $('#slot-view');
  view.classList.toggle('slot-view--intro', intro && !reducedMotion());
  if (intro) setTimeout(() => view.classList.remove('slot-view--intro'), 900);
}

function spinSlot() {
  if (UI.spinning || anyOverlayOpen() || !questionsLeft().length) return;
  const { item, hint, symbols } = drawSlot();
  const almost = symbols[0] === symbols[1]; // primi due uguali: il terzo si fa attendere
  const durations = reducedMotion() ? [300, 450, 600] : [1700, 2600, almost ? 5200 : 3500];

  setSpinning(true);
  Slot.hit = false;
  setSlotText('Si gira…');
  const lever = $('#slot-lever');
  lever.classList.add('is-pulled');
  setTimeout(() => lever.classList.remove('is-pulled'), 700);
  Sfx.lever();

  const reels = durations.map((dur, k) => {
    // in cima il risultato, in fondo le caselle visibili adesso: il rullo scorre verso il basso
    const result = [randomCell(), randomCell(), { symbol: symbols[k], cat: item.cat, points: item.q.points }, randomCell()];
    const filler = Array.from({ length: Math.round(dur / 70) }, randomCell);
    const cells = [...result, ...filler, ...Slot.cells[k].slice(REST)];
    const from = cells.length - 3;
    setReel(k, cells, from);
    return { k, dur, result, from, strip: $(`#reel-${k}`), last: from, stopped: false };
  });

  let lastTick = 0;
  const t0 = performance.now();
  const frame = now => {
    reels.filter(r => !r.stopped).forEach(r => {
      const t = Math.min(1, Math.max(0, (now - t0) / r.dur));
      if (t === 1) return stopReel(r);
      const bounce = t > 0.88 && !reducedMotion() ? 0.22 * Math.sin(Math.PI * (t - 0.88) / 0.12) : 0;
      const pos = REST + (r.from - REST) * Math.pow(1 - t, 2.4) - bounce;
      moveReel(r.strip, pos);
      if (Math.floor(pos) !== r.last) {
        r.last = Math.floor(pos);
        if (now - lastTick > 60) { lastTick = now; Sfx.tick(); }
      }
    });
    if (reels.some(r => !r.stopped)) requestAnimationFrame(frame);
    else landSlot(item, hint, symbols[0]);
  };

  function stopReel(r) {
    r.stopped = true;
    Slot.cells[r.k] = r.result;
    setReel(r.k, r.result, REST);
    Sfx.stop();
    if (r.k === 0) setSlotText(item.cat.name);
    if (r.k === 1) setSlotText(almost ? 'Due simboli uguali…' : slotResult(item));
  }
  requestAnimationFrame(frame);
}

const slotResult = item => `${item.cat.name}, ${item.q.points === 'RT' ? 'Rischia tutto' : `${item.q.points} punti`}`;

function landSlot(item, hint, symbol) {
  if (hint) {
    Slot.hit = true;
    Slot.cells.forEach((cells, k) => setReel(k, cells, REST, true));
    setSlotText(`${symbol.many}: indizio!`);
    Sfx.jackpot();
    Confetti.at($('#slot-window'), 120, 1.2);
  } else {
    setSlotText(slotResult(item));
    Sfx.land();
  }
  setTimeout(() => {
    setSpinning(false);
    openQuestion(item.q.id, $('#slot-window'), { hint });
  }, hint ? 1900 : 900);
}

/* ============================================================
   RISPOSTE: tabella a lato e valutazione ✓ / ✗
   ============================================================ */
const fmtDelta = d => d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0';
const resultText = r => r.r ? fmtDelta(answerPoints(r)) : 'da valutare';
const stateClass = r => r.r === 'ok' ? 'is-ok' : r.r === 'ko' ? 'is-ko' : 'is-pending';

function verdictButtons(qid, pid, r) {
  const who = esc(S.players.find(p => p.id === pid)?.name || '');
  const btn = (v, sign, label) => `<button class="vd vd--${v}${r.r === v ? ' on' : ''}" data-verdict="${v}" data-qid="${qid}" data-pid="${pid}"
    aria-pressed="${r.r === v}" aria-label="${label}, risposta di ${who}" title="${r.r === v ? 'Annulla la valutazione' : label}">${sign}</button>`;
  return `<span class="vds">${btn('ok', '✓', 'Corretta')}${btn('ko', '✗', 'Sbagliata')}</span>`;
}

// Punti della risposta: una volta valutata, cliccandoli si cambiano
function pointsButton(qid, pid, r) {
  if (!r.r) return `<b>${resultText(r)}</b>`;
  const who = esc(S.players.find(p => p.id === pid)?.name || '');
  const tone = Math.sign(answerPoints(r)); // colore secondo i punti, non secondo l'esito
  return `<button class="pts-edit${tone > 0 ? ' is-gain' : tone < 0 ? ' is-loss' : ''}" data-points data-qid="${qid}" data-pid="${pid}" title="Cambia i punti di questa risposta"
    aria-label="${resultText(r)}, cambia i punti della risposta di ${who}">${resultText(r)}</button>`;
}

function pointsNote(r) {
  if (!r.r) return '';
  const notes = [];
  if (r.custom !== undefined) notes.push(`Modificato, era ${fmtDelta(standardPoints(r))}`);
  if (r.d !== answerPoints(r)) notes.push(`Effettivi ${fmtDelta(r.d)}: non si va sotto zero`);
  return notes.map(n => `<span class="pts-note">${n}</span>`).join('');
}

// Il segno lo decide l'esito: si tolgono punti solo con un Rischia tutto sbagliato.
// Campo vuoto = torna ai punti standard.
function editPoints(btn) {
  const { qid, pid } = btn.dataset;
  const r = S.played[qid]?.results?.[pid];
  const found = findQ(qid);
  if (!r?.r || !found) return;
  const verdict = r.r;
  const loses = verdict === 'ko' && (found.q.points === 'RT' || r.amt > 0);
  inlineNumber(btn, {
    value: Math.abs(answerPoints(r)),
    placeholder: r.amt,
    sign: loses ? '−' : '+',
    label: loses ? 'Punti da togliere' : 'Punti da assegnare',
    cls: 'pts-input',
    onSave(v) {
      // esito cambiato nel frattempo: il numero si riferiva a quello di prima
      if (r.r !== verdict || S.played[qid]?.results?.[pid] !== r) return;
      const points = v === '' || !v ? 0 : loses ? -v : v;
      if (v === '' || points === standardPoints(r)) delete r.custom;
      else r.custom = points;
    },
  });
}

// ✓ assegna i punti. ✗ ne toglie solo nel Rischia tutto. Ricliccare annulla la valutazione.
function setVerdict(qid, pid, v, at) {
  const r = S.played[qid]?.results?.[pid];
  const found = findQ(qid);
  if (!r || !found) return;
  const rt = found.q.points === 'RT';
  delete r.custom;
  if (r.r === v) {
    r.r = null;
    r.amt = 0;
    Sfx.undo();
  } else {
    r.r = v;
    r.amt = v === 'ok' ? (rt ? S.settings.rtWin : found.q.points) : (rt ? S.settings.rtLose : 0);
    if (v === 'ok') { Sfx.ok(); if (at) Confetti.burst(at.x, at.y, 50, 0.8); }
    else Sfx.ko();
  }
  refresh();
}

// Più recenti in alto
function renderAnswers() {
  const rows = timeline().filter(e => e.type !== 'manual').reverse();
  const pending = pendingCount();
  $('#answers-count').textContent = pending ? `${pending} da valutare` : '';
  $('#answers-body').innerHTML = !rows.length
    ? '<p class="answers-empty">Quando associ una domanda a un giocatore la trovi qui, pronta da valutare con ✓ o ✗.</p>'
    : `<table class="ans">
        <thead><tr><th>Domanda</th><th>Giocatore</th><th>Esito</th></tr></thead>
        <tbody>${rows.map(e => {
          const p = S.players.find(x => x.id === e.pid);
          const name = `<button class="ans-name" data-player="${p.id}" title="Vedi tutte le domande di ${esc(p.name)}">${p.emoji} ${esc(p.name)}</button>`;
          if (e.type === 'bankrupt') {
            return `<tr class="is-bankrupt">
              <td><span class="ans-q" style="--c:${BANKRUPT_COLOR};--ct:#fff" aria-hidden="true">✕</span></td>
              <td>${name}<small>Bancarotta · <b>${fmtDelta(e.ref.d)}</b></small></td>
              <td><button class="btn-link" data-undo-bankrupt="${e.ref.id}">Annulla</button></td>
            </tr>`;
          }
          const pts = e.q.points === 'RT' ? '★' : e.q.points;
          return `<tr class="${stateClass(e.ref)}">
            <td><button class="ans-q" data-open="${e.q.id}" style="${catVars(e.cat.color)}"
              title="Riapri la domanda" aria-label="Riapri ${esc(e.cat.name)}, ${ptsLabel(e.q.points)}">${pts}</button></td>
            <td>${name}<small class="ans-meta"><span>${esc(e.cat.name)}</span>${pointsButton(e.q.id, e.pid, e.ref)}</small>${pointsNote(e.ref)}</td>
            <td>${verdictButtons(e.q.id, e.pid, e.ref)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
  $('#btn-ranking').hidden = !isFinished();
  $('#draw-empty-text').textContent = pending
    ? `Tutte le domande sono state giocate. Per la classifica ${pending === 1 ? 'manca 1 risposta da valutare' : `mancano ${pending} risposte da valutare`}.`
    : 'Tutte le domande sono state giocate!';
}

/* ============================================================
   PUNTEGGI
   ============================================================ */
function renderScores(changed) {
  const el = $('#scores');
  if (!S.players.length) {
    el.innerHTML = '<button class="btn-dashed scores-empty" data-act="players">👥 Aggiungi i giocatori</button>';
    return;
  }
  const max = Math.max(...S.players.map(p => p.score));
  el.innerHTML = S.players.map(p => {
    const pending = pendingCount(p.id);
    return `
    <div class="score-card${max > 0 && p.score === max ? ' is-leader' : ''}" data-pid="${p.id}" style="--pc:${p.color}"
      title="Clicca per vedere e valutare le risposte di ${esc(p.name)}">
      <button class="avatar score-av" data-detail="${p.id}" aria-label="Risposte di ${esc(p.name)}">${p.emoji}</button>
      <span class="score-meta">
        <span class="score-name">${esc(p.name)}</span>
        <button class="score-val" data-edit="${p.id}" title="Clicca per correggere il punteggio">${p.score}</button>
      </span>
      ${pending ? `<span class="score-pending" title="${pending} da valutare">${pending}</span>` : ''}
    </div>`;
  }).join('');

  (changed || []).forEach(({ pid, delta }) => {
    const card = el.querySelector(`[data-pid="${pid}"]`);
    if (!card) return;
    card.classList.add('bump');
    const f = document.createElement('span');
    f.className = 'float-delta ' + (delta > 0 ? 'up' : 'down');
    f.textContent = fmtDelta(delta);
    card.appendChild(f);
    setTimeout(() => f.remove(), 1300);
  });
}

// Ricalcola i punti, salva e ridisegna tutto ciò che dipende dalle risposte
function refresh({ game = true } = {}) {
  const changed = recalc();
  save();
  if (game && !UI.spinning) renderGame(); // non toccare ruota e slot mentre girano
  renderScores(changed);
  renderAnswers();
  if (isOpen('player-modal')) renderPlayerDetail();
  checkFinished();
}

// Sostituisce un pulsante con un campo numerico. onSave riceve un intero >= 0,
// oppure '' se il campo è vuoto. Esc annulla.
let pointerDown = false;
['pointerdown', 'pointerup', 'pointercancel'].forEach(t =>
  document.addEventListener(t, () => { pointerDown = t === 'pointerdown'; }, true));

function inlineNumber(btn, { value, placeholder = '', sign = '', label, cls, onSave }) {
  const inp = document.createElement('input');
  inp.type = 'number';
  inp.min = '0';
  inp.step = '1';
  inp.inputMode = 'numeric';
  inp.className = cls;
  inp.value = value;
  inp.placeholder = placeholder;
  inp.setAttribute('aria-label', label);
  const box = document.createElement('span');
  box.className = 'inline-edit';
  box.append(sign, inp);
  btn.replaceWith(box);
  inp.focus();
  inp.select();

  let done = false;
  const finish = ok => {
    if (done) return;
    done = true;
    if (ok) {
      const v = inp.value === '' ? '' : Number(inp.value);
      if (inp.validity.badInput || (v !== '' && (!Number.isInteger(v) || v < 0))) {
        toast('Punti non validi: scrivi un numero intero da 0 in su.');
      } else onSave(v);
    }
    refresh();
  };
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
  });
  inp.addEventListener('blur', () => {
    // se si esce cliccando altrove, salva dopo il clic: ridisegnando subito andrebbe perso
    if (!pointerDown) return finish(true);
    const later = () => setTimeout(() => finish(true));
    document.addEventListener('pointerup', later, { once: true });
    document.addEventListener('pointercancel', later, { once: true });
  });
}

function editScore(btn) {
  const p = S.players.find(x => x.id === btn.dataset.edit);
  if (!p) return;
  const start = p.score;
  inlineNumber(btn, {
    value: start,
    label: `Punteggio di ${p.name}`,
    cls: 'score-input',
    onSave(v) {
      if (v !== '' && v !== start) S.log.push({ id: uid(), type: 'manual', pid: p.id, amt: v - start, t: stamp() });
    },
  });
}

/* ============================================================
   SCHEDA GIOCATORE (risposte da vedere e valutare)
   ============================================================ */
function openPlayerDetail(pid) {
  if (!S.players.some(x => x.id === pid)) return;
  UI.detail = pid;
  renderPlayerDetail();
  openOverlay('player-modal');
}

function renderPlayerDetail() {
  const p = S.players.find(x => x.id === UI.detail);
  if (!p) return;
  const events = timeline().filter(e => e.pid === p.id);
  const answers = events.filter(e => e.type === 'answer');
  const count = r => answers.filter(e => (e.ref.r || null) === r).length;
  const ok = count('ok'), ko = count('ko'), pending = count(null);
  const manual = events.filter(e => e.type === 'manual').reduce((s, e) => s + e.ref.d, 0);
  const max = Math.max(...S.players.map(x => x.score));
  const rank = 1 + S.players.filter(x => x.score > p.score).length;
  const stats = [
    ok && `${ok} ${ok === 1 ? 'corretta' : 'corrette'}`,
    ko && `${ko} ${ko === 1 ? 'sbagliata' : 'sbagliate'}`,
    pending && `${pending} da valutare`,
  ].filter(Boolean).join(' · ');

  const head = $('#pd-head');
  head.className = 'pd-head' + (max > 0 && p.score === max ? ' is-leader' : '');
  head.setAttribute('style', `--pc:${p.color}`);
  head.innerHTML = `
    <span class="avatar xl">${p.emoji}</span>
    <div class="pd-who">
      <h2 id="pd-name" class="dialog-title sm">${esc(p.name)}</h2>
      <div class="pd-score"><b>${p.score}</b> punti · ${rank}° posto</div>
      ${stats ? `<div class="pd-stats">${stats}</div>` : ''}
    </div>`;

  const list = events.map(e => {
    if (e.type === 'manual') return '';
    if (e.type === 'bankrupt') {
      return `<div class="pd-item is-bankrupt">
        <div class="pd-bankrupt">BANCAROTTA</div>
        <div class="pd-delta">${fmtDelta(e.ref.d)}</div>
        <button class="btn-link" data-undo-bankrupt="${e.ref.id}">Annulla</button>
      </div>`;
    }
    return `<div class="pd-item ${stateClass(e.ref)}" style="${catVars(e.cat.color)}">
      <div class="pd-open" data-open="${e.q.id}" role="button" tabindex="0" title="Riapri la domanda">
        <div class="pd-tag"><span class="pd-cat">${esc(e.cat.name)}</span><span class="pd-pts">${e.q.points === 'RT' ? '★ RT' : e.q.points}</span></div>
        <div class="pd-text tex">${TeX.render(e.q.question) || '<span class="muted">(senza testo)</span>'}</div>
      </div>
      <div class="pd-delta">${pointsButton(e.q.id, p.id, e.ref)}${pointsNote(e.ref)}</div>
      ${verdictButtons(e.q.id, p.id, e.ref)}
    </div>`;
  }).join('');
  $('#pd-list').innerHTML =
    (list || '<div class="pd-empty">Non ha ancora risposto a nessuna domanda.</div>')
    + (manual ? `<div class="pd-manual">✏️ Correzioni manuali del punteggio: <b>${fmtDelta(manual)}</b></div>` : '');
}

/* ============================================================
   MODALE ESERCIZIO
   ============================================================ */
function openQuestion(id, fromEl, { hint = false } = {}) {
  const found = findQ(id);
  if (!found) return;
  const { cat, q } = found;
  UI.q = { id, wasPlayed: !!S.played[id], hint: hint || !!S.played[id]?.hint };

  $('#question-modal .dialog').setAttribute('style', catVars(cat.color));
  $('#q-cat').textContent = cat.name;
  $('#q-pts').textContent = ptsLabel(q.points);
  $('#q-text').innerHTML = TeX.render(q.question) || '<p class="muted">(Questo esercizio non ha testo)</p>';
  $('#q-hint').hidden = !UI.q.hint;
  $('#q-hint-text').innerHTML = !UI.q.hint ? ''
    : TeX.render(q.hint) || 'Questo esercizio non ha un indizio scritto: dallo a voce.';
  const hasAnswer = !!q.answer.trim();
  $('#q-answer-text').innerHTML = hasAnswer ? TeX.render(q.answer) : '';
  $('#q-answer').hidden = true;
  $('#q-reveal').hidden = !hasAnswer;
  $('#q-reveal').textContent = 'Mostra la soluzione';
  $('#q-risk').hidden = q.points !== 'RT';
  $('#q-risk').textContent = `Vale +${S.settings.rtWin} se la risposta è corretta, −${S.settings.rtLose} se è sbagliata.`;
  $('.q-body').scrollTop = 0;
  renderQPlayers();
  openOverlay('question-modal', fromEl);
  Sfx.open();
}

// Qui si indica solo chi ha risposto: i punti arrivano con la valutazione ✓ / ✗
const allowsMany = q => q.points === 'RT' || S.settings.multi;

function renderQPlayers() {
  const { q } = findQ(UI.q.id);
  $('#q-who').textContent = allowsMany(q) ? 'Chi ha risposto? (anche più di uno)' : 'Chi ha risposto?';
  const res = S.played[q.id]?.results || {};
  const wrap = $('#q-players');
  if (!S.players.length) {
    wrap.innerHTML = '<span class="muted">Nessun giocatore: aggiungili dal pulsante 👥 Giocatori.</span>';
    return;
  }
  wrap.classList.toggle('has-pick', !allowsMany(q) && S.players.some(p => res[p.id]));
  wrap.innerHTML = S.players.map(p => {
    const r = res[p.id];
    const verdict = r?.r === 'ok' ? 'corretta' : r?.r === 'ko' ? 'sbagliata' : '';
    return `<button class="qp-pick${r ? ' on' : ''}" data-pick="${p.id}" aria-pressed="${!!r}"
      style="--pc:${p.color};--pt:${textOn(p.color)}" title="${r ? 'Togli l\'associazione' : `Ha risposto ${esc(p.name)}`}">
      <span class="avatar sm">${p.emoji}</span>
      <span class="qp-name">${esc(p.name)}</span>
      ${verdict ? `<span class="qp-verdict">${verdict}</span>` : ''}
    </button>`;
  }).join('');
}

// Associa la domanda al giocatore, senza assegnare punti. Ricliccare toglie l'associazione.
// Un solo giocatore per domanda, salvo nel Rischia tutto o con la risposta multipla attiva.
function pickAnswer(pid) {
  const { q } = findQ(UI.q.id);
  const entry = S.played[q.id] || (S.played[q.id] = { results: {} });
  if (entry.results[pid]) {
    delete entry.results[pid];
  } else {
    if (!allowsMany(q)) entry.results = {};
    entry.results[pid] = { r: null, d: 0, amt: 0, t: stamp() };
  }
  Sfx.undo();
  renderQPlayers();
  refresh({ game: false }); // il gioco sotto si aggiorna alla chiusura
}

function toggleReveal() {
  const box = $('#q-answer');
  box.hidden = !box.hidden;
  $('#q-reveal').textContent = box.hidden ? 'Mostra la soluzione' : 'Nascondi la soluzione';
  if (!box.hidden) {
    Sfx.reveal();
    box.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
  }
}

function closeQuestion() {
  if (!UI.q) return;
  const { id, wasPlayed, hint } = UI.q;
  if (!S.played[id]) S.played[id] = { results: {} };
  if (hint) S.played[id].hint = true; // riaprendo la domanda l'indizio resta visibile
  UI.q = null;
  closeOverlay('question-modal');
  renderGame({ flip: wasPlayed ? null : id });
  refresh({ game: false });
  if (!wasPlayed && isComplete() && pendingCount()) {
    toast('Domande finite! Valuta le risposte in sospeso per vedere la classifica.');
  }
}

/* ============================================================
   IMPOSTAZIONI
   ============================================================ */
function openSettings() {
  $('#set-multi').checked = S.settings.multi;
  $('#set-nobankrupt').checked = S.settings.noBankrupt;
  $('#set-hint').value = S.settings.hintChance;
  $('#set-rtwin').value = S.settings.rtWin;
  $('#set-rtlose').value = S.settings.rtLose;
  $('#set-sound').checked = S.sound;
  openOverlay('settings-modal');
}

function bindSettings() {
  $('#btn-settings').addEventListener('click', openSettings);
  ['#set-close', '#set-done'].forEach(sel => $(sel).addEventListener('click', () => closeOverlay('settings-modal')));
  $('#set-multi').addEventListener('change', e => { S.settings.multi = e.target.checked; save(); });
  $('#set-nobankrupt').addEventListener('change', e => { S.settings.noBankrupt = e.target.checked; save(); });
  $('#set-sound').addEventListener('change', e => { S.sound = e.target.checked; save(); Sfx.undo(); });
  [['#set-rtwin', 'rtWin'], ['#set-rtlose', 'rtLose'], ['#set-hint', 'hintChance', 100]].forEach(([sel, key, max = Infinity]) => {
    const inp = $(sel);
    inp.addEventListener('input', () => {
      const v = parseInt(inp.value, 10);
      if (v >= 0 && v <= max) { S.settings[key] = v; save(); }
    });
    // campo vuoto o fuori dai limiti: torna all'ultimo valore valido
    inp.addEventListener('change', () => { inp.value = S.settings[key]; });
  });
}

/* ============================================================
   MODALE GIOCATORI
   ============================================================ */
function openPlayers(mode) {
  UI.playersMode = mode;
  UI.draft = S.players.length ? S.players.map(p => ({ ...p })) : [];
  while (UI.draft.length < 2) UI.draft.push(newPlayer('', UI.draft.length, UI.draft));
  const start = mode === 'start';
  UI.pendingMode = S.mode;
  $('#players-title').textContent = start ? 'Chi gioca?' : 'Giocatori';
  const canResume = start && hasProgress() && S.players.length > 0;
  $('#btn-play').textContent = !start ? 'Salva ✓' : canResume ? 'Nuova partita 🚀' : 'Si gioca! 🚀';
  $('#players-close').hidden = start;
  $('#btn-resume').hidden = !canResume;
  document.querySelectorAll('.mode-card').forEach(c => c.classList.toggle('is-current', c.dataset.mode === S.mode));
  renderDraft();
  renderDeckSummary();
  showStep(start ? 'mode' : 'players', false);
  openOverlay('players-modal');
}

function showStep(step, animate = true) {
  const modeStep = $('#step-mode'), playersStep = $('#step-players');
  modeStep.hidden = step !== 'mode';
  playersStep.hidden = step !== 'players';
  const shown = step === 'mode' ? modeStep : playersStep;
  if (step === 'players') {
    const m = MODES[UI.pendingMode];
    $('#mode-chip-label').textContent = `${m.icon} ${m.name} · cambia`;
    $('#btn-mode-back').closest('.mode-chip-row').hidden = UI.playersMode !== 'start';
    const empty = [...document.querySelectorAll('.prow-input')].find(i => !i.value);
    if (empty && !matchMedia('(pointer: coarse)').matches) setTimeout(() => empty.focus(), 60);
  }
  if (animate && !reducedMotion()) {
    const dx = step === 'players' ? 40 : -40;
    shown.animate([{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }],
      { duration: 340, easing: 'cubic-bezier(.2,.9,.3,1.2)' });
  }
}

function chooseMode(mode) {
  UI.pendingMode = mode;
  document.querySelectorAll('.mode-card').forEach(c => c.classList.toggle('is-current', c.dataset.mode === mode));
  Sfx.undo();
  showStep('players');
}

function renderDraft(animateIndex = -1) {
  $('#player-rows').innerHTML = UI.draft.map((p, i) => `
    <div class="prow${i === animateIndex ? ' prow--new' : ''}" style="--pc:${p.color}">
      <button class="avatar avatar-btn" data-act="avatar" data-i="${i}" title="Cambia animaletto" aria-label="Cambia animaletto">${p.emoji}</button>
      <input class="prow-input" data-i="${i}" value="${esc(p.name)}" placeholder="Giocatore ${i + 1}" maxlength="24" autocomplete="off" aria-label="Nome giocatore ${i + 1}">
      <button class="prow-del" data-act="del" data-i="${i}" ${UI.draft.length <= 1 ? 'disabled' : ''} title="Rimuovi" aria-label="Rimuovi">✕</button>
    </div>`).join('');
  $('#btn-add-player').disabled = UI.draft.length >= MAX_PLAYERS;
}

function addDraftPlayer() {
  if (UI.draft.length >= MAX_PLAYERS) return;
  UI.draft.push(newPlayer('', UI.draft.length, UI.draft));
  renderDraft(UI.draft.length - 1);
  const inputs = document.querySelectorAll('.prow-input');
  inputs[inputs.length - 1].focus();
}

function cycleAvatar(i) {
  const p = UI.draft[i];
  const used = new Set(UI.draft.filter((_, j) => j !== i).map(x => x.emoji));
  let k = AVATARS.indexOf(p.emoji);
  do { k = (k + 1) % AVATARS.length; } while (used.has(AVATARS[k]) && used.size < AVATARS.length);
  p.emoji = AVATARS[k];
  const btn = document.querySelector(`.avatar-btn[data-i="${i}"]`);
  btn.textContent = p.emoji;
  if (!reducedMotion()) btn.animate([{ transform: 'scale(.6) rotate(-20deg)' }, { transform: 'scale(1.15) rotate(8deg)' }, { transform: 'none' }], { duration: 380 });
  Sfx.undo();
}

function renderDeckSummary() {
  const b = S.board;
  $('#deck-summary').innerHTML = `<span class="deck-emoji">📚</span>
    <span><b>${esc(b.title || 'Tabellone')}</b><br>
    <small>${b.categories.length} categorie · ${countQ(b)} esercizi</small></span>`;
}

function confirmPlayers() {
  const players = UI.draft.map((p, i) => ({ ...p, name: p.name.trim() || `Giocatore ${i + 1}` }));
  if (UI.playersMode === 'start') {
    S.players = players.map(p => ({ ...p, score: 0 }));
    S.played = {};
    S.log = [];
    S.wheelSeed = newSeed();
    resetSlot();
    S.mode = UI.pendingMode;
    closeOverlay('players-modal');
    renderGame({ intro: true });
    refresh({ game: false });
    Sfx.start();
    setTimeout(() => Confetti.burst(innerWidth / 2, innerHeight * 0.35, 90, 1.1), 120);
    const who = players.length === 1 ? players[0].name : players.length + ' giocatori';
    toast(`${MODES[S.mode].start} In bocca al lupo a ${who} 🍀`);
  } else {
    S.players = players;
    // rimuovi risposte ed eventi dei giocatori eliminati
    const ids = new Set(players.map(p => p.id));
    Object.values(S.played).forEach(e => Object.keys(e.results || {}).forEach(pid => { if (!ids.has(pid)) delete e.results[pid]; }));
    S.log = S.log.filter(x => ids.has(x.pid));
    closeOverlay('players-modal');
    refresh();
  }
}

/* ============================================================
   MODALE IMPORT
   ============================================================ */
function openImport() {
  UI.importResult = null;
  UI.importFile = '';
  $('#imp-text').value = '';
  $('#imp-file-name').textContent = '';
  $('#imp-reset-row').hidden = !hasProgress();
  $('#imp-reset').checked = true;
  renderImageStrip();
  renderImportPreview();
  openOverlay('import-modal');
}

async function readFileText(file) {
  let text = await file.text();
  if (text.includes('�')) {
    // probabilmente un CSV salvato da Excel in Windows-1252
    text = await new Promise(res => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => res(text);
      fr.readAsText(file, 'windows-1252');
    });
  }
  return text;
}

// Più file insieme: le immagini si salvano, il primo file di testo si carica.
// Così un .tex si può importare insieme alle sue figure.
async function handleFiles(list) {
  const files = [...list];
  const images = files.filter(isImageFile);
  const text = files.find(f => !isImageFile(f));
  if (images.length) await addImages(images, { insert: !text });
  if (text) await handleFile(text);
}

async function handleFile(file) {
  if (!file) return;
  if (/\.(xlsx?|ods|docx?|pdf)$/i.test(file.name)) {
    toast('Salva il foglio come CSV (o il documento come .txt) e riprova.');
    return;
  }
  if (file.size > 3_000_000) { toast('Il file è troppo grande'); return; }
  const text = await readFileText(file);
  UI.importFile = file.name;
  $('#imp-text').value = text;
  $('#imp-file-name').textContent = `📄 ${file.name}`;
  runImportParse();
}

function runImportParse() {
  const text = $('#imp-text').value;
  if (!text.trim()) {
    UI.importResult = null;
    UI.importFile = '';
    $('#imp-file-name').textContent = '';
    renderImportPreview();
    return;
  }
  const res = Importer.parse(text, UI.importFile);
  // immagini allegate al .json: si salvano, poi si rifà l'anteprima
  const fresh = Object.entries(res.images || {}).filter(([n, data]) => UI.importedImages.get(n) !== data);
  if (fresh.length) {
    Promise.all(fresh.map(async ([n, data]) => {
      await Images.put(cleanImageName(n), await (await fetch(data)).blob());
      UI.importedImages.set(n, data);
    })).then(() => { renderImageStrip(); runImportParse(); }, () => toast('Alcune immagini del file non si sono potute leggere.'));
  }
  if (res.board) {
    if (!res.board.title && UI.importFile) res.board.title = UI.importFile.replace(/\.[^.]+$/, '');
    res.issues = new Map();
    res.board.categories.forEach(c => c.questions.forEach(q => {
      const list = [...TeX.check(q.question), ...TeX.check(q.hint), ...TeX.check(q.answer)];
      if (list.length) res.issues.set(q.id, list);
    }));
  }
  UI.importResult = res;
  renderImportPreview();
}

function renderImportPreview() {
  const box = $('#imp-preview');
  const res = UI.importResult;
  const apply = $('#imp-apply');
  if (!res) {
    box.innerHTML = `<div class="imp-empty">
      <p>Carica un file o incolla il testo:<br>qui vedrai l'anteprima del tabellone.</p>
      <p class="muted">Non sai da dove partire? Scarica un modello qui sotto 👇</p>
    </div>`;
    apply.disabled = true;
    return;
  }
  const { board, warnings, errors, format } = res;
  let html = '';
  if (board) {
    const hints = allQuestions(board).filter(x => x.q.hint.trim()).length;
    html += `<div class="imp-stats">
      <span class="imp-format">${Importer.FORMAT_LABEL[format]}</span>
      <span><b>${board.categories.length}</b> categorie · <b>${countQ(board)}</b> esercizi · <b>${hints}</b> con indizio</span>
      ${board.title ? `<span class="imp-title">«${esc(board.title)}»</span>` : ''}
    </div>
    <div class="imp-cats">${board.categories.map((c, ci) => `
      <div class="imp-cat" style="${catVars(c.color)}">
        <div class="imp-cat-name">${esc(c.name)}</div>
        <div class="imp-chips">${c.questions.map((q, qi) => `<button class="imp-chip${res.issues.has(q.id) ? ' has-issue' : ''}${q.question ? '' : ' is-empty'}" data-ci="${ci}" data-qi="${qi}" title="${res.issues.has(q.id) ? 'Errore LaTeX' : 'Anteprima'}">${q.points === 'RT' ? '★' : q.points}</button>`).join('')}</div>
      </div>`).join('')}
    </div>
    <div id="imp-qpreview" class="imp-qpreview"></div>`;
  }
  const latex = [];
  if (board && res.issues.size) {
    board.categories.forEach(c => c.questions.forEach(q => {
      (res.issues.get(q.id) || []).forEach(m => latex.push(`LaTeX in «${c.name}» ${q.points === 'RT' ? 'RT' : q.points}: ${m}`));
    }));
  }
  const list = (items, cls, icon) => {
    if (!items.length) return '';
    const shown = items.slice(0, 6).map(m => `<li>${icon} ${esc(m)}</li>`).join('');
    const more = items.length > 6 ? `<li class="muted">…e altri ${items.length - 6}</li>` : '';
    return `<ul class="imp-msgs ${cls}">${shown}${more}</ul>`;
  };
  html += list(errors, 'err', '⛔') + list(latex, 'warn', '🧮') + list(warnings, 'warn', '⚠️');
  box.innerHTML = html;
  apply.disabled = !board || errors.length > 0;

  if (board) {
    // mostra subito il primo esercizio con un problema, altrimenti il primo
    const firstIssue = box.querySelector('.imp-chip.has-issue') || box.querySelector('.imp-chip');
    if (firstIssue) showImportQuestion(firstIssue);
  }
}

function showImportQuestion(chip) {
  const { board } = UI.importResult;
  const c = board.categories[+chip.dataset.ci];
  const q = c.questions[+chip.dataset.qi];
  document.querySelectorAll('.imp-chip.on').forEach(x => x.classList.remove('on'));
  chip.classList.add('on');
  const issues = UI.importResult.issues.get(q.id) || [];
  $('#imp-qpreview').innerHTML = `
    <div class="imp-q-head" style="${catVars(c.color)}">${esc(c.name)} · ${ptsLabel(q.points)}</div>
    <div class="tex imp-q-text">${TeX.render(q.question) || '<span class="muted">(vuoto)</span>'}</div>
    ${q.hint ? `<div class="imp-q-answer imp-q-hint"><span>Indizio</span><div class="tex">${TeX.render(q.hint)}</div></div>` : ''}
    ${q.answer ? `<div class="imp-q-answer"><span>✅ Soluzione</span><div class="tex">${TeX.render(q.answer)}</div></div>` : ''}
    ${issues.length ? `<div class="imp-q-issue">🧮 ${issues.map(esc).join('<br>🧮 ')}</div>` : ''}`;
}

function remapPlayed(oldB, newB, played) {
  const out = {};
  oldB.categories.forEach((oc, ci) => {
    const nc = newB.categories[ci];
    if (!nc) return;
    const seen = new Map();
    oc.questions.forEach(oq => {
      const k = seen.get(oq.points) || 0;
      seen.set(oq.points, k + 1);
      if (!played[oq.id]) return;
      const nq = cellQuestion(nc, oq.points, k);
      if (nq) out[nq.id] = played[oq.id];
    });
  });
  return out;
}

function applyImport() {
  const res = UI.importResult;
  if (!res || !res.board || res.errors.length) return;
  const board = res.board;
  const reset = !hasProgress() || $('#imp-reset').checked;
  if (reset) {
    S.played = {};
    S.log = [];
    S.board = board;
  } else {
    const scores = currentScores();
    S.played = remapPlayed(S.board, board, S.played);
    S.board = board;
    keepScores(scores);
  }
  S.wheelSeed = newSeed();
  resetSlot();
  closeOverlay('import-modal');
  renderTitle();
  renderGame({ intro: true });
  refresh({ game: false });
  renderDeckSummary();
  Sfx.start();
  toast(`📚 Caricati ${countQ(board)} esercizi in ${board.categories.length} categorie!`);
}

async function download(kind) {
  const names = boardImageNames(S.board).filter(Images.has);
  const images = {};
  if (kind === 'json') for (const n of names) images[n] = await Images.dataUrl(n);
  else if (names.length) toast('Le immagini non sono nel file .' + kind + ': per portarle con te usa il .json.');
  const base = (S.board.title || 'tabellone').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'tabellone';
  const map = {
    txt: [Importer.toText(S.board), 'text/plain'],
    json: [Importer.toJSON(S.board, images), 'application/json'],
    csv: ['﻿' + Importer.toCSV(S.board), 'text/csv'],
  };
  const [content, mime] = map[kind];
  const url = URL.createObjectURL(new Blob([content], { type: mime + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${base}.${kind}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ============================================================
   FINE PARTITA
   ============================================================ */
function showWinner() {
  closeOverlay('player-modal');
  const ranked = [...S.players].sort((a, b) => b.score - a.score);
  if (!ranked.length) { toast('Tabellone completato!'); return; }
  const top = ranked[0].score;
  const winners = ranked.filter(p => p.score === top);
  $('#win-title').textContent = winners.length > 1 ? 'Pareggio! 🤝' : `Ha vinto ${winners[0].name}!`;
  $('#win-sub').textContent = winners.length > 1
    ? `${winners.map(w => w.name).join(' e ')} a pari merito con ${top} punti.`
    : `Con ${top} punti. Applausi! 👏`;

  const podium = [ranked[1], ranked[0], ranked[2]];
  $('#win-podium').innerHTML = podium.map((p, i) => {
    if (!p) return '<div class="podium-col podium-col--empty"></div>';
    const place = [2, 1, 3][i];
    return `<div class="podium-col podium-col--${place}" style="--pc:${p.color}">
      <span class="avatar lg">${p.emoji}</span>
      <span class="podium-name">${esc(p.name)}</span>
      <span class="podium-score">${p.score}</span>
      <span class="podium-step">${place}°</span>
    </div>`;
  }).join('');
  $('#win-rest').innerHTML = ranked.slice(3).map((p, i) =>
    `<span class="win-rest-item">${i + 4}° ${p.emoji} ${esc(p.name)} · <b>${p.score}</b></span>`).join('');
  openOverlay('win-modal');
  Sfx.win();
  Confetti.rain();
}

/* ============================================================
   EVENTI
   ============================================================ */
function bind() {
  // tabellone
  $('#board').addEventListener('click', e => {
    const tile = e.target.closest('[data-q]');
    if (tile) openQuestion(tile.dataset.q, tile);
  });

  // ruota
  $('#wheel-hub').addEventListener('click', spinWheel);
  $('#slot-lever').addEventListener('click', spinSlot);
  $('#draw-spin').addEventListener('click', spin);
  $('#btn-ranking').addEventListener('click', showWinner);

  // barra in alto
  $('#btn-mode').addEventListener('click', () => toggleModeMenu($('#mode-menu').hidden));
  $('#mode-menu').addEventListener('click', e => {
    const item = e.target.closest('[data-set-mode]');
    if (item) setMode(item.dataset.setMode);
  });
  $('#mode-menu').addEventListener('keydown', e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const items = [...$('#mode-menu').children];
    items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
  });
  document.addEventListener('pointerdown', e => {
    if (!$('#mode-menu').hidden && !e.target.closest('.mode-switch')) toggleModeMenu(false);
  });
  $('#btn-import').addEventListener('click', openImport);
  $('#btn-players').addEventListener('click', () => openPlayers('edit'));
  $('#btn-new').addEventListener('click', () => openPlayers('start'));
  $('#btn-fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });

  // punteggi
  $('#scores').addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]');
    if (ed) return editScore(ed);
    if (e.target.closest('.score-input')) return;
    if (e.target.closest('[data-act="players"]')) return openPlayers('edit');
    const card = e.target.closest('[data-pid]');
    if (card) openPlayerDetail(card.dataset.pid);
  });

  // tabella delle risposte e scheda giocatore
  $('#pd-close').addEventListener('click', () => closeOverlay('player-modal'));
  ['#answers-body', '#pd-list'].forEach(sel => {
    const box = $(sel);
    box.addEventListener('click', e => {
      const v = e.target.closest('[data-verdict]');
      if (v) {
        const { verdict, qid, pid } = v.dataset;
        const r = v.getBoundingClientRect();
        setVerdict(qid, pid, verdict, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
        // da tastiera: la tabella è stata ridisegnata, ridai il focus allo stesso pulsante
        if (e.detail === 0) box.querySelector(`[data-verdict="${verdict}"][data-qid="${qid}"][data-pid="${pid}"]`)?.focus();
        return;
      }
      const pts = e.target.closest('[data-points]');
      if (pts) return editPoints(pts);
      const undo = e.target.closest('[data-undo-bankrupt]');
      if (undo) return undoBankrupt(undo.dataset.undoBankrupt);
      const who = e.target.closest('[data-player]');
      if (who) return openPlayerDetail(who.dataset.player);
      const open = e.target.closest('[data-open]');
      if (open) { closeOverlay('player-modal'); openQuestion(open.dataset.open); }
    });
  });
  $('#pd-list').addEventListener('keydown', e => {
    const open = e.target.closest('.pd-open');
    if (open && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open.click(); }
  });

  // bancarotta
  $('#bk-none').addEventListener('click', closeBankrupt);
  $('#bk-players').addEventListener('click', e => {
    const b = e.target.closest('[data-bankrupt]');
    if (b) goBankrupt(b.dataset.bankrupt);
  });

  // dopo il caricamento dei caratteri o un ridimensionamento i nomi vanno rimisurati
  const refitSlot = () => { if (S.mode === 'slot' && !UI.spinning && questionsLeft().length) renderSlot(); };
  document.fonts?.ready.then(refitSlot);
  document.fonts?.addEventListener?.('loadingdone', refitSlot);
  let refitTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(refitTimer); refitTimer = setTimeout(refitSlot, 150); });

  bindSettings();

  // modale esercizio
  $('#q-close').addEventListener('click', closeQuestion);
  $('#q-reveal').addEventListener('click', toggleReveal);
  $('#q-players').addEventListener('click', e => {
    const pick = e.target.closest('[data-pick]');
    if (pick) pickAnswer(pick.dataset.pick);
  });

  // modale giocatori
  $('#player-rows').addEventListener('input', e => {
    const inp = e.target.closest('.prow-input');
    if (inp) UI.draft[+inp.dataset.i].name = inp.value;
  });
  $('#player-rows').addEventListener('keydown', e => {
    const inp = e.target.closest('.prow-input');
    if (!inp || e.key !== 'Enter') return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) return confirmPlayers();
    const inputs = [...document.querySelectorAll('.prow-input')];
    const i = inputs.indexOf(inp);
    if (i < inputs.length - 1) inputs[i + 1].focus();
    else if (UI.draft.length < MAX_PLAYERS && inp.value.trim()) addDraftPlayer();
    else $('#btn-play').focus();
  });
  $('#player-rows').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const i = +b.dataset.i;
    if (b.dataset.act === 'avatar') cycleAvatar(i);
    if (b.dataset.act === 'del' && UI.draft.length > 1) { UI.draft.splice(i, 1); renderDraft(); }
  });
  $('#btn-add-player').addEventListener('click', addDraftPlayer);
  $('#btn-play').addEventListener('click', confirmPlayers);
  document.querySelectorAll('.mode-card').forEach(c => c.addEventListener('click', () => chooseMode(c.dataset.mode)));
  $('#btn-mode-back').addEventListener('click', () => showStep('mode'));
  $('#btn-resume').addEventListener('click', () => closeOverlay('players-modal'));
  $('#players-close').addEventListener('click', () => closeOverlay('players-modal'));
  $('#btn-deck-import').addEventListener('click', openImport);

  // modale import
  $('#imp-close').addEventListener('click', () => closeOverlay('import-modal'));
  $('#imp-cancel').addEventListener('click', () => closeOverlay('import-modal'));
  $('#imp-apply').addEventListener('click', applyImport);
  $('#imp-file').addEventListener('change', e => { handleFiles(e.target.files); e.target.value = ''; });
  $('#imp-add-image').addEventListener('click', () => $('#imp-image-file').click());
  $('#imp-image-file').addEventListener('change', e => { addImages([...e.target.files], { insert: true }); e.target.value = ''; });
  // incollare o trascinare un'immagine nel testo la inserisce dove c'è il cursore
  $('#imp-text').addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])].filter(isImageFile);
    if (!files.length) return;
    e.preventDefault();
    addImages(files, { insert: true, pasted: true });
  });
  $('#imp-text').addEventListener('drop', e => {
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    e.stopPropagation();
    handleFiles(files);
  });
  $('#imp-images').addEventListener('click', e => {
    const use = e.target.closest('[data-insert-image]');
    if (use) { insertAtCaret($('#imp-text'), `\\includegraphics{${use.dataset.insertImage}}`); runImportParse(); return; }
    const del = e.target.closest('[data-delete-image]');
    if (del) deleteImage(del.dataset.deleteImage);
  });
  // durante il gioco: clic su un'immagine per ingrandirla
  ['#q-text', '#q-hint-text', '#q-answer-text'].forEach(sel => $(sel).addEventListener('click', e => {
    const img = e.target.closest('.tex-img');
    if (img) zoomImage(img);
  }));
  $('#img-zoom').addEventListener('click', () => { $('#img-zoom').hidden = true; });
  let parseTimer = 0;
  $('#imp-text').addEventListener('input', () => { clearTimeout(parseTimer); parseTimer = setTimeout(runImportParse, 300); });
  $('#imp-edit-current').addEventListener('click', () => {
    UI.importFile = '';
    $('#imp-file-name').textContent = '';
    $('#imp-text').value = Importer.toText(S.board);
    runImportParse();
    $('#imp-text').focus();
    $('#imp-text').setSelectionRange(0, 0);
    $('#imp-text').scrollTop = 0;
  });
  $('#imp-preview').addEventListener('click', e => {
    const chip = e.target.closest('.imp-chip');
    if (chip) showImportQuestion(chip);
  });
  document.querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', () => download(b.dataset.dl)));

  const drop = $('#imp-drop');
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, () => drop.classList.remove('is-over')));

  // trascinare un file ovunque apre l'import
  window.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', e => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    if (UI.spinning) return;
    if (!isOpen('import-modal')) openImport();
    handleFiles(e.dataTransfer.files);
  });

  // modale vincitore
  $('#win-close').addEventListener('click', () => closeOverlay('win-modal'));
  $('#win-again').addEventListener('click', () => { closeOverlay('win-modal'); openPlayers('start'); });

  // clic sullo sfondo scuro
  ['question-modal', 'import-modal', 'win-modal', 'players-modal', 'player-modal', 'bankrupt-modal', 'settings-modal'].forEach(id => {
    document.getElementById(id).addEventListener('mousedown', e => {
      if (e.target.id !== id) return;
      if (id === 'question-modal') closeQuestion();
      else if (id === 'bankrupt-modal') closeBankrupt();
      else if (id === 'players-modal') { if (UI.playersMode !== 'start') closeOverlay(id); }
      else closeOverlay(id);
    });
  });

  // tastiera
  document.addEventListener('keydown', e => {
    // barra spaziatrice = gira ruota o slot (se non si sta scrivendo o usando un pulsante)
    if (e.key === ' ' && S.mode !== 'board' && !anyOverlayOpen()
      && (document.activeElement === document.body || !document.activeElement)) {
      e.preventDefault();
      spin();
      return;
    }
    if (e.key !== 'Escape') return;
    if (!$('#img-zoom').hidden) { $('#img-zoom').hidden = true; return; }
    if (!$('#mode-menu').hidden) { toggleModeMenu(false); $('#btn-mode').focus(); return; }
    if (isOpen('win-modal')) closeOverlay('win-modal');
    else if (isOpen('settings-modal')) closeOverlay('settings-modal');
    else if (isOpen('bankrupt-modal')) closeBankrupt();
    else if (isOpen('import-modal')) closeOverlay('import-modal');
    else if (isOpen('question-modal')) closeQuestion();
    else if (isOpen('player-modal')) closeOverlay('player-modal');
    else if (isOpen('players-modal') && UI.playersMode !== 'start') closeOverlay('players-modal');
  });

  document.addEventListener('fullscreenchange', () => {
    $('#btn-fullscreen').textContent = document.fullscreenElement ? '🗗' : '⛶';
  });
}

/* ============================================================
   AVVIO
   ============================================================ */
bind();
renderBulbs();
renderTitle();
// esercizi salvati prima degli indizi: quelli del tabellone d'esempio ricevono il loro
if (allQuestions().some(x => x.q.hint === undefined)) {
  const demo = new Map(allQuestions(freshState().board).map(x => [x.q.question, x.q.hint]));
  allQuestions().forEach(({ q }) => { q.hint ??= demo.get(q.question) || ''; });
  save();
}
// partita salvata prima degli eventi: conserva i punteggi com'erano
if (!Array.isArray(S.log)) { S.log = []; keepScores(currentScores()); }
else recalc();
UI.finished = isFinished();
renderGame();
renderScores();
renderAnswers();
openPlayers('start');
Images.load().then(() => {
  if (UI.q) openQuestion(UI.q.id, null, { hint: UI.q.hint });
  if (isOpen('import-modal')) { renderImageStrip(); runImportParse(); }
});
