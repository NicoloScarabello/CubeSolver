# Documentazione Tecnica Approfondita: `cube.js`

> **Versione:** 1.0  
> **Linguaggio:** JavaScript (ES Modules)  
> **Dipendenze runtime:** [Three.js](https://threejs.org/) (modulo `three` + addon `OrbitControls`), [cubejs](https://github.com/ldez/cubejs) (libreria globale `Cube` per l'algoritmo di Kociemba).

Questa documentazione analizza **riga per riga** il file `cube.js`, che rappresenta il cuore logico, grafico e di interazione dell'applicazione "Cubo di Rubik 3D con risolutore automatico". L'obiettivo è descrivere in profondità *cosa* fa ogni blocco, *perché* è scritto in quel modo e *quali implicazioni* ha sul resto del sistema.

---

## Indice

1. [Importazioni e Bootstrap del Modulo](#1-importazioni-e-bootstrap-del-modulo)
2. [Costanti Geometriche e Cromatiche](#2-costanti-geometriche-e-cromatiche)
3. [Setup di Three.js: Renderer, Scena, Camera, Controlli](#3-setup-di-threejs-renderer-scena-camera-controlli)
4. [Gestione del Resize Responsive](#4-gestione-del-resize-responsive)
5. [Sistema di Illuminazione](#5-sistema-di-illuminazione)
6. [Pattern "Render on Demand"](#6-pattern-render-on-demand)
7. [Geometrie e Materiali Condivisi](#7-geometrie-e-materiali-condivisi)
8. [Configurazione degli Sticker (`STICKER_CONFIG`)](#8-configurazione-degli-sticker-sticker_config)
9. [Costruzione dei Cubetti: `makeCubie` e `buildCube`](#9-costruzione-dei-cubetti-makecubie-e-buildcube)
10. [Motore delle Mosse: Costanti di Faccia e Asse](#10-motore-delle-mosse-costanti-di-faccia-e-asse)
11. [Aggiornamento delle Coordinate Logiche: `rotateLogicalCoords`](#11-aggiornamento-delle-coordinate-logiche-rotatelogicalcoords)
12. [Animazione di una Mossa: `animateMove`](#12-animazione-di-una-mossa-animatemove)
13. [Parsing ed Esecuzione di Sequenze: `parseMoves`, `playMoves`](#13-parsing-ed-esecuzione-di-sequenze-parsemoves-playmoves)
14. [Lettura dello Stato del Cubo: `getFacelets`](#14-lettura-dello-stato-del-cubo-getfacelets)
15. [Integrazione con il Solver Kociemba](#15-integrazione-con-il-solver-kociemba)
16. [Generazione dello Scramble](#16-generazione-dello-scramble)
17. [UI: Riferimenti DOM, Toast, BusyState](#17-ui-riferimenti-dom-toast-busystate)
18. [Modalità Pittura (Paint Mode) e Raycasting](#18-modalità-pittura-paint-mode-e-raycasting)
19. [Step Mode: Esecuzione Passo-Passo](#19-step-mode-esecuzione-passo-passo)
20. [Event Handler dei Pulsanti Principali](#20-event-handler-dei-pulsanti-principali)
21. [Render Loop Finale e Pre-Inizializzazione del Solver](#21-render-loop-finale-e-pre-inizializzazione-del-solver)

---

## 1. Importazioni e Bootstrap del Modulo

```js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
```

Il file è un **ES Module** (caricato in `index.html` con `<script type="module">`). Entrambe le importazioni vengono risolte tramite la `importmap` definita nell'HTML, che mappa `three` e `three/addons/` ai relativi CDN.

- `THREE`: namespace completo della libreria Three.js — espone tutto ciò che serve (scene, mesh, geometrie, materiali, vettori, raycaster, ecc.).
- `OrbitControls`: addon ufficiale che permette all'utente di **ruotare, zoomare e fare panning** sulla camera tramite mouse/touch.

---

## 2. Costanti Geometriche e Cromatiche

```js
const FACE_COLORS    = { U: 0xffffff, D: 0xffd500, F: 0x009b48, B: 0x0045ad, R: 0xb71234, L: 0xff5800 };
const INNER_COLOR    = 0x111216;
const CUBIE_SIZE     = 0.96;
const CUBIE_STEP     = 1.0;
const STICKER_INSET  = 0.06;
const STICKER_SIZE   = CUBIE_SIZE - 2 * STICKER_INSET;
const STICKER_OFFSET = CUBIE_SIZE / 2 + 0.005;
```

| Costante | Significato |
|---|---|
| `FACE_COLORS` | Mappa standard WCA (World Cube Association) delle 6 facce: **U**p (bianco), **D**own (giallo), **F**ront (verde), **B**ack (blu), **R**ight (rosso), **L**eft (arancione). I valori sono interi esadecimali compatibili con `THREE.Color`. |
| `INNER_COLOR` | Colore del corpo interno del cubetto (grigio scuro quasi nero). Crea il classico effetto delle "fughe" tra gli sticker. |
| `CUBIE_SIZE` | Lato del cubo del singolo cubetto (`0.96`). |
| `CUBIE_STEP` | Distanza tra centri di cubetti adiacenti (`1.0`). Il delta `1.0 − 0.96 = 0.04` è proprio lo **spazio visibile** tra cubetti. |
| `STICKER_INSET` | Margine interno dello sticker rispetto al bordo della faccia del cubetto. |
| `STICKER_SIZE` | Lato dello sticker: cubo - 2·margine. |
| `STICKER_OFFSET` | Distanza dal centro del cubetto a cui posizionare lo sticker, con un piccolissimo *bias* di `0.005` per evitare **z-fighting** (compenetrazione visiva fra sticker e corpo). |

---

## 3. Setup di Three.js: Renderer, Scena, Camera, Controlli

```js
const canvas   = document.getElementById('cube-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
```

- **`canvas`**: elemento `<canvas>` definito nell'HTML. Three.js lo userà come superficie di disegno WebGL.
- **`WebGLRenderer`**: 
  - `antialias: true` → smussa i bordi (importante per le linee dritte degli sticker).
  - `alpha: true` → sfondo trasparente, lasciando vedere lo sfondo CSS della pagina.
- **`setPixelRatio`**: limita il DPR a 2 per **prevenire un degrado di performance** su display Retina/4K, dove altrimenti si renderizzerebbero milioni di pixel in più senza guadagno visivo significativo.

```js
const scene  = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
camera.position.set(5.5, 5.2, 7);
```

- **Scene**: contenitore radice di tutti gli oggetti 3D.
- **PerspectiveCamera(fov, aspect, near, far)**:
  - `fov = 40°` → angolo di vista relativamente stretto, per minimizzare la distorsione prospettica del cubo.
  - `aspect = 1` → temporaneo, viene aggiornato in `onResize()`.
  - `near = 0.1`, `far = 100` → range di rendering.
- **Posizione iniziale `(5.5, 5.2, 7)`**: vista canonica "tre quarti" che mostra simultaneamente le facce **U**, **F** ed **R**.

```js
const controls = new OrbitControls(camera, canvas);
controls.enableDamping  = true;
controls.dampingFactor  = 0.08;
controls.minDistance    = 5;
controls.maxDistance    = 16;
```

`OrbitControls` consente la rotazione orbitale attorno all'origine (dove si trova il cubo).
- `enableDamping` + `dampingFactor` → effetto di **inerzia smussata**, l'orbita continua brevemente dopo il rilascio del mouse.
- `minDistance`/`maxDistance` → impediscono allo zoom di entrare dentro al cubo o di allontanarsi troppo.

---

## 4. Gestione del Resize Responsive

```js
let resizeTimer;
function onResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    markDirty();
  }, 100);
}
new ResizeObserver(onResize).observe(canvas.parentElement);
onResize();
```

- **Debounce di 100ms**: durante il drag della finestra `resize` può scattare decine di volte al secondo. Il `setTimeout` raggruppa più chiamate consecutive in una sola, evitando ridimensionamenti costosi a raffica.
- **`renderer.setSize(w, h, false)`**: il terzo parametro `false` impedisce a Three.js di sovrascrivere lo stile CSS del canvas (la dimensione viene gestita dal layout CSS Grid).
- **`camera.aspect` + `updateProjectionMatrix()`**: aggiorna il rapporto d'aspetto della camera per evitare deformazioni del cubo.
- **`ResizeObserver`**: API moderna che osserva *l'elemento parent* del canvas, più affidabile di `window.resize` quando il layout dipende da CSS Grid/Flex.
- **`markDirty()`**: forza un nuovo frame nel pattern "render on demand" (vedi §6).

---

## 5. Sistema di Illuminazione

```js
scene.add(new THREE.AmbientLight(0xffffff, 0.65));
const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);  keyLight.position.set(6, 10, 8);
const rimLight = new THREE.DirectionalLight(0xc9a96e, 0.45);  rimLight.position.set(-6, -4, -5);
const fillLight = new THREE.DirectionalLight(0x6b93d4, 0.25); fillLight.position.set(-8, 2, 4);
```

Setup di illuminazione professionale a **tre punti luce** + ambient:

| Luce | Funzione | Posizione concettuale |
|---|---|---|
| **Ambient** | Illuminazione di base uniforme, evita ombre completamente nere. | Ovunque |
| **Key light** (bianca, intensa) | Luce principale che modella le forme. | Alto-davanti-destra |
| **Rim light** (oro caldo) | Stacca il cubo dallo sfondo, dà calore ai bordi. | Basso-dietro-sinistra |
| **Fill light** (azzurra) | Schiarisce le ombre con un tocco freddo, aggiungendo contrasto cromatico. | Davanti-sinistra in basso |

Il contrasto **caldo/freddo** (oro vs azzurro) è una tecnica classica della cinematografia che aumenta la percezione di volume.

---

## 6. Pattern "Render on Demand"

```js
let needsRender = true;
const markDirty = () => { needsRender = true; };
controls.addEventListener('change', markDirty);
```

Invece di renderizzare 60 fps continui, il sistema renderizza **solo quando necessario**:
- Cambio orbita camera → `OrbitControls` emette `'change'`.
- Resize, animazioni, click su sticker, mosse → chiamano `markDirty()`.

Il `renderLoop()` finale (§21) controllerà `needsRender` prima di ridisegnare. Risultato: **drastico risparmio di GPU/batteria** quando il cubo è statico.

---

## 7. Geometrie e Materiali Condivisi

```js
const CUBIE_GEO = new THREE.BoxGeometry(CUBIE_SIZE, CUBIE_SIZE, CUBIE_SIZE);
const STICKER_GEO = {
  x: new THREE.BoxGeometry(0.01, STICKER_SIZE, STICKER_SIZE),
  y: new THREE.BoxGeometry(STICKER_SIZE, 0.01, STICKER_SIZE),
  z: new THREE.BoxGeometry(STICKER_SIZE, STICKER_SIZE, 0.01),
};
const INNER_MATERIAL = new THREE.MeshStandardMaterial({ color: INNER_COLOR, roughness: 0.95, metalness: 0 });
INNER_MATERIAL.userData.isProtected = true;
```

**Ottimizzazione cruciale**: un cubo di Rubik ha 27 cubetti × max 7 mesh ciascuno ≈ **189 mesh totali**. Creare una geometria diversa per ognuna sprecherebbe memoria GPU.

- `CUBIE_GEO`: **una sola** `BoxGeometry` riusata da tutti i 27 corpi interni.
- `STICKER_GEO`: tre geometrie sottili (spessore `0.01`), una per ogni asse — uno sticker su faccia X è "schiacciato" sull'asse X, ecc.
- `INNER_MATERIAL`: materiale condiviso per il corpo interno. `roughness: 0.95` = quasi opaco (evita riflessi sui "telai" tra sticker).
- `userData.isProtected = true`: flag custom che segnala "non disporre questo materiale durante il rebuild" (vedi `buildCube`).

I **materiali degli sticker** invece sono **istanziati per sticker** (uno per `mesh`), perché ogni sticker può avere un colore differente (necessario per la Paint Mode).

---

## 8. Configurazione degli Sticker (`STICKER_CONFIG`)

```js
const STICKER_CONFIG = [
  ['R', 'x', +1, [ STICKER_OFFSET,  0,              0             ]],
  ['L', 'x', -1, [-STICKER_OFFSET,  0,              0             ]],
  ['U', 'y', +1, [ 0,               STICKER_OFFSET,  0            ]],
  ['D', 'y', -1, [ 0,              -STICKER_OFFSET,  0            ]],
  ['F', 'z', +1, [ 0,               0,               STICKER_OFFSET]],
  ['B', 'z', -1, [ 0,               0,              -STICKER_OFFSET]],
];
```

Tabella dichiarativa con 6 entry, una per faccia. Ogni entry contiene:
1. **Nome faccia** (`U/D/F/B/R/L`).
2. **Asse di proiezione** (`x/y/z`).
3. **Segno** (`+1` o `-1`): indica se la faccia si trova sul lato positivo o negativo dell'asse.
4. **Offset di posizione** dello sticker rispetto al centro del cubetto.

Questa struttura **data-driven** semplifica drasticamente `makeCubie`: invece di 6 blocchi `if`, basta un loop su 6 elementi.

---

## 9. Costruzione dei Cubetti: `makeCubie` e `buildCube`

### `makeCubie(x, y, z)`

```js
function makeCubie(x, y, z) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(CUBIE_GEO, INNER_MATERIAL));

  const stickers = [];
  for (const [face, axis, sign, pos] of STICKER_CONFIG) {
    if ((axis === 'x' && x !== sign) ||
        (axis === 'y' && y !== sign) ||
        (axis === 'z' && z !== sign)) continue;

    const material = new THREE.MeshStandardMaterial({ color: FACE_COLORS[face], roughness: 0.35, metalness: 0.15 });
    const mesh     = new THREE.Mesh(STICKER_GEO[axis], material);
    mesh.position.set(...pos);
    group.add(mesh);
    stickers.push({ mesh, material });
  }

  group.userData.stickers = stickers;
  group.userData.logical  = { x, y, z };
  group.position.set(x * CUBIE_STEP, y * CUBIE_STEP, z * CUBIE_STEP);
  return group;
}
```

Dato un cubetto in coordinate logiche `(x, y, z) ∈ {-1, 0, +1}³`:

1. Crea un **`THREE.Group`** che fungerà da contenitore (così posizione/rotazione del cubetto e dei suoi sticker si muovono insieme).
2. Aggiunge il **corpo interno** (cubo grigio scuro) — sempre presente.
3. Itera la `STICKER_CONFIG` e per ogni faccia decide se applicare uno sticker:
   - **Condizione di esclusione**: se la coordinata sull'asse della faccia ≠ segno della faccia, lo sticker **non è visibile** (è coperto da un cubetto adiacente). Es.: cubetto a `x=0` non ha sticker su R (`sign=+1`) né su L (`sign=-1`).
   - I cubetti d'**angolo** (8) avranno 3 sticker, gli **spigoli** (12) ne avranno 2, i **centri** (6) ne avranno 1, e il cubetto centrale interno (`x=y=z=0`) **nessuno**.
4. Crea un materiale dedicato (così la Paint Mode può cambiarne il colore) e una mesh sticker, posizionata alla coordinata appropriata sulla faccia del cubetto.
5. Memorizza in `userData`:
   - `stickers`: array `{mesh, material}` per accesso rapido durante getFacelets/dispose.
   - `logical`: **coordinate logiche** del cubetto. Questo è il "doppio binario" del sistema → la posizione 3D `group.position` rappresenta lo stato visivo, mentre `userData.logical` rappresenta lo stato semantico aggiornato a ogni rotazione.

### `buildCube()`

```js
function buildCube() {
  for (const cubie of cubies) {
    for (const { material } of cubie.userData.stickers) material.dispose();
    cubeRoot.remove(cubie);
  }
  cubies = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) { ... }
  stickerMeshes = cubies.flatMap(c => c.userData.stickers.map(s => s.mesh));
  markDirty();
}
```

- **Dispose dei materiali esistenti**: `material.dispose()` libera la GPU dalle texture/uniform allocate. Senza questo, ogni reset accumulerebbe materiali "fantasma" causando memory leak. Da notare: il geometrico condiviso `CUBIE_GEO` e `INNER_MATERIAL` **non vengono disposti** (sono protetti dal flag `isProtected`).
- Triplo loop `−1..+1` su tutti e tre gli assi → costruisce esattamente **27 cubetti**.
- **`stickerMeshes`**: cache flat di tutti gli sticker mesh, usata dal `Raycaster` per il rilevamento dei click in Paint Mode (intersezione contro un array piatto è più veloce che contro la gerarchia).

---

## 10. Motore delle Mosse: Costanti di Faccia e Asse

```js
const FACE_AXIS = {
  U: { axis: 'y', layer: +1 }, D: { axis: 'y', layer: -1 },
  R: { axis: 'x', layer: +1 }, L: { axis: 'x', layer: -1 },
  F: { axis: 'z', layer: +1 }, B: { axis: 'z', layer: -1 },
};
const FACE_CW_SIGN = { U: -1, D: +1, R: -1, L: +1, F: -1, B: +1 };
const AXIS_VEC = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
};
```

- **`FACE_AXIS`**: mappa "faccia → quale asse + quale layer" (es. `U` = strato `y=+1`).
- **`FACE_CW_SIGN`**: il segno di rotazione **oraria** dipende dall'orientamento dell'asse rispetto all'osservatore. Una rotazione *antioraria* matematica sull'asse Y (`+1`) corrisponde, vista *dall'alto* (cioè dalla faccia U), a una rotazione **oraria**. Per questo `U: -1`. Lo stesso vale per R e F.
- **`AXIS_VEC`**: versori cacheati per evitare di allocare nuovi `Vector3` ad ogni mossa.

```js
let isBusy         = false;
let animDurationMs = 320;
```

- `isBusy`: lock booleano. Quando un'animazione è in corso, tutti i pulsanti vengono disabilitati per evitare race condition (mosse sovrapposte corromperebbero lo stato logico).
- `animDurationMs`: durata (ms) di un quarto di giro, modificabile dallo slider velocità.

```js
function getFaceCubies(face) {
  const { axis, layer } = FACE_AXIS[face];
  return cubies.filter(c => c.userData.logical[axis] === layer);
}
```

Restituisce i **9 cubetti** appartenenti al layer di una faccia, **basandosi sulla coordinata logica** (non spaziale). Questo è il motivo per cui mantenere `userData.logical` aggiornato è essenziale.

---

## 11. Aggiornamento delle Coordinate Logiche: `rotateLogicalCoords`

```js
function rotateLogicalCoords(cubie, axis, direction) {
  const { x, y, z } = cubie.userData.logical;
  if (axis === 'x') cubie.userData.logical = { x,           y: -direction * z, z:  direction * y };
  if (axis === 'y') cubie.userData.logical = { x:  direction * z, y,           z: -direction * x };
  if (axis === 'z') cubie.userData.logical = { x: -direction * y, y:  direction * x, z           };
}
```

Implementazione **discreta** delle matrici di rotazione di 90° attorno a ciascun asse, applicate alle coordinate intere `{−1, 0, +1}`.

Per esempio, rotazione di +90° attorno a Y (`direction = +1`):
- nuovo x = +z, nuovo z = −x → tipica matrice `Ry(90°)`.

Mantenere queste coordinate **come interi** evita qualsiasi accumulo di errore floating-point dopo migliaia di rotazioni.

---

## 12. Animazione di una Mossa: `animateMove`

```js
function animateMove(face, turns = 1) {
  return new Promise(resolve => {
    const { axis }   = FACE_AXIS[face];
    const sign       = FACE_CW_SIGN[face];
    const totalAngle = sign * turns * (Math.PI / 2);
    const duration   = Math.max(80, animDurationMs * Math.abs(turns));
    const faceCubies = getFaceCubies(face);
    const axisVec    = AXIS_VEC[axis];

    const pivot = new THREE.Group();
    cubeRoot.add(pivot);
    faceCubies.forEach(c => pivot.attach(c));
    ...
```

**Il pattern del pivot temporaneo** è il cuore di tutta l'animazione del cubo:

1. Si crea un `THREE.Group` "pivot" all'origine.
2. Si **`attach`**-ano i 9 cubetti dello strato al pivot. Il metodo `attach` (vs `add`) **preserva la posizione mondiale** del cubetto, riadattando la sua trasformazione locale al nuovo padre. Senza questo, i cubetti salterebbero al centro.
3. Ruotando il pivot, i 9 cubetti ruotano insieme come un blocco rigido.

```js
    const startTime = performance.now();
    function tick(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased    = 0.5 - 0.5 * Math.cos(Math.PI * progress); // ease-in-out
      pivot.setRotationFromAxisAngle(axisVec, totalAngle * eased);
      markDirty();
      if (progress < 1) { requestAnimationFrame(tick); return; }
```

- Loop di animazione tramite **`requestAnimationFrame`** (sincronizzato col refresh dello schermo).
- **Easing ease-in-out** con la formula `0.5 - 0.5·cos(π·t)`: parte lenta, accelera al centro, decelera alla fine. Risultato fluido e naturale.

```js
      // snap finale + re-parent
      pivot.setRotationFromAxisAngle(axisVec, totalAngle);
      pivot.updateMatrixWorld(true);
      faceCubies.forEach(c => cubeRoot.attach(c));
      cubeRoot.remove(pivot);
```

Quando l'animazione termina:
1. **Snap esatto** all'angolo finale (compensa eventuali imprecisioni di timing).
2. Forza l'aggiornamento delle matrici mondo.
3. **Riattacca** ogni cubetto al `cubeRoot` (di nuovo `attach` per preservare la posizione mondiale).
4. Rimuove il pivot temporaneo dalla scena.

```js
      const steps   = Math.abs(turns);
      const stepDir = Math.sign(sign * turns);
      for (const cubie of faceCubies) {
        for (let i = 0; i < steps; i++) rotateLogicalCoords(cubie, axis, stepDir);
        const { x, y, z } = cubie.userData.logical;
        cubie.position.set(x * CUBIE_STEP, y * CUBIE_STEP, z * CUBIE_STEP);
        cubie.updateMatrix();
        const m = cubie.matrix.elements;
        for (let i = 0; i < 16; i++) {
          const rounded = Math.round(m[i]);
          m[i] = Math.abs(m[i] - rounded) < 1e-6 ? rounded : Math.round(m[i] * 1e6) / 1e6;
        }
        cubie.matrix.decompose(cubie.position, cubie.quaternion, cubie.scale);
      }
      resolve();
    }
    requestAnimationFrame(tick);
  });
}
```

**Fase di consolidamento dello stato** (passaggio cruciale e spesso sottovalutato):

1. **Aggiornamento logico**: ogni cubetto fa avanzare le sue coordinate `userData.logical` di `|turns|` step nella direzione `stepDir` (segno effettivo di rotazione fisica).
2. **Snap della posizione spaziale** a coordinate intere multiple di `CUBIE_STEP` → elimina drift floating-point sulla posizione.
3. **Pulizia della matrice di rotazione**: i 16 elementi della matrice 4×4 vengono **arrotondati** a interi se molto vicini (entro `1e-6`), altrimenti troncati a 6 decimali. Senza questo, dopo decine di rotazioni i quaternion accumulerebbero errori che farebbero "vibrare" gli sticker.
4. **Ricomposizione**: la matrice ripulita viene scomposta nuovamente in `position/quaternion/scale`, garantendo coerenza tra le tre rappresentazioni.

Infine `resolve()` sblocca la `Promise`, permettendo a `playMoves` di proseguire con la mossa successiva.

---

## 13. Parsing ed Esecuzione di Sequenze: `parseMoves`, `playMoves`

```js
function parseMoves(str) {
  if (!str) return [];
  return str.trim().split(/\s+/).map(token => {
    const face  = token[0];
    if (!FACE_AXIS[face]) return null;
    const turns = token.endsWith('2') ? 2 : token.endsWith("'") ? -1 : 1;
    return { face, turns, token };
  }).filter(Boolean);
}
```

Converte una stringa in **notazione standard di Singmaster** (es. `"R U R' U' F2 D"`) in un array di oggetti `{face, turns, token}`:
- Lettera iniziale = faccia.
- Suffisso `2` = doppio giro.
- Suffisso `'` (apostrofo) = rotazione antioraria.
- Token non validi (es. mosse `M`, `E`, `S` di slice non supportate) vengono filtrati via.

```js
async function playMoves(moves, onStepStart) {
  for (let i = 0; i < moves.length; i++) {
    if (onStepStart) onStepStart(i, moves[i]);
    await animateMove(moves[i].face, moves[i].turns);
  }
}
```

Esegue le mosse **in sequenza** sfruttando `await`: la prossima mossa parte solo quando la `Promise` della precedente si è risolta. Il callback opzionale `onStepStart(i, move)` viene invocato **prima** di ogni animazione, usato dalla Step Mode per evidenziare la mossa corrente.

---

## 14. Lettura dello Stato del Cubo: `getFacelets`

Questa è la **parte più sofisticata** del file: traduce lo stato 3D di Three.js in una stringa di 54 caratteri compatibile con la libreria `cubejs`.

### Sistemi di riferimento per faccia

```js
const FACE_FRAME = {
  U: { n: [ 0,  1,  0], u: [ 0,  0, -1], r: [ 1,  0,  0] },
  D: { n: [ 0, -1,  0], u: [ 0,  0,  1], r: [ 1,  0,  0] },
  F: { n: [ 0,  0,  1], u: [ 0,  1,  0], r: [ 1,  0,  0] },
  B: { n: [ 0,  0, -1], u: [ 0,  1,  0], r: [-1,  0,  0] },
  R: { n: [ 1,  0,  0], u: [ 0,  1,  0], r: [ 0,  0, -1] },
  L: { n: [-1,  0,  0], u: [ 0,  1,  0], r: [ 0,  0,  1] },
};
```

Per ogni faccia definisce 3 vettori ortonormali:
- **`n`** = normale uscente dalla faccia.
- **`u`** = direzione "su" leggendo la faccia frontalmente.
- **`r`** = direzione "destra" leggendo la faccia frontalmente.

Questi vettori definiscono come **scandire la griglia 3×3** di facelet con l'ordine standard di Kociemba (riga in alto da sinistra a destra, poi riga centrale, poi riga in basso).

### Lookup colore→faccia

```js
const FACE_RGB = Object.entries(FACE_COLORS).map(([face, hex]) => ({
  face, r:..., g:..., b:...
}));

function closestFaceByColor(hexColor) {
  // distanza euclidea quadrata in spazio RGB
}
```

**Perché serve?** Perché in Paint Mode l'utente può aver scelto un colore *non perfettamente uguale* al colore canonico della faccia (es. dal color picker). `closestFaceByColor` mappa qualsiasi colore al **simbolo di faccia più vicino** in spazio RGB, garantendo robustezza.

### Algoritmo principale `getFacelets`

```js
const cubieMap = new Map(
  cubies.map(c => {
    const { x, y, z } = c.userData.logical;
    return [`${x},${y},${z}`, c];
  })
);
```

Indicizza i 27 cubetti per coordinata logica (lookup O(1)).

```js
const faceOrder = ['U', 'R', 'F', 'D', 'L', 'B'];
```

L'**ordine di emissione delle facce richiesto da cubejs/Kociemba**: U, R, F, D, L, B.

```js
for (const faceName of faceOrder) {
  const { n, u, r } = FACE_FRAME[faceName];
  tmpFaceNormal.set(n[0], n[1], n[2]);

  for (let row = 1; row >= -1; row--) {
    for (let col = -1; col <= 1; col++) {
      const lx = Math.round(n[0] + u[0] * row + r[0] * col);
      const ly = Math.round(n[1] + u[1] * row + r[1] * col);
      const lz = Math.round(n[2] + u[2] * row + r[2] * col);
      const cubie = cubieMap.get(`${lx},${ly},${lz}`);
      ...
```

**Calcolo della coordinata logica del cubetto da ispezionare** per ogni cella della griglia 3×3 della faccia:
- Si parte dalla normale `n` (proietta sul layer della faccia).
- Si aggiunge `u·row` (riga, da +1 in alto a −1 in basso).
- Si aggiunge `r·col` (colonna, da −1 a sinistra a +1 a destra).

Esempio per la faccia U, cella in alto a sinistra (`row=1, col=-1`):
- `lx = 0 + 0·1 + 1·(-1) = -1`
- `ly = 1 + 0·1 + 0·(-1) = 1`
- `lz = 0 + (-1)·1 + 0·(-1) = -1`
→ cubetto in `(-1, 1, -1)` = angolo posteriore-sinistro-superiore. ✔

```js
        let colorFace = faceName;
        cubie.updateWorldMatrix(true, false);
        for (const { mesh, material } of cubie.userData.stickers) {
          tmpNormal.copy(mesh.position).normalize().transformDirection(cubie.matrixWorld);
          if (tmpNormal.dot(tmpFaceNormal) > 0.9) {
            colorFace = closestFaceByColor(material.color.getHex());
            break;
          }
        }
        facelets.push(colorFace);
```

**Determinazione del colore visibile** sulla cella corrente — ed è qui che entra in gioco la rotazione del cubetto:

1. `cubie.updateWorldMatrix(true, false)` aggiorna la matrice mondo del cubetto (incorporando tutte le rotazioni che ha subito durante la storia delle mosse).
2. Per ogni sticker del cubetto:
   - Si prende la **posizione locale** dello sticker (es. `(0, STICKER_OFFSET, 0)` per uno sticker che era originariamente sulla faccia U del cubetto).
   - `.normalize()` la trasforma in una **direzione unitaria** locale.
   - `.transformDirection(cubie.matrixWorld)` la trasforma nella **direzione mondiale corrente** — cioè, dove punta *adesso* questo sticker dopo le rotazioni accumulate.
3. **Dot product** tra la direzione attuale dello sticker e la normale della faccia che stiamo ispezionando: se è > 0.9 (≈ angolo < 25°), lo sticker è effettivamente rivolto verso quella faccia.
4. Si estrae il colore esadecimale e lo si mappa al simbolo di faccia tramite `closestFaceByColor`.

Il risultato finale è una stringa di **54 caratteri**: 9 facelet × 6 facce, nell'ordine `URFDLB`, esattamente il formato atteso da `Cube.fromString()`.

---

## 15. Integrazione con il Solver Kociemba

### Inizializzazione lazy

```js
let solverReady       = false;
let solverInitPromise = null;

function initSolver() {
  if (solverReady) return Promise.resolve();
  if (solverInitPromise) return solverInitPromise;
  solverInitPromise = new Promise((resolve, reject) => {
    if (typeof Cube === 'undefined') {
      reject(new Error('Libreria cubejs non caricata. Controlla la connessione.'));
      return;
    }
    setTimeout(() => {
      try { Cube.initSolver(); solverReady = true; resolve(); }
      catch (e) { reject(e); }
    }, 0);
  });
  return solverInitPromise;
}
```

`Cube.initSolver()` precalcola le **tabelle di transizione di Kociemba** (~2-3 MB) — operazione costosa (~1-2 secondi). Strategia:
- **Lazy + memoizzata**: si esegue una sola volta, e successive chiamate restituiscono la stessa Promise risolta.
- **`setTimeout(..., 0)`**: cede il controllo al browser per permettere al rendering UI di aggiornarsi prima del calcolo bloccante (es. mostrare un toast "Inizializzazione…").
- A fine file (§21) viene chiamata in background per anticipare il costo.

### Risoluzione

```js
function solveCurrentState() {
  const facelets = getFacelets();
  try {
    return parseMoves(Cube.fromString(facelets).solve());
  } catch (e) {
    throw new Error('Stato cubo non valido: ' + e.message + ' (' + facelets + ')');
  }
}
```

Pipeline a 3 stadi:
1. `getFacelets()` → stringa stato.
2. `Cube.fromString(facelets).solve()` → applica l'algoritmo di Kociemba a due fasi e restituisce una stringa di mosse (es. `"D2 R' U' F D' R2 ..."`), tipicamente ≤ 22 mosse.
3. `parseMoves(...)` → struttura strutturata pronta per `playMoves`.

Se lo stato è invalido (es. paint mode con 10 sticker bianchi), `solve()` lancia eccezione, che viene incapsulata con il facelet stesso a fini di debug.

---

## 16. Generazione dello Scramble

```js
const ALL_FACES = ['U', 'D', 'L', 'R', 'F', 'B'];
const ALL_TURNS = [1, -1, 2];

function turnToken(face, turns) {
  return turns === 2 ? face + '2' : turns === -1 ? face + "'" : face;
}

function randomScramble(length = 22) {
  const moves = [];
  let lastFace = '', lastAxis = '';
  for (let i = 0; i < length; i++) {
    let face, axis, tries = 0;
    do {
      face = ALL_FACES[Math.floor(Math.random() * 6)];
      axis = FACE_AXIS[face].axis;
    } while ((face === lastFace || axis === lastAxis) && ++tries < 10);
    lastFace = face; lastAxis = axis;
    const turns = ALL_TURNS[Math.floor(Math.random() * 3)];
    moves.push({ face, turns, token: turnToken(face, turns) });
  }
  return moves;
}
```

Genera 22 mosse casuali rispettando le **regole di scrambling WCA**:
- **Mai due mosse consecutive sulla stessa faccia** (`face === lastFace`) → `R R'` si annullerebbe.
- **Mai due mosse consecutive sullo stesso asse** (`axis === lastAxis`) → `R L R'` può essere semplificato perché L commuta con R e R'.

Il `tries < 10` è una **safety net** anti-loop infinito (in teoria impossibile, ma difensivo).

---

## 17. UI: Riferimenti DOM, Toast, BusyState

```js
const $ = id => document.getElementById(id);
```

Mini-helper jQuery-style per accorciare i lookup DOM.

```js
const btnScramble = $('btn-scramble');
const btnReset    = $('btn-reset');
... // tutti gli altri elementi
```

Cache di **tutti i riferimenti DOM** all'avvio: evita di rifare query ripetute durante l'esecuzione.

```js
speedInput.addEventListener('input', e => { animDurationMs = 1000 - Number(e.target.value); });
animDurationMs = 1000 - Number(speedInput.value);
```

Lo slider va da `0` (lento) a `~999` (veloce), invertito tramite `1000 - value` perché l'utente pensa "più alto = più veloce", ma internamente serve la durata in ms (più alta = più lenta).

```js
function toast(message, durationMs = 1800) { ... }
```

Sistema di notifiche minimal: mostra un elemento `#toast` nascondendolo dopo `durationMs`. Il pattern `toast._timer` salva l'id del timer **come proprietà della funzione stessa** — una chiusura senza modulo state.

```js
function setBusy(busy) {
  isBusy = busy;
  [btnScramble, btnReset, btnSolve, btnStepMode, btnPrev, btnNext].forEach(btn => btn.disabled = busy);
}
```

Lock UI globale: durante un'animazione disabilita tutti i pulsanti che potrebbero introdurre nuove mosse, prevenendo race condition.

```js
async function ensureSolverReady() {
  if (!solverReady) { toast('Inizializzazione solver…'); await initSolver(); }
}
```

Wrapper che mostra il toast se il solver deve ancora essere inizializzato.

---

## 18. Modalità Pittura (Paint Mode) e Raycasting

```js
let paintModeActive = false;
let selectedColor   = 0xffffff;

btnPaintMode.addEventListener('click', () => {
  paintModeActive = !paintModeActive;
  btnPaintMode.classList.toggle('active', paintModeActive);
  toast(paintModeActive ? 'Modalità paint attiva · clicca sugli sticker' : 'Modalità paint disattivata');
});

document.querySelectorAll('.paint-color-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.paint-color-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    selectedColor = parseInt(btn.dataset.color, 16);
  });
});
```

- Toggle della modalità paint con feedback visivo (classe CSS `active`) e tramite toast.
- I selettori di colore leggono il colore dal `data-color` HTML come stringa esadecimale.

```js
btnResetColors.addEventListener('click', () => {
  if (isBusy) return;
  buildCube();
  toast('Colori resettati');
});
```

Reset = ricostruzione completa del cubo (ricrea i materiali con i colori canonici).

### Raycasting per i click

```js
const raycaster = new THREE.Raycaster();
const mouseNDC  = new THREE.Vector2();

canvas.addEventListener('click', e => {
  if (!paintModeActive || isBusy) return;
  const rect = canvas.getBoundingClientRect();
  mouseNDC.x =  ((e.clientX - rect.left) / rect.width)  * 2 - 1;
  mouseNDC.y = -((e.clientY - rect.top)  / rect.height)  * 2 + 1;
  raycaster.setFromCamera(mouseNDC, camera);
  const hits = raycaster.intersectObjects(stickerMeshes);
  if (hits.length) {
    hits[0].object.material.color.setHex(selectedColor);
    markDirty();
  }
});
```

**Pipeline standard di picking 3D**:
1. **Coordinate normalizzate del dispositivo (NDC)**: il browser dà coordinate pixel, ma il `Raycaster` vuole coordinate in `[-1, +1]`. Il flip di Y (`-(...)`) è necessario perché il sistema CSS ha Y verso il basso, mentre WebGL ha Y verso l'alto.
2. **`setFromCamera`**: costruisce un raggio che parte dalla camera nella direzione del cursore.
3. **`intersectObjects(stickerMeshes)`**: restituisce le intersezioni *ordinate per distanza*. Il primo (`hits[0]`) è lo sticker più vicino alla camera — quello effettivamente cliccato.
4. Si modifica direttamente il colore del materiale dello sticker e si marca la scena dirty.

L'array `stickerMeshes` viene rigenerato a ogni `buildCube()`, contenendo solo le mesh degli sticker (non i corpi interni) → ottimizzazione: il raycaster non spreca cicli su mesh non interattive.

---

## 19. Step Mode: Esecuzione Passo-Passo

```js
let stepMoves = [], stepIndex = 0;

function showSteps(moves) {
  stepMoves               = moves;
  stepIndex               = 0;
  stepCard.hidden         = false;
  stepTotalEl.textContent   = moves.length;
  stepCurrentEl.textContent = 0;
  stepMoveEl.textContent    = '—';
  const fragment = document.createDocumentFragment();
  moves.forEach((m, i) => {
    const span       = document.createElement('span');
    span.textContent = m.token;
    span.dataset.idx = i;
    fragment.appendChild(span);
  });
  movesListEl.replaceChildren(fragment);
}
```

Stato: array delle mosse della soluzione + indice corrente.

`showSteps`:
- Mostra il "step card" con la lista delle mosse.
- Costruisce la lista come `DocumentFragment` (batch insertion → un solo reflow del DOM invece di N).
- `replaceChildren` sostituisce in modo atomico il contenuto precedente.

```js
function updateStepUI(currentStep, move) {
  stepCurrentEl.textContent = currentStep;
  stepMoveEl.textContent    = move ? move.token : '—';
  [...movesListEl.children].forEach((el, i) => {
    el.classList.toggle('active', i === currentStep - 1);
    el.classList.toggle('done',   i <  currentStep - 1);
  });
  movesListEl.children[currentStep - 1]?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
```

Aggiorna le classi CSS: `done` per le mosse già eseguite, `active` per quella in corso. `scrollIntoView` con `inline: 'center'` mantiene la mossa corrente sempre visibile in una lista scrollabile orizzontalmente.

---

## 20. Event Handler dei Pulsanti Principali

### Scramble

```js
btnScramble.addEventListener('click', async () => {
  if (isBusy) return;
  setBusy(true); hideSteps();
  await playMoves(randomScramble(22));
  setBusy(false);
});
```

Genera 22 mosse casuali e le esegue in sequenza animata. Nasconde la lista step se era visibile.

### Reset

```js
btnReset.addEventListener('click', () => {
  if (isBusy) return;
  hideSteps(); buildCube();
});
```

Distrugge e ricostruisce tutti i cubetti (i nuovi cubetti hanno coordinate logiche e materiali nello stato risolto canonico).

### Solve (modalità automatica)

```js
btnSolve.addEventListener('click', async () => {
  if (isBusy) return;
  setBusy(true);
  try {
    await ensureSolverReady();
    const moves = solveCurrentState();
    if (!moves.length) { toast('Già risolto!'); setBusy(false); return; }
    showSteps(moves);
    await playMoves(moves, (i, m) => updateStepUI(i + 1, m));
    toast('Risolto ✓');
  } catch (e) {
    console.error(e);
    toast('Errore solver: ' + (e.message || e), 4000);
  }
  setBusy(false);
});
```

**Il flusso completo dalla pressione del pulsante alla risoluzione visibile**:
1. Lock UI.
2. Garantisce che il solver sia inizializzato.
3. Legge lo stato (`getFacelets`) e calcola la soluzione (Kociemba).
4. Mostra la lista delle mosse.
5. Anima la sequenza, aggiornando l'UI a ogni step tramite il callback.
6. Toast finale di conferma.
7. Gestione errori robusta con try/catch e log.

### Step Mode (modalità manuale)

```js
btnStepMode.addEventListener('click', async () => {
  ...
  showSteps(moves);
  updateStepUI(0, null);
});
```

Calcola la soluzione ma **non la esegue**: prepara lo stato per navigarla manualmente con Prev/Next.

### Next

```js
btnNext.addEventListener('click', async () => {
  if (isBusy || stepIndex >= stepMoves.length) return;
  setBusy(true);
  const move = stepMoves[stepIndex];
  updateStepUI(stepIndex + 1, move);
  await animateMove(move.face, move.turns);
  stepIndex++;
  if (stepIndex >= stepMoves.length) toast('Risolto ✓');
  setBusy(false);
});
```

Esegue **una sola mossa** dalla sequenza, poi avanza l'indice.

### Prev

```js
btnPrev.addEventListener('click', async () => {
  if (isBusy || stepIndex <= 0) return;
  setBusy(true);
  stepIndex--;
  const move = stepMoves[stepIndex];
  await animateMove(move.face, move.turns === 2 ? 2 : -move.turns);
  updateStepUI(stepIndex, stepMoves[stepIndex] ?? null);
  setBusy(false);
});
```

**Annulla** la mossa precedente eseguendone l'**inversa**:
- Se `turns === 2` (doppio giro) → l'inversa è ancora un doppio giro (`R2` annulla `R2`).
- Altrimenti → segno opposto (`R'` annulla `R`).

---

## 21. Render Loop Finale e Pre-Inizializzazione del Solver

```js
function renderLoop() {
  controls.update();
  if (needsRender) {
    renderer.render(scene, camera);
    needsRender = false;
  }
  requestAnimationFrame(renderLoop);
}
renderLoop();
```

- `controls.update()`: necessario a ogni frame quando `enableDamping = true`, perché l'inerzia continua a modificare la posizione della camera (e questo emette eventi `change` → `markDirty`).
- **Render condizionale**: disegna effettivamente solo se qualcosa è cambiato. Questa è la realizzazione del pattern descritto in §6.
- `requestAnimationFrame` ricursivo: loop sincronizzato col v-sync del display (60/120 Hz).

```js
initSolver();
```

Avvia in background (fire-and-forget) la pre-inizializzazione del solver. Quando l'utente cliccherà "Risolvi" qualche secondo dopo, le tabelle saranno già pronte → risposta istantanea.

---

## Riepilogo Architetturale

Il codice rappresenta un esempio molto pulito di **separazione fra stato semantico e stato visivo**:

- **Stato visivo**: `THREE.Object3D` con `position` e `quaternion`, animati interpolando.
- **Stato semantico**: `userData.logical` con coordinate intere `{x, y, z} ∈ {-1, 0, +1}³`.
- I due sono **sincronizzati esplicitamente** alla fine di ogni animazione, mai durante.

Il **bridge** tra rendering e logica avviene in due punti chiave:
1. `getFacelets` → da stato visivo (matrici mondo, posizioni sticker) a stringa semantica per il solver.
2. `animateMove` → da comando semantico (`R`, `U2`, ecc.) a animazione visiva tramite pivot temporanei.

Il pattern complessivo — render-on-demand, geometrie/materiali condivisi, snap+arrotondamento post-animazione, lazy init del solver, lock UI, raycasting su array piatto — riflette **le best practice consolidate per applicazioni 3D interattive in browser**.

---

*Fine documentazione `cube.js`.*
