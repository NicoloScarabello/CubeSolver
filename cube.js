import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Colori RGB per ogni faccia (U=Up, D=Down, F=Front, B=Back, R=Right, L=Left)
const FACE_COLORS    = { U: 0xffffff, D: 0xffd500, F: 0x009b48, B: 0x0045ad, R: 0xb71234, L: 0xff5800 };
const INNER_COLOR    = 0x111216;
const CUBIE_SIZE     = 0.96;
const CUBIE_STEP     = 1.0;
const STICKER_INSET  = 0.06;
const STICKER_SIZE   = CUBIE_SIZE - 2 * STICKER_INSET;
const STICKER_OFFSET = CUBIE_SIZE / 2 + 0.005;

// Configurazione Three.js: renderer WebGL, scene, camera prospettica e controlli OrbitControls
// Il renderer renderizza sulla canvas HTML
const canvas   = document.getElementById('cube-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene  = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
camera.position.set(5.5, 5.2, 7);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping  = true;
controls.dampingFactor  = 0.08;
controls.minDistance    = 5;
controls.maxDistance    = 16;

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

// Sistema di illuminazione per rendere il cubo 3D
// Combinazione di ambient light, key light, rim light e fill light per ottenere contrasto e depth
scene.add(new THREE.AmbientLight(0xffffff, 0.65));
const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
keyLight.position.set(6, 10, 8);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0xc9a96e, 0.45);
rimLight.position.set(-6, -4, -5);
scene.add(rimLight);
const fillLight = new THREE.DirectionalLight(0x6b93d4, 0.25);
fillLight.position.set(-8, 2, 4);
scene.add(fillLight);

// Rendering on-demand: il frame viene renderizzato solo quando la scena cambia
// Questo riduce significativamente il carico CPU/GPU a riposo
let needsRender = true;
const markDirty = () => { needsRender = true; };
controls.addEventListener('change', markDirty);

// Geometrie condivise per tutti i cubies (27 pezzi riusano le stesse geometry)
// Questo riduce significativamente il carico GPU poiché le geometrie non vengono duplicate in memoria
const CUBIE_GEO = new THREE.BoxGeometry(CUBIE_SIZE, CUBIE_SIZE, CUBIE_SIZE);
const STICKER_GEO = {
  x: new THREE.BoxGeometry(0.01, STICKER_SIZE, STICKER_SIZE),
  y: new THREE.BoxGeometry(STICKER_SIZE, 0.01, STICKER_SIZE),
  z: new THREE.BoxGeometry(STICKER_SIZE, STICKER_SIZE, 0.01),
};
const INNER_MATERIAL = new THREE.MeshStandardMaterial({ color: INNER_COLOR, roughness: 0.95, metalness: 0 });
INNER_MATERIAL.userData.isProtected = true;

// Configurazione sticker per ogni faccia esterna
// Ordine: [nome faccia, asse geometrico, segno (1=positivo/-1=negativo), posizione offset]
const STICKER_CONFIG = [
  ['R', 'x', +1, [ STICKER_OFFSET,  0,              0             ]],
  ['L', 'x', -1, [-STICKER_OFFSET,  0,              0             ]],
  ['U', 'y', +1, [ 0,               STICKER_OFFSET,  0            ]],
  ['D', 'y', -1, [ 0,              -STICKER_OFFSET,  0            ]],
  ['F', 'z', +1, [ 0,               0,               STICKER_OFFSET]],
  ['B', 'z', -1, [ 0,               0,              -STICKER_OFFSET]],
];

// Creazione singolo cubie (pezzo del cubo)
// Ogni cubie è un group 3D contenente un cubo interno (nero) e fino a 6 sticker colorati
// Gli sticker vengono aggiunti solo sulla faccia esterna del cubo (corner ha 3 sticker, center ha 1 sticker)
function makeCubie(x, y, z) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(CUBIE_GEO, INNER_MATERIAL));

  const stickers = [];
  for (const [face, axis, sign, pos] of STICKER_CONFIG) {
    // Uno sticker viene aggiunto solo se il cubie è posizionato sulla faccia corrispondente
    // Es. uno sticker rosso (R) viene aggiunto solo ai cubies con x === +1 (lato destro)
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

// Contenitore group per tutti i 27 cubies del cubo
// Questo consente di ruotare l'intero cubo manipolando un singolo group
const cubeRoot    = new THREE.Group();
scene.add(cubeRoot);
let cubies        = [];
let stickerMeshes = [];

// Ricostruzione completa del cubo 3D
// Crea tutti i 27 cubies (27 = 3x3x3), dispose i materiali precedenti e aggiorna il rendering
function buildCube() {
  for (const cubie of cubies) {
    for (const { material } of cubie.userData.stickers) material.dispose();
    cubeRoot.remove(cubie);
  }
  cubies = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        const cubie = makeCubie(x, y, z);
        cubeRoot.add(cubie);
        cubies.push(cubie);
      }
  stickerMeshes = cubies.flatMap(c => c.userData.stickers.map(s => s.mesh));
  markDirty();
}
buildCube();

// Stampa lo stato attuale del cubo sulla console in forma di cubo dissezionato 2D
// Visualizza la configurazione di tutte le 54 facce colorate nei 6 lati del cubo
function logCubeState(label = 'Stato cubo') {
  const facelets = getFacelets();
  console.log(`\n%c${label}`, 'font-weight: bold; color: #c9a96e; font-size: 14px');
  
  // Estrae i 54 caratteri dei facelets e divide per faccia (ogni faccia ha 9 sticker disposti in 3x3)
  const faces = {
    U: facelets.slice(0, 9),   // Up
    R: facelets.slice(9, 18),  // Right
    F: facelets.slice(18, 27), // Front
    D: facelets.slice(27, 36), // Down
    L: facelets.slice(36, 45), // Left
    B: facelets.slice(45, 54)  // Back
  };
  
  // Converti ogni faccia in matrice 3x3
  const grid = (faceStr) => [
    [faceStr[0], faceStr[1], faceStr[2]],
    [faceStr[3], faceStr[4], faceStr[5]],
    [faceStr[6], faceStr[7], faceStr[8]]
  ];
  
  const U = grid(faces.U);
  const R = grid(faces.R);
  const F = grid(faces.F);
  const D = grid(faces.D);
  const L = grid(faces.L);
  const B = grid(faces.B);
  
  // Ricompone la visualizzazione del cubo come una croce geometrica 2D
  // Layout: U sopra, L F R B in mezzo orizzontale, D sotto
  const cube2D = 
    '        U U U\n' +
    '        U U U\n' +
    '        U U U\n' +
    'L L L   F F F   R R R   B B B\n' +
    'L L L   F F F   R R R   B B B\n' +
    'L L L   F F F   R R R   B B B\n' +
    '        D D D\n' +
    '        D D D\n' +
    '        D D D\n';
  
  console.log('%c' + cube2D.replace(/U/g, U[0][0]).replace(/U/g, U[0][1]).replace(/U/g, U[0][2])
    .replace(/L/g, L[0][0]).replace(/F/g, F[0][0]).replace(/R/g, R[0][0]).replace(/B/g, B[0][0])
    .replace(/D/g, D[0][0]),
    'font-family: monospace; color: #e8d5a8; line-height: 1.5');
  
  // Costruisci la visualizzazione riga per riga
  const output = [];
  
  // Riga 1-3: U
  for (let i = 0; i < 3; i++) {
    output.push('        ' + U[i].join(' '));
  }
  
  // Riga 4-6: L F R B
  for (let i = 0; i < 3; i++) {
    output.push(L[i].join(' ') + '   ' + F[i].join(' ') + '   ' + R[i].join(' ') + '   ' + B[i].join(' '));
  }
  
  // Riga 7-9: D
  for (let i = 0; i < 3; i++) {
    output.push('        ' + D[i].join(' '));
  }
  
  console.log('%c' + output.join('\n'), 'font-family: monospace; color: #009b48; font-weight: bold; font-size: 11px; white-space: pre');
}

// Tabella di mapping: ogni faccia (U/D/L/R/F/B) verso l'asse e layer da ruotare
const FACE_AXIS = {
  U: { axis: 'y', layer: +1 }, D: { axis: 'y', layer: -1 },
  R: { axis: 'x', layer: +1 }, L: { axis: 'x', layer: -1 },
  F: { axis: 'z', layer: +1 }, B: { axis: 'z', layer: -1 },
};
// Segno della rotazione oraria per ogni faccia (determina direzione dell'animazione)
const FACE_CW_SIGN = { U: -1, D: +1, R: -1, L: +1, F: -1, B: +1 };
const AXIS_VEC     = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
};

let isBusy         = false;
let animDurationMs = 320;

// Estrae i 9 cubies che appartengono a una faccia specifica
// Es. per face='U' restituisce i 9 cubies con y=+1 (lato superiore)
function getFaceCubies(face) {
  const { axis, layer } = FACE_AXIS[face];
  return cubies.filter(c => c.userData.logical[axis] === layer);
}

// Aggiorna le coordinate logiche (x,y,z) di un cubie dopo una rotazione
// Applica la matrice di rotazione corretta in base all'asse e alla direzione
function rotateLogicalCoords(cubie, axis, direction) {
  const { x, y, z } = cubie.userData.logical;
  if (axis === 'x') cubie.userData.logical = { x,           y: -direction * z, z:  direction * y };
  if (axis === 'y') cubie.userData.logical = { x:  direction * z, y,           z: -direction * x };
  if (axis === 'z') cubie.userData.logical = { x: -direction * y, y:  direction * x, z           };
}

// Anima una mossa del cubo (es. ruotare la faccia U)
// Crea un pivot temporaneo, anima la rotazione con easing ease-in-out, poi aggiorna coordinate logiche e posizioni
function animateMove(face, turns = 1) {
  return new Promise(resolve => {
    const moveToken = turns === 2 ? face + '2' : turns === -1 ? face + "'" : face;
    console.log(`%c▶ Mossa: ${moveToken}`, 'color: #009b48; font-weight: bold');
    
    // Estrae informazioni di rotazione: asse geometrico, segno della rotazione, angolo totale e durata animazione
    const { axis }   = FACE_AXIS[face];
    const sign       = FACE_CW_SIGN[face];
    const totalAngle = sign * turns * (Math.PI / 2);
    const duration   = Math.max(80, animDurationMs * Math.abs(turns));
    const faceCubies = getFaceCubies(face);
    const axisVec    = AXIS_VEC[axis];

    // Crea un group pivot temporaneo che contiene i cubies della faccia da ruotare
    // Al termine dell'animazione, i cubies vengono ri-assegnati al cubeRoot
    const pivot = new THREE.Group();
    cubeRoot.add(pivot);
    faceCubies.forEach(c => pivot.attach(c));

    const startTime = performance.now();
    function tick(now) {
      // Calcola il progresso da 0 a 1, applicando una curva ease-in-out coseno per un'animazione fluida
      const progress = Math.min(1, (now - startTime) / duration);
      const eased    = 0.5 - 0.5 * Math.cos(Math.PI * progress);
      pivot.setRotationFromAxisAngle(axisVec, totalAngle * eased);
      markDirty();
      if (progress < 1) { requestAnimationFrame(tick); return; }

      // Una volta completata l'animazione, esegue lo "snap" finale alla rotazione esatta e riassegna i cubies
      pivot.setRotationFromAxisAngle(axisVec, totalAngle);
      pivot.updateMatrixWorld(true);
      faceCubies.forEach(c => cubeRoot.attach(c));
      cubeRoot.remove(pivot);

      const steps   = Math.abs(turns);
      const stepDir = Math.sign(sign * turns);
      for (const cubie of faceCubies) {
        // Aggiorna le coordinate logiche del cubie basandosi sul numero di turni (1, -1 o 2)
        for (let i = 0; i < steps; i++) rotateLogicalCoords(cubie, axis, stepDir);
        const { x, y, z } = cubie.userData.logical;
        cubie.position.set(x * CUBIE_STEP, y * CUBIE_STEP, z * CUBIE_STEP);
        // Corregge gli errori floating-point accumulati nella matrice di rotazione 3D del cubie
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

function parseMoves(str) {
  if (!str) return [];
  // Divide la stringa per spazi, estrae la faccia e il suffisso (', 2 o nulla)
  return str.trim().split(/\s+/).map(token => {
    const face  = token[0];
    if (!FACE_AXIS[face]) return null;
    const turns = token.endsWith('2') ? 2 : token.endsWith("'") ? -1 : 1;
    return { face, turns, token };
  }).filter(Boolean);
}

// Esegue sequenzialmente una lista di mosse sul cubo
// Supporta callback opzionale per ogni mossa (utile per update UI durante passo-passo)
async function playMoves(moves, onStepStart) {
  if (moves.length > 0) {
    const moveSequence = moves.map(m => m.token).join(' ');
    console.log(`\n%c▶▶▶ Sequenza di ${moves.length} mosse: ${moveSequence}`, 'font-weight: bold; color: #0045ad; font-size: 13px');
  }
  for (let i = 0; i < moves.length; i++) {
    if (onStepStart) onStepStart(i, moves[i]);
    await animateMove(moves[i].face, moves[i].turns);
  }
}

// Coordinate geometriche di ogni faccia del cubo
// Usate per determinare quali sticker appartengono a quale faccia durante la lettura dello stato
const FACE_FRAME = {
  U: { n: [ 0,  1,  0], u: [ 0,  0, -1], r: [ 1,  0,  0] },
  D: { n: [ 0, -1,  0], u: [ 0,  0,  1], r: [ 1,  0,  0] },
  F: { n: [ 0,  0,  1], u: [ 0,  1,  0], r: [ 1,  0,  0] },
  B: { n: [ 0,  0, -1], u: [ 0,  1,  0], r: [-1,  0,  0] },
  R: { n: [ 1,  0,  0], u: [ 0,  1,  0], r: [ 0,  0, -1] },
  L: { n: [-1,  0,  0], u: [ 0,  1,  0], r: [ 0,  0,  1] },
};

// Converte i colori hex in formato RGB per velocizzare i confronti di distanza colore
const FACE_RGB = Object.entries(FACE_COLORS).map(([face, hex]) => ({
  face,
  r: (hex >> 16) & 255,
  g: (hex >>  8) & 255,
  b:  hex        & 255,
}));

// Trova la faccia più vicina in base al colore hexadecimale fornito
// Calcola la distanza euclidea nello spazio RGB e restituisce la faccia con distanza minima
function closestFaceByColor(hexColor) {
  const r = (hexColor >> 16) & 255, g = (hexColor >> 8) & 255, b = hexColor & 255;
  let bestFace = 'U', minDist = Infinity;
  for (const fc of FACE_RGB) {
    const dist = (r - fc.r) ** 2 + (g - fc.g) ** 2 + (b - fc.b) ** 2;
    if (dist < minDist) { minDist = dist; bestFace = fc.face; }
  }
  return bestFace;
}

// Vector3 riutilizzabili per evitare allocazioni di memoria nel path critico (lettura dello stato)
const tmpNormal     = new THREE.Vector3();
const tmpFaceNormal = new THREE.Vector3();

// Legge lo stato attuale del cubo e restituisce una stringa di 54 caratteri (facelets)
// Ordine: U (9) + R (9) + F (9) + D (9) + L (9) + B (9) = 54 facce totali
// Questo formato è compatibile con il solver Kociemba
function getFacelets() {
  const cubieMap = new Map(
    cubies.map(c => {
      const { x, y, z } = c.userData.logical;
      return [`${x},${y},${z}`, c];
    })
  );

  const faceOrder = ['U', 'R', 'F', 'D', 'L', 'B'];
  const facelets  = [];

  // Itera su ogni faccia nell'ordine Kociemba e legge gli sticker in ordine 3x3
  for (const faceName of faceOrder) {
    const { n, u, r } = FACE_FRAME[faceName];
    tmpFaceNormal.set(n[0], n[1], n[2]);

    for (let row = 1; row >= -1; row--) {
      for (let col = -1; col <= 1; col++) {
        // Calcola le coordinate logiche dello sticker usando il frame della faccia (normale, up, right)
        const lx = Math.round(n[0] + u[0] * row + r[0] * col);
        const ly = Math.round(n[1] + u[1] * row + r[1] * col);
        const lz = Math.round(n[2] + u[2] * row + r[2] * col);

        const cubie = cubieMap.get(`${lx},${ly},${lz}`);
        if (!cubie) { facelets.push('?'); continue; }

        // Identifica il colore esatto dello sticker basandosi sull'orientamento del cubie
        // Usa il dot product tra la normale dello sticker e la normale della faccia
        let colorFace = faceName;
        cubie.updateWorldMatrix(true, false);
        for (const { mesh, material } of cubie.userData.stickers) {
          tmpNormal.copy(mesh.position).normalize().transformDirection(cubie.matrixWorld);
          // Se la normale dello sticker coincide con la normale della faccia (dot > 0.9), abbiamo trovato lo sticker corretto
          if (tmpNormal.dot(tmpFaceNormal) > 0.9) {
            colorFace = closestFaceByColor(material.color.getHex());
            break;
          }
        }
        facelets.push(colorFace);
      }
    }
  }
  return facelets.join('');
}

// Interfaccia con il solver Kociemba (libreria cubejs)
// Inizializza una volta, poi lo riutilizza per tutte le risoluzioni successive
let solverReady       = false;
let solverInitPromise = null;

// Inizializza il solver Kociemba in modo asincrono
// Usa una promise cacheata per evitare inizializzazioni multiple parallele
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

// Risolve il cubo dal suo stato attuale usando il solver Kociemba
// Legge i facelets, invia al solver e parsea il risultato in array di mosse
function solveCurrentState() {
  const facelets = getFacelets();
  try {
    return parseMoves(Cube.fromString(facelets).solve());
  } catch (e) {
    throw new Error('Stato cubo non valido: ' + e.message + ' (' + facelets + ')');
  }
}

// ─── Scramble ─────────────────────────────────────────────────────────────────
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

// ─── UI ───────────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const btnScramble    = $('btn-scramble');
const btnReset       = $('btn-reset');
const btnSolve       = $('btn-solve');
const btnStepMode    = $('btn-step-mode');
const btnPrev        = $('btn-prev');
const btnNext        = $('btn-next');
const btnPaintMode   = $('btn-paint-mode');
const btnResetColors = $('btn-reset-colors');
const speedInput     = $('speed');
const stepCard       = $('step-card');
const stepCurrentEl  = $('step-current');
const stepTotalEl    = $('step-total');
const stepMoveEl     = $('step-move');
const movesListEl    = $('moves-list');

speedInput.addEventListener('input', e => { animDurationMs = 1000 - Number(e.target.value); });
animDurationMs = 1000 - Number(speedInput.value);

function toast(message, durationMs = 1800) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { el.hidden = true; }, durationMs);
}

function setBusy(busy) {
  isBusy = busy;
  [btnScramble, btnReset, btnSolve, btnStepMode, btnPrev, btnNext].forEach(btn => btn.disabled = busy);
}

async function ensureSolverReady() {
  if (!solverReady) { toast('Inizializzazione solver…'); await initSolver(); }
}

// ─── Paint ────────────────────────────────────────────────────────────────────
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

btnResetColors.addEventListener('click', () => {
  if (isBusy) return;
  buildCube();
  toast('Colori resettati');
});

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

// ─── Step mode ────────────────────────────────────────────────────────────────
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

function hideSteps() {
  stepCard.hidden = true;
  stepMoves       = [];
  stepIndex       = 0;
}

function updateStepUI(currentStep, move) {
  stepCurrentEl.textContent = currentStep;
  stepMoveEl.textContent    = move ? move.token : '—';
  [...movesListEl.children].forEach((el, i) => {
    el.classList.toggle('active', i === currentStep - 1);
    el.classList.toggle('done',   i <  currentStep - 1);
  });
  movesListEl.children[currentStep - 1]?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

// ─── Pulsanti principali ──────────────────────────────────────────────────────
btnScramble.addEventListener('click', async () => {
  if (isBusy) return;
  setBusy(true); hideSteps();
  console.clear();
  console.log('SCRAMBLE INIZIATO', 'font-size: 16px; font-weight: bold; color: #ff5800');
  logCubeState('Stato iniziale (cubo risolto)');
  const scrambleMoves = randomScramble(22);
  await playMoves(scrambleMoves);
  console.log('%cSCRAMBLE COMPLETATO', 'font-size: 14px; font-weight: bold; color: #ff5800');
  logCubeState('Stato dopo scramble');
  setBusy(false);
});

btnReset.addEventListener('click', () => {
  if (isBusy) return;
  hideSteps(); buildCube();
  console.clear();
  console.log('%cRESET CUBO', 'font-size: 14px; font-weight: bold; color: #c9a96e');
  logCubeState('Cubo risolto');
});

btnSolve.addEventListener('click', async () => {
  if (isBusy) return;
  setBusy(true);
  try {
    console.log('%cAVVIO RISOLUZIONE AUTO', 'font-size: 14px; font-weight: bold; color: #b71234');
    logCubeState('Stato prima della risoluzione');
    await ensureSolverReady();
    const moves = solveCurrentState();
    if (!moves.length) { toast('Già risolto!'); setBusy(false); console.log('%cIl cubo era già risolto!', 'color: #009b48; font-weight: bold'); return; }
    console.log(`%cSoluzione trovata in ${moves.length} mosse`, 'font-weight: bold; color: #009b48');
    console.log(moves.map(m => m.token).join(' '));
    showSteps(moves);
    await playMoves(moves, (i, m) => updateStepUI(i + 1, m));
    console.log('%cCUBO RISOLTO!', 'font-size: 14px; font-weight: bold; color: #009b48');
    logCubeState('Stato finale (risolto)');
    toast('Risolto');
  } catch (e) {
    console.error(e);
    toast('Errore solver: ' + (e.message || e), 4000);
  }
  setBusy(false);
});

btnStepMode.addEventListener('click', async () => {
  if (isBusy) return;
  setBusy(true);
  try {
    console.log('%cMODALITÀ PASSO-PASSO', 'font-size: 14px; font-weight: bold; color: #0045ad');
    logCubeState('Stato prima della risoluzione (passo-passo)');
    await ensureSolverReady();
    const moves = solveCurrentState();
    if (!moves.length) { toast('Già risolto!'); setBusy(false); console.log('%cIl cubo era già risolto!', 'color: #009b48; font-weight: bold'); return; }
    console.log(`%cSoluzione trovata in ${moves.length} mosse:`, 'font-weight: bold; color: #009b48');
    console.log(moves.map(m => m.token).join(' '));
    showSteps(moves);
    updateStepUI(0, null);
  } catch (e) {
    console.error(e);
    toast('Errore solver: ' + (e.message || e), 4000);
  }
  setBusy(false);
});

btnNext.addEventListener('click', async () => {
  if (isBusy || stepIndex >= stepMoves.length) return;
  setBusy(true);
  const move = stepMoves[stepIndex];
  console.log(`%cPASSO ${stepIndex + 1} / ${stepMoves.length}: ${move.token}`, 'font-weight: bold; color: #009b48');
  updateStepUI(stepIndex + 1, move);
  await animateMove(move.face, move.turns);
  stepIndex++;
  if (stepIndex >= stepMoves.length) {
    console.log('%cCUBO RISOLTO (passo-passo completato)!', 'font-size: 14px; font-weight: bold; color: #009b48');
    logCubeState('Stato finale (risolto)');
    toast('Risolto ✓');
  }
  setBusy(false);
});

btnPrev.addEventListener('click', async () => {
  if (isBusy || stepIndex <= 0) return;
  setBusy(true);
  stepIndex--;
  const move = stepMoves[stepIndex];
  const reverseMove = move.turns === 2 ? "2" : move.turns === -1 ? "" : "'";
  console.log(`%cINDIETRO PASSO ${stepIndex + 1} / ${stepMoves.length}: ${move.token} (annulla con ${move.face}${reverseMove})`, 'font-weight: bold; color: #ff5800');
  await animateMove(move.face, move.turns === 2 ? 2 : -move.turns);
  updateStepUI(stepIndex, stepMoves[stepIndex] ?? null);
  setBusy(false);
});

// ─── Render loop ──────────────────────────────────────────────────────────────
function renderLoop() {
  controls.update();
  if (needsRender) {
    renderer.render(scene, camera);
    needsRender = false;
  }
  requestAnimationFrame(renderLoop);
}
renderLoop();

// pre-inizializza il solver in background
initSolver();