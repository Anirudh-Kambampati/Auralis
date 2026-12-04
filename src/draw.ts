// All art is original pixel art drawn in code. Coordinates are art pixels; one tile is 16x16.
import { canRotate, skyProgress, skyColor, tintAlpha, moonPhase, nightBrightness, weatherIntensity } from '../shared/game.js';
import { SIDE_VIEWS, BACK_VIEWS, LOOK_VIEWS } from './sideViews';
export const T = 16;
export const OUT = '#3a2633';
// A soft contact shadow for art that sits on something else — a wall piece on the wallpaper — so it reads on any
// colour under it without becoming a second outline.
const INK_SHADOW = 'rgba(43,37,48,0.10)';

type Ctx = CanvasRenderingContext2D;
export type Look = { skin: string; hair: string; shirt: string; style?: string; face?: string; outfit?: string; body?: string; accs?: string[]; size?: string; color?: Record<string, string> };

// How much bigger (or smaller) than the standard tile figure a person is drawn. Their feet stay where they stand,
// so a taller character simply reaches further up the room.
const SIZE_SCALE: Record<string, number> = { small: 0.75, regular: 1, tall: 1.5 };
export const avatarScale = (look: Look) => SIZE_SCALE[look.size ?? ''] ?? 1;
// Everything that changes how a character is drawn, custom tints included. Sprites are cached by this key, so the tints
// have to be part of it: a plain Object.values(look) turns the colour map into "[object Object]", and a recolour would
// quietly redraw from the sprite painted in the old colour.
export const lookKey = (look: Look) =>
  [look.skin, look.hair, look.shirt, look.style, look.face, look.outfit, look.body, (look.accs ?? []).join('+'), look.size,
    ...Object.keys(look.color ?? {}).sort().map((k) => `${k}=${look.color![k]}`)].join('|');
// Runs drawing code in sprite pixels, scaled about a point (ax, ay) that must not move.
function scaledAt(c: Ctx, k: number, ax: number, ay: number, paint: () => void) {
  if (k === 1) { paint(); return; }
  c.save();
  c.translate(ax, ay);
  c.scale(k, k);
  c.translate(-ax, -ay);
  paint();
  c.restore();
}

// Furniture palette: while furniture is drawn, the original candy colours become warmer, muted ones (teak and walnut,
// olive, mustard, terracotta, dusty blue, cream) with warm brown outlines. Characters, pets and icons keep theirs.
const MUTED: Record<string, string> = {
  [OUT]: '#33241f', '#2b2530': '#2e211c', '#3a3448': '#3b3436', '#5a5070': '#5b5052', '#7a7090': '#7d7068', '#a8a0b8': '#a89c90',
  '#fffaf3': '#f6eee0', '#fff4e6': '#f2e6d2', '#ffffff': '#fbf6ec', '#e8e3dc': '#e6dccb',
  '#f48a8a': '#d47a62', '#f4a6b8': '#d9a49a', '#f4a6c8': '#dcaaa8', '#f7a0a8': '#d89a8c', '#f06a8a': '#c86a5e', '#e06a5a': '#c0583e',
  '#8fd0a8': '#9fb47a', '#6cbf7a': '#7f9c55', '#4f9a6a': '#5e7a45', '#a8e6a0': '#b8c890',
  '#9db4ee': '#7f9cb2', '#7fb2e8': '#6f93ad', '#cfe1f7': '#c8d6dc', '#a8dcf5': '#a9c6d2', '#d4f0fb': '#d4e2e4', '#cfeaf5': '#cddfe2', '#9cc4f0': '#8fb0c2',
  '#ffd27a': '#e0b04c', '#ffd34d': '#e8b43c', '#fff3b0': '#f4e2a8', '#ffe0a8': '#f0d4a0',
  '#b89af0': '#a08cb0', '#7a6a8a': '#5c5560',
  '#f2b48a': '#dc8a55', '#e8956e': '#d07a4c', '#d97a55': '#c06a42', '#f28a3a': '#d8742c', '#e8a050': '#d08e40',
  '#e98a9a': '#c88a72', '#d9a06a': '#c08048', '#b07a4e': '#9a6038', '#8a5a3c': '#704428', '#f0d2a8': '#e2c494', '#9a6440': '#82522f', '#5a3620': '#4a2c18', '#c58b5a': '#b07a48',
};
let furnishing = false; // true while drawFurniture runs
const tone = (color: string) => (furnishing ? MUTED[color] ?? color : color);
const r = (c: Ctx, x: number, y: number, w: number, h: number, color: string) => {
  c.fillStyle = tone(color);
  c.fillRect(x, y, w, h);
};

// Shading mixes towards a warm shadow (the palette's ink) or a warm light (cream) instead of adding grey, so every
// material keeps its hue as it turns away from the light. Mixing also stops light colours from clipping to flat white.
const SHADE_TO = [42, 29, 40], LIGHT_TO = [255, 246, 231];
export function shade(hex: string, amt: number) {
  const n = parseInt(tone(hex).slice(1, 7), 16);
  const to = amt < 0 ? SHADE_TO : LIGHT_TO, k = Math.min(1, Math.abs(amt) * 1.15);
  const f = (v: number, t: number) => Math.max(0, Math.min(255, Math.round(v + (t - v) * k))).toString(16).padStart(2, '0');
  return `#${f(n >> 16, to[0])}${f((n >> 8) & 255, to[1])}${f(n & 255, to[2])}`;
}

const cache = new Map<string, HTMLCanvasElement>();
function baked(key: string, w: number, h: number, paint: (c: Ctx) => void) {
  let cv = cache.get(key);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    paint(cv.getContext('2d')!);
    cache.set(key, cv);
  }
  return cv;
}

function paintRows(c: Ctx, rows: string[], pal: Record<string, string>) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] !== '.') r(c, x, y, 1, 1, pal[row[x]]);
  });
}

// Outlined box with rounded corners, lit from the top left: a bright top, a rim of light down the left, a shaded
// right side and a darker base. Four tones, always in the same places, so every piece reads from the same light.
function box(c: Ctx, x: number, y: number, w: number, h: number, fill: string) {
  r(c, x + 1, y, w - 2, 1, OUT);
  r(c, x + 1, y + h - 1, w - 2, 1, OUT);
  r(c, x, y + 1, 1, h - 2, OUT);
  r(c, x + w - 1, y + 1, 1, h - 2, OUT);
  r(c, x + 1, y + 1, w - 2, h - 2, fill);
  if (w > 5 && h > 4) r(c, x + w - 2, y + 2, 1, h - 3, shade(fill, -0.09));
  r(c, x + 1, y + 1, w - 2, 1, shade(fill, 0.13));
  if (w > 3 && h > 4) r(c, x + 1, y + 2, 1, h - 3, shade(fill, 0.07));
  if (h > 7) r(c, x + 1, y + 2, w - 2, 1, shade(fill, 0.05));
  if (h > 3) r(c, x + 1, y + h - 2, w - 2, 1, shade(fill, -0.12));
  if (h > 9) r(c, x + 1, y + h - 3, w - 2, 1, shade(fill, -0.05));
}

function disc(c: Ctx, cx: number, cy: number, rad: number, color: string) {
  for (let dy = -rad; dy <= rad; dy++) {
    const half = Math.floor(Math.sqrt(rad * rad + rad * 0.6 - dy * dy));
    r(c, cx - half, cy + dy, half * 2 + 1, 1, color);
  }
}

// A round body lit by the same lamp as the boxes: the face turned up and to the left catches the light, the lower right
// turns away into shade, and the rows under it are darker still. Four tones in the same places as box(), so a ball, a
// bowl of fruit, a beanbag and a wardrobe all read as lit from one direction. Small dots stay flat so details stay legible.
function sphere(c: Ctx, cx: number, cy: number, rad: number, fill: string, outline = true) {
  if (rad < 2) { disc(c, cx, cy, rad, fill); return; }
  const tones = [shade(fill, 0.24), shade(fill, 0.12), fill, shade(fill, -0.11), shade(fill, -0.22)];
  const cuts = [-0.62, -0.2, 0.35, 0.75]; // along the light's own diagonal: -1 is the lit corner, +1 the shaded one
  if (outline) disc(c, cx, cy, rad + 1, OUT);
  for (let dy = -rad; dy <= rad; dy++) {
    const half = Math.floor(Math.sqrt(rad * rad + rad * 0.6 - dy * dy));
    let from = -half;
    for (let i = 0; i < cuts.length; i++) {
      const edge = Math.max(from, Math.min(half + 1, Math.round((cuts[i] * rad - dy * 0.78) / 0.5))); // where this tone ends
      if (edge > from) r(c, cx + from, cy + dy, edge - from, 1, tones[i]);
      from = edge;
    }
    if (from <= half) r(c, cx + from, cy + dy, half - from + 1, 1, tones[4]);
  }
}

function pix(c: Ctx, x: number, y: number, rows: string[], pal: Record<string, string>) {
  rows.forEach((row, dy) => {
    for (let i = 0; i < row.length;) {
      let j = i;
      while (j < row.length && row[j] === row[i]) j++;
      if (row[i] !== '.') r(c, x + i, y + dy, j - i, 1, pal[row[i]]);
      i = j;
    }
  });
}

function heart(c: Ctx, cx: number, cy: number, color: string) {
  r(c, cx - 1, cy, 1, 1, color);
  r(c, cx + 1, cy, 1, 1, color);
  r(c, cx - 2, cy + 1, 5, 1, color);
  r(c, cx - 1, cy + 2, 3, 1, color);
  r(c, cx, cy + 3, 1, 1, color);
}

// ---------- characters ----------
const HEAD_FRONT = [
  '.....oooooo.....',
  '...oohhhhhhoo...',
  '..ohhhhhhhhhho..',
  '.ohhlhhhhhhhhho.',
  '.ohllhhhhhhhhho.',
  '.ohhhhhhhhhhhho.',
  '.ohHsHhhhhHsHho.',
  '.ohssssssssssho.',
  '.ohswesssswesho.',
  '.ohseesssseesho.',
  '.ohsbssmmssbsho.',
  '..oSssssssssSo..',
];
const HEAD_BACK = [
  '.....oooooo.....',
  '...oohhhhhhoo...',
  '..ohhhhhhhhhho..',
  '.ohhlhhhhhhhhho.',
  '.ohllhhhhhhhhho.',
  '.ohhhhhhhhhhhho.',
  '.ohhhhhhhhhhhho.',
  '.ohhhhhhhhhhhho.',
  '.ohhhHhhhhHhhho.',
  '.ohhhhHhhHhhhho.',
  '.oHhhhhhhhhhhHo.',
  '..oHHhhhhhhHHo..',
];
const BODY_FRONT = [
  '..o' + 't'.repeat(10) + 'o..',
  '.osttttttttttso.',
  '.osTttttttttTso.',
  '..oTTTTTTTTTTo..',
];
const BODY_BACK = ['..otttttttttto..', ...BODY_FRONT.slice(1)];
const LEGS = [
  ['....oppooppo....', '....oddooddo....', '.....oo..oo.....'],
  ['....oddooppo....', '.....oo.oddo....', '.........oo.....'],
  ['....oppooddo....', '....oddo.oo.....', '.....oo.........'],
];
const BLANK = '................';
export const AVATAR_H = 21;

// Overlays replace whole sprite rows by index ('.' keeps the pixel underneath).
type Overlay = Record<number, string>;
const rows = (from: number, to: number, row: string): Overlay => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, row]));
// Hairstyles: each draws its own top of the head and fringe (rows 0-9) and, for longer styles, hair down the sides.
// Every style has a distinct silhouette — a fringe, a part, a crest, a tie — so no two read as the same dark cap.
const STYLE_OVERLAY: Record<string, Overlay> = {
  short: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: '.oHsHshHsshHhso.' },
  'side part': { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhHhhhhhho.', 5: '.ohhhhHhhhhhho..', 6: '.ohhhhHhhhhhho..', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: '.ossssHhhhhhhho.' },
  buzz: { 2: '.....oooooo.....', 3: '...ooHhHHhHoo...', 4: '..ohHhHhhHhHho..', 5: '.ohHhHhHHhHhHho.', 6: '.ohhHhHhhHhHhho.', 7: '.osssssssssssso.', 8: '.osssssssssssso.', 9: '.osssssssssssso.' },
  spiky: { 0: '...o..o...o..o..', 1: '..oho.oho.ohoho.', 2: '.ohhhohhhohhhho.', 3: '.ohhhhhhhhhhhho.', 4: 'ohhhhhhhhhhhhhho', 5: 'ohhhhhhhhhhhhhho', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohHhHhhHhhHhho.', 9: '.ohsHsshsHsshho.' },
  messy: { 1: '....o.ooo.o.....', 2: '...ohohhhoho.o..', 3: '..ohhhhhhhhhhoho', 4: '.ohhhhhhhhhhhhho', 5: 'ohhhhhhhhhhhhho.', 6: 'ohhhhhhhhhhhhhho', 7: '.ohhhhhhhhhhhho.', 8: '.ohhHhhhhHhhhho.', 9: '.ohsHhshHsshHho.' },
  undercut: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhhho.', 5: '.ohhhhhhhhhhhhho', 6: '.ohhhhhhhhhhhhHo', 7: '.osHhhhhhhhhhHso', 8: '.osssHhhhhHssso.', 9: '.osssssssssssso.' },
  quiff: { 0: '......oooo......', 1: '....oohhhho.....', 2: '...ohhhhhhhoo...', 3: '..oHhhhhhhHHo...', 4: '.oHHhhhhhhHHho..', 5: '.oHhhhhhhhhhHo..', 6: '.ohhhhhhhhhhHo..', 7: '.ohhhhhhhhhhHo..', 8: '.oHhhhhhhhhhhHo.', 9: '.osssssssssssso.' },
  fauxhawk: { 0: '......o..o......', 1: '.....ohooho.....', 2: '....ohhhhhho....', 3: '...oHhhhhhhHo...', 4: '..oHHhhhhhhHHo..', 5: '.oHhHhhhhhhHhHo.', 6: '.ohHhhhhhhhhHho.', 7: '.ohHhhhhhhhhHho.', 8: '.ohHhhhhhhhhHho.', 9: '.osshssssshssso.' },
  topknot: { 0: '......oooo......', 1: '.....ohhhho.....', 2: '.....oHhhHo.....', 3: '...ooHhhHHoo....', 4: '..oHhhhhhhHho...', 5: '.oHhhhhhhhHhHo..', 6: '.ohhhhhhhhhho...', 7: '.ohhhhhhhhhho...', 8: '.oHhhhhhhhhhhHo.', 9: '.osssssssssssso.' },
  slick: { 2: '.....oooooo.....', 3: '...ooHhhhHoo....', 4: '..oHHhhhHHho....', 5: '.oHHhhhHHhho....', 6: '.oHHhhhHHhho....', 7: '.oHHhhhHHhho....', 8: '.oHHhhhHHhho....', 9: '.osssssssssssso.' },
  curtains: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhssshhhho.', 9: '.ohhhhsssssshho.', 10: '.ohhhHsssssHhho.', 11: '.ohhhHsssssHhho.' },
  crop: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.oHHHHHHHHHHHHo.', 9: '.oHHHHHHHHHHHHo.' },
  mohawk: { 0: '......oooo......', 1: '.....ohhhho.....', 2: '....ohhhhhho....', 3: '...osshhhhsso...', 4: '..osssHhhHssso..', 5: '.ossssHhhHsssso.', 6: '.ossssHhhHsssso.', 7: '.osssssHHssssso.', 8: '.osssssssssssso.', 9: '.osssssssssssso.' },
  pixie: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhHhssssHso.', 9: '.ohhhhHhssssHso.', 10: '.ohHhhssssHhso..', 11: '.ooHhssssHhso...' },
  bowl: { 2: '....oooooooo....', 3: '..oohhhhhhhhoo..', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: '.oHHHHHHHHHHHHo.', 10: 'oHHHHHHHHHHHHHHo' },
  manbun: { 0: '......ooo.......', 1: '.....ohhho......', 2: '.....oHhHoo.....', 3: '...oohhhhhhoo...', 4: '..oHhHhhhHhHo...', 5: '.oHhHhhhhhHhHo..', 6: '.ohhhhhhhhhhhho.', 7: '.osHhhhhhhHhHso.', 8: '.osssHhhhhHssso.', 9: '.osssssssssssso.' },
  emo: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: '.ohhhhhhhhhssho.', 10: '.ohhhhHsssssHho.', 11: '.ohhhHsHsssshHo.', 12: '.ohHsHsssssshHo.' },
  curly: { 1: '...oo.oo.oo.oo..', 2: '..ohhohhohhohho.', 3: '.ohhhhhhhhhhhhho', 4: 'ohhhhhhhhhhhhhho', 5: 'ohHhhHhhHhhHhhHo', 6: 'ohhhhhhhhhhhhhho', 7: 'ohhhhhhhhhhhhhho', 8: 'oHhhHhhHhhHhhHho', 9: 'ohHsHssHssHssHho', 10: 'oho..........oho', 11: 'ohho........ohho', 12: '.oho........oho.', 13: '..o..........o..' },
  bob: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: 'ohhHsssssssHhho.', 10: 'ohHsHssssssHho..', 11: 'ohHsHssssssHho..', 12: 'ohHsHssssssHho..', 13: 'ohHsHssssssHho..', 14: '.ooHsssssHhoo...' },
  long: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: '.ohhHssssssHhho.', 10: '.ohHsHssssssHho.', 11: '.ohHsHssssssHho.', 12: '.ohHsHssssssHho.', 13: '.ohHsHssssssHho.', 14: '.ohHsHssssssHho.', 15: '.ohHsHssssssHho.', 16: '.ooHsssssHhoo...' },
  ponytail: { 2: '.....oooooo.oo..', 3: '...oohhhhhhoho..', 4: '..ohhhhhhhhhohho', 5: '.ohhhhhhhhhhhoho', 6: '.ohhhhhhhhhhhoho', 7: '.ohhhhhhhhhhhoho', 8: '.oHhhhhhhhhhHoho', 9: '.ossssssssssso.o', 10: '..............oh', 11: '..............oh', 12: '..............o.' },
  buns: { 0: '.ooo........ooo.', 1: 'ohhho......ohhho', 2: 'ohlho.oooo.ohlho', 3: '.ooohhhhhhhhooo.', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: '.ohhssssssshhho.' },
  afro: { 0: '...oooooooooo...', 1: '..ohhhhhhhhhho..', 2: '.ohhhhhhhhhhhho.', 3: 'ohhhhhhhhhhhhhho', 4: 'ohHhhhHhhhHhhhHo', 5: 'ohhhhhhhhhhhhhho', 6: 'ohhHhhhhhHhhhhho', 7: 'ohhhhhhhhhhhhhho', 8: 'ohHhhhhhhhhhhHho', 9: 'ohhssssssssssHho', 10: 'oh............ho', 11: 'oho..........oho', 12: '.o............o.' },
  wavy: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: 'ohhHssssssssHhho', 10: 'ohHsHssssssHho..', 11: 'oHhHsHssssshHo..', 12: 'ohHsHssssssHho..', 13: '.ohHsHsssssHho..', 14: '..oHsHssssHhoo..' },
  shaggy: { 1: '....o.o..o.o....', 2: '...ohohhhohoo...', 3: '..ohhhhhhhhhhho.', 4: '.ohhhhhhhhhhhhho', 5: 'ohhhhhhhhhhhhhho', 6: 'ohhhhhhhhhhhhhho', 7: 'ohHhhhhhhhhhhHho', 8: 'ohhHhhhHhhhHhhho', 9: '.ohsHshsHsshsho.', 10: 'ohoHsHssssHho...', 11: 'ohHsHssssshHo...', 12: '.oHsHssssshHo...' },
  twintails: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: 'o.ohhhhhhhhhho.o', 5: 'hoohhhhhhhhhhooh', 6: 'hhohhhhhhhhhhohh', 7: 'hhohhhhhhhhhhohh', 8: '.ohhhhhhhhhhhho.', 9: '.ohhsssssssshho.', 10: 'hho..........ohh', 11: 'hho..........ohh', 12: 'Hho..........ohH', 13: 'oHo..........oHo', 14: '.o............o.' },
  wolf: { 1: '.....oooooo.....', 2: '...oohhhhhhoo...', 3: '..ohhhhhhhhhho..', 4: '.ohhhhhhhhhhhho.', 5: '.ohhhhhhhhhhhho.', 6: 'ohhhhhhhhhhhhhho', 7: 'ohhHhhhhhhhhHhho', 8: 'ohHhhhHhhHhhhHho', 9: 'ohhsHsssssHsshho', 10: 'oHoHsHssssHhHo..', 11: 'ohhoHsHsssshHo..', 12: '.ohoHsHsssssho..', 13: '..oHsHssssshoo..' },
  sidelong: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: '.ohhhhhhhsssssho', 10: 'ohhhhH..........', 11: 'ohhhH...........', 12: 'ohhh............', 13: 'ohhh............', 14: 'oHho............', 15: '.oo.............' },
  braids: { 2: '.....oooooo.....', 3: '...oohhhhhhoo...', 4: '..ohhhhhhhhhho..', 5: '.ohhhhhhhhhhhho.', 6: '.ohhhhhhhhhhhho.', 7: '.ohhhhhhhhhhhho.', 8: '.ohhhhhhhhhhhho.', 9: '.ohhssssssshhho.', 10: 'ohh..........hho', 11: 'ohh..........hho', 12: 'oHh..........hHo', 13: 'ohH..........Hho', 14: 'oHh..........hHo', 15: '.y............y.', 16: '.o............o.' },
};
// Styles whose whole character is one side: a fringe swept across, a tail on one shoulder. Their hair stays lopsided so
// a symmetric version never turns them into something else.
const LOP = new Set(['side part', 'emo', 'sidelong', 'ponytail', 'twintails', 'braids', 'curly']);
// Short styles keep the hair off the cheeks: no long sideburns down the face.
const CROPPED = new Set(['buzz', 'crop', 'curtains', 'fauxhawk', 'manbun', 'messy', 'mohawk', 'ponytail', 'quiff', 'short', 'side part', 'slick', 'spiky', 'topknot', 'undercut']);
// Eyes are the same two-by-two on every open-eyed face: a white catchlight at the top-left of each eye with the dark
// pupil under and beside it (x4/x5 and x10/x11, rows 10-11). A face changes the brows, mouth, cheeks and extras, and only
// closes, winks or sparkles the eyes it is meant to; it never repaints them in another shape.
// Mouths sit centred on x7-x8, with the frown corners on the chin row (row 13) and everything joined pixel to pixel.
const FACE_OVERLAY: Record<string, Overlay> = {
  happy: {},
  sleepy: { 10: '.oh' + 'ssssssssss' + 'ho.' }, // lids down: the pupil row reads as the closed line
  wink: { 10: '.oh' + 'swesssssss' + 'ho.' },
  grin: { 12: '.oh' + 'sbmmmmmmbs' + 'ho.' },
  surprised: { 12: '.oh' + 'sssmmmmsss' + 'ho.', 13: '..oSssssmmssSo..' }, // open "o"
  // happy closed eyes (^ ^) and big rosy cheeks
  blush: { 10: '.ohssessssessho.', 11: '.ohsesessesesho.', 12: '.ohbbssmmssbbho.' },
  smirk: { 12: '.oh' + 'sbsssmmmbs' + 'ho.' },
  fierce: { 9: '.oh' + 'seeesseees' + 'ho.', 12: '.oh' + 'smccccccms' + 'ho.' }, // brows down, teeth gritted
  // a wink, a wide grin and the tongue poking out
  silly: { 10: '.ohswesssssssho.', 12: '.ohsbmmmmmmbsho.', 13: '..oS' + 'sssbbsss' + 'So..' },
  calm: { 12: '.oh' + 'sssmmmmsss' + 'ho.' },
  laugh: { 10: '.ohssessssessho.', 11: '.ohsesessesesho.', 12: '.ohbbsmmmmsbbho.', 13: '..oS' + 'ssmmmmss' + 'So..' },
  // a joined frown: the middle of the mouth on the lip row, its corners one row down
  sad: { 12: '.oh' + 'ssssmmssss' + 'ho.', 13: '..oSssmssmssSo..' },
  cry: { 12: '.oh' + 'sqssmmssqs' + 'ho.', 13: '..oSqsmssmsqSo..' }, // the same frown, with tears on both cheeks
  angry: { 9: '.ohseeesseeesho.', 12: '.oh' + 'ssssssssss' + 'ho.', 13: '..oS' + 'ssmmmmss' + 'So..' },
  // bashful: lids down and a wide blush, so it never reads as a pout
  shy: { 10: '.ohssssssssssho.', 12: '.ohbbssmmssbbho.' },
  // lips pushed out: a light upper lip over the mouth line, with the normal eyes
  pout: { 12: '.oh' + 'ssssbbssss' + 'ho.', 13: '..oSsssmmsssSo..' },
  starry: { 10: '.ohsyessssyesho.', 12: '.ohsbsmmmmsbsho.' }, // a star over each catchlight
  // Not offered in the editor: the singing pose swaps to this open mouth.
  sing: { 12: '.oh' + 'ssbmmmmbss' + 'ho.', 13: '..oS' + 'ssmmmmss' + 'So..' },
};
const OUTFIT_OVERLAY: Record<string, Overlay> = {
  tee: {},
  tie: { 14: '..o' + 'tttcrrcttt' + 'o..', 15: '.os' + 'ttttrrtttt' + 'so.', 16: '.os' + 'TtttrrtttT' + 'so.' },
  sweater: { 15: '.ot' + 'cccccccccc' + 'to.', 16: '.ot' + 'TttttttttT' + 'to.' },
  jacket: { 15: '.os' + 'tttTccTttt' + 'so.', 16: '.os' + 'TttTccTttT' + 'so.', 17: '..oTTTTccTTTTo..' },
  // Skirt and dress are cut from the same cloth as the top: base tone for the body, a darker tone for the fold shadows
  // and the waistband, and never a fixed colour, so both follow whatever colour the outfit is given.
  skirt: { 17: '..o' + 'TttttttttT' + 'o..', 18: '.ott' + 'TttttttT' + 'tto.' },
  dress: { 17: '..o' + 'TTTTTTTTTT' + 'o..', 18: 'ott' + 'TttttttttT' + 'tto' },
  hoodie: { 14: '..o' + 'tttcttcttt' + 'o..', 15: '.ot' + 'tttcttcttt' + 'to.', 16: '.ot' + 'tTTTTTTTTt' + 'to.' },
  striped: { 14: '..otttccccttto..', 15: '.osccccccccccso.', 16: '.osttttttttttso.', 17: '..occcccccccco..' },
  vest: { 14: '..o' + 'TtttttttT' + 'o...', 15: '.os' + 'TttttttttT' + 'so.', 16: '.os' + 'TttttttttT' + 'so.', 17: '..o' + 'TTTTTTTTTT' + 'o..' },
  tank: { 14: '..ossttttttsso..', 15: '.osttttttttttso.', 16: '.osttttttttttso.', 17: '..oTTTTTTTTTTo..' },
  // A kimono reads at this size by its crossed collar, its wide sleeves reaching over the arms and the obi at the waist.
  kimono: { 13: '....oTTTTTTo....', 14: '..oTTTTTTTTTTo..', 15: '.oTTTTTTTTTTTo.', 16: '.oTTTTTTTTTTTo.', 17: '..oTTTTTTTTTTo..' },
  polo: { 14: '..ottccttcctto..', 15: '.osttttccttttso.', 16: '.osttttccttttso.', 17: '..oTTTTTTTTTTo..' },
  // The jacket takes the colour: base tone for the body, darker for the lapels and hem, a shirt and a tie in the
  // same colour's light tone, so nothing on it is a fixed colour.
  suit: { 14: '..o' + 'TtttttttT' + 'o...', 15: '.os' + 'TttttttttT' + 'so.', 16: '.os' + 'TttttttttT' + 'so.', 17: '..o' + 'TTTTTTTTTT' + 'o..' },
  cardigan: { 14: '..otttccccttto..', 15: '.ostttyccytttso.', 16: '.ostttcccctttso.', 17: '..oTTTccccTTTo..' },
  apron: { 14: '..otttccccttto..', 15: '.osttccccccttso.', 16: '.osttccrrccttso.', 17: '..oTTccccccTTo..' },
  raincoat: { 14: '..oyyyccccyyyo..', 15: '.osyyyyykyyyyso.', 16: '.osyyyyykyyyyso.', 17: '..oyyyyyyyyyyo..' },
  sailor: { 14: '..oVVVccccVVVo..', 15: '.ostVVcrrcVVtso.', 16: '.osttttrrttttso.', 17: '..oTTTTTTTTTTo..' },
  hawaiian: { 14: '..otttccccttto..', 15: '.ostyttgttyttso.', 16: '.osttgttyttgtso.', 17: '..oTTTTTTTTTTo..' },
  puffer: { 14: '..otttTTTTttto..', 15: '.osttttttttttso.', 16: '.osTTTTTTTTTTso.', 17: '..otttttttttto..' },
  overalls: { 15: '.os' + 'tvttttttvt' + 'so.', 16: '.os' + 'vvvvvvvvvv' + 'so.', 17: '..o' + 'VVVVVVVVVV' + 'o..' },
  flannel: { 14: '..otTtccctTto...', 15: '.osTtTttTtTtTso.', 16: '.ostTtTTtTtTtso.', 17: '..oTtTtTtTtTto..' },
  // Sleeves and collar are always white, whatever colour the body is, with a zip line down the middle.
  varsity: { 14: '..o' + 'wwtttttww' + 'o...', 15: '.owwtttcttttwwo.', 16: '.owwtttcttttwwo.', 17: '..owwTTcTTTwwo..' },
  denim: { 14: '..ovvvccccvvvo..', 15: '.osvvvttttvvvso.', 16: '.osvvvttttvvvso.', 17: '..oVVVttttVVVo..' },
  turtleneck: { 13: '....oTTTTTTo....', 14: '..otttTTTTttto..', 15: '.osttttttttttso.', 16: '.osttttttttttso.', 17: '..oTTTTTTTTTTo..' },
};
// Accessories go on top of everything; hats, headphones and ears also show from behind. a = the accessory's colour.
// Frames ring the eyes, which are the four pixels at columns 4-5 and 10-11: the top rim sits on the brow line, a post
// runs down each side of an eye, the bridge crosses the nose, and the bottom rim closes the lens on the mouth row. Lenses
// are five wide (the eye, plus skin either side of it) and four tall, so they read as big frames, and every lens mirrors
// across the face. The top rim starts on row 9 because a fringe has already reached that far; below it the lens is open.
const ACC_OVERLAY: Record<string, Overlay> = {
  glasses: { 9: '..aaaaa..aaaaa..', 10: '..a...aaaa...a..', 11: '..a...a..a...a..' },
  round: { 9: '...aaa....aaa...', 10: '..a...aaaa...a..', 11: '..a...a..a...a..', 12: '...aaa....aaa...' },
  mask: { 11: '..a..........a..', 12: '..aaaaaaaaaaaa..', 13: '...aaaaaaaaaa...' },
  earring: { 13: '.y..............', 14: '.y..............' },
  headphones: { 2: '....oaaaaaao....', 3: '...oa......ao...', 4: '..oa........ao..', 5: '.oa..........ao.', 6: '.oa..........ao.', 7: '.oa..........ao.', 8: '.oa..........ao.', 9: 'oaao........oaao', 10: 'oAAo........oAAo', 11: 'oaao........oaao' },
  cap: { 2: '.....oooooo.....', 3: '...ooaaaaaaoo...', 4: '..oaaaaaaaaaao..', 5: '.oaalaaaaaaaaao.', 6: '.oaaaaaaaaaaaao.', 7: '.oAAAAAAAAAAAAo.', 8: 'oAAAAAAAAAAAAAo.' },
  beanie: { 0: '......owwo......', 1: '.....owwwwo.....', 2: '....ooaaaaoo....', 3: '...oaaaaaaaao...', 4: '..oaaaaaaaaaao..', 5: '.oaaaaaaaaaaaao.', 6: '.oaaaaaaaaaaaao.', 7: '.oAaAaAaAaAaAAo.', 8: '.oAAAAAAAAAAAAo.' },
  catears: { 0: '...o........o...', 1: '..oao......oao..', 2: '..oabo....obao..' },
  // A slash across the right eye, three pixels from brow to cheek.
  scar: { 9: '...........a....', 10: '..........a.....', 11: '..........a.....', 12: '.........a......' },
  // A stitched cut on the left cheek: a short vertical line with a cross-thread at each end, the threads in its light tone.
  stitch: { 10: '..ba............', 11: '...a............', 12: '..ba............' },
};
const ACC_BACK = new Set(['headphones', 'cap', 'beanie', 'catears']);
// Frames sit in front of the eyes, so their colour is what separates a lens from the pupil behind it: charcoal acetate
// reads as a dark bar at this size, a lighter grey keeps the eye visible inside its rim.
// These take a colour of their own from Me → Accessory colour (look.color.acc); the rest keep the shade below.
export const ACC_TINT = ['glasses', 'round', 'mask', 'earring', 'headphones', 'cap', 'beanie', 'catears', 'scar', 'stitch'];
export const ACC_COL: Record<string, string> = { glasses: '#6b6478', round: '#b07a4e', headphones: '#e8e3dc', cap: '#e06a5a', beanie: '#5a5070', catears: '#3a3448', bandage: '#f2d8c0', mask: '#fffaf3', earring: '#ffd34d', scar: '#8c2b33', stitch: '#8c2b33' };
// Each accessory painted on 16 pixels needs its own three tones, so every one gets a palette letter triple: the colour
// itself, a darker rim and a lighter shine. Overlay rows only say a/A, plus a few detail letters (a cap's shine, a
// beanie's pom, a cat ear's inside, the earring itself), and all of those are rewritten to that accessory's own tones as
// it is stamped. That is what lets several accessories be worn at once, each in the colour it was given.
export const ACC_LETTERS: Record<string, [string, string, string]> = {
  glasses: ['1', 'A', '@'], round: ['2', 'B', '#'], mask: ['3', 'C', '$'], headphones: ['4', 'D', '%'],
  cap: ['5', 'E', '&'], beanie: ['6', 'F', '*'], catears: ['7', 'G', '?'], earring: ['8', 'J', '!'], scar: ['9', 'I', '^'],
  stitch: ['0', 'K', ':'],
};
// The shades offered for those accessories; each one's own default is in ACC_COL, so it shows as a swatch too.
export const ACC_COLORS = ['#6b6478', '#3a3448', '#5a5070', '#b07a4e', '#e06a5a', '#c05a6a', '#ffd34d', '#8fd0a8', '#6a8ad0', '#8a6ad0', '#e8e3dc', '#fffaf3', '#ffffff', '#f7a0a8'];
// Body types reshape the torso a pixel at a time, so they work with every outfit.
const edges = (row: string) => [row.search(/[^.]/), row.length - 1 - [...row].reverse().join('').search(/[^.]/)];
function widen(row: string) {
  const s = [...row], [i, j] = edges(row);
  if (i < 0) return row;
  if (i > 0) { s[i - 1] = 'o'; s[i] = row[i + 1]; }
  if (j < 15) { s[j + 1] = 'o'; s[j] = row[j - 1]; }
  return s.join('');
}
function narrow(row: string) {
  const s = [...row], [i, j] = edges(row);
  if (i < 0) return row;
  s[i] = '.'; s[i + 1] = 'o'; s[j] = '.'; s[j - 1] = 'o';
  return s.join('');
}
const BODY_SHAPE: Record<string, Record<number, (row: string) => string>> = {
  lean: { 16: narrow, 17: narrow }, athletic: { 14: widen, 15: widen }, chubby: { 15: widen, 16: widen, 17: widen },
  broad: { 14: widen, 15: widen, 16: widen }, stocky: { 16: widen, 17: widen }, petite: { 15: narrow, 16: narrow, 17: narrow }, curvy: { 17: widen },
};

for (const rows of [HEAD_FRONT, HEAD_BACK, BODY_FRONT, BODY_BACK, ...LEGS,
  ...[STYLE_OVERLAY, FACE_OVERLAY, OUTFIT_OVERLAY, ACC_OVERLAY].flatMap((o) => Object.values(o).map((m) => Object.values(m)))]) {
  console.assert(rows.every((row) => row.length === 16), 'sprite rows must be 16 wide', rows);
}

// A style seen from behind: the same shape, but hair where the face would be, and long hair hanging down over the back.
function fromBehind(style: Overlay): Overlay {
  return Object.fromEntries(Object.entries(style).map(([key, row]) => {
    const y = Number(key);
    if (y < 5) return [y, row];
    let r = row.replace(/[sH]/g, 'h').replace(/S/g, 'H'); // no face, and no fringe strands, from behind
    const i = r.search(/[^.]/), j = r.length - 1 - [...r].reverse().join('').search(/[^.]/);
    if (y >= 14 && i >= 0 && j - i > 6) { // below the head: fill in between the two sides
      const fill = r.includes('h') ? 'h' : 'o';
      r = r.slice(0, i) + r.slice(i, j + 1).replace(/\./g, fill) + r.slice(j + 1);
    }
    return [y, r];
  }));
}
// The hairline, one row above the eyes, is what tells two styles apart at this size, so each hangs its fringe over
// the brow its own way: straight, swept, parted, wispy, or combed back off the forehead.
const HAIRLINE: Record<string, [string, string]> = {
  short: ['HhhhhhhhhHHh', 'hHhshhhhhHsh'], // soft cap with two wisps
  'side part': ['ssshhhhhhHHh', 'ssshhhhhhHHh'], // short temple, long sweep across
  buzz: ['ssssssssssss', 'ssssssssssss'], // hairline high and shaved
  spiky: ['hHhhHhhHhhHh', 'hHsHsshHssHs'], // points over the brow
  messy: ['HhhHhhHhhHhH', 'hshHsshHsshH'], // uneven, a strand hanging
  undercut: ['sshhhhhhhhHs', 'sshhhhhhhhHs'], // shaved sides, hair only on top
  quiff: ['ssshhhhhhhss', 'sshhhhhhhhss'], // swept up and back
  fauxhawk: ['ssshhhhhhsss', 'sssshhhhssss'], // tight crest, bare temples
  topknot: ['sssshhhhssss', 'ssshhhhhhsss'], // pulled back tight
  slick: ['sshhhhhhhhhs', 'shhhhhhhhhhs'], // combed flat and glossy
  curtains: ['hhsshhhhsshH', 'hhsshhhhsshH'], // two curtains, a gap between
  crop: ['HHHHHHHHHHHH', 'ssssssssssss'], // a short neat edge
  mohawk: ['ssssssssssss', 'ssssssssssss'], // only the crest
  pixie: ['sshhhhhhhhss', 'sshhHhssssss'], // tapered, one wisp at the temple
  bowl: ['HHHHHHHHHHHH', 'HHHHHHHHHHHH'], // a hard line all the way across
  manbun: ['ssshhhhhhsss', 'sshhhhhhhhss'],
  emo: ['hhhhhhhhhhss', 'hhhhhhhhhsss'], // the fringe comes down over one eye
  bob: ['hhhhhhhhhhhH', 'hhhhhhhhhhhH'], // a blunt fringe
  long: ['hhhjhhhhjhhH', 'hhhshhhhshhH'], // parted down the middle
  wavy: ['hhhjhhhhjhhH', 'hshshhhhshsh'], // parted, soft at the edges
  shaggy: ['hhHhhhHhhhHh', 'sHshHsshHssh'], // choppy layers
  wolf: ['hHhhHhhHhhHh', 'hsHsshHssHsh'], // choppy, strands over the brows
  sidelong: ['hhhhhhhhhhhH', 'hhhhhhhsssss'], // one long fringe to the side
};

// How each style's hair behaves: where it parts, which way the locks run, how glossy it is and how deep its shadows
// go. This is what stops thirty styles shading into one another.
type HairFlow = { part?: number; sweep?: number; gloss?: 'none' | 'soft' | 'hard'; depth?: number };
const HAIR_FLOW: Record<string, HairFlow> = {
  short: { sweep: 0.3, depth: 0.4 },
  'side part': { part: 5, sweep: 0.9, depth: 0.4 },
  buzz: { gloss: 'none', depth: 0.2 },
  spiky: { sweep: 0.1, depth: 0.8 },
  messy: { sweep: -0.4, depth: 0.5 },
  undercut: { sweep: 0.5, depth: 0.3 },
  quiff: { sweep: 0.6, gloss: 'hard', depth: 0.4 },
  fauxhawk: { sweep: 0.1, depth: 0.6 },
  topknot: { sweep: -0.2, depth: 0.3 },
  slick: { sweep: 0.8, gloss: 'hard', depth: 0.3 },
  curtains: { part: 7, sweep: 0.2, depth: 0.5 },
  crop: { depth: 0.3 },
  mohawk: { gloss: 'hard', depth: 0.2 },
  pixie: { sweep: 0.4, depth: 0.4 },
  bowl: { depth: 0.3 },
  manbun: { sweep: -0.2, depth: 0.3 },
  emo: { sweep: 1, depth: 0.6 },
  curly: { depth: 0.8 },
  bob: { sweep: 0.2, depth: 0.5 },
  long: { part: 7, sweep: 0.2, depth: 0.6 },
  ponytail: { sweep: 0.3, depth: 0.4 },
  buns: { sweep: -0.2, depth: 0.4 },
  afro: { depth: 0.8 },
  wavy: { part: 7, sweep: 0.2, depth: 0.6 },
  shaggy: { sweep: -0.5, depth: 0.7 },
  twintails: { sweep: 0.2, depth: 0.4 },
  wolf: { sweep: 0.4, depth: 0.7 },
  sidelong: { sweep: 1, depth: 0.5 },
  braids: { sweep: 0.2, depth: 0.5 },
};

// Volume and layering for any hairstyle, always lit from the top left: a bright rim along the crown, hair falling in
// locks that fan out from the crown and part along the style's own sweep, the sides turning away into shade, and the
// deepest tone along the underside and where the hair folds onto the face. Four tones, placed by the silhouette, so a
// bob, a shag and a slick-back each read as themselves instead of as the same dark cap.
function shadeHair(rows: string[], style = '', up = false) {
  const isHair = (ch?: string) => ch === 'h' || ch === 'H' || ch === 'j' || ch === 'l';
  const top = [...rows[0]].map((_, x) => rows.findIndex((row) => isHair(row[x])));
  const tops = top.filter((t) => t >= 0);
  if (!tops.length) return rows;
  const crown = Math.min(...tops), mid = rows[0].length / 2 - 0.5;
  const flow = HAIR_FLOW[style] ?? {};
  const sweep = (up ? -1 : 1) * (flow.sweep ?? 0.2); // from behind, the locks run the other way
  const gloss = flow.gloss ?? 'soft', depth = flow.depth ?? 0.5;
  return rows.map((row, y) => [...row].map((ch, x) => {
    if (ch !== 'h') return ch; // tones painted on purpose stay put
    const above = rows[y - 1]?.[x], below = rows[y + 1]?.[x], left = row[x - 1], right = row[x + 1];
    const d = y - top[x]; // how far down the hair this pixel sits
    // The fold onto the face and the lowest edge of the hair are the darkest.
    // Any face pixel counts as the face here, so changing expression never reshades the hair next to it.
    if ([above, below, left, right].some((n) => n === 's' || n === 'S' || n === 'e' || n === 'w' || n === 'm' || n === 'b' || n === 'q')) return 'j';
    if (!isHair(below)) return 'j';
    // A bright rim along the crown, and along every layer's lip where a row carries on past the one below it.
    if (d <= 1 && !isHair(above)) return 'L';
    if (flow.part !== undefined && Math.abs(x - flow.part) < 1 && y < crown + 7) return 'j'; // the parting
    // Hair falls in strands that part along the style's own sweep: a highlight along the crown of each lock and a
    // shadow in the trough between them, so the head reads as hair and not as a smooth ball.
    const round = ((Math.atan2(x - mid, y + 0.5 - crown) * 180) / Math.PI + sweep * 45 + 720) % 360;
    const lock = (round / 16) % 1; // where across its lock this pixel sits
    const atCenter = Math.abs(lock - 0.5);
    if (gloss !== 'none' && d >= 1 && d <= 4 && atCenter < 0.24) return 'L'; // the shine on glossy styles
    if (d >= 2 && atCenter < 0.06) return 'H'; // the trough between two locks
    if (d >= 2 && isHair(below) && !isHair(rows[y + 2]?.[x]) && depth > 0.3) return 'l'; // a layer's lip
    if (d >= 3 && isHair(rows[y - 1]?.[x]) && !isHair(rows[y - 2]?.[x])) return 'l'; // the lip of the layer above
    if ((!isHair(left) || !isHair(right)) && d > 2) return 'H'; // the outer edge, turning away from the light
    // Volume: lit at the crown, shading down to the underside.
    if (d <= 2) return 'L';
    if (d <= 4) return 'h';
    if (d <= 6) return 'H';
    return 'j';
  }).join(''));
}
// The mohawk from behind: its crest runs down the back of the head, shaved either side.
const MOHAWK_BACK: Overlay = {
  ...Object.fromEntries([3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((y) => [y, y === 3 ? '...osshhhhsso...' : y === 4 ? '..osssHhhHssso..' : '.ossssHhhHsssso.'])),
  13: '..osssHhhHssso..',
};

// A face is eyes and a mouth, so it has to stay on the head. Rows below the mouth row would paint over the neck and the
// collar of the outfit (a hoodie's collar sits on the row under the mouth), so a face's lower rows move up onto the mouth
// row, taking the head's own hair and outline at the temples rather than its neck outline.
// Pixels a face is allowed to change: the skin itself and the features already on it. Hair, outline and clothing are
// never touched, so a fringe, a side lock or a collar keeps its shape whatever face is picked.
const FACE_PX = new Set(['s', 'S', 'e', 'w', 'b', 'm', 'q', 'y']);
// The head's own eyes, blush and mouth. A long style that lays skin across rows 10-12 erases them, so they are stamped
// back on top of that skin (never on hair).
const FACE_MARKS: Overlay = { 10: '....we....we....', 11: '....ee....ee....', 12: '....b..mm..b....' };
// The four eye pixels of each eye row. A fringe that reaches into them is cut back to skin, so the eyes always read and
// the hair keeps its shape everywhere else instead of being painted over.
const EYE_COLS = { 10: [4, 5, 10, 11], 11: [4, 5, 10, 11] } as Record<number, number[]>;
// The scars pass behind the eye: their pixels never paint over an eye, so the cut stops at the eye and the face reads.
const BEHIND_EYE = new Set(['scar', 'stitch']);
const EYE_PX = new Set(['w', 'e', 'y']);
function clearEyes(rows: string[]) {
  return rows.map((row, y) => {
    const cols = EYE_COLS[y];
    if (!cols) return row;
    const s = [...row];
    for (const x of cols) if ('hHjlL'.includes(s[x])) s[x] = 's';
    return s.join('');
  });
}
function stampFace(rows: string[]) {
  return rows.map((row, y) => {
    const marks = FACE_MARKS[y];
    if (!marks) return row;
    return [...row].map((ch, x) => (marks[x] !== '.' && FACE_PX.has(ch) ? marks[x] : ch)).join('');
  });
}

// Face rows are absolute, the same shape as every other overlay: row 12 is the lip line under the eyes and row 13 the
// jaw, which is where a frown's corners or an open mouth go. Nothing is folded back up onto the lip row, so a mouth can
// span the two rows instead of being squashed into one.
const faceOverlay = (face?: string): Overlay | undefined => FACE_OVERLAY[face ?? ''];

function avatarRows(look: Look, step: number, up: boolean) {
  let rows = [BLANK, BLANK, ...(up ? HEAD_BACK : HEAD_FRONT), ...(up ? BODY_BACK : BODY_FRONT), ...LEGS[step]];
  // A retired style in a saved look falls back to the default rather than leaving the head bare.
  const key = look.style && STYLE_OVERLAY[look.style] ? look.style : 'short';
  const base = STYLE_OVERLAY[key];
  const line = HAIRLINE[key];
  const style = base && line ? { ...base, 8: '.o' + line[0] + 'o.', 9: '.o' + line[1] + 'o.' } : base;
  const backStyle = !up || !style ? style : key === 'mohawk' ? { ...style, ...MOHAWK_BACK } : fromBehind(style);
  const layers = [OUTFIT_OVERLAY[look.outfit ?? ''], backStyle];
  for (const over of layers) {
    if (!over) continue;
    // Below the chin (row 14 on) a hairstyle only adds hair: skin it carries down there would paint the face over the shirt.
    const keep = (ch: string, y: number) => ch !== '.' && !(over === backStyle && y >= 14 && (ch === 's' || ch === 'S'));
    rows = rows.map((row, y) => (over[y] ? [...row].map((ch, x) => (keep(over[y][x], y) ? over[y][x] : ch)).join('') : row));
  }
  // No style may hang hair across the face. A fringe stops at the brow, so below it the face opening (columns 4-11, rows
  // 10-13) is skin: a lock drawn a column too far in can never drop a strand over a cheek, an eye or the mouth.
  if (!up) rows = rows.map((row, y) => {
    if (y < 10 || y > 13) return row;
    const s = [...row];
    for (let x = 4; x <= 11; x++) if ('hHjlL'.includes(s[x])) s[x] = 's';
    return s.join('');
  });
  // The wolf's fur is drawn with outline lines as well as fill, and those cut across the cheek: inside the face they go.
  if (!up && key === 'wolf') rows = rows.map((row, y) => (y >= 10 && y <= 12
    ? [...row].map((ch, x) => (x >= 2 && x <= 12 && ch === 'o' ? 's' : ch)).join('') : row));
  // The locks framing the cheeks are evened up: a row drawn a column off centre is shifted back onto the head, and the
  // two sides are mirrored, so no style has hair on one cheek and skin on the other. The crown keeps its own sweep.
  if (!up) rows = rows.map((row, y) => {
    if (y < 10 || y > 13) return row;
    let r = [...row];
    const first = r.findIndex((ch) => ch !== '.');
    const last = 15 - [...row].reverse().join('').search(/[^.]/);
    if (first >= 0 && last - first >= 9) {
      const shift = Math.floor((16 - (last - first + 1)) / 2) - first;
      for (let k = 0; k < Math.abs(shift); k++) {
        if (shift > 0) { r.pop(); r.unshift('.'); } else { r.shift(); r.push('.'); }
      }
    }
    if (!LOP.has(key)) {
      for (let x = 0; x <= 7; x++) {
        const m = 15 - x;
        const hair = 'hHjlsSo';
        if (hair.includes(r[x]) && (hair.includes(r[m]) || r[m] === '.')) r[m] = r[x];
      }
    }
    return r.join('');
  });
  // Hairstyles that reach down over the face must not take the eyes and mouth with them.
  if (!up) rows = stampFace(clearEyes(rows));
  const face = up ? undefined : faceOverlay(look.face);
  // A face only paints the face opening (columns 3-12) and only over skin or an existing feature, so it can never bleed
  // onto the hair, the outline, or the collar under the chin.
  if (face) rows = rows.map((row, y) => (face[y] ? [...row].map((ch, x) => (face[y][x] !== '.' && x >= 3 && x <= 12 && FACE_PX.has(ch) ? face[y][x] : ch)).join('') : row));
  if (!up && CROPPED.has(look.style ?? 'short')) rows = rows.map((row, y) => (y >= 9 && y <= 12 ? `${row.slice(0, 2)}s${row.slice(3, 13)}s${row.slice(14)}` : row));
  // Every worn accessory is stamped in turn, each with its own colour letters, so they stack.
  for (const name of look.accs ?? []) {
    const acc = ACC_OVERLAY[name];
    if (!acc || (up && !ACC_BACK.has(name))) continue;
    const [base, dark, light] = ACC_LETTERS[name] ?? ['1', 'A', '@'];
    rows = rows.map((row, y) => (acc[y] ? [...row].map((ch, x) => {
      const v = acc[y][x];
      if (v === '.') return ch;
      if (BEHIND_EYE.has(name) && EYE_COLS[y]?.includes(x) && EYE_PX.has(ch)) return ch; // the eye stays on top
      if (v === 'a' || v === 'y') return base; // 'y' is the earring's own body
      if (v === 'A') return dark;
      // Details that used to borrow another part's shade: a cap's shine, a beanie's pom, a cat ear's inside.
      return v === 'l' || v === 'w' || v === 'b' ? light : v;
    }).join('') : row));
  }
  // Shading folds a strand onto the cheek beside the hair, so the face is cleared once more after it.
  if (!up) rows = rows.map((row, y) => (y < 10 || y > 13 ? row : [...row].map((ch, x) => (x >= 4 && x <= 11 && 'hHjlL'.includes(ch) ? 's' : ch)).join('')));
  const shape = BODY_SHAPE[look.body ?? ''];
  if (shape) rows = rows.map((row, y) => shape[y]?.(row) ?? row);
  return shadeHair(shadeBody(rows), key, up);
}

// Volume across the torso: light down the left edge and shadow down the right, the same light as the hair and the
// furniture. Only the plain garment pixels are touched, so printed outfits keep their own detail.
function shadeBody(rows: string[]) {
  return rows.map((row, y) => {
    if (y < 14 || y > 17) return row;
    const s = [...row];
    // The garment is whatever letter fills the middle of the row (t, T, v, k, Y, c...); skin (s/S) and outline (o) stay.
    const counts: Record<string, number> = {};
    // w is pure white trim (a fixed colour, not the garment), so it is never shaded with the shirt colour.
    for (let x = 2; x < 14; x++) { const ch = s[x]; if (ch && ch !== 's' && ch !== 'S' && ch !== 'o' && ch !== 'w') counts[ch] = (counts[ch] ?? 0) + 1; }
    const garment = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!garment) return row;
    const xs = s.reduce<number[]>((xs, c, x) => (c === garment ? [...xs, x] : xs), []);
    if (xs.length >= 3) { s[xs[0]] = 'u'; s[xs[xs.length - 1]] = 'T'; }
    const skin = s.reduce<number[]>((xs, c, x) => (c === 's' || c === 'S' ? [...xs, x] : xs), []);
    if (skin.length >= 2) s[skin[skin.length - 1]] = 'S';
    return s.join('');
  });
}

// One colour, many tones: lighten or darken a colour in place, never mixing towards another hue, so hair strands and an
// accessory's rim and shine stay in the colour that was picked.
const toneOf = (hex: string, k: number) => {
  const n = parseInt(tone(hex).slice(1, 7), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))).toString(16).padStart(2, '0');
  return `#${ch(n >> 16)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
};
// x, y = top-left of the tile the avatar stands on; the sprite overhangs the tile above.
const lookPal = (look: Look): Record<string, string> => {
  const tint = (k: string, base: string) => (look.color?.[k] || base);
  // Three palette entries per accessory, under the letters that accessory is painted with: its colour, a darker rim and
  // a lighter shine, so nothing borrows another part's tone.
  const accPal: Record<string, string> = {};
  for (const [name, [base, dark, light]] of Object.entries(ACC_LETTERS)) {
    const col = look.color?.[`acc:${name}`] || ACC_COL[name] || '#5a5070';
    accPal[base] = col;
    accPal[dark] = toneOf(col, -0.28);
    accPal[light] = toneOf(col, 0.22);
  }
  return {
    o: OUT, h: tint('hair', look.hair), H: toneOf(tint('hair', look.hair), -0.34), j: toneOf(tint('hair', look.hair), -0.58), l: toneOf(tint('hair', look.hair), 0.05), L: toneOf(tint('hair', look.hair), 0.14),
    s: look.skin, S: shade(look.skin, -0.1), // a skin tone is always one of the presets, never a tint
    e: '#2a1e26', w: '#ffffff', b: '#f7a0a8', m: '#c8606a', q: '#7fc4f0',
    t: tint('shirt', look.shirt), T: shade(tint('shirt', look.shirt), -0.15), u: shade(tint('shirt', look.shirt), 0.15), c: '#fff4e6', d: '#7a5040',
    ...accPal,
    v: '#6a8ad0', V: '#5a78bc', r: '#e06a5a', y: '#ffd34d', k: '#3a3448', g: '#8fd0a8', p: look.outfit === 'overalls' ? '#5a78bc' : '#5a5080',
  };
};
export function drawAvatar(c: Ctx, look: Look, x: number, y: number, step: number, up: boolean) {
  const k = avatarScale(look);
  const key = `av|${lookKey(look)}|${step}${up}`;
  const sprite = baked(key, 16, AVATAR_H, (g) => paintRows(g, avatarRows(look, step, up), lookPal(look)));
  // Scaled from the feet, so a big character still stands squarely on their tile.
  const wide = 4 * k, wider = 5 * k;
  r(c, x + 8 - wide, y + 14, wide * 2, 2, 'rgba(58,38,51,0.22)');
  r(c, x + 8 - wider, y + 15, wider * 2, 1, 'rgba(58,38,51,0.12)');
  const bottom = y + T + 1 + (step ? -1 : 0), w = 16 * k, h = AVATAR_H * k;
  c.drawImage(sprite, 0, 0, 16, AVATAR_H, Math.round(x + 8 - w / 2), Math.round(bottom - h), w, h);
}

// Furniture redrawn at full detail is drawn at AV times the room's pixels.
export const AV = 2;

// Chairs face us: backrest drawn behind the sitter, seat and legs in front.
type ChairPart = (c: Ctx, x: number, y: number, col: string) => void;
const CHAIRS: Record<string, { col: string; back: ChairPart; seat: ChairPart }> = {
  chair: {
    col: '#f2b48a',
    back(c, x, y, col) {
      hdAt(c, x, y, () => {
        B(c, 3, -6, 10, 11, col);
        R(c, 4, -5.5, 8, 0.5, shade(col, 0.16));
        B(c, 4.5, -4.5, 7, 7.5, shade(col, 0.05));
        heartHD(c, 6.25, -2.5, '#f48a9a');
      });
    },
    seat(c, x, y, col) {
      hdAt(c, x, y, () => {
        for (const lx of [3, 10]) { B(c, lx, 8, 3, 8, '#9a6440'); R(c, lx + 1, 9, 0.5, 6, shade('#9a6440', 0.15)); }
        B(c, 2, 4, 12, 6, shade(col, -0.06));
        R(c, 3, 4.5, 10, 0.5, shade(col, 0.1));
        R(c, 3, 7.5, 10, 0.5, shade(col, -0.14));
      });
    },
  },
  officeChair: {
    col: '#9db4ee',
    back(c, x, y, col) {
      box(c, x + 3, y - 7, 10, 12, col);
      r(c, x + 5, y - 5, 6, 1, shade(col, 0.12));
    },
    seat(c, x, y, col) {
      r(c, x + 7, y + 9, 2, 4, '#5a5070');
      r(c, x + 3, y + 13, 10, 1, '#5a5070');
      for (const wx of [2, 7, 12]) r(c, x + wx, y + 14, 2, 2, OUT);
      box(c, x + 2, y + 4, 12, 6, shade(col, -0.08));
      box(c, x, y + 1, 3, 6, '#5a5070');
      box(c, x + 13, y + 1, 3, 6, '#5a5070');
    },
  },
  gamingChair: {
    col: '#f48a8a',
    back(c, x, y, col) {
      box(c, x + 2, y - 11, 12, 16, '#3a3448');
      r(c, x + 4, y - 9, 2, 12, col);
      r(c, x + 10, y - 9, 2, 12, col);
      box(c, x + 5, y - 10, 6, 3, shade(col, 0.1));
    },
    seat(c, x, y, col) {
      r(c, x + 7, y + 9, 2, 4, '#3a3448');
      r(c, x + 2, y + 13, 12, 1, '#3a3448');
      for (const wx of [1, 7, 13]) r(c, x + wx, y + 14, 2, 2, OUT);
      box(c, x + 2, y + 4, 12, 6, '#3a3448');
      r(c, x + 4, y + 5, 8, 1, col);
      box(c, x, y, 3, 7, col);
      box(c, x + 13, y, 3, 7, col);
    },
  },
};

// Head and body only, for poses where something hides the legs.
function seatedSprite(look: Look) {
  return baked(`sit|${lookKey(look)}`, 16, 18, (g) => paintRows(g, avatarRows(look, 0, false).slice(0, 18), lookPal(look)));
}
// The seated sprite's top `rows` pixels (all of it by default) at x, y, scaled from the bottom of those rows.
// fromTop pins the head where it is instead (a sleeper's head stays on the pillow, however tall they are).
const drawSitter = (c: Ctx, look: Look, x: number, y: number, rows = 18, fromTop = false) => {
  const k = avatarScale(look), w = 16 * k, h = rows * k;
  const top = fromTop ? y : y + rows - h;
  c.drawImage(seatedSprite(look), 0, 0, 16, rows, Math.round(x + 8 - w / 2), Math.round(top), w, h);
};

// Side-on, built from the character's own two views: the back of the head from behind, the face from the front, then a
// nose, an ear and the mouth at the front. Below the chin the body is narrower, as it is from the side, with an arm
// resting on the lap. So every hairstyle, outfit and accessory carries over without drawing each one again.
const HAIR = 'hHjlL';
function profileRows(look: Look) {
  const front = avatarRows(look, 0, false), back = avatarRows(look, 0, true);
  const rows = front.slice(0, 18).map((f, y) => {
    const b = back[y];
    if (y < 14) return [...b.slice(0, 8), ...f.slice(8)];
    const mid = [...b].map((ch, x) => (HAIR.includes(ch) && x >= 8 ? 't' : ch)).slice(4, 12).map((ch) => (ch === '.' ? 't' : ch));
    return y === 17 ? [...'....o', ...mid.slice(1, 7), ...'o....'] : [...'...o', ...mid, ...'o...'];
  });
  const end = (row: string[]) => row.length - 1 - [...row].reverse().findIndex((ch) => ch !== '.');
  for (const y of [10, 11, 12, 13]) { const row = rows[y]; for (let x = 9; x < end(row); x++) if (HAIR.includes(row[x])) row[x] = 's'; }
  const nose = rows[11], n = end(nose);
  if (n < 15) { nose[n] = 's'; nose[n + 1] = 'o'; }
  const lip = rows[12], m = end(lip);
  for (let x = 0; x < lip.length; x++) if (lip[x] === 'm') lip[x] = 's';
  lip[m - 1] = 'm';
  if (![...back[14].slice(0, 4)].some((ch) => HAIR.includes(ch))) { // an ear, where short hair leaves room for one
    for (const y of [10, 11]) if (HAIR.includes(rows[y][7])) rows[y][7] = 'S';
    if (HAIR.includes(rows[10][6])) rows[10][6] = 'o';
  }
  for (const y of [14, 15, 16]) rows[y][9] = 'T';
  rows[17][9] = 's'; rows[17][10] = 'S';
  return rows.map((row) => row.join(''));
}
const profileSprite = (look: Look) => baked(`prof|${lookKey(look)}`, 16, 18, (g) => paintRows(g, profileRows(look), lookPal(look)));
const backSeatedSprite = (look: Look) => baked(`sitb|${lookKey(look)}`, 16, 18, (g) => paintRows(g, avatarRows(look, 0, true).slice(0, 18), lookPal(look)));

// Where a sitter goes on each side view, in half pixels of the view: the seat's top, the front of the backrest (their
// back rests on it), and the part of the piece drawn again in front of them: [first row, left, right, rows?].
const SIDE_SIT: Record<string, [number, number, number[]?]> = {
  chair: [8, 12], diningChair: [8, 10], officeChair: [6, 11, [-1, 10, 27, 4]], gamingChair: [6, 12, [0, 12, 27, 4]],
  armchair: [6, 12, [0, 6, 32, 4]], clubChair: [6, 12, [2, 0, 34]], rockingChair: [5, 10, [-2, 8, 30, 4]], swingChair: [4, 12],
  saucerChair: [3, 10], sofa: [3, 15, [4, 4, 30]], loveseat: [4, 13, [3, 4, 32]], bench: [9, 8, [0, 4, 30, 4]],
  'armchair|1': [5, 10, [1, 4, 32]], 'armchair|2': [2, 12, [4, 0, 30]], 'sofa|1': [3, 13, [7, 3, 30]], 'sofa|2': [2, 12, [-7, 4, 30]], sectional: [3, 15, [6, 4, 30]],
};
// How high someone sits on each back view (half pixels down from the top of the front row): the backrest hides the rest.
const BACK_SIT: Record<string, number> = {
  chair: 8, diningChair: 8, officeChair: 6, gamingChair: 8, armchair: 6, clubChair: 6, rockingChair: 6, swingChair: 4, saucerChair: 2,
  sofa: 2, loveseat: 4, bench: 8, sectional: 2, chaise: 4, 'armchair|1': 6, 'armchair|2': 2, 'sofa|1': 2, 'sofa|2': 0,
};
export type Seat = { rot: number; s: number; x: number; y: number; w: number; h: number; flip: boolean };
// Sitting on a seat turned sideways or away from us. Returns false when the seat has no such view (it is drawn facing us).
function drawSeatedTurned(c: Ctx, look: Look, item: string, x: number, y: number, t: number, col: string | undefined, seat: Seat) {
  const key = viewKey(item, seat.s), k = avatarScale(look);
  if (seat.rot % 2) {
    const at = SIDE_SIT[key];
    if (!at || !SIDE_VIEWS[key]) return false;
    const [top, back, front] = at, pal = lookPal(look);
    const fy = seat.y + (seat.w - 1) * T;                              // the front tile of the turned footprint
    const deep = Math.max(0, Math.round((fy - y) / T));                // further back along a sofa: a little behind the last
    c.save();
    if (seat.flip !== (seat.rot === 3)) { c.translate(seat.x * 2 + seat.h * T, 0); c.scale(-1, 1); }
    const X = seat.x * AV - 3 * deep, sy = fy * AV - 4 * deep + top;   // half pixels from here on
    const H = (hx: number, hy: number, w: number, h: number, colr: string) => r(c, hx / AV, hy / AV, w / AV, h / AV, colr);
    // Tiny legs: a short thigh out from the seat, a short shin hanging over its edge, and a round shoe with a shine.
    const lx = X + back + 16, kx = lx + 8, bx = kx - 1, by = sy + 4, kick = Math.floor(t / 700) % 2;
    H(lx - 1, sy - 4, kx - lx + 4, 6, OUT); H(lx, sy - 3, kx - lx + 2, 4, pal.p);
    H(kx - 2, sy - 4, 5, 10 - kick, OUT); H(kx - 1, sy - 3, 3, 8 - kick, pal.p);
    H(bx - 1, by - kick, 8, 5, OUT); H(bx, by - 1 - kick, 6, 7, OUT);
    H(bx, by + 1 - kick, 6, 3, pal.d); H(bx + 1, by - kick, 4, 5, pal.d); H(bx + 2, by + 1 - kick, 2, 1, shade(pal.d, 0.35));
    const w = 16 * k, h = 18 * k, cx = (X + back - 6) / AV + 8, bottom = (sy + 1) / AV;
    c.drawImage(profileSprite(look), 0, 0, 16, 18, cx - w / 2, bottom - h + (Math.floor(t / 900) % 2) * 0.5, w, h);
    c.restore();
    if (front) drawSide(c, item, seat.s, seat.x, seat.y, col, seat.flip !== (seat.rot === 3), seat.w, seat.h, front);
    return true;
  }
  if (seat.rot === 2) {
    const lift = BACK_SIT[key];
    if (lift === undefined || !BACK_VIEWS[key]) return false;
    const w = 16 * k, h = 18 * k, bottom = seat.y + (seat.h - 1) * T + (lift + 1) / AV;
    c.drawImage(backSeatedSprite(look), 0, 0, 16, 18, x + 8 - w / 2, bottom - h + (Math.floor(t / 900) % 2) * 0.5, w, h);
    drawBack(c, item, seat.s, seat.x, seat.y, col, seat.flip, seat.w, seat.h, [x - 1, x + T + 1]);
    return true;
  }
  return false;
}

// Seated in a chair facing us: gentle bob, and sparkles drifting up while studying.
export function drawSeated(c: Ctx, look: Look, x: number, y: number, t: number, chairCol?: string, kind = 'chair', sparkle = true) {
  const ch = CHAIRS[kind] ?? CHAIRS.chair, col = chairCol ?? ch.col;
  ch.back(c, x, y, col);
  drawSitter(c, look, x, y - 13 + (Math.floor(t / 650) % 2));
  ch.seat(c, x, y, col);
  if (!sparkle) return;
  const colors = ['#ffd34d', '#f4a6c8', '#a8dcf5'];
  for (let k = 0; k < 3; k++) {
    const p = (t / 1800 + k / 3) % 1;
    const sx = Math.round(x + 8 + Math.sin(p * 6 + k * 2) * 6);
    const sy = Math.round(y - 12 - p * 16);
    c.globalAlpha = 1 - p;
    r(c, sx - 1, sy, 3, 1, colors[k]);
    r(c, sx, sy - 1, 1, 3, colors[k]);
    c.globalAlpha = 1;
  }
}

// Default colours of the seats, for the cushion drawn over the sitter's lap.
const SEAT_COL: Record<string, string> = { sofa: '#9db4ee', armchair: '#f2b48a', beanbag: '#f4a6b8' };
const PANTS = '#5a5080';

// A character using a piece of furniture: x, y = top-left of the furniture tile they are on.
// The furniture itself is drawn first, except chairs, which wrap around the sitter.
// Which exercises each resistance tube does, and how fast (ms per radian: heavier tubes are slower).
const TUBE_PLANS: Record<string, { tempo: number; moves: string[] }> = {
  resistanceBands: { tempo: 420, moves: ['press', 'curl'] },
  tubeLight: { tempo: 380, moves: ['curl', 'kickback'] },
  tubeMedium: { tempo: 420, moves: ['curl', 'press'] },
  tubeHeavy: { tempo: 470, moves: ['seatedRow', 'fly'] },
  tubeXHeavy: { tempo: 520, moves: ['bentRow', 'fly', 'deadlift'] },
  tubeSet: { tempo: 440, moves: ['curl', 'kickback', 'press', 'seatedRow', 'fly', 'bentRow', 'deadlift'] },
};
const TUBE_COLS: Record<string, string> = { tubeLight: '#4f7fe0', tubeMedium: '#e85a5a', tubeHeavy: '#3fae6a', tubeXHeavy: '#3a3448', tubeSet: '#e85a5a' };
// The front-facing body with the arms at its sides taken off (rows 15-16), for poses that draw their own arms.
function armless(rows: string[]) {
  return rows.map((row, y) => (y === 15 || y === 16 ? [...row].map((ch, x) => (x === 1 || x === 14 ? '.' : x === 2 || x === 13 ? 'o' : ch)).join('') : row));
}
// An arm from (x0, y0) to (x1, y1): two pixels of skin with an outline round them.
function limb(c: Ctx, x0: number, y0: number, x1: number, y1: number, skin: string) {
  const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (const pass of [0, 1]) for (let i = 0; i <= n; i++) {
    const px = x0 + Math.round(((x1 - x0) * i) / n), py = y0 + Math.round(((y1 - y0) * i) / n);
    if (pass) r(c, px, py, 2, 2, skin); else r(c, px - 1, py - 1, 4, 4, OUT);
  }
}
export function drawActing(c: Ctx, look: Look, act: string, item: string, x: number, y: number, t: number, col?: string, studying = false, seat?: Seat) {
  if (act === 'sit' && seat?.rot && canRotate(item) && drawSeatedTurned(c, look, item, x, y, t, col, seat)) return;
  if (CHAIRS[item]) return drawSeated(c, look, x, y, t, col, item, studying);
  const beat = Math.floor(t / 260) % 2;
  if (act === 'sleep' && item === 'bunkBed' && seat) {
    // A bunk bed seen from the side: the left tile sleeps in the bottom bunk, the middle one up top, the ladder end
    // in the bottom bunk again further along. Head on the pillow above the blanket, z's drifting up.
    const k = Math.round((x - seat.x) / T), top = k === 1;
    const hx = seat.x + (k === 2 ? 14 : 1), mattress = seat.y + (top ? -12.4 : 8.6);
    c.save(); c.beginPath(); c.rect(hx - 2, mattress - 20, 20, 20); c.clip();     // only the head and shoulders show
    drawSitter(c, look, hx, mattress - 15, 14, true);
    c.restore();
    const p = (t / 1600) % 1;
    c.globalAlpha = 1 - p;
    const zx = Math.round(hx + 12 + p * 4), zy = Math.round(mattress - 14 - p * 8);
    r(c, zx, zy, 3, 1, '#fffaf3'); r(c, zx + 1, zy + 1, 1, 1, '#fffaf3'); r(c, zx, zy + 2, 3, 1, '#fffaf3');
    c.globalAlpha = 1;
    return;
  }
  if (act === 'sleep') {
    // Tucked in: head on the pillow, blanket up to the chin, z's drifting up.
    drawSitter(c, look, x, y - 3, 14, true);
    box(c, x, y + 9, 16, 9, col ?? '#9cc4f0');
    r(c, x + 1, y + 9, 14, 2, '#fffaf3');
    const p = (t / 1600) % 1;
    c.globalAlpha = 1 - p;
    const zx = Math.round(x + 12 + p * 4), zy = Math.round(y - 6 - p * 8);
    r(c, zx, zy, 3, 1, '#fffaf3'); r(c, zx + 1, zy + 1, 1, 1, '#fffaf3'); r(c, zx, zy + 2, 3, 1, '#fffaf3');
    c.globalAlpha = 1;
    return;
  }
  if (act === 'sit') {
    drawSitter(c, look, x, y - 11 + (Math.floor(t / 900) % 2));
    box(c, x + 1, y + 4, 14, 7, shade(col ?? SEAT_COL[item] ?? '#f2b48a', -0.1));
    return;
  }
  if (act === 'bounce') {
    const b = Math.round(Math.abs(Math.sin(t / 170)) * 4);
    r(c, x + 4, y + 2 - b, 3, 4, PANTS);
    r(c, x + 9, y + 2 - b, 3, 4, PANTS);
    drawSitter(c, look, x, y - 15 - b);
  } else if (act === 'bike') {
    drawSitter(c, look, x, y - 14 + beat);
    r(c, x + 4, y + 3 + beat * 2, 3, 4, PANTS);
    r(c, x + 9, y + 5 - beat * 2, 3, 4, PANTS);
  } else if (act === 'stretch') {
    const bob = (Math.floor(t / 500) % 2) * 3;
    const ay = y - 2 + bob;
    drawAvatar(c, look, x, ay, 0, false);
    // Resistance bands stretched between the hands, lengthening as they pull apart.
    const stretch = Math.round(Math.abs(Math.sin(t / 450)) * 6);
    const h1 = x + 4, h2 = x + 12 - stretch;
    const mid = Math.round((h1 + h2) / 2);
    const by = ay + 8;
    r(c, h1, by, mid - h1, 1, '#f48a8a');
    r(c, mid, by, h2 - mid, 1, '#8fd0a8');
    r(c, h1 - 1, by - 1, 3, 3, OUT);
    r(c, h2 - 2, by - 1, 3, 3, OUT);
  } else if (act === 'band') {
    // Working out with a resistance tube stood on underfoot: each tube has its own exercises (heavier ones go slower),
    // switching every few reps. The character is drawn without the arms at their sides, so the working arms can move freely.
    const plan = TUBE_PLANS[item] ?? TUBE_PLANS.resistanceBands;
    const per = 2 * Math.PI * plan.tempo, ex = plan.moves[Math.floor(t / (per * 4)) % plan.moves.length];
    const p = (1 - Math.cos(t / plan.tempo)) / 2, k = avatarScale(look);
    const dip = ex === 'deadlift' ? Math.round((1 - p) * 2) : 0;
    const tube0 = TUBE_COLS[item] ?? col ?? '#7fb2e8', band0 = p > 0.6 ? shade(tube0, 0.18) : tube0;
    const cord = (x0: number, y0: number, x1: number, y1: number) => {
      const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= n; i++) r(c, x0 + Math.round(((x1 - x0) * i) / n), y0 + Math.round(((y1 - y0) * i) / n), 2, 1, band0);
    };
    if (ex === 'kickback' || ex === 'seatedRow') {
      // Side-on, facing right: the profile sprite (head and body) with legs and arms drawn to suit the move.
      scaledAt(c, k, x + 8, y + 16, () => {
        if (ex === 'kickback') {
          // Standing, one hand on a door anchor in front; the tube loops round the back ankle, which kicks up and back.
          r(c, x + 15, y + 2, 1, 14, '#a8a0b8'); r(c, x + 14, y + 8, 2, 2, '#5a5070'); r(c, x + 14, y + 13, 2, 2, '#5a5070'); // the anchor post
          r(c, x + 4, y + 14, 8, 2, 'rgba(58,38,51,0.22)');
          const a = p * 1.4, fx = x + 6 - Math.round(Math.sin(a) * 6), fy = y + 12 + Math.round(Math.cos(a) * 3);
          c.drawImage(profileSprite(look), x, y - 4);
          limb(c, x + 8, y + 12, x + 8, y + 14, PANTS); r(c, x + 8, y + 15, 3, 1, OUT);                 // the standing leg and foot
          limb(c, x + 6, y + 12, fx, fy, PANTS); r(c, fx - 1, fy, 2, 2, OUT);                          // the kicking leg
          cord(fx, fy + 1, x + 14, y + 14);
          limb(c, x + 10, y + 9, x + 14, y + 8, look.skin);                                             // the arm steadying on the post
        } else {
          // Sitting on the floor, legs out in front with the tube round the feet, rowing the handles back to the ribs.
          r(c, x + 2, y + 15, 14, 1, 'rgba(58,38,51,0.22)');
          limb(c, x + 9, y + 13, x + 15, y + 13, PANTS); r(c, x + 16, y + 11, 1, 3, OUT);
          c.drawImage(profileSprite(look), x, y - 3);
          const hand: [number, number] = [x + 14 - Math.round(p * 8), y + 11], elbow: [number, number] = [x + 10 - Math.round(p * 6), y + 13 - Math.round(p * 2)];
          limb(c, x + 8, y + 9, ...elbow, look.skin); limb(c, ...elbow, ...hand, look.skin);
          cord(x + 16, y + 12, hand[0] + 1, hand[1] + 1);
          r(c, hand[0] - 1, hand[1] - 2, 2, 4, '#2a2633');
        }
      });
      return;
    }
    r(c, x + 8 - 4 * k, y + 14, 8 * k, 2, 'rgba(58,38,51,0.22)');
    scaledAt(c, k, x + 8, y + 16, () => {
      const body = baked(`av|${lookKey(look)}|armless`, 16, AVATAR_H, (g) => paintRows(g, armless(avatarRows(look, 0, false)), lookPal(look)));
      if (ex === 'bentRow') {
        // Hinged forward at the hips: the legs stay put and the head and body drop, so we look down onto their back a little.
        c.drawImage(body, 0, 14, 16, 7, x, y + 8, 16, 7);
        c.drawImage(body, 0, 0, 16, 14, x, y - 3, 16, 14);
      } else c.drawImage(body, x, y - 6 + dip);
      const sy = y + 9 + dip, tube = TUBE_COLS[item] ?? col ?? '#7fb2e8', band = p > 0.6 ? shade(tube, 0.18) : tube;
      for (const side of [0, 1]) {
        const m = side ? -1 : 1, sx = side ? x + 13 : x + 2; // m mirrors the left arm's moves onto the right
        const at = (dx: number, dy: number): [number, number] => [sx - m * dx, sy + dy];
        let elbow: [number, number] | null = null, hand: [number, number];
        if (ex === 'press') hand = at(1, -1 - Math.round(p * 15));
        else if (ex === 'curl') { elbow = at(0, 4); hand = at(-Math.round(Math.sin(p * Math.PI / 2) * 3), 8 - Math.round(p * 9)); } // forearm swings up in front
        else if (ex === 'fly') hand = at(Math.round(1 + p * 6), 5 - Math.round(p * 5));
        else if (ex === 'bentRow') { elbow = at(Math.round(1 + p * 3), 3 - Math.round(p * 3)); hand = at(0, 6 - Math.round(p * 4)); } // elbows drive up and out
        else hand = at(-1, 6 - Math.round(p * 2) - dip); // deadlift: the hands ride the hips up as the knees straighten
        // The tube runs from under the foot to the hand: two pixels thick, paler as it pulls tight.
        const fx = side ? x + 10 : x + 5, n = Math.max(1, Math.abs(y + 13 - hand[1]), Math.abs(hand[0] - fx));
        for (let i = 0; i <= n; i++) r(c, fx + Math.round(((hand[0] - fx) * i) / n), y + 13 + Math.round(((hand[1] + 1 - (y + 13)) * i) / n), 2, 1, band);
        limb(c, sx, sy, ...(elbow ?? hand), look.skin);
        if (elbow) limb(c, ...elbow, ...hand, look.skin);
        r(c, hand[0] - 2, hand[1] - 1, 5, 2, '#2a2633'); r(c, hand[0] - 1, hand[1] - 1, 3, 1, '#5a5466'); // black foam handle
      }
    });
  } else if (act === 'run') {
    drawAvatar(c, look, x, y - 3, 1 + (Math.floor(t / 110) % 2), false);
  } else if (act === 'lift') {
    drawAvatar(c, look, x, y - 2, 0, false);
    const dy = beat ? -14 : -6;
    // The bells ride with the hands, so they stay in reach at any height.
    scaledAt(c, avatarScale(look), x + 8, y + 16, () => {
      for (const dx of [-2, 13]) {
        r(c, x + dx, y + dy + 1, 5, 1, '#5a5070');
        box(c, x + dx - 1, y + dy - 1, 2, 4, col ?? '#f48a8a');
        box(c, x + dx + 4, y + dy - 1, 2, 4, col ?? '#f48a8a');
      }
    });
  } else if (act === 'pullup') {
    // Hanging from the crossbar (18px up), facing it: up until the chin clears the bar, then slowly back down.
    const p = (1 - Math.cos(t / 450)) / 2, ay = y - 19 - Math.round(p * 6);
    r(c, x + 4, y + 14, 8, 2, 'rgba(58,38,51,0.18)'); // shadow stays on the floor
    // Hanging from the bar, so the hands stay on it and a taller body simply reaches further down.
    scaledAt(c, avatarScale(look), x + 8, y - 18, () => {
      c.drawImage(baked(`av|${lookKey(look)}|0true`, 16, AVATAR_H, (g) => paintRows(g, avatarRows(look, 0, true), lookPal(look))), x, ay);
      for (const ax of [2, 12]) r(c, x + ax, y - 17, 2, ay + 10 - (y - 17), look.skin); // arms up to the bar
      for (const ax of [1, 11]) r(c, x + ax, y - 18, 4, 2, shade(look.skin, -0.1)); // hands round it
    });
  } else if (act === 'punch') {
    drawAvatar(c, look, x + 5 - beat * 2, y + 1, 0, true);
    if (beat) { r(c, x + 2, y - 8, 2, 1, '#fff3b0'); r(c, x + 1, y - 10, 1, 1, '#fff3b0'); }
  }
  r(c, x + 15, y - 14 + (Math.floor(t / 120) % 5), 1, 2, '#a8dcf5'); // working up a sweat
}

// ---------- coin ----------
const COIN = [
  '...oooo...',
  '.ooyyyyoo.',
  '.oyllyyYo.',
  'oylyyyyyYo',
  'oyyyddyyYo',
  'oyyyddyyYo',
  'oyyyyyyyYo',
  '.oyyyyyYo.',
  '.ooYYYYoo.',
  '...oooo...',
];
const coinCanvas = () => baked('coin', 10, 10, (g) =>
  paintRows(g, COIN, { o: '#8a5a1a', y: '#ffd34d', l: '#fff3b0', Y: '#e8a628', d: '#e8a628' }));
export const coinURL = () => coinCanvas().toDataURL();

// ---------- room tiles ----------
export function drawFloor(c: Ctx, x: number, y: number, color: string, tx: number, ty: number, style = 'planks') {
  const v = (tx + ty * 3) % 2;
  const line = shade(color, -0.07);
  c.drawImage(baked(`fl|${color}|${style}|${v}|${(tx + ty) % 2}`, T, T, (g) => {
    r(g, 0, 0, T, T, color);
    if (style === 'tiles') {
      // Two-tone checker with soft grout.
      r(g, 0, 0, 8, 8, shade(color, 0.10));
      r(g, 8, 8, 8, 8, shade(color, 0.10));
      r(g, 0, 7, T, 1, line);
      r(g, 7, 0, 1, T, line);
      r(g, 0, 15, T, 1, line);
      r(g, 15, 0, 1, T, line);
    } else if (style === 'carpet') {
      for (let i = 0; i < 8; i++) r(g, (i * 5 + v * 3) % 16, (i * 7) % 16, 1, 1, shade(color, i % 2 ? 0.07 : -0.07));
    } else if (style === 'marble') {
      // Polished slabs with a soft vein running across.
      r(g, 0, 0, T, T, shade(color, 0.18));
      for (let i = 0; i < T; i++) r(g, i, (3 + v * 6 + Math.floor(i / 2)) % T, 1, 1, shade(color, -0.13));
      r(g, 0, 15, T, 1, shade(color, -0.09));
      r(g, 15, 0, 1, T, shade(color, -0.09));
    } else if (style === 'parquet') {
      // Basket weave: four squares of three slats, alternating direction.
      for (let q = 0; q < 4; q++) {
        const qx = (q % 2) * 8, qy = Math.floor(q / 2) * 8, across = (q === 0 || q === 3);
        r(g, qx, qy, 8, 8, shade(color, q % 3 ? 0.12 : -0.08));
        for (const k of [2, 5, 7]) across ? r(g, qx, qy + k, 8, 1, line) : r(g, qx + k, qy, 1, 8, line);
      }
    } else if (style === 'stone') {
      // Flagstones of two sizes, with a few speckles.
      r(g, 0, 7, T, 1, line);
      r(g, 0, 15, T, 1, line);
      r(g, v ? 5 : 10, 0, 1, 7, line);
      r(g, v ? 12 : 3, 8, 1, 7, line);
      for (const [a, b] of [[2, 2], [8, 4], [13, 10], [6, 12]]) r(g, (a + v * 4) % 16, b, 1, 1, shade(color, (a + b) % 2 ? 0.20 : -0.20));
    } else if (style === 'terrazzo') {
      // Polished cream-ish slab with little pastel chips set in it.
      r(g, 0, 0, T, T, shade(color, 0.16));
      const chips = ['#f4a6b8', '#9db4ee', '#8fd0a8', '#ffd27a', shade(color, -0.25)];
      for (const [i, [a, b]] of [[2, 3], [9, 1], [13, 7], [5, 9], [11, 13], [1, 14], [7, 5]].entries()) r(g, (a + v * 5) % 15, b, i % 3 ? 1 : 2, 1, chips[(i + v) % chips.length]);
      r(g, 0, 15, T, 1, line);
      r(g, 15, 0, 1, T, line);
    } else if (style === 'woven') {
      // A soft woven mat: little stitches offset row by row.
      for (let yy = 0; yy < T; yy += 4) for (let xx = 0; xx < T; xx += 4) r(g, xx + ((yy / 4) % 2) * 2, yy + 1, 2, 2, shade(color, -0.08));
    } else if (style === 'harlequin') {
      // One diamond per tile, darker than the corners, so they meet point to point.
      for (let yy = 0; yy < T; yy++) { const w = yy < 8 ? yy + 1 : T - yy; r(g, 8 - w, yy, w * 2, 1, shade(color, -0.15)); }
    } else if (style === 'checker') {
      // Bold two-colour squares, a tile each.
      if ((tx + ty) % 2) r(g, 0, 0, T, T, shade(color, -0.22));
    } else if (style === 'herringbone') {
      // Short planks that alternate direction every half tile.
      const flipped = (tx + ty) % 2 === 1;
      for (let q = 0; q < 4; q++) {
        const qx = (q % 2) * 8, qy = Math.floor(q / 2) * 8;
        const across = (q === 0 || q === 3) !== flipped;
        r(g, qx, qy, 8, 8, shade(color, q % 3 ? 0.03 : 0));
        if (across) { r(g, qx, qy + 3, 8, 1, line); r(g, qx, qy + 7, 8, 1, line); }
        else { r(g, qx + 3, qy, 1, 8, line); r(g, qx + 7, qy, 1, 8, line); }
      }
    } else {
      // Calm planks: two gentle tones and one seam per plank, no grain noise.
      r(g, 0, 0, T, 8, shade(color, v ? 0.02 : 0));
      r(g, 0, 7, T, 1, line);
      r(g, 0, 15, T, 1, line);
      r(g, v ? 5 : 11, 0, 1, 7, line);
      r(g, v ? 13 : 3, 8, 1, 7, line);
    }
  }), x, y);
}

// Wallpaper motif for one 16x16 tile; rows below `h` are left for trims.
// The pattern mark stays in the wallpaper's hue family: a lighter shade on dark backgrounds,
// a darker shade on light ones. The farther from middle gray, the stronger the mark.
function markColor(paper: string): string {
  // Fall back to white for anything that isn't a valid hex colour (e.g. empty custom colour).
  const hex = paper.match(/^#[0-9a-fA-F]{6}$/) ? paper : '#ffffff';
  const n = parseInt(hex.slice(1, 7), 16);
  const rr = n >> 16, gg = (n >> 8) & 255, bb = n & 255;
  // Perceived luminance on a 0-255 scale (Rec. 709 weights).
  const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb;
  const mid = 128;
  const strength = Math.abs(lum - mid) / mid; // 0 (middle gray) to 1 (pure black/white)
  // Keep the mark in the same hue family: a lighter shade on dark backgrounds, a darker shade on light ones.
  // Strength scales with how far from middle gray, so extreme colours get a clearly visible mark.
  const amt = Math.min(1, 0.25 + 0.45 * strength); // 0.25 subtle → 0.70 strong
  return lum < mid ? shade(hex, amt) : shade(hex, -amt);
}
function paintPattern(g: Ctx, paper: string, pattern: string, h: number) {
  const hex = paper.match(/^#[0-9a-fA-F]{6}$/) ? paper : '#ffffff';
  r(g, 0, 0, T, h, hex);
  const mark = markColor(hex);
  if (pattern === 'stripes') { r(g, 2, 0, 3, h, mark); r(g, 10, 0, 3, h, mark); }
  else if (pattern === 'dots') { for (const [a, b] of [[3, 3], [11, 7], [3, 11], [11, 15]]) if (b < h) r(g, a, b, 2, 2, mark); }
  else if (pattern === 'hearts') { heart(g, 4, 2, mark); if (h > 12) heart(g, 12, 10, mark); else heart(g, 12, 7, mark); }
  else if (pattern === 'checks') { for (let yy = 0; yy < h; yy += 8) { r(g, 0, yy, 4, Math.min(4, h - yy), mark); r(g, 8, yy, 4, Math.min(4, h - yy), mark); r(g, 4, yy + 4, 4, Math.min(4, h - yy - 4), mark); r(g, 12, yy + 4, 4, Math.min(4, h - yy - 4), mark); } }
  else if (pattern === 'stars') {
    // Little five-point stars, darker than the paper so they read, with a twinkle between.
    const star = mark;
    for (const [a, b] of [[4, 5], [11, 9]]) if (b + 2 < h) {
      r(g, a, b - 2, 1, 1, star); r(g, a - 1, b - 1, 3, 1, star); r(g, a - 2, b, 5, 1, star);
      r(g, a - 1, b + 1, 3, 1, star); r(g, a - 1, b + 2, 1, 1, star); r(g, a + 1, b + 2, 1, 1, star);
      r(g, a, b, 1, 1, '#fffaf3');
    }
    if (14 < h) r(g, 13, 14, 1, 1, star);
    r(g, 1, 9, 1, 1, mark);
  }
  else if (pattern === 'flowers') {
    for (const [a, b] of [[4, 4], [12, 10]]) if (b + 1 < h) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]])       r(g, a + dx, b + dy, 1, 1, mark);
      r(g, a, b, 1, 1, '#fffaf3');
    }
  }
  else if (pattern === 'waves') { for (const yy of [3, 11]) for (let x = 0; x < T; x++) { const b = yy + [0, 1, 2, 1][x % 4]; if (b < h) r(g, x, b, 1, 1, mark); } }
  else if (pattern === 'diamonds') { for (let yy = 0; yy < h; yy++) for (let x = 0; x < T; x++) if ((x + yy) % 8 === 0 || (x - yy + 16) % 8 === 0) r(g, x, yy, 1, 1, mark); }
  else if (pattern === 'brick') {
    for (let k = 0; k * 4 < h; k++) {
      r(g, 0, k * 4 + 3, T, 1, mark);
      for (const bx of [0, 8]) r(g, (k % 2) * 4 + bx, k * 4, 1, Math.min(3, h - k * 4), mark);
    }
  }
  else if (pattern === 'gingham') { // picnic cloth: fine bands both ways, with a deeper square where they cross
    // Real gingham has three tones, so this needs its own fixed ramp rather than markColor's single mark.
    const bandW = 2, period = bandW * 2;
    const n = parseInt(hex.slice(1, 7), 16);
    const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    const light = lum >= 128;
    const band = shade(hex, light ? -0.26 : 0.30);
    const cross = shade(hex, light ? -0.48 : 0.54);
    for (let y = 0; y < h; y++) for (let x = 0; x < T; x++) {
      const inX = x % period < bandW, inY = y % period < bandW;
      if (inX && inY) r(g, x, y, 1, 1, cross);
      else if (inX || inY) r(g, x, y, 1, 1, band);
    }
  }
  else if (pattern === 'scallops') { // rows of little arches
    for (const yy of [4, 12]) if (yy + 2 < h) for (const x0 of [0, 8]) {
      r(g, x0, yy, 1, 1, mark); r(g, x0 + 1, yy + 1, 1, 1, mark); r(g, x0 + 2, yy + 2, 4, 1, mark); r(g, x0 + 6, yy + 1, 1, 1, mark); r(g, x0 + 7, yy, 1, 1, mark);
    }
  }
  else if (pattern === 'paws') { // paw prints: a pad and three toes
    const paw = mark;
    for (const [a, b] of [[4, 4], [12, 11]]) if (b + 2 < h) { r(g, a - 1, b + 1, 3, 2, paw); r(g, a - 2, b - 1, 1, 1, paw); r(g, a, b - 2, 1, 1, paw); r(g, a + 2, b - 1, 1, 1, paw); }
  }
  else if (pattern === 'grid') { for (let yy = 7; yy < h; yy += 8) r(g, 0, yy, T, 1, mark); r(g, 7, 0, 1, h, mark); r(g, 15, 0, 1, h, mark); }
}

// A 2x2 preview of a floor style or wall pattern in some colour, for Decorate's pickers.
const tileURLs = new Map<string, string>();
export function tileURL(kind: 'floor' | 'wall', color: string, style: string) {
  const key = `${kind}|${color}|${style}`;
  let url = tileURLs.get(key);
  if (!url) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 2 * T;
    const g = cv.getContext('2d')!;
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      if (kind === 'floor') { drawFloor(g, x * T, y * T, color, x, y, style); continue; }
      g.save();
      g.translate(x * T, y * T);
      paintPattern(g, color, style, T);
      g.restore();
    }
    url = cv.toDataURL();
    tileURLs.set(key, url);
  }
  return url;
}

export function drawWallFace(c: Ctx, x: number, y: number, paper: string, pattern = 'plain') {
  c.drawImage(baked(`wf|${paper}|${pattern}`, T, T, (g) => {
    paintPattern(g, paper, pattern, 12);
    r(g, 0, 12, T, 3, shade(paper, -0.1));
    r(g, 0, 12, T, 1, '#fffaf3');
    r(g, 0, 15, T, 1, shade(paper, -0.22));
  }), x, y);
}

// Upper half of the two-tile back wall: wallpaper under a light crown trim.
export function drawWallTop(c: Ctx, x: number, y: number, paper: string, pattern = 'plain') {
  c.drawImage(baked(`wt|${paper}|${pattern}`, T, T, (g) => {
    paintPattern(g, paper, pattern, T);
    r(g, 0, 0, T, 2, shade(paper, -0.12));
    r(g, 0, 2, T, 1, '#fffaf3');
  }), x, y);
}

// Dollhouse-style walls: plain white; the outline is drawn around the house by the renderer.
export function drawWall(c: Ctx, x: number, y: number) {
  c.drawImage(baked('wall', T, T, (g) => {
    r(g, 0, 0, T, T, '#fbf7f2');
    r(g, 0, T - 2, T, 2, '#ece4da');
  }), x, y);
}

// An opening between rooms: each quarter of the tile (top-left, top-right, bottom-left, bottom-right) keeps the floor
// of the room on that side, so floors meet in the middle, side by side, one above the other, or four at a corner.
type Floored = { floor: string; floorColor?: string; floorStyle?: string };
export function drawSeam(c: Ctx, x: number, y: number, tx: number, ty: number, quarters: Floored[]) {
  quarters.forEach((room, q) => {
    c.save();
    c.beginPath();
    c.rect(x + (q % 2) * 8, y + (q >> 1) * 8, 8, 8);
    c.clip();
    drawFloor(c, x, y, room.floorColor ?? room.floor, tx, ty, room.floorStyle);
    c.restore();
  });
}

export function drawDoor(c: Ctx, x: number, y: number, tx: number, ty: number) {
  drawFloor(c, x, y, '#d9a46c', tx, ty);
}

export type Sky = 'day' | 'dusk' | 'night';
function pickSky(progress: number): Sky {
  if (progress < 0.25 || progress >= 0.875) return 'night';
  if (progress < 0.625) return 'day';
  return 'dusk';
}
export function skyNow(): Sky {
  return pickSky(skyProgress());
}

// Made-up weather, the same for everyone at the same moment: a new spell every 3 hours, and snow instead of rain in
// winter (December to February).
export type Weather = 'clear' | 'clouds' | 'rain' | 'snow';
export function weatherNow(d = new Date()): Weather {
  const n = Math.sin(Math.floor(d.getTime() / 10_800_000) * 91.7) * 43758.5453, roll = n - Math.floor(n);
  if (roll < 0.45) return 'clear';
  if (roll < 0.7) return 'clouds';
  return [11, 0, 1].includes(d.getMonth()) ? 'snow' : 'rain';
}

export { skyProgress, tintAlpha, moonPhase, nightBrightness };

// A 2x2-tile window with curtains (drawn shut when closed), filling the tall back wall above the panel strip.
// Painted in three layers: the sky behind the glass, rain or snow falling on it (live), then the frame and curtains.
export function drawWindow(c: Ctx, x: number, y: number, sky: Sky, closed = false, weather: Weather = 'clear', t = 0, skyColorOverride?: string) {
  // Frame + glass + settled snow (baked); the sky colour is painted live below so it interpolates smoothly
  // across the day/night cycle instead of snapping between discrete buckets.
  c.drawImage(baked(`win|base|${weather}`, 32, 32, (g) => {
    r(g, 5, 5, 22, 19, OUT);
    r(g, 6, 6, 20, 17, '#fffaf3');
  }), x, y);
  // Sky colour: interpolated smoothly across the day/night cycle.
  c.fillStyle = skyColorOverride ?? skyColor(weather, skyProgress());
  c.fillRect(x + 7, y + 7, 18, 14);
  // Cloud puffs / sun / moon on top of the sky.
  if (weather !== 'clear') {
    const puff = sky === 'night' ? '#4a5078' : weather === 'clouds' ? '#eef2f6' : '#c4ccd6';
    r(c, x + 8, y + 8, 6, 2, puff); r(c, x + 9, y + 7, 3, 1, puff); r(c, x + 17, y + 9, 7, 2, puff); r(c, x + 19, y + 8, 3, 1, puff);
    if (weather === 'clouds') { r(c, x + 11, y + 15, 5, 2, puff); r(c, x + 12, y + 14, 2, 1, puff); }
  } else if (sky === 'day') {
    r(c, x + 10, y + 9, 4, 1, '#ffffff'); r(c, x + 9, y + 10, 6, 1, '#ffffff'); r(c, x + 18, y + 16, 4, 1, '#ffffff'); r(c, x + 17, y + 17, 6, 1, '#ffffff');
  } else if (sky === 'dusk') {
    r(c, x + 18, y + 14, 3, 3, '#ffe08a'); r(c, x + 7, y + 18, 18, 3, '#f49a8a');
  } else {
    r(c, x + 10, y + 9, 2, 2, '#fff3b0'); r(c, x + 19, y + 9, 1, 1, '#ffffff'); r(c, x + 22, y + 15, 1, 1, '#ffffff'); r(c, x + 13, y + 17, 1, 1, '#fff3b0');
  }
  if (weather === 'snow') r(c, x + 7, y + 19, 18, 2, '#ffffff'); // settled on the sill outside
  if (!closed && (weather === 'rain' || weather === 'snow')) {
    c.save();
    c.beginPath();
    c.rect(x + 7, y + 7, 18, 14);
    c.clip();
    // Spread over the glass between the open curtains (columns 9-22), each drop in its own column.
    for (let k = 0; k < 12; k++) {
      const col = x + 9 + ((k * 5) % 14);
      if (weather === 'rain') r(c, col, y + 4 + Math.floor((k * 7 + t / 22) % 17), 1, 3, 'rgba(232,244,255,0.9)');
      else r(c, col + Math.round(Math.sin(t / 700 + k)), y + 7 + Math.floor((k * k * 7 + k * 3 + t / 140) % 14), 1, 1, '#ffffff');
    }
    c.restore();
  }
  c.drawImage(baked(`winfront|${closed}`, 32, 32, (g) => {
    r(g, 15, 7, 2, 14, '#fffaf3');
    r(g, 7, 13, 18, 1, '#fffaf3');
    r(g, 3, 3, 26, 2, '#8a5a3c');
    if (closed) for (const cx of [3, 16]) {
      r(g, cx, 5, 13, 19, '#f4a6b8');
      for (let k = cx + 2; k < cx + 13; k += 3) { r(g, k, 5, 1, 19, '#e88aa0'); r(g, k + 1, 5, 1, 19, '#fbc4d0'); }
      r(g, cx, 24, 13, 1, OUT);
    }
    else for (const cx of [3, 23]) {
      r(g, cx, 5, 6, 19, '#f4a6b8');
      r(g, cx + 2, 5, 1, 19, '#e88aa0');
      r(g, cx + 4, 5, 1, 19, '#fbc4d0');
      r(g, cx, 24, 6, 1, OUT);
    }
    r(g, 4, 22, 24, 2, '#fffaf3');
    r(g, 4, 24, 24, 1, shade('#fffaf3', -0.15));
  }), x, y);
}

// A little water drop over a thirsty plant; x = its centre, y = its bottom.
export function drawDroplet(c: Ctx, x: number, y: number) {
  x = Math.round(x) - 3;
  r(c, x + 2, y - 7, 2, 1, OUT); r(c, x + 1, y - 6, 4, 1, OUT); r(c, x, y - 5, 6, 4, OUT); r(c, x + 1, y - 1, 4, 1, OUT);
  r(c, x + 2, y - 6, 2, 1, '#6fb6f0'); r(c, x + 1, y - 5, 4, 4, '#6fb6f0'); r(c, x + 2, y - 4, 1, 2, '#dff0ff');
}

// A little heart, e.g. over a pet that was just fed; x = its centre, y = its bottom.
export function drawHeart(c: Ctx, x: number, y: number) {
  x = Math.round(x) - 4; y = Math.round(y);
  r(c, x + 1, y - 8, 2, 1, OUT); r(c, x + 5, y - 8, 2, 1, OUT); r(c, x, y - 7, 8, 3, OUT); r(c, x + 1, y - 4, 6, 1, OUT); r(c, x + 2, y - 3, 4, 1, OUT); r(c, x + 3, y - 2, 2, 1, OUT);
  r(c, x + 1, y - 7, 2, 1, '#f06a8a'); r(c, x + 5, y - 7, 2, 1, '#f06a8a'); r(c, x + 1, y - 6, 6, 2, '#f06a8a'); r(c, x + 2, y - 4, 4, 1, '#f06a8a'); r(c, x + 3, y - 3, 2, 1, '#f06a8a');
  r(c, x + 1, y - 7, 1, 1, '#ffd0dc');
}

// Base night-tint colour per sky band (rgb only; alpha comes from tintAlpha so it fades in/out smoothly).
export const NIGHT_RGB: Record<Sky, string> = { day: '43,37,48', dusk: '90,60,120', night: '20,24,70' };
export function nightTint(progress: number): string {
  const a = tintAlpha(progress);
  if (a <= 0) return '';
  return `rgba(${NIGHT_RGB[pickSky(progress)]},${a})`;
}

// Legacy per-bucket tint (kept for any external consumers; prefer nightTint(progress)).
export const NIGHT_TINT: Record<Sky, string> = { day: '', dusk: 'rgba(90,60,120,0.16)', night: 'rgba(20,24,70,0.42)' };

// Warm light added on top of the night tint. 'lighten' keeps the brighter pool where two meet instead of
// adding them, so lamps near each other read as one wash of light rather than a hot spot where they overlap.
// Light spreads well past its source (GLOW_REACH times the listed radius): bright near it, then a long soft falloff.
export const GLOW_REACH = 5.5;
export function drawGlow(c: Ctx, x: number, y: number, rad: number, alpha: number) {
  rad *= GLOW_REACH;
  const g = c.createRadialGradient(x, y, 1, x, y, rad);
  g.addColorStop(0, `rgba(255,196,120,${alpha})`);
  g.addColorStop(0.28, `rgba(255,208,140,${alpha * 0.62})`);
  g.addColorStop(1, 'rgba(255,208,140,0)');
  c.save();
  c.globalCompositeOperation = 'lighten';
  c.fillStyle = g;
  c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  c.restore();
}

// A character who drank coffee is on fire for ten minutes: a few flame licks rising off the sprite.
// x, y is the top-left of the tile the character stands on.
export function drawFlames(c: Ctx, x: number, y: number, t: number) {
  for (let j = 0; j < 4; j++) {
    const p = (t / 520 + j / 4) % 1;
    const fx = Math.round(x + 3 + j * 3 + Math.sin(p * 7 + j * 2) * 1.6);
    const fy = Math.round(y + T - 2 - p * 15);
    c.globalAlpha = 1 - p * 0.85;
    const col = j % 2 ? '#ffd34d' : '#f28a3a';
    r(c, fx, fy, 2, 3, col);
    r(c, fx, fy - 2, 1, 2, '#fff3b0');
  }
  c.globalAlpha = 1;
}

// The claw machine's grabber, swinging over the glass for a few seconds after a play.
// x, y is the top-left of the tile the machine stands on.
export function drawClaw(c: Ctx, x: number, y: number, t: number, startedAt: number) {
  const p = Math.min(1, Math.max(0, (t - startedAt) / 5000));
  const swing = Math.round(Math.sin(p * Math.PI * 3) * 10);
  const drop = Math.round(Math.min(1, p * 2) * 12);
  const cx = x + 8 + swing;
  r(c, cx, y - 16, 1, 10 + drop, '#8a8090');
  r(c, cx - 3, y - 6 + drop, 7, 2, '#5a5070');
  r(c, cx - 3, y - 4 + drop, 1, 3, '#5a5070');
  r(c, cx + 3, y - 4 + drop, 1, 3, '#5a5070');
}

// Little gooseneck lamp switched on during late study sessions; x, y = where its base sits.
export function drawDeskLamp(c: Ctx, x: number, y: number) {
  box(c, x, y - 2, 6, 3, '#7a6a8a');
  r(c, x + 2, y - 8, 1, 6, OUT);
  r(c, x + 3, y - 9, 3, 1, OUT);
  box(c, x + 4, y - 11, 6, 4, '#ffd27a');
  r(c, x + 5, y - 7, 4, 1, '#fff3b0');
}

export function drawPainting(c: Ctx, x: number, y: number) {
  c.drawImage(baked('painting', T + 4, T, (g) => {
    r(g, 1, 1, 18, 13, OUT);
    r(g, 2, 2, 16, 11, '#d9a46c');
    r(g, 3, 3, 14, 9, '#cfe8f7');
    r(g, 3, 9, 14, 3, '#8fd0a8');
    r(g, 6, 8, 5, 1, '#8fd0a8');
    r(g, 7, 7, 3, 1, '#8fd0a8');
    r(g, 13, 5, 2, 2, '#ffd34d');
  }), x, y);
}

// ---------- furniture ----------
// Pixels each sprite reaches above its footprint (things stand "up" in the 3/4 view).
export const OVERHANG: Record<string, number> = {
  desk: 6, chair: 6, plant: 8, lamp: 12, rug: 0,   bookshelf: 22, bed: 26, sofa: 8, aquarium: 14,
  books: 2, cactus: 8, sunflower: 12, globe: 8, beanbag: 0, roundRug: 0,   coffeeTable: 2, armchair: 11, plushHead: 2,
  mirror: 14, recordPlayer: 4, guitar: 12, cello: 14, sharkPlush: 6, easel: 14, bonsai: 4, wardrobe: 23, piano: 12,
  workTable: 6, pcDesk: 14, gamingDesk: 12, officeChair: 7, gamingChair: 11, miniFridge: 6,
  coffee: 0, energyCan: 0, soda: 0, wine: 1, gymBall: 0, dumbbells: 4, punchingBag: 16, exerciseBike: 9, treadmill: 12,
  petBall: 0, petBed: 0, doghouse: 10, catTower: 14,
  counter: 8, sink: 6, stove: 10, fridge: 16, diningTable: 9, barStool: 2, microwave: 0, teapot: 0, fruitBowl: 0, cake: 0,
  bathtub: 6, toilet: 8, vanity: 14, towelRack: 10, nightstand: 4, dresser: 6, clothesRack: 14,
  tv: 14, fireplace: 20, floorCushion: 0, standingFan: 12, grandClock: 20, sideTable: 2,
  arcade: 18, gameConsole: 0, speaker: 10, drumKit: 10, synth: 8, djDeck: 6, telescope: 14, poolTable: 6, foosball: 8, trampoline: 0,
  palm: 16, tulips: 10, fig: 16, terrarium: 0, succulent: 0,   pumpkin: 0, christmasTree: 21, snowman: 12, giftBox: 0,
  projectorScreen: 10,
};
// How far a tabletop item is lifted when it stands on one of these.
// How far a tabletop item is lifted when it stands on one of these. Beds need no entry: their art fills every tile
// of their footprint, so a thing put down on one already lands on the mattress.
export const SURFACE: Record<string, number> = { desk: 9, workTable: 9, pcDesk: 9, gamingDesk: 9, coffeeTable: 7, miniFridge: 19, counter: 10, sideTable: 7, diningTable: 9, nightstand: 10, dresser: 10, island: 13, consoleTable: 11, standingDesk: 13,
  sewingTable: 9, craftTable: 7, chessTable: 3, puzzleTable: 3, makeupTable: 15, draftingTable: 3, poolTable: 2, foosball: 1, pingPong: 3, airHockey: 3 };

// col is the owner's chosen colour (undefined = the item's own default).
// bare: tiles of a desk with something placed on them (bit 1 = left, 2 = right); its built-in clutter there isn't drawn.
type Draw = (c: Ctx, x: number, y: number, t: number, col?: string, bare?: number, off?: boolean) => void;
// Pixel maps for the instruments: one character per art pixel, '.' is empty (palettes below).
const GUITAR_ROWS = [
  '......oooo......',
  '.....ohhhho.....',
  '....gohhhhog....',
  '.....ohhhho.....',
  '....gohhhhog....',
  '.....oohhoo.....',
  '......onno......',
  '......onno......',
  '......ommo......',
  '......onno......',
  '......onno......',
  '......ommo......',
  '....ooonnooo....',
  '...oLLLnnbbbo...',
  '..oLLLLnnbbbbo..',
  '..oLLLLnnbbbbo..',
  '..oLLLoSSobbbo..',
  '..oLLLSSSSbbbo..',
  '..oLLLoSSobbbo..',
  '...oLLLwwbbbo...',
  '...oLLLwwbbdo...',
  '..oLLLbwwbbbdo..',
  '.oLLLbbwwbbbbdo.',
  '.oLLbBBBBBBbbdo.',
  '.oLbbbbbbbbbbdo.',
  '.obbbbbbbbbbddo.',
  '..obbbbbbbbddo..',
  '...oooooooooo...',
];
const ELECTRIC_ROWS = [
  '.......ooo......',
  '......oRRRo.....',
  '.....goRRo......',
  '......oRRog.....',
  '.....goRRo......',
  '......oRRog.....',
  '......onno......',
  '......onno......',
  '......ommo......',
  '......onno......',
  '......onno......',
  '......ommo......',
  '..oo..onno..oo..',
  '..oRo.onno.oRo..',
  '..oRRoRnnRoRRo..',
  '..oRRRRnnRRRRo..',
  '..oRRRRnnRRRRo..',
  '..oRRRppppRRRo..',
  '..oRRRRwwRRRRo..',
  '...oRRRwwRRRo...',
  '..oRRRRwwRRRRo..',
  '.oRRRRppppRRRRo.',
  '.oRRRRRwwRRRRDo.',
  '.oRRRRBBBBRRRDo.',
  '.oRRRRRRRRRRRDo.',
  '..oRRRRRRRRRDo..',
  '...oRRRRRRRDo...',
  '....oooooooo....',
];
const CELLO_ROWS = [
  '................',
  '.....oooo.....v.',
  '....ohhhho....v.',
  '....oohhoo....v.',
  '...gohhhhog...v.',
  '....oohhoo....v.',
  '.....onno.....v.',
  '.....onno.....v.',
  '.....onno.....v.',
  '.....onno.....v.',
  '.....onno.....v.',
  '....oonnoo....v.',
  '...obbnnbbo...v.',
  '..obbbnnbbbo..v.',
  '..oLbbnnbbdo..v.',
  '..oLbbnnbbdo..v.',
  '...oLbwwbdo...v.',
  '...oLbwwbdo...v.',
  '..oLbbwwbbdo..v.',
  '.oLbfbwwbfbdo.v.',
  '.oLbfbwwbfbdo.v.',
  '.oLbbBBBBbbdo.v.',
  '.oLbbbTTbbbdo.h.',
  '.oLbbbTTbbbdo.h.',
  '.obbbbbbbbbdo.v.',
  '..obbbbbbbdo....',
  '...oooooooo.....',
  '......oo........',
  '......oo........',
  '................',
];
const UPRIGHT_ROWS = [
  '.oooooooooooooooooooooooooooooo.',
  'oLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLo',
  'oWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWo',
  'oDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDo',
  '.oWWWWWWWWWWWWWWWWWWWWWWWWWWWWo.',
  '.oWWgggWWWWWWWWWWWWWWWWWWgggWWo.',
  '.oWgWWWgWWWWMMMMMMMMWWWWgWWWgWo.',
  '.oWgWWWWWWWWMNMNMNMMWWWWWWWWgWo.',
  '.oWWgggWWWWWMMMMMMMMWWWWWgggWWo.',
  '.oDDDDDDDDDDDDDDDDDDDDDDDDDDDDo.',
  'oLLLLLLLLLLLLLLLLLLLLLLLLLLLLLLo',
  'oKkKkKKkKkKkKKkKkKKkKkKKkKkKkKKo',
  'oKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKo',
  'oDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDo',
  '.oWWWWWWWWWWWWWWWWWWWWWWWWWWWWo.',
  '.oWddddddddddddWWddddddddddddWo.',
  '.oWdWWWWWWWWWWdWWdWWWWWWWWWWdWo.',
  '.oWdWWWWWWWWWWdWWdWWWWWWWWWWdWo.',
  '.oWddddddddddddWWddddddddddddWo.',
  '.oWWWWWWWWWWWWWWWWWWWWWWWWWWWWo.',
  '.oWWWWWWWWWWoPPPPPPoWWWWWWWWWWo.',
  '.oDDDDDDDDDDooooooooDDDDDDDDDDo.',
  'oWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWo',
  'oDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDo',
  '.oooooooooooooooooooooooooooooo.',
  '.oWDo......................oWDo.',
  '..oo........................oo..',
  '................................',
];
const GRAND_ROWS = [
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '.......................oooo.....',
  '...................ooooLLLLo....',
  '...............ooooLLLLLLLLo....',
  '...........ooooLLLLLLLLLLLLo....',
  '.......ooooLLLLLLLLLLLLLLLLo....',
  '......oDDDDDDDDDDDDDDDDDDDDo....',
  '......oGsGGGGGGGGGGGGGGGGGGGo...',
  '.oooooGsGGGGGGGGGGGGGGGGGGGGGoo.',
  'oKKKKoWWWWWWWWWWWWWWWWWWWWWWWWWo',
  'okkkkoWWWWWWWWWWWWWWWWWWWWWWWWWo',
  'oKKKKoWWWWWWWWWWWWWWWWWWWWWWWWDo',
  'oDDDDoDDDDDDDDDDDDDDDDDDDDDDDDDo',
  '.oooooooooooooooooooooooooooooo.',
  '..oWo......oo...........oWo.oWo.',
  '..oWo......oo...........oWo.oWo.',
  '..oWo......oo...........oWo.oWo.',
  '..oWo......oo...........oWo.oWo.',
  '..oWo.....oPPo..........oWo.oWo.',
  '..oPo...................oPo.oPo.',
  '..ooo...................ooo.ooo.',
  '................................',
];
const STRINGED: Record<string, string> = { o: OUT, h: '#5a3620', g: '#e8b43c', n: '#3a3448', m: '#a8a0b8', w: '#fff4e6' };
const keysPal = (col: string): Record<string, string> => ({
  o: OUT, W: col, L: shade(col, 0.12), D: shade(col, -0.18), K: '#fffaf3', k: '#2b2530', P: '#e8b43c',
});

const DRAW: Record<string, Draw> = {
  desk(c, x, y, t, col = '#d9a06a', bare = 0) {
    const Y = y - 6;
    box(c, x + 2, Y + 14, 4, 8, shade(col, -0.2));
    box(c, x + 26, Y + 14, 4, 8, shade(col, -0.2));
    box(c, x, Y + 6, 32, 12, col);
    r(c, x + 1, Y + 14, 30, 3, shade(col, -0.12));
    r(c, x + 14, Y + 15, 4, 1, '#ffe0a8');
    if (!(bare & 1)) {
      box(c, x + 5, Y, 13, 9, '#6a6488');
      // Laptop seen from the front of the desk: we see the lid, the sitter sees the screen.
      r(c, x + 6, Y + 1, 11, 6, '#8a84a8');
      r(c, x + 6, Y + 1, 11, 1, '#a49ec0');
      heart(c, x + 11, Y + 2, '#f4b6c8');
      box(c, x + 4, Y + 8, 15, 4, '#d8d4e8');
    }
    if (bare & 2) return;
    box(c, x + 21, Y + 5, 5, 6, '#fff4e6');
    r(c, x + 22, Y + 6, 3, 1, '#9a6440');
    r(c, x + 26, Y + 7, 1, 2, OUT);
    const s = Math.floor(t / 450) % 2;
    r(c, x + 22 + s, Y + 2, 1, 2, 'rgba(255,255,255,0.75)');
    r(c, x + 24 - s, Y + 1, 1, 2, 'rgba(255,255,255,0.6)');
    box(c, x + 27, Y + 9, 4, 3, '#f48a8a');
    box(c, x + 27, Y + 7, 4, 3, '#8fd0a8');
  },
  chair(c, x, y, _t, col = CHAIRS.chair.col) { CHAIRS.chair.back(c, x, y, col); CHAIRS.chair.seat(c, x, y, col); },
  officeChair(c, x, y, _t, col = CHAIRS.officeChair.col) { CHAIRS.officeChair.back(c, x, y, col); CHAIRS.officeChair.seat(c, x, y, col); },
  gamingChair(c, x, y, _t, col = CHAIRS.gamingChair.col) { CHAIRS.gamingChair.back(c, x, y, col); CHAIRS.gamingChair.seat(c, x, y, col); },
  workTable(c, x, y, _t, col = '#f0d2a8', bare = 0) {
    const Y = y - 6;
    box(c, x + 2, Y + 12, 3, 10, shade(col, -0.2));
    box(c, x + 27, Y + 12, 3, 10, shade(col, -0.2));
    box(c, x, Y + 6, 32, 9, col);
    r(c, x + 1, Y + 12, 30, 2, shade(col, -0.12));
    if (!(bare & 1)) {
      box(c, x + 4, Y + 3, 9, 4, '#9db4ee');
      box(c, x + 5, Y, 8, 4, '#f4a6b8');
    }
    if (bare & 2) return;
    box(c, x + 23, Y + 1, 5, 6, '#fffaf3');
    r(c, x + 24, Y - 2, 1, 3, '#ffd34d');
    r(c, x + 26, Y - 1, 1, 2, '#8fd0a8');
  },
  pcDesk(c, x, y, t, col = '#b07a4e') {
    const Y = y - 6;
    box(c, x + 2, Y + 12, 3, 10, shade(col, -0.2));
    box(c, x + 27, Y + 12, 3, 10, shade(col, -0.2));
    box(c, x, Y + 6, 32, 9, col);
    r(c, x + 1, Y + 12, 30, 2, shade(col, -0.12));
    box(c, x + 4, Y - 8, 16, 11, '#3a3448');
    r(c, x + 5, Y - 7, 14, 8, Math.floor(t / 1500) % 2 ? '#7fb2e8' : '#8fc4f0');
    r(c, x + 7, Y - 5, 6, 1, '#fffaf3');
    r(c, x + 7, Y - 3, 9, 1, '#cfe1f7');
    r(c, x + 11, Y + 3, 2, 3, '#5a5070');
    r(c, x + 5, Y + 7, 14, 2, '#d8d4e8');
    box(c, x + 23, Y - 6, 7, 13, '#5a5070');
    r(c, x + 26, Y - 4, 1, 1, '#8fd0a8');
    r(c, x + 25, Y + 1, 3, 1, '#7a7090');
  },
  gamingDesk(c, x, y, t) {
    const Y = y - 6;
    box(c, x + 2, Y + 12, 3, 10, '#2b2530');
    box(c, x + 27, Y + 12, 3, 10, '#2b2530');
    box(c, x, Y + 6, 32, 9, '#3a3448');
    const rgb = ['#f48a8a', '#ffd27a', '#8fd0a8', '#7fb2e8', '#b89af0'];
    for (let i = 0; i < 6; i++) r(c, x + 1 + i * 5, Y + 13, 5, 1, rgb[(i + Math.floor(t / 250)) % rgb.length]);
    for (const mx of [2, 16]) {
      box(c, x + mx, Y - 6, 14, 10, '#2b2530');
      r(c, x + mx + 1, Y - 5, 12, 7, mx === 2 ? '#b89af0' : '#f48a8a');
      r(c, x + mx + 3, Y - 3, 4, 2, '#fffaf3');
    }
    r(c, x + 15, Y + 3, 2, 3, '#2b2530');
    r(c, x + 6, Y + 7, 12, 2, '#5a5070');
    r(c, x + 6 + (Math.floor(t / 200) % 12), Y + 7, 1, 1, rgb[Math.floor(t / 400) % rgb.length]);
    box(c, x + 21, Y + 7, 4, 3, '#5a5070');
  },
  miniFridge(c, x, y, _t, col = '#cfe1f7') {
    const Y = y - 6;
    box(c, x + 2, Y, 12, 21, col);
    r(c, x + 3, Y + 7, 10, 1, shade(col, -0.2));
    r(c, x + 11, Y + 2, 1, 4, OUT);
    r(c, x + 11, Y + 10, 1, 6, OUT);
    heart(c, x + 6, Y + 11, '#f48a8a');
    r(c, x + 4, Y + 2, 3, 2, '#ffd34d');
  },
  coffee(c, x, y, t) {
    box(c, x + 5, y + 7, 6, 7, '#fff4e6');
    r(c, x + 6, y + 8, 4, 1, '#7a4a32');
    r(c, x + 11, y + 9, 1, 3, OUT);
    heart(c, x + 8, y + 10, '#f4a6b8');
    const s = Math.floor(t / 450) % 2;
    r(c, x + 7 + s, y + 3, 1, 3, 'rgba(255,255,255,0.75)');
  },
  energyCan(c, x, y) {
    box(c, x + 5, y + 4, 6, 10, '#f4f6fa');
    r(c, x + 6, y + 4, 4, 1, '#c8c8d0');
    for (let k = 0; k < 3; k++) r(c, x + 6 + k, y + 7 + (k % 2), 1, 4, '#9ddcf0');
    r(c, x + 9, y + 7, 1, 4, '#9ddcf0');
  },
  soda(c, x, y) {
    r(c, x + 7, y, 2, 1, '#f48a8a');
    box(c, x + 6, y + 1, 4, 4, '#8fd0a8');
    box(c, x + 5, y + 4, 6, 10, '#8fd0a8');
    r(c, x + 6, y + 8, 4, 3, '#ffd34d');
    r(c, x + 6, y + 5, 1, 3, '#c8f0d0');
  },
  wine(c, x, y) {
    box(c, x + 4, y - 1, 3, 5, '#5a1e2c');
    box(c, x + 3, y + 3, 5, 11, '#7a2a3a');
    r(c, x + 4, y + 7, 3, 3, '#fff4e6');
    box(c, x + 9, y + 5, 5, 4, '#e8e3dc');
    r(c, x + 10, y + 6, 3, 2, '#c8304a');
    r(c, x + 11, y + 9, 1, 3, '#e8e3dc');
    r(c, x + 9, y + 12, 5, 1, '#e8e3dc');
  },
  gymBall(c, x, y, _t, col = '#9db4ee') {
    sphere(c, x + 8, y + 8, 6, col);
  },
  dumbbells(c, x, y, _t, col = '#f48a8a') {
    const Y = y - 4;
    box(c, x + 1, Y + 10, 14, 8, '#7a7090');
    r(c, x + 3, Y + 16, 2, 3, OUT);
    r(c, x + 11, Y + 16, 2, 3, OUT);
    for (const dy of [3, 8]) {
      r(c, x + 4, Y + dy + 1, 8, 1, '#5a5070');
      box(c, x + 2, Y + dy - 1, 3, 5, col);
      box(c, x + 11, Y + dy - 1, 3, 5, col);
    }
  },
  punchingBag(c, x, y, t, col = '#f48a8a') {
    const Y = y - 14;
    r(c, x + 2, Y - 2, 12, 2, '#5a5070');
    const sw = Math.round(Math.sin(t / 380));
    r(c, x + 7 + sw, Y, 2, 3, '#8a8090');
    box(c, x + 4 + sw, Y + 3, 8, 18, col);
    r(c, x + 5 + sw, Y + 6, 6, 1, shade(col, -0.2));
    r(c, x + 5 + sw, Y + 17, 6, 1, shade(col, -0.2));
    r(c, x + 5 + sw, Y + 4, 1, 12, shade(col, 0.15));
  },
  exerciseBike(c, x, y, t, col = '#8fd0a8') {
    const Y = y - 8;
    r(c, x + 2, y + 13, 12, 2, '#5a5070');
    r(c, x + 7, Y + 6, 2, 16, '#7a7090');
    disc(c, x + 8, y + 8, 4, OUT);
    disc(c, x + 8, y + 8, 3, col);
    r(c, x + 8, y + 6 + (Math.floor(t / 200) % 4), 1, 1, '#fffaf3');
    box(c, x + 4, Y + 4, 8, 3, '#2b2530');
    r(c, x + 2, Y, 12, 2, '#5a5070');
    r(c, x + 2, Y - 1, 2, 2, OUT);
    r(c, x + 12, Y - 1, 2, 2, OUT);
  },
  treadmill(c, x, y, t) {
    const Y = y - 12;
    r(c, x + 1, Y + 3, 2, 14, '#7a7090');
    r(c, x + 13, Y + 3, 2, 14, '#7a7090');
    box(c, x, Y, 16, 5, '#5a5070');
    r(c, x + 4, Y + 1, 8, 2, '#8fd0a8');
    box(c, x, y + 3, 16, 12, '#4a4458');
    r(c, x + 2, y + 5, 12, 8, '#2b2530');
    for (let k = 0; k < 2; k++) r(c, x + 2, y + 5 + ((k * 4 + Math.floor(t / 90)) % 8), 12, 1, '#4a4458');
  },
  petBall(c, x, y, t) {
    const bx = x + 8 + Math.round(Math.sin(t / 350) * 3);
    sphere(c, bx, y + 11, 2, '#ffd34d');
    r(c, bx - 2, y + 11, 1, 1, '#f48a8a');
    r(c, bx + 2, y + 11, 1, 1, '#f48a8a');
  },
  petBed(c, x, y, _t, col = '#b89af0') {
    box(c, x, y + 6, 16, 9, col);
    r(c, x + 2, y + 8, 12, 5, shade(col, 0.18));
    heart(c, x + 8, y + 9, shade(col, 0.05));
  },
  doghouse(c, x, y, _t, col = '#d9a06a') {
    const Y = y - 10;
    box(c, x + 1, Y + 7, 14, 17, col);
    for (let i = 0; i < 7; i++) {
      r(c, x + 7 - i, Y + i, 2 + i * 2, 1, OUT);
      if (i) r(c, x + 8 - i, Y + i, i * 2, 1, '#e06a5a');
    }
    r(c, x, Y + 7, 16, 1, OUT);
    r(c, x + 4, Y + 13, 8, 11, '#3a2633');
    r(c, x + 5, Y + 12, 6, 1, '#3a2633');
    r(c, x + 5, Y + 9, 6, 2, '#fff4e6');
  },
  catTower(c, x, y, _t, col = '#b89af0') {
    const Y = y - 14;
    box(c, x + 1, y + 9, 14, 6, col);
    r(c, x + 6, Y + 4, 4, 20, '#e8d3b0');
    for (let k = 0; k < 6; k++) r(c, x + 6, Y + 6 + k * 3, 4, 1, '#c8a878');
    box(c, x + 1, Y + 11, 9, 3, col);
    box(c, x + 3, Y, 12, 5, col);
    r(c, x + 13, Y + 5, 1, 5, '#8a8090');
    disc(c, x + 13, Y + 11, 1, '#ffd34d');
  },
  books(c, x, y) {
    const Y = y - 2;
    box(c, x + 2, Y + 12, 12, 5, '#7fb2e8');
    box(c, x + 3, Y + 8, 10, 5, '#f48a8a');
    box(c, x + 2, Y + 4, 11, 5, '#ffd27a');
    r(c, x + 4, Y + 6, 7, 1, '#fffaf3');
    box(c, x + 5, Y, 6, 5, '#8fd0a8');
    heart(c, x + 8, Y + 1, '#fffaf3');
  },
  cactus(c, x, y) {
    const Y = y - 8;
    box(c, x + 3, Y + 6, 4, 6, '#6cbf7a');
    box(c, x + 10, Y + 4, 4, 7, '#6cbf7a');
    box(c, x + 6, Y + 2, 5, 17, '#6cbf7a');
    r(c, x + 7, Y + 3, 1, 14, '#8fd89a');
    for (const [a, b] of [[8, 6], [9, 11], [7, 14], [4, 8], [12, 6]]) r(c, x + a, Y + b, 1, 1, '#fffaf3');
    heart(c, x + 8, Y - 1, '#f4a6c8');
    box(c, x + 4, Y + 17, 8, 7, '#e8956e');
    r(c, x + 5, Y + 18, 6, 1, '#f2b48a');
  },
  plant(c, x, y, _t, col = '#d97a55') {
    const Y = y - 6;
    const leaves = [[8, 8, 4], [4, 10, 3], [12, 10, 3], [6, 4, 3], [10, 4, 3]];
    for (const [a, b, rad] of leaves) disc(c, x + a, Y + b, rad + 1, OUT);
    for (const [a, b, rad] of leaves) sphere(c, x + a, Y + b, rad, '#6cbf7a', false);
    box(c, x + 4, Y + 15, 8, 7, col);
    box(c, x + 3, Y + 13, 10, 4, shade(col, 0.08));
    heart(c, x + 8, Y + 17, '#fff4e6');
  },
  sunflower(c, x, y, _t, col = '#7fb2e8') {
    const Y = y - 12;
    r(c, x + 7, Y + 9, 2, 12, '#4f9a6a');
    box(c, x + 3, Y + 12, 5, 3, '#6cbf7a');
    box(c, x + 9, Y + 15, 5, 3, '#6cbf7a');
    disc(c, x + 8, Y + 6, 6, OUT);
    disc(c, x + 8, Y + 6, 5, '#ffd34d');
    disc(c, x + 8, Y + 6, 2, '#8a5a3c');
    r(c, x + 7, Y + 5, 1, 1, '#b07a4e');
    box(c, x + 4, Y + 20, 8, 8, col);
    r(c, x + 5, Y + 21, 6, 1, shade(col, 0.15));
  },
  lamp(c, x, y, t, col = '#ffb454') {
    const Y = y - 12;
    const glow = c.createRadialGradient(x + 8, Y + 8, 1, x + 8, Y + 8, 20);
    glow.addColorStop(0, `rgba(255,196,120,${0.32 + 0.05 * Math.sin(t / 600)})`);
    glow.addColorStop(1, 'rgba(255,196,120,0)');
    c.fillStyle = glow;
    c.fillRect(x - 14, Y - 14, 44, 44);
    box(c, x + 4, Y + 24, 8, 4, '#a08cc0');
    r(c, x + 7, Y + 11, 3, 14, OUT);
    r(c, x + 8, Y + 11, 1, 14, '#d8c8f0');
    r(c, x + 3, Y + 1, 10, 1, OUT);
    for (let i = 0; i < 8; i++) {
      const hw = 4 + (i >> 1);
      r(c, x + 8 - hw - 1, Y + 2 + i, hw * 2 + 2, 1, OUT);
      r(c, x + 8 - hw, Y + 2 + i, hw * 2, 1, i === 7 ? shade(col, -0.15) : col);
    }
    r(c, x + 1, Y + 10, 14, 1, OUT);
    r(c, x + 6, Y + 3, 1, 4, 'rgba(255,255,255,0.6)');
  },
  rug(c, x, y, _t, col = '#e98a9a') {
    // Woven: a border band, a field of soft stripes and a row of diamonds, with fringe at the ends.
    box(c, x + 3, y + 2, 42, 28, col);
    r(c, x + 6, y + 5, 36, 22, shade(col, 0.16));
    for (let k = 0; k < 5; k++) r(c, x + 7, y + 7 + k * 4, 34, 1, shade(col, 0.06));
    for (let i = 0; i < 5; i++) {
      const dx = x + 11 + i * 6, dy = y + 15;
      r(c, dx, dy - 2, 1, 1, shade(col, -0.06)); r(c, dx - 1, dy - 1, 3, 1, shade(col, -0.06));
      r(c, dx - 2, dy, 5, 1, shade(col, -0.06)); r(c, dx - 1, dy + 1, 3, 1, shade(col, -0.06)); r(c, dx, dy + 2, 1, 1, shade(col, -0.06));
    }
    for (let k = 0; k < 13; k++) {
      r(c, x + 1, y + 4 + k * 2, 2, 1, '#fff4e6');
      r(c, x + 45, y + 4 + k * 2, 2, 1, '#fff4e6');
    }
  },
  roundRug(c, x, y, _t, col = '#e98a9a') {
    disc(c, x + 16, y + 16, 14, OUT);
    disc(c, x + 16, y + 16, 13, col);
    disc(c, x + 16, y + 16, 10, shade(col, 0.12));
    disc(c, x + 16, y + 16, 6, col);
    disc(c, x + 16, y + 16, 3, shade(col, 0.2));
  },
  globe(c, x, y) {
    const Y = y - 8;
    box(c, x + 4, Y + 20, 8, 4, '#8a5a3c');
    r(c, x + 7, Y + 15, 2, 6, '#b07a4e');
    r(c, x + 2, Y + 3, 1, 12, '#c9a050');
    r(c, x + 3, Y + 14, 4, 1, '#c9a050');
    sphere(c, x + 8, Y + 8, 5, '#7fb2e8');
    r(c, x + 5, Y + 5, 3, 3, '#8fd0a8');
    r(c, x + 9, Y + 9, 4, 2, '#8fd0a8');
    r(c, x + 6, Y + 11, 2, 1, '#8fd0a8');
    r(c, x + 9, Y + 4, 1, 1, '#ffffff');
  },
  beanbag(c, x, y, _t, col = '#f4a6b8') {
    sphere(c, x + 8, y + 9, 6, col);
    r(c, x + 5, y + 13, 5, 1, shade(col, -0.28)); // it slumps at the base
  },
  bookshelf(c, x, y, _t, col = '#b07a4e') {
    const Y = y - 16;
    box(c, x, Y, 32, 32, col);
    const colors = ['#f48a8a', '#7fb2e8', '#8fd0a8', '#ffd27a', '#b89af0', '#f4b6d0', '#fff4e6'];
    for (let s = 0; s < 3; s++) {
      const sy = Y + 3 + s * 9;
      r(c, x + 3, sy, 26, 7, shade(col, -0.25));
      const end = s === 1 ? x + 21 : x + 28;
      for (let i = 0, bx = x + 4; ; i++) {
        const w = 2 + ((i * 3 + s) % 2);
        const h = 4 + ((i * 5 + s * 2) % 3);
        if (bx + w > end) break;
        const bc = colors[(i + s * 3) % colors.length];
        r(c, bx, sy + 7 - h, w, h, bc);
        r(c, bx, sy + 7 - h, w, 1, shade(bc, 0.15));
        bx += w + (i % 4 === 3 ? 2 : 0);
      }
      if (s === 1) {
        r(c, x + 24, sy + 1, 3, 4, '#6cbf7a');
        r(c, x + 23, sy + 5, 5, 2, '#d97a55');
      }
    }
  },
  coffeeTable(c, x, y, _t, col = '#d9a06a') {
    // Low table: a wide top with plank lines, a shelf underneath, a mug and a book.
    const Y = y - 2;
    box(c, x + 3, Y + 10, 3, 8, shade(col, -0.2));
    box(c, x + 26, Y + 10, 3, 8, shade(col, -0.2));
    r(c, x + 5, Y + 14, 22, 2, shade(col, -0.16));
    box(c, x + 1, Y + 1, 30, 9, shade(col, 0.05));
    r(c, x + 2, Y + 4, 28, 1, shade(col, -0.03));
    box(c, x + 2, Y + 8, 28, 4, shade(col, -0.12));
    box(c, x + 6, Y - 1, 5, 5, '#fff4e6');
    r(c, x + 7, Y, 3, 1, '#9a6440');
    box(c, x + 15, Y + 2, 10, 4, '#7f9cb2');
    r(c, x + 16, Y + 3, 8, 1, '#fffaf3');
  },
  armchair(c, x, y, _t, col = '#f2b48a') {
    // Mid-century lounge chair: tall cushioned back, a seat you see the top of, wooden arms and tapered legs.
    const Y = y - 6;
    r(c, x + 2, Y + 19, 2, 3, '#5a3620');
    r(c, x + 12, Y + 19, 2, 3, '#5a3620');
    box(c, x + 2, Y, 12, 11, shade(col, -0.06));
    r(c, x + 7, Y + 3, 2, 1, shade(col, -0.16));
    box(c, x + 3, Y + 9, 10, 5, shade(col, 0.08));
    box(c, x + 3, Y + 13, 10, 6, shade(col, -0.12));
    for (const ax of [x, x + 12]) {
      box(c, ax, Y + 8, 4, 12, '#b07a4e');
      r(c, ax + 1, Y + 9, 2, 1, shade('#b07a4e', 0.14));
    }
  },
  // The round plush that used to be the plush bear: a beast's head and body in one lump. It is its own item now
  // ("Plush head"); the plush bear is the giant teddy drawn small, from the recipe shapes below.
  plushHead(c, x, y, t, col = '#f2b48a') {
    const Y = y - 2 + (Math.floor(t / 900) % 2);
    for (const ex of [4, 12]) { disc(c, x + ex, Y + 4, 3, OUT); disc(c, x + ex, Y + 4, 2, col); r(c, x + ex, Y + 4, 1, 1, '#f4a6c8'); }
    disc(c, x + 8, Y + 11, 7, OUT);
    disc(c, x + 8, Y + 11, 6, col);
    disc(c, x + 8, Y + 13, 3, shade(col, 0.18));
    r(c, x + 5, Y + 9, 1, 2, OUT);
    r(c, x + 10, Y + 9, 1, 2, OUT);
    r(c, x + 7, Y + 12, 2, 1, OUT);
    r(c, x + 3, Y + 11, 2, 1, '#f7a0a8');
    r(c, x + 11, Y + 11, 2, 1, '#f7a0a8');
  },
  mirror(c, x, y, t, col = '#d9a06a') {
    const Y = y - 14;
    box(c, x + 3, Y, 10, 28, col);
    r(c, x + 5, Y + 2, 6, 24, '#d4f0fb');
    const sh = Math.floor(t / 2500) % 2;
    r(c, x + 6 + sh, Y + 4, 1, 6, '#ffffff');
    r(c, x + 8 + sh, Y + 3, 1, 3, '#ffffff');
    box(c, x + 2, Y + 26, 4, 4, shade(col, -0.2));
    box(c, x + 10, Y + 26, 4, 4, shade(col, -0.2));
  },
  recordPlayer(c, x, y, t, col = '#b07a4e') {
    const Y = y - 4;
    box(c, x + 1, Y + 8, 14, 12, col);
    r(c, x + 3, Y + 12, 10, 1, shade(col, -0.15));
    r(c, x + 3, Y + 15, 10, 1, shade(col, -0.15));
    box(c, x + 1, Y + 3, 14, 7, '#e8e3dc');
    disc(c, x + 7, Y + 6, 3, '#2b2530');
    r(c, x + 7, Y + 6, 1, 1, '#f48a8a');
    r(c, x + 12, Y + 4, 1, 4, '#8a8090');
    const n = Math.floor(t / 500) % 3;
    r(c, x + 12 + n, Y - 2 - n, 2, 2, '#b89af0');
    r(c, x + 14 + n, Y - 3 - n, 1, 3, '#b89af0');
  },
  bed(c, x, y, _t, col = '#9cc4f0') {
    // Wooden headboard with a panel, two plump pillows, a folded-back quilt and a footboard.
    const Y = y - 6, wood = '#c58b5a';
    box(c, x, Y, 32, 13, wood);
    box(c, x + 3, Y + 2, 26, 7, shade(wood, 0.06));
    box(c, x + 1, Y + 8, 30, 46, shade(wood, -0.1));
    r(c, x + 3, Y + 10, 26, 42, '#fff8f0');
    for (const px of [x + 4, x + 17]) {
      box(c, px, Y + 11, 11, 8, '#ffffff');
      r(c, px + 2, Y + 16, 7, 1, '#e8e0f0');
    }
    box(c, x + 2, Y + 22, 28, 30, col);
    box(c, x + 2, Y + 21, 28, 6, '#fff8f0');
    r(c, x + 3, Y + 26, 26, 1, shade(col, -0.1));
    for (const qy of [33, 41]) r(c, x + 3, Y + qy, 26, 1, shade(col, -0.07));
    r(c, x + 16, Y + 27, 1, 24, shade(col, -0.07));
    box(c, x + 1, Y + 50, 30, 4, wood);
  },
  guitar(c, x, y) {
    pix(c, x, y - 12, GUITAR_ROWS, { ...STRINGED, b: '#e8a050', L: '#f2c48a', d: '#c88a4a', S: OUT, B: '#5a3620' });
  },
  cello(c, x, y) {
    pix(c, x, y - 14, CELLO_ROWS, { ...STRINGED, b: '#b07a4e', L: '#c58b5a', d: '#8a5a3c', f: OUT, B: '#f0d2a8', T: '#3a3448', v: '#a8a0b8' });
  },
  easel(c, x, y) {
    const Y = y - 14;
    r(c, x + 3, Y + 12, 2, 18, '#8a5a3c');
    r(c, x + 11, Y + 12, 2, 18, '#8a5a3c');
    r(c, x + 7, Y + 14, 2, 16, '#6e4630');
    box(c, x + 1, Y, 14, 15, '#fffaf3');
    r(c, x + 3, Y + 9, 10, 4, '#8fd0a8');
    disc(c, x + 10, Y + 5, 2, '#ffd34d');
    heart(c, x + 6, Y + 3, '#f4a6c8');
    r(c, x, Y + 14, 16, 2, '#b07a4e');
  },
  sofa(c, x, y, _t, col = '#9db4ee') {
    // Seen from a little above: tufted back, two seat cushions with their tops showing, rounded arms, wooden feet.
    const Y = y - 8;
    r(c, x + 5, Y + 21, 3, 3, '#5a3620');
    r(c, x + 40, Y + 21, 3, 3, '#5a3620');
    box(c, x + 3, Y, 42, 12, shade(col, -0.08));
    for (const bx of [x + 6, x + 25]) {
      box(c, bx, Y + 1, 17, 9, col);
      r(c, bx + 8, Y + 4, 1, 1, shade(col, -0.16));
    }
    box(c, x + 5, Y + 9, 38, 7, shade(col, 0.07));
    r(c, x + 24, Y + 10, 1, 5, shade(col, -0.08));
    box(c, x + 4, Y + 14, 40, 8, shade(col, -0.12));
    for (const ax of [x, x + 40]) {
      box(c, ax, Y + 5, 8, 17, shade(col, -0.04));
      r(c, ax + 1, Y + 6, 6, 3, shade(col, 0.1));
    }
    box(c, x + 8, Y + 4, 9, 8, '#e0b04c');
    r(c, x + 10, Y + 7, 5, 1, shade('#e0b04c', -0.12));
  },
  bonsai(c, x, y) {
    const Y = y - 4;
    r(c, x + 7, Y + 7, 2, 8, '#8a5a3c');
    r(c, x + 5, Y + 9, 3, 1, '#8a5a3c');
    for (const [a, b, rad] of [[5, 6, 3], [11, 5, 3], [8, 3, 3]]) disc(c, x + a, Y + b, rad + 1, OUT);
    for (const [a, b, rad] of [[5, 6, 3], [11, 5, 3], [8, 3, 3]]) sphere(c, x + a, Y + b, rad, '#6cbf7a', false);
    box(c, x + 2, Y + 14, 12, 6, '#7a6a8a');
    r(c, x + 3, Y + 15, 10, 1, '#9a8aaa');
  },
  wardrobe(c, x, y, _t, col = '#f0d2a8') {
    // A crown on top, two panelled doors with brass knobs, a plinth and little feet.
    const Y = y - 18;
    box(c, x, Y, 32, 5, shade(col, 0.04));
    box(c, x + 1, Y + 4, 30, 27, col);
    for (const dx of [x + 3, x + 17]) {
      box(c, dx, Y + 6, 12, 23, shade(col, 0.04));
      r(c, dx + 2, Y + 8, 8, 8, shade(col, -0.05));
      r(c, dx + 2, Y + 18, 8, 9, shade(col, -0.05));
    }
    r(c, x + 13, Y + 16, 1, 2, '#e8b43c');
    r(c, x + 18, Y + 16, 1, 2, '#e8b43c');
    box(c, x + 1, Y + 29, 30, 4, shade(col, -0.1));
    r(c, x + 3, Y + 32, 3, 2, '#5a3620');
    r(c, x + 26, Y + 32, 3, 2, '#5a3620');
  },
  aquarium(c, x, y, t) {
    const Y = y - 14;
    box(c, x, Y + 18, 32, 12, '#8a78b0');
    r(c, x + 15, Y + 20, 1, 8, shade('#8a78b0', -0.15));
    r(c, x + 12, Y + 23, 1, 2, '#ffe0a8');
    r(c, x + 19, Y + 23, 1, 2, '#ffe0a8');
    box(c, x + 1, Y, 30, 19, '#bfe9ff');
    r(c, x + 2, Y + 3, 28, 15, '#7ccfe8');
    r(c, x + 2, Y + 15, 28, 3, '#f2dca0');
    r(c, x + 6, Y + 16, 2, 1, '#e8a0b0');
    r(c, x + 20, Y + 16, 2, 1, '#b8a8e0');
    for (const k of [5, 25]) {
      for (let i = 0; i < 5; i++) r(c, x + k + ((Math.floor(t / 300) + i) % 2), Y + 13 - i * 2, 1, 2, '#5fbf7a');
    }
    const fish = (phase: number, fy: number, fc: string) => {
      const s = Math.sin(t / 1600 + phase);
      const fx = x + 5 + Math.round((s + 1) * 9);
      const right = Math.cos(t / 1600 + phase) > 0;
      r(c, fx, fy, 4, 3, fc);
      r(c, right ? fx - 2 : fx + 4, fy, 2, 3, shade(fc, -0.12));
      r(c, right ? fx + 2 : fx + 1, fy + 1, 1, 1, OUT);
    };
    fish(0, Y + 6, '#ff9a5a');
    fish(2, Y + 10, '#f4a6c8');
    for (let k = 0; k < 2; k++) r(c, x + 22 + k * 3, Y + 14 - Math.floor((t / 70 + k * 37) % 11), 1, 1, '#ffffff');
    r(c, x + 4, Y + 4, 1, 4, 'rgba(255,255,255,0.6)');
    r(c, x + 2, Y + 1, 28, 1, '#e8f6ff');
  },
  piano(c, x, y, _t, col = '#8a5a3c') { // upright: carved panel, sheet music, keys, gold pedals, little feet
    pix(c, x, y - 12, UPRIGHT_ROWS, { ...keysPal(col), g: shade(col, 0.2), d: shade(col, -0.1), M: '#cfeaf5', N: '#5a5070' });
  },
  // ---- kitchen ----
  counter(c, x, y, _t, col = '#d9a06a') {
    const Y = y - 6;
    box(c, x, Y + 4, 32, 18, col);
    box(c, x, Y + 2, 32, 4, '#e8e3dc');
    r(c, x + 15, Y + 7, 1, 14, shade(col, -0.2));
    r(c, x + 6, Y + 10, 4, 1, OUT);
    r(c, x + 22, Y + 10, 4, 1, OUT);
    box(c, x + 3, Y - 2, 6, 5, '#f4a6b8');
    r(c, x + 22, Y, 6, 2, '#d9a06a');
  },
  sink(c, x, y, t) {
    const Y = y - 6;
    box(c, x + 1, Y + 6, 14, 16, '#fffaf3');
    r(c, x + 3, Y + 7, 10, 3, '#cfe1f7');
    r(c, x + 7, Y + 1, 2, 6, '#a8a0b8');
    r(c, x + 7, Y + 1, 5, 1, '#a8a0b8');
    r(c, x + 7, Y + 12, 1, 9, shade('#fffaf3', -0.12));
    r(c, x + 11, Y + 3 + (Math.floor(t / 140) % 4), 1, 1, '#7fb2e8');
  },
  stove(c, x, y, t) {
    const Y = y - 6;
    box(c, x + 1, Y + 4, 14, 18, '#fffaf3');
    r(c, x + 2, Y + 5, 12, 3, '#3a3448');
    r(c, x + 3, Y + 6, 3, 1, '#e06a5a');
    box(c, x + 3, Y + 11, 10, 8, '#3a3448');
    r(c, x + 4, Y + 12, 8, 1, '#5a5070');
    for (const k of [3, 7, 11]) r(c, x + k, Y + 9, 1, 1, OUT);
    box(c, x + 8, Y, 6, 5, '#f48a8a');
    const s = Math.floor(t / 400) % 2;
    r(c, x + 10 + s, Y - 4, 1, 3, 'rgba(255,255,255,0.75)');
  },
  fridge(c, x, y, _t, col = '#cfe1f7') {
    const Y = y - 16;
    box(c, x + 1, Y, 14, 32, col);
    r(c, x + 2, Y + 11, 12, 1, shade(col, -0.2));
    r(c, x + 12, Y + 3, 1, 6, OUT);
    r(c, x + 12, Y + 14, 1, 8, OUT);
    r(c, x + 4, Y + 4, 2, 2, '#f48a8a');
    r(c, x + 7, Y + 5, 2, 2, '#ffd27a');
    box(c, x + 3, Y + 14, 5, 6, '#fffaf3');
    r(c, x + 4, Y + 16, 3, 1, '#9db4ee');
  },
  diningTable(c, x, y, _t, col = '#b07a4e') {
    // A deep plank top you look down on, a runner and a vase, a shaded apron and tapered legs.
    const Y = y - 4;
    box(c, x + 3, Y + 11, 3, 9, shade(col, -0.2));
    box(c, x + 26, Y + 11, 3, 9, shade(col, -0.2));
    box(c, x, Y + 1, 32, 10, shade(col, 0.05));
    for (const py of [4, 7]) r(c, x + 1, Y + py, 30, 1, shade(col, -0.03));
    box(c, x + 1, Y + 9, 30, 4, shade(col, -0.12));
    r(c, x + 9, Y + 2, 14, 7, '#fffaf3');
    r(c, x + 9, Y + 5, 14, 1, '#9fb47a');
    box(c, x + 14, Y - 3, 4, 7, '#9db4ee');
    r(c, x + 15, Y - 6, 2, 3, '#6cbf7a');
    r(c, x + 15, Y - 7, 2, 1, '#e8b43c');
  },
  barStool(c, x, y, _t, col = '#f4a6b8') {
    const Y = y - 4;
    r(c, x + 4, Y + 6, 1, 13, '#5a5070');
    r(c, x + 11, Y + 6, 1, 13, '#5a5070');
    r(c, x + 4, Y + 14, 8, 1, '#5a5070');
    box(c, x + 2, Y + 2, 12, 5, col);
  },
  microwave(c, x, y, t) {
    box(c, x + 1, y + 4, 14, 10, '#e8e3dc');
    r(c, x + 3, y + 6, 8, 6, '#3a3448');
    r(c, x + 12, y + 6, 1, 1, '#8fd0a8');
    r(c, x + 12, y + 8, 1, 3, '#a8a0b8');
  },
  teapot(c, x, y, t, col = '#9db4ee') {
    disc(c, x + 8, y + 10, 4, OUT);
    disc(c, x + 8, y + 10, 3, col);
    r(c, x + 12, y + 8, 3, 1, OUT);
    r(c, x + 1, y + 9, 3, 3, OUT);
    r(c, x + 7, y + 5, 2, 1, OUT);
    heart(c, x + 8, y + 9, '#fffaf3');
    r(c, x + 14, y + 4 + (Math.floor(t / 400) % 2), 1, 3, 'rgba(255,255,255,0.7)');
  },
  fruitBowl(c, x, y) {
    sphere(c, x + 5, y + 8, 2, '#f48a8a');
    sphere(c, x + 9, y + 7, 2, '#ffd27a');
    sphere(c, x + 11, y + 9, 2, '#8fd0a8');
    box(c, x + 2, y + 9, 12, 5, '#fffaf3');
    r(c, x + 3, y + 11, 10, 1, '#9db4ee');
  },
  cake(c, x, y, t) {
    box(c, x + 3, y + 7, 10, 7, '#fff4e6');
    r(c, x + 4, y + 8, 8, 2, '#f4a6b8');
    r(c, x + 5, y + 10, 1, 1, '#f4a6b8');
    r(c, x + 9, y + 10, 1, 2, '#f4a6b8');
    r(c, x + 8, y + 3, 1, 4, '#9db4ee');
    r(c, x + 8, y + 1 + (Math.floor(t / 200) % 2), 1, 2, '#ffd34d');
  },
  // ---- bathroom ----
  bathtub(c, x, y, t, col = '#f4a6b8') {
    const Y = y - 6;
    r(c, x + 3, Y + 20, 3, 2, '#d9a06a');
    r(c, x + 26, Y + 20, 3, 2, '#d9a06a');
    box(c, x, Y + 4, 32, 17, '#fffaf3');
    r(c, x + 3, Y + 6, 26, 5, '#a8dcf5');
    box(c, x + 1, Y + 11, 30, 9, col);
    for (let k = 0; k < 4; k++) disc(c, x + 7 + k * 6, Y + 5 - (Math.floor(t / 500 + k) % 2), 1, '#ffffff');
    r(c, x + 3, Y - 1, 2, 6, '#a8a0b8');
    r(c, x + 21, Y + 5, 3, 2, '#ffd34d');
  },
  toilet(c, x, y) {
    const Y = y - 8;
    box(c, x + 3, Y, 10, 9, '#fffaf3');
    r(c, x + 11, Y + 2, 1, 2, '#a8a0b8');
    box(c, x + 2, Y + 8, 12, 8, '#fffaf3');
    r(c, x + 3, Y + 9, 10, 2, '#e8e3dc');
    box(c, x + 5, Y + 15, 6, 8, '#fffaf3');
  },
  vanity(c, x, y, t, col = '#f0d2a8') {
    const Y = y - 14;
    disc(c, x + 8, Y + 5, 6, OUT);
    disc(c, x + 8, Y + 5, 5, '#d4f0fb');
    r(c, x + 5 + (Math.floor(t / 2500) % 2), Y + 2, 1, 4, '#ffffff');
    box(c, x + 1, Y + 12, 14, 18, col);
    r(c, x + 4, Y + 13, 8, 2, '#fffaf3');
    r(c, x + 7, Y + 20, 2, 1, OUT);
  },
  towelRack(c, x, y, _t, col = '#9db4ee') {
    const Y = y - 10;
    r(c, x + 2, Y, 2, 25, '#a8a0b8');
    r(c, x + 12, Y, 2, 25, '#a8a0b8');
    r(c, x + 2, Y + 1, 12, 1, '#a8a0b8');
    box(c, x + 3, Y + 1, 10, 11, col);
    r(c, x + 3, Y + 9, 10, 1, shade(col, 0.2));
    box(c, x + 4, Y + 12, 8, 7, '#fffaf3');
  },
  // ---- bedroom ----
  nightstand(c, x, y, t, col = '#d9a06a') {
    const Y = y - 4;
    r(c, x + 3, Y + 17, 2, 3, '#5a3620');
    r(c, x + 11, Y + 17, 2, 3, '#5a3620');
    box(c, x + 1, Y + 3, 14, 4, shade(col, 0.06));
    box(c, x + 2, Y + 6, 12, 12, col);
    box(c, x + 3, Y + 7, 10, 5, shade(col, 0.03));
    box(c, x + 3, Y + 12, 10, 5, shade(col, 0.03));
    r(c, x + 7, Y + 9, 2, 1, '#e8b43c');
    r(c, x + 7, Y + 14, 2, 1, '#e8b43c');
    box(c, x + 4, Y, 6, 5, '#f48a8a');
    r(c, x + 5, Y + 1, 4, 2, '#fffaf3');
    r(c, x + 7, Y + 1, 1, 1 + (Math.floor(t / 1000) % 2), OUT);
  },
  dresser(c, x, y, _t, col = '#f0d2a8') {
    // A top you can see, three rows of drawers with brass pulls, and tapered legs.
    const Y = y - 6;
    r(c, x + 3, Y + 21, 2, 2, '#5a3620');
    r(c, x + 27, Y + 21, 2, 2, '#5a3620');
    box(c, x, Y + 3, 32, 4, shade(col, 0.06));
    box(c, x + 1, Y + 6, 30, 16, col);
    for (const j of [7, 12, 17]) for (const dx of [x + 2, x + 16]) box(c, dx, Y + j, 14, 5, shade(col, 0.03));
    for (const k of [8, 22]) for (const j of [9, 14, 19]) r(c, x + k, Y + j, 2, 1, '#e8b43c');
    box(c, x + 4, Y, 7, 6, '#fffaf3');
    heart(c, x + 7, Y + 1, '#f4a6b8');
  },
  clothesRack(c, x, y) {
    const Y = y - 14;
    r(c, x + 2, Y + 1, 2, 29, '#a8a0b8');
    r(c, x + 28, Y + 1, 2, 29, '#a8a0b8');
    r(c, x + 2, Y + 1, 28, 2, '#a8a0b8');
    const cols = ['#f48a8a', '#7fb2e8', '#ffd27a', '#b89af0', '#8fd0a8'];
    cols.forEach((cc, k) => { r(c, x + 7 + k * 4, Y + 3, 1, 2, OUT); box(c, x + 5 + k * 4, Y + 5, 5, 13, cc); });
  },
  // ---- living room ----
  tv(c, x, y, t, col = '#b07a4e') {
    const Y = y - 14;
    box(c, x + 1, Y + 16, 30, 12, col);
    r(c, x + 3, Y + 21, 26, 1, shade(col, -0.2));
    box(c, x + 3, Y, 26, 17, '#2b2530');
    r(c, x + 5, Y + 2, 22, 12, ['#7fb2e8', '#f7b58a', '#b89af0'][Math.floor(t / 3000) % 3]);
    r(c, x + 5, Y + 10, 22, 4, '#6cbf7a');
    disc(c, x + 21, Y + 6, 2, '#ffd34d');
    r(c, x + 6, Y + 3, 1, 4, 'rgba(255,255,255,0.5)');
  },
  fireplace(c, x, y, t, _col?: string, _bare?: number, off = false) {
    const Y = y - 20;
    // Brick chimney breast, staggered courses with a few lighter and darker bricks.
    box(c, x, Y, 32, 31, '#b5523f');
    for (let row = 0; row < 7; row++) {
      const by = Y + 1 + row * 4;
      r(c, x + 1, by + 3, 30, 1, '#8a3a30');
      for (let bx = (row % 2) * 4; bx < 30; bx += 8) {
        r(c, x + 1 + bx, by, 1, 3, '#8a3a30');
        const tone = (row * 5 + bx) % 7;
        if (tone < 2) r(c, x + 2 + bx, by, Math.min(7, 29 - bx), 1, tone ? '#c96a52' : '#a2483a');
      }
    }
    // Arched opening: a ring of lighter bricks, then the dark firebox.
    const arch = (inset: number, top: number, col: string) => {
      const steps = [5, 3, 2, 1, 1, 0];
      for (let k = 0; k < 24 - top; k++) {
        const s = (steps[k] ?? 0) + inset;
        r(c, x + 4 + s, Y + top + k, 24 - s * 2, 1, col);
      }
    };
    arch(0, 3, OUT);
    arch(1, 4, '#d98a6a');
    for (let k = 0; k < 7; k++) r(c, x + 6 + k * 3 + (k > 3 ? 1 : 0), Y + 4 + [4, 2, 1, 0, 1, 2, 4][k], 1, 2, '#a85a48'); // seams between the arch bricks
    arch(3, 7, OUT);
    arch(4, 8, '#2b1418');
    const glow = 0.5 + 0.5 * Math.sin(t / 180) * Math.sin(t / 77);
    // A fireplace switched off is a dead firebox: no firelight on the back wall, no flames, no sparks, cold embers.
    r(c, x + 8, Y + 20, 16, 7, off ? '#241218' : glow > 0.5 ? '#5a2420' : '#4a1e1e'); // firelight on the back wall
    for (const [bx, by] of [[9, 14], [15, 14], [21, 14], [12, 18], [18, 18]]) r(c, x + bx, Y + by, 4, 1, '#3c1a1c');
    // Flames: a red edge, orange body, yellow heart and a pale core, each column flickering on its own.
    const base = Y + 26;
    if (!off) for (let i = 0; i < 14; i++) {
      const h = Math.max(0, Math.round((12 - Math.abs(i - 6.5) * 1.5) * (0.82 + 0.18 * Math.sin(t / 110 + i * 1.9)) + 1.4 * Math.sin(t / 63 + i * 2.7)));
      const fx = x + 9 + i;
      r(c, fx, base - h, 1, h, '#e0533a');
      if (i > 0 && i < 13 && h > 2) r(c, fx, base - h + 2, 1, h - 2, '#f28a3a');
      if (i > 2 && i < 11 && h > 5) r(c, fx, base - Math.round(h * 0.6), 1, Math.round(h * 0.6), '#ffd34d');
      if (i > 4 && i < 9 && h > 7) r(c, fx, base - Math.round(h * 0.3), 1, Math.round(h * 0.3), '#fff3b0');
    }
    // Sparks drifting up out of the flames.
    if (!off) for (let k = 0; k < 3; k++) {
      const p = (t / 1100 + k / 3) % 1;
      if (p < 0.75) r(c, x + 12 + k * 4 + Math.round(Math.sin(t / 200 + k * 2) * 1.5), base - 8 - Math.round(p * 10), 1, 1, p < 0.4 ? '#fff3b0' : '#ffb347');
    }
    // Logs, with their cut ends facing us.
    box(c, x + 8, base - 1, 16, 4, '#6a3a26');
    box(c, x + 10, base - 3, 12, 3, '#7a4a32');
    for (const lx of [9, 21]) { r(c, x + lx, base, 2, 2, '#c08a5a'); r(c, x + lx, base, 1, 1, '#e0b080'); }
    r(c, x + 12, base + 1, 8, 1, off ? '#3a2020' : glow > 0.3 ? '#f28a3a' : '#c0502e'); // embers between the logs
    // Hearth: a stone ledge that sticks out in front.
    box(c, x - 1, Y + 29, 34, 7, '#c66a54');
    r(c, x, Y + 30, 32, 2, '#d98a6a');
    for (let bx = 4; bx < 32; bx += 7) r(c, x + bx, Y + 32, 1, 3, '#9a4a3c');
  },
  floorCushion(c, x, y, _t, col = '#ffd27a') {
    box(c, x + 1, y + 6, 14, 9, col);
    r(c, x + 2, y + 7, 12, 1, shade(col, 0.15));
    r(c, x + 7, y + 10, 2, 1, shade(col, -0.2));
    for (const k of [1, 14]) r(c, x + k, y + 6, 1, 1, '#fffaf3');
  },
  standingFan(c, x, y, t) {
    const Y = y - 12;
    r(c, x + 7, Y + 10, 2, 16, '#a8a0b8');
    box(c, x + 3, y + 12, 10, 3, '#a8a0b8');
    disc(c, x + 8, Y + 6, 6, OUT);
    disc(c, x + 8, Y + 6, 5, '#e8f6ff');
    if (Math.floor(t / 70) % 2) { r(c, x + 3, Y + 6, 11, 1, '#9db4ee'); r(c, x + 8, Y + 1, 1, 11, '#9db4ee'); }
    else for (let k = -3; k <= 3; k++) { r(c, x + 8 + k, Y + 6 + k, 1, 1, '#9db4ee'); r(c, x + 8 + k, Y + 6 - k, 1, 1, '#9db4ee'); }
    r(c, x + 7, Y + 5, 2, 2, OUT);
  },
  grandClock(c, x, y, t, col = '#8a5a3c') {
    const Y = y - 20;
    box(c, x + 3, Y, 10, 36, col);
    disc(c, x + 8, Y + 6, 4, OUT);
    disc(c, x + 8, Y + 6, 3, '#fffaf3');
    r(c, x + 8, Y + 4, 1, 3, OUT);
    r(c, x + 8, Y + 6, 2, 1, OUT);
    r(c, x + 5, Y + 13, 6, 16, shade(col, -0.25));
    const px = Math.round(Math.sin(t / 500) * 2);
    r(c, x + 8 + px, Y + 14, 1, 10, '#ffd27a');
    disc(c, x + 8 + px, Y + 25, 1, '#ffd27a');
  },
  sideTable(c, x, y, _t, col = '#d9a06a') {
    const Y = y - 2;
    r(c, x + 3, Y + 9, 2, 9, shade(col, -0.2));
    r(c, x + 11, Y + 9, 2, 9, shade(col, -0.2));
    r(c, x + 4, Y + 14, 8, 1, shade(col, -0.2));
    box(c, x + 1, Y + 1, 14, 7, shade(col, 0.05));
    box(c, x + 2, Y + 6, 12, 4, shade(col, -0.12));
  },
  // ---- games and music ----
  arcade(c, x, y, t, col = '#b89af0') {
    const Y = y - 18;
    box(c, x + 1, Y, 14, 34, col);
    r(c, x + 2, Y + 1, 12, 4, '#ffd27a');
    box(c, x + 3, Y + 6, 10, 9, '#2b2530');
    r(c, x + 4 + (Math.floor(t / 300) % 6), Y + 8, 2, 2, '#8fd0a8');
    r(c, x + 8, Y + 12 - (Math.floor(t / 150) % 3), 1, 1, '#f48a8a');
    r(c, x + 2, Y + 16, 12, 3, shade(col, -0.2));
    r(c, x + 5, Y + 14, 1, 3, OUT);
    r(c, x + 9, Y + 17, 1, 1, '#f48a8a');
    r(c, x + 11, Y + 17, 1, 1, '#7fb2e8');
  },
  gameConsole(c, x, y, t) {
    box(c, x + 2, y + 9, 12, 5, '#3a3448');
    r(c, x + 4, y + 11, 1, 1, Math.floor(t / 800) % 2 ? '#8fd0a8' : '#5a5070');
    box(c, x + 5, y + 5, 7, 4, '#7a7090');
    r(c, x + 6, y + 6, 1, 1, OUT);
    r(c, x + 10, y + 6, 1, 1, '#f48a8a');
  },
  speaker(c, x, y, t) {
    const Y = y - 10;
    box(c, x + 3, Y, 10, 26, '#3a3448');
    disc(c, x + 8, Y + 6, 3, '#5a5070');
    disc(c, x + 8, Y + 6, 1, OUT);
    const p = Math.floor(t / 250) % 2;
    disc(c, x + 8, Y + 16, 4 + p, '#5a5070');
    disc(c, x + 8, Y + 16, 2, OUT);
  },
  drumKit(c, x, y, _t, col = '#f48a8a') {
    const Y = y - 10;
    r(c, x + 4, Y + 3, 1, 20, '#a8a0b8');
    r(c, x + 27, Y + 3, 1, 20, '#a8a0b8');
    r(c, x + 1, Y + 2, 8, 1, '#ffd34d');
    r(c, x + 23, Y + 2, 8, 1, '#ffd34d');
    disc(c, x + 8, Y + 10, 4, OUT);
    disc(c, x + 8, Y + 10, 3, col);
    disc(c, x + 24, Y + 10, 4, OUT);
    disc(c, x + 24, Y + 10, 3, col);
    disc(c, x + 16, Y + 17, 8, OUT);
    disc(c, x + 16, Y + 17, 7, '#fffaf3');
    disc(c, x + 16, Y + 17, 5, col);
    heart(c, x + 16, Y + 15, '#fffaf3');
  },
  synth(c, x, y, t) {
    const Y = y - 8;
    r(c, x + 6, Y + 12, 2, 12, '#5a5070');
    r(c, x + 24, Y + 12, 2, 12, '#5a5070');
    box(c, x, Y + 3, 32, 10, '#3a3448');
    r(c, x + 2, Y + 8, 28, 4, '#fffaf3');
    for (let k = 0; k < 7; k++) r(c, x + 4 + k * 4, Y + 8, 2, 2, OUT);
    for (let k = 0; k < 5; k++) r(c, x + 4 + k * 3, Y + 5, 1, 1, ['#ffd27a', '#f48a8a', '#8fd0a8'][k % 3]);
    r(c, x + 22 + (Math.floor(t / 200) % 6), Y + 5, 1, 1, '#7fb2e8');
  },
  djDeck(c, x, y, t) {
    const Y = y - 6;
    box(c, x, Y + 6, 32, 16, '#3a3448');
    const rgb = ['#f48a8a', '#ffd27a', '#8fd0a8', '#7fb2e8', '#b89af0'];
    r(c, x + 2, Y + 18, 28, 1, rgb[Math.floor(t / 200) % rgb.length]);
    for (const px of [8, 24]) {
      disc(c, x + px, Y + 9, 5, OUT);
      disc(c, x + px, Y + 9, 4, '#2b2530');
      const a = t / 200;
      r(c, x + px + Math.round(Math.cos(a) * 3), Y + 9 + Math.round(Math.sin(a) * 2), 1, 1, '#fffaf3');
    }
    r(c, x + 14, Y + 3, 4, 8, '#5a5070');
    r(c, x + 15, Y + 4 + (Math.floor(t / 300) % 5), 2, 1, '#ffd27a');
  },
  telescope(c, x, y, t, col = '#9db4ee') {
    const Y = y - 14;
    r(c, x + 3, Y + 14, 1, 14, '#5a5070');
    r(c, x + 12, Y + 14, 1, 14, '#5a5070');
    r(c, x + 8, Y + 14, 1, 14, '#5a5070');
    for (let k = 0; k < 8; k++) r(c, x + 3 + k, Y + 12 - k, 5, 3, col);
    r(c, x + 9, Y + 4, 5, 1, shade(col, 0.2));
    r(c, x + 1, Y + 13, 3, 2, OUT);
    if (Math.floor(t / 900) % 2) r(c, x + 14, Y, 1, 1, '#fff3b0');
  },
  poolTable(c, x, y, _t, col = '#8a5a3c') {
    const Y = y - 6;
    for (const lx of [3, 42]) r(c, x + lx, Y + 32, 3, 6, OUT);
    box(c, x, Y + 4, 48, 30, col);
    r(c, x + 3, Y + 7, 42, 24, '#4f9a6a');
    for (const [px, py] of [[3, 7], [23, 6], [43, 7], [3, 29], [23, 30], [43, 29]]) r(c, x + px, Y + py, 2, 2, OUT);
    disc(c, x + 12, Y + 19, 1, '#fffaf3');
    const balls = ['#ffd27a', '#f48a8a', '#7fb2e8', '#b89af0', '#f28a3a', '#2b2530'];
    balls.forEach((b, k) => { const row = k < 1 ? 0 : k < 3 ? 1 : 2; const i = k < 1 ? 0 : k < 3 ? k - 1 : k - 3; disc(c, x + 30 + row * 3 + 1, Y + 18 - row * 2 + i * 3 + 1, 1, b); disc(c, x + 30 + row * 3 + 1, Y + 18 - row * 2 + i * 3, 1, '#fff8'); });
    r(c, x + 8, Y + 22, 20, 1, '#f0d2a8');
    // Cue stick leaning on left rail
    r(c, x + 2, Y + 2, 2, 26, '#b07a4e');
    r(c, x + 2, Y + 1, 1, 1, '#fff4e6');
    r(c, x + 3, Y + 1, 1, 1, '#fff4e6');
    r(c, x + 2, Y + 28, 2, 1, '#5a3620');
  },
  foosball(c, x, y, t) {
    const Y = y - 8;
    r(c, x + 3, Y + 18, 2, 6, OUT);
    r(c, x + 27, Y + 18, 2, 6, OUT);
    box(c, x, Y + 4, 32, 15, '#8a5a3c');
    r(c, x + 2, Y + 6, 28, 11, '#6cbf7a');
    r(c, x + 15, Y + 6, 1, 11, '#a8e6a0');
    for (let k = 0; k < 4; k++) {
      r(c, x + 6 + k * 7, Y + 3, 1, 15, '#a8a0b8');
      r(c, x + 5 + k * 7, Y + 9, 3, 3, k % 2 ? '#f48a8a' : '#7fb2e8');
    }
    disc(c, x + 16 + Math.round(Math.sin(t / 300) * 8), Y + 11, 1, '#fffaf3');
  },
  trampoline(c, x, y, _t, col = '#8fd0a8') {
    for (const lx of [3, 27]) r(c, x + lx, y + 26, 2, 4, OUT);
    box(c, x + 1, y + 4, 30, 24, col);
    r(c, x + 4, y + 7, 24, 18, '#3a3448');
    for (let k = 0; k < 9; k++) { r(c, x + 3 + k * 3, y + 5, 1, 1, '#fffaf3'); r(c, x + 3 + k * 3, y + 26, 1, 1, '#fffaf3'); }
    r(c, x + 8, y + 10, 16, 1, '#4a4458');
  },
  // ---- more plants ----
  palm(c, x, y, _t, col = '#e8956e') {
    const Y = y - 16;
    r(c, x + 7, Y + 8, 2, 18, '#b07a4e');
    for (let k = 0; k < 5; k++) r(c, x + 7, Y + 10 + k * 3, 2, 1, '#8a5a3c');
    r(c, x + 1, Y + 5, 7, 2, '#4f9a6a');
    r(c, x + 8, Y + 5, 7, 2, '#4f9a6a');
    r(c, x + 3, Y + 2, 5, 2, '#6cbf7a');
    r(c, x + 8, Y + 2, 5, 2, '#6cbf7a');
    r(c, x + 6, Y, 4, 3, '#6cbf7a');
    r(c, x, Y + 7, 2, 3, '#4f9a6a');
    r(c, x + 14, Y + 7, 2, 3, '#4f9a6a');
    disc(c, x + 7, Y + 8, 1, '#8a5a3c');
    box(c, x + 4, Y + 24, 8, 8, col);
  },
  tulips(c, x, y, _t, col = '#9db4ee') {
    const Y = y - 8;
    for (const k of [5, 8, 11]) r(c, x + k, Y + 3, 1, 10, '#4f9a6a');
    box(c, x + 3, Y, 4, 5, '#f48a8a');
    box(c, x + 6, Y - 2, 4, 5, '#ffd27a');
    box(c, x + 9, Y + 1, 4, 5, '#b89af0');
    box(c, x + 3, Y + 12, 10, 10, col);
    r(c, x + 4, Y + 13, 8, 1, shade(col, 0.15));
  },
  fig(c, x, y, _t, col = '#fffaf3') {
    const Y = y - 16;
    r(c, x + 7, Y + 12, 2, 12, '#8a5a3c');
    const leaves = [[8, 6, 5], [4, 10, 4], [12, 10, 4], [5, 3, 3], [11, 3, 3]];
    for (const [a, b, rad] of leaves) disc(c, x + a, Y + b, rad + 1, OUT);
    for (const [a, b, rad] of leaves) sphere(c, x + a, Y + b, rad, '#3f8a5a', false);
    box(c, x + 3, Y + 22, 10, 10, col);
  },
  terrarium(c, x, y) {
    sphere(c, x + 8, y + 8, 4, '#d4f0fb');
    r(c, x + 5, y + 10, 6, 2, '#8a5a3c');
    r(c, x + 6, y + 7, 2, 3, '#6cbf7a');
    r(c, x + 9, y + 8, 1, 2, '#8fd0a8');
    r(c, x + 6, y + 5, 1, 1, '#ffffff');
    box(c, x + 3, y + 12, 10, 3, '#b07a4e');
  },
  succulent(c, x, y, _t, col = '#f2b48a') {
    box(c, x + 5, y + 9, 6, 5, col);
    sphere(c, x + 8, y + 8, 3, '#8fd0a8');
    r(c, x + 5, y + 8, 1, 1, '#f4a6b8');
  },
  // ---- seasonal ----
  pumpkin(c, x, y, t) {
    sphere(c, x + 8, y + 9, 5, '#f28a3a');
    r(c, x + 5, y + 5, 1, 9, '#d9702a');
    r(c, x + 10, y + 5, 1, 9, '#d9702a');
    // Tapered stem with vine curl
    r(c, x + 7, y + 1, 2, 2, '#4f9a6a');
    r(c, x + 7, y + 3, 1, 2, '#4f9a6a');
    r(c, x + 8, y + 2, 2, 1, '#6cbf7a');
    r(c, x + 9, y + 1, 1, 1, '#6cbf7a');
    const glow = Math.floor(t / 300) % 3 ? '#ffd34d' : '#fff3b0';
    r(c, x + 5, y + 7, 2, 2, glow);
    r(c, x + 9, y + 7, 2, 2, glow);
    r(c, x + 5, y + 11, 6, 1, glow);
    r(c, x + 6, y + 12, 1, 1, glow);
    r(c, x + 9, y + 12, 1, 1, glow);
  },
  christmasTree(c, x, y, t) {
    const Y = y - 20;
    for (const [top, half] of [[2, 4], [8, 6], [14, 7]]) {
      for (let i = 0; i < 7; i++) {
        const w = Math.round((half * (i + 1)) / 7);
        r(c, x + 8 - w - 1, Y + top + i, w * 2 + 2, 1, OUT);
        r(c, x + 8 - w, Y + top + i, w * 2, 1, i % 3 ? '#4f9a6a' : '#6cbf7a');
      }
    }
    const lights = ['#f48a8a', '#ffd34d', '#7fb2e8', '#f4a6c8'];
    [[6, 6], [10, 11], [5, 13], [9, 17], [4, 19], [12, 19]].forEach(([a, b], k) => r(c, x + a, Y + b, 1, 1, lights[(k + Math.floor(t / 400)) % 4]));
    r(c, x + 7, Y - 1, 2, 3, '#ffd34d');
    r(c, x + 6, Y, 4, 1, '#ffd34d');
    r(c, x + 7, Y + 21, 2, 3, '#8a5a3c');
    box(c, x + 4, Y + 24, 8, 6, '#e06a5a');
  },
  snowman(c, x, y) {
    const Y = y - 12;
    sphere(c, x + 8, Y + 20, 5, '#fffaf3');
    sphere(c, x + 8, Y + 10, 3, '#fffaf3');
    r(c, x + 6, Y + 9, 1, 1, OUT);
    r(c, x + 9, Y + 9, 1, 1, OUT);
    r(c, x + 8, Y + 11, 3, 1, '#f28a3a');
    r(c, x + 4, Y + 14, 8, 2, '#f48a8a');
    r(c, x + 10, Y + 16, 2, 3, '#f48a8a');
    box(c, x + 5, Y + 2, 6, 5, '#3a3448');
    r(c, x + 4, Y + 6, 8, 1, '#3a3448');
    for (const k of [18, 21]) r(c, x + 8, Y + k, 1, 1, OUT);
  },
  giftBox(c, x, y, _t, col = '#b89af0') {
    box(c, x + 3, y + 6, 10, 8, col);
    r(c, x + 7, y + 6, 2, 8, '#fffaf3');
    r(c, x + 3, y + 9, 10, 1, '#fffaf3');
    r(c, x + 5, y + 4, 2, 2, '#fffaf3');
    r(c, x + 9, y + 4, 2, 2, '#fffaf3');
  },
};

// Extra styles: ALT[item][s - 1] draws style s (style 0 is the item's own DRAW entry).
const ALT: Record<string, Draw[]> = {
  guitar: [(c, x, y) => pix(c, x, y - 12, ELECTRIC_ROWS, { ...STRINGED, R: '#e06a5a', D: '#a04a3a', p: '#a8a0b8', B: '#3a3448' })],
  piano: [(c, x, y, _t, col = '#8a5a3c') => pix(c, x, y - 12, GRAND_ROWS, { ...keysPal(col), G: '#e8b43c', s: '#a8a0b8' })],
  tv: [
    (c, x, y, _t, col = '#b07a4e') => { // modern: thin black frame, slim splayed metal legs, glowing screen
      const Y = y - 16;
      box(c, x + 4, Y + 20, 40, 4, '#2b2530');
      r(c, x + 4, Y + 18, 2, 4, '#5a5070');
      r(c, x + 42, Y + 18, 2, 4, '#5a5070');
      box(c, x + 2, Y + 2, 44, 16, '#1a1620');
      const glow = ['#7fb2e8', '#f7b58a', '#b89af0'][Math.floor(_t / 3000) % 3];
      box(c, x + 5, Y + 4, 38, 12, shade(glow, 0.3));
      r(c, x + 6, Y + 6, 36, 4, shade(glow, -0.2));
      r(c, x + 6, Y + 10, 36, 2, shade(col, -0.1));
      disc(c, x + 21, Y + 7, 2, '#ffd34d');
      r(c, x + 8, Y + 4, 1, 4, 'rgba(255,255,255,0.5)');
    },
    (c, x, y, _t, col = '#b07a4e') => { // entertainment center: tall wood unit, side shelves, speakers
      const Y = y - 20;
      box(c, x, Y, 48, 34, col);
      r(c, x + 1, Y + 1, 46, 2, shade(col, 0.15));
      // left shelf
      box(c, x + 2, Y + 6, 18, 20, shade(col, -0.1));
      r(c, x + 3, Y + 7, 16, 1, shade(col, -0.2));
      r(c, x + 3, Y + 14, 16, 1, shade(col, -0.2));
      // right shelf
      box(c, x + 28, Y + 6, 18, 20, shade(col, -0.1));
      r(c, x + 29, Y + 7, 16, 1, shade(col, -0.2));
      r(c, x + 29, Y + 14, 16, 1, shade(col, -0.2));
      // center screen
      box(c, x + 10, Y + 8, 28, 20, '#2b2530');
      const glow = ['#7fb2e8', '#f7b58a', '#b89af0'][Math.floor(_t / 3000) % 3];
      box(c, x + 12, Y + 10, 24, 14, shade(glow, 0.3));
      r(c, x + 14, Y + 12, 20, 4, shade(glow, -0.2));
      r(c, x + 14, Y + 16, 20, 2, shade(col, -0.1));
      disc(c, x + 22, Y + 13, 2, '#ffd34d');
      // speakers flanking the screen
      r(c, x + 5, Y + 12, 4, 4, '#2b2530');
      r(c, x + 39, Y + 12, 4, 4, '#2b2530');
      r(c, x + 6, Y + 13, 2, 2, shade(col, 0.1));
      r(c, x + 40, Y + 13, 2, 2, shade(col, 0.1));
      // base plinth
      box(c, x + 4, Y + 28, 40, 6, shade(col, -0.15));
      r(c, x + 4, Y + 28, 40, 1, shade(col, -0.25));
    },
  ],
  sofa: [
    (c, x, y, _t, col = '#9db4ee') => { // modern: low, square, dark legs
      const Y = y - 6;
      r(c, x + 4, Y + 20, 2, 4, '#3a3448');
      r(c, x + 42, Y + 20, 2, 4, '#3a3448');
      box(c, x + 2, Y, 44, 12, shade(col, -0.05));
      box(c, x + 2, Y + 10, 44, 11, col);
      r(c, x + 17, Y + 11, 1, 9, shade(col, -0.15));
      r(c, x + 31, Y + 11, 1, 9, shade(col, -0.15));
      box(c, x, Y + 4, 5, 17, shade(col, -0.15));
      box(c, x + 43, Y + 4, 5, 17, shade(col, -0.15));
      box(c, x + 34, Y + 3, 8, 7, '#ffd27a');
    },
    (c, x, y, _t, col = '#b07a4e') => { // chesterfield: tufted back, rolled arms
      const Y = y - 8;
      r(c, x + 5, Y + 21, 3, 3, OUT);
      r(c, x + 40, Y + 21, 3, 3, OUT);
      box(c, x + 3, Y, 42, 14, shade(col, -0.08));
      for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) r(c, x + 9 + i * 6 + j * 3, Y + 3 + j * 4, 1, 1, shade(col, -0.3));
      box(c, x + 4, Y + 11, 40, 10, col);
      r(c, x + 5, Y + 15, 38, 1, shade(col, -0.15));
      box(c, x, Y + 9, 8, 13, shade(col, -0.1));
      box(c, x + 40, Y + 9, 8, 13, shade(col, -0.1));
      disc(c, x + 4, Y + 9, 4, OUT);
      disc(c, x + 4, Y + 9, 3, shade(col, 0.08));
      disc(c, x + 44, Y + 9, 4, OUT);
      disc(c, x + 44, Y + 9, 3, shade(col, 0.08));
    },
  ],
  armchair: [
    (c, x, y, _t, col = '#9db4ee') => { // wingback
      const Y = y - 8;
      r(c, x + 3, Y + 22, 2, 2, OUT);
      r(c, x + 11, Y + 22, 2, 2, OUT);
      box(c, x + 2, Y, 12, 15, col);
      for (let k = 0; k < 3; k++) r(c, x + 4 + k * 4, Y + 2, 1, 11, shade(col, 0.12));
      box(c, x, Y + 3, 4, 12, shade(col, -0.12));
      box(c, x + 12, Y + 3, 4, 12, shade(col, -0.12));
      box(c, x + 1, Y + 13, 14, 9, shade(col, -0.05));
    },
    (c, x, y, _t, col = '#fffaf3') => { // egg chair on a stand
      r(c, x + 7, y + 9, 2, 5, '#5a5070');
      r(c, x + 3, y + 13, 10, 2, '#5a5070');
      disc(c, x + 8, y + 2, 8, OUT);
      disc(c, x + 8, y + 2, 7, col);
      disc(c, x + 8, y + 3, 5, shade(col, -0.12));
      box(c, x + 4, y + 4, 8, 4, '#f4a6b8');
    },
  ],
  bed: [
    (c, x, y, t, col = '#f4a6b8') => { // canopy
      DRAW.bed(c, x, y, t, col);
      for (const px of [0, 30]) { r(c, x + px, y - 24, 2, 24, '#c58b5a'); r(c, x + px, y + 38, 2, 9, '#c58b5a'); }
      box(c, x - 1, y - 26, 34, 5, '#fffaf3');
      for (let k = 0; k < 8; k++) r(c, x + 1 + k * 4, y - 21, 2, 2, col);
      r(c, x + 2, y - 21, 3, 20, 'rgba(255,250,243,0.7)');
      r(c, x + 27, y - 21, 3, 20, 'rgba(255,250,243,0.7)');
    },
    (c, x, y, _t, col = '#8fd0a8') => { // futon: low mattress on a slatted frame
      box(c, x, y + 4, 32, 44, '#c8935f');
      box(c, x + 1, y + 2, 30, 42, '#fff8f0');
      box(c, x + 4, y + 4, 24, 8, '#ffffff');
      box(c, x + 1, y + 16, 30, 28, col);
      for (let k = 0; k < 4; k++) r(c, x + 2, y + 21 + k * 6, 28, 1, shade(col, 0.15));
    },
  ],
  lamp: [
    (c, x, y, t, col = '#f48a8a') => { // lava lamp
      const Y = y - 10;
      box(c, x + 4, Y + 19, 8, 7, '#5a5070');
      box(c, x + 5, Y + 3, 6, 17, '#3a3448');
      r(c, x + 6, Y + 5, 4, 14, shade(col, -0.3));
      disc(c, x + 8, Y + 17 - (Math.floor(t / 300) % 11), 1, col);
      disc(c, x + 8, Y + 7 + (Math.floor(t / 420) % 9), 1, shade(col, 0.15));
      box(c, x + 5, Y, 6, 4, '#5a5070');
    },
    (c, x, y, t) => { // paper lantern on a stand
      const Y = y - 12;
      r(c, x + 7, Y + 14, 2, 14, '#8a5a3c');
      box(c, x + 4, y + 12, 8, 3, '#8a5a3c');
      disc(c, x + 8, Y + 7, 7, OUT);
      sphere(c, x + 8, Y + 7, 6, '#fff4e6', false);
      disc(c, x + 8, Y + 7, 3, Math.floor(t / 700) % 2 ? '#ffe8b0' : '#ffeec4');
      r(c, x + 2, Y + 4, 12, 1, '#ead9c4');
      r(c, x + 2, Y + 10, 12, 1, '#ead9c4');
    },
  ],
  plant: [
    (c, x, y, _t, col = '#fffaf3') => { // monstera
      const Y = y - 8;
      const leaves = [[5, 7, 4], [11, 6, 4], [8, 2, 3]];
      for (const [a, b, rad] of leaves) disc(c, x + a, Y + b, rad + 1, OUT);
      for (const [a, b, rad] of leaves) sphere(c, x + a, Y + b, rad, '#3f8a5a', false);
      box(c, x + 4, Y + 14, 8, 10, col);
      r(c, x + 5, Y + 15, 6, 1, shade(col, -0.1));
    },
    (c, x, y, _t, col = '#7a6a8a') => { // snake plant
      const Y = y - 8;
      for (const [k, top] of [[3, 5], [6, 0], [9, 3], [12, 7]]) {
        box(c, x + k, Y + top, 3, 18 - top, '#4f9a6a');
        r(c, x + k + 1, Y + top + 2, 1, 12 - top, '#c8e070');
      }
      box(c, x + 3, Y + 15, 10, 9, col);
    },
  ],
  rug: [
    (c, x, y, _t, col = '#9db4ee') => { // stripes
      box(c, x + 3, y + 2, 42, 28, col);
      for (let k = 0; k < 6; k++) r(c, x + 4, y + 4 + k * 4, 40, 2, shade(col, k % 2 ? 0.18 : -0.04));
      for (let k = 0; k < 13; k++) { r(c, x + 1, y + 4 + k * 2, 2, 1, '#fff4e6'); r(c, x + 45, y + 4 + k * 2, 2, 1, '#fff4e6'); }
    },
    (c, x, y, _t, col = '#8fd0a8') => { // checks
      box(c, x + 3, y + 2, 42, 28, col);
      for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) r(c, x + 4 + i * 4, y + 4 + j * 4, 4, 4, shade(col, 0.2));
    },
  ],
  bookshelf: [
    (c, x, y, _t, col = '#d9a06a') => { // ladder shelf
      const Y = y - 16;
      r(c, x + 2, Y, 2, 32, col);
      r(c, x + 28, Y, 2, 32, col);
      const colors = ['#f48a8a', '#7fb2e8', '#ffd27a', '#b89af0'];
      for (let s = 0; s < 4; s++) {
        const sy = Y + 6 + s * 7;
        r(c, x + 1, sy, 30, 2, shade(col, -0.15));
        if (s === 0) { r(c, x + 8, sy - 4, 3, 4, '#6cbf7a'); r(c, x + 7, sy - 1, 5, 1, '#d97a55'); }
        else if (s === 2) box(c, x + 16, sy - 5, 6, 5, '#fffaf3');
        else for (let i = 0; i < 4; i++) r(c, x + 6 + i * 3 + s * 2, sy - 5, 2, 5, colors[(i + s) % 4]);
      }
    },
    (c, x, y, _t, col = '#fffaf3') => { // cubbies with bins
      const Y = y - 16;
      box(c, x, Y + 2, 32, 30, col);
      const bins = ['#f4a6b8', '#9db4ee', '#ffd27a', '#8fd0a8', '#b89af0'];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        r(c, x + 2 + i * 10, Y + 4 + j * 9, 8, 7, shade(col, -0.25));
        if ((i + j) % 2 === 0) { box(c, x + 2 + i * 10, Y + 6 + j * 9, 8, 5, bins[(i * 3 + j) % 5]); r(c, x + 5 + i * 10, Y + 7 + j * 9, 2, 1, '#fffaf3'); }
      }
    },
  ],
  wardrobe: [
    (c, x, y, t, col = '#fffaf3') => { // mirrored doors
      DRAW.wardrobe(c, x, y, t, col);
      r(c, x + 5, y - 11, 7, 22, '#d4f0fb');
      r(c, x + 20, y - 11, 7, 22, '#d4f0fb');
      r(c, x + 6 + (Math.floor(t / 2500) % 2), y - 9, 1, 7, '#ffffff');
      r(c, x + 21, y - 9, 1, 4, '#ffffff');
    },
    (c, x, y, _t, col = '#8a5a3c') => { // sliding panels
      const Y = y - 18;
      box(c, x, Y, 32, 34, col);
      r(c, x + 1, Y + 1, 30, 2, shade(col, 0.1));
      for (const k of [11, 21]) r(c, x + k, Y + 3, 1, 29, shade(col, -0.25));
      for (let k = 0; k < 3; k++) r(c, x + 3 + k * 10, Y + 10, 6, 1, shade(col, 0.12));
      r(c, x + 9, Y + 15, 1, 5, OUT);
      r(c, x + 23, Y + 15, 1, 5, OUT);
    },
  ],
  coffeeTable: [
    (c, x, y) => { // glass top on a metal frame
      const Y = y - 2;
      r(c, x + 3, Y + 9, 2, 9, '#7a7090');
      r(c, x + 27, Y + 9, 2, 9, '#7a7090');
      r(c, x + 3, Y + 14, 26, 2, '#7a7090');
      box(c, x + 8, Y + 11, 8, 3, '#f4a6b8');
      box(c, x + 1, Y + 2, 30, 8, '#cfeaf5');
      r(c, x + 4, Y + 3, 8, 1, '#ffffff');
    },
    (c, x, y, _t, col = '#f0d2a8') => { // round pedestal
      const Y = y - 2;
      r(c, x + 14, Y + 10, 4, 8, shade(col, -0.2));
      r(c, x + 10, Y + 16, 12, 2, shade(col, -0.2));
      for (let i = 0; i < 9; i++) {
        const hw = Math.round(14 * Math.sqrt(1 - ((i - 4) / 4.6) ** 2));
        r(c, x + 15 - hw, Y + 2 + i, hw * 2 + 2, 1, i === 0 || i === 8 ? OUT : i > 5 ? shade(col, -0.1) : col);
        r(c, x + 14 - hw, Y + 2 + i, 1, 1, OUT);
        r(c, x + 17 + hw, Y + 2 + i, 1, 1, OUT);
      }
      box(c, x + 13, Y, 5, 5, '#fff4e6');
    },
  ],
};

// ---------- using things ----------
// Characters standing in front of a piece of furniture (use) and what floats around them while they do it.
type Fx = 'note' | 'heart' | 'spark' | 'bubble' | 'steam' | 'drop' | 'flake' | 'star';
const USE_LOOK: Record<string, { back?: boolean; fx: Fx; col: string; prop?: string; bob?: boolean }> = {
  water: { back: true, fx: 'drop', col: '#7fb2e8', prop: 'can' },
  read: { fx: 'spark', col: '#ffd34d', prop: 'book' },
  strum: { fx: 'note', col: '#b89af0', prop: 'guitar', bob: true },
  music: { back: true, fx: 'note', col: '#f48a8a', bob: true },
  drum: { back: true, fx: 'star', col: '#ffd34d', bob: true },
  dj: { back: true, fx: 'note', col: '#7fb2e8', bob: true },
  dance: { fx: 'note', col: '#f4a6c8', bob: true },
  paint: { back: true, fx: 'spark', col: '#f48a8a', prop: 'brush' },
  primp: { back: true, fx: 'heart', col: '#f4a6c8' },
  feed: { back: true, fx: 'flake', col: '#ffd27a' },
  cook: { back: true, fx: 'steam', col: '#ffffff', prop: 'pan' },
  snack: { fx: 'heart', col: '#f48a8a', prop: 'cup' },
  wash: { back: true, fx: 'bubble', col: '#cfeaf5' },
  dress: { back: true, fx: 'spark', col: '#b89af0' },
  game: { back: true, fx: 'star', col: '#8fd0a8', prop: 'pad' },
  warm: { back: true, fx: 'spark', col: '#f28a3a' },
  stargaze: { back: true, fx: 'star', col: '#fff3b0' },
  play: { back: true, fx: 'spark', col: '#ffd27a' },
  wind: { back: true, fx: 'spark', col: '#ffd27a' },
  hug: { fx: 'heart', col: '#f48a8a' },
  tea: { fx: 'steam', col: '#ffffff', prop: 'cup' },
  cool: { back: true, fx: 'flake', col: '#cfeaf5' },
  admire: { back: true, fx: 'heart', col: '#f4a6c8' },
};

function particle(c: Ctx, fx: Fx, x: number, y: number, col: string) {
  if (fx === 'note') { r(c, x, y - 3, 1, 4, col); r(c, x - 2, y, 3, 2, col); r(c, x + 1, y - 3, 2, 1, col); }
  else if (fx === 'heart') heart(c, x, y, col);
  else if (fx === 'bubble') { r(c, x - 1, y, 3, 1, col); r(c, x - 1, y + 2, 3, 1, col); r(c, x - 2, y + 1, 1, 1, col); r(c, x + 2, y + 1, 1, 1, col); }
  else if (fx === 'steam') { r(c, x, y, 1, 2, col); r(c, x + 1, y - 2, 1, 2, col); }
  else if (fx === 'drop') { r(c, x, y, 1, 2, col); r(c, x, y + 2, 1, 1, shade(col, -0.15)); }
  else if (fx === 'flake') r(c, x, y, 1, 1, col);
  else if (fx === 'star') { r(c, x - 1, y, 3, 1, col); r(c, x, y - 1, 1, 3, col); }
  else { r(c, x - 1, y, 3, 1, col); r(c, x, y - 1, 1, 3, col); r(c, x, y, 1, 1, '#ffffff'); }
}

// ---------- singing ----------
// The stage light behind a singer: a soft cone from above, a bright pool on their tile, and a halo around the head.
// Drawn as its own sprite in front of the room but behind the singer, so the mic stand and notes stay crisp.
export function drawSingSpotlight(c: Ctx, x: number, y: number, t: number, duet = false) {
  const bright = 0.85 + 0.15 * Math.sin(t / 380);
  c.save();
  for (let i = 0; i < 34; i++) {
    const yy = y - 34 + i;
    const w = 2 + (i / 34) * (duet ? 18 : 15);
    const x0 = x + 8 - w / 2;
    c.fillStyle = '#fff0d2';
    c.globalAlpha = (i % 2 ? 0.08 : 0.13) * bright;
    c.fillRect(Math.round(x0), yy, Math.round(w), 1);
    c.globalAlpha = 0.26 * bright;
    c.fillRect(Math.round(x0), yy, 1, 1);
    c.fillRect(Math.round(x0 + w) - 1, yy, 1, 1);
  }
  c.fillStyle = '#ffe9b8';
  for (let j = -3; j <= 3; j++) {
    const half = Math.sqrt(Math.max(0, 1 - (j / 3.6) ** 2)) * (duet ? 12 : 10);
    c.globalAlpha = 0.2 * bright;
    c.fillRect(Math.round(x + 8 - half), y + T - 1 + j, Math.round(half * 2), 1);
  }
  c.globalAlpha = 0.17 * bright;
  disc(c, x + 8, y + 4, 9, '#fff4d6');
  c.restore();
}

// ♪ and ♫ in 1-pixel strokes, for the notes drifting off a singer.
function singNote(c: Ctx, x: number, y: number, pair: boolean, col: string) {
  r(c, x, y + 3, 2, 2, col); // note head
  r(c, x + 1, y, 1, 4, col); // stem
  r(c, x + 2, y, 1, 1, col); // flag
  if (pair) { r(c, x + 5, y - 1, 1, 4, col); r(c, x + 5, y + 3, 2, 2, col); r(c, x + 3, y - 1, 3, 1, col); }
}

// A character singing: mic in hand, a small breath-bob, the open-mouth face and notes drifting up.
// duet puts both hands on the mic at the chest and sways instead of bobbing. Purely visual; nothing is synced.
export function drawSinging(c: Ctx, look: Look, x: number, y: number, t: number, duet = false) {
  const step = Math.floor(t / 380) % 3;
  const bob = duet ? Math.floor(t / 520) % 2 : step === 1 ? 1 : 0;
  const dx = duet ? (Math.floor(t / 520) % 2 ? 1 : -1) : 0;
  drawAvatar(c, { ...look, face: step === 1 ? 'calm' : 'sing' }, x + dx, y + bob, 0, false);
  const k = avatarScale(look);
  scaledAt(c, k, x + 8 + dx, y + T + 1, () => {
    if (duet) {
      r(c, x + 6, y + 10, 2, 4, '#3a3448');
      r(c, x + 6, y + 9, 2, 1, '#fff4e6');
      r(c, x + 5, y + 13, 1, 1, look.skin); r(c, x + 8, y + 13, 1, 1, look.skin);
      r(c, x + 5, y + 11, 1, 2, shade(look.shirt, -0.14)); r(c, x + 8, y + 11, 1, 2, shade(look.shirt, -0.14));
    } else {
      r(c, x + 9, y + 10, 2, 3, '#3a3448');
      r(c, x + 9, y + 9, 2, 1, '#fff4e6');
      r(c, x + 9, y + 12, 2, 1, look.skin);
      r(c, x + 10, y + 13, 2, 1, shade(look.shirt, -0.12));
    }
    const cols = ['#f2c14e', '#f0708e', '#6cc98a'];
    for (let i = 0; i < 3; i++) {
      const p = (t / 2600 + i / 3) % 1;
      const nx = Math.round(x + (duet ? 12 : 13) + Math.sin(p * 5 + i) * 2);
      const ny = Math.round(y + 1 - p * 13);
      c.globalAlpha = 0.3 + Math.sin(p * Math.PI) * 0.65;
      singNote(c, nx, ny, i % 2 === 1, cols[i]);
      c.globalAlpha = 1;
    }
  });
}

// x, y = top-left of the tile the character stands on; the thing they use is on the tile above.
export function drawUsing(c: Ctx, look: Look, use: string, x: number, y: number, t: number, duet = false) {
  if (use === 'sing') { drawSinging(c, look, x, y, t, duet); return; }
  const u = USE_LOOK[use] ?? USE_LOOK.admire;
  const beat = Math.floor(t / 280) % 2;
  const dx = u.bob ? (beat ? 1 : -1) : 0;
  const k = avatarScale(look);
  drawAvatar(c, look, x + dx, y, u.bob && beat ? 1 : 0, !!u.back);
  // Props in hand, and the particles above them: drawn in the same scaled sprite pixels as the character.
  scaledAt(c, k, x + 8 + dx, y + T + 1, () => {
    if (u.prop === 'can') { box(c, x + 11, y - 3, 6, 5, '#7fb2e8'); r(c, x + 9, y - 5, 3, 1, '#7fb2e8'); r(c, x + 7, y - 6, 2, 1, '#7fb2e8'); }
    else if (u.prop === 'book') { box(c, x + 3, y + 4, 10, 6, '#f48a8a'); r(c, x + 4, y + 5, 8, 4, '#fffaf3'); r(c, x + 8, y + 5, 1, 4, '#e8e3dc'); }
    else if (u.prop === 'guitar') { disc(c, x + 6, y + 8, 3, '#e8a050'); r(c, x + 8, y + 3, 6, 2, '#8a5a3c'); r(c, x + 6, y + 8, 1, 1, '#5a3620'); }
    else if (u.prop === 'brush') { r(c, x + 13, y - 4 + beat, 1, 5, '#8a5a3c'); r(c, x + 13, y - 5 + beat, 1, 1, '#f48a8a'); }
    else if (u.prop === 'pan') { r(c, x + 12, y - 1, 6, 1, OUT); box(c, x + 9, y - 3, 5, 3, '#5a5070'); }
    else if (u.prop === 'cup') { box(c, x + 11, y + 5, 4, 4, '#fff4e6'); r(c, x + 15, y + 6, 1, 2, OUT); }
    else if (u.prop === 'pad') box(c, x + 5, y + 6, 6, 3, '#7a7090');
    // Particles drift up (or fall, for water and fish food) above the thing being used.
    for (let j = 0; j < 3; j++) {
      const p = (t / 1400 + j / 3) % 1;
      const falls = u.fx === 'drop' || u.fx === 'flake';
      const px = Math.round(x + 4 + j * 4 + Math.sin(p * 6 + j) * 2);
      const py = Math.round(falls ? y - 10 + p * 8 : y - 8 - p * 14);
      c.globalAlpha = 1 - p * 0.8;
      particle(c, u.fx, px, py, u.col);
      c.globalAlpha = 1;
    }
  });
}

// ---------- more looks for pieces we already have ----------
// These are styles of existing furniture, not new furniture: ITEMS[item].looks lists their names, Decorate's Style row
// picks one, the server stores it as `s` on the placed piece, and drawFurniture draws ALT[item][s - 1]. They paint in
// the same art pixels as the rest of the furniture here — origin at the top-left of the footprint, y up from the
// piece's floor line — and take the owner's colour, so recolouring a piece recolours its style too.
// The wingback and the paper lantern replace the older drawings of those two looks, so a room already styled that way
// gets the better art without being asked.
type StylePaint = (c: Ctx, col: string, t: number) => void;
const look = (base: string, paint: StylePaint): Draw => (c, x, y, t, col) => {
  c.save();
  c.translate(x, y);
  paint(c, col ?? base, t);
  c.restore();
};

const WOOD = '#b07a4e', DARKWOOD = '#8a5a3c', LEG = '#5a3620', BRASS = '#e8b43c', BRASS_L = '#fff3b0';
const WOOD_L = '#d9a06a', WOOD_D = DARKWOOD;
const METAL = '#a8a0b8', METAL_D = '#5a5070';
const CREAM = '#fffaf3';
const SHEET = '#fff8f0', WHITE = '#ffffff', BLUSH = '#f4b6c8';
const BOOKS = ['#f48a8a', '#7fb2e8', '#8fd0a8', '#ffd27a', '#b89af0', '#f4b6c8'];

// Karaoke styles paint a 16x30 sprite from the tile's floor line, like the shape recipes do (12 above the tile).
const karaokeStyle = (base: string, paint: (c: Ctx, col: string, t: number) => void): Draw => (c, x, y, t, col) => {
  c.save();
  c.translate(x, y - 12);
  paint(c, col ?? base, t);
  c.restore();
};

ALT.karaoke = [
  // Retro booth: a record player console. Cream deck, black vinyl with the owner's colour on the label,
  // a chrome tonearm, a slatted speaker and one owner-colour band.
  karaokeStyle('#f4a6b8', (c, col, t) => {
    const CHROME = '#e2dce8', CHROME_D = '#8a8090';
    r(c, 2, 28, 3, 2, METAL); r(c, 11, 28, 3, 2, METAL);
    r(c, 3, 29, 1, 1, CHROME_D); r(c, 12, 29, 1, 1, CHROME_D);
    r(c, 1, 26, 14, 2, METAL); r(c, 2, 26, 12, 1, CHROME);
    r(c, 1, 28, 14, 1, CHROME_D);
    box(c, 1, 13, 14, 13, WOOD);
    r(c, 2, 14, 12, 1, WOOD_L);
    r(c, 2, 25, 12, 1, WOOD_D);
    r(c, 2, 16, 12, 2, col);
    r(c, 2, 16, 12, 1, shade(col, 0.18));
    r(c, 2, 17, 12, 1, shade(col, -0.12));
    r(c, 1, 15, 14, 1, METAL); r(c, 2, 15, 12, 1, CHROME);
    box(c, 3, 19, 10, 6, WOOD_D);
    r(c, 4, 20, 8, 4, '#a8714a');
    for (const sx of [4, 6, 8, 10, 12]) r(c, sx, 20, 1, 4, '#c8a078');
    box(c, 1, 5, 14, 9, CREAM); // the deck sits on the cabinet like a lid
    r(c, 2, 6, 12, 1, '#fffaf3');
    r(c, 2, 12, 12, 1, '#e8dccb');
    disc(c, 7, 9, 4, OUT);
    disc(c, 7, 9, 3, '#2b2530');
    r(c, 6, 8, 3, 3, shade(col, -0.05)); // label
    r(c, 7, 9, 1, 1, CREAM); // plain spindle, no 45 adapter
    r(c, 12, 7, 2, 1, METAL); r(c, 12, 7, 1, 1, CHROME);
    r(c, 11, 8, 1, 1, CHROME); r(c, 10, 8, 1, 1, METAL); r(c, 9, 9, 1, 1, METAL_D);
    if (Math.floor(t / 520) % 2 === 0) r(c, 13, 12, 1, 1, '#8fd0a8');
  }),
  // Neon pop: charcoal body, a low neon rim in the owner's colour, a heart sign and a breathing EQ.
  karaokeStyle('#f4a6b8', (c, col, t) => {
    const PINK_N = '#ff9ec4', MINT_N = '#9ef0c4', BLUE_N = '#9ecbff';
    c.globalAlpha = 0.09;
    disc(c, 8, 18, 10, col);
    c.globalAlpha = 0.16;
    disc(c, 8, 18, 8, col);
    c.globalAlpha = 1;
    box(c, 1, 8, 14, 19, '#2b2530');
    r(c, 2, 9, 12, 1, shade(col, 0.2));
    r(c, 2, 9, 1, 17, shade(col, 0.08));
    r(c, 13, 9, 1, 17, shade(col, -0.08));
    const heartRows = ['.xx.xx', 'xxxxxx', 'xxxxxx', '.xxxx.', '..xx..'];
    heartRows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] === 'x') r(c, 5 + i, 11 + j, 1, 1, j === 0 ? '#ffd3e4' : PINK_N);
    });
    const heights = [2, 3, 2, 2].map((n, i) => n + ((Math.floor(t / 520) + i) % 3 === 0 ? 1 : 0));
    ['#ffd3e4', MINT_N, BLUE_N, MINT_N].forEach((cc, i) => r(c, 4 + i * 2, 19 - heights[i], 1, heights[i], cc));
    disc(c, 8, 25, 4, OUT);
    disc(c, 8, 25, 3, '#3a3448');
    r(c, 8, 21, 1, 2, BLUE_N);
    r(c, 6, 25, 4, 1, BLUE_N);
    r(c, 7, 23, 2, 1, METAL_D);
    r(c, 2, 26, 12, 1, shade(col, 0.2)); // lit base bar, so the neon colour carries to the floor
    r(c, 3, 27, 10, 1, '#2b2530');
    r(c, 2, 28, 3, 2, OUT); r(c, 11, 28, 3, 2, OUT);
  }),
  // Cute pastel: a soft dome with cat ears, a singing face plate and a small speaker.
  karaokeStyle('#8fd0a8', (c, col) => {
    const light = shade(col, 0.22), dark = shade(col, -0.16);
    r(c, 3, 28, 3, 2, CREAM); r(c, 10, 28, 3, 2, CREAM);
    r(c, 4, 29, 1, 1, '#e8dccb'); r(c, 11, 29, 1, 1, '#e8dccb');
    r(c, 5, 6, 6, 1, dark);
    r(c, 4, 7, 8, 1, dark);
    r(c, 3, 8, 10, 1, dark);
    r(c, 2, 9, 12, 18, dark);
    r(c, 3, 10, 10, 16, col);
    r(c, 3, 10, 10, 1, light);
    r(c, 3, 11, 1, 14, light);
    r(c, 2, 26, 12, 1, dark);
    r(c, 4, 3, 2, 1, OUT);
    r(c, 3, 4, 2, 1, dark); r(c, 5, 4, 1, 1, light);
    r(c, 3, 5, 3, 1, col);
    r(c, 3, 6, 3, 1, dark);
    r(c, 10, 3, 2, 1, OUT);
    r(c, 10, 4, 2, 1, dark); r(c, 10, 4, 1, 1, light);
    r(c, 10, 5, 3, 1, col);
    r(c, 10, 6, 3, 1, dark);
    r(c, 4, 9, 8, 9, CREAM);
    r(c, 4, 9, 8, 1, '#ffffff');
    r(c, 4, 17, 8, 1, '#ece1d2');
    r(c, 5, 12, 2, 1, OUT); r(c, 5, 13, 1, 1, OUT);
    r(c, 9, 12, 2, 1, OUT); r(c, 10, 13, 1, 1, OUT);
    r(c, 4, 15, 1, 1, '#f4a6b8'); r(c, 11, 15, 1, 1, '#f4a6b8');
    r(c, 7, 14, 2, 2, '#7a3a42'); r(c, 7, 15, 2, 1, '#e88a95');
    r(c, 3, 18, 10, 6, dark);
    r(c, 4, 19, 8, 4, col);
    for (const sx of [5, 7, 9, 11]) r(c, sx, 21, 1, 1, dark);
    r(c, 2, 14, 1, 1, '#f4a6b8'); r(c, 13, 14, 1, 1, '#f4a6b8');
  }),
];

// A diagonal, made of half-pixel steps so a hairpin leg or a splayed chair leg needs no path.
const stroke = (c: Ctx, x0: number, y0: number, x1: number, y1: number, col: string) => {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= n; i++) r(c, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 0.5, 0.5, col);
};

// Wingback, redrawn: a crowned buttoned back, wings folded one step proud of it, rolled arms, a seat you see the top of.
ALT.armchair[0] = look('#f2b48a', (c, col, _t) => {
  for (const lx of [2, 12]) r(c, lx, 14, 1.5, 2, LEG);                 // tapered legs
  r(c, 6, 12.5, 4, 1, DARKWOOD);                                       // front stretcher
  box(c, 3, -9, 10, 20, shade(col, -0.05));                            // back
  r(c, 4.5, -10, 7, 1, shade(col, -0.02));                             // the crown, rounded off
  r(c, 4, -9.5, 8, 0.5, shade(col, 0.14));
  for (let qy = 0; qy < 3; qy++) for (let qx = 0; qx < 3; qx++) {       // button tufting
    const bx = 5.5 + qx * 3 + (qy % 2) * 1.5, by = -6.5 + qy * 4.2;
    r(c, bx, by, 0.5, 0.5, shade(col, -0.32));
    r(c, bx + 0.5, by - 1.2, 0.5, 1, shade(col, 0.06));                // the fold above each button
  }
  for (const [wx, lx] of [[1.5, 4.5], [11, 11.5]]) {                   // flared wings
    box(c, wx, -8, 3.5, 14, shade(col, -0.12));
    r(c, lx, -7, 0.5, 12, shade(col, 0.14));                           // their lit inner face
  }
  box(c, 2.5, 5, 11, 5, shade(col, 0.08));                             // seat cushion
  r(c, 3.5, 5.2, 9, 0.5, shade(col, 0.22));
  box(c, 2.5, 9.5, 11, 4, shade(col, -0.14));                          // apron
  for (const ax of [0.5, 12.5]) {                                      // rolled arms
    box(c, ax, 3.5, 3, 7, shade(col, 0));
    r(c, ax + 0.5, 4, 2, 0.5, shade(col, 0.16));
    r(c, ax + 0.5, 6, 2, 0.5, shade(col, -0.12));
  }
});

// Four-poster: slim turned posts, a canopy rail with a short valance, a duvet folded back over the sheet.
ALT.bed.push(
  look('#9cc4f0', (c, col, _t) => {
    const woodL = shade(DARKWOOD, 0.22);
    for (const px of [0, 29.5]) {                                      // corner posts
      r(c, px, -8, 2.5, 54, DARKWOOD);
      r(c, px + 0.5, -7, 0.5, 52, woodL);
      r(c, px - 0.5, -6.5, 3.5, 1.5, shade(DARKWOOD, 0.06));           // turned collars
      r(c, px - 0.5, 20, 3.5, 1.5, shade(DARKWOOD, 0.06));
      sphere(c, px + 1.25, -9, 1.6, DARKWOOD);                         // finial
    }
    r(c, 3, -7.5, 26, 1.5, DARKWOOD);                                  // canopy rail
    r(c, 3, -7.5, 26, 0.5, woodL);
    for (let k = 0; k < 6; k++) {                                      // its little valance
      const sw = 26 / 6, vx = 3 + k * sw;
      r(c, vx, -6, sw, 1.5, '#fff4e6');
      r(c, vx + sw / 2 - 1, -4.5, 2, 1, shade('#fff4e6', -0.1));
    }
    box(c, 1, -2, 30, 12, DARKWOOD);                                   // headboard
    box(c, 3, 0, 12, 8, shade(DARKWOOD, 0.06));                        // two raised panels
    box(c, 17, 0, 12, 8, shade(DARKWOOD, 0.06));
    r(c, 4, 1, 10, 0.5, shade(DARKWOOD, 0.16));
    r(c, 18, 1, 10, 0.5, shade(DARKWOOD, 0.16));
    r(c, 2, -1.5, 28, 0.5, woodL);
    box(c, 1, 8, 30, 38, shade(DARKWOOD, -0.12));                      // frame
    r(c, 3, 10, 26, 34, SHEET);
    r(c, 1, 8, 2, 38, shade(DARKWOOD, 0.02));                          // side rails, so the frame reads deep
    r(c, 29, 8, 2, 38, shade(DARKWOOD, 0.02));
    for (const px of [4, 17]) {                                        // pillows
      box(c, px, 9, 12, 9, WHITE);
      r(c, px + 1, 16.5, 10, 1, '#e8e0f0');
      r(c, px + 1.5, 10, 4, 0.5, '#f4f0fa');
      r(c, px + 6, 12, 0.5, 3, '#ece6f4');
    }
    box(c, 2, 20, 28, 24, col);                                        // duvet
    for (let q = 0; q < 5; q++) for (let k = 0; k < 6; k++) {          // quilting
      const qx = 5 + k * 4.4 + (q % 2) * 2.2, qy = 25 + q * 4;
      if (qx < 28) { r(c, qx, qy, 1, 0.5, shade(col, -0.14)); r(c, qx, qy + 0.5, 0.5, 1, shade(col, 0.1)); }
    }
    r(c, 16, 25, 0.5, 18, shade(col, -0.1));                           // the duvet's centre seam
    r(c, 2.5, 43, 27, 1, shade(col, -0.12));                           // hem at the foot
    box(c, 2, 19, 28, 5, SHEET);                                       // sheet turned down over it
    r(c, 3, 21.5, 26, 0.5, '#ece4dc');
    r(c, 3, 24, 26, 1, shade(col, -0.2));                              // the shadow the fold casts
    box(c, 1, 44, 30, 4, DARKWOOD);                                    // footboard
    r(c, 1.5, 44.5, 29, 0.5, woodL);
  }),
  // Brass frame: thin spun spindles under a shallow arch, small finials, crisp white linen.
  look('#9cc4f0', (c, col, _t) => {
    const brass = '#c58b5a', brassL = shade(brass, 0.26);
    for (const px of [1, 28.5]) { r(c, px, 4, 2, 42, brass); sphere(c, px + 1, 3, 1.5, brass); }
    const archY = (x: number) => 3 - Math.sin(((x - 1) / 29.5) * Math.PI) * 4;
    for (let x = 1; x <= 30.5; x += 0.5) r(c, x, archY(x), 0.5, 0.5, brass);
    for (let k = 1; k < 8; k++) {                                      // spindles, down to the rail
      const x = 1.5 + k * 3.5;
      r(c, x, archY(x) + 0.5, 0.8, 13 - archY(x), brass);
    }
    r(c, 1, 13, 30.5, 1, brass);
    r(c, 1.5, 13, 29.5, 0.5, brassL);
    box(c, 1, 12, 30, 36, SHEET);                                      // mattress
    r(c, 2, 12, 28, 0.5, '#e8e0d0');
    for (const px of [4, 17]) { box(c, px, 12, 12, 9, WHITE); r(c, px + 1, 19.5, 10, 1, '#e8e0f0'); r(c, px + 1.5, 13, 4, 0.5, '#f4f0fa'); }
    box(c, 2, 24, 28, 22, col);                                        // duvet
    for (let q = 0; q < 5; q++) for (let k = 0; k < 6; k++) {
      const qx = 5 + k * 4.4 + (q % 2) * 2.2, qy = 28 + q * 4;
      if (qx < 28) r(c, qx, qy, 0.5, 0.5, shade(col, -0.12));
    }
    r(c, 16, 28, 0.5, 16, shade(col, -0.1));
    box(c, 2, 22, 28, 5, SHEET);
    r(c, 3, 24.5, 26, 0.5, '#ece4dc');
    r(c, 3, 27, 26, 1, shade(col, -0.2));
    r(c, 1, 14, 1.5, 34, brass);                                       // side rails
    r(c, 29.5, 14, 1.5, 34, brass);
  }),
  // Buttoned four-poster: the posts and rail of the four-poster, a padded buttoned headboard, drawers in the base.
  look('#9cc4f0', (c, col, _t) => {
    const woodL = shade(DARKWOOD, 0.22);
    for (const px of [0, 29.5]) {
      r(c, px, -8, 2.5, 54, DARKWOOD);
      r(c, px + 0.5, -7, 0.5, 52, woodL);
      sphere(c, px + 1.25, -9, 1.6, DARKWOOD);
    }
    r(c, 3, -7.5, 26, 1.5, DARKWOOD);
    r(c, 3, -7.5, 26, 0.5, woodL);
    box(c, 1, -3, 30, 14, shade(col, -0.04));                          // padded headboard
    r(c, 2, -2.5, 28, 0.5, shade(col, 0.14));
    for (let qy = 0; qy < 3; qy++) for (let qx = 0; qx < 7; qx++)       // buttoning
      r(c, 5 + qx * 4 + (qy % 2) * 2, 1 + qy * 4.2, 0.5, 0.5, shade(col, -0.32));
    box(c, 1, 9, 30, 31, SHEET);                                       // mattress
    for (const px of [4, 17]) { box(c, px, 9, 12, 9, WHITE); r(c, px + 1, 16.5, 10, 1, '#e8e0f0'); r(c, px + 1.5, 10, 4, 0.5, '#f4f0fa'); }
    box(c, 2, 21, 28, 19, col);                                        // duvet
    for (let q = 0; q < 4; q++) for (let k = 0; k < 6; k++) {
      const qx = 5 + k * 4.4 + (q % 2) * 2.2, qy = 26 + q * 4;
      if (qx < 28) r(c, qx, qy, 0.5, 0.5, shade(col, -0.14));
    }
    r(c, 16, 26, 0.5, 12, shade(col, -0.1));
    box(c, 2, 20, 28, 4, SHEET);                                       // sheet turned down
    r(c, 3, 22, 26, 0.5, '#ece4dc');
    r(c, 3, 24, 26, 1, shade(col, -0.2));
    box(c, 1, 40, 30, 8, WOOD);                                        // drawers in the base
    for (const dx of [3, 17]) { box(c, dx, 41, 12, 6, shade(WOOD, 0.06)); r(c, dx + 5, 43.5, 2, 1, BRASS); }
  }),
);

// Glass cabinet and arch, added to the bookshelf's ladder and cubbies.
ALT.bookshelf.push(
  look('#b07a4e', (c, col, _t) => {
    box(c, 0, -16, 32, 32, shade(col, 0.04));
    r(c, 2, -14, 28, 28, shade(col, -0.36));                           // dark interior
    for (const sy of [-12, -3]) {
      r(c, 3, sy + 8, 26, 0.5, shade(col, -0.12));                     // shelf
      for (let i = 0, bx = 4; bx < 26; i++) {
        const w = 1.5 + (i % 2), h = 4 + (i % 3);
        r(c, bx, sy + 8 - h, w, h, BOOKS[(i + (sy < -5 ? 0 : 2)) % BOOKS.length]);
        bx += w + 1;
      }
    }
    for (const dx of [2, 16]) {                                        // glazed doors
      r(c, dx, -14, 13, 28, 'rgba(178,214,232,0.22)');
      r(c, dx, -14, 13, 0.5, 'rgba(255,255,255,0.6)');
      r(c, dx + 2, -12, 2, 20, 'rgba(255,255,255,0.22)');              // long highlight down the glass
      r(c, dx, -14, 0.5, 28, shade(col, 0.06));
    }
    r(c, 15.5, -14, 1, 28, shade(col, -0.16));                         // the gap between the doors
    for (const hx of [13.5, 17]) { r(c, hx, -1, 1, 4, BRASS); r(c, hx, -1, 0.5, 0.5, BRASS_L); }
    for (const fx of [3, 27]) r(c, fx, 14, 3, 2, LEG);
  }),
  look('#b07a4e', (c, col, _t) => {
    const archY = (x: number) => -7 - Math.sin((x / 31) * Math.PI) * 9;
    for (let x = 0; x <= 31; x += 0.5) r(c, x, archY(x), 0.5, 16 - archY(x), shade(col, -0.16)); // the arched back
    for (let x = 0; x <= 31; x += 0.5) r(c, x, archY(x), 0.5, 0.5, shade(col, 0.26));            // its lit top edge
    for (let x = 2.5; x <= 28.5; x += 0.5) r(c, x, archY(x) + 2.5, 0.5, 0.5, shade(col, 0.02));  // a moulded inner line
    for (let i = 0, bx = 4; bx < 15; i++) {                            // books on the upper shelf
      const w = 1.5 + (i % 2), h = 4 + (i % 3);
      r(c, bx, 3 - h, w, h, BOOKS[i % BOOKS.length]);
      bx += w + 0.5;
    }
    disc(c, 22, -2, 3, '#6cbf7a');                                     // a trailing plant beside them
    box(c, 20, 0, 4.5, 3, '#d97a55');
    for (const [dx, dy] of [[26, 2], [27, 5], [27.5, 8]]) disc(c, dx, dy, 1.2, '#6cbf7a');
    r(c, 25, -2.5, 5, 1.2, BOOKS[3]);                                  // one book lying flat
    for (let i = 0, bx = 4; bx < 22; i++) {                            // books on the lower shelf
      const w = 1.5 + (i % 2), h = 4 + (i % 3);
      r(c, bx, 10 - h, w, h, BOOKS[(i + 2) % BOOKS.length]);
      bx += w + 0.5;
    }
    r(c, 23, 6, 6, 1.2, BOOKS[0]);
    for (const sy of [3, 10]) {                                        // the shelves, standing proud
      box(c, 0.5, sy, 31, 2, col);
      r(c, 1.5, sy + 0.3, 29, 0.5, shade(col, 0.2));
    }
    for (const fx of [1.5, 27]) r(c, fx, 16, 3, 1, LEG);               // little feet
  }),
);

// Paper lantern, redrawn: straight pleats on a ribbed globe, warm from the inside.
ALT.lamp[1] = look('#ffb454', (c, col, _t) => {
  const paper = shade(col, 0.32);
  sphere(c, 8, -1, 8, paper);                                          // globe
  for (let px = -7.5; px <= 7.5; px += 1.6) {                          // pleats: straight columns, kept inside the paper
    for (let dy = -7.5; dy <= 7.5; dy += 0.5) {
      if (px * px + dy * dy <= 60) r(c, 8 + px, -1 + dy, 0.5, 0.5, shade(col, 0.04));
    }
  }
  for (const wy of [-5, 3]) {                                          // two waist bands, cut to the globe's width
    const half = Math.sqrt(64 - (wy + 1) ** 2) * 1.05;
    r(c, 8 - half, wy, half * 2, 0.5, shade(col, -0.08));
  }
  r(c, 7, 6, 2, 7, '#5a5070');                                         // pole
  sphere(c, 8, 13.8, 2.2, '#7a6a8a');                                  // foot
  r(c, 6.5, 12, 3, 1.5, shade(col, -0.12));
  r(c, 6, -9.5, 4, 1.5, '#5a5070');                                    // brass cap
});

// Mid-century and sideboard, the dresser's first two extra looks.
ALT.dresser = [
  look('#f0d2a8', (c, col, _t) => {
    for (const lx of [2, 13, 19, 29]) r(c, lx, 13, 1.5, 3, LEG);       // tapered peg legs
    box(c, 0, 3, 32, 11, col);
    r(c, 1, 3.5, 30, 0.5, shade(col, 0.18));
    const drawers: [number, number, number][] = [[2, 5, 13], [16.5, 5, 13.5], [2, 9.5, 8], [11, 9.5, 4.5], [16.5, 9.5, 13.5]];
    for (const [dx, dy, dw] of drawers) {
      box(c, dx, dy, dw, 3.5, shade(col, 0.06));
      r(c, dx + dw / 2 - 2, dy + 1.5, 4, 0.5, BRASS);
    }
    box(c, 22, 0, 4, 3, '#fff4e6');                                    // a little vase on top
    r(c, 23, 1, 2, 0.5, '#9a6440');
  }),
  look('#f0d2a8', (c, col, _t) => {
    for (const lx of [3, 26]) {                                        // hairpin legs
      stroke(c, lx + 1.5, 16, lx + 1.5, 12, LEG);
      stroke(c, lx + 1.5, 12, lx + 4, 16, LEG);
    }
    stroke(c, 15, 12, 15, 16, LEG);
    box(c, 0, 2, 32, 12, shade(col, 0.02));
    r(c, 1, 2.5, 30, 0.5, shade(col, 0.18));
    for (const [dx, dy, dw, dh] of [[2, 4, 13, 9], [17, 4, 13, 9]]) {  // graphic sliding doors
      r(c, dx, dy, dw, dh, shade(col, -0.14));
      for (let k = 0; k < 4; k++) {                                    // graduated dots
        r(c, dx + dw / 2 - 0.5, dy + 2 + k * 1.8, 1, 1, shade(col, 0.26));
        r(c, dx + 2.5, dy + 2 + k * 1.8, 0.5, 0.5, shade(col, 0.18));
        r(c, dx + dw - 3, dy + 2 + k * 1.8, 0.5, 0.5, shade(col, 0.18));
      }
    }
    r(c, 15, 4, 2, 9, shade(col, -0.16));                              // the join between the doors
    box(c, 6, -1, 5, 3, '#fff4e6');                                    // a ceramic bowl
    r(c, 7, -0.5, 3, 1, '#f48a8a');
    for (const [sx, sy] of [[22, -1], [24, -2.5], [26, -1]]) r(c, sx, sy, 1.5, 3, '#8fd0a8');
    box(c, 21, 0, 6, 2, '#9cc4f0');
  }),
];

// Armoire and linen press, added to the wardrobe's mirrored and sliding doors.
ALT.wardrobe.push(
  look('#f0d2a8', (c, col, _t) => {
    for (let x = 0; x <= 31; x += 0.5) {                               // the crown: a thick band, gently arched
      const lift = Math.sin((x / 31) * Math.PI) * 2.2;
      r(c, x, -20 - lift, 0.5, 4, shade(col, 0.04));
      r(c, x, -20 - lift, 0.5, 0.6, shade(col, 0.24));
    }
    r(c, 0, -16, 32, 0.8, shade(col, -0.12));
    box(c, 0, -16, 32, 32, shade(col, 0.02));                          // carcass
    r(c, 1.5, -15, 13.5, 29, shade(col, -0.34));                       // the open half
    r(c, 2.5, -13, 11.5, 25, shade(col, -0.44));
    r(c, 2.5, -8, 11.5, 0.8, WOOD);                                    // the hanging rail
    const clothes: [number, number, string][] = [[3, 3, BOOKS[4]], [6.5, 3, BOOKS[1]], [10, 3, BOOKS[5]]];
    for (const [cx, cw, cc] of clothes) {
      r(c, cx + cw / 2 - 0.5, -8, 0.5, 1.5, BRASS);                    // hook
      r(c, cx, -6.5, cw, 12, cc);                                      // garment
      r(c, cx, -6.5, cw, 0.5, shade(cc, 0.2));
      r(c, cx + 1, 1, 1, 4, shade(cc, -0.12));                         // a fold
    }
    box(c, 4, 8, 9, 3, '#b07a4e');                                     // a basket of folded things
    r(c, 4.5, 8.5, 8, 0.5, shade('#b07a4e', 0.2));
    box(c, 15, -15, 16, 30, shade(col, 0.06));                         // the closed door
    for (const [py, ph] of [[-13, 11], [1, 11]]) {
      box(c, 17, py, 12, ph, shade(col, -0.03));
      r(c, 18, py + 1, 10, ph - 2, shade(col, 0.1));
      r(c, 18, py + 1, 10, 0.5, shade(col, 0.24));
      r(c, 18, py + ph - 2, 10, 0.5, shade(col, -0.1));
    }
    for (const kx of [21, 25]) { r(c, kx, -1, 1, 2, BRASS); r(c, kx, -1, 0.5, 0.5, BRASS_L); }
    r(c, 15.5, -15, 0.5, 30, shade(col, -0.2));                        // the door's hinge edge
    box(c, 0, 12, 32, 4, shade(col, -0.12));                           // plinth
    for (const fx of [2, 27]) r(c, fx, 16, 3, 1, LEG);
  }),
  look('#f0d2a8', (c, col, _t) => {
    box(c, 0, -18, 32, 34, shade(col, 0.02));
    r(c, 2, -16, 28, 30, shade(col, -0.3));                            // the open interior
    for (const sy of [-16, -8, 0, 8]) {
      r(c, 2, sy, 28, 1, shade(col, 0.06));
      r(c, 2, sy + 1, 28, 0.5, shade(col, -0.16));
    }
    const stacks: [number, number, string][] = [[4, -15, '#fff4e6'], [12, -15, '#9cc4f0'], [21, -15, '#f4b6c8']];
    for (const [sx, sy, sc] of stacks) for (let i = 0; i < 4; i++) {    // folded linen
      r(c, sx, sy + i * 1.6, 7 - (i % 2), 1.4, i % 2 ? shade(sc, -0.06) : sc);
    }
    for (let i = 0; i < 3; i++) r(c, 5, -7 + i * 2, 10, 1.8, i % 2 ? '#fff8f0' : SHEET); // folded quilts
    box(c, 19, -7, 9, 6, BLUSH);                                       // towels
    r(c, 19, -5, 9, 0.5, shade(BLUSH, -0.12));
    box(c, 19, 1, 10, 6, WOOD);                                        // basket on the bottom shelf
    for (let k = 0; k < 5; k++) r(c, 20 + k * 2, 2, 0.5, 4, shade(WOOD, -0.2));
    r(c, 19, 1, 10, 0.5, shade(WOOD, 0.2));
    box(c, 4, 9, 24, 6, shade(col, -0.06));                            // closed drawer at the foot
    r(c, 15, 11, 3, 1, BRASS);
    for (const fx of [3, 26]) r(c, fx, 16, 3, 1, LEG);
  }),
);

// Persian and gingham, added to the rug's hearts, stripes and checks.
ALT.rug.push(
  look('#e98a9a', (c, col, _t) => {
    r(c, 2, 1, 44, 30, shade(col, -0.06));                             // outer border
    r(c, 4, 3, 40, 26, '#fff4e6');
    r(c, 5, 4, 38, 24, shade(col, -0.12));
    r(c, 8, 7, 32, 18, shade(col, 0.1));                               // the field
    for (let k = 0; k < 26; k++) {                                     // border motif
      r(c, 5.5 + k * 1.45, 3.8, 0.5, 0.5, shade(col, 0.2));
      r(c, 5.5 + k * 1.45, 26.4, 0.5, 0.5, shade(col, 0.2));
    }
    for (let i = 0; i < 7; i++) {                                      // stepped medallion
      const hw = 4 + (i < 4 ? i : 7 - i) * 1.6, hh = 2 + (i < 4 ? i : 7 - i) * 1.1;
      r(c, 24 - hw, 16 - hh, hw * 2, hh * 2, i % 2 ? shade(col, -0.16) : '#e8b43c');
    }
    r(c, 23.5, 15.5, 1, 1, '#fff4e6');
    for (const [cx, cy] of [[9, 9], [39, 9], [9, 23], [39, 23]]) {     // corner spandrels
      r(c, cx - 1, cy - 1, 3, 3, shade(col, -0.18));
      r(c, cx - 0.5, cy - 0.5, 2, 2, shade(col, 0.28));
    }
    for (let k = 0; k < 26; k++) {                                     // fringe
      r(c, 1, 3 + k, 1.5, 0.5, '#fff4e6');
      r(c, 45.5, 3 + k, 1.5, 0.5, '#fff4e6');
    }
  }),
  look('#e98a9a', (c, col, _t) => {
    r(c, 3, 2, 42, 28, '#fff4e6');
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 7; gx++) {    // the check
      const dark = (gx + gy) % 2 === 0;
      r(c, 5 + gx * 5.4, 4 + gy * 3.8, 5.4, 3.8, dark ? shade(col, -0.04) : shade(col, 0.22));
    }
    r(c, 3, 2, 42, 0.5, shade(col, 0.3));
    r(c, 3, 29.5, 42, 0.5, shade(col, -0.12));
    for (let k = 0; k < 26; k++) { r(c, 1, 3 + k, 2, 0.5, '#fff4e6'); r(c, 45, 3 + k, 2, 0.5, '#fff4e6'); }
  }),
);

// ---------- recipe sprites ----------
// Most of the catalog is described as a short list of shapes instead of hand-written draw code.
// [overhang, default colour, shapes]. Shapes are 'kind x,y,...,colour' joined by '|', relative to the top of the sprite:
// b box, r rect, d disc, o outlined disc, h heart, f blinking rect, s sliding rect.
// Colours: '$' = the owner's colour ($d/$D darker, $l lighter), O = outline, I = a faint ink shadow, or a hex colour.
const RECIPES: Record<string, [number, string, string]> = {
  rockingChair: [8, '#f4a6b8', 'b3,0,10,12,$|r5,2,6,1,$l|r4,12,1,10,#8a5a3c|r11,12,1,10,#8a5a3c|b2,10,12,6,$d|r1,22,14,1,#8a5a3c|r0,21,1,1,#8a5a3c|r15,21,1,1,#8a5a3c'],
  bench: [6, '#b07a4e', 'r2,0,28,2,$d|r2,4,28,2,$d|r3,0,2,14,$D|r27,0,2,14,$D|b1,10,30,5,$|r3,15,2,7,$D|r27,15,2,7,$D'],
  loveseat: [8, '#b89af0', 'b2,0,28,13,$d|b4,2,12,10,$|b16,2,12,10,$|b2,11,28,10,$d|b0,5,6,17,$D|b26,5,6,17,$D|r4,21,2,3,O|r26,21,2,3,O'],
  pouf: [2, '#ffd27a', 'S8,10,6,$|d8,10,1,$D'],
  swingChair: [16, '#fffaf3', 'r2,0,12,2,#8a8090|r7,2,1,6,#8a8090|r7,24,2,6,#8a8090|r3,30,10,2,#8a8090|o8,16,7,#d9b48a|d8,17,5,#c89a6a|b4,15,8,5,$'],
  throne: [16, '#f48a8a', 'b2,0,12,22,#ffd34d|b4,3,8,16,$|d8,2,1,#7fb2e8|b1,18,14,7,#ffd34d|b3,19,10,4,$|r3,25,2,6,#d9a628|r11,25,2,6,#d9a628'],
  sectional: [8, '#8fd0a8', 'b2,0,44,13,$d|b4,2,13,10,$|b17,2,13,10,$|b2,11,44,10,$d|b30,9,16,13,$|b0,5,6,17,$D|r4,21,2,3,O|r42,21,2,3,O'],
  diningChair: [8, '#d9a06a', 'b3,0,10,13,$|r5,2,1,9,$d|r8,2,1,9,$d|r10,2,1,9,$d|b2,12,12,4,$l|r3,16,2,8,$D|r11,16,2,8,$D'],
  chaise: [4, '#f4a6b8', 'b2,0,10,14,$d|b2,8,28,10,$|r3,10,26,1,$l|b26,6,5,12,$d|r4,18,2,4,O|r26,18,2,4,O'],
  hammock: [10, '#ffd27a', 'r2,0,2,26,#8a5a3c|r44,0,2,26,#8a5a3c|r4,6,4,1,#d9b48a|r40,6,4,1,#d9b48a|b8,8,32,8,$|r9,10,30,1,$l|r10,13,4,1,$d|r20,13,4,1,$d|r30,13,4,1,$d'],
  giantBeanbag: [4, '#9db4ee', 'S16,11,9,$|r14,17,6,1,$D'],
  saucerChair: [6, '#b89af0', 'r5,16,1,6,#5a5070|r10,16,1,6,#5a5070|r3,21,10,1,#5a5070|o8,10,7,$|d8,11,5,$d|r4,6,8,1,$l'],
  stumpSeat: [2, '', 'b2,6,12,11,#a87a58|r3,8,1,7,#8a5a3c|r8,9,1,6,#8a5a3c|o8,6,6,#d9b48a|d8,6,3,#c8a078|d8,6,1,#a87a58'],
  clubChair: [6, '#b07a4e', 'b2,0,12,12,$|r4,2,1,1,$D|r8,2,1,1,$D|r11,2,1,1,$D|r6,5,1,1,$D|r10,5,1,1,$D|b0,6,4,14,$d|b12,6,4,14,$d|b3,10,10,9,$l|r3,20,2,2,O|r11,20,2,2,O'],
  ottoman: [2, '#f2b48a', 'b1,4,14,11,$|r2,5,12,2,$l|r5,9,1,1,$D|r10,9,1,1,$D|r2,15,2,2,O|r12,15,2,2,O'],
  singleBed: [6, '#f4a6b8', 'b0,0,16,10,#c58b5a|h8,4,#f4a6b8|b1,6,14,30,#a8714a|r2,8,12,26,#fff8f0|b3,9,10,6,#ffffff|b1,18,14,18,$|r2,22,12,1,$l|r2,28,12,1,$l'],
  makeupTable: [16, '#fffaf3', 'o16,7,7,#ffd27a|d16,7,6,#d4f0fb|r13,3,1,4,#ffffff|f8,1,2,2,#fff3b0|f23,1,2,2,#fff3b0|b0,14,32,8,$|r2,22,2,10,$d|r28,22,2,10,$d|r12,16,8,1,$d|b4,11,3,4,#f48a8a|b24,11,4,4,#b89af0'],
  jewelryBox: [0, '#f48a8a', 'b3,7,10,7,$|r3,9,10,1,$d|r7,10,2,1,#ffd34d|d6,6,1,#7fb2e8|r9,5,2,2,#ffd34d'],
  bedsideLamp: [0, '#ffd27a', 'r7,8,2,5,#a8a0b8|r5,13,6,1,#a8a0b8|b3,2,10,7,$|r4,3,8,1,$l'],
  hamper: [4, '', 'b3,4,10,16,#d9b48a|r4,6,8,1,#c8a078|r4,10,8,1,#c8a078|r4,14,8,1,#c8a078|r4,2,5,3,#f48a8a|r8,1,4,3,#7fb2e8'],
  shoeRack: [4, '#d9a06a', 'b1,4,30,16,$|r2,11,28,1,$D|b3,6,5,4,#f48a8a|b9,6,5,4,#7fb2e8|b17,6,6,4,#2b2530|b24,6,5,4,#ffd27a|b4,13,6,5,#8fd0a8|b12,13,5,5,#fffaf3|b20,13,6,5,#b89af0'],
  tallDrawers: [18, '#f0d2a8', 'b1,2,14,30,$|r2,8,12,1,$D|r2,14,12,1,$D|r2,20,12,1,$D|r2,26,12,1,$D|r7,5,2,1,O|r7,11,2,1,O|r7,17,2,1,O|r7,23,2,1,O|r7,29,2,1,O|r4,0,3,3,#8fd0a8'],
  blanketLadder: [18, '#9db4ee', 'r2,0,2,34,#d9a06a|r12,0,2,34,#d9a06a|r2,6,12,1,#d9a06a|r2,14,12,1,#d9a06a|r2,22,12,1,#d9a06a|b3,5,10,8,$|b4,13,8,7,#f4a6b8|r3,21,10,6,#fffaf3'],
  dressingScreen: [18, '#f4a6b8', 'b0,2,11,30,$|b10,2,12,30,$l|b21,2,11,30,$|h5,10,#fffaf3|h16,14,#fffaf3|h26,10,#fffaf3|r10,0,2,4,#d9a06a'],
  toyChest: [6, '#9db4ee', 'b2,6,28,16,$|r2,10,28,2,$d|r14,12,4,3,#ffd34d|b6,2,5,6,#f48a8a|b20,3,6,4,#8fd0a8|o24,4,2,#ffd27a'],
  alarmClock: [0, '#f48a8a', 'r4,4,2,2,#ffd34d|r10,4,2,2,#ffd34d|o8,9,4,$|d8,9,3,#fffaf3|r8,7,1,2,O|r8,9,2,1,O|r5,13,1,2,O|r10,13,1,2,O'],
  arcLamp: [20, '#ffd27a', 'r3,4,2,30,#5a5070|r3,2,8,2,#5a5070|r10,2,2,4,#5a5070|b6,5,10,6,$|r7,6,8,1,$l|b1,33,6,3,#5a5070'],
  tallBookcase: [20, '#8a5a3c', 'b0,0,16,36,$|r2,3,12,7,$D|r2,12,12,7,$D|r2,21,12,7,$D|r3,5,2,5,#f48a8a|r5,4,2,6,#7fb2e8|r8,6,2,4,#ffd27a|r10,5,2,5,#8fd0a8|r3,14,3,5,#b89af0|r7,15,2,4,#f4b6d0|r10,13,3,6,#fffaf3|r3,23,8,5,#6cbf7a|r12,24,1,4,#ffd27a'],
  recordCrate: [4, '#d9a06a', 'r3,4,2,8,#2b2530|r5,3,2,9,#f48a8a|r7,4,2,8,#7fb2e8|r9,3,2,9,#ffd27a|r11,4,2,8,#b89af0|b2,8,12,12,$|r2,12,12,1,$D'],
  mediaConsole: [6, '#b07a4e', 'b0,4,32,16,$|r15,6,1,12,$D|r2,8,12,8,$D|r17,8,13,8,$D|b3,9,6,6,#3a3448|r10,11,3,3,#9db4ee|r19,10,9,5,#fffaf3|r3,20,2,2,O|r27,20,2,2,O|b20,0,8,6,#3a3448'],
  radiator: [4, '', 'b1,2,30,16,#fffaf3|r4,4,1,12,#e8e3dc|r8,4,1,12,#e8e3dc|r12,4,1,12,#e8e3dc|r16,4,1,12,#e8e3dc|r20,4,1,12,#e8e3dc|r24,4,1,12,#e8e3dc|r28,4,1,12,#e8e3dc|r3,18,2,2,#a8a0b8|r27,18,2,2,#a8a0b8|f10,0,1,2,#f7b58a|f20,0,1,2,#f7b58a'],
  heater: [8, '#f48a8a', 'b2,2,12,20,$|r4,5,8,10,#3a2633|f5,7,6,1,#f28a3a|f5,10,6,1,#ffd34d|f5,13,6,1,#f28a3a|r6,17,4,2,#fffaf3|r3,22,10,2,#5a5070'],
  airPurifier: [10, '', 'b3,0,10,24,#fffaf3|o8,5,3,#e8e3dc|d8,5,1,#cfe1f7|r5,10,6,1,#e8e3dc|r5,13,6,1,#e8e3dc|r5,16,6,1,#e8e3dc|f7,20,2,1,#8fd0a8'],
  magazineRack: [4, '#d9a06a', 'r2,8,1,12,$D|r13,8,1,12,$D|b3,2,5,12,#f48a8a|b7,3,5,11,#7fb2e8|b10,4,4,10,#ffd27a|b2,12,12,6,$|r3,14,10,1,$l'],
  consoleTable: [4, '#f0d2a8', 'r2,8,2,14,$d|r28,8,2,14,$d|r4,16,24,2,$d|b0,2,32,6,$|b6,13,6,3,#9db4ee|b20,12,7,4,#fffaf3'],
  candles: [0, '', 'b3,8,3,6,#fffaf3|b7,5,3,9,#fff4e6|b11,9,3,5,#fffaf3|f4,6,1,2,#ffd34d|f8,3,1,2,#ffd34d|f12,7,1,2,#ffd34d|r2,14,12,1,#d9a06a'],
  photoFrames: [0, '', 'b2,5,6,8,#d9a06a|r3,6,4,6,#a8dcf5|r3,10,4,2,#8fd0a8|b8,7,6,7,#fffaf3|r9,8,4,5,#f4a6b8|h11,9,#fffaf3'],
  fishBowl: [0, '', 'o8,9,5,#d4f0fb|r4,6,9,1,#bfe9ff|s7,9,3,2,#ff9a5a|r5,13,7,1,#f2dca0|r10,6,1,1,#ffffff'],
  island: [6, '#fffaf3', 'b0,4,32,18,$|b0,2,32,4,#e8e3dc|r10,8,1,13,$D|r21,8,1,13,$D|r4,12,3,1,O|r14,12,3,1,O|r25,12,3,1,O|d24,1,2,#f48a8a'],
  dishwasher: [6, '', 'b1,2,14,20,#e8e3dc|r2,4,12,2,#3a3448|f3,4,1,1,#8fd0a8|r3,9,10,1,#a8a0b8|r2,11,12,1,#c8c0d0'],
  oven: [18, '', 'b1,0,14,34,#e8e3dc|b3,3,10,9,#3a3448|f4,4,8,7,#f7b58a|r3,13,10,1,#a8a0b8|b3,16,10,9,#3a3448|r4,17,8,1,#5a5070|r3,27,10,1,#a8a0b8'],
  coffeeMachine: [0, '', 'b3,2,10,12,#3a3448|r4,3,8,3,#5a5070|f5,4,1,1,#f48a8a|r6,7,4,2,#5a5070|b6,10,4,4,#fff4e6|f7,8,1,2,#7a4a32'],
  toaster: [0, '#f48a8a', 'f4,4,3,2,#d9a06a|f9,4,3,2,#d9a06a|b2,7,12,7,$|r4,6,3,1,#2b2530|r9,6,3,1,#2b2530|r13,9,2,1,O'],
  kettle: [0, '#9db4ee', 'o8,10,4,$|r6,5,4,2,$d|r12,8,3,1,O|r2,8,2,3,O|f13,4,1,3,#ffffff'],
  blender: [0, '#8fd0a8', 'b5,1,6,9,#d4f0fb|r6,5,4,4,$|r6,2,4,1,#a8a0b8|b4,9,8,5,#5a5070|f7,11,2,1,#8fd0a8'],
  riceCooker: [0, '', 'o8,9,5,#fffaf3|r3,8,10,1,#e8e3dc|r7,4,2,1,O|f7,1,1,2,#ffffff|f9,2,1,2,#ffffff|r6,11,4,1,#f48a8a'],
  spiceRack: [14, '#d9a06a', 'b1,2,14,16,$|r2,8,12,1,$D|b3,3,2,4,#f48a8a|b6,3,2,4,#ffd27a|b9,3,2,4,#8fd0a8|b12,3,2,4,#7a4a32|b3,10,2,5,#f28a3a|b6,10,2,5,#e8e3dc|b9,10,2,5,#b89af0|r4,18,1,12,$D|r11,18,1,12,$D'],
  pantry: [20, '#fffaf3', 'b0,0,16,36,$|r2,3,12,8,$D|r2,13,12,8,$D|r2,23,12,8,$D|b3,5,4,6,#ffd27a|b8,4,5,7,#f48a8a|b3,15,3,6,#8fd0a8|b7,15,6,6,#d9a06a|b3,25,10,6,#e8e3dc|r5,27,6,1,#7fb2e8'],
  cookieJar: [0, '', 'b4,5,8,9,#d4f0fb|r5,3,6,2,#f48a8a|d6,9,1,#d9a06a|d10,11,1,#d9a06a|d7,12,1,#b07a4e'],
  fern: [8, '#e8956e', 'r2,6,5,2,#4f9a6a|r9,6,5,2,#4f9a6a|r4,3,4,2,#6cbf7a|r8,3,4,2,#6cbf7a|r7,0,2,8,#6cbf7a|r0,8,3,2,#4f9a6a|r13,8,3,2,#4f9a6a|r3,9,10,4,#5fb070|b4,13,8,10,$'],
  cherryTree: [18, '#fffaf3', 'r7,14,2,12,#8a5a3c|r5,16,2,1,#8a5a3c|o5,7,4,#f4b6c8|o11,7,4,#f4b6c8|o8,3,4,#f7c8d8|d6,8,1,#ffffff|d11,4,1,#ffffff|d9,9,1,#e88aa0|b4,24,8,10,$'],
  lavender: [8, '#fffaf3', 'r4,4,1,10,#6cbf7a|r7,2,1,12,#6cbf7a|r10,3,1,11,#6cbf7a|r3,2,2,4,#b89af0|r6,0,2,4,#a088e0|r9,1,2,4,#b89af0|r12,3,2,4,#a088e0|b3,13,10,10,$'],
  roses: [8, '#b07a4e', 'o5,7,4,#4f9a6a|o11,7,4,#4f9a6a|o8,4,4,#5fb070|d5,5,1,#f48a8a|d10,3,1,#e06a7a|d12,8,1,#f48a8a|d7,9,1,#e06a7a|b3,12,10,11,$'],
  orchid: [10, '#fffaf3', 'r7,2,1,14,#6cbf7a|r7,2,4,1,#6cbf7a|h11,2,#f4a6c8|h9,6,#f4a6c8|h11,9,#f7c8d8|r4,16,3,2,#4f9a6a|r9,16,3,2,#4f9a6a|b4,17,8,9,$'],
  ivy: [14, '#d9a06a', 'r7,8,2,22,#8a5a3c|r4,28,8,2,#8a5a3c|b3,4,10,6,$|o5,10,2,#6cbf7a|o11,12,2,#6cbf7a|o4,16,2,#4f9a6a|o12,18,2,#4f9a6a|o5,22,2,#6cbf7a|o8,2,3,#5fb070'],
  aloe: [6, '#f2b48a', 'r3,4,3,9,#8fd0a8|r6,0,3,13,#7cc098|r10,2,3,11,#8fd0a8|r2,7,2,4,#8fd0a8|r12,6,2,5,#8fd0a8|r7,3,1,7,#c8f0d0|b3,12,10,10,$'],
  moneyTree: [14, '#7a6a8a', 'r6,10,1,14,#a87a58|r9,10,1,14,#a87a58|o4,6,3,#6cbf7a|o12,6,3,#6cbf7a|o8,3,4,#5fb070|o7,9,3,#6cbf7a|b4,22,8,8,$'],
  lemonTree: [16, '#9db4ee', 'r7,12,2,14,#8a5a3c|o8,7,7,#4f9a6a|d6,5,1,#ffd34d|d11,8,1,#ffd34d|d8,11,1,#ffd34d|d4,9,1,#ffd34d|r6,2,2,1,#8fd0a8|b3,24,10,8,$'],
  mushrooms: [4, '#d9a06a', 'r4,7,2,6,#fff4e6|r10,5,2,8,#fff4e6|o5,6,3,#f48a8a|o11,4,3,#e06a5a|r4,5,1,1,#ffffff|r10,3,1,1,#ffffff|r6,6,1,1,#ffffff|b2,12,12,8,$'],
  olive: [16, '#e8e3dc', 'r7,10,2,16,#9a8a7a|r5,14,2,1,#9a8a7a|o4,6,3,#9ab08a|o12,6,3,#9ab08a|o8,3,4,#a8c098|d6,6,1,#5a5070|d11,4,1,#5a5070|b4,24,8,8,$'],
  vase: [10, '#9db4ee', 'r7,0,1,8,#6cbf7a|r9,2,1,6,#6cbf7a|h8,1,#f48a8a|o10,3,1,#ffd27a|b4,8,8,16,$|r5,10,6,2,$l|r6,7,4,2,$d'],
  discoBall: [16, '', 'r7,0,2,4,#a8a0b8|S8,9,5,#c8c0d0|f5,7,2,2,#ffffff|f10,10,2,2,#ffffff|r7,6,2,2,#f4a6c8|r9,12,2,1,#9db4ee|r7,14,2,14,#5a5070|r4,28,8,3,#5a5070'],
  neonHeart: [12, '#f48a8a', 'b1,0,14,16,#3a3448|r4,4,2,2,$|r10,4,2,2,$|r3,6,10,2,$|r4,8,8,2,$|r6,10,4,2,$|r7,12,2,1,$|r7,16,2,10,#5a5070|r4,26,8,2,#5a5070'],
  ovalRug: [0, '#ffd27a', 'b6,3,36,26,$|b2,7,44,18,$|r7,4,34,24,$|r3,8,42,16,$|r10,8,28,16,$l|h24,14,$'],
  runnerRug: [0, '#f4a6b8', 'b2,1,12,46,$|r4,3,8,42,$l|h8,10,$|h8,22,$|h8,34,$'],
  fairyJar: [0, '', 'b4,4,8,10,#d4f0fb|r5,3,6,1,#d9a06a|f6,7,1,1,#ffd34d|f9,9,1,1,#f4a6c8|f7,11,1,1,#ffd34d|f10,6,1,1,#9db4ee'],
  snowGlobe: [0, '', 'o8,7,5,#d4f0fb|r6,8,4,3,#8fd0a8|f5,4,1,1,#ffffff|f10,6,1,1,#ffffff|f8,3,1,1,#ffffff|b3,11,10,3,#b07a4e'],
  hourglass: [0, '', 'r4,2,8,1,#b07a4e|r4,13,8,1,#b07a4e|r5,3,6,3,#d4f0fb|r7,6,2,2,#d4f0fb|r5,8,6,5,#d4f0fb|r6,4,4,1,#ffd27a|r6,10,4,3,#ffd27a|f7,7,1,2,#ffd27a'],
  floorCandle: [10, '', 'b3,6,4,14,#fffaf3|b9,10,4,10,#fff4e6|f4,3,1,3,#ffd34d|f10,7,1,3,#ffd34d|r2,20,12,2,#d9a06a'],
  bigTeddy: [10, '#d9a87a', 'o4,2,2,$|o12,2,2,$|o8,8,6,$|d8,10,2,$l|r6,7,1,1,O|r10,7,1,1,O|r8,9,1,1,O|o8,20,6,$|d8,21,3,$l|o3,24,2,$|o13,24,2,$|r7,13,3,1,#f48a8a'],
  // The giant teddy, drawn at a single tile: same ears, muzzle, belly, feet and pink bow, scaled to fit on a shelf.
  plush: [0, '#d9a87a', 'o4,1,1,$|o9,1,1,$|o6,4,3,$|d6,5,1,$l|r5,3,1,1,O|r8,3,1,1,O|r6,5,1,1,O|o6,11,3,$|d6,11,1,$l|r5,8,2,1,#f48a8a|o3,14,1,$|o9,14,1,$'],
  birdcage: [16, '', 'r7,0,2,3,#ffd34d|r3,4,10,1,#ffd34d|r3,4,1,18,#ffd34d|r6,4,1,18,#ffd34d|r9,4,1,18,#ffd34d|r12,4,1,18,#ffd34d|r2,22,12,2,#ffd34d|o8,13,2,#7fb2e8|r10,13,1,1,#f28a3a|r7,24,2,6,#a8a0b8|r4,30,8,2,#a8a0b8'],
  standingDesk: [10, '#fffaf3', 'b9,0,14,7,#3a3448|r10,1,12,4,#7fb2e8|b0,6,32,5,$|r3,11,3,15,#5a5070|r26,11,3,15,#5a5070|r1,24,30,2,#5a5070'],
  draftingTable: [10, '#d9a06a', 'r4,10,2,16,$D|r26,10,2,16,$D|r4,20,24,2,$D|b1,2,30,10,#fffaf3|r3,4,26,6,#cfe1f7|r6,6,12,1,#7fb2e8|r8,8,8,1,#7fb2e8|r22,3,1,7,#f48a8a'],
  filingCabinet: [10, '#b8b0c0', 'b1,0,14,26,$|r2,8,12,1,$D|r2,17,12,1,$D|r6,4,4,1,O|r6,12,4,1,O|r6,21,4,1,O'],
  whiteboard: [18, '', 'b0,0,32,20,#e8e3dc|r2,2,28,16,#ffffff|r4,5,10,1,#7fb2e8|r4,8,14,1,#7fb2e8|r20,5,6,6,#f48a8a|r21,6,4,4,#ffffff|r3,20,2,14,#a8a0b8|r27,20,2,14,#a8a0b8|r2,19,28,1,#a8a0b8'],
  printer: [0, '', 'r4,4,8,3,#fffaf3|b2,6,12,8,#e8e3dc|r3,9,10,1,#a8a0b8|f11,7,1,1,#8fd0a8|r4,12,8,2,#fffaf3'],
  laptop: [0, '#b8b0c0', 'b3,3,10,8,$|r4,4,8,6,#7fb2e8|h8,6,#fffaf3|b2,10,12,4,$l'],
  monitor: [0, '', 'b2,1,12,9,#3a3448|r3,2,10,7,#8fc4f0|r4,3,4,1,#fffaf3|r7,10,2,3,#5a5070|r5,13,6,1,#5a5070'],
  pencilCup: [0, '', 'r6,4,1,5,#ffd34d|r8,3,1,6,#7fb2e8|r10,5,1,4,#8fd0a8|r6,3,1,1,#f48a8a|b5,8,6,6,#f4a6b8'],
  bubbleTea: [0, '', 'r8,1,1,5,#f48a8a|b5,5,6,9,#f2d8c0|r6,10,4,3,#5a3a2a|r6,11,1,1,#3a2633|r8,12,1,1,#3a2633|r5,5,6,1,#fffaf3'],
  orangeJuice: [0, '', 'r9,2,1,4,#8fd0a8|b5,5,6,9,#ffd27a|r6,6,4,2,#fff3b0|o12,6,2,#f28a3a'],
  harp: [18, '', 'r2,2,2,30,#d9a628|r2,2,10,2,#d9a628|r11,4,2,4,#d9a628|r12,8,1,24,#d9a628|r4,6,1,24,#fff4e6|r6,6,1,24,#fff4e6|r8,7,1,24,#fff4e6|r10,8,1,23,#fff4e6|r1,31,14,3,#b07a4e'],
  violin: [8, '', 'r3,4,1,18,#5a5070|r12,4,1,18,#5a5070|r3,20,10,1,#5a5070|r7,0,2,6,#5a3620|o8,9,3,#c88a4a|o8,14,4,#c88a4a|r8,8,1,8,#fff4e6'],
  microphone: [14, '', 'o8,2,2,#4a4458|r7,1,1,1,#c8c0d0|r7,4,2,4,#2b2530|r7,8,1,20,#5a5070|r7.5,8,0.5,20,#8a8090|r4,28,8,2,#4a4458|r4,28,8,1,#7a7090|f11,0,1,2,#f4a6c8|f13,2,1,2,#f4a6c8'],
  sewingTable: [8, '', 'b0,8,16,6,#d9a06a|r2,14,1,10,#8a5a3c|r13,14,1,10,#8a5a3c|b2,1,11,8,#fffaf3|r3,2,8,2,#f4a6b8|r10,6,2,4,#a8a0b8|b6,7,3,2,#9db4ee'],
  potteryWheel: [6, '', 'b1,10,14,12,#7fb2e8|r2,8,12,3,#a8a0b8|o8,6,3,#c8805a|r6,2,4,4,#d9906a|r7,1,2,1,#e8a07a'],
  typewriter: [0, '', 'r4,2,8,4,#fffaf3|b2,5,12,6,#7a9a8a|r3,10,10,4,#5a7a6a|r4,11,1,1,#fffaf3|r6,11,1,1,#fffaf3|r8,11,1,1,#fffaf3|r10,11,1,1,#fffaf3|r12,7,2,1,#a8a0b8'],
  tripod: [14, '', 'b3,0,10,7,#3a3448|o8,3,2,#7fb2e8|r12,1,1,1,#f48a8a|r7,7,2,4,#5a5070|r7,11,1,17,#a8a0b8|r3,26,1,4,#a8a0b8|r12,26,1,4,#a8a0b8|r4,24,8,1,#a8a0b8'],
  craftTable: [8, '#f0d2a8', 'b0,6,32,8,$|r2,14,2,10,$D|r28,14,2,10,$D|b3,2,7,5,#f48a8a|b11,3,6,4,#9db4ee|r19,4,8,1,#ffd27a|r19,6,6,1,#8fd0a8|d27,3,2,#b89af0'],
  loom: [14, '', 'r2,0,2,30,#b07a4e|r28,0,2,30,#b07a4e|r2,2,28,2,#b07a4e|r4,4,24,12,#fff4e6|r4,6,24,2,#f48a8a|r4,10,24,2,#9db4ee|r4,14,24,2,#ffd27a|r2,18,28,2,#b07a4e'],
  saxophone: [12, '', 'r6,0,2,4,#3a3448|r7,3,2,14,#ffd34d|o9,19,3,#ffd34d|r10,14,3,4,#ffd34d|r8,8,1,1,#fff3b0|r8,11,1,1,#fff3b0|r4,24,8,2,#5a5070'],
  chessTable: [6, '#b07a4e', 'r7,12,2,8,$D|r4,20,8,2,$D|b0,2,16,10,$|r2,4,12,6,#fffaf3|r2,4,3,3,#3a3448|r8,4,3,3,#3a3448|r5,7,3,3,#3a3448|r11,7,3,3,#3a3448|r4,0,1,4,#3a3448|r10,1,1,3,#fffaf3'],
  airHockey: [6, '', 'r3,16,3,6,#5a5070|r26,16,3,6,#5a5070|b0,2,32,14,#7fb2e8|r2,4,28,10,#ffffff|r15,4,1,10,#f48a8a|o6,9,2,#f48a8a|o26,9,2,#ffd34d|s14,8,3,2,#3a3448'],
  pinball: [14, '#f48a8a', 'b1,0,14,10,#3a3448|f3,2,10,6,#ffd27a|b0,9,16,14,$|r2,11,12,10,#2b2530|o5,14,1,#ffd34d|o11,16,1,#7fb2e8|f8,18,1,1,#ffffff|r2,23,2,7,#5a5070|r12,23,2,7,#5a5070'],
  clawMachine: [20, '#b89af0', 'b0,0,16,6,$|f3,2,10,2,#ffd27a|b0,5,16,16,#d4f0fb|r7,6,1,4,#a8a0b8|r6,10,3,1,#a8a0b8|o4,17,2,#f48a8a|o9,18,2,#ffd27a|o13,17,2,#8fd0a8|b0,20,16,16,$|r6,24,4,4,#3a3448'],
  dartboard: [16, '', 'r7,14,2,14,#8a5a3c|r4,28,8,2,#8a5a3c|o8,7,6,#3a3448|d8,7,5,#fff4e6|d8,7,3,#f48a8a|d8,7,1,#3a3448|r9,4,3,1,#ffd34d'],
  pingPong: [6, '', 'r3,30,3,6,#3a3448|r42,30,3,6,#3a3448|b0,2,48,28,#4f8ac0|r2,4,44,24,#5a9ad0|r23,4,1,24,#ffffff|r0,15,48,1,#e8e3dc|r22,0,4,32,#fffaf3|o12,10,2,#f48a8a|o36,20,2,#e06a5a|d30,12,1,#ffffff'],
  boardGame: [0, '', 'b2,8,12,6,#fffaf3|r3,9,5,2,#f48a8a|r8,11,5,2,#7fb2e8|r5,6,2,3,#8fd0a8|r10,5,2,4,#ffd27a|r12,12,1,1,O'],
  puzzleTable: [4, '#d9a06a', 'r3,12,2,10,$D|r27,12,2,10,$D|b0,2,32,10,$|r3,4,20,6,#9db4ee|r3,4,8,3,#8fd0a8|r14,7,9,3,#ffd27a|r24,5,3,3,#f48a8a|r27,7,2,2,#b89af0'],
  ballPit: [0, '#9db4ee', 'b0,2,32,30,$|r2,4,28,26,$l|S6,8,2,#f48a8a|S12,10,2,#ffd27a|S20,8,2,#8fd0a8|S26,12,2,#b89af0|S8,16,2,#7fb2e8|S16,18,2,#f48a8a|S24,20,2,#ffd27a|S10,24,2,#8fd0a8|S20,26,2,#f4a6c8'],
  bowling: [6, '', 'r6,2,2,8,#ffffff|r9,4,2,8,#ffffff|r12,2,2,8,#ffffff|r6,4,2,1,#f48a8a|r9,6,2,1,#f48a8a|r12,4,2,1,#f48a8a|b5,12,10,3,#d9a06a|o3,18,3,#3a3448'],
  vrHeadset: [0, '', 'b2,7,12,6,#3a3448|r3,8,4,3,#7fb2e8|r9,8,4,3,#7fb2e8|r1,9,1,2,#5a5070|r14,9,1,2,#5a5070|f7,6,2,1,#8fd0a8'],
  gamerBeanbag: [4, '', 'S8,10,7,#3a3448|r3,6,10,1,#f48a8a|r4,8,8,1,#7fb2e8'],
  retroTV: [12, '#b07a4e', 'r4,0,1,5,#3a3448|r11,0,1,5,#3a3448|b0,4,16,16,$|b2,6,10,11,#2b2530|f3,7,8,9,#8fc4f0|r13,8,2,2,#ffd27a|r13,12,2,2,#f48a8a|r3,20,2,8,$D|r11,20,2,8,$D'],
  yogaMat: [0, '#b89af0', 'b1,6,14,9,$|r2,7,12,1,$l|o14,7,2,$d'],
  rowingMachine: [4, '', 'r1,14,30,2,#5a5070|b2,6,10,6,#3a3448|o6,9,3,#7fb2e8|b14,10,8,3,#2b2530|r24,6,6,2,#a8a0b8|r26,8,2,8,#5a5070'],
  kettlebells: [4, '#f48a8a', 'r2,17,12,2,#7a7090|o5,12,3,#3a3448|r3,7,5,2,#3a3448|o11,13,3,$|r9,8,5,2,$'],
  pullUpBar: [20, '', 'r1,0,2,36,#5a5070|r13,0,2,36,#5a5070|r1,2,14,2,#a8a0b8|r0,34,4,2,#5a5070|r12,34,4,2,#5a5070'],
  weightBench: [10, '', 'r2,0,2,22,#5a5070|r28,0,2,22,#5a5070|r0,4,32,2,#a8a0b8|b0,1,4,8,#3a3448|b28,1,4,8,#3a3448|b6,12,22,5,#f48a8a|r8,17,2,8,#5a5070|r24,17,2,8,#5a5070'],
  stepper: [8, '', 'r2,0,12,2,#a8a0b8|r3,2,1,14,#a8a0b8|r12,2,1,14,#a8a0b8|b2,14,12,6,#3a3448|b3,12,4,3,#8fd0a8|b9,14,4,3,#8fd0a8|r1,20,14,2,#5a5070'],
  jumpRope: [0, '', 'r2,14,12,1,#7a7090|r2,4,2,4,#f48a8a|r12,4,2,4,#f48a8a|r3,8,1,4,#ffd27a|r12,8,1,4,#ffd27a|r4,12,8,1,#ffd27a'],
  balanceBoard: [0, '#d9a06a', 'o8,13,2,#5a5070|b0,8,16,4,$|r2,9,12,1,$l'],
  foamRoller: [0, '#7fb2e8', 'b1,7,14,7,$|r2,8,12,1,$l|r4,7,1,7,$d|r8,7,1,7,$d|r12,7,1,7,$d'],
  speedBag: [16, '', 'b0,0,16,4,#8a5a3c|r7,4,2,2,#a8a0b8|o8,9,3,#f48a8a|r7,6,1,1,#ffffff|r7,13,2,19,#5a5070|r3,30,10,2,#5a5070'],
  elliptical: [14, '', 'r3,0,2,18,#5a5070|r11,0,2,18,#5a5070|b4,2,8,4,#3a3448|f6,3,4,1,#8fd0a8|o8,22,5,#7a7090|d8,22,3,#5a5070|r1,28,14,2,#5a5070'],
  hulaHoop: [4, '', 'r4,7,8,1,#ffd27a|r2,8,12,1,#f48a8a|r1,9,1,7,#f48a8a|r14,9,1,7,#f48a8a|r2,16,12,1,#f48a8a|r4,17,8,1,#ffd27a'],
  medicineBalls: [2, '', 'S12,10,3,#7a7090|r10,9,4,1,#ffd27a|S5,13,4,#3a3448|r2,12,6,1,#f48a8a'],
  boxingDummy: [16, '', 'o8,30,4,#3a3448|r7,22,2,6,#5a5070|b4,6,8,16,#e06a5a|r3,8,10,2,#3a3448|o8,3,3,#f2c48a'],
  scratchPost: [10, '#f4a6b8', 'r6,4,4,18,#e8d3b0|r6,7,4,1,#c8a878|r6,11,4,1,#c8a878|r6,15,4,1,#c8a878|r6,19,4,1,#c8a878|b1,21,14,5,$|b2,0,12,4,$'],
  birdPerch: [16, '', 'r7,4,2,24,#b07a4e|r2,2,12,2,#b07a4e|o12,6,2,#8fd0a8|r4,28,8,4,#8a5a3c'],
  petSofa: [4, '#9db4ee', 'b1,0,14,9,$d|b0,6,4,12,$|b12,6,4,12,$|b3,8,10,8,$l|r2,18,2,2,O|r12,18,2,2,O'],
  foodBowl: [0, '#f48a8a', 'b3,10,10,4,$|r4,9,8,2,#c8805a|r5,8,2,1,#a8603a|r9,8,2,1,#a8603a'],
  fountain: [0, '', 'b3,9,10,5,#cfe1f7|r5,8,6,2,#7fb2e8|r7,4,2,4,#fffaf3|f6,3,1,1,#7fb2e8|f9,2,1,1,#7fb2e8'],
  toyMouse: [0, '', 'b5,10,6,4,#b8b0c0|r3,12,2,1,#f4a6b8|r9,11,1,1,O|r6,9,2,1,#f4a6b8'],
  petTunnel: [2, '#ffd27a', 'b0,4,32,14,$|r2,6,28,1,$l|r8,4,1,14,$d|r16,4,1,14,$d|r24,4,1,14,$d|o3,11,5,#3a2633'],
  petStairs: [8, '#d9b48a', 'b10,0,6,24,$|b5,8,6,16,$l|b0,16,6,8,$'],
  treatJar: [0, '', 'b4,4,8,10,#d4f0fb|r5,2,6,2,#f4a6b8|r6,8,4,2,#c8805a|r7,11,3,1,#c8805a'],
  petBasket: [2, '#f4a6b8', 'r4,2,1,4,#c8a078|r11,2,1,4,#c8a078|r4,1,8,1,#c8a078|b0,6,16,10,#d9b48a|r1,8,14,1,#c8a078|r1,11,14,1,#c8a078|b2,4,12,5,$'],
  petHammock: [6, '#8fd0a8', 'r0,0,2,20,#b07a4e|r14,0,2,20,#b07a4e|b2,8,12,6,$|r3,9,10,1,$l|r1,18,14,2,#b07a4e'],
  agility: [6, '', 'r1,0,2,22,#f48a8a|r13,0,2,22,#f48a8a|r1,8,14,2,#ffffff|r3,8,2,2,#7fb2e8|r9,8,2,2,#7fb2e8|r0,20,4,2,#5a5070|r12,20,4,2,#5a5070'],
  ghost: [10, '', 'b2,0,12,18,#fffaf3|r2,18,2,2,#fffaf3|r6,18,2,2,#fffaf3|r10,18,2,2,#fffaf3|r5,6,2,2,O|r9,6,2,2,O|r7,10,2,2,O|r3,9,2,1,#f4a6c8|r11,9,2,1,#f4a6c8'],
  cauldron: [6, '', 'f5,4,2,2,#8fd0a8|f10,2,2,2,#b8f0c8|o8,14,7,#3a3448|r1,8,14,3,#3a3448|r2,8,12,2,#8fd0a8|r2,20,2,2,#3a3448|r12,20,2,2,#3a3448'],
  tombstone: [8, '', 'r0,20,16,4,#6cbf7a|b2,0,12,22,#a8a0b8|r3,1,10,2,#c8c0d0|r7,4,2,5,#7a7090|r5,6,6,1,#7a7090|r4,12,8,1,#7a7090'],
  scarecrow: [18, '', 'r7,8,2,26,#8a5a3c|r1,12,14,2,#8a5a3c|b4,12,8,10,#7fb2e8|r3,22,2,3,#ffd34d|r11,22,2,3,#ffd34d|o8,5,4,#f2dca0|r4,0,8,3,#b07a4e|r2,2,12,1,#b07a4e|r6,4,1,1,O|r9,4,1,1,O'],
  candyBowl: [0, '', 'd5,8,1,#f48a8a|d8,7,1,#8fd0a8|d11,8,1,#ffd27a|b2,9,12,5,#f28a3a|r4,10,8,1,#fffaf3'],
  gingerbread: [0, '', 'b3,7,10,7,#c8805a|r4,4,8,1,#fffaf3|r3,5,10,2,#fffaf3|r2,7,12,1,#fffaf3|r7,10,2,4,#8a5a3c|d5,9,1,#f48a8a|d11,9,1,#8fd0a8'],
  menorah: [0, '', 'r2,6,1,4,#ffd34d|r4,6,1,4,#ffd34d|r6,6,1,4,#ffd34d|r8,4,1,6,#ffd34d|r10,6,1,4,#ffd34d|r12,6,1,4,#ffd34d|r2,10,11,1,#ffd34d|r7,11,2,3,#ffd34d|f2,4,1,2,#f28a3a|f4,4,1,2,#f28a3a|f8,2,1,2,#f28a3a|f12,4,1,2,#f28a3a'],
  snowflakeLamp: [12, '', 'r7,12,2,14,#a8a0b8|r4,26,8,2,#a8a0b8|r7,0,2,12,#cfeaf5|r2,5,12,2,#cfeaf5|r3,1,2,2,#cfeaf5|r11,1,2,2,#cfeaf5|r3,9,2,2,#cfeaf5|r11,9,2,2,#cfeaf5|f7,5,2,2,#ffffff'],
  eggBasket: [0, '', 'r4,7,8,1,#c8a078|o5,9,2,#f4a6c8|o8,8,2,#9db4ee|o11,9,2,#ffd27a|b2,10,12,4,#d9b48a'],
  heartBalloon: [20, '', 'r6,8,1,24,#e8e3dc|r11,11,1,21,#e8e3dc|r4,4,4,3,#f48a8a|h5,2,#f48a8a|r10,7,4,3,#f4a6c8|h11,5,#f4a6c8|b4,30,8,4,#fffaf3'],
  clover: [6, '', 'r7,6,2,8,#4f9a6a|o5,4,2,#6cbf7a|o11,4,2,#6cbf7a|o5,9,2,#6cbf7a|o11,9,2,#6cbf7a|b3,13,10,9,#ffd27a'],
  partyBalloons: [20, '', 'r4,7,1,24,#e8e3dc|r8,11,1,20,#e8e3dc|r11,6,1,25,#e8e3dc|o4,4,3,#7fb2e8|o11,3,3,#ffd27a|o8,8,3,#f48a8a|b3,30,10,4,#b89af0'],
  lanternString: [16, '', 'r1,0,1,32,#8a5a3c|r14,0,1,32,#8a5a3c|r1,2,14,1,#3a3448|o4,6,2,#f48a8a|o8,7,2,#ffd27a|o12,6,2,#f48a8a|f4,6,1,1,#fff3b0|f8,7,1,1,#fff3b0|f12,6,1,1,#fff3b0'],
  diya: [0, '', 'f7,6,2,4,#ffd34d|f7,7,1,2,#fff3b0|b3,10,10,4,#c8805a|r5,11,6,1,#f2b48a'],
  sleigh: [8, '#e06a5a', 'r0,22,32,2,#ffd34d|r1,20,1,2,#ffd34d|r29,18,2,4,#ffd34d|b2,0,8,14,$|b2,8,28,12,$|r4,10,24,2,#ffd34d|b20,4,8,6,#4f9a6a|h24,6,#ffd34d'],
  reindeer: [10, '', 'r3,0,1,4,#b07a4e|r12,0,1,4,#b07a4e|r2,0,2,1,#b07a4e|r12,0,2,1,#b07a4e|o8,18,6,#c8966a|d8,19,3,#e8d3b0|o8,6,4,#c8966a|r6,5,1,1,O|r9,5,1,1,O|d8,8,1,#f48a8a'],
  // ---- festivals ----
  skyLantern: [16, '', 'r12,0,2,32,#8a5a3c|r6,1,8,1,#8a5a3c|r7,2,1,3,#3a3448|b3,5,9,9,#f28a3a|r5,7,5,5,#ffd27a|f6,8,3,3,#fff3b0|r4,14,1,6,#f48a8a|r7,14,1,8,#f48a8a|r10,14,1,6,#f48a8a|b9,29,7,3,#8a5a3c'],
  mithaiBox: [0, '', 'b2,7,12,7,#f4a6c8|r2,10,12,1,#ffd34d|o5,5,1,#ffd27a|o8,4,1,#fffaf3|o11,5,1,#f28a3a'],
  sparklers: [2, '', 'b3,9,10,9,#e06a5a|r3,12,10,1,#ffd34d|r5,1,1,8,#a8a0b8|r8,0,1,9,#a8a0b8|r11,2,1,7,#a8a0b8|f4,0,3,2,#fff3b0|f7,0,3,1,#ffd34d|f10,1,3,2,#fff3b0|f8,1,1,1,#ffffff'],
  gulal: [0, '', 'r1,12,14,2,#e8e3dc|o4,10,2,#f48a8a|o11,10,2,#8fd0a8|o8,7,2,#ffd27a|o8,11,2,#b89af0'],
  colourRug: [0, '', 'd6,8,5,#f48a8a|d14,6,4,#ffd27a|d20,9,5,#8fd0a8|d27,7,4,#b89af0|d11,11,3,#7fb2e8|d24,12,2,#f4a6c8|d3,3,1,#ffd27a|d29,13,1,#f48a8a'],
  dandiya: [0, '', 'r3,3,2,11,#e06a5a|r11,3,2,11,#ffd34d|r3,5,2,1,#ffd34d|r3,9,2,1,#8fd0a8|r11,6,2,1,#e06a5a|r11,10,2,1,#8fd0a8|r2,13,4,1,#fffaf3|r10,13,4,1,#fffaf3'],
  garbaLamp: [4, '', 'f7,0,2,3,#ffd34d|r6,3,4,2,#a8603a|o8,11,6,#c8805a|r3,11,10,1,#f48a8a|f5,8,1,1,#ffd34d|f10,8,1,1,#ffd34d|f8,9,1,1,#fff3b0|f5,13,1,1,#fff3b0|f11,13,1,1,#ffd34d'],
  marigold: [16, '', 'r1,0,1,32,#8a5a3c|r14,0,1,32,#8a5a3c|r1,1,14,1,#8a5a3c|o4,5,2,#f28a3a|o8,7,2,#ffd34d|o12,5,2,#f28a3a|r4,8,1,4,#4f9a6a|r8,10,1,4,#4f9a6a|r12,8,1,4,#4f9a6a|o4,13,1,#ffd34d|o12,13,1,#ffd34d'],
  modak: [0, '', 'r1,12,14,2,#e8e3dc|o4,10,2,#fffaf3|o8,9,2,#fffaf3|o12,10,2,#fffaf3|r4,7,1,1,#f2c48a|r8,6,1,1,#f2c48a|r12,7,1,1,#f2c48a'],
  kite: [14, '#f4a6b8', 'r7,14,2,16,#8a5a3c|b4,28,8,2,#8a5a3c|r6,0,4,1,O|r5,1,6,1,O|r4,2,8,1,O|r3,3,10,1,O|r2,4,12,2,O|r3,6,10,1,O|r4,7,8,1,O|r5,8,6,1,O|r6,9,4,1,O|r7,10,2,1,O|r7,1,2,1,$|r6,2,4,1,$|r5,3,6,1,$|r3,4,10,2,$|r5,6,6,1,$d|r6,7,4,1,$d|r7,8,2,1,$d|r8,1,1,8,$l|r8,11,1,3,#e8e3dc|r9,12,2,1,#f48a8a|r6,13,2,1,#8fd0a8'],
  pongalPot: [4, '', 'r1,0,1,20,#8fd0a8|r14,0,1,20,#8fd0a8|r1,0,1,1,#4f9a6a|r14,0,1,1,#4f9a6a|o8,13,6,#c8805a|r4,7,8,2,#fffaf3|o6,6,1,#fffaf3|o10,5,1,#fffaf3|r3,12,10,1,#ffd34d|r4,15,8,1,#f48a8a'],
  bonfire: [2, '', 'r1,15,14,3,#8a5a3c|r3,13,10,2,#b07a4e|r2,14,4,1,#6a4a32|r10,14,4,1,#6a4a32|r4,6,8,7,#f28a3a|r6,3,4,10,#ffd34d|f5,4,2,4,#ffd34d|f9,2,2,4,#f28a3a|f7,7,2,4,#fff3b0'],
  pookalam: [0, '', 'o16,16,13,#f28a3a|d16,16,11,#ffd34d|d16,16,9,#f48a8a|d16,16,7,#fffaf3|d16,16,5,#b89af0|d16,16,3,#ffd34d|d16,16,1,#e06a5a|d16,4,1,#4f9a6a|d16,28,1,#4f9a6a|d4,16,1,#4f9a6a|d28,16,1,#4f9a6a'],
  dhol: [0, '', 'b1,5,14,9,#e06a5a|r1,7,14,1,#ffd34d|r1,11,14,1,#ffd34d|r3,5,1,9,#8a5a3c|r12,5,1,9,#8a5a3c|r0,5,1,9,#fffaf3|r15,5,1,9,#fffaf3'],
  rakhiThali: [0, '', 'o8,10,6,#ffd34d|r4,10,8,1,#f2c48a|o5,9,1,#f48a8a|o11,9,1,#e06a5a|r7,7,2,3,#c8805a|f7,5,2,2,#ffd34d'],
  dahiHandi: [16, '', 'r1,0,1,32,#8a5a3c|r14,0,1,32,#8a5a3c|r1,1,14,1,#8a5a3c|r8,2,1,5,#3a3448|o8,12,5,#c8805a|r4,8,9,2,#fffaf3|r3,12,10,1,#f48a8a|r5,15,6,1,#ffd34d'],
  indianFlag: [14, '', 'r2,0,1,28,#a8a0b8|r3,1,11,3,#f28a3a|r3,4,11,3,#fffaf3|r3,7,11,3,#4f9a6a|r7,4,3,3,#3a6ab8|r8,5,1,1,#fffaf3|b0,27,6,3,#a8a0b8'],
  tricolourBalloons: [20, '', 'r4,7,1,24,#e8e3dc|r8,11,1,20,#e8e3dc|r11,6,1,25,#e8e3dc|o4,4,3,#f28a3a|o11,3,3,#4f9a6a|o8,8,3,#fffaf3|b3,30,10,4,#7fb2e8'],
  eidLantern: [6, '', 'r7,0,2,2,#ffd34d|r5,2,6,2,#ffd34d|b3,4,10,12,#4f9a6a|r5,6,6,8,#ffd27a|f6,7,4,6,#fff3b0|r7,6,2,8,#4f9a6a|b4,16,8,3,#ffd34d|r3,19,10,2,#c8a040'],
  crescentLamp: [12, '', 'r7,16,2,10,#a8a0b8|b4,26,8,2,#a8a0b8|o8,8,7,#3a4280|d8,8,5,#ffd34d|d10,7,5,#3a4280|f12,4,1,1,#fff3b0|f4,13,1,1,#fff3b0|r13,10,1,1,#fff3b0'],
  datesPlate: [0, '', 'r1,12,14,2,#e8e3dc|o4,10,2,#8a5a3c|o8,9,2,#a8603a|o12,10,2,#8a5a3c|r3,9,1,1,#c8805a|r7,8,1,1,#c8805a'],
  sheerKhurma: [0, '', 'b2,8,12,6,#fffaf3|r3,8,10,2,#f2dca0|r5,8,1,1,#8a5a3c|r9,9,1,1,#8fd0a8|r7,8,1,1,#c8a078|r1,13,14,1,#e8e3dc'],
  prayerMat: [0, '', 'b2,1,12,30,#4f9a6a|r4,3,8,26,#6cbf7a|r6,5,4,6,#ffd34d|r7,4,2,1,#ffd34d|r5,14,6,1,#ffd34d|r5,24,6,1,#ffd34d|r2,29,12,1,#ffd34d'],
  greenBunting: [16, '', 'r1,0,1,32,#8a5a3c|r14,0,1,32,#8a5a3c|r1,2,14,1,#3a3448|r2,3,3,3,#4f9a6a|r3,6,1,1,#4f9a6a|r6,3,3,3,#fffaf3|r7,6,1,1,#fffaf3|r10,3,3,3,#4f9a6a|r11,6,1,1,#4f9a6a|o8,12,2,#ffd34d|r9,11,2,2,#4f9a6a'],
  biryaniPot: [0, '', 'o8,10,5,#a8a0b8|r3,6,10,2,#ffd27a|o6,6,1,#f28a3a|o10,5,1,#fffaf3|r3,9,10,1,#8a8098|r2,9,1,2,#8a8098|r13,9,1,2,#8a8098'],
  stocking: [0, '#e06a5a', 'b5,1,6,10,$|b5,8,9,6,$|r5,1,6,3,#fffaf3|r12,10,2,3,#fffaf3|r6,5,4,1,$d'],
  wreath: [12, '', 'r7,16,2,10,#8a5a3c|b4,26,8,2,#8a5a3c|d8,2,2,#4f9a6a|d12,4,2,#4f9a6a|d14,8,2,#4f9a6a|d12,12,2,#4f9a6a|d8,14,2,#4f9a6a|d4,12,2,#4f9a6a|d2,8,2,#4f9a6a|d4,4,2,#4f9a6a|d8,2,1,#6cbf7a|d14,8,1,#6cbf7a|d2,8,1,#6cbf7a|o12,4,1,#e06a5a|o4,12,1,#e06a5a|r6,13,4,3,#e06a5a'],
  candyCane: [14, '', 'r6,0,5,2,#e06a5a|r11,1,2,5,#fffaf3|r11,4,2,2,#e06a5a|r4,1,2,3,#fffaf3|r6,2,3,28,#fffaf3|r6,6,3,2,#e06a5a|r6,12,3,2,#e06a5a|r6,18,3,2,#e06a5a|r6,24,3,2,#e06a5a|b3,28,9,2,#a8a0b8'],
  batGarland: [16, '', 'r1,0,1,32,#3a3448|r14,0,1,32,#3a3448|r1,2,14,1,#3a3448|r5,3,1,3,#a8a0b8|r10,3,1,8,#a8a0b8|r1,6,9,1,#3a3448|r2,7,7,1,#3a3448|r4,5,3,3,#3a3448|r1,5,1,1,#3a3448|r9,5,1,1,#3a3448|f5,6,1,1,#ffd34d|r6,12,8,1,#3a3448|r7,13,6,1,#3a3448|r9,11,3,3,#3a3448|r6,11,1,1,#3a3448|r13,11,1,1,#3a3448|f10,12,1,1,#ffd34d'],
  witchHat: [0, '', 'r1,12,14,2,#3a3448|b4,6,8,7,#3a3448|b5,3,6,4,#3a3448|r9,1,3,2,#3a3448|r4,10,8,2,#b89af0|r7,10,2,2,#ffd34d'],
  easterBunny: [6, '', 'o8,15,5,#fffaf3|o8,8,4,#fffaf3|r5,0,2,6,#fffaf3|r9,0,2,6,#fffaf3|r4,0,1,5,O|r7,0,1,5,O|r8,0,1,5,O|r11,0,1,5,O|r6,1,1,3,#f4a6c8|r9,1,1,3,#f4a6c8|r6,8,1,1,O|r9,8,1,1,O|d8,10,1,#f4a6c8|o12,17,2,#fffaf3'],
  easterLilies: [4, '', 'b4,12,8,8,#c8805a|r5,13,6,1,#e8a070|r7,5,1,7,#4f9a6a|r10,6,1,6,#4f9a6a|r4,7,1,5,#4f9a6a|o7,4,2,#fffaf3|o11,5,2,#fffaf3|o4,6,2,#fffaf3|r7,4,1,1,#ffd34d|r11,5,1,1,#ffd34d|r4,6,1,1,#ffd34d'],
  hotCrossBuns: [0, '', 'r1,12,14,2,#e8e3dc|o4,10,3,#d9a06a|o11,10,3,#d9a06a|r2,10,5,1,#fffaf3|r4,8,1,5,#fffaf3|r9,10,5,1,#fffaf3|r11,8,1,5,#fffaf3'],
  lotusLamp: [0, '', 'r4,13,8,1,#8fd0a8|r3,10,10,3,#f4a6c8|r2,9,2,2,#f4a6c8|r12,9,2,2,#f4a6c8|r5,7,2,4,#f7c0c8|r9,7,2,4,#f7c0c8|r7,6,2,5,#fbd8e0|f7,3,2,3,#ffd34d|r7,5,2,1,#c8805a'],
  deskCalendar: [0, '', 'b3,4,10,10,#fffaf3|r3,4,10,3,#e06a5a|r5,2,1,3,#3a3448|r10,2,1,3,#3a3448|r5,9,1,1,#a8a0b8|r7,9,1,1,#a8a0b8|r9,9,1,1,#e06a5a|r5,11,1,1,#a8a0b8|r7,11,1,1,#a8a0b8|r9,11,1,1,#a8a0b8'],
  // The air conditioner hangs on the wall: a wide white body, two louver slats across the front, a cool readout and
  // a single mint standby light. Trades its colour with the room like any other pastel piece. Its body is inset
  // inside the two wall tiles (4 px at the sides, 3 px above in the lower row and clear of the crown in the upper
  // one, and the wall's whole bottom trim left clear below), with a soft shadow on the paper under it, so the
  // wallpaper and the wall's base stay visible on every side and the unit never sits flush against the ceiling.
  aircon: [0, '#fdf4eb', 'b4,3,24,8,$|r6,4,12,1,$l|r21,4,4,1,#9db4ee|r26,4,1,1,#7de0b0|r22,5,2,1,$l|r6,6,20,1,$d|r6,8,20,1,#b9aebd|r5,11,22,1,I'],
};
type Shape = { k: string; n: number[]; col: string };
const parsed = new Map<string, Shape[]>();
function recipeDraw(item: string): Draw | undefined {
  const rec = RECIPES[item];
  if (!rec) return undefined;
  const [up, base, src] = rec;
  let shapes = parsed.get(item);
  if (!shapes) {
    shapes = src.split('|').map((p) => { const a = p.slice(1).split(','); return { k: p[0], n: a.slice(0, -1).map(Number), col: a[a.length - 1] }; });
    parsed.set(item, shapes);
  }
  return (c, x, y, t, col = base || '#f2b48a') => {
    const Y = y - up;
    const paint = (s: string) => (s === '$' ? col : s === '$d' ? shade(col, -0.15) : s === '$D' ? shade(col, -0.3) : s === '$l' ? shade(col, 0.15) : s === 'O' ? OUT : s === 'I' ? INK_SHADOW : s);
    for (const { k, n, col: sc } of shapes!) {
      const fill = paint(sc);
      if (k === 'b') box(c, x + n[0], Y + n[1], n[2], n[3], fill);
      else if (k === 'r') r(c, x + n[0], Y + n[1], n[2], n[3], fill);
      else if (k === 'd') disc(c, x + n[0], Y + n[1], n[2], fill);
      else if (k === 'o') { disc(c, x + n[0], Y + n[1], n[2] + 1, OUT); disc(c, x + n[0], Y + n[1], n[2], fill); }
      else if (k === 'S') sphere(c, x + n[0], Y + n[1], n[2], fill);
      else if (k === 'h') heart(c, x + n[0], Y + n[1], fill);
      else if (k === 'f') { if (Math.floor(t / 600 + n[0]) % 2) r(c, x + n[0], Y + n[1], n[2], n[3], fill); }
      else if (k === 's') r(c, x + n[0] + Math.round(Math.sin(t / 400) * 2), Y + n[1], n[2], n[3], fill);
    }
  };
}
for (const [k, [up]] of Object.entries(RECIPES)) OVERHANG[k] ??= up;
// Pieces drawn from finished pixel art (sideViews.ts): the Greek statues as looks of the sculpture, and the marble bust.
const lookDraw = (key: string): Draw => (c, x, y, _t, col) => paintView(c, LOOK_VIEWS[key], x, y, col);
DRAW.sculpture = lookDraw('sculpture|1'); // the first look; the old abstract piece is gone
ALT.sculpture = [2, 3, 4, 5, 6, 7].map((k) => lookDraw(`sculpture|${k}`));
DRAW.bust = lookDraw('bust'); // the old bust's drawing is gone
ALT.bust = [lookDraw('bust|1')]; // the helmeted warrior
OVERHANG.sculpture = 21; // the tallest look, a statue on its plinth
OVERHANG.bust = 22; // the warrior's crest
// Pet things, redrawn: the hamster wheel, the pet tent, the chew bone and the sandbox.
for (const k of ['hamsterWheel', 'petTent', 'chewBone', 'sandbox']) DRAW[k] = lookDraw(k);
OVERHANG.hamsterWheel = 6; OVERHANG.petTent = 11; OVERHANG.sandbox = 4;
// And the beds: the bunk bed, the daybed and the cloud bed.
for (const k of ['bunkBed', 'daybed', 'cloudBed']) DRAW[k] = lookDraw(k);
DRAW.projector = lookDraw('projector');
DRAW.rangoli = lookDraw('rangoli'); ALT.rangoli = [1, 2, 3, 4].map((k) => lookDraw(`rangoli|${k}`));
DRAW.karaoke = lookDraw('karaoke'); OVERHANG.karaoke = 12;
DRAW.rockingHorse = lookDraw('rockingHorse'); OVERHANG.rockingHorse = 10;
DRAW.climbingWall = lookDraw('climbingWall'); OVERHANG.climbingWall = 24;
DRAW.projectorScreen = lookDraw('projectorScreen'); OVERHANG.projectorScreen = 25;
// And the resistance tubes: one finished standing picture each, so it serves as both the front of the piece and its
// shop icon. They have no side or back art because they never turn (a band, a rack of bands: the same from any side).
for (const k of ['resistanceBands', 'tubeLight', 'tubeMedium', 'tubeHeavy', 'tubeXHeavy', 'tubeSet']) DRAW[k] = lookDraw(k);
OVERHANG.bunkBed = 20; ALT.bunkBed = [lookDraw('bunkBed|1')]; // the white metal bunk bed OVERHANG.daybed = 10; OVERHANG.cloudBed = 11;

// s = which style of the item (see ITEMS[item].looks); 0 is the original.
// rot = which way it faces (0 front, 1 and 3 sideways, 2 away); h = its depth; lying = seen from above (rugs, beds).
// Furniture redrawn at the characters' detail: coordinates are in half-pixels (AV per room pixel), with 0,0 the
// top-left of the piece's footprint, so the overhang is at negative y. Pieces not here use their room-pixel art.
type HdDraw = (c: Ctx, t: number, col?: string, bare?: number) => void;
// Helpers for redrawn pieces: B/R/D take room-pixel coordinates (halves allowed) and draw at full detail, so shapes
// keep their size while outlines and details shrink to half a room pixel.
const B = (c: Ctx, x: number, y: number, w: number, h: number, col: string) => box(c, x * AV, y * AV, w * AV, h * AV, col);
const R = (c: Ctx, x: number, y: number, w: number, h: number, col: string) => r(c, x * AV, y * AV, w * AV, h * AV, col);
const D = (c: Ctx, x: number, y: number, rad: number, col: string, outline = true) => {
  if (outline) disc(c, x * AV, y * AV, rad * AV + 1, OUT);
  disc(c, x * AV, y * AV, rad * AV, col);
};
// A little heart at full detail (7x6 half-pixels); x, y = its top-left in room pixels.
function heartHD(c: Ctx, x: number, y: number, col: string) {
  ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'].forEach((row, j) => {
    for (let i = 0; i < 7; i++) if (row[i] === 'x') r(c, x * AV + i, y * AV + j, 1, 1, col);
  });
}
const grain = (c: Ctx, col: string, lines: number[][]) => { for (const [x, y, w] of lines) R(c, x, y, w, 0.5, shade(col, -0.05)); };

// The big shark plush: chunky pixels in periwinkle and purple, with a white belly band and a pink mouth (32x22, doubled).
const SHARK_ROWS = [
  '................................oooo............................',
  '................................oooo............................',
  '..............................oovvvvoo..........................',
  '..............................oovvvvoo..........................',
  '..............................oobbbbvvoo........................',
  '..............................oobbbbvvoo........................',
  '..oooooooo..................oovvbbbbbbvvoo......................',
  '..oooooooo..................oovvbbbbbbvvoo......................',
  'oouuuuuuuuoo................oobbbbbbbbbbvvoo....................',
  'oouuuuuuuuoo................oobbbbbbbbbbvvoo....................',
  '..oouuuuuuuuoo..............oobbbbbbbbbbbbvvoo..................',
  '..oouuuuuuuuoo..............oobbbbbbbbbbbbvvoo..................',
  '....oouuuuuuuuoo............oobbbbbbbbbbbbbbvvoo................',
  '....oouuuuuuuuoo............oobbbbbbbbbbbbbbvvoo................',
  '......oouuuuuuuuoo........oovvbbbbbbbbbbbbbbbbvvoo..............',
  '......oouuuuuuuuoo........oovvbbbbbbbbbbbbbbbbvvoo..............',
  '........oouuuuuuuuoo..oooooobbbbbbbbbbbbbbbbbbbbvvoooooo........',
  '........oouuuuuuuuoo..oooooobbbbbbbbbbbbbbbbbbbbvvoooooo........',
  '..........oouuuuuuuuoovvvvvvbbbbbbbbbbbbbbbbbbbbbbvvvvvvoo......',
  '..........oouuuuuuuuoovvvvvvbbbbbbbbbbbbbbbbbbbbbbvvvvvvoo......',
  '............oouuuuuuvvbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbvvoooo..',
  '............oouuuuuuvvbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbvvoooo..',
  '..............oouubbbbbbbbbbbbbbvvbbvvbbbbbbbbbbbbvvbbbbbbvvvvoo',
  '..............oouubbbbbbbbbbbbbbvvbbvvbbbbbbbbbbbbvvbbbbbbvvvvoo',
  '..............oouubbbbbbbbbbbbbbvvbbvvbbbbbbbbbbbbvvbbbbbbbbbbvv',
  '..............oouubbbbbbbbbbbbbbvvbbvvbbbbbbbbbbbbvvbbbbbbbbbbvv',
  '............oouuuuuubbbbbbbbbbbbbbbbbbwwwwwwwwwwwwwwwwwwwwwwwwoo',
  '............oouuuuuubbbbbbbbbbbbbbbbbbwwwwwwwwwwwwwwwwwwwwwwwwoo',
  '..........oouuuuuuuuoobbbbbbbbbbbbbbbbwwwwwwwwwwwwwwrrrrrroooo..',
  '..........oouuuuuuuuoobbbbbbbbbbbbbbbbwwwwwwwwwwwwwwrrrrrroooo..',
  '........oouuuuuuuuoo..oobbbbbbbbbbbbbbwwwwoobbbboooooooooo......',
  '........oouuuuuuuuoo..oobbbbbbbbbbbbbbwwwwoobbbboooooooooo......',
  '......oouuuuuuoooo....oobbbbbbbboooooooooooobbbboo..............',
  '......oouuuuuuoooo....oobbbbbbbboooooooooooobbbboo..............',
  '....oouuuuuuoo........oobbbbbboo............oooo................',
  '....oouuuuuuoo........oobbbbbboo............oooo................',
  '......oooooo............oooooo..................................',
  '......oooooo............oooooo..................................',
  '................................................................',
  '................................................................',
  '................................................................',
  '................................................................',
  '................................................................',
  '................................................................',
];
const SHARK_PAL: Record<string, string> = { o: '#6a5a98', b: '#86a2d4', v: '#7a78b8', u: '#7262a6', w: '#ffffff', r: '#d01868' };
// The same shark at half size, for a single tile: SHARK_ROWS sampled every other pixel, so the small one is the big
// one shrunk rather than a second drawing — same silhouette, tail, dorsal fin, belly band and pink mouth (32x22).
const SHARK_SMALL_ROWS = [
  '................oo..............',
  '...............ovvo.............',
  '...............obbvo............',
  '.oooo.........ovbbbvo...........',
  'ouuuuo........obbbbbvo..........',
  '.ouuuuo.......obbbbbbvo.........',
  '..ouuuuo......obbbbbbbvo........',
  '...ouuuuo....ovbbbbbbbbvo.......',
  '....ouuuuo.ooobbbbbbbbbbvooo....',
  '.....ouuuuovvvbbbbbbbbbbbvvvo...',
  '......ouuuvbbbbbbbbbbbbbbbbbvoo.',
  '.......oubbbbbbbvbvbbbbbbvbbbvvo',
  '.......oubbbbbbbvbvbbbbbbvbbbbbv',
  '......ouuubbbbbbbbbwwwwwwwwwwwwo',
  '.....ouuuuobbbbbbbbwwwwwwwrrroo.',
  '....ouuuuo.obbbbbbbwwobbooooo...',
  '...ouuuoo..obbbboooooobbo.......',
  '..ouuuo....obbbo......oo........',
  '...ooo......ooo.................',
];
const HD: Record<string, HdDraw> = {
  sharkPlush(c) { pix(c, 0, -12, SHARK_ROWS, SHARK_PAL); },
  sharkPlushSmall(c) { pix(c, 0, 4, SHARK_SMALL_ROWS, SHARK_PAL); },
  desk(c, t, col = '#d9a06a', bare = 0) {
    const Y = -6, leg = shade(col, -0.2);
    for (const lx of [2, 26]) { B(c, lx, Y + 14, 4, 8, leg); R(c, lx + 1, Y + 15, 0.5, 6, shade(leg, 0.12)); }
    B(c, 0, Y + 6, 32, 12, col);
    grain(c, col, [[3, Y + 8, 9], [15, Y + 8.5, 11], [6, Y + 10, 7], [21, Y + 10.5, 7]]);
    R(c, 0.5, Y + 12, 31, 0.5, shade(col, 0.1)); // the front edge catches the light
    B(c, 1, Y + 12.5, 30, 5, shade(col, -0.1));
    B(c, 11, Y + 13, 10, 4, shade(col, -0.03)); // drawer
    R(c, 14.5, Y + 14.5, 3, 1, '#e8b43c');
    if (!(bare & 1)) {
      // Laptop seen from the front of the desk: we see the lid, the sitter sees the screen.
      B(c, 5, Y, 13, 9, '#6a6488');
      R(c, 6, Y + 1, 11, 6.5, '#8a84a8');
      R(c, 6, Y + 1, 11, 0.5, '#a49ec0');
      heartHD(c, 10, Y + 2.5, '#f4b6c8');
      B(c, 4, Y + 8, 15, 4, '#d8d4e8');
      for (let k = 0; k < 6; k++) R(c, 5.5 + k * 2, Y + 9.5, 1, 0.5, '#b8b4c8'); // keys
      R(c, 9.5, Y + 10.5, 4, 0.5, '#b8b4c8');
    }
    if (bare & 2) return;
    B(c, 21, Y + 5, 5, 6, '#fff4e6'); // mug
    R(c, 22, Y + 6, 3, 1, '#9a6440');
    R(c, 26, Y + 6.5, 1, 0.5, OUT); R(c, 26.5, Y + 7, 0.5, 2, OUT); R(c, 26, Y + 9, 1, 0.5, OUT);
    const s = Math.floor(t / 450) % 2;
    R(c, 22 + s, Y + 2, 0.5, 2, 'rgba(255,255,255,0.75)');
    R(c, 24 - s, Y + 1, 0.5, 2, 'rgba(255,255,255,0.6)');
    B(c, 27, Y + 9, 4, 3, '#f48a8a'); // books
    R(c, 27.5, Y + 10, 3, 0.5, '#fff4e6');
    B(c, 27.5, Y + 6.5, 3.5, 3, '#8fd0a8');
    R(c, 28, Y + 7.5, 2.5, 0.5, '#fff4e6');
  },
  bed(c, _t, col = '#9cc4f0') {
    // Wooden headboard with slats, two plump pillows, a quilted duvet folded back, and a footboard.
    const Y = -6, wood = '#c58b5a';
    B(c, 0, Y, 32, 13, wood);
    B(c, 3, Y + 2, 26, 7, shade(wood, 0.06));
    for (let k = 1; k < 6; k++) R(c, 3 + k * 26 / 6, Y + 2.5, 0.5, 6, shade(wood, -0.06));
    R(c, 0.5, Y + 0.5, 31, 0.5, shade(wood, 0.16));
    B(c, 1, Y + 8, 30, 46, shade(wood, -0.1));
    R(c, 3, Y + 10, 26, 42, '#fff8f0');
    for (const px of [4, 17]) {
      B(c, px, Y + 11, 11, 8, '#ffffff');
      R(c, px + 1, Y + 16.5, 9, 1, '#e8e0f0');
      R(c, px + 1.5, Y + 12, 3, 0.5, '#f4f0fa');
      R(c, px + 5.5, Y + 14, 0.5, 2, '#ece6f4'); // crease
    }
    B(c, 2, Y + 22, 28, 30, col);
    // quilting: a diamond grid of stitches
    for (let qy = 0; qy < 6; qy++) for (let qx = 0; qx < 6; qx++) {
      const sx = 4 + qx * 4.5 + (qy % 2) * 2.25, sy = Y + 28 + qy * 4;
      if (sx < 28) R(c, sx, sy, 0.5, 0.5, shade(col, -0.12));
    }
    R(c, 16, Y + 27, 0.5, 24, shade(col, -0.07));
    R(c, 2.5, Y + 50, 27, 1, shade(col, -0.1));
    B(c, 2, Y + 21, 28, 6, '#fff8f0'); // sheet folded over the duvet
    R(c, 3, Y + 24, 26, 0.5, '#ece4dc');
    R(c, 3, Y + 26, 26, 1, shade(col, -0.14));
    B(c, 1, Y + 50, 30, 4, wood);
    R(c, 1.5, Y + 50.5, 29, 0.5, shade(wood, 0.16));
  },
  sofa(c, _t, col = '#9db4ee') {
    // Seen from a little above: tufted back, two seat cushions with their tops showing, rounded arms, wooden feet.
    const Y = -8;
    for (const fx of [5, 40]) { R(c, fx, Y + 21, 3, 3, '#5a3620'); R(c, fx, Y + 21, 0.5, 3, '#7a4a32'); }
    B(c, 3, Y, 42, 12, shade(col, -0.08));
    for (const bx of [6, 25]) {
      B(c, bx, Y + 1, 17, 9, col);
      R(c, bx + 1, Y + 1.5, 15, 0.5, shade(col, 0.14));
      for (const tx of [4, 8.5, 13]) R(c, bx + tx, Y + 5, 0.5, 0.5, shade(col, -0.2)); // tufts
      R(c, bx + 8.5, Y + 2, 0.5, 2.5, shade(col, -0.06));
    }
    B(c, 5, Y + 9, 38, 7, shade(col, 0.07));
    R(c, 24, Y + 10, 0.5, 5, shade(col, -0.1));
    R(c, 6, Y + 10, 36, 0.5, shade(col, 0.18));
    B(c, 4, Y + 14, 40, 8, shade(col, -0.12));
    for (let k = 0; k < 19; k++) R(c, 5.5 + k * 2, Y + 15.5, 1, 0.5, shade(col, -0.05)); // piping stitches
    for (const ax of [0, 40]) {
      B(c, ax, Y + 5, 8, 17, shade(col, -0.04));
      R(c, ax + 1, Y + 6, 6, 3, shade(col, 0.1));
      R(c, ax + 1, Y + 9, 6, 0.5, shade(col, -0.08));
    }
    B(c, 8, Y + 4, 9, 8, '#e0b04c'); // cushion
    for (const sy of [6, 8]) R(c, 9, Y + sy, 7, 0.5, shade('#e0b04c', -0.12));
    R(c, 9, Y + 4.5, 2, 0.5, shade('#e0b04c', 0.2));
  },
  armchair(c, _t, col = '#f2b48a') {
    // Mid-century lounge chair: tall cushioned back, a seat you see the top of, wooden arms and tapered legs.
    const Y = -6, wood = '#b07a4e';
    for (const lx of [2, 12]) R(c, lx, Y + 19, 2, 3, '#5a3620');
    B(c, 2, Y, 12, 11, shade(col, -0.06));
    R(c, 3, Y + 0.5, 10, 0.5, shade(col, 0.12));
    R(c, 7.5, Y + 3, 1, 1, shade(col, -0.2));
    for (const sx of [5, 10.5]) R(c, sx, Y + 2, 0.5, 7, shade(col, -0.1)); // channel stitching
    B(c, 3, Y + 9, 10, 5, shade(col, 0.08));
    R(c, 4, Y + 9.5, 8, 0.5, shade(col, 0.2));
    B(c, 3, Y + 13, 10, 6, shade(col, -0.12));
    for (const ax of [0, 12]) {
      B(c, ax, Y + 8, 4, 12, wood);
      R(c, ax + 1, Y + 9, 2, 0.5, shade(wood, 0.16));
      R(c, ax + 1.5, Y + 10, 0.5, 9, shade(wood, -0.06));
    }
  },
  bookshelf(c, _t, col = '#b07a4e') {
    const Y = -16;
    B(c, 0, Y, 32, 32, col);
    R(c, 0.5, Y + 0.5, 31, 0.5, shade(col, 0.16));
    const colors = ['#f48a8a', '#7fb2e8', '#8fd0a8', '#ffd27a', '#b89af0', '#f4b6d0', '#fff4e6'];
    for (let s = 0; s < 3; s++) {
      const sy = Y + 3 + s * 9;
      R(c, 3, sy, 26, 7, shade(col, -0.28));
      R(c, 3, sy, 26, 1, shade(col, -0.38)); // shadow under the shelf above
      const end = s === 1 ? 21 : 28;
      for (let i = 0, bx = 4; ; i++) {
        const w = 2 + ((i * 3 + s) % 2), h = 4.5 + ((i * 5 + s * 2) % 3) * 0.5 + (i % 2) * 0.5;
        if (bx + w > end) break;
        const bc = colors[(i + s * 3) % colors.length];
        if (i % 5 === 4) { // one book leaning over
          R(c, bx, sy + 7 - h + 1, w, h - 1, bc);
          bx += w + 1;
          continue;
        }
        R(c, bx, sy + 7 - h, w, h, bc);
        R(c, bx, sy + 7 - h, w, 0.5, shade(bc, 0.18));
        R(c, bx + w - 0.5, sy + 7 - h, 0.5, h, shade(bc, -0.15));
        R(c, bx, sy + 7 - h + 1.5, w, 0.5, shade(bc, -0.1)); // title band
        bx += w + (i % 4 === 3 ? 1.5 : 0);
      }
      R(c, 3, sy + 7, 26, 0.5, shade(col, 0.1)); // shelf edge
      if (s === 1) { // a little plant
        D(c, 25.5, sy + 2.5, 2, '#6cbf7a');
        R(c, 24.5, sy + 1.5, 1, 0.5, '#a8e6a0');
        B(c, 23, sy + 4, 5, 3, '#d97a55');
      }
    }
  },
  plant(c, _t, col = '#d97a55') {
    const Y = -6;
    const leaves = [[8, 8, 4], [4, 10, 3], [12, 10, 3], [6, 4, 3], [10, 4, 3]];
    for (const [a, b, rad] of leaves) disc(c, a * AV, (Y + b) * AV, rad * AV + 1, OUT);
    for (const [a, b, rad] of leaves) {
      D(c, a, Y + b, rad, '#4f9a6a', false);
      D(c, a, Y + b - 0.5, rad - 0.75, '#6cbf7a', false);
      R(c, a - 1, Y + b - rad + 1, 1.5, 0.5, '#a8e6a0');
      R(c, a, Y + b - rad + 1.5, 0.5, rad, '#4f9a6a'); // vein
    }
    B(c, 4, Y + 15, 8, 7, col);
    for (let k = 0; k < 3; k++) R(c, 5, Y + 17.5 + k * 1.5, 6, 0.5, shade(col, -0.06));
    B(c, 3, Y + 13, 10, 4, shade(col, 0.08));
    R(c, 4, Y + 13.5, 8, 0.5, shade(col, 0.2));
    heartHD(c, 6.25, Y + 17.5, '#fff4e6');
  },
  cactus(c, _t) {
    const Y = -8, g = '#6cbf7a';
    B(c, 3, Y + 6, 4, 6, g); B(c, 10, Y + 4, 4, 7, g); B(c, 6, Y + 2, 5, 17, g);
    B(c, 3, Y + 10, 4, 2, g); B(c, 10, Y + 9, 4, 2, g);
    for (const [x0, y0, h] of [[8.5, 3, 15], [4.5, 7, 4], [11.5, 5, 5]]) R(c, x0, Y + y0, 0.5, h, '#4f9a6a'); // ribs
    R(c, 7, Y + 3, 0.5, 14, '#8fd89a');
    for (const [a, b] of [[7.5, 5], [9.5, 8], [7.5, 11], [9.5, 14], [4, 8], [12.5, 6], [5.5, 10], [11, 8]]) R(c, a, Y + b, 0.5, 0.5, '#fffaf3');
    heartHD(c, 6.75, Y - 1, '#f4a6c8');
    B(c, 4, Y + 17, 8, 7, '#e8956e');
    R(c, 5, Y + 18, 6, 0.5, '#f2b48a');
    R(c, 5, Y + 20, 6, 0.5, shade('#e8956e', -0.08));
  },
  lamp(c, t, col = '#ffb454') {
    const Y = -12;
    const glow = c.createRadialGradient(8 * AV, (Y + 8) * AV, AV, 8 * AV, (Y + 8) * AV, 20 * AV);
    glow.addColorStop(0, `rgba(255,196,120,${0.32 + 0.05 * Math.sin(t / 600)})`);
    glow.addColorStop(1, 'rgba(255,196,120,0)');
    c.fillStyle = glow;
    c.fillRect(-14 * AV, (Y - 14) * AV, 44 * AV, 44 * AV);
    B(c, 4, Y + 24, 8, 4, '#a08cc0');
    R(c, 5, Y + 24.5, 6, 0.5, '#c0b0e0');
    R(c, 7, Y + 11, 2, 14, OUT);
    R(c, 7.5, Y + 11, 1, 14, '#d8c8f0');
    R(c, 7.5, Y + 11, 0.5, 14, '#f0e8ff');
    // pleated shade, a half-pixel row at a time
    for (let i = 0; i < 18; i++) {
      const hw = 4 + i / 4, yy = Y + 1.5 + i / 2;
      R(c, 8 - hw - 0.5, yy, hw * 2 + 1, 0.5, OUT);
      R(c, 8 - hw, yy, hw * 2, 0.5, i >= 16 ? shade(col, -0.15) : col);
      for (let p = -3; p <= 3; p++) R(c, 8 + p * hw / 3.5, yy, 0.5, 0.5, shade(col, -0.06)); // pleats
    }
    R(c, 3.5, Y + 1, 9, 0.5, OUT);
    R(c, 1, Y + 10.5, 14, 0.5, OUT);
    R(c, 5.5, Y + 3, 0.5, 5, 'rgba(255,255,255,0.6)');
  },
  rug(c, _t, col = '#e98a9a') {
    // Woven: a border band, a field of soft stripes and a row of diamonds, with fringe at the ends.
    B(c, 3, 2, 42, 28, col);
    R(c, 5, 4, 38, 24, shade(col, -0.06));
    R(c, 6, 5, 36, 22, shade(col, 0.16));
    for (let k = 0; k < 11; k++) R(c, 7, 6.5 + k * 2, 34, 0.5, shade(col, 0.08));
    for (let i = 0; i < 5; i++) {
      const dx = 12 + i * 6, dy = 16;
      for (let k = 0; k < 5; k++) {
        const hw = (k < 3 ? k : 4 - k) * 0.75 + 0.5;
        R(c, dx - hw, dy - 2 + k, hw * 2, 1, shade(col, -0.08));
      }
      R(c, dx - 0.25, dy - 0.25, 0.5, 0.5, '#fff4e6');
    }
    for (let k = 0; k < 26; k++) {
      R(c, 1, 3.5 + k, 2, 0.5, '#fff4e6');
      R(c, 45, 3.5 + k, 2, 0.5, '#fff4e6');
    }
  },
  roundRug(c, _t, col = '#b89af0') {
    D(c, 16, 16, 13.5, col);
    D(c, 16, 16, 11, shade(col, 0.12), false);
    D(c, 16, 16, 10.5, shade(col, 0.06), false);
    D(c, 16, 16, 6.5, col, false);
    D(c, 16, 16, 3, shade(col, 0.2), false);
    for (let k = 0; k < 16; k++) { // a ring of little dots
      const a = (k / 16) * Math.PI * 2;
      R(c, 16 + Math.cos(a) * 8.5 - 0.25, 16 + Math.sin(a) * 8.5 - 0.25, 0.5, 0.5, shade(col, -0.12));
    }
    for (let k = 0; k < 32; k++) { // fringe
      const a = (k / 32) * Math.PI * 2;
      R(c, 16 + Math.cos(a) * 14.5 - 0.25, 16 + Math.sin(a) * 14.5 - 0.25, 0.5, 0.5, '#fff4e6');
    }
  },
  wardrobe(c, _t, col = '#f0d2a8') {
    // A crown on top, two panelled doors with brass knobs, a plinth and little feet.
    const Y = -18;
    B(c, 0, Y, 32, 5, shade(col, 0.04));
    R(c, 1, Y + 0.5, 30, 0.5, shade(col, 0.18));
    R(c, 1, Y + 3, 30, 0.5, shade(col, -0.08));
    B(c, 1, Y + 4, 30, 27, col);
    for (const dx of [3, 17]) {
      B(c, dx, Y + 6, 12, 23, shade(col, 0.04));
      B(c, dx + 2, Y + 8, 8, 8, shade(col, -0.04));
      B(c, dx + 2, Y + 18, 8, 9, shade(col, -0.04));
      R(c, dx + 2.5, Y + 8.5, 7, 0.5, shade(col, 0.1));
      R(c, dx + 2.5, Y + 18.5, 7, 0.5, shade(col, 0.1));
    }
    R(c, 15.75, Y + 6, 0.5, 23, shade(col, -0.2)); // the gap between the doors
    for (const kx of [13.5, 17.5]) { R(c, kx, Y + 16, 1, 2, '#e8b43c'); R(c, kx, Y + 16, 0.5, 0.5, '#fff3b0'); }
    B(c, 1, Y + 29, 30, 4, shade(col, -0.1));
    for (const fx of [3, 26]) R(c, fx, Y + 32, 3, 2, '#5a3620');
  },
  nightstand(c, t, col = '#d9a06a') {
    const Y = -4;
    for (const lx of [3, 11]) R(c, lx, Y + 17, 2, 3, '#5a3620');
    B(c, 1, Y + 3, 14, 4, shade(col, 0.06));
    R(c, 2, Y + 3.5, 12, 0.5, shade(col, 0.2));
    B(c, 2, Y + 6, 12, 12, col);
    for (const dy of [7, 12]) {
      B(c, 3, Y + dy, 10, 5, shade(col, 0.03));
      R(c, 7, Y + dy + 2, 2, 1, '#e8b43c');
      R(c, 7, Y + dy + 2, 0.5, 0.5, '#fff3b0');
    }
    // alarm clock
    B(c, 4, Y, 6, 5, '#f48a8a');
    D(c, 7, Y + 2.5, 1.75, '#fffaf3', false);
    R(c, 7, Y + 1, 0.5, 1.5 + (Math.floor(t / 1000) % 2) * 0.5, OUT);
    R(c, 7, Y + 2.5, 1.25, 0.5, OUT);
    R(c, 4.5, Y - 0.5, 1, 0.5, '#e8b43c'); R(c, 8.5, Y - 0.5, 1, 0.5, '#e8b43c');
  },
  coffeeTable(c, _t, col = '#d9a06a') {
    // Low table: a wide top with plank lines, a shelf underneath, a mug and a book.
    const Y = -2, leg = shade(col, -0.2);
    for (const lx of [3, 26]) B(c, lx, Y + 10, 3, 8, leg);
    R(c, 5, Y + 14, 22, 2, shade(col, -0.16));
    R(c, 5, Y + 14, 22, 0.5, shade(col, -0.05));
    B(c, 1, Y + 1, 30, 9, shade(col, 0.05));
    for (const py of [3.5, 6]) R(c, 2, Y + py, 28, 0.5, shade(col, -0.04));
    grain(c, col, [[4, Y + 2.5, 6], [14, Y + 5, 8], [22, Y + 7.5, 5]]);
    B(c, 2, Y + 8, 28, 4, shade(col, -0.12));
    R(c, 2.5, Y + 8.5, 27, 0.5, shade(col, 0));
    B(c, 6, Y - 1, 5, 5, '#fff4e6'); // mug
    R(c, 7, Y, 3, 1, '#9a6440');
    B(c, 15, Y + 2, 10, 4, '#7f9cb2'); // book
    R(c, 16, Y + 3, 8, 0.5, '#fffaf3');
    R(c, 16, Y + 4, 8, 0.5, '#e8ecf0');
    R(c, 19.5, Y + 2, 0.5, 4, shade('#7f9cb2', -0.15));
  },
  tv(c, t, col = '#b07a4e') {
    const Y = -14;
    B(c, 1, Y + 16, 30, 12, col);
    R(c, 2, Y + 16.5, 28, 0.5, shade(col, 0.16));
    for (const dx of [3, 16.5]) { B(c, dx, Y + 19, 12.5, 7, shade(col, -0.05)); R(c, dx + 5.5, Y + 22, 1.5, 0.5, '#e8b43c'); }
    B(c, 3, Y, 26, 17, '#2b2530');
    const sky = ['#7fb2e8', '#f7b58a', '#b89af0'][Math.floor(t / 3000) % 3];
    R(c, 4.5, Y + 1.5, 23, 13, sky);
    R(c, 4.5, Y + 10, 23, 4.5, '#6cbf7a');
    R(c, 4.5, Y + 10, 23, 0.5, '#8fd89a');
    D(c, 21, Y + 5.5, 2, '#ffd34d', false);
    for (const [cx, cy] of [[8, 4], [12, 6]]) { R(c, cx, Y + cy, 3, 0.5, '#ffffff'); R(c, cx + 0.5, Y + cy - 0.5, 2, 0.5, '#ffffff'); }
    R(c, 5.5, Y + 2.5, 0.5, 4, 'rgba(255,255,255,0.5)');
    R(c, 14, Y + 15.5, 4, 0.5, '#5a5070');
    R(c, 26.5, Y + 15.5, 0.5, 0.5, '#8fd0a8'); // power light
  },
};
// Runs f with the context in half-pixels, 0,0 at room point x, y.
function hdAt(c: Ctx, x: number, y: number, f: () => void) {
  c.save();
  c.translate(x, y);
  c.scale(1 / AV, 1 / AV);
  f();
  c.restore();
}
const hdDraw = (hd: HdDraw): Draw => (c, x, y, t, col, bare) => hdAt(c, x, y, () => hd(c, t, col, bare));
// Painting a piece is hundreds of tiny rects, so each one is painted once into a cached canvas at character detail.
// Only pieces that change over time (flickering lamps, fish...) are painted live every frame; turned ones are always cached.
const PAD = 20; // room around a piece for glows and overhangs
const animated = new Map<string, boolean>(); // item|style -> looks different at different times
function animates(key: string, size: number, paint: (g: Ctx, t: number) => void) {
  let v = animated.get(key);
  if (v === undefined) {
    const shots = [0, 777, 2345, 4567].map((t) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const g = cv.getContext('2d', { willReadFrequently: true })!;
      paint(g, t);
      return g.getImageData(0, 0, size, size).data;
    });
    v = shots.some((d) => d.some((b, i) => b !== shots[0][i]));
    animated.set(key, v);
  }
  return v;
}
export function drawFurniture(c: Ctx, item: string, x: number, y: number, t: number, col?: string, flip = false, w = 1, s = 0, bare = 0, rot = 0, h = 1, lying = false, thirsty = false, off = false) {
  if (!canRotate(item)) rot = 0;
  const draw = (s && ALT[item]?.[s - 1]) || (HD[item] && hdDraw(HD[item])) || DRAW[item] || recipeDraw(item);
  if (!draw) return;
  const filter = thirsty ? 'grayscale(0.7) brightness(0.9)' : 'none'; // a plant that needs water droops grey
  const pad = PAD + (OVERHANG[item] ?? 0), size = (Math.max(w, h) * T + pad * 2) * AV;
  const paint = (g: Ctx, tt: number) => {
    g.imageSmoothingEnabled = false;
    g.setTransform(AV, 0, 0, AV, pad * AV, pad * AV);
    g.filter = filter;
    furnishing = true;
    try { paintFurniture(g, draw, item, 0, 0, tt, col, flip, w, h, bare, rot, lying, off, s); } finally { furnishing = false; }
  };
  if (!rot && animates(`${item}|${s}`, size, paint)) {
    c.filter = filter;
    furnishing = true;
    try { paintFurniture(c, draw, item, x, y, t, col, flip, w, h, bare, rot, lying, off, s); } finally { furnishing = false; c.filter = 'none'; }
    return;
  }
  const cv = baked(`fu|${item}|${col}|${flip}|${w}|${h}|${s}|${bare}|${rot}|${lying}|${thirsty}|${off}`, size, size, (g) => paint(g, 0));
  c.drawImage(cv, x - pad, y - pad, size / AV, size / AV);
}
function paintFurniture(c: Ctx, draw: Draw, item: string, x: number, y: number, t: number, col: string | undefined, flip: boolean, w: number, h: number, bare: number, rot: number, lying: boolean, off: boolean, s = 0) {
  if (rot && canRotate(item)) {
    if (rot % 2 && !lying && drawSide(c, item, s, x, y, col, flip !== (rot === 3), w, h)) return;
    if (rot === 2 && !lying && drawBack(c, item, s, x, y, col, flip, w, h)) return;
    // A plain table looks the same from behind: its front, the other way round (not darkened).
    if (rot === 2 && !lying && (BACK_MIRRORED.has(item) || BACK_MIRRORED.has(viewKey(item, s)))) { paintFurniture(c, draw, item, x, y, t, col, !flip, w, h, bare, 0, lying, off, s); return; }
    drawTurned(c, draw, item, x, y, t, col, flip, w, h, bare, rot, lying, off);
    return;
  }
  if (!flip) { draw(c, x, y, t, col, bare, off); return; }
  // Turned pieces are mirrored around the middle of their footprint.
  c.save();
  c.translate(x * 2 + w * T, 0);
  c.scale(-1, 1);
  draw(c, x, y, t, col, bare, off);
  c.restore();
}

// Seats turned sideways have their own side view (sideViews.ts), drawn facing right and mirrored to face left.
// Its floor line sits on the front tile of the turned footprint, so a long sofa's length runs back into the room.
const SIDE_AL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
type View = { col: string; y: number; pal: (number | number[] | string)[]; rows: string };
const viewRuns = new Map<View, [number, number, number][][]>(); // per row: [first column, length, palette index]
function runsOf(v: View) {
  let rows = viewRuns.get(v);
  if (!rows) {
    rows = v.rows.split('|').map((row) => {
      const runs: [number, number, number][] = [];
      let at = 0;
      for (const [, ch, n] of row.matchAll(/([.A-Za-z])(\d*)/g)) {
        const len = Number(n) || 1;
        if (ch !== '.') runs.push([at, len, SIDE_AL.indexOf(ch)]);
        at += len;
      }
      return runs;
    });
    viewRuns.set(v, rows);
  }
  return rows;
}
// Paints a view with its left edge at x and its front row of tiles starting at y. clip = [first row, left, right] in
// half pixels of the view: only that part is painted (the arm of a sofa, drawn again in front of whoever sits in it).
function paintView(c: Ctx, v: View, x: number, y: number, col: string | undefined, clip?: number[]) {
  const base = col ?? v.col;
  const pal = v.pal.map((e) => (typeof e === 'string' ? e : (typeof e === 'number' ? [e] : e).reduce((hex, k) => shade(hex, k), base)));
  runsOf(v).forEach((runs, j) => {
    const row = v.y + j;
    if (clip && (row < clip[0] || (clip[3] !== undefined && row >= clip[0] + clip[3]))) return;
    for (const [i, n, k] of runs) {
      const from = clip ? Math.max(i, clip[1]) : i, to = clip ? Math.min(i + n, clip[2]) : i + n;
      if (to > from) r(c, x + from / AV, y + row / AV, (to - from) / AV, 1 / AV, pal[k]);
    }
  });
}
const BACK_MIRRORED = new Set(['aquarium', 'dressingScreen', 'piano|1', 'drumKit', 'bathtub', 'trampoline', 'ballPit', 'pouf', 'ottoman', 'floorCushion',
  'globe', 'lamp', 'plant', 'cactus', 'sunflower', 'palm', 'tulips', 'fig', 'bonsai', 'discoBall', 'gymBall', 'dumbbells', 'punchingBag', 'medicineBalls',
  'exerciseBike', 'treadmill', 'telescope', 'standingFan', 'toilet', 'vanity', 'towelRack', 'cello', 'guitar', 'recordPlayer', 'beanbag', 'gamerBeanbag',
  'stumpSeat', 'barStool', 'bookshelf|1', 'shoeRack', 'loom', 'clothesRack', 'bedsideLamp', 'blanketLadder', 'alarmClock', 'workTable', 'craftTable', 'diningTable', 'coffeeTable', 'consoleTable', 'sideTable', 'puzzleTable', 'foosball', 'airHockey', 'poolTable', 'pingPong']);
const viewKey = (item: string, s: number) => (s ? `${item}|${s}` : item);
// Seats turned sideways have their own side view, drawn facing right and mirrored to face left. Its floor line sits
// on the front tile of the turned footprint, so a long sofa's length runs back into the room.
function drawSide(c: Ctx, item: string, s: number, x: number, y: number, col: string | undefined, mirror: boolean, w: number, h: number, clip?: number[]) {
  const v = SIDE_VIEWS[viewKey(item, s)];
  if (!v) return false;
  c.save();
  if (mirror) { c.translate(x * 2 + h * T, 0); c.scale(-1, 1); }
  paintView(c, v, x, y + (w - 1) * T, col, clip);
  c.restore();
  return true;
}
// Seats turned away from us show the back of the backrest. clipX = [left, right] in room pixels keeps it to one seat.
function drawBack(c: Ctx, item: string, s: number, x: number, y: number, col: string | undefined, flip: boolean, w: number, h: number, clipX?: [number, number]) {
  const v = BACK_VIEWS[viewKey(item, s)];
  if (!v) return false;
  c.save();
  if (clipX) { c.beginPath(); c.rect(clipX[0], y - 64, clipX[1] - clipX[0], h * T + 96); c.clip(); }
  if (flip) { c.translate(x * 2 + w * T, 0); c.scale(-1, 1); }
  paintView(c, v, x, y + (h - 1) * T, col);
  c.restore();
  return true;
}

let spare: HTMLCanvasElement | undefined;
function drawTurned(c: Ctx, draw: Draw, item: string, x: number, y: number, t: number, col: string | undefined, flip: boolean, w: number, h: number, bare: number, rot: number, lying: boolean, off: boolean) {
  const W = w * T, up = OVERHANG[item] ?? 0, H = up + h * T;
  spare ??= document.createElement('canvas');
  spare.width = W * AV; spare.height = H * AV; // also clears it and resets its transform
  const g = spare.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.setTransform(AV, 0, 0, AV, 0, 0); // at the characters' detail, so redrawn pieces keep it when turned
  draw(g, 0, up, t, col, bare, off);
  const fw = (rot % 2 ? h : w) * T; // footprint width on screen
  c.save();
  if (flip) { c.translate(x * 2 + fw, 0); c.scale(-1, 1); }
  if (lying) {
    if (rot === 1) { c.translate(x + H, y); c.rotate(Math.PI / 2); } // the overhang (headboard) ends up on the right
    else if (rot === 2) { c.translate(x + W, y + H); c.rotate(Math.PI); }
    else { c.translate(x - up, y + W); c.rotate(-Math.PI / 2); }
    c.drawImage(spare, 0, 0, W, H);
  } else {
    if (rot === 2) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = 'rgba(43,37,48,0.25)';
      g.fillRect(0, 0, W, H);
      c.translate(x * 2 + W, 0);
      c.scale(-1, 1);
    } else if (rot === 3) {
      c.translate(x * 2 + fw, 0);
      c.scale(-1, 1);
    }
    c.drawImage(spare, 0, 0, W * AV, H * AV, x, y - up, W, H); // the whole picture: spare is drawn at the characters' detail
  }
  c.restore();
}

// ---------- UI icons ----------
const UI_ICONS: Record<string, { rows: string[]; pal: Record<string, string> }> = {
  bell: { // a gold bell with a cream shine and a little brown clapper
    rows: [
      '.....oo.....',
      '....oyyo....',
      '...oyyyyo...',
      '..oywyyyyo..',
      '..oywyyyyo..',
      '..oyyyyyyo..',
      '..oyyyyyyo..',
      '.oyyyyyyyyo.',
      'oyyyyyyyyyyo',
      'oooooooooooo',
      '....obbo....',
      '.....oo.....',
    ],
    pal: { o: OUT, y: '#f2c14e', w: '#fff4e6', b: '#c58b5a' },
  },
  bellOff: { // the same gold bell with a dark stroke through it: this chat's notifications are off
    rows: [
      '.....oo.....',
      '....oyyo..x.',
      '...oyyyyo.x.',
      '..oywyyyxo..',
      '..oywyyxyo..',
      '..oyyyxyyo..',
      '..oyyxyyyo..',
      '.oyyxyyyyyo.',
      'oyxyyyyyyyyo',
      'ooxooooooooo',
      '.x..obbo....',
      '.....oo.....',
    ],
    pal: { o: OUT, y: '#f2c14e', w: '#fff4e6', b: '#c58b5a', x: OUT },
  },
  pip: { // picture in picture: a lavender window with a little pink one popping out of its corner, a heart inside
    rows: [
      '............',
      'oooooooooo..',
      'otttttttto..',
      'owwwwwwwwo..',
      'owwwwwwwwo..',
      'owwwwooooooo',
      'owwwwopppppo',
      'owwwwowrwrwo',
      'oooooorrrrro',
      '.....owrrrwo',
      '.....owwrwwo',
      '.....ooooooo',
    ],
    pal: { o: OUT, t: '#b89af0', w: '#fff4e6', p: '#f4a6b8', r: '#f48a8a' },
  },
  todo: { // a clipboard: wooden board, gold clip, two ticked items and one still to do
    rows: [
      '....oooo....',
      '.oooyyyyooo.',
      'obwwwwwwwwbo',
      'obwwgwwwwwbo',
      'obggwwkkkwbo',
      'obwwwwwwwwbo',
      'obwwgwwwwwbo',
      'obggwwkkkwbo',
      'obwwwwwwwwbo',
      'obeewwkkkwbo',
      'obeewwwwwwbo',
      'oooooooooooo',
    ],
    pal: { o: OUT, b: '#c58b5a', y: '#e8b43c', w: '#fff4e6', g: '#6fcf8a', k: '#a8a0b8', e: '#d8d0e0' },
  },
  clock: {
    rows: [
      '....oooo....',
      '..oowwwwoo..',
      '.owwwwkwwwo.',
      '.owwwwkwwwo.',
      'owwwwwkwwwwo',
      'owwwwwkkkwwo',
      'owwwwwwwwwwo',
      '.owwwwwwwwo.',
      '.owwwwwwwwo.',
      '..oowwwwoo..',
      '....oooo....',
      '............',
    ],
    pal: { o: OUT, w: '#fff4e6', k: '#e8735a' },
  },
  chair: {
    rows: [
      '............',
      '...oooooo...',
      '..oppppppo..',
      '..oppppppo..',
      'oooppppppooo',
      'oaooooooooao',
      'oaoPPPPPPoao',
      'oaooooooooao',
      'oooooooooooo',
      '.o.o....o.o.',
      '............',
      '............',
    ],
    pal: { o: OUT, p: '#8fd0a8', P: '#bfe8cc', a: '#6cb88a' },
  },
  bag: {
    rows: [
      '....oooo....',
      '...o....o...',
      '...o....o...',
      '.oooooooooo.',
      '.oyyyyyyyyo.',
      '.oyyyyyyyyo.',
      '.oyyhyyhyyo.',
      '.oyyhhhhyyo.',
      '.oyyyhhyyyo.',
      '.oyyyyyyyyo.',
      '.oooooooooo.',
      '............',
    ],
    pal: { o: OUT, y: '#ffd27a', h: '#f48a8a' },
  },
  face: {
    rows: [
      '.oo......oo.',
      'ohho....ohho',
      '.oohhhhhhoo.',
      '.ohhhhhhhho.',
      'ohhhhhhhhhho',
      'ohssssssssho',
      'osseesseesso',
      'osbssmmssbso',
      '.osssssssso.',
      '..oooooooo..',
      '............',
      '............',
    ],
    pal: { o: OUT, h: '#f4b6c8', s: '#ffe0c8', e: '#2a1e26', b: '#f7a0a8', m: '#c8606a' },
  },
  x: {
    rows: [
      '.oo......oo.',
      'oxxo....oxxo',
      'oxxxo..oxxxo',
      '.oxxxooxxxo.',
      '..oxxxxxxo..',
      '...oxxxxo...',
      '...oxxxxo...',
      '..oxxxxxxo..',
      '.oxxxooxxxo.',
      'oxxxo..oxxxo',
      'oxxo....oxxo',
      '.oo......oo.',
    ],
    pal: { o: OUT, x: '#e06a5a' },
  },
  calendar: {
    rows: [
      '..o......o..',
      'oooooooooooo',
      'orrrrrrrrrro',
      'orrrrrrrrrro',
      'oooooooooooo',
      'owwwwwwwwwwo',
      'owkwwkwwkwwo',
      'owwwwwwwwwwo',
      'owkwwkwwpwwo',
      'owwwwwwwwwwo',
      'oooooooooooo',
      '............',
    ],
    pal: { o: OUT, r: '#e06a5a', w: '#fffaf3', k: '#9db4ee', p: '#f4a6b8' },
  },
  chart: {
    rows: [
      '............',
      '........ooo.',
      '........oyo.',
      '....ooo.oyo.',
      '....obo.oyo.',
      'ooo.obo.oyo.',
      'opo.obo.oyo.',
      'opo.obo.oyo.',
      'opo.obo.oyo.',
      'oooooooooooo',
      '............',
      '............',
    ],
    pal: { o: OUT, p: '#f4a6b8', b: '#9db4ee', y: '#ffd27a' },
  },
  chat: {
    rows: [
      '............',
      '.oooooooooo.',
      'owwwwwwwwwwo',
      'owwwwwwwwwwo',
      'owwkwwkwwkwo',
      'owwwwwwwwwwo',
      'owwwwwwwwwwo',
      '.oooowooooo.',
      '....owo.....',
      '....oo......',
      '............',
      '............',
    ],
    pal: { o: OUT, w: '#cfdcf5', k: OUT },
  },
  house: {
    rows: [
      '.....oo.....',
      '....orro....',
      '...orrrro...',
      '..orrrrrro..',
      '.orrrrrrrro.',
      'oooooooooooo',
      '.owwwwwwwwo.',
      '.owbbwwddwo.',
      '.owbbwwddwo.',
      '.owwwwwddwo.',
      '.oooooooooo.',
      '............',
    ],
    pal: { o: OUT, r: '#b89af0', w: '#fff4e6', b: '#a8dcf5', d: '#b07a4e' },
  },
  guide: { // a red badge with a cream question mark
    rows: [
      '............',
      '..oooooooo..',
      '.op.wwww.po.',
      '.opww..wwpo.',
      '.op....wwpo.',
      '.op...ww.po.',
      '.op..ww..po.',
      '.op..ww..po.',
      '.op......po.',
      '.op..ww..po.',
      '..oooooooo..',
      '............',
    ],
    pal: { o: OUT, p: '#d94a3d', w: '#fff4e6' },
  },
};
for (const { rows } of Object.values(UI_ICONS)) console.assert(rows.every((row) => row.length === 12), 'icon rows must be 12 wide', rows);

export const uiIconURL = (name: string) =>
  baked(`ui|${name}`, 12, 12, (g) => paintRows(g, UI_ICONS[name].rows, UI_ICONS[name].pal)).toDataURL();

// ---------- backdrop ----------
// Flat warm paper with a faint dot grid; px is the size of one art pixel in screen pixels.
// Matches --bg / --dot in style.css, light and dark.
const darkScheme = matchMedia('(prefers-color-scheme: dark)');
// A theme picked in the You panel wins over the system setting.
export const isDark = () => (document.documentElement.dataset.theme ?? (darkScheme.matches ? 'dark' : 'light')) === 'dark';
export function drawPaper(c: Ctx, w: number, h: number, px: number) {
  // One dot tile, repeated: a single fill instead of hundreds of rects a frame.
  const step = Math.round(px * 12), half = Math.round(step / 2), dark = isDark();
  const [bg, dot] = dark ? ['#3b3442', '#4d4555'] : ['#efe6da', '#e3d7c8'];
  const tile = baked(`paper|${step}|${px}|${dark}`, step, step, (g) => { r(g, 0, 0, step, step, bg); r(g, half, half, px, px, dot); });
  c.fillStyle = (paperFill?.step === step && paperFill.dark === dark ? paperFill : (paperFill = { step, dark, p: c.createPattern(tile, 'repeat')! })).p;
  c.fillRect(0, 0, w, h);
}
let paperFill: { step: number; dark: boolean; p: CanvasPattern } | undefined;

// ---------- blocky timer font ----------
const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '11011', '11011', '11011', '11011', '11011', '01110'],
  '1': ['00110', '01110', '00110', '00110', '00110', '00110', '01111'],
  '2': ['01110', '11011', '00011', '00110', '01100', '11000', '11111'],
  '3': ['11110', '00011', '00011', '01110', '00011', '00011', '11110'],
  '4': ['00110', '01110', '11010', '11011', '11111', '00011', '00011'],
  '5': ['11111', '11000', '11110', '00011', '00011', '11011', '01110'],
  '6': ['01110', '11000', '11110', '11011', '11011', '11011', '01110'],
  '7': ['11111', '00011', '00011', '00110', '01100', '01100', '01100'],
  '8': ['01110', '11011', '11011', '01110', '11011', '11011', '01110'],
  '9': ['01110', '11011', '11011', '01111', '00011', '00011', '01110'],
  ':': ['0', '1', '1', '0', '1', '1', '0'],
};
// Draws text into a canvas at 1 art pixel per glyph pixel, with a drop shadow; scale it up with CSS.
export function paintBlockText(cv: HTMLCanvasElement, text: string, color: string, shadow: string) {
  const glyphs = [...text].map((ch) => GLYPHS[ch]).filter(Boolean);
  const w = glyphs.reduce((n, g) => n + g[0].length + 1, 0);
  if (cv.width !== w || cv.height !== 8) { cv.width = w; cv.height = 8; }
  const c = cv.getContext('2d')!;
  c.clearRect(0, 0, w, 8);
  for (const [dy, col] of [[1, shadow], [0, color]] as const) {
    let x = 0;
    for (const g of glyphs) {
      g.forEach((row, y) => { for (let i = 0; i < row.length; i++) if (row[i] === '1') r(c, x + i, y + dy, 1, 1, col); });
      x += g[0].length + 1;
    }
  }
}
