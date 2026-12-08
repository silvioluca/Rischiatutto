'use strict';

/* ============================================================
   Importer — legge categorie ed esercizi da:
     • testo / LaTeX (.txt .tex .md)   # Categoria / ## punti / ??? / ---
     • JSON (.json)
     • CSV / TSV (.csv)                categoria;punti;domanda;risposta;colore;indizio
   e li riesporta negli stessi formati.
   ============================================================ */
const Importer = (() => {
  const PALETTE = [
    '#E63E62', '#3D7EFF', '#F5B400', '#12A594', '#8E4DE8',
    '#E8710A', '#E0479E', '#2FA84F', '#0A97D9', '#5B5BD6',
  ];

  const FORMAT_LABEL = { text: 'Testo / LaTeX', json: 'JSON', csv: 'CSV' };

  let seq = 0;
  const newId = p => p + Date.now().toString(36) + (seq++).toString(36);

  const str = v => (v === undefined || v === null) ? '' : String(v);
  const isHex = c => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c || '').trim());
  const fmtPts = p => p === 'RT' ? '«Rischia tutto»' : `${p} punti`;

  function parsePoints(v) {
    if (typeof v === 'number' && isFinite(v)) return Math.max(0, Math.round(v));
    const s = str(v).trim();
    if (!s) return null;
    if (/^(rt|rischia\s*tutto!?|rischiatutto!?|★|⭐|\*)$/i.test(s)) return 'RT';
    const m = s.match(/^\+?(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  }

  function autoPts(cat) {
    const nums = cat.questions.map(q => q.points).filter(p => typeof p === 'number');
    return nums.length ? Math.max(...nums) + 10 : 10;
  }

  /* ---------- rilevamento formato ---------- */
  function detect(text, filename) {
    const t = text.trimStart();
    if (t[0] === '{' || t[0] === '[') return 'json';
    const ext = str(filename).toLowerCase().split('.').pop();
    if (ext === 'json') return 'json';
    if (ext === 'csv' || ext === 'tsv') return 'csv';
    if (['txt', 'tex', 'md', 'markdown', 'latex'].includes(ext)) return 'text';
    if (/^\s*(#|\\categoria|\\titolo)/m.test(text)) return 'text';
    const first = text.split('\n').find(l => l.trim()) || '';
    if (/[;\t]/.test(first) || (first.match(/,/g) || []).length >= 2) return 'csv';
    return 'text';
  }

  /* ---------- formato testo / LaTeX ---------- */
  function parseText(text) {
    const lines = text.split('\n');
    const board = { title: '', categories: [] };
    const warnings = [];
    const preamble = [];
    let cat = null, q = null, part = '_q'; // parte in lettura: _q domanda, _h indizio, _a soluzione

    const tidy = arr => arr.join('\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
    const finishQ = () => {
      if (!q) return;
      q.question = tidy(q._q);
      q.answer = tidy(q._a);
      q.hint = tidy(q._h);
      if (!q.question) warnings.push(`Riga ${q._line}: l'esercizio da ${fmtPts(q.points)} in «${cat.name}» è vuoto.`);
      delete q._q; delete q._a; delete q._h; delete q._seen; delete q._line;
      q = null;
    };
    const ensureCat = n => {
      if (cat) return;
      cat = { name: 'Categoria 1', color: '', questions: [] };
      board.categories.push(cat);
      warnings.push(`Riga ${n}: esercizio prima di qualsiasi categoria, l'ho messo in «Categoria 1».`);
    };

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i], line = raw.trim();
      let m;
      if (/^%/.test(line)) continue;
      if (/^\\(documentclass|usepackage|begin\{document\}|end\{document\}|maketitle)\b/.test(line)) continue;

      if ((m = line.match(/^#(?!#)\s*(.*\S)\s*$/)) || (m = line.match(/^\\categoria\*?\s*\{(.*)\}\s*$/))) {
        finishQ();
        cat = { name: m[1].trim(), color: '', questions: [] };
        board.categories.push(cat);
        continue;
      }

      if ((m = line.match(/^##\s*(.*?)\s*$/)) || (m = line.match(/^\\(?:domanda|esercizio)\s*(?:\{([^}]*)\})?\s*(.*)$/))) {
        finishQ();
        ensureCat(i + 1);
        let pts = parsePoints(m[1]);
        if (pts === null) {
          pts = autoPts(cat);
          if (m[1]) warnings.push(`Riga ${i + 1}: punteggio «${m[1]}» non valido, uso ${pts}.`);
        }
        q = { points: pts, question: '', answer: '', hint: '', _q: m[2] ? [m[2]] : [], _a: [], _h: [], _seen: {}, _line: i + 1 };
        cat.questions.push(q);
        part = '_q';
        continue;
      }

      // ogni separatore vale una volta sola: il secondo è testo normale
      const mark = !q ? null
        : !q._seen._a && (m = line.match(/^(?:-{3,}$|\\(?:risposta|soluzione)\b\s*(.*)$)/)) ? '_a'
        : !q._seen._h && (m = line.match(/^(?:\?{3,}|\\(?:indizio|suggerimento)\b)\s*(.*)$/)) ? '_h' : null;
      if (mark) {
        part = mark;
        q._seen[mark] = true;
        if (m[1]) q[mark].push(m[1]);
        continue;
      }

      if (q) { q[part].push(raw); continue; }

      if (line) {
        if (!cat) preamble.push({ line, n: i + 1 });
        else warnings.push(`Riga ${i + 1}: testo fuori da un esercizio (manca «## punti»?), ignorato.`);
      }
    }
    finishQ();

    if (preamble.length) {
      const t = preamble[0].line;
      const tm = t.match(/^\\titolo\s*\{(.*)\}/) || t.match(/^titolo\s*:\s*(.*)$/i);
      board.title = (tm ? tm[1] : t).replace(/^#+\s*/, '').trim();
      if (preamble.length > 1) {
        warnings.push(`Riga ${preamble[1].n}: testo prima della prima categoria, ignorato (solo la prima riga diventa il titolo).`);
      }
    }
    return { board, warnings, errors: [] };
  }

  /* ---------- JSON ---------- */
  // Nel JSON "\frac" diventa form-feed + "rac": ripariamo i casi tipici.
  const LATEX_AFTER_N = /\n(?=(abla|eq|eqq|u|ot|eg|ewline|olimits|exists|leq|geq|subset|subseteq|supset|parallel|cong|sim|mid|ewcommand|earrow|warrow|leftarrow|rightarrow|Leftarrow|Rightarrow|leftrightarrow|Leftrightarrow)(?![a-zA-Z]))/g;

  function repairString(s, counter) {
    return s
      .replace(/[\f\b]/g, c => { counter.n++; return c === '\f' ? '\\f' : '\\b'; })
      .replace(/\t(?=[a-zA-Z])/g, () => { counter.n++; return '\\t'; })
      .replace(/\r(?=[a-zA-Z])/g, () => { counter.n++; return '\\r'; })
      .replace(LATEX_AFTER_N, () => { counter.n++; return '\\n'; });
  }

  function deepRepair(v, counter) {
    if (typeof v === 'string') return repairString(v, counter);
    if (Array.isArray(v)) return v.map(x => deepRepair(x, counter));
    if (v && typeof v === 'object') {
      const o = {};
      for (const k of Object.keys(v)) o[k] = deepRepair(v[k], counter);
      return o;
    }
    return v;
  }

  function jsonErrorMsg(text, e) {
    const msg = str(e && e.message);
    const pos = msg.match(/position (\d+)/);
    const line = pos ? text.slice(0, +pos[1]).split('\n').length : null;
    return `JSON non valido${line ? ` (riga ${line})` : ''}: ${msg.replace(/^JSON\.parse:\s*/, '')}`;
  }

  const pick = (o, keys) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
  const K = {
    title: ['titolo', 'title', 'nome', 'name'],
    cats: ['categorie', 'categories', 'tabellone', 'board'],
    catName: ['nome', 'name', 'categoria', 'category', 'titolo', 'title'],
    color: ['colore', 'color', 'colour'],
    qs: ['domande', 'questions', 'esercizi', 'exercises', 'items'],
    pts: ['punti', 'points', 'punteggio', 'valore', 'value', 'pt'],
    q: ['domanda', 'esercizio', 'testo', 'question', 'text', 'q', 'latex'],
    a: ['risposta', 'soluzione', 'answer', 'solution', 'a'],
    hint: ['indizio', 'suggerimento', 'aiuto', 'hint'],
  };

  function parseJSON(text) {
    const warnings = [];
    let data;
    try {
      data = JSON.parse(text);
    } catch (e1) {
      // backslash non raddoppiati (es. "\sqrt"): proviamo a sistemarli
      const fixed = text.replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, (m, c) =>
        (c.length === 5 || '"\\/bfnrt'.includes(c)) ? m : '\\\\' + c);
      try {
        data = JSON.parse(fixed);
        warnings.push('Alcuni backslash non erano raddoppiati (nel JSON si scrive \\\\frac): li ho corretti io.');
      } catch (e2) {
        return { board: null, warnings, errors: [jsonErrorMsg(text, e1)] };
      }
    }
    const counter = { n: 0 };
    data = deepRepair(data, counter);
    // immagini allegate: { "nome.png": "data:image/png;base64,…" }
    const raw = data && !Array.isArray(data) ? pick(data, ['immagini', 'images']) : null;
    const images = raw && typeof raw === 'object' && !Array.isArray(raw)
      ? Object.fromEntries(Object.entries(raw).filter(([, v]) => /^data:image\//.test(str(v)))) : {};
    if (counter.n) warnings.push(`Ho corretto ${counter.n} comandi LaTeX rovinati dall'escape del JSON (es. \\frac, \\beta, \\times): nel JSON scrivi \\\\frac.`);

    const board = { title: '', categories: [] };
    let cats = Array.isArray(data) ? data : pick(data, K.cats);
    if (!Array.isArray(data) && data && typeof data === 'object') {
      board.title = str(pick(data, K.title)).trim();
      if (cats === undefined && Object.values(data).some(Array.isArray)) {
        cats = Object.fromEntries(Object.entries(data).filter(([, v]) => Array.isArray(v)));
      }
    }

    // Lista piatta: [{categoria, punti, domanda, risposta}, …]
    if (Array.isArray(cats) && cats.length && !cats.some(c => c && typeof c === 'object' && Array.isArray(pick(c, K.qs)))) {
      const rows = cats.map((r, i) => ({
        cat: pick(r, ['categoria', 'category', 'cat']), pts: pick(r, K.pts),
        q: pick(r, K.q), a: pick(r, K.a), hint: pick(r, K.hint), color: pick(r, K.color), where: `Elemento ${i + 1}`,
      }));
      return { board: fromRows(rows, board, warnings), warnings, errors: [], images };
    }

    // Oggetto { "Nome categoria": [domande] }
    if (!Array.isArray(cats) && cats && typeof cats === 'object') {
      cats = Object.entries(cats).map(([nome, domande]) => ({ nome, domande }));
    }
    if (!Array.isArray(cats)) {
      return { board: null, warnings, errors: ['Nel JSON non trovo l\'elenco "categorie" (una lista di categorie con le loro "domande").'] };
    }

    cats.forEach((c, ci) => {
      if (!c || typeof c !== 'object') return;
      const cat = {
        name: str(pick(c, K.catName)).trim() || `Categoria ${ci + 1}`,
        color: str(pick(c, K.color)).trim(),
        questions: [],
      };
      const qs = pick(c, K.qs);
      (Array.isArray(qs) ? qs : []).forEach((q, qi) => {
        if (typeof q === 'string') q = { domanda: q };
        if (!q || typeof q !== 'object') return;
        let pts = parsePoints(pick(q, K.pts));
        if (pts === null) pts = (qi + 1) * 10;
        cat.questions.push({ points: pts, question: str(pick(q, K.q)).trim(), answer: str(pick(q, K.a)).trim(), hint: str(pick(q, K.hint)).trim() });
      });
      board.categories.push(cat);
    });
    return { board, warnings, errors: [], images };
  }

  /* ---------- CSV ---------- */
  function countOutsideQuotes(line, d) {
    let n = 0, inQ = false;
    for (const c of line) {
      if (c === '"') inQ = !inQ;
      else if (c === d && !inQ) n++;
    }
    return n;
  }

  function csvRows(text, delim) {
    const rows = [];
    let row = [], field = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += c;
      } else if (c === '"' && field.trim() === '') { inQ = true; field = ''; }
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function parseCSV(text) {
    const warnings = [];
    const first = text.split('\n').find(l => l.trim()) || '';
    const delim = [';', '\t', ',']
      .map(d => [d, countOutsideQuotes(first, d)])
      .sort((a, b) => b[1] - a[1])[0];
    if (!delim || delim[1] === 0) {
      return { board: null, warnings, errors: ['Non riconosco il separatore del CSV: usa colonne separate da ; oppure da virgola.'] };
    }
    const rows = csvRows(text, delim[0]).filter(r => r.some(c => c.trim()));
    if (!rows.length) return { board: null, warnings, errors: ['Il file CSV è vuoto.'] };

    const norm = s => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const FIELDS = {
      cat: /^(categoria|category|cat|materia|argomento)$/,
      pts: /^(punti|punteggio|points|valore|value|pt|pts)$/,
      q: /^(domanda|domande|esercizio|testo|question|text|quesito)$/,
      a: /^(risposta|risposte|soluzione|answer|solution)$/,
      color: /^(colore|color)$/,
      hint: /^(indizio|suggerimento|aiuto|hint)$/,
    };
    const head = rows[0].map(norm);
    const idx = { cat: 0, pts: 1, q: 2, a: 3, color: 4, hint: 5 };
    const found = new Set();
    for (const f of Object.keys(FIELDS)) {
      const j = head.findIndex(h => FIELDS[f].test(h));
      if (j !== -1) { idx[f] = j; found.add(f); }
    }
    // un campo assente non deve leggere una colonna che l'intestazione assegna a un altro
    const taken = new Set([...found].map(f => idx[f]));
    for (const f of Object.keys(idx)) if (!found.has(f) && taken.has(idx[f])) idx[f] = -1;
    const named = found.size > 0;
    const looksHeader = named || (rows.length > 1 && parsePoints(rows[0][1]) === null && parsePoints(rows[1][1]) !== null);
    const start = looksHeader ? 1 : 0;

    const objs = rows.slice(start).map((r, i) => ({
      cat: r[idx.cat], pts: r[idx.pts], q: r[idx.q], a: r[idx.a], color: r[idx.color], hint: r[idx.hint],
      where: `Riga ${i + start + 1}`,
    }));
    return { board: fromRows(objs, { title: '', categories: [] }, warnings), warnings, errors: [] };
  }

  // Righe piatte → categorie (la categoria vuota eredita quella della riga sopra)
  function fromRows(rows, board, warnings) {
    const byName = new Map();
    let last = '';
    rows.forEach(o => {
      if (![o.cat, o.pts, o.q, o.a].some(v => str(v).trim())) return;
      let name = str(o.cat).trim() || last;
      if (!name) { name = 'Categoria 1'; warnings.push(`${o.where}: manca la categoria, uso «Categoria 1».`); }
      last = name;
      let cat = byName.get(name.toLowerCase());
      if (!cat) {
        cat = { name, color: str(o.color).trim(), questions: [] };
        byName.set(name.toLowerCase(), cat);
        board.categories.push(cat);
      } else if (!cat.color && o.color) cat.color = str(o.color).trim();
      let pts = parsePoints(o.pts);
      if (pts === null) {
        pts = autoPts(cat);
        if (str(o.pts).trim()) warnings.push(`${o.where}: punteggio «${str(o.pts).trim()}» non valido, uso ${pts}.`);
      }
      cat.questions.push({ points: pts, question: str(o.q).trim(), answer: str(o.a).trim(), hint: str(o.hint).trim() });
    });
    return board;
  }

  /* ---------- normalizzazione finale ---------- */
  function finalize(res) {
    const { board, warnings, errors } = res;
    if (!board) return res;
    board.title = str(board.title).trim();
    board.categories = board.categories.filter(c => {
      if (c.questions.length) return true;
      warnings.push(`La categoria «${c.name}» non ha esercizi: la salto.`);
      return false;
    });
    if (!board.categories.length) {
      errors.push('Non ho trovato nessun esercizio. Controlla il formato (vedi la guida qui sotto).');
      return res;
    }
    const used = new Set();
    board.categories.forEach((c, i) => {
      c.id = newId('c');
      c.name = str(c.name).trim() || `Categoria ${i + 1}`;
      if (c.color && !isHex(c.color)) {
        warnings.push(`Colore «${c.color}» di «${c.name}» non valido (usa #RRGGBB): ne scelgo uno io.`);
        c.color = '';
      }
      if (!c.color) c.color = PALETTE.find(p => !used.has(p)) || PALETTE[i % PALETTE.length];
      used.add(c.color);
      c.questions.forEach(q => {
        q.id = newId('q');
        q.question = str(q.question);
        q.answer = str(q.answer);
        q.hint = str(q.hint);
      });
    });
    if (board.categories.length > 8) {
      warnings.push(`${board.categories.length} categorie: sul proiettore il tabellone potrebbe risultare stretto.`);
    }
    return res;
  }

  function parse(text, filename) {
    text = str(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    if (!text.trim()) return { board: null, warnings: [], errors: ['Il testo è vuoto.'], format: 'text' };
    const format = detect(text, filename);
    const res = format === 'json' ? parseJSON(text) : format === 'csv' ? parseCSV(text) : parseText(text);
    res.format = format;
    return finalize(res);
  }

  // Per oggetti già in memoria (es. migrazione dalla vecchia versione)
  function fromBoard(obj) {
    const res = { board: { title: obj.title || '', categories: obj.categories || [] }, warnings: [], errors: [] };
    return finalize(res).board;
  }

  /* ---------- esportazione ---------- */
  function toText(board) {
    const out = [];
    if (board.title) out.push(board.title, '');
    board.categories.forEach(c => {
      out.push(`# ${c.name}`, '');
      c.questions.forEach(q => {
        out.push(`## ${q.points}`, q.question);
        if (q.hint) out.push('???', q.hint);
        if (q.answer) out.push('---', q.answer);
        out.push('');
      });
    });
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  }

  // images (facoltativo): { nome: dataURL } da allegare, così il file è completo
  function toJSON(board, images) {
    return JSON.stringify({
      titolo: board.title || '',
      categorie: board.categories.map(c => ({
        nome: c.name,
        colore: c.color,
        domande: c.questions.map(q => ({ punti: q.points, domanda: q.question, indizio: q.hint || '', risposta: q.answer })),
      })),
      ...(images && Object.keys(images).length ? { immagini: images } : {}),
    }, null, 2) + '\n';
  }

  function toCSV(board) {
    const cell = v => {
      const s = str(v);
      return /[;"\n]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = ['categoria;punti;domanda;risposta;colore;indizio'];
    board.categories.forEach(c => c.questions.forEach(q => {
      lines.push([c.name, q.points, q.question, q.answer, c.color, q.hint].map(cell).join(';'));
    }));
    return lines.join('\r\n') + '\r\n';
  }

  return { parse, fromBoard, toText, toJSON, toCSV, parsePoints, PALETTE, FORMAT_LABEL };
})();

if (typeof module !== 'undefined') module.exports = Importer;
