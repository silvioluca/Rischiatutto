'use strict';

/* ============================================================
   TeX — trasforma un testo scritto in LaTeX (testo + formule)
   in HTML. Le formule sono rese con KaTeX, il testo "da documento"
   (\textbf, itemize, enumerate, tabular, \\ …) è convertito a mano.
   ============================================================ */
const TeX = (() => {
  // Ambienti che vanno resi come formula in display anche fuori da $…$
  const MATH_ENVS = new Set([
    'equation', 'equation*', 'align', 'align*', 'alignat', 'alignat*',
    'gather', 'gather*', 'multline', 'multline*', 'flalign', 'flalign*',
    'displaymath', 'math', 'CD',
    'aligned', 'gathered', 'split', 'cases', 'array',
    'matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix', 'smallmatrix',
  ]);

  // Macro comode (anche all'italiana: \sen, \tg …)
  const MACROS = {
    '\\R': '\\mathbb{R}', '\\N': '\\mathbb{N}', '\\Z': '\\mathbb{Z}',
    '\\Q': '\\mathbb{Q}', '\\C': '\\mathbb{C}',
    '\\sen': '\\operatorname{sen}', '\\tg': '\\operatorname{tg}',
    '\\cotg': '\\operatorname{cotg}', '\\arcsen': '\\operatorname{arcsen}',
    '\\arctg': '\\operatorname{arctg}', '\\dd': '\\mathrm{d}',
  };

  const BR = '\u0005';                // segnaposto per \\ (a capo)
  const SP_O = '\u0003', SP_C = '\u0004'; // segnaposto per \% \& \$ …
  const M_O = '\u0001', M_C = '\u0002';   // segnaposto per le formule

  const escHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const stripComments = s => s.replace(/^[ \t]*%.*$/gm, '');

  /* ---------- 1. separa testo e formule ---------- */
  function findDollar(s, from) {
    for (let k = from; k < s.length; k++) {
      if (s[k] === '\\') { k++; continue; }
      if (s[k] === '$') return k;
    }
    return -1;
  }

  function findEnd(s, from, env) {
    const open = '\\begin{' + env + '}', close = '\\end{' + env + '}';
    let depth = 1, k = from;
    while (k < s.length) {
      const o = s.indexOf(open, k), c = s.indexOf(close, k);
      if (c === -1) return -1;
      if (o !== -1 && o < c) { depth++; k = o + open.length; continue; }
      depth--;
      if (depth === 0) return c;
      k = c + close.length;
    }
    return -1;
  }

  function split(src) {
    const out = [];
    let buf = '', i = 0;
    const pushText = () => { if (buf) { out.push({ type: 'text', value: buf }); buf = ''; } };
    const pushMath = (value, display) => { pushText(); out.push({ type: 'math', value, display }); };

    while (i < src.length) {
      const ch = src[i];
      if (ch === '\\') {
        const nx = src[i + 1];
        if (nx === '[' || nx === '(') {
          const close = nx === '[' ? '\\]' : '\\)';
          const j = src.indexOf(close, i + 2);
          if (j !== -1) { pushMath(src.slice(i + 2, j), nx === '['); i = j + 2; continue; }
        }
        if (src.startsWith('\\begin{', i)) {
          const m = /^\\begin\{([a-zA-Z]+\*?)\}/.exec(src.slice(i, i + 40));
          if (m && MATH_ENVS.has(m[1])) {
            const j = findEnd(src, i + m[0].length, m[1]);
            if (j !== -1) {
              const endLen = ('\\end{' + m[1] + '}').length;
              const inner = (m[1] === 'math' || m[1] === 'displaymath')
                ? src.slice(i + m[0].length, j)
                : src.slice(i, j + endLen);
              pushMath(inner, m[1] !== 'math');
              i = j + endLen;
              continue;
            }
          }
        }
        buf += ch + (nx ?? '');
        i += 2;
        continue;
      }
      if (ch === '$') {
        if (src[i + 1] === '$') {
          const j = src.indexOf('$$', i + 2);
          if (j !== -1) { pushMath(src.slice(i + 2, j), true); i = j + 2; continue; }
        } else {
          const j = findDollar(src, i + 1);
          if (j !== -1) { pushMath(src.slice(i + 1, j), false); i = j + 1; continue; }
        }
      }
      buf += ch;
      i++;
    }
    pushText();
    return out;
  }

  /* ---------- 2. testo LaTeX → HTML ---------- */
  const ACCENTS = {
    "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú' },
    '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' },
    '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û' },
    '"': { a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü' },
    '~': { n: 'ñ', N: 'Ñ', a: 'ã', o: 'õ' },
  };

  function safeColor(c) {
    c = String(c).trim().replace(/!.*$/, '');
    if (/^[0-9a-fA-F]{6}$/.test(c)) return '#' + c;
    if (/^#[0-9a-fA-F]{3,8}$/.test(c)) return c;
    if (/^[a-zA-Z]+$/.test(c)) return c;
    return 'inherit';
  }

  function readGroup(s, i) {
    let depth = 0;
    for (let k = i; k < s.length; k++) {
      const c = s[k];
      if (c === '\\') { k++; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return { inner: s.slice(i + 1, k), end: k + 1 }; }
    }
    return null;
  }

  const wrap = (o, c) => ({ n: 1, fn: (P, a) => o + P(a) + c });
  const drop = n => ({ n, fn: () => '' });
  const CMDS = {
    textbf: wrap('<strong>', '</strong>'),
    textit: wrap('<em>', '</em>'), emph: wrap('<em>', '</em>'), textsl: wrap('<em>', '</em>'),
    underline: wrap('<u>', '</u>'), uline: wrap('<u>', '</u>'),
    texttt: wrap('<code>', '</code>'),
    textsc: wrap('<span class="tex-sc">', '</span>'),
    textrm: wrap('', ''), textsf: wrap('', ''), textnormal: wrap('', ''), textup: wrap('', ''),
    text: wrap('', ''), mbox: wrap('', ''), hbox: wrap('', ''),
    section: wrap('<span class="tex-h">', '</span>'),
    subsection: wrap('<span class="tex-h tex-h2">', '</span>'),
    subsubsection: wrap('<strong>', '</strong>'),
    paragraph: wrap('<strong>', '</strong> '),
    fbox: wrap('<span class="tex-box">', '</span>'), framebox: wrap('<span class="tex-box">', '</span>'),
    hl: wrap('<mark>', '</mark>'), hlight: wrap('<mark>', '</mark>'),
    footnote: wrap(' <small>(', ')</small>'),
    url: wrap('<span class="tex-url">', '</span>'),
    href: { n: 2, fn: (P, u, t) => `<span class="tex-url">${P(t)}</span>` },
    textcolor: { n: 2, fn: (P, c, t) => `<span style="color:${safeColor(c)}">${P(t)}</span>` },
    colorbox: { n: 2, fn: (P, c, t) => `<span class="tex-cbox" style="background:${safeColor(c)}">${P(t)}</span>` },
    vspace: { n: 1, fn: () => '<span class="tex-skip"></span>' },
    hspace: { n: 1, fn: () => '&ensp;' },
    includegraphics: { n: 1, fn: (P, src, opt) => imageHtml(src, opt) },
    label: drop(1), phantom: drop(1), ref: { n: 1, fn: () => '??' },
  };
  ['section', 'subsection', 'subsubsection', 'vspace', 'hspace'].forEach(k => { CMDS[k + '*'] = CMDS[k]; });

  /* ---------- immagini ----------
     \includegraphics{nome}: un indirizzo web, oppure un'immagine caricata nell'app
     (il nome lo traduce resolveImage). [width=0.5\textwidth] o [width=50%] ne fissano la larghezza. */
  let resolveImage = () => null;
  const IMG_RE = /\\includegraphics\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g;
  const isUrl = src => /^(https?:\/\/|data:image\/)/i.test(src);
  const unescape = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

  function imageWidth(opt) {
    const o = opt || '';
    let m = o.match(/width\s*=\s*([\d.]+)\s*\\(?:textwidth|linewidth|columnwidth|hsize)/);
    if (m) return Math.min(100, parseFloat(m[1]) * 100);
    m = o.match(/width\s*=\s*([\d.]+)\s*%/);
    return m ? Math.min(100, parseFloat(m[1])) : null;
  }

  function imageHtml(src, opt) {
    const name = unescape(src.trim());
    const url = isUrl(name) ? name : resolveImage(name);
    if (!url) return `<span class="tex-img-missing">Immagine mancante: ${escHtml(name)}</span>`;
    const w = imageWidth(opt);
    return `<img class="tex-img" src="${escHtml(url)}" alt="${escHtml(isUrl(name) ? '' : name)}"${w ? ` style="width:${w}%"` : ''}>`;
  }

  // Nomi delle immagini caricate usate in un testo (gli indirizzi web non contano)
  const imageNames = src => [...String(src || '').matchAll(IMG_RE)].map(m => m[1].trim()).filter(n => n && !isUrl(n));

  function processCmds(s) {
    let out = '', last = 0, m;
    const re = /\\([a-zA-Z]+\*?)/g;
    while ((m = re.exec(s))) {
      const spec = CMDS[m[1]];
      if (!spec) continue;
      let k = m.index + m[0].length;
      while (s[k] === ' ') k++;
      let opt = '';
      if (s[k] === '[') { const e = s.indexOf(']', k); if (e !== -1) { opt = s.slice(k + 1, e); k = e + 1; } }
      const args = [];
      for (let a = 0; a < spec.n; a++) {
        while (s[k] === ' ' || s[k] === '\n') k++;
        if (s[k] !== '{') break;
        const g = readGroup(s, k);
        if (!g) break;
        args.push(g.inner);
        k = g.end;
      }
      if (args.length < spec.n) continue;
      out += s.slice(last, m.index) + spec.fn(processCmds, ...args, opt);
      last = k;
      re.lastIndex = k;
    }
    return out + s.slice(last);
  }

  function olAttrs(opt) {
    const o = opt ? opt.slice(1, -1) : '';
    let ls = 'decimal';
    if (/\\alph\b|(^|[^A-Za-z\\])a(?![A-Za-z])/.test(o)) ls = 'lower-alpha';
    else if (/\\Alph\b|(^|[^A-Za-z\\])A(?![A-Za-z])/.test(o)) ls = 'upper-alpha';
    else if (/\\roman\b|(^|[^A-Za-z\\])i(?![A-Za-z])/.test(o)) ls = 'lower-roman';
    else if (/\\Roman\b|(^|[^A-Za-z\\])I(?![A-Za-z])/.test(o)) ls = 'upper-roman';
    const pre = o.includes('(') ? '(' : '';
    const suf = o.includes(')') ? ')' : '.';
    return ` class="tex-ol" style="--ls:${ls};--pre:'${pre}';--suf:'${suf}'"`;
  }

  function tableHtml(spec, body) {
    const cols = (spec || '').slice(1, -1).replace(/[pmb]\{[^}]*\}/g, 'l').replace(/[^lcr]/g, '');
    const bordered = (spec || '').includes('|');
    const align = c => ({ l: 'left', c: 'center', r: 'right' }[c] || 'center');
    body = body.replace(/\\(hline|toprule|midrule|bottomrule)\b/g, '').replace(/\\cline\{[^}]*\}/g, '');
    const rows = body.split(BR).map(r => r.trim()).filter(Boolean);
    const trs = rows.map(r => '<tr>' + r.split('&amp;')
      .map((c, i) => `<td style="text-align:${align(cols[i])}">${c.trim()}</td>`).join('') + '</tr>').join('');
    return `<section class="tex-table-wrap"><table class="tex-table${bordered ? ' tex-bordered' : ''}">${trs}</table></section>`;
  }

  function textToHtml(s) {
    // accenti \'e \`a …
    s = s.replace(/\\(['`^"~])(?:\{\s*(\\i|[a-zA-Z])\s*\}|([a-zA-Z]))/g, (m, acc, g1, g2) => {
      const ch = (g1 || g2) === '\\i' ? 'i' : (g1 || g2);
      return (ACCENTS[acc] && ACCENTS[acc][ch]) || m;
    });
    // \\ (a capo) e caratteri speciali protetti
    s = s.replace(/\\(\\(?:\[[^\]]*\])?|[%&$#_{}])/g, (m, c) =>
      c[0] === '\\' ? BR : SP_O + c.charCodeAt(0) + SP_C);
    s = escHtml(s);

    // tipografia e spaziature
    s = s
      .replace(/---/g, '—').replace(/--/g, '–')
      .replace(/``/g, '“').replace(/''/g, '”')
      .replace(/~/g, '&nbsp;')
      .replace(/\\qquad\b/g, '&emsp;&emsp;').replace(/\\quad\b/g, '&emsp;')
      .replace(/\\[,:;]/g, '&thinsp;').replace(/\\!/g, '').replace(/\\-/g, '')
      .replace(/\\(ldots|dots|cdots|textellipsis)\b ?/g, '…')
      .replace(/\\LaTeX\b/g, 'LaTeX').replace(/\\TeX\b/g, 'TeX')
      .replace(/\\(euro|EUR)\b ?/g, '€').replace(/\\(textdegree|degree)\b ?/g, '°');

    // vecchio stile {\bf …} {\it …}
    s = s
      .replace(/\{\\(bf|bfseries)\s+([^{}]*)\}/g, '<strong>$2</strong>')
      .replace(/\{\\(it|itshape|em|sl)\s+([^{}]*)\}/g, '<em>$2</em>')
      .replace(/\{\\(tt|ttfamily)\s+([^{}]*)\}/g, '<code>$2</code>');

    // ambienti di testo
    s = s
      .replace(/\\begin\{tabular\}\s*(\{(?:[^{}]|\{[^{}]*\})*\})?([\s\S]*?)\\end\{tabular\}/g, (m, spec, body) => tableHtml(spec, body))
      .replace(/\\begin\{itemize\}(\[[^\]]*\])?/g, '<ul>').replace(/\\end\{itemize\}/g, '</ul>')
      .replace(/\\begin\{enumerate\}(\[[^\]]*\])?/g, (m, opt) => `<ol${olAttrs(opt)}>`).replace(/\\end\{enumerate\}/g, '</ol>')
      .replace(/\\begin\{description\}/g, '<ul class="tex-desc">').replace(/\\end\{description\}/g, '</ul>')
      .replace(/\\item\s*\[([^\]]*)\]\s*/g, '<li class="tex-li-l"><span class="tex-label">$1</span> ')
      .replace(/\\item\b\s*/g, '<li>')
      .replace(/\\begin\{(center|flushleft|flushright)\}/g, (m, e) => `<section class="tex-${e}">`)
      .replace(/\\end\{(center|flushleft|flushright)\}/g, '</section>')
      .replace(/\\begin\{(quote|quotation)\}/g, '<blockquote>').replace(/\\end\{(quote|quotation)\}/g, '</blockquote>');

    // comandi con argomenti
    s = processCmds(s);

    // comandi "interruttore" senza argomenti
    s = s
      .replace(/\\(newline|linebreak)\b/g, BR)
      .replace(/\\par\b/g, '\n\n')
      .replace(/\\(bigskip|medskip|smallskip)\b/g, '<span class="tex-skip"></span>')
      .replace(/\\hline\b/g, '<hr class="tex-hr">')
      .replace(/\\(noindent|indent|centering|raggedright|raggedleft|newpage|clearpage|maketitle|hfill|vfill|null|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|itshape|normalfont|selectfont)\b\s*/g, '')
      .replace(/\\ /g, ' ')
      .replace(/[{}]/g, '');

    // paragrafi (non spezzare dentro liste/tabelle/blocchi)
    const chunks = s.split(/\n[ \t]*\n+/);
    const paras = [];
    let cur = null, depth = 0;
    for (const c of chunks) {
      cur = cur === null ? c : cur + '\n' + c;
      depth += (c.match(/<(ul|ol|section|blockquote)\b/g) || []).length
             - (c.match(/<\/(ul|ol|section|blockquote)>/g) || []).length;
      if (depth <= 0) { paras.push(cur); cur = null; depth = 0; }
    }
    if (cur !== null) paras.push(cur);

    return paras
      .map(p => p.replace(/\s*\n\s*/g, ' ').trim())
      .filter(Boolean)
      .map(p => `<div class="tex-p">${p.split(BR).join('<br>')}</div>`)
      .join('')
      .replace(new RegExp(SP_O + '(\\d+)' + SP_C, 'g'), (m, code) => `&#${code};`);
  }

  /* ---------- 3. formule ---------- */
  function katexOpts(display, strictErrors) {
    return {
      displayMode: display,
      throwOnError: !!strictErrors,
      errorColor: '#e5484d',
      strict: 'ignore',
      trust: false,
      macros: { ...MACROS },
    };
  }

  function renderMath(m) {
    if (!window.katex) {
      const raw = m.display ? `$$${m.value}$$` : `$${m.value}$`;
      return `<code class="tex-raw">${escHtml(raw)}</code>`;
    }
    try { return window.katex.renderToString(m.value, katexOpts(m.display, false)); }
    catch (e) { return `<code class="tex-raw tex-err">${escHtml(m.value)}</code>`; }
  }

  /* ---------- API ---------- */
  function render(src) {
    if (!src || !String(src).trim()) return '';
    const parts = split(stripComments(String(src)));
    const maths = [];
    let text = '';
    for (const p of parts) {
      if (p.type === 'math') { text += M_O + maths.length + M_C; maths.push(p); }
      else text += p.value;
    }
    return textToHtml(text)
      .replace(new RegExp(M_O + '(\\d+)' + M_C, 'g'), (m, i) => renderMath(maths[+i]));
  }

  // Restituisce la lista degli errori LaTeX (formule non valide, $ non chiusi)
  function check(src) {
    if (!src || !String(src).trim()) return [];
    const errs = [];
    imageNames(stripComments(String(src))).forEach(n => {
      if (!resolveImage(n)) errs.push(`l'immagine «${n}» non c'è: caricala (incolla, trascina o «Inserisci immagine»)`);
    });
    for (const p of split(stripComments(String(src)))) {
      if (p.type === 'text') {
        if (findDollar(p.value, 0) !== -1) errs.push('c\'è un simbolo $ senza chiusura');
        continue;
      }
      if (!window.katex) continue;
      try { window.katex.renderToString(p.value, katexOpts(p.display, true)); }
      catch (e) { errs.push(String(e && e.message || e).replace(/^KaTeX parse error:\s*/, '')); }
    }
    return errs;
  }

  return {
    render, check, imageNames,
    ready: () => !!window.katex,
    setImageResolver: fn => { resolveImage = fn; },
  };
})();
