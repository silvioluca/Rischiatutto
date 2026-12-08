'use strict';

// Tabellone di esempio caricato al primo avvio (stesso contenuto di esempi/esempio.txt)
const DEMO_TEXT = String.raw`% ================================================================
%  Rischiatutto — file di esempio (formato testo / LaTeX)
%
%  #  Nome            → nuova categoria (colonna del tabellone)
%  ## punti          → nuovo esercizio (un numero, oppure RT = "Rischia tutto")
%  \includegraphics{nome} → un'immagine (in questo esempio: parabola.svg)
%  ???               → da qui in poi c'è l'indizio (facoltativo, per la slot machine)
%  ---               → da qui in poi c'è la soluzione (facoltativa)
%  % ...             → commento, viene ignorato
%
%  La prima riga prima delle categorie (facoltativa) è il titolo.
%  Il testo degli esercizi è LaTeX: $...$, $$...$$, \[...\], align,
%  cases, pmatrix, itemize, enumerate, \textbf, tabular, \\ ...
% ================================================================

Matematica e fisica — tabellone di esempio

# Derivate

## 10
Calcola la derivata della funzione
$$f(x) = x^3 - 4x + 7$$
???
Deriva un termine alla volta: $(x^n)' = n\,x^{n-1}$.
---
$$f'(x) = 3x^2 - 4$$

## 20
Deriva il prodotto $f(x) = x^2 \sin x$.
???
Usa la regola del prodotto: $(u\,v)' = u'v + u\,v'$.
---
Regola del prodotto: $f'(x) = 2x\sin x + x^2\cos x$

## 30
Calcola
$$\frac{d}{dx}\,\ln\!\left(x^2+1\right)$$
???
È una funzione composta: $(\ln u)' = \dfrac{u'}{u}$.
---
$$\frac{2x}{x^2+1}$$

## 40
Trova i punti stazionari di $f(x) = x^3 - 3x$ e classificali.
???
Nei punti stazionari la derivata vale zero. Poi studia il segno di $f'(x)$.
---
$f'(x) = 3x^2 - 3 = 0 \iff x = \pm 1$
\begin{itemize}
  \item $x = -1$: \textbf{massimo} relativo, $f(-1) = 2$
  \item $x = 1$: \textbf{minimo} relativo, $f(1) = -2$
\end{itemize}

## RT
Scrivi l'equazione della retta tangente al grafico di $f(x) = e^{2x}$
nel punto di ascissa $x_0 = 0$.
???
Il coefficiente angolare della tangente è $f'(x_0)$.
---
\begin{align*}
f(0) &= 1, \qquad f'(x) = 2e^{2x} \Rightarrow f'(0) = 2 \\
y &= f(0) + f'(0)\,(x - 0) = 2x + 1
\end{align*}

# Integrali

## 10
Calcola $\displaystyle\int x^4\,dx$.
???
Aumenta di 1 l'esponente, poi dividi per il nuovo esponente.
---
$\dfrac{x^5}{5} + c$

## 20
$$\int_0^{\pi} \sin x \, dx$$
???
Una primitiva di $\sin x$ è $-\cos x$.
---
$$\Big[-\cos x\Big]_0^{\pi} = 1 + 1 = 2$$

## 30
Integra per parti:
$$\int x\,e^{x}\,dx$$
???
Nell'integrazione per parti scegli $f = x$ e $g' = e^x$.
---
$$\int x e^x\,dx = x e^x - \int e^x\,dx = (x-1)\,e^x + c$$

## 40
Calcola l'area della regione compresa tra le curve $y = x^2$ e $y = x$.
???
Trova prima i punti in cui le due curve si incontrano.
---
Le curve si incontrano in $x = 0$ e $x = 1$:
$$A = \int_0^1 \left(x - x^2\right)dx = \frac12 - \frac13 = \frac16$$

## RT
$$\int_0^1 \frac{1}{1+x^2}\,dx$$
???
Di quale funzione è la derivata $\dfrac{1}{1+x^2}$?
---
$$\Big[\arctan x\Big]_0^1 = \frac{\pi}{4}$$

# Limiti

## 10
$$\lim_{x \to 2}\,(3x + 1)$$
???
La funzione è continua in $x = 2$: basta sostituire.
---
$7$

## 20
$$\lim_{x \to +\infty} \frac{2x^2 + 1}{x^2 - 3}$$
???
Confronta i termini di grado massimo.
---
Si dividono numeratore e denominatore per $x^2$: il limite vale $2$.

## 30
$$\lim_{x \to 0} \frac{\sin 3x}{x}$$
???
Prova a ricondurti al limite notevole $\displaystyle\lim_{t \to 0}\frac{\sin t}{t} = 1$.
---
$$\lim_{x \to 0} 3\cdot\frac{\sin 3x}{3x} = 3$$

## 40
$$\lim_{x \to 0} \frac{1 - \cos x}{x^2}$$
???
Moltiplica numeratore e denominatore per $1 + \cos x$.
---
È un limite notevole: vale $\dfrac{1}{2}$.

## RT
$$\lim_{n \to \infty} \left(1 + \frac{2}{n}\right)^{n}$$
???
Ricorda che $\left(1 + \dfrac{a}{n}\right)^{n} \to e^{a}$.
---
$$e^2$$

# Algebra

## 10
Risolvi l'equazione $2x - 5 = 9$.
???
Porta il $-5$ dall'altra parte, cambiandogli segno.
---
$x = 7$

## 20
Risolvi il sistema
$$\begin{cases} x + y = 5 \\ x - y = 1 \end{cases}$$
???
Somma le due equazioni membro a membro.
---
$x = 3, \quad y = 2$

## 30
Calcola il determinante
$$\det\begin{pmatrix} 2 & 1 \\ 5 & 3 \end{pmatrix}$$
???
$\det\begin{pmatrix} a & b \\ c & d \end{pmatrix} = ad - bc$
---
$2\cdot 3 - 1\cdot 5 = 1$

## 40
Risolvi la disequazione $x^2 - 5x + 6 \le 0$.
???
Scomponi il trinomio: cerca due numeri con somma $5$ e prodotto $6$.
---
Le radici sono $2$ e $3$, quindi $2 \le x \le 3$.

## RT
Data la matrice $A = \begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$:
\begin{enumerate}[a)]
  \item calcola $\det A$;
  \item trova l'inversa $A^{-1}$.
\end{enumerate}
???
Nell'inversa di una matrice $2 \times 2$ si scambiano gli elementi della diagonale principale.
---
\begin{enumerate}[a)]
  \item $\det A = 4 - 6 = -2$
  \item $A^{-1} = -\dfrac{1}{2}\begin{pmatrix} 4 & -2 \\ -3 & 1 \end{pmatrix}$
\end{enumerate}

# Fisica

## 10
Un'auto percorre $120\,\text{km}$ in $1{,}5\,\text{h}$. Qual è la sua velocità media?
???
La velocità media è lo spazio diviso il tempo.
---
$v = \dfrac{120\,\text{km}}{1{,}5\,\text{h}} = 80\,\text{km/h}$

## 20
Quale forza serve per imprimere a un corpo di massa $m = 2\,\text{kg}$
un'accelerazione $a = 3\,\text{m/s}^2$?
???
Usa il secondo principio della dinamica.
---
$F = m\,a = 6\,\text{N}$

## 30
Calcola l'energia cinetica di un corpo di massa $4\,\text{kg}$ che si muove a $5\,\text{m/s}$.
???
L'energia cinetica dipende dal quadrato della velocità.
---
$E_k = \tfrac12\, m v^2 = \tfrac12 \cdot 4 \cdot 25 = 50\,\text{J}$

## 40
Un sasso cade da fermo da un'altezza $h = 20\,\text{m}$. Dopo quanto tempo tocca terra? \\
\textit{(usa $g = 9{,}8\,\text{m/s}^2$)}
???
Partendo da fermo, $h = \tfrac12\, g\, t^2$.
---
$$t = \sqrt{\frac{2h}{g}} = \sqrt{\frac{40}{9{,}8}} \approx 2{,}0\,\text{s}$$

## RT
Un proiettile è lanciato con velocità $v_0 = 20\,\text{m/s}$ con un angolo di $45^\circ$.
\includegraphics[width=0.6\textwidth]{parabola.svg}
Trova la \textbf{gittata} (trascura l'attrito dell'aria, $g = 9{,}8\,\text{m/s}^2$).
???
Con $45^\circ$ si ha $\sin 2\theta = 1$.
---
$$R = \frac{v_0^2 \sin 2\theta}{g} = \frac{400}{9{,}8} \approx 40{,}8\,\text{m}$$
`;

// Immagini usate dal tabellone di esempio (esempi/parabola.svg)
const DEMO_IMAGES = {
  "parabola.svg": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MDAgMjQwIiBmb250LWZhbWlseT0iQXJpYWwsIEhlbHZldGljYSwgc2Fucy1zZXJpZiI+CiAgPCEtLSB0ZXJyZW5vIC0tPgogIDxwYXRoIGQ9Ik0xNiAxOTBIMzkyIiBzdHJva2U9IiM1NDVlNzIiIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPCEtLSB0cmFpZXR0b3JpYSAtLT4KICA8cGF0aCBkPSJNNDAgMTkwUTIwMC0xMCAzNjAgMTkwIiBmaWxsPSJub25lIiBzdHJva2U9IiNFNjNFNjIiIHN0cm9rZS13aWR0aD0iNCIgc3Ryb2tlLWRhc2hhcnJheT0iMTEgOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPCEtLSBhbmdvbG8gZGkgbGFuY2lvIC0tPgogIDxwYXRoIGQ9Ik04MCAxOTBBNDAgNDAgMCAwIDAgNjguMzAwIDE2MS43MDAiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzFkMjQzMyIgc3Ryb2tlLXdpZHRoPSIyLjUwMCIvPgogIDx0ZXh0IHg9Ijg4IiB5PSIxNzYiIGZvbnQtc2l6ZT0iMTciIGZpbGw9IiMxZDI0MzMiPjQ1wrA8L3RleHQ+CiAgPCEtLSB2ZWxvY2l0w6AgaW5pemlhbGUgLS0+CiAgPHBhdGggZD0iTTQwIDE5MEw5OCAxMzIiIHN0cm9rZT0iIzNEN0VGRiIgc3Ryb2tlLXdpZHRoPSI0LjUwMCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+CiAgPHBhdGggZD0iTTEwOCAxMjJMODggMTI4TDEwMiAxNDJaIiBmaWxsPSIjM0Q3RUZGIi8+CiAgPHRleHQgeD0iMTEyIiB5PSIxMjIiIGZvbnQtc2l6ZT0iMjIiIGZvbnQtc3R5bGU9Iml0YWxpYyIgZmlsbD0iIzNEN0VGRiI+djx0c3BhbiBmb250LXNpemU9IjE0IiBkeT0iNSI+MDwvdHNwYW4+PC90ZXh0PgogIDwhLS0gcHJvaWV0dGlsZSAtLT4KICA8Y2lyY2xlIGN4PSI0MCIgY3k9IjE5MCIgcj0iMTAiIGZpbGw9IiMxZDI0MzMiLz4KICA8IS0tIGdpdHRhdGEgLS0+CiAgPHBhdGggZD0iTTQwIDIxNEgzNjAiIHN0cm9rZT0iIzEyQTU5NCIgc3Ryb2tlLXdpZHRoPSIyLjUwMCIvPgogIDxwYXRoIGQ9Ik00MCAyMDZWMjIyTTM2MCAyMDZWMjIyIiBzdHJva2U9IiMxMkE1OTQiIHN0cm9rZS13aWR0aD0iMi41MDAiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPgogIDxwYXRoIGQ9Ik00MSAyMTRMNTMgMjA4VjIyMFpNMzU5IDIxNEwzNDcgMjA4VjIyMFoiIGZpbGw9IiMxMkE1OTQiLz4KICA8cmVjdCB4PSIxODYiIHk9IjIwMCIgd2lkdGg9IjI4IiBoZWlnaHQ9IjI4IiByeD0iNiIgZmlsbD0iI2ZmZiIvPgogIDx0ZXh0IHg9IjIwMCIgeT0iMjIxIiBmb250LXNpemU9IjIyIiBmb250LXN0eWxlPSJpdGFsaWMiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGZpbGw9IiMxMkE1OTQiPlI8L3RleHQ+Cjwvc3ZnPgo="
};
