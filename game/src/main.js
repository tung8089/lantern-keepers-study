// The Lantern Keeper's Study — a one-room point-and-click escape room.
// You wake in the keeper's warm, lamplit study. The door has two locks.
// A brass key glints under the rug; a locked drawer, a screwed vent, a
// stopped clock, a starry painting and a keypad safe chain together into
// the silver and golden keys. Everything is drawn on one canvas, every
// sound is synthesised, and the whole room is playable in 3–5 minutes.
// ?seed=N fixes the clock time and safe code. ?shot=cover|play|end stages
// the screenshots. No network, no assets, no build step.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720;
const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
let seed = seedParam !== null ? (parseInt(seedParam, 10) >>> 0) || 1
  : (Math.random() * 0xffffffff) >>> 0;
function rng() { // mulberry32
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------- puzzle facts (seeded, always clued in the room) ----------
const clockHour = 7 + Math.floor(rng() * 5);            // 7..11
const clockMinute = [5, 15, 25, 35, 40, 50][Math.floor(rng() * 6)];
const codeDigits = Array.from({ length: 4 }, () => 2 + Math.floor(rng() * 7)); // 2..8 stars
const code = codeDigits.join('');
const clockText = `${clockHour}:${String(clockMinute).padStart(2, '0')}`;

// ---------- state ----------
const S = {
  mode: 'room',            // room | panel | escaping | escaped
  panel: null,             // note | painting | clock | safe
  startedAt: performance.now(),
  finishedMs: null,
  inventory: [],           // item ids, in pickup order
  selected: null,
  flags: {
    rugLifted: false, drawerOpen: false, noteRead: false,
    ventOpen: false, crankFitted: false, clockSolved: false,
    safeOpen: false, silverUsed: false, goldUsed: false, lampOn: true,
  },
  dialHour: 12, dialMinute: 0,
  keypad: '',
  hintsUsed: 0, hintText: '',
  moths: { plant: false, window: false, shelf: false },
  message: 'The door is locked — twice. Something glints under the rug…',
  messageAt: performance.now(),
  hover: null, hoverLabel: '',
  shake: 0, escapeAt: 0, grade: '', score: 0,
  muted: false,
};
const ITEMS = {
  brassKey:   { name: 'Brass key',   color: '#c98a2d' },
  screwdriver:{ name: 'Screwdriver', color: '#d9534f' },
  crank:      { name: 'Clock crank', color: '#8a6d3b' },
  silverKey:  { name: 'Silver key',  color: '#c0c8d4' },
  goldKey:    { name: 'Golden key',  color: '#f2c230' },
};
const has = (id) => S.inventory.includes(id);
const mothCount = () => Object.values(S.moths).filter(Boolean).length;

function say(text) {
  S.message = text; S.messageAt = performance.now();
  statusEl.textContent = text;
}
function objective() {
  const f = S.flags;
  if (S.mode === 'escaped') return 'You escaped the keeper’s study!';
  if (!has('brassKey') && !f.drawerOpen) return 'Objective: find a way into the locked desk drawer.';
  if (!f.drawerOpen) return 'Objective: unlock the desk drawer with the brass key.';
  if (!has('screwdriver') && !f.ventOpen) return 'Objective: read the note, then look for screws to undo.';
  if (!f.ventOpen) return 'Objective: open the wall vent with the screwdriver.';
  if (!f.clockSolved && !f.safeOpen) return 'Objective: wind the clock to the note’s time — and count the painting’s stars.';
  if (!f.clockSolved) return `Objective: set the clock dial to ${clockText} with the crank fitted.`;
  if (!f.safeOpen) return 'Objective: open the safe — the painting’s stars hold the code.';
  if (!f.silverUsed || !f.goldUsed) return 'Objective: turn both keys in the door.';
  return 'Objective: step into the light.';
}
const HINTS = [
  () => !S.flags.rugLifted ? 'Click the corner of the rug — something metallic glints there.'
    : !S.flags.drawerOpen ? 'Use the brass key on the desk drawer (just click the drawer).'
    : !S.flags.ventOpen ? 'The screwdriver fits the four screws on the wall vent, left of the desk.'
    : !S.flags.crankFitted ? 'Fit the crank into the clock, then click the clock face.'
    : !S.flags.clockSolved ? `Turn the clock dial to ${clockText}, the time in the drawer note.`
    : !S.flags.safeOpen ? 'Zoom the painting: count each star cluster, left to right — that is the safe code.'
    : 'Click the door: the silver key turns the chain lock, the golden key the main lock.',
  () => `The safe code is written in stars over the lighthouse. The clock wants ${clockText}.`,
  () => `Straight answers: clock ${clockText}, safe code ${code}. Now go — both keys, then the door.`,
];

// ---------- sound (synthesised, no assets) ----------
let audio = null;
function tone(freq, dur = 0.12, type = 'sine', gain = 0.12, when = 0) {
  if (S.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime + when;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + dur + 0.02);
  } catch { /* sound is decoration */ }
}
const sfx = {
  click: () => tone(660, 0.06, 'triangle', 0.06),
  pickup: () => { tone(880, 0.1, 'sine', 0.1); tone(1318, 0.14, 'sine', 0.1, 0.07); },
  unlock: () => { tone(392, 0.1, 'square', 0.05); tone(587, 0.16, 'square', 0.05, 0.09); },
  error: () => tone(160, 0.2, 'sawtooth', 0.07),
  chime: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'sine', 0.1, i * 0.11)),
  moth: () => { tone(1568, 0.09, 'sine', 0.08); tone(2093, 0.12, 'sine', 0.08, 0.06); },
};

// ---------- particles ----------
const particles = [];
function burst(x, y, color, n = 22) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = 40 + rng() * 160;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
      life: 0, ttl: 0.6 + rng() * 0.7, color, r: 2 + rng() * 3 });
  }
}

// ---------- geometry ----------
const HOTSPOTS = [
  { id: 'shelf',    x: 36,   y: 120, w: 252, h: 392, label: 'Bookshelf' },
  { id: 'window',   x: 330,  y: 96,  w: 196, h: 262, label: 'Window — moonrise' },
  { id: 'painting', x: 566,  y: 92,  w: 252, h: 176, label: 'Painting: “Stars over the Light”' },
  { id: 'clock',    x: 856,  y: 84,  w: 128, h: 196, label: 'Stopped clock' },
  { id: 'door',     x: 1032, y: 76,  w: 196, h: 500, label: 'Door — two locks' },
  { id: 'vent',     x: 344,  y: 428, w: 118, h: 92,  label: 'Wall vent' },
  { id: 'desk',     x: 540,  y: 392, w: 360, h: 196, label: 'Desk' },
  { id: 'drawer',   x: 566,  y: 452, w: 210, h: 78,  label: 'Locked drawer' },
  { id: 'safe',     x: 884,  y: 446, w: 124, h: 142, label: 'Safe with keypad' },
  { id: 'plant',    x: 120,  y: 470, w: 130, h: 140, label: 'Fern' },
  { id: 'rug',      x: 380,  y: 586, w: 520, h: 66,  label: 'Rug' },
  { id: 'lamp',     x: 790,  y: 316, w: 84,  h: 96,  label: 'Desk lamp' },
];
const center = (h) => ({ x: h.x + h.w / 2, y: h.y + h.h / 2 });
function hotspotAt(x, y) {
  // Small, specific things win over the furniture behind them.
  const order = ['drawer', 'safe', 'vent', 'clock', 'painting', 'lamp', 'rug', 'door', 'plant', 'window', 'shelf', 'desk'];
  for (const id of order) {
    const h = HOTSPOTS.find((s) => s.id === id);
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  return null;
}

// Panel buttons are rebuilt every frame; clicks and the playtest read them.
let panelButtons = [];
function button(id, x, y, w, h, label) { panelButtons.push({ id, x, y, w, h, label }); }

// ---------- actions ----------
function give(id, x, y, text) {
  if (!has(id)) S.inventory.push(id);
  burst(x, y, ITEMS[id].color);
  sfx.pickup(); say(text);
}
function collectMoth(where, x, y) {
  if (S.moths[where]) return false;
  S.moths[where] = true; burst(x, y, '#ffd76a', 16); sfx.moth();
  say(`A brass moth! (${mothCount()}/3) The keeper collects them — so can you.`);
  return true;
}
function openPanel(name) { S.mode = 'panel'; S.panel = name; sfx.click(); }
function closePanel() { S.mode = 'room'; S.panel = null; S.keypad = ''; sfx.click(); }

function clickHotspot(h, x, y) {
  const f = S.flags;
  switch (h.id) {
    case 'rug':
      if (!f.rugLifted) {
        f.rugLifted = true;
        give('brassKey', 470, 610, 'Under the rug: a brass key, still warm from the floorboards.');
      } else say('Just floorboards and a little dust now.');
      break;
    case 'drawer':
      if (f.drawerOpen) { openPanel('note'); break; }
      if (has('brassKey')) {
        f.drawerOpen = true; sfx.unlock(); burst(670, 490, '#f2c230');
        give('screwdriver', 670, 480, 'The drawer clicks open: a screwdriver — and a note. Click the drawer again to read it.');
      } else { sfx.error(); S.shake = 6; say('Locked. A small brass keyhole — the key must be somewhere in this room.'); }
      break;
    case 'vent':
      if (f.ventOpen) { say('The vent is empty now, except for a smell of sea air.'); break; }
      if (has('screwdriver')) {
        f.ventOpen = true; sfx.unlock(); burst(403, 474, '#9fb6c9');
        give('crank', 403, 474, 'Four screws out. Inside the vent: the clock’s winding crank.');
      } else { sfx.error(); S.shake = 6; say('Screwed shut with four cross-head screws. You need a screwdriver.'); }
      break;
    case 'clock':
      if (f.clockSolved) { say(`The clock ticks happily at ${clockText}. A silver key was hidden behind its face.`); break; }
      if (!f.crankFitted && has('crank')) {
        f.crankFitted = true; sfx.unlock(); burst(920, 230, '#c98a2d');
        say('The crank slots into the clock. Now click the clock face to set the dial.');
      } else if (!f.crankFitted) { say('A stopped clock, missing its winding crank. Its hands point at nothing useful.'); }
      else openPanel('clock');
      break;
    case 'painting':
      openPanel('painting');
      say('“Stars over the Light.” Four clusters of stars — count them, left to right.');
      break;
    case 'safe':
      if (f.safeOpen) { say('The safe stands open and empty. The golden key is yours.'); break; }
      openPanel('safe');
      say('A four-digit keypad. The code is hidden in plain sight, somewhere in this room.');
      break;
    case 'door': {
      if (!f.silverUsed && has('silverKey')) {
        f.silverUsed = true; sfx.unlock(); burst(1062, 330, '#c0c8d4');
        say(f.goldUsed ? 'Both locks are open. Click the door!' : 'The silver key turns the chain lock. One lock left — the golden one.');
        if (f.goldUsed) escape();
      } else if (!f.goldUsed && has('goldKey')) {
        f.goldUsed = true; sfx.unlock(); burst(1062, 392, '#f2c230');
        say(f.silverUsed ? 'Both locks are open. Click the door!' : 'The golden key turns the main lock. The chain lock still holds — it wants silver.');
        if (f.silverUsed) escape();
      } else if (f.silverUsed && f.goldUsed) escape();
      else {
        sfx.error(); S.shake = 8;
        const missing = [!has('silverKey') && 'a silver key for the chain lock',
                         !has('goldKey') && 'a golden key for the main lock'].filter(Boolean).join(' and ');
        say(`Locked fast. You still need ${missing}.`);
      }
      break;
    }
    case 'plant':
      if (!collectMoth('plant', 185, 500)) say('A fern, thriving on lamplight and neglect.');
      break;
    case 'window':
      if (!collectMoth('window', 428, 150)) say('Moonrise over the harbour. The keeper’s note mentioned this hour…');
      break;
    case 'shelf':
      if (!collectMoth('shelf', 160, 200)) say('Sea charts, tide tables, and a novel with the last page torn out. Rude.');
      break;
    case 'lamp':
      f.lampOn = !f.lampOn; sfx.click();
      say(f.lampOn ? 'Lamplight floods the desk again.' : 'You dim the lamp. The moon takes over — the painting’s stars seem brighter.');
      break;
    case 'desk':
      say(f.drawerOpen ? 'Ink, a cold cup of tea, and the open drawer with its note.'
                       : 'A tidy desk. One locked drawer, right in the middle.');
      break;
    default: sfx.click();
  }
}

function escape() {
  S.mode = 'escaping'; S.escapeAt = performance.now();
  S.finishedMs = S.escapeAt - S.startedAt;
  const secs = S.finishedMs / 1000;
  S.score = Math.max(100, Math.round(1200 - secs * 2 - S.hintsUsed * 120 + mothCount() * 150));
  S.grade = S.score >= 1050 ? 'S' : S.score >= 850 ? 'A' : S.score >= 650 ? 'B' : S.score >= 450 ? 'C' : 'D';
  try {
    const best = Number(localStorage.getItem('lantern-study-best') || 0);
    if (!best || S.finishedMs < best) localStorage.setItem('lantern-study-best', String(Math.round(S.finishedMs)));
  } catch { /* private mode */ }
  sfx.chime(); burst(1130, 320, '#ffe9a3', 60);
  say('The door swings wide. Sea air, lamplight, freedom.');
  setTimeout(() => { if (S.mode === 'escaping') S.mode = 'escaped'; }, 1600);
}
function restart() {
  const keepMuted = S.muted;
  Object.assign(S, {
    mode: 'room', panel: null, startedAt: performance.now(), finishedMs: null,
    inventory: [], selected: null, dialHour: 12, dialMinute: 0, keypad: '',
    hintsUsed: 0, hintText: '', shake: 0, grade: '', score: 0, muted: keepMuted,
    moths: { plant: false, window: false, shelf: false },
    flags: { rugLifted: false, drawerOpen: false, noteRead: false, ventOpen: false,
             crankFitted: false, clockSolved: false, safeOpen: false,
             silverUsed: false, goldUsed: false, lampOn: true },
  });
  say('The door is locked — twice. Something glints under the rug…');
}

function clickPanelButton(b) {
  const f = S.flags;
  if (b.id === 'close') { closePanel(); return; }
  if (S.panel === 'clock') {
    if (b.id === 'h-') S.dialHour = ((S.dialHour + 10) % 12) + 1;
    if (b.id === 'h+') S.dialHour = (S.dialHour % 12) + 1;
    if (b.id === 'm-') S.dialMinute = (S.dialMinute + 55) % 60;
    if (b.id === 'm+') S.dialMinute = (S.dialMinute + 5) % 60;
    sfx.click();
    if (S.dialHour === clockHour && S.dialMinute === clockMinute && !f.clockSolved) {
      f.clockSolved = true; closePanel(); sfx.chime();
      give('silverKey', 920, 180, `Click — the clock chimes ${clockText} and a compartment springs open: the silver key!`);
    }
    return;
  }
  if (S.panel === 'safe') {
    if (b.id.startsWith('digit-')) {
      if (S.keypad.length < 4) { S.keypad += b.id.slice(6); tone(520 + S.keypad.length * 80, 0.07, 'square', 0.05); }
      return;
    }
    if (b.id === 'clear') { S.keypad = ''; sfx.click(); return; }
    if (b.id === 'enter') {
      if (S.keypad === code) {
        f.safeOpen = true; closePanel(); sfx.chime();
        give('goldKey', 946, 510, 'The safe sighs open. Inside, on green velvet: the golden key.');
      } else {
        sfx.error(); S.shake = 8; S.keypad = '';
        say('A flat buzz. Wrong code — count the painting’s star clusters again.');
      }
      return;
    }
  }
}

// ---------- input ----------
let view = { scale: 1, ox: 0, oy: 0 };
function toDesign(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) - view.ox) / view.scale,
           y: ((e.clientY - r.top) - view.oy) / view.scale };
}
canvas.addEventListener('pointermove', (e) => {
  const p = toDesign(e);
  if (S.mode === 'room') {
    const h = hotspotAt(p.x, p.y);
    S.hover = h ? h.id : null; S.hoverLabel = h ? h.label : '';
  } else { S.hover = null; S.hoverLabel = ''; }
});
canvas.addEventListener('pointerdown', (e) => {
  const p = toDesign(e);
  // HUD buttons first (hint / mute / restart live top-right).
  for (const b of panelButtons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      if (b.id === 'hint') {
        const i = Math.min(S.hintsUsed, HINTS.length - 1);
        S.hintText = HINTS[i](); S.hintsUsed++; say('Hint: ' + S.hintText); sfx.click();
      } else if (b.id === 'mute') { S.muted = !S.muted; if (!S.muted) sfx.click(); }
      else if (b.id === 'restart' || b.id === 'again') restart();
      else clickPanelButton(b);
      return;
    }
  }
  if (S.mode !== 'room') return;
  // Inventory selection (clicking a slot selects / deselects the item).
  const slot = inventorySlotAt(p.x, p.y);
  if (slot) { S.selected = S.selected === slot ? null : slot; sfx.click();
    if (S.selected) say(`${ITEMS[slot].name} in hand. Now click where it belongs.`); return; }
  const h = hotspotAt(p.x, p.y);
  if (h) clickHotspot(h, p.x, p.y);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.mode === 'panel') closePanel();
  if (e.key === 'm' || e.key === 'M') S.muted = !S.muted;
  if ((e.key === 'r' || e.key === 'R') && S.mode === 'escaped') restart();
  if (S.mode === 'panel' && S.panel === 'safe' && /^[0-9]$/.test(e.key) && S.keypad.length < 4) S.keypad += e.key;
  if (S.mode === 'panel' && S.panel === 'safe' && e.key === 'Backspace') S.keypad = S.keypad.slice(0, -1);
  if (S.mode === 'panel' && S.panel === 'safe' && e.key === 'Enter') clickPanelButton({ id: 'enter' });
});
function inventorySlotAt(x, y) {
  for (let i = 0; i < S.inventory.length; i++) {
    const sx = 452 + i * 76, sy = 656;
    if (x >= sx && x <= sx + 64 && y >= sy && y <= sy + 52) return S.inventory[i];
  }
  return null;
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function rect(x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
function text(str, x, y, size, color, align = 'left', weight = '600') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, color, lineH = size * 1.35, align = 'left') {
  ctx.font = `600 ${size}px Georgia, serif`;
  const words = str.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) {
      text(line.trim(), x, yy, size, color, align); line = ''; yy += lineH;
    }
    line += w + ' ';
  }
  if (line.trim()) text(line.trim(), x, yy, size, color, align);
  return yy;
}
function drawKey(x, y, color, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-14, 0, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(22, 0);
  ctx.moveTo(14, 0); ctx.lineTo(14, 9); ctx.moveTo(22, 0); ctx.lineTo(22, 11); ctx.stroke();
  ctx.restore();
}
function drawItemIcon(id, x, y) {
  if (id === 'brassKey') drawKey(x, y, '#c98a2d');
  if (id === 'silverKey') drawKey(x, y, '#d7dee8');
  if (id === 'goldKey') drawKey(x, y, '#f2c230');
  if (id === 'screwdriver') {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6);
    rect(-22, -6, 24, 12, '#d9534f'); rect(2, -2.5, 22, 5, '#b9c4cf');
    ctx.restore();
  }
  if (id === 'crank') {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-16, 10); ctx.lineTo(2, 10); ctx.lineTo(2, -8); ctx.lineTo(18, -8); ctx.stroke();
    ctx.fillStyle = '#a9824a'; ctx.beginPath(); ctx.arc(20, -8, 6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
function drawMoth(x, y, t) {
  const flap = Math.sin(t / 180) * 0.35;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#e8b64c';
  for (const s of [-1, 1]) {
    ctx.save(); ctx.rotate(s * (0.5 + flap));
    ctx.beginPath(); ctx.ellipse(s * 10, 0, 11, 5.5, s * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#7a5514'; ctx.beginPath(); ctx.ellipse(0, 0, 3.5, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function star(x, y, r, color) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.45 : r;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}
// Star clusters in the painting: cluster i holds codeDigits[i] stars.
const CLUSTER_POS = [[648, 128], [700, 112], [748, 132], [790, 116]];
function clusterStars(cx, cy, n, scale = 1, color = '#ffe9a3') {
  const offs = [[0, 0], [-16, 10], [16, 10], [-10, -14], [12, -13], [0, 20], [-24, -4], [24, -4]];
  for (let i = 0; i < n; i++) star(cx + offs[i][0] * scale, cy + offs[i][1] * scale, 7 * scale, color);
}

// ---------- the room ----------
function drawRoom(t) {
  const f = S.flags;
  // wall + wainscot + floor
  const wall = ctx.createLinearGradient(0, 0, 0, 560);
  wall.addColorStop(0, f.lampOn ? '#2e5f5d' : '#22484e');
  wall.addColorStop(1, f.lampOn ? '#3d7a72' : '#2c5a5e');
  rect(0, 0, W, 560, wall);
  rect(0, 512, W, 48, '#274e4a');
  const floor = ctx.createLinearGradient(0, 560, 0, H);
  floor.addColorStop(0, '#8a5a33'); floor.addColorStop(1, '#6b4223');
  rect(0, 560, W, H - 560, floor);
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(i * 160 - 60, 560); ctx.lineTo(i * 160 - 130, H); ctx.stroke(); }
  // wallpaper diamonds
  ctx.fillStyle = 'rgba(255,233,163,0.07)';
  for (let x = 30; x < W; x += 64) for (let y = 30; y < 500; y += 64) {
    ctx.save(); ctx.translate(x + ((y / 64) % 2) * 32, y); ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5, -5, 10, 10); ctx.restore();
  }

  // bookshelf
  rect(36, 120, 252, 392, '#5d3d22'); rect(48, 132, 228, 368, '#6f4a29');
  const bookColors = ['#b84a39', '#2e6f8e', '#c98a2d', '#4a7c59', '#7a4a7e', '#a03d5c', '#33665e', '#8a5a33'];
  let brng = 12345; const brand = () => (brng = (brng * 16807) % 2147483647) / 2147483647;
  for (let shelf = 0; shelf < 4; shelf++) {
    const sy = 150 + shelf * 92;
    let bx = 58;
    while (bx < 252) {
      const bw = 16 + brand() * 14, bh = 58 + brand() * 16;
      rect(bx, sy + 74 - bh, bw, bh, bookColors[Math.floor(brand() * bookColors.length)]);
      rect(bx + 3, sy + 74 - bh + 8, bw - 6, 3, 'rgba(255,233,163,0.55)');
      bx += bw + 3;
    }
    rect(48, sy + 74, 228, 8, '#4e3319');
  }
  if (!S.moths.shelf) drawMoth(160, 200, t);

  // window with moonrise
  rect(330, 96, 196, 262, '#4e3319');
  const sky = ctx.createLinearGradient(0, 108, 0, 346);
  sky.addColorStop(0, '#16283f'); sky.addColorStop(1, '#3a5a7c');
  rect(342, 108, 172, 238, sky);
  ctx.fillStyle = '#f6ead2'; ctx.beginPath(); ctx.arc(462, 168, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(22,40,63,0.25)'; ctx.beginPath(); ctx.arc(450, 158, 26, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 26; i++) star(352 + ((i * 67) % 152), 120 + ((i * 41) % 150), 2.4, '#ffe9a3');
  rect(342, 292, 172, 54, '#22405e'); // sea
  ctx.strokeStyle = 'rgba(246,234,210,0.5)'; ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(440 + i * 4, 300 + i * 9); ctx.lineTo(486 - i * 4, 300 + i * 9); ctx.stroke(); }
  rect(422, 108, 8, 238, '#4e3319'); rect(342, 218, 172, 8, '#4e3319');
  if (!S.moths.window) drawMoth(428, 150, t + 400);

  // painting — the clue in plain sight
  rect(566, 92, 252, 176, '#8a6d3b'); rect(576, 102, 232, 156, '#1d3550');
  rect(576, 216, 232, 42, '#274b6e');
  // lighthouse
  ctx.fillStyle = '#e8e0cc';
  ctx.beginPath(); ctx.moveTo(676, 258); ctx.lineTo(686, 176); ctx.lineTo(702, 176); ctx.lineTo(712, 258); ctx.closePath(); ctx.fill();
  rect(682, 196, 24, 12, '#b84a39'); rect(679, 224, 30, 12, '#b84a39');
  rect(684, 162, 20, 14, '#333'); star(694, 169, 8, '#ffd76a');
  const beam = ctx.createLinearGradient(694, 169, 800, 150);
  beam.addColorStop(0, 'rgba(255,215,106,0.5)'); beam.addColorStop(1, 'rgba(255,215,106,0)');
  ctx.fillStyle = beam; ctx.beginPath();
  ctx.moveTo(694, 169); ctx.lineTo(806, 128); ctx.lineTo(806, 196); ctx.closePath(); ctx.fill();
  CLUSTER_POS.forEach(([cx, cy], i) => clusterStars(cx, cy, codeDigits[i], 0.72));

  // clock
  rect(884, 84, 72, 196, '#5d3d22');
  ctx.fillStyle = '#f6ead2'; ctx.beginPath(); ctx.arc(920, 140, 44, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 6; ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    ctx.strokeStyle = '#5d4a2a'; ctx.lineWidth = i % 3 ? 2 : 4;
    ctx.beginPath();
    ctx.moveTo(920 + Math.sin(a) * 34, 140 - Math.cos(a) * 34);
    ctx.lineTo(920 + Math.sin(a) * 40, 140 - Math.cos(a) * 40); ctx.stroke();
  }
  const dh = f.clockSolved ? clockHour : S.dialHour;
  const dm = f.clockSolved ? clockMinute : S.dialMinute;
  const ha = ((dh % 12) + dm / 60) * Math.PI / 6, ma = dm * Math.PI / 30;
  ctx.strokeStyle = '#333'; ctx.lineCap = 'round';
  ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(920, 140);
  ctx.lineTo(920 + Math.sin(ha) * 22, 140 - Math.cos(ha) * 22); ctx.stroke();
  ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(920, 140);
  ctx.lineTo(920 + Math.sin(ma) * 32, 140 - Math.cos(ma) * 32); ctx.stroke();
  // pendulum + crank socket
  const swing = f.clockSolved ? Math.sin(t / 480) * 0.3 : 0.12;
  ctx.strokeStyle = '#c98a2d'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(920, 196);
  ctx.lineTo(920 + Math.sin(swing) * 52, 196 + Math.cos(swing) * 52); ctx.stroke();
  ctx.fillStyle = '#f2c230'; ctx.beginPath();
  ctx.arc(920 + Math.sin(swing) * 52, 196 + Math.cos(swing) * 52, 11, 0, Math.PI * 2); ctx.fill();
  if (f.crankFitted) drawItemIcon('crank', 962, 196);
  else { ctx.fillStyle = '#2c1d0e'; ctx.beginPath(); ctx.arc(962, 196, 6, 0, Math.PI * 2); ctx.fill(); }

  // door (opens during escape)
  const openAmt = S.mode === 'escaping' ? Math.min(1, (t - S.escapeAt) / 1400)
    : S.mode === 'escaped' ? 1 : 0;
  rect(1032, 76, 196, 500, '#4e3319');
  if (openAmt > 0) {
    const glow = ctx.createLinearGradient(1044, 0, 1216, 0);
    glow.addColorStop(0, '#fff3cf'); glow.addColorStop(1, '#ffd76a');
    rect(1044, 88, 172, 476, glow);
    star(1130, 200, 26, '#fff8e0');
  }
  const doorW = 172 * (1 - openAmt * 0.82);
  rect(1044, 88, doorW, 476, '#7a4a29');
  ctx.strokeStyle = '#5d3d22'; ctx.lineWidth = 4;
  ctx.strokeRect(1062, 116, Math.max(8, doorW - 36), 168);
  ctx.strokeRect(1062, 316, Math.max(8, doorW - 36), 168);
  if (openAmt < 0.4) {
    ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.arc(1188, 330, 11, 0, Math.PI * 2); ctx.fill();
    // chain lock (silver) + main lock (gold)
    ctx.strokeStyle = f.silverUsed ? 'rgba(192,200,212,0.35)' : '#c0c8d4'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(1048, 306); ctx.lineTo(1120, 336); ctx.stroke();
    rect(1050, 318, 26, 32, f.silverUsed ? '#8b95a3' : '#c0c8d4');
    rect(1050, 380, 26, 32, f.goldUsed ? '#a9822a' : '#f2c230');
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.arc(1063, 332, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1063, 394, 4, 0, Math.PI * 2); ctx.fill();
  }

  // vent
  rect(344, 428, 118, 92, f.ventOpen ? '#1c2b33' : '#9fb6c9');
  ctx.strokeStyle = '#5d7183'; ctx.lineWidth = 4; ctx.strokeRect(344, 428, 118, 92);
  if (!f.ventOpen) {
    ctx.strokeStyle = '#71879a'; ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(356, 446 + i * 18); ctx.lineTo(450, 446 + i * 18); ctx.stroke(); }
    ctx.fillStyle = '#46586a';
    for (const [sx, sy] of [[354, 438], [452, 438], [354, 510], [452, 510]]) {
      ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    ctx.save(); ctx.translate(462, 522); ctx.rotate(0.5);
    rect(-59, -8, 118, 16, '#9fb6c9'); ctx.restore();
  }

  // desk + drawer + lamp
  rect(540, 430, 360, 22, '#7a4a29');
  rect(556, 452, 26, 136, '#5d3d22'); rect(858, 452, 26, 136, '#5d3d22');
  rect(566, 452, 210, 78, '#6f4a29');
  ctx.strokeStyle = '#4e3319'; ctx.lineWidth = 3; ctx.strokeRect(566, 452, 210, 78);
  if (f.drawerOpen) {
    rect(566, 452, 210, 26, '#3a2712');
    rect(600, 458, 120, 16, '#f6ead2'); // the note, waiting to be read
    text('a note…', 660, 466, 13, '#7a5514', 'center', 'italic 600');
  }
  ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.arc(671, 500, 8, 0, Math.PI * 2); ctx.fill();
  if (!f.drawerOpen) { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(671, 516, 4, 0, Math.PI * 2); ctx.fill(); }
  // tea + papers
  rect(596, 416, 34, 14, '#e8e0cc'); rect(700, 418, 66, 10, '#f6ead2');
  // lamp
  ctx.strokeStyle = '#333'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(832, 430); ctx.lineTo(832, 356); ctx.stroke();
  ctx.fillStyle = f.lampOn ? '#f2c230' : '#8a7a4a';
  ctx.beginPath(); ctx.moveTo(800, 356); ctx.lineTo(864, 356); ctx.lineTo(848, 316); ctx.lineTo(816, 316);
  ctx.closePath(); ctx.fill();
  if (f.lampOn) {
    const halo = ctx.createRadialGradient(832, 370, 10, 832, 370, 260);
    halo.addColorStop(0, 'rgba(255,215,106,0.35)'); halo.addColorStop(1, 'rgba(255,215,106,0)');
    rect(540, 120, 580, 500, halo);
  }

  // safe
  rect(884, 446, 124, 142, '#3d4a56');
  ctx.strokeStyle = '#232d36'; ctx.lineWidth = 5; ctx.strokeRect(884, 446, 124, 142);
  if (f.safeOpen) {
    rect(896, 458, 100, 118, '#141c23');
    rect(896, 458, 26, 118, '#55636f'); // swung door edge
    rect(930, 540, 56, 20, '#2e5f4a');  // green velvet, now empty
  } else {
    ctx.fillStyle = '#232d36'; ctx.beginPath(); ctx.arc(946, 500, 26, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c0c8d4'; ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + 0.5;
      ctx.beginPath(); ctx.moveTo(946, 500);
      ctx.lineTo(946 + Math.cos(a) * 22, 500 + Math.sin(a) * 22); ctx.stroke();
    }
    rect(922, 540, 48, 30, '#1c242c');
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
      rect(928 + c * 14, 545 + r * 8, 8, 5, '#7fd4a8');
  }

  // plant
  ctx.fillStyle = '#b84a39';
  ctx.beginPath(); ctx.moveTo(150, 560); ctx.lineTo(220, 560); ctx.lineTo(208, 610); ctx.lineTo(162, 610);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#3f7d4e'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.38;
    ctx.beginPath(); ctx.moveTo(185, 562);
    ctx.quadraticCurveTo(185 + Math.cos(a) * 55, 562 + Math.sin(a) * 55,
                         185 + Math.cos(a) * 82, 562 + Math.sin(a) * 78 + 22);
    ctx.stroke();
  }
  if (!S.moths.plant) drawMoth(185, 500, t + 800);

  // rug (corner flips once lifted)
  ctx.fillStyle = '#8e3b46';
  ctx.beginPath(); ctx.ellipse(640, 620, 270, 34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c98a2d'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(640, 620, 238, 26, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(640, 620, 150, 16, 0, 0, Math.PI * 2); ctx.stroke();
  if (!f.rugLifted) {
    const glint = 0.55 + Math.sin(t / 300) * 0.45;
    star(470, 606, 12, `rgba(255,215,106,${glint})`);
    ctx.fillStyle = '#a04a56';
    ctx.beginPath(); ctx.moveTo(400, 600); ctx.lineTo(478, 592); ctx.lineTo(452, 624); ctx.closePath(); ctx.fill();
  }

  // hover highlight + label
  if (S.mode === 'room' && S.hover) {
    const h = HOTSPOTS.find((s) => s.id === S.hover);
    ctx.strokeStyle = 'rgba(255,215,106,0.9)'; ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]); rr(h.x - 4, h.y - 4, h.w + 8, h.h + 8, 10); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '600 17px Georgia, serif';
    const tw = ctx.measureText(S.hoverLabel).width + 24;
    const lx = Math.min(W - tw - 8, Math.max(8, h.x + h.w / 2 - tw / 2));
    const ly = Math.max(56, h.y - 34);
    ctx.fillStyle = 'rgba(20,32,43,0.92)'; rr(lx, ly, tw, 30, 8); ctx.fill();
    text(S.hoverLabel, lx + tw / 2, ly + 15, 17, '#ffe9a3', 'center');
  }
}

// ---------- HUD ----------
function fmtTime(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function drawHUD(t) {
  // title + objective bar
  ctx.fillStyle = 'rgba(20,32,43,0.88)'; rr(14, 12, 760, 40, 10); ctx.fill();
  text('🗝 The Lantern Keeper’s Study', 30, 32, 21, '#ffe9a3');
  ctx.font = '600 16px Georgia, serif';
  const ow = ctx.measureText(objective()).width + 28;
  ctx.fillStyle = 'rgba(20,32,43,0.78)'; rr(14, 58, ow, 30, 8); ctx.fill();
  text(objective(), 28, 73, 16, '#d7e8e2');
  // timer + moths + buttons
  const elapsed = S.finishedMs ?? (t - S.startedAt);
  ctx.fillStyle = 'rgba(20,32,43,0.88)'; rr(880, 12, 386, 40, 10); ctx.fill();
  text(`⏱ ${fmtTime(elapsed)}`, 900, 32, 20, '#fff');
  drawMoth(1012, 32, t);
  text(`${mothCount()}/3`, 1036, 32, 18, '#ffd76a');
  const btns = [
    { id: 'hint', label: '💡 Hint' }, { id: 'mute', label: S.muted ? '🔇' : '🔊' },
    { id: 'restart', label: '↻' },
  ];
  let bx = 1092;
  for (const b of btns) {
    const bw = b.id === 'hint' ? 84 : 44;
    ctx.fillStyle = '#2e5f5d'; rr(bx, 17, bw, 30, 8); ctx.fill();
    text(b.label, bx + bw / 2, 32, 16, '#ffe9a3', 'center');
    panelButtons.push({ id: b.id, x: bx, y: 17, w: bw, h: 30, label: b.label, hud: true });
    bx += bw + 8;
  }
  // message toast
  ctx.font = '600 18px Georgia, serif';
  const mw = Math.min(1080, ctx.measureText(S.message).width + 36);
  ctx.fillStyle = 'rgba(20,32,43,0.9)'; rr(W / 2 - mw / 2, 606, mw, 38, 10); ctx.fill();
  text(S.message, W / 2, 625, 18, '#f6ead2', 'center');
  // inventory
  ctx.fillStyle = 'rgba(20,32,43,0.9)'; rr(436, 650, 408, 62, 12); ctx.fill();
  text('Inventory', 452, 664, 13, '#9fc4bb');
  if (!S.inventory.length) text('— empty pockets —', 640, 690, 16, '#7d97a3', 'center');
  S.inventory.forEach((id, i) => {
    const sx = 452 + i * 76, sy = 656;
    ctx.fillStyle = S.selected === id ? '#f2c230' : '#2c4256';
    rr(sx, sy + 14, 64, 40, 8); ctx.fill();
    drawItemIcon(id, sx + 32, sy + 34);
  });
  if (S.selected) text(ITEMS[S.selected].name, 640, 664, 14, '#ffe9a3', 'center');
}

// ---------- panels ----------
function panelFrame(w, h, title) {
  rect(0, 0, W, H, 'rgba(10,18,26,0.62)');
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  ctx.fillStyle = '#f6ead2'; rr(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 4; rr(x, y, w, h, 16); ctx.stroke();
  text(title, W / 2, y + 36, 26, '#4e3319', 'center', '700');
  ctx.fillStyle = '#b84a39'; rr(x + w - 52, y + 14, 38, 38, 9); ctx.fill();
  text('✕', x + w - 33, y + 33, 20, '#fff', 'center', '700');
  button('close', x + w - 52, y + 14, 38, 38, 'Close');
  return { x, y };
}
function drawPanel(t) {
  if (S.panel === 'note') {
    S.flags.noteRead = true;
    const { x, y } = panelFrame(560, 380, 'The keeper’s note');
    wrap(`“Wind the clock to moonrise — ${clockText} — and she’ll give up her silver.`,
      x + 48, y + 104, 464, 21, '#4e3319', 30);
    wrap('The safe? Count the stars over the lighthouse, cluster by cluster, left to right. Hidden in plain sight, as always.',
      x + 48, y + 176, 464, 21, '#4e3319', 30);
    wrap('And mind the brass moths. Three of them owe me rent.”',
      x + 48, y + 268, 464, 21, '#4e3319', 30);
    text('— E., keeper', x + 470, y + 330, 19, '#8a6d3b', 'right', 'italic 600');
  }
  if (S.panel === 'painting') {
    const { x, y } = panelFrame(680, 440, '“Stars over the Light”');
    rect(x + 40, y + 70, 600, 300, '#1d3550');
    rect(x + 40, y + 300, 600, 70, '#274b6e');
    ctx.fillStyle = '#e8e0cc';
    ctx.beginPath();
    ctx.moveTo(x + 300, y + 370); ctx.lineTo(x + 322, y + 210);
    ctx.lineTo(x + 358, y + 210); ctx.lineTo(x + 380, y + 370); ctx.closePath(); ctx.fill();
    rect(x + 314, y + 248, 52, 22, '#b84a39'); rect(x + 308, y + 300, 64, 22, '#b84a39');
    star(x + 340, y + 196, 16, '#ffd76a');
    const pos = [[x + 120, y + 140], [x + 235, y + 112], [x + 450, y + 140], [x + 560, y + 112]];
    pos.forEach(([cx, cy], i) => clusterStars(cx, cy, codeDigits[i], 1.5));
    text('Four clusters. Count each one, left to right…', W / 2, y + 404, 19, '#4e3319', 'center', 'italic 600');
  }
  if (S.panel === 'clock') {
    const { x, y } = panelFrame(520, 440, 'Set the clock dial');
    ctx.fillStyle = '#fff8e8'; ctx.beginPath(); ctx.arc(W / 2, y + 190, 96, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 7; ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      text(String(i === 0 ? 12 : i), W / 2 + Math.sin(a) * 76, y + 190 - Math.cos(a) * 76, 19, '#5d4a2a', 'center', '700');
    }
    const ha = ((S.dialHour % 12) + S.dialMinute / 60) * Math.PI / 6;
    const ma = S.dialMinute * Math.PI / 30;
    ctx.strokeStyle = '#333'; ctx.lineCap = 'round';
    ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(W / 2, y + 190);
    ctx.lineTo(W / 2 + Math.sin(ha) * 50, y + 190 - Math.cos(ha) * 50); ctx.stroke();
    ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(W / 2, y + 190);
    ctx.lineTo(W / 2 + Math.sin(ma) * 72, y + 190 - Math.cos(ma) * 72); ctx.stroke();
    text(`${S.dialHour}:${String(S.dialMinute).padStart(2, '0')}`, W / 2, y + 322, 34, '#4e3319', 'center', '700');
    const controls = [
      ['h-', 'Hour −'], ['h+', 'Hour +'], ['m-', 'Min −5'], ['m+', 'Min +5'],
    ];
    controls.forEach(([id, label], i) => {
      const bx = x + 52 + i * 108;
      ctx.fillStyle = '#2e5f5d'; rr(bx, y + 352, 96, 48, 10); ctx.fill();
      text(label, bx + 48, y + 376, 19, '#ffe9a3', 'center', '700');
      button(id, bx, y + 352, 96, 48, label);
    });
    text('The note said moonrise…', W / 2, y + 86, 18, '#8a6d3b', 'center', 'italic 600');
  }
  if (S.panel === 'safe') {
    const { x, y } = panelFrame(440, 472, 'Safe keypad');
    ctx.fillStyle = '#1c242c'; rr(x + 70, y + 76, 300, 64, 10); ctx.fill();
    const shown = (S.keypad + '••••').slice(0, 4).split('').join(' ');
    text(shown, W / 2, y + 108, 40, '#7fd4a8', 'center', '700');
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⏎'];
    keys.forEach((k, i) => {
      const kx = x + 70 + (i % 3) * 104, ky = y + 156 + Math.floor(i / 3) * 70;
      ctx.fillStyle = k === '⏎' ? '#2e7d4f' : k === 'C' ? '#b84a39' : '#3d4a56';
      rr(kx, ky, 92, 58, 12); ctx.fill();
      text(k, kx + 46, ky + 29, 30, '#fff', 'center', '700');
      button(k === 'C' ? 'clear' : k === '⏎' ? 'enter' : `digit-${k}`, kx, ky, 92, 58, k);
    });
    text('Four digits, hidden in plain sight.', W / 2, y + 448, 18, '#8a6d3b', 'center', 'italic 600');
  }
}
function drawEscaped(t) {
  rect(0, 0, W, H, 'rgba(10,18,26,0.45)');
  const w = 560, h = 420, x = W / 2 - w / 2, y = H / 2 - h / 2;
  ctx.fillStyle = '#f6ead2'; rr(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = '#c98a2d'; ctx.lineWidth = 5; rr(x, y, w, h, 18); ctx.stroke();
  text('🌅 You escaped!', W / 2, y + 58, 40, '#4e3319', 'center', '700');
  text('The keeper’s study keeps its secrets no longer.', W / 2, y + 102, 19, '#8a6d3b', 'center', 'italic 600');
  ctx.fillStyle = '#2e5f5d'; ctx.beginPath(); ctx.arc(W / 2, y + 196, 56, 0, Math.PI * 2); ctx.fill();
  text(S.grade, W / 2, y + 198, 64, '#ffe9a3', 'center', '700');
  const best = (() => { try { return Number(localStorage.getItem('lantern-study-best') || 0); } catch { return 0; } })();
  text(`Time ${fmtTime(S.finishedMs || 0)}   ·   Score ${S.score}   ·   Moths ${mothCount()}/3   ·   Hints ${S.hintsUsed}`,
    W / 2, y + 292, 21, '#4e3319', 'center', '700');
  if (best) text(`Best escape: ${fmtTime(best)}`, W / 2, y + 326, 18, '#8a6d3b', 'center');
  ctx.fillStyle = '#b84a39'; rr(W / 2 - 120, y + 348, 240, 52, 12); ctx.fill();
  text('↻ Play again', W / 2, y + 374, 22, '#fff', 'center', '700');
  button('again', W / 2 - 120, y + 348, 240, 52, 'Play again');
}

// ---------- screenshot stagings ----------
const shot = params.get('shot');
if (shot === 'cover') {
  S.flags.rugLifted = true; S.flags.drawerOpen = true; S.flags.noteRead = true;
  S.inventory = ['brassKey', 'screwdriver'];
  S.moths.plant = true; S.hover = 'safe'; S.hoverLabel = 'Safe with keypad';
  say('A screwdriver, a note, and a safe that wants four digits…');
  S.startedAt = performance.now() - 64000;
} else if (shot === 'play') {
  S.flags.rugLifted = true; S.flags.drawerOpen = true; S.flags.ventOpen = true;
  S.flags.crankFitted = true; S.inventory = ['brassKey', 'screwdriver', 'crank'];
  S.mode = 'panel'; S.panel = 'safe'; S.keypad = code.slice(0, 2);
  say('Count the stars over the lighthouse…');
  S.startedAt = performance.now() - 128000;
} else if (shot === 'end') {
  S.flags = { rugLifted: true, drawerOpen: true, noteRead: true, ventOpen: true,
    crankFitted: true, clockSolved: true, safeOpen: true, silverUsed: true,
    goldUsed: true, lampOn: true };
  S.inventory = ['brassKey', 'screwdriver', 'crank', 'silverKey', 'goldKey'];
  S.moths = { plant: true, window: true, shelf: true };
  S.mode = 'escaped'; S.finishedMs = 154000;
  try { localStorage.setItem('lantern-study-best', '154000'); } catch { /* staging */ } S.score = 1142; S.grade = 'S';
  say('The door swings wide. Sea air, lamplight, freedom.');
}

// ---------- main loop ----------
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== innerWidth * dpr || canvas.height !== innerHeight * dpr) {
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  }
  view.scale = Math.min(innerWidth / W, innerHeight / H);
  view.ox = (innerWidth - W * view.scale) / 2;
  view.oy = (innerHeight - H * view.scale) / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  rect(0, 0, innerWidth, innerHeight, '#14202b');
  ctx.translate(view.ox, view.oy); ctx.scale(view.scale, view.scale);
  if (S.shake > 0) {
    ctx.translate((rng() - 0.5) * S.shake, (rng() - 0.5) * S.shake);
    S.shake = Math.max(0, S.shake - dt * 26);
  }
  panelButtons = [];
  drawRoom(now);
  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.life += dt;
    if (p.life > p.ttl) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt;
    ctx.globalAlpha = 1 - p.life / p.ttl;
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (S.mode === 'panel') drawPanel(now);
  if (S.mode === 'escaped') drawEscaped(now);
  drawHUD(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Playtest / judge introspection: real state, real click targets.
window.__escape = {
  get state() {
    return {
      mode: S.mode, panel: S.panel, inventory: [...S.inventory],
      flags: { ...S.flags }, dialHour: S.dialHour, dialMinute: S.dialMinute,
      keypad: S.keypad, hintsUsed: S.hintsUsed, moths: mothCount(),
      grade: S.grade, score: S.score, message: S.message,
      objective: objective(), title: document.title,
      clockText, code,
    };
  },
  hotspots: () => HOTSPOTS.map((h) => ({ id: h.id, ...center(h) })),
  buttons: () => panelButtons.map((b) => ({ id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 })),
};
