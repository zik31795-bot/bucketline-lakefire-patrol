// Bucketline: Lakefire Patrol — world geography and the three patrols.
// The lake lies west, pine hills rise east; every fire starts in the trees.

export const WORLD = { bound: 3400, waterY: 0 };

export const LEVELS = [
  {
    name: 'Patrol 1 · Dawn Cove',
    brief: 'Two brush fires above the cove. Scoop from the lake, douse both, splash down.',
    timeLimit: 360, wind: 0, windDir: 90, fuel: 100,
    fires: [ { x: 620, y: 260, hp: 100 }, { x: 1150, y: -520, hp: 100 } ],
    cabins: [ { x: 760, y: 120 }, { x: 1020, y: -380 } ],
    sky: ['#7ec8e8', '#cfeef2', '#ffe3b3'], sun: '#fff3c4', fog: '#cfe8ec',
    water: '#1d7f9e', waterHi: '#57c4d8', land: ['#3f7d46', '#5d9a4e', '#8fae57', '#b7a06b'],
    ambient: 1.0, night: false,
  },
  {
    name: 'Patrol 2 · Crosswind Ridge',
    brief: 'Dusk, a stiff crosswind off the ridge, three fires and cabins in the smoke path.',
    timeLimit: 420, wind: 9, windDir: 300, fuel: 92,
    fires: [ { x: 700, y: 700, hp: 110 }, { x: 1350, y: 60, hp: 120 }, { x: 900, y: -900, hp: 110 } ],
    cabins: [ { x: 860, y: 560 }, { x: 1180, y: -120 }, { x: 1060, y: -760 } ],
    sky: ['#3d5a8f', '#c96f4a', '#ffc98a'], sun: '#ffd9a0', fog: '#d9a37e',
    water: '#175d7d', waterHi: '#e8956d', land: ['#2e5d3c', '#47784a', '#74955a', '#a98a5f'],
    ambient: 0.82, night: false,
  },
  {
    name: 'Patrol 3 · Midnight Squall',
    brief: 'Night squall, four fires lit like beacons. Trust the gauges, mind the gusts.',
    timeLimit: 480, wind: 14, windDir: 200, fuel: 88,
    fires: [ { x: 650, y: 950, hp: 120 }, { x: 1500, y: 420, hp: 130 },
             { x: 1200, y: -650, hp: 130 }, { x: 700, y: -1250, hp: 120 } ],
    cabins: [ { x: 820, y: 800 }, { x: 1320, y: 260 }, { x: 1040, y: -500 } ],
    sky: ['#060d24', '#12294d', '#274b73'], sun: '#e8f1ff', fog: '#16283f',
    water: '#0b3350', waterHi: '#9fd8e8', land: ['#16382a', '#1f4d36', '#2d5f42', '#4d5f4a'],
    ambient: 0.55, night: true,
  },
];

// Coastline: the shore x for a given northing y.
export function shoreX(y) { return -260 + 320 * Math.sin(y / 950) + 130 * Math.sin(y / 371 + 1.7); }

function smoothstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// Terrain height in metres. Water surface is 0; lake bed is below, hills above.
export function terrainHeight(x, y) {
  const d = x - shoreX(y);
  if (d <= 0) return -6 - Math.min(26, -d * 0.02);
  const rise = smoothstep(0, 900, d);
  const hills = 46 * Math.sin(x / 620 + y / 840) + 34 * Math.sin(y / 430 - x / 980)
              + 20 * Math.sin((x + y) / 260) + 90 * smoothstep(700, 2400, d);
  return Math.max(1.5, rise * (58 + hills));
}

export function isWater(x, y) { return terrainHeight(x, y) <= 0.5; }

// Deterministic pine forest + shore rocks, generated once.
export function makeForest() {
  const trees = []; let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 2600 && trees.length < 1500; i++) {
    const x = -400 + rnd() * 3200, y = -2600 + rnd() * 5200;
    const h = terrainHeight(x, y);
    if (h > 4 && h < 190) trees.push({ x, y, h, s: 13 + rnd() * 12, tone: rnd() });
  }
  return trees;
}

export function makeClouds() {
  const clouds = []; let seed = 987654;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 46; i++)
    clouds.push({ x: -2600 + rnd() * 5600, y: -3000 + rnd() * 6000, alt: 330 + rnd() * 260, s: 90 + rnd() * 190 });
  return clouds;
}
