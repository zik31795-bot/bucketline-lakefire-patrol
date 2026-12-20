// Bucketline: Lakefire Patrol — flight model, mission logic and input.
// Scoop water from the lake, drop it on forest fires, splash down to finish.
import { LEVELS, terrainHeight, isWater, makeForest, makeClouds } from './levels.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const sound = new SoundBank();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const D2R = Math.PI / 180;

const S = {
  mode: 'title', levelIdx: 0, level: LEVELS[0], levels: LEVELS,
  plane: {}, fires: [], cabins: [], particles: [], floaters: [],
  trees: makeForest(), clouds: makeClouds(),
  tank: 0, fuel: 100, hull: 100, score: 0, best: 0, cleared: [false, false, false],
  elapsed: 0, time: 0, msg: '', msgT: 0, objective: '', shake: 0, flash: 0,
  scooping: false, dropping: false, stats: {}, stars: 0, loseReason: '',
  mouse: { x: -99, y: -99 }, buttons: [], frozen: false,
};
try {
  S.best = Number(localStorage.getItem('bucketline-best') || 0);
  S.cleared = JSON.parse(localStorage.getItem('bucketline-cleared') || '[false,false,false]');
} catch { /* private mode: play without persistence */ }

const controls = { pitch: 0, roll: 0, scoop: false };
const keys = new Set();
let mouseSteer = null, dropQueued = false, alarmT = 0;

function say(text, secs = 3.2) { S.msg = text; S.msgT = secs; }
function floater(x, y, alt, text, color) { S.floaters.push({ x, y, alt, text, color, life: 1.6 }); }

S.startLevel = (idx) => {
  S.levelIdx = idx; S.level = LEVELS[idx];
  S.plane = { x: -1050, y: -620, alt: 0, hdg: 90, pitch: 0, roll: 0, speed: 0, throttle: 0, vs: 0, onWater: true, stall: false };
  S.fires = S.level.fires.map(f => ({ ...f, max: f.hp, dead: false }));
  S.cabins = S.level.cabins.map(c => ({ ...c, hp: 100, burned: false }));
  S.particles = []; S.floaters = [];
  S.tank = 0; S.fuel = S.level.fuel; S.hull = 100; S.score = 0;
  S.elapsed = 0; S.scooping = false; S.dropping = false; S.shake = 0; S.flash = 0;
  S.stats = { firesOut: 0, drops: 0, hits: 0, scoops: 0 };
  S.mode = 'fly'; S.frozen = false;
  say(`${S.level.name} — full throttle (W), lift off past 62 kt!`, 4.5);
  sound.ensure();
  announce();
};
S.resume = () => { if (S.mode === 'pause' || S.mode === 'help') S.mode = 'fly'; };

function announce() {
  if (statusEl) statusEl.textContent =
    `${S.level.name}. Fires burning ${S.fires.filter(f => !f.dead).length}. Score ${S.score}.`;
}

function endGame(win, reason = '') {
  S.mode = win ? 'win' : 'lose'; S.loseReason = reason; S.msgT = 0;
  if (win) {
    const timeBonus = Math.max(0, Math.round((S.level.timeLimit - S.elapsed) * 2));
    const cabinBonus = S.cabins.filter(c => !c.burned).length * 250;
    S.score += 500 + timeBonus + cabinBonus + Math.round(S.hull * 4 + S.fuel * 2);
    S.stars = 1 + (S.hull > 62 ? 1 : 0) + (S.cabins.every(c => !c.burned) && S.elapsed < S.level.timeLimit * 0.72 ? 1 : 0);
    S.cleared[S.levelIdx] = true;
    sound.chime(true);
  } else sound.crash();
  if (S.score > S.best) S.best = S.score;
  try {
    localStorage.setItem('bucketline-best', String(S.best));
    localStorage.setItem('bucketline-cleared', JSON.stringify(S.cleared));
  } catch { /* ignore */ }
  announce();
}

function spawn(kind, x, y, alt, vx, vy, vz, life = 3) {
  if (S.particles.length > 900) S.particles.splice(0, 60);
  S.particles.push({ kind, x, y, alt, vx, vy, vz, life });
}

function tryDrop() {
  if (S.mode !== 'fly' || S.plane.onWater) return;
  if (S.tank < 8) { say('Tank is empty — skim the lake and hold F to scoop!'); sound.alarm(); return; }
  if (!S.dropping) { S.dropping = true; S.stats.drops++; sound.splash(false); }
}

function step(dt) {
  if (S.mode !== 'fly') return;
  const P = S.plane, L = S.level;
  S.elapsed += dt; S.time += dt;
  S.msgT = Math.max(0, S.msgT - dt);
  S.shake = Math.max(0, S.shake - dt * 1.8);
  S.flash = Math.max(0, S.flash - dt * 2.4);
  if (dropQueued) { dropQueued = false; tryDrop(); }

  // --- Controls: keys, then held-mouse steering overrides pitch/roll.
  let pitchIn = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  let rollIn = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
  if (keys.has('KeyW')) P.throttle = clamp(P.throttle + dt * 0.55, 0, 1);
  if (keys.has('KeyS')) P.throttle = clamp(P.throttle - dt * 0.65, 0, 1);
  if (mouseSteer) {
    rollIn = clamp((mouseSteer.x - innerWidth / 2) / (innerWidth * 0.30), -1, 1);
    pitchIn = clamp((innerHeight * 0.46 - mouseSteer.y) / (innerHeight * 0.30), -1, 1);
  }
  if (controls.pitch) pitchIn = controls.pitch;
  if (controls.roll) rollIn = controls.roll;
  const scoopingWanted = keys.has('KeyF') || controls.scoop;

  // --- Attitude.
  const pitchTarget = P.onWater ? clamp(pitchIn, -0.2, 1) * 0.16 : pitchIn * 0.40;
  P.pitch += (pitchTarget - P.pitch) * Math.min(1, dt * 2.6);
  const rollTarget = P.onWater ? rollIn * 0.12 : rollIn * 0.92;
  P.roll += (rollTarget - P.roll) * Math.min(1, dt * 3.2);
  if (!P.onWater) P.hdg = (P.hdg + P.roll * 34 * clamp(P.speed / 95, 0.45, 1.25) * dt + 360) % 360;
  else P.hdg = (P.hdg + rollIn * 13 * clamp(P.speed / 40, 0, 1) * dt + 360) % 360;

  // --- Speed: throttle sets a target, climbing bleeds it, diving gains it.
  const targetSpeed = P.onWater ? P.throttle * 88 : 26 + P.throttle * 112;
  P.speed += (targetSpeed - P.speed) * dt * (P.onWater ? 0.34 : 0.22);
  if (!P.onWater) P.speed -= Math.sin(P.pitch) * 30 * dt;
  if (S.scooping) P.speed -= 7.5 * dt;
  if (S.dropping) P.speed += 3.5 * dt;
  P.speed = clamp(P.speed, 0, 168);
  if (S.fuel <= 0) { P.throttle = 0; if (!P.onWater && P.speed < 58) { /* dead-stick glide */ } }

  // --- Stall.
  P.stall = !P.onWater && P.speed < 55;
  if (P.stall) {
    P.pitch += (-0.34 - P.pitch) * dt * 1.7;
    S.shake = Math.max(S.shake, 0.28);
    alarmT -= dt; if (alarmT <= 0) { sound.alarm(); alarmT = 0.55; }
  }

  // --- Move through the world (plus wind drift).
  const ms = P.speed * 0.5144, hdg = P.hdg * D2R;
  const windMs = L.wind * 0.5144, windTo = (L.windDir + 180) * D2R;
  const gust = L.wind ? Math.sin(S.time * 0.9) * L.wind * 0.16 : 0;
  P.x += (Math.sin(hdg) * ms + Math.sin(windTo) * windMs * (P.onWater ? 0.15 : 1)) * dt;
  P.y += (Math.cos(hdg) * ms + Math.cos(windTo) * windMs * (P.onWater ? 0.15 : 1)) * dt;
  if (!P.onWater) P.hdg = (P.hdg + gust * dt * 0.55 + 360) % 360;
  P.x = clamp(P.x, -3200, 3200); P.y = clamp(P.y, -3200, 3200);

  // --- Vertical: lift-off, climb, terrain/water contact.
  const ground = terrainHeight(P.x, P.y);
  if (P.onWater) {
    P.alt = 0; P.vs = 0;
    if (P.speed > 62 && pitchIn > 0.25) {
      P.onWater = false; P.alt = 2.5; P.pitch = 0.16;
      say('Airborne! ' + (S.tank > 30 ? 'Head for the orange ring.' : 'Skim the lake, hold F to scoop.'));
      sound.chime(true);
    }
  } else {
    P.vs = Math.sin(P.pitch) * ms - (P.stall ? 8.5 : 0) - (P.speed < 66 ? (66 - P.speed) * 0.055 : 0);
    P.alt += P.vs * dt;
    if (P.alt <= Math.max(0, ground) + 1.6) {
      if (ground <= 0.5) { // splashdown on the lake
        const hard = P.vs < -6.5 || Math.abs(P.roll) > 0.55 || P.speed > 108;
        if (P.vs < -11 || Math.abs(P.roll) > 0.85) return endGame(false, 'BROKE UP ON THE LAKE');
        P.alt = 0; P.onWater = true; P.pitch = 0; P.roll *= 0.3;
        S.shake = Math.max(S.shake, hard ? 0.85 : 0.4); sound.splash(hard);
        for (let i = 0; i < (hard ? 70 : 36); i++)
          spawn('splash', P.x + (Math.random() - 0.5) * 26, P.y + (Math.random() - 0.5) * 26, 1,
            (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, 4 + Math.random() * 8, 1.1);
        if (hard) { S.hull -= 26; say('Hard splashdown! Hull damaged — flare gentler.'); }
        else say(S.fires.every(f => f.dead) ? 'Splashdown! Slow to a stop…' : 'On the water. Scoop with F, or take off again.');
        if (S.hull <= 0) return endGame(false, 'HULL GAVE WAY');
      } else { // flew into the hills
        S.shake = 1; S.flash = 1;
        for (let i = 0; i < 60; i++)
          spawn('spark', P.x, P.y, P.alt + 4, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, Math.random() * 16, 1.4);
        return endGame(false, 'INTO THE HILLSIDE');
      }
    }
    // Tree strike: skimming the canopy tears at the hull.
    if (ground > 4 && P.alt < ground + 13 && P.speed > 40) {
      S.hull -= dt * 16; S.shake = Math.max(S.shake, 0.5);
      if (Math.random() < dt * 8) spawn('spark', P.x, P.y, P.alt, 0, 0, 2, 0.7);
      if (S.hull <= 0) return endGame(false, 'TORN UP BY THE PINES');
    }
  }
  P.alt = clamp(P.alt, 0, 640);

  // --- Scooping: low, fast enough, over water, F held.
  S.scooping = scoopingWanted && isWater(P.x, P.y) && P.alt < 8 && P.speed > 46 && P.speed < 96 && S.tank < 100;
  if (S.scooping) {
    const before = S.tank;
    S.tank = clamp(S.tank + 30 * dt, 0, 100);
    if (before < 100 && S.tank >= 100) { say('Tank full — 6,000 litres. Go soak a fire!'); sound.chime(true); S.stats.scoops++; }
    for (let i = 0; i < 3; i++)
      spawn('spray', P.x - Math.sin(hdg) * 16 + (Math.random() - 0.5) * 14,
        P.y - Math.cos(hdg) * 16 + (Math.random() - 0.5) * 14, 1.5,
        -Math.sin(hdg) * ms * 0.35, -Math.cos(hdg) * ms * 0.35, 5 + Math.random() * 6, 0.9);
  } else if (scoopingWanted && !isWater(P.x, P.y) && P.alt < 8) {
    say('No water here — scoop over the lake!');
  }

  // --- Dropping: tank drains as a falling curtain.
  if (S.dropping) {
    S.tank = Math.max(0, S.tank - 62 * dt);
    for (let i = 0; i < 5; i++)
      spawn('drop', P.x + (Math.random() - 0.5) * 10, P.y + (Math.random() - 0.5) * 10, P.alt - 2,
        Math.sin(hdg) * ms * 0.94, Math.cos(hdg) * ms * 0.94, -3, 9);
    if (S.tank <= 0) { S.dropping = false; say('Tank empty — back to the lake.'); }
  }

  // --- Particles land: water douses fires, everything else splashes.
  for (const d of S.particles) {
    d.life -= dt;
    if (d.kind === 'drop') d.vz -= 9.8 * dt;
    else if (d.kind === 'splash' || d.kind === 'spray') d.vz -= 9.8 * dt;
    d.x += d.vx * dt; d.y += d.vy * dt; d.alt += d.vz * dt;
    const gh = Math.max(0, terrainHeight(d.x, d.y));
    if (d.alt <= gh + 0.5 && d.vz < 0) {
      d.life = 0;
      if (d.kind === 'drop') {
        let hit = false;
        for (const f of S.fires) {
          if (f.dead) continue;
          const dist = Math.hypot(d.x - f.x, d.y - f.y);
          if (dist < 120) {
            const dmg = 2.05 * (1 - dist / 140);
            f.hp -= dmg; hit = true; S.score += 2;
            if (f.hp <= 0 && !f.dead) {
              f.dead = true; S.stats.firesOut++; S.score += 600; S.flash = 0.7;
              floater(f.x, f.y, terrainHeight(f.x, f.y) + 70, '+600 FIRE OUT!', '#9fe870');
              say(S.fires.every(q => q.dead) ? 'All fires out! Splash down on the buoy lane.' : 'Fire out! Refill and take the next one.');
              sound.chime(true); announce();
            }
          }
        }
        if (hit) S.stats.hits++;
        if (Math.random() < 0.3) spawn('splash', d.x, d.y, gh + 2, 0, 0, 3.5, 0.7);
      }
    }
  }
  S.particles = S.particles.filter(d => d.life > 0);
  for (const f of S.floaters) { f.life -= dt; f.alt += dt * 9; }
  S.floaters = S.floaters.filter(f => f.life > 0);

  // --- Fires grow and threaten cabins; fuel burns; clock runs.
  for (const f of S.fires) if (!f.dead) f.hp = Math.min(f.max * 1.35, f.hp + dt * 0.5);
  for (const c of S.cabins) {
    if (c.burned) continue;
    const near = S.fires.some(f => !f.dead && Math.hypot(f.x - c.x, f.y - c.y) < 330 && f.hp > f.max * 1.05);
    if (near) {
      c.hp -= dt * 0.4;
      if (c.hp <= 0) {
        c.burned = true; S.score = Math.max(0, S.score - 800);
        say('A cabin burned! −800. Douse fires before they spread.'); sound.chime(false);
        if (S.cabins.every(q => q.burned)) return endGame(false, 'THE CABINS BURNED');
      }
    }
  }
  S.fuel = Math.max(0, S.fuel - dt * (0.045 + P.throttle * 0.155));
  if (S.elapsed > L.timeLimit) return endGame(false, 'OUT OF DAYLIGHT');
  if (S.fuel <= 0 && P.onWater && P.speed < 8 && S.fires.some(f => !f.dead))
    return endGame(false, 'STRANDED — TANKS DRY');

  // --- Dock service + win check.
  const nearDock = Math.hypot(P.x + 1330, P.y + 520) < 210;
  if (P.onWater && nearDock && P.speed < 26 && (S.fuel < 99 || S.hull < 99)) {
    S.fuel = clamp(S.fuel + dt * 7, 0, 100); S.hull = clamp(S.hull + dt * 5, 0, 100);
    S.objective = 'Dock crew refuelling & patching…';
  } else if (S.fires.every(f => f.dead)) {
    S.objective = P.onWater ? 'Slow to a stop on the lake' : 'Splash down on the buoy lane';
    if (P.onWater && P.speed < 30) {
      const onLane = Math.abs(P.y + 620) < 70 && P.x > -1300 && P.x < -420;
      if (onLane) S.score += 300;
      return endGame(true);
    }
  } else if (S.tank < 25) S.objective = 'Skim the lake, hold F to scoop';
  else S.objective = 'Drop on the orange ring (SPACE)';

  sound.setFlight(P.throttle, P.speed, S.scooping, S.dropping);
}

// ---------- Input ----------
addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  sound.ensure();
  if (e.repeat) return;
  keys.add(e.code);
  if (S.mode === 'title' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code))
    S.startLevel(Number(e.code.slice(-1)) - 1);
  else if (e.code === 'Space') dropQueued = true;
  else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (S.mode === 'fly') S.mode = 'pause';
    else if (S.mode === 'pause' || S.mode === 'help') S.mode = 'fly';
    else if (S.mode === 'win' || S.mode === 'lose') S.mode = 'title';
  }
  else if (e.code === 'KeyH') S.mode = S.mode === 'help' ? 'fly' : 'help';
  else if (e.code === 'KeyM') say(sound.toggleMute() ? 'Sound off' : 'Sound on', 1.6);
  else if (e.code === 'KeyR' && S.mode !== 'title') S.startLevel(S.levelIdx);
  else if (e.code === 'Enter' && (S.mode === 'win' || S.mode === 'lose')) S.startLevel(S.levelIdx);
});
addEventListener('keyup', e => keys.delete(e.code));

let downAt = 0, downPos = null;
canvas.addEventListener('pointermove', e => {
  S.mouse = { x: e.clientX, y: e.clientY };
  if (mouseSteer) mouseSteer = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerdown', e => {
  sound.ensure();
  S.mouse = { x: e.clientX, y: e.clientY };
  for (const b of S.buttons)
    if (e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h) { b.action(); return; }
  downAt = performance.now(); downPos = { x: e.clientX, y: e.clientY };
  if (S.mode === 'fly') mouseSteer = { x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', e => {
  if (mouseSteer && performance.now() - downAt < 260 && downPos &&
      Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 7 && S.mode === 'fly')
    dropQueued = true; // a clean click drops; a hold steers
  mouseSteer = null;
});
canvas.addEventListener('wheel', e => {
  e.preventDefault(); sound.ensure();
  if (S.mode === 'fly') S.plane.throttle = clamp(S.plane.throttle - Math.sign(e.deltaY) * 0.07, 0, 1);
}, { passive: false });

function resize() {
  canvas.width = innerWidth; canvas.height = innerHeight;
}
addEventListener('resize', resize); resize();

// ---------- Screenshot presets (?shot=cover|title|action|win) ----------
// Real game state, posed for the camera; rendering is untouched.
function poseShot(name) {
  S.frozen = true; S.time = 12.35;
  if (name === 'title') {
    S.startLevel(0); S.mode = 'title'; S.frozen = true;
    Object.assign(S.plane, { x: -720, y: -430, alt: 178, hdg: 71, pitch: 0.05, roll: -0.16, speed: 96, throttle: 0.74, onWater: false });
    S.tank = 58; S.score = 0;
  } else if (name === 'action') {
    S.startLevel(1); S.frozen = true;
    Object.assign(S.plane, { x: -860, y: 330, alt: 6, hdg: 82, pitch: 0.03, roll: 0.05, speed: 76, throttle: 0.86, onWater: false });
    S.tank = 47; S.score = 2150; S.scooping = true; S.elapsed = 96;
    say('Scooping — tank filling…', 99);
    for (let i = 0; i < 46; i++)
      spawn('spray', -860 - i * 7 + (Math.random() - 0.5) * 22, 330 + (Math.random() - 0.5) * 30,
        1 + Math.random() * 7, -14, 0, 4, 2);
  } else if (name === 'win') {
    S.startLevel(0); S.frozen = true;
    S.fires.forEach(f => { f.dead = true; f.hp = 0; });
    Object.assign(S.plane, { x: -820, y: -620, alt: 0, hdg: 90, pitch: 0, roll: 0, speed: 11, throttle: 0.06, onWater: true });
    S.tank = 12; S.fuel = 63; S.hull = 88; S.elapsed = 187;
    S.stats = { firesOut: 2, drops: 3, hits: 128, scoops: 3 };
    S.score = 2680; endGame(true); S.frozen = true; S.time = 12.35;
  } else { // cover: mid-drop over the coast, fire ring ahead
    S.startLevel(0); S.frozen = true;
    Object.assign(S.plane, { x: -30, y: 30, alt: 142, hdg: 71, pitch: 0.02, roll: -0.10, speed: 99, throttle: 0.78, onWater: false });
    S.tank = 63; S.fuel = 81; S.hull = 100; S.score = 1250; S.elapsed = 74; S.dropping = true;
    say('Dropping on the fire!', 99);
    for (let i = 0; i < 130; i++) {
      const t = i / 130;
      spawn('drop', -30 + t * 430 + (Math.random() - 0.5) * 26, 30 + t * 150 + (Math.random() - 0.5) * 26,
        140 - t * t * 102, 48, 9, -8 - t * 22, 4);
    }
  }
  S.objective = S.fires.every(f => f.dead) ? 'Splash down on the buoy lane'
    : S.tank < 25 ? 'Skim the lake, hold F to scoop' : 'Drop on the orange ring (SPACE)';
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) poseShot(shot);
else { // scenic title backdrop
  S.startLevel(0); S.mode = 'title';
  Object.assign(S.plane, { x: -720, y: -430, alt: 178, hdg: 71, pitch: 0.05, roll: -0.16, speed: 96, throttle: 0.74, onWater: false });
  S.tank = 58;
}

// ---------- Main loop ----------
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  if (!S.frozen) {
    if (S.mode === 'title') { // slow scenic drift behind the title
      S.time += dt;
      S.plane.x += Math.sin(S.plane.hdg * D2R) * 26 * dt;
      S.plane.y += Math.cos(S.plane.hdg * D2R) * 26 * dt;
      if (S.plane.x > 500) { S.plane.x = -900; S.plane.y = -500; }
    } else step(dt);
  }
  renderer.draw(S);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test / automation hooks (no gameplay effect).
window.__game = {
  S, controls, keys,
  start: i => S.startLevel(i),
  step: (secs, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) step(dt); },
  place: p => Object.assign(S.plane, p),
  drop: () => { dropQueued = true; },
  snapshot: () => ({
    mode: S.mode, score: S.score, tank: Math.round(S.tank), fuel: Math.round(S.fuel),
    hull: Math.round(S.hull), fires: S.fires.map(f => ({ hp: Math.round(f.hp), dead: f.dead })),
    plane: { x: Math.round(S.plane.x), y: Math.round(S.plane.y), alt: Math.round(S.plane.alt),
      hdg: Math.round(S.plane.hdg), speed: Math.round(S.plane.speed), onWater: S.plane.onWater, stall: S.plane.stall },
    objective: S.objective, stats: S.stats, stars: S.stars, loseReason: S.loseReason,
  }),
};
