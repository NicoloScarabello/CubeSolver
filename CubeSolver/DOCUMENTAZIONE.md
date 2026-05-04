# RubikSolver — Documentazione Tecnica

> Cubo di Rubik 3D interattivo con risolutore automatico basato sull'algoritmo a due fasi di Kociemba.

---

## Indice

1. [Panoramica del Progetto](#1-panoramica-del-progetto)
2. [Tecnologie Utilizzate](#2-tecnologie-utilizzate)
3. [Spiegazione dell'Algoritmo (Kociemba)](#3-spiegazione-dellalgoritmo-kociemba)
4. [Architettura del Codice e Spiegazione dei File](#4-architettura-del-codice-e-spiegazione-dei-file)
   - [4.1 `index.html` e `styles.css`](#41-indexhtml-e-stylescss)
   - [4.2 `cube.js` — Il Core Logico](#42-cubejs--il-core-logico)
5. [Flusso di Risoluzione](#5-flusso-di-risoluzione)

---

## 1. Panoramica del Progetto

**RubikSolver** è una single-page web application che mostra un **Cubo di Rubik 3×3×3 tridimensionale** completamente interattivo nel browser. L'utente può ruotare la vista, mescolare il cubo, dipingere manualmente le facce per riprodurre uno stato reale e infine farlo risolvere automaticamente dal computer, vedendo l'animazione delle mosse o avanzando passo dopo passo.

### Funzionalità principali

| Funzionalità | Descrizione |
|---|---|
| 🧊 **Visualizzazione 3D** | Renderer WebGL con orbita libera (drag per ruotare, scroll per zoom), illuminazione a tre punti (key/rim/fill) e materiali PBR. |
| 🔀 **Mescolamento** | Generatore di scramble casuali da 22 mosse con vincoli anti-ridondanza (no due mosse consecutive sulla stessa faccia o asse). |
| 🎨 **Modalità Pittura (Paint)** | L'utente clicca i singoli sticker e ne cambia il colore tramite raycasting, per riprodurre la configurazione di un cubo fisico. |
| 🤖 **Risoluzione automatica** | Calcolo della soluzione tramite algoritmo di **Kociemba** e animazione fluida della sequenza completa. |
| 👣 **Risoluzione passo-passo** | Esecuzione manuale mossa per mossa con pulsanti *Avanti / Indietro*, indicatore di progresso e lista navigabile delle mosse. |
| ⏱️ **Velocità regolabile** | Slider per modificare la durata delle animazioni in tempo reale. |

---

## 2. Tecnologie Utilizzate

- **[Three.js](https://threejs.org/) v0.160** — Libreria WebGL per il rendering 3D. Gestisce scena, camera, mesh, materiali, illuminazione, raycasting e animazioni. Caricata in modalità ES Module tramite **importmap**.
- **[OrbitControls](https://threejs.org/docs/#examples/en/controls/OrbitControls)** (addon Three.js) — Controllo orbitale della camera con damping.
- **[cubejs](https://github.com/ldez/cubejs) v1.3.2** — Libreria JavaScript che implementa il **solver di Kociemba a due fasi**. Espone l'oggetto globale `Cube` con i metodi `Cube.fromString()`, `Cube.initSolver()` e `.solve()`.
- **HTML5 / CSS3** — Interfaccia utente: layout in **CSS Grid**, tipografia con Google Fonts (*Cormorant Garamond* per i titoli, *Inter* per il corpo), tema scuro con accenti dorati.
- **JavaScript ES2020+ Moduli nativi** — Nessun bundler, nessuna build step. Il browser carica tutto direttamente.

---

## 3. Spiegazione dell'Algoritmo (Kociemba)

### 3.1 L'algoritmo a due fasi di Herbert Kociemba

L'algoritmo di Kociemba, ideato nel 1992 dal matematico tedesco Herbert Kociemba, è il metodo più diffuso per risolvere il cubo in **un numero di mosse molto vicino al minimo (Dio)**, tipicamente **20–25 mosse**, con tempi di calcolo nell'ordine dei millisecondi.

L'idea fondamentale è dividere lo spazio degli stati del cubo (≈ 4,3 × 10¹⁹ configurazioni) in **due fasi successive**, sfruttando un sottogruppo intermedio.

#### Fase 1 — Riduzione al gruppo G1

Si parte da uno stato qualsiasi e si cerca di portare il cubo in un sottogruppo speciale chiamato **G1**, definito come:

> G1 = ⟨ U, D, L², R², F², B² ⟩

cioè le configurazioni raggiungibili usando **solo mezzi giri** sulle facce L, R, F, B (e qualunque rotazione su U e D). In questa fase l'algoritmo:

- orienta correttamente tutti gli **8 spigoli** (edge orientation),
- orienta correttamente tutti gli **8 angoli** (corner orientation),
- porta i 4 spigoli della **slice intermedia E** (UD-slice) sul loro layer.

La ricerca utilizza **IDA\*** (Iterative Deepening A*) con tabelle di pruning precomputate (le *pruning tables* generate da `Cube.initSolver()`). L'output è una sequenza di mosse che porta il cubo in G1, normalmente in 7–12 mosse.

#### Fase 2 — Risoluzione dentro G1

Una volta dentro G1, il cubo è "semplificato": permutazioni e orientamenti sono già parzialmente bloccati. Restano da risolvere:

- la **permutazione degli angoli**,
- la **permutazione degli spigoli del layer U/D**,
- la **permutazione degli spigoli della slice E**.

Anche qui si usa IDA\* con tabelle di pruning dedicate al sottospazio G1. Il risultato è un'altra sequenza, tipicamente di 10–18 mosse, che termina nello stato risolto.

La **soluzione finale** è la concatenazione delle due sequenze. Il solver può iterare alzando la profondità massima per cercare soluzioni più corte se richiesto.

### 3.2 Dallo stato 3D alla stringa "facelet"

La libreria `cubejs` non sa nulla della scena Three.js: si aspetta in input una **stringa di 54 caratteri** (la *facelet string*) che rappresenta i colori delle 9 caselle di ciascuna delle 6 facce, in un ordine canonico:

```
U(1-9) R(1-9) F(1-9) D(1-9) L(1-9) B(1-9)
```

dove ogni carattere è una lettera della faccia di cui quella casella ha il colore (`U`, `R`, `F`, `D`, `L`, `B`).

Il bridge tra il **mondo 3D** e questa stringa è realizzato dalla funzione `getFacelets()` in `cube.js`. Ecco il meccanismo:

#### Step 1 — Indicizzazione dei cubies per coordinate logiche

Ogni dei 27 cubetti (`cubies`) conserva nella sua `userData.logical` la propria posizione **logica** `{x, y, z} ∈ {-1, 0, 1}³`. Si costruisce una `Map` `"x,y,z" → cubie` per recuperarli in O(1).

#### Step 2 — Frame di riferimento per ogni faccia

Per ciascuna delle 6 facce è definito un *frame* in `FACE_FRAME`:

- `n` → vettore **normale** uscente dalla faccia,
- `u` → asse "**up**" della faccia (verso l'alto in lettura),
- `r` → asse "**right**" (verso destra in lettura).

Iterando `row` da `+1` a `-1` e `col` da `-1` a `+1` si scandiscono i 9 sticker della faccia nell'ordine canonico (sinistra→destra, alto→basso). Per ogni cella si calcola la coordinata logica del cubie corrispondente:

```js
lx = n.x + u.x*row + r.x*col
ly = n.y + u.y*row + r.y*col
lz = n.z + u.z*row + r.z*col
```

#### Step 3 — Identificazione dello sticker corretto via dot product

Recuperato il cubie, bisogna capire **quale dei suoi sticker** è effettivamente rivolto verso quella faccia (il cubie potrebbe essere stato ruotato dalle mosse precedenti, quindi i suoi sticker non sono più allineati agli assi mondo).

Per ogni sticker del cubie:

1. Si prende `mesh.position` (offset locale dello sticker rispetto al centro del cubie),
2. Lo si normalizza ottenendo la sua **normale locale**,
3. Lo si trasforma in **spazio mondo** con `transformDirection(cubie.matrixWorld)`,
4. Si calcola il **dot product** con la normale `n` della faccia che stiamo leggendo.

```js
tmpNormal.copy(mesh.position).normalize().transformDirection(cubie.matrixWorld);
if (tmpNormal.dot(tmpFaceNormal) > 0.9) {
  // Questo sticker è quello rivolto verso la faccia corrente
}
```

Se il dot product supera `0.9` (cioè i due vettori sono quasi paralleli, angolo < ~25°), abbiamo trovato lo sticker giusto.

#### Step 4 — Mappatura colore → lettera faccia

Il colore RGB dello sticker viene confrontato (distanza euclidea nel cubo RGB, `closestFaceByColor`) con i 6 colori canonici di `FACE_COLORS`, restituendo la lettera della faccia di appartenenza. Questo passaggio è cruciale per supportare la **modalità Paint**: anche se l'utente ha dipinto sticker non standard, il sistema sceglie la faccia con colore più vicino.

Concatenando tutti i 54 caratteri si ottiene la stringa che viene passata a `Cube.fromString(facelets).solve()`.

> **Nota sul Raycasting:** mentre `getFacelets()` usa il dot product dei normali per la *lettura* dello stato, il `THREE.Raycaster` viene usato altrove (paint mode) per *intercettare* i click del mouse sui mesh degli sticker. Sono due meccanismi distinti ma complementari nel collegare visione e logica.

---

## 4. Architettura del Codice e Spiegazione dei File

```
progetto/
├─ index.html      ← markup, importmap, caricamento script
├─ styles.css      ← tema scuro, layout grid, componenti UI
└─ cube.js         ← motore 3D, logica, animazioni, solver bridge
```

### 4.1 `index.html` e `styles.css`

#### `index.html`

Il documento è strutturato in tre blocchi semantici:

- **`<header class="topbar">`** — branding "RubikSolver" con logo e tipografia mista serif/sans.
- **`<main class="layout">`** — contenitore principale a **due colonne** (CSS Grid `1fr 360px`):
  - **`<section class="stage">`** ospita il `<canvas id="cube-canvas">` su cui Three.js disegna.
  - **`<aside class="panel">`** raccoglie le card di controllo: *Controlli*, *Paint*, *Risoluzione passo-passo* (nascosta finché non si attiva), *Notazione*.
- **`<div id="toast">`** — notifiche temporanee in basso al centro.

In coda al body sono dichiarati:

- **`<script type="importmap">`** — risolve i moduli `three` e `three/addons/` direttamente dalla CDN unpkg, eliminando il bisogno di un bundler.
- Due `<script>` classici per **cubejs** (`cube.js` e `solve.js` della libreria, da non confondere con il nostro `cube.js` applicativo).
- **`<script type="module" src="cube.js">`** — il punto d'ingresso dell'applicazione.

#### `styles.css`

- **Variabili CSS** (`:root`) per il design system: palette scura (`--bg-0/1/2`), inchiostro chiaro, accenti dorati (`--accent #c9a96e`, `--accent-2 #e8d5a8`), raggio di bordi e ombre.
- **Layout responsive** in CSS Grid; sotto i 960px il layout collassa in singola colonna.
- **Stage a altezza fissa** (`560px`) per evitare che il pannello laterale, crescendo, ridimensioni il renderer WebGL (commento esplicito nel file).
- Componenti UI: bottoni *primary/ghost/active*, slider con `accent-color`, palette colori in griglia, lista mosse scrollabile, toast animato.

### 4.2 `cube.js` — Il Core Logico

È il cuore dell'applicazione: ~540 righe organizzate per sezioni delimitate da commenti `// ─── ... ───`.

#### 4.2.1 Costanti e variabili di stato

| Identificatore | Scopo |
|---|---|
| **`FACE_COLORS`** | Mappa lettera faccia → colore esadecimale (standard Western color scheme: U bianco, D giallo, F verde, B blu, R rosso, L arancio). |
| **`INNER_COLOR`** | Colore "plastica" interna del cubie (grigio scuro), visibile sui lati non sticker. |
| **`CUBIE_SIZE` / `CUBIE_STEP` / `STICKER_INSET` / `STICKER_OFFSET`** | Geometria: dimensione di un cubie, passo tra centri, padding e offset dello sticker rispetto alla faccia. |
| **`STICKER_CONFIG`** | Array di 6 elementi `[faccia, asse, segno, posizione]` che descrive dove va piazzato e orientato ogni sticker. |
| **`FACE_AXIS`** | Per ogni faccia, l'asse di rotazione e il layer (`+1` o `-1`) che essa identifica. |
| **`FACE_CW_SIGN`** | Segno della rotazione **oraria vista da fuori** per ogni faccia (dipende dall'orientazione dell'asse). |
| **`AXIS_VEC`** | Vettori unitari `THREE.Vector3` per gli assi x, y, z, riusati dalle rotazioni. |
| **`FACE_FRAME`** | Tripletta `{n, u, r}` (normale, up, right) di ogni faccia, usata in `getFacelets()`. |
| **`cubies`** | Array dei 27 `THREE.Group` che rappresentano i singoli cubetti. |
| **`stickerMeshes`** | Cache piatta di tutti i mesh degli sticker, per il raycasting in paint mode. |
| **`isBusy`** | Flag globale: `true` durante un'animazione, blocca l'input. |
| **`animDurationMs`** | Durata di una mossa (90°) in millisecondi, controllata dallo slider. |
| **`paintModeActive`, `selectedColor`** | Stato della modalità pittura. |
| **`stepMoves`, `stepIndex`** | Sequenza e cursore della modalità passo-passo. |

#### 4.2.2 Motore grafico e costruzione

**Geometrie e materiali condivisi.** Per efficienza, tutti i 27 cubies condividono **una sola** `BoxGeometry` (`CUBIE_GEO`) e gli sticker condividono **tre** geometrie sottili (una per asse, in `STICKER_GEO`). Anche il materiale interno (`INNER_MATERIAL`) è unico. Solo i materiali degli sticker sono per-istanza, per poterne cambiare il colore individualmente.

**`makeCubie(x, y, z)`** costruisce un singolo cubetto come `THREE.Group`:

1. Aggiunge la mesh "core" con il materiale interno scuro.
2. Per ogni faccia in `STICKER_CONFIG`, **decide se piazzare lo sticker** in base alla posizione logica del cubie: ad esempio uno sticker `R` (asse x, segno +1) esiste solo se `x === +1`. I cubies centrali del cubo (es. `0,0,0`) non hanno sticker, gli spigoli ne hanno 2, gli angoli 3, i centri di faccia 1.
3. Salva in `userData.stickers` la lista `{mesh, material}` e in `userData.logical` le coordinate logiche.
4. Posiziona il gruppo nel mondo a `(x, y, z) * CUBIE_STEP`.

**`buildCube()`** distrugge il cubo precedente (liberando i materiali con `.dispose()` per evitare leak GPU) e ricrea i 27 cubies con tre cicli `for` annidati. Aggiorna anche `stickerMeshes`.

**Render on demand.** Per non sprecare GPU, il renderer disegna solo quando necessario: una flag `needsRender` viene alzata da `markDirty()`, chiamata su resize, su `controls.change` (quando l'utente orbita) e a fine frame di animazione. Il `renderLoop()` gira sempre, ma chiama `renderer.render()` solo se la flag è alzata.

#### 4.2.3 Animazione e motore delle mosse

**`animateMove(face, turns)`** è il cuore dell'animazione. Ritorna una `Promise` che si risolve a fine animazione, così le mosse si possono concatenare con `await`.

Schema:

1. **Selezione del layer.** `getFaceCubies(face)` filtra i 9 cubies che appartengono al layer della faccia (es. tutti quelli con `logical.y === +1` per la faccia U).
2. **Pivot temporaneo.** Si crea un `THREE.Group` pivot vuoto, lo si aggiunge a `cubeRoot`, e con `pivot.attach(c)` si **ri-genitorizzano** i 9 cubies sotto il pivot **preservandone trasformazione mondo**. Questo è fondamentale: ruotando il pivot, i 9 cubies ruotano in blocco senza che le loro trasformazioni locali vengano "doppiate".
3. **Animazione frame-by-frame.** Un `requestAnimationFrame(tick)` interpola l'angolo da 0 a `totalAngle` con easing **cosenoidale** (`0.5 - 0.5*cos(π·t)` → smooth ease-in-out). Ad ogni frame `pivot.setRotationFromAxisAngle()` applica la rotazione e `markDirty()` richiede un nuovo render.
4. **Snap finale.** A fine animazione si forza l'angolo esatto, si chiama `pivot.updateMatrixWorld(true)`, poi i cubies vengono **ri-genitorizzati a `cubeRoot`** (sempre con `attach`, che preserva la posa mondo). Il pivot viene rimosso.
5. **Aggiornamento dello stato logico.** Per ciascun cubie ruotato si chiama `rotateLogicalCoords()` `|turns|` volte, e si **risincronizza** la posizione 3D ai nuovi `(x*step, y*step, z*step)`.
6. **Pulizia floating-point.** I 16 elementi della matrice del cubie vengono arrotondati: i valori vicinissimi a un intero (entro `1e-6`) diventano interi esatti, gli altri sono arrotondati a 6 cifre decimali. Senza questo passo, dopo decine di mosse i piccoli errori si accumulano e i quaternion drift diventerebbero visibili.

**`rotateLogicalCoords(cubie, axis, direction)`** applica la matrice di rotazione discreta di ±90° attorno a un asse alle coordinate `{x, y, z}` del cubie. Sono le tre formule classiche:

- attorno a x: `(x, y, z) → (x, -dir·z, dir·y)`
- attorno a y: `(x, y, z) → (dir·z, y, -dir·x)`
- attorno a z: `(x, y, z) → (-dir·y, dir·x, z)`

In questo modo lo **stato logico** resta perfettamente sincronizzato con lo **stato spaziale**, e basta interrogare `userData.logical` per sapere dove si trova ogni pezzo.

**`parseMoves(str)`** trasforma una stringa di notazione standard ("R U R' U2 ...") in un array di oggetti `{face, turns, token}`, dove `turns ∈ {+1, -1, +2}`.

**`playMoves(moves, onStepStart)`** esegue una sequenza di mosse in serie con `await animateMove(...)`, invocando opzionalmente un callback prima di ogni mossa (usato per aggiornare la UI passo-passo).

#### 4.2.4 Interazione utente: Paint Mode e Raycaster

La modalità Paint trasforma il canvas in un editor di colori: l'utente seleziona un colore dalla palette e clicca uno sticker per ridipingerlo, replicando lo stato di un cubo fisico.

Implementazione:

1. **Toggle.** Click su `#btn-paint-mode` inverte `paintModeActive` e applica la classe `.active` al bottone (feedback visivo).
2. **Selezione colore.** I bottoni `.paint-color-btn` portano il `data-color` in esadecimale; al click il colore viene parsato in `selectedColor` e l'attivo viene evidenziato.
3. **Picking 3D con Raycaster.** Sul `click` del canvas:
   - Se non si è in paint mode o se è in corso un'animazione (`isBusy`), si esce.
   - Le coordinate del mouse vengono convertite in **NDC** (Normalized Device Coordinates ∈ [-1, 1]).
   - `raycaster.setFromCamera(mouseNDC, camera)` costruisce un raggio dalla camera nello spazio mondo.
   - `raycaster.intersectObjects(stickerMeshes)` testa l'intersezione **solo** con la lista degli sticker (non con i core interni, che non vanno dipinti).
   - Il primo hit (`hits[0]`, il più vicino alla camera) ha il suo `material.color` impostato a `selectedColor`, e `markDirty()` schedula il re-render.

**`#btn-reset-colors`** richiama `buildCube()` per ricostruire da zero il cubo con i colori canonici (utile dopo aver sperimentato con la pittura).

#### 4.2.5 Solver e scramble

- **`initSolver()`** chiama `Cube.initSolver()` (calcolo delle pruning tables) in modo **asincrono e idempotente**, restituendo sempre la stessa Promise. Viene pre-invocato in fondo al file, così quando l'utente clicca "Risolvi" il solver è quasi sempre già pronto. `ensureSolverReady()` mostra un toast se serve attendere.
- **`solveCurrentState()`** legge la stringa facelet con `getFacelets()`, la passa a `Cube.fromString(...).solve()`, e restituisce la sequenza già parsata. Se la stringa non è valida (es. due centri uguali a causa di una pittura sbagliata), lancia un errore descrittivo che viene mostrato con un toast.
- **`randomScramble(length=22)`** genera mosse casuali evitando di ripetere la stessa **faccia** o lo stesso **asse** consecutivamente (per produrre scramble "veri" e non sequenze ridondanti).

---

## 5. Flusso di Risoluzione

Il ciclo di vita completo di un'azione "Risolvi" attraversa tutti i sottosistemi descritti:

```
┌──────────────────────────────────────────────────────────────────┐
│  1. UTENTE: click su "Risolvi"                                   │
└────────────────────────┬─────────────────────────────────────────┘
                         ▼
┌──────────────────────────────────────────────────────────────────┐
│  2. Handler btnSolve.click                                       │
│     - setBusy(true): disabilita tutti i bottoni                  │
│     - await ensureSolverReady(): pruning tables pronte           │
└────────────────────────┬─────────────────────────────────────────┘
                         ▼
┌──────────────────────────────────────────────────────────────────┐
│  3. solveCurrentState()                                          │
│     ├─ getFacelets()                                             │
│     │    ├─ scandisce 6 facce × 9 celle nell'ordine URFDLB       │
│     │    ├─ recupera ogni cubie dalla mappa logica               │
│     │    ├─ identifica lo sticker giusto via dot product         │
│     │    └─ mappa colore → lettera faccia                        │
│     │    → stringa di 54 caratteri                               │
│     └─ Cube.fromString(facelets).solve()                         │
│          ├─ Fase 1 Kociemba: riduce a sottogruppo G1 (IDA*)      │
│          └─ Fase 2 Kociemba: risolve dentro G1 (IDA*)            │
│          → "R U R' U2 F R F' ..."                                │
│     → array [{face, turns, token}, ...]                          │
└────────────────────────┬─────────────────────────────────────────┘
                         ▼
┌──────────────────────────────────────────────────────────────────┐
│  4. showSteps(moves)                                             │
│     - rivela la card "Risoluzione passo-passo"                   │
│     - popola la lista mosse cliccabili                           │
└────────────────────────┬─────────────────────────────────────────┘
                         ▼
┌──────────────────────────────────────────────────────────────────┐
│  5. await playMoves(moves, callback)                             │
│     Per ogni mossa:                                              │
│     ├─ updateStepUI(i+1, mossa)                                  │
│     └─ await animateMove(face, turns)                            │
│          ├─ pivot Group + attach dei 9 cubies                    │
│          ├─ tween cosenoidale dell'angolo                        │
│          ├─ snap + re-attach a cubeRoot                          │
│          ├─ rotateLogicalCoords sui 9 cubies                     │
│          └─ pulizia floating-point della matrice                 │
└────────────────────────┬─────────────────────────────────────────┘
                         ▼
┌──────────────────────────────────────────────────────────────────┐
│  6. toast("Risolto ✓") + setBusy(false)                          │
└──────────────────────────────────────────────────────────────────┘
```

### Modalità passo-passo

Quando si clicca **"Passo passo"** invece di "Risolvi", il flusso si ferma allo step 4: la sequenza viene calcolata e mostrata, ma non animata. L'utente avanza con `#btn-next` (esegue `animateMove(move.face, move.turns)`) o torna indietro con `#btn-prev` (esegue la **mossa inversa**: `-turns`, oppure ancora `2` se era un mezzo giro). `stepIndex` tiene traccia della posizione corrente nella sequenza, e `updateStepUI()` evidenzia la mossa attiva (`.active`) e marca quelle già fatte (`.done`).

### Garanzie di consistenza

- Il flag `isBusy` impedisce input concorrenti durante le animazioni → niente race condition tra mosse.
- Lo **stato logico** (`userData.logical`) viene aggiornato deterministicamente dopo ogni mossa, slegato da eventuali errori float della matrice mondo.
- La **pulizia matrice** garantisce che dopo migliaia di mosse il cubo sia ancora numericamente perfetto.
- `getFacelets()` legge sempre lo stato **attuale** dal mondo 3D, quindi la modalità Paint e le rotazioni manuali sono trattate in modo uniforme dal solver.

---

*Documentazione generata sulla base dei file `index.html`, `styles.css`, `cube.js` del progetto RubikSolver.*
