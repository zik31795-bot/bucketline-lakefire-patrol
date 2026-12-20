// Chase-view renderer: projected terrain mesh, pine billboards, fire columns,
// the seaplane from behind, lit instrument panel and HUD tapes. Pure Canvas 2D.
import { terrainHeight, isWater } from './levels.js';

const D2R = Math.PI / 180;
function hexRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function mix(a, b, t) {
  const A = hexRgb(a), B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}
function shade(hex, f) {
  const A = hexRgb(hex);
  return `rgb(${A.map(v => Math.min(255, Math.round(v * f))).join(',')})`;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Renderer {
  constructor(canvas) { this.cv = canvas; this.ctx = canvas.getContext('2d'); }

  draw(S) {
    const { ctx } = this, W = this.cv.width, H = this.cv.height;
    this.W = W; this.H = H; S.buttons = [];
    const P = S.plane, L = S.level;
    const shakeX = S.shake > 0 ? (Math.random() - 0.5) * S.shake * 22 : 0;
    const shakeY = S.shake > 0 ? (Math.random() - 0.5) * S.shake * 16 : 0;
    // Camera basis: behind and above the aircraft, looking along its heading.
    const hdg = P.hdg * D2R;
    const camPitch = clamp(P.pitch * 0.45 - 0.10, -0.5, 0.42);
    const fwd = [Math.sin(hdg) * Math.cos(camPitch), Math.cos(hdg) * Math.cos(camPitch), Math.sin(camPitch)];
    const right = [Math.cos(hdg), -Math.sin(hdg), 0];
    const up = [right[1] * fwd[2] - 0, 0 - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
    const cam = [P.x - Math.sin(hdg) * 42, P.y - Math.cos(hdg) * 42, P.alt + 13];
    const focal = H * 1.08, cx = W / 2 + shakeX, cy = H * 0.46 + shakeY;
    this.project = (x, y, z) => {
      const dx = x - cam[0], dy = y - cam[1], dz = z - cam[2];
      const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      if (cz < 6) return null;
      const px = dx * right[0] + dy * right[1];
      const py = dx * up[0] + dy * up[1] + dz * up[2];
      return { x: cx + (px / cz) * focal, y: cy - (py / cz) * focal, z: cz, s: focal / cz };
    };
    this.drawSky(S, camPitch);
    this.drawTerrain(S, cam, hdg);
    this.drawBillboards(S);
    this.drawParticles(S);
    this.drawPlane(S);
    if (S.mode !== 'title') this.drawHud(S);
    if (S.mode === 'title') this.drawTitle(S);
    if (S.mode === 'pause' || S.mode === 'help') this.drawPause(S);
    if (S.mode === 'win' || S.mode === 'lose') this.drawEnd(S);
    if (S.flash > 0) { ctx.fillStyle = `rgba(255,240,210,${S.flash * 0.35})`; ctx.fillRect(0, 0, W, H); }
  }

  drawSky(S, camPitch) {
    const { ctx, W, H } = this, L = S.level;
    const horizon = H * 0.46 + camPitch * H * 0.85;
    const g = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    g.addColorStop(0, L.sky[0]); g.addColorStop(0.62, L.sky[1]); g.addColorStop(1, L.sky[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = isWater(S.plane.x, S.plane.y) ? shade(L.water,0.9) : shade(L.land[0],0.92); ctx.fillRect(0, Math.max(0,horizon), W, H);
    // Sun / moon disc offset by heading so it swings as you turn.
    const sunAz = S.level.night ? 140 : 78;
    let rel = ((sunAz - S.plane.hdg + 540) % 360) - 180;
    if (Math.abs(rel) < 85) {
      const sx = W / 2 + Math.tan(rel * D2R) * H * 1.08, sy = horizon - H * (S.level.night ? 0.34 : 0.20);
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.34);
      glow.addColorStop(0, L.sun); glow.addColorStop(0.14, L.sun + '55'); glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow; ctx.fillRect(sx - H * 0.36, sy - H * 0.36, H * 0.72, H * 0.72);
      ctx.fillStyle = L.sun; ctx.beginPath(); ctx.arc(sx, sy, S.level.night ? 21 : 30, 0, 7); ctx.fill();
      if (S.level.night) { ctx.fillStyle = L.sky[0]; ctx.beginPath(); ctx.arc(sx + 11, sy - 6, 18, 0, 7); ctx.fill(); }
    }
    if (L.night) { // stars
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (let i = 0; i < 130; i++) {
        const sx = ((i * 733 + Math.floor(S.plane.hdg) * -3) % W + W) % W, sy = (i * 389) % Math.max(60, horizon * 0.92);
        ctx.globalAlpha = 0.25 + ((i * 37) % 70) / 100; ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // Clouds as soft billboard puffs.
    for (const c of S.clouds) {
      const p = this.project(c.x, c.y, c.alt);
      if (!p || p.z > 5200 || p.x < -400 || p.x > W + 400) continue;
      const w = c.s * p.s, a = clamp(1.15 - p.z / 4200, 0.12, 0.8) * (L.night ? 0.35 : 0.85);
      ctx.fillStyle = L.night ? `rgba(90,120,165,${a})` : `rgba(255,252,246,${a})`;
      for (const [ox, oy, r] of [[0, 0, 0.32], [-0.3, 0.05, 0.24], [0.3, 0.04, 0.26], [0.05, -0.1, 0.22]]) {
        ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * w, r * w, r * w * 0.42, 0, 0, 7); ctx.fill();
      }
    }
  }

  drawTerrain(S, cam, hdg) {
    const { ctx, W, H } = this, L = S.level, P = S.plane;
    const rows = [], cols = 37;
    rows.push(-30, -14, 2); for (let i = 0; i <= 32; i++) rows.push(16 * Math.pow(1.21, i)); // foreground … ~3 km
    const fx = Math.sin(hdg), fy = Math.cos(hdg), rx = Math.cos(hdg), ry = -Math.sin(hdg);
    const grid = rows.map(dist => {
      const row = [];
      for (let j = 0; j < cols; j++) {
        const off = (j / (cols - 1) - 0.5) * 2.5 * dist;
        const x = P.x + fx * dist + rx * off, y = P.y + fy * dist + ry * off;
        const h = Math.max(0, terrainHeight(x, y));
        row.push({ x, y, h, p: this.project(x, y, h) });
      }
      return row;
    });
    for (let i = rows.length - 2; i >= 0; i--) {
      for (let j = 0; j < cols - 1; j++) {
        const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
        if (!a.p || !b.p || !c.p || !d.p) continue;
        if (Math.max(a.p.x, b.p.x, c.p.x, d.p.x) < -60 || Math.min(a.p.x, b.p.x, c.p.x, d.p.x) > W + 60) continue;
        const hMid = (a.h + b.h + c.h + d.h) / 4;
        let col;
        if (hMid <= 0.4) {
          const sparkle = Math.sin(a.x * 0.31 + a.y * 0.23 + S.time * 1.6) > 0.965;
          col = sparkle ? mix(L.water, L.waterHi, 0.3) : L.water;
          if ((Math.floor(a.x / 140) + Math.floor(a.y / 140)) % 2 === 0) col = shade(L.water, 0.95);
        } else {
          const band = hMid < 26 ? 0 : hMid < 74 ? 1 : hMid < 132 ? 2 : 3;
          col = L.land[band];
          const slope = clamp(1 + (d.h - a.h) / 130, 0.72, 1.22);
          const checker = (Math.floor(a.x / 120) + Math.floor(a.y / 120)) % 2 === 0 ? 0.985 : 1.015;
          col = shade(col, slope * checker * L.ambient + (1 - L.ambient) * 0.25);
        }
        const fogT = clamp((rows[i] - 700) / 2300, 0, 0.82);
        if (fogT > 0 && col.startsWith('rgb')) { /* blend via alpha overlay below */ }
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y); ctx.lineTo(c.p.x, c.p.y); ctx.lineTo(d.p.x, d.p.y);
        ctx.closePath(); ctx.fill();
        if (fogT > 0.03) {
          ctx.fillStyle = hexRgb(L.fog) ? `rgba(${hexRgb(L.fog).join(',')},${fogT * 0.75})` : 'transparent';
          ctx.fill();
        }
      }
    }
    // Buoy landing lane on the lake + dock.
    this.drawLane(S);
  }

  drawLane(S) {
    const { ctx } = this;
    for (let i = 0; i < 9; i++) {
      for (const side of [-1, 1]) {
        const x = -1250 + i * 95, y = -620 + side * 46;
        const p = this.project(x, y, 1.2);
        if (!p || p.z > 2400) continue;
        const s = clamp(p.s * 3.2, 1.5, 15);
        ctx.fillStyle = i % 2 ? '#ff7a3c' : '#ffd23c';
        ctx.beginPath(); ctx.moveTo(p.x, p.y - s * 1.7); ctx.lineTo(p.x - s * 0.7, p.y); ctx.lineTo(p.x + s * 0.7, p.y); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(p.x - s, p.y, s * 2, Math.max(1, s * 0.22));
      }
    }
    const dock = this.project(-1330, -520, 3);
    if (dock && dock.z < 2200) {
      const s = clamp(dock.s, 0.02, 2.2);
      ctx.fillStyle = '#6b4a2f'; ctx.fillRect(dock.x - 46 * s, dock.y - 5 * s, 92 * s, 7 * s);
      ctx.fillStyle = '#8a3b2e'; ctx.fillRect(dock.x - 20 * s, dock.y - 30 * s, 40 * s, 26 * s);
      ctx.fillStyle = '#5d2a20'; ctx.beginPath();
      ctx.moveTo(dock.x - 26 * s, dock.y - 30 * s); ctx.lineTo(dock.x, dock.y - 46 * s); ctx.lineTo(dock.x + 26 * s, dock.y - 30 * s); ctx.fill();
      ctx.fillStyle = '#ffe9a8'; ctx.fillRect(dock.x - 6 * s, dock.y - 20 * s, 12 * s, 10 * s);
    }
  }

  drawBillboards(S) {
    const { ctx, W } = this, L = S.level, P = S.plane;
    const items = [];
    for (const t of S.trees) {
      const dx = t.x - P.x, dy = t.y - P.y, d2 = dx * dx + dy * dy;
      if (d2 < 1700 * 1700) items.push({ kind: 'tree', ...t, d2 });
    }
    for (const c of S.cabins) items.push({ kind: 'cabin', x: c.x, y: c.y, h: terrainHeight(c.x, c.y), d2: (c.x - P.x) ** 2 + (c.y - P.y) ** 2 });
    for (const f of S.fires) items.push({ kind: 'fire', ...f, h: terrainHeight(f.x, f.y), d2: (f.x - P.x) ** 2 + (f.y - P.y) ** 2 });
    items.sort((a, b) => b.d2 - a.d2);
    for (const it of items) {
      const p = this.project(it.x, it.y, it.h);
      if (!p || p.x < -160 || p.x > W + 160) continue;
      if (it.kind === 'tree') {
        const hpx = it.s * p.s; if (hpx < 2.5) continue;
        const tone = shade(L.land[it.tone > 0.6 ? 0 : 1], (0.8 + it.tone * 0.45) * L.ambient + 0.18);
        ctx.fillStyle = '#4a3524'; ctx.fillRect(p.x - hpx * 0.035, p.y - hpx * 0.18, hpx * 0.07, hpx * 0.18);
        ctx.fillStyle = tone;
        for (let k = 0; k < 3; k++) {
          const wdt = hpx * (0.42 - k * 0.11), base = p.y - hpx * (0.12 + k * 0.27);
          ctx.beginPath(); ctx.moveTo(p.x, base - hpx * 0.42); ctx.lineTo(p.x - wdt / 2, base); ctx.lineTo(p.x + wdt / 2, base); ctx.fill();
        }
      } else if (it.kind === 'cabin') {
        const s = clamp(p.s, 0.03, 2.4); if (s < 0.05) continue;
        ctx.fillStyle = '#7a5233'; ctx.fillRect(p.x - 15 * s, p.y - 16 * s, 30 * s, 16 * s);
        ctx.fillStyle = '#93392c'; ctx.beginPath();
        ctx.moveTo(p.x - 19 * s, p.y - 16 * s); ctx.lineTo(p.x, p.y - 30 * s); ctx.lineTo(p.x + 19 * s, p.y - 16 * s); ctx.fill();
        ctx.fillStyle = '#ffe9a8'; ctx.fillRect(p.x - 4 * s, p.y - 11 * s, 8 * s, 7 * s);
      } else this.drawFire(S, it, p);
    }
    // Target ring on the nearest living fire (the drop zone ahead).
    const target = S.fires.filter(f => !f.dead).sort((a, b) =>
      ((a.x - P.x) ** 2 + (a.y - P.y) ** 2) - ((b.x - P.x) ** 2 + (b.y - P.y) ** 2))[0];
    if (target && S.mode !== 'title') {
      const gh = terrainHeight(target.x, target.y);
      ctx.strokeStyle = `rgba(255,${170 + Math.round(60 * Math.sin(S.time * 5))},40,.95)`;
      ctx.lineWidth = 4.5; ctx.setLineDash([12, 8]); ctx.lineDashOffset = -S.time * 26;
      ctx.beginPath(); let started = false;
      for (let i = 0; i <= 40; i++) {
        const a = i / 40 * Math.PI * 2, x = target.x + Math.cos(a) * 125, y = target.y + Math.sin(a) * 125;
        const p = this.project(x, y, Math.max(gh, terrainHeight(x, y)) + 2);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke(); ctx.setLineDash([]);
      const tp = this.project(target.x, target.y, gh + 95);
      if (tp) {
        const dist = Math.round(Math.hypot(target.x - P.x, target.y - P.y));
        ctx.font = 'bold 17px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(20,12,4,.72)';
        const label = `▼ FIRE ${dist} m`;
        ctx.fillRect(tp.x - 62, tp.y - 24, 124, 27);
        ctx.fillStyle = '#ffb347'; ctx.fillText(label, tp.x, tp.y - 5);
      }
    }
  }

  drawFire(S, f, p) {
    const { ctx } = this;
    const scale = clamp(p.s, 0.02, 3);
    // Scorch patch.
    ctx.fillStyle = 'rgba(28,20,16,.78)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 58 * scale, 17 * scale, 0, 0, 7); ctx.fill();
    if (f.dead) { // steam wisps over blackened ground
      ctx.fillStyle = 'rgba(220,230,235,.4)';
      for (let i = 0; i < 5; i++) {
        const ph = (S.time * 0.24 + i * 0.21) % 1;
        ctx.beginPath(); ctx.ellipse(p.x + Math.sin(i * 7) * 22 * scale, p.y - ph * 52 * scale, (10 + ph * 20) * scale, (6 + ph * 12) * scale, 0, 0, 7); ctx.fill();
      }
      return;
    }
    const inten = clamp(f.hp / f.max, 0.15, 1.25);
    // Smoke column drifting with the wind.
    for (let i = 0; i < 9; i++) {
      const ph = (S.time * 0.13 + i / 9) % 1;
      const drift = S.level.wind * ph * 9 * scale;
      ctx.fillStyle = `rgba(${S.level.night ? '70,80,100' : '88,84,86'},${0.20 * (1 - ph)})`;
      ctx.beginPath();
      ctx.ellipse(p.x + drift + Math.sin(i * 5.1 + S.time) * 9 * scale, p.y - (46 + ph * 150) * scale * inten,
        (17 + ph * 44) * scale, (12 + ph * 30) * scale, 0, 0, 7); ctx.fill();
    }
    // Flame tongues.
    for (let i = 0; i < 26; i++) {
      const a = i * 2.399, r = (i % 7) / 7 * 44 * scale;
      const fx = p.x + Math.cos(a) * r, fy = p.y - Math.abs(Math.sin(a)) * 8 * scale;
      const fh = (30 + 38 * Math.abs(Math.sin(S.time * 6 + i * 1.7))) * scale * inten * (1 - r / (70 * scale));
      const grad = ctx.createLinearGradient(fx, fy, fx, fy - fh);
      grad.addColorStop(0, 'rgba(255,90,20,.95)'); grad.addColorStop(0.55, 'rgba(255,160,30,.9)'); grad.addColorStop(1, 'rgba(255,230,120,.15)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - 7 * scale, fy);
      ctx.quadraticCurveTo(fx + Math.sin(S.time * 8 + i) * 6 * scale, fy - fh * 0.6, fx + Math.sin(S.time * 5 + i * 2) * 9 * scale, fy - fh);
      ctx.quadraticCurveTo(fx + 7 * scale, fy - fh * 0.45, fx + 7 * scale, fy);
      ctx.fill();
    }
    // Glow + fire health bar.
    const glow = ctx.createRadialGradient(p.x, p.y - 24 * scale, 2, p.x, p.y - 24 * scale, 95 * scale);
    glow.addColorStop(0, 'rgba(255,150,40,.5)'); glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow; ctx.fillRect(p.x - 100 * scale, p.y - 125 * scale, 200 * scale, 150 * scale);
    if (scale > 0.14) {
      const bw = 74 * Math.min(scale, 1.15);
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(p.x - bw / 2, p.y - 96 * scale, bw, 8);
      ctx.fillStyle = '#ff7a2a'; ctx.fillRect(p.x - bw / 2 + 1, p.y - 96 * scale + 1, (bw - 2) * clamp(f.hp / f.max, 0, 1), 6);
    }
  }

  drawParticles(S) {
    const { ctx } = this;
    for (const d of S.particles) {
      const p = this.project(d.x, d.y, d.alt);
      if (!p) continue;
      const s = clamp(p.s * (d.kind === 'drop' ? 2.6 : 1.7), 1, 13);
      if (d.kind === 'drop') {
        ctx.strokeStyle = 'rgba(150,220,255,.85)'; ctx.lineWidth = Math.max(1.4, s * 0.55);
        ctx.beginPath(); ctx.moveTo(p.x, p.y - s * 2.6); ctx.lineTo(p.x, p.y); ctx.stroke();
      } else if (d.kind === 'spray' || d.kind === 'splash') {
        ctx.fillStyle = 'rgba(225,246,255,.8)';
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.6, 0, 7); ctx.fill();
      } else if (d.kind === 'smoke') {
        ctx.fillStyle = 'rgba(60,58,60,.45)';
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 1.6, 0, 7); ctx.fill();
      } else if (d.kind === 'spark') {
        ctx.fillStyle = '#ffc23c'; ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      }
    }
    // Floating score text in world space.
    ctx.textAlign = 'center'; ctx.font = 'bold 21px system-ui, sans-serif';
    for (const f of S.floaters) {
      const p = this.project(f.x, f.y, f.alt);
      if (!p) continue;
      ctx.globalAlpha = clamp(f.life, 0, 1);
      ctx.fillStyle = '#10222e'; ctx.fillText(f.text, p.x + 2, p.y + 2);
      ctx.fillStyle = f.color || '#ffe27a'; ctx.fillText(f.text, p.x, p.y);
      ctx.globalAlpha = 1;
    }
  }

  drawPlane(S) {
    const { ctx, W, H } = this, P = S.plane;
    const cx = W / 2, cy = H * 0.615 - P.pitch * 46;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-P.roll * 0.82);
    const u = Math.min(W, H) / 720; // unit scale
    ctx.scale(u, u);
    // Shadow blob on water/ground when low.
    // Water stream from the belly tank while dropping.
    if (S.dropping && S.tank > 0) {
      const g = ctx.createLinearGradient(0, 34, 0, 190);
      g.addColorStop(0, 'rgba(170,228,255,.92)'); g.addColorStop(1, 'rgba(140,210,250,.05)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-17, 36); ctx.lineTo(17, 36); ctx.lineTo(52, 195); ctx.lineTo(-52, 195); ctx.fill();
    }
    // Twin floats + struts.
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#33505e'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(side * 26, 22); ctx.lineTo(side * 74, 74); ctx.moveTo(side * 8, 30); ctx.lineTo(side * 74, 74); ctx.stroke();
      const fg = ctx.createLinearGradient(0, 66, 0, 96);
      fg.addColorStop(0, '#f4f7f8'); fg.addColorStop(0.55, '#c9d8dd'); fg.addColorStop(1, '#7d99a4');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.ellipse(side * 78, 82, 17, 15, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#e4572e'; ctx.fillRect(side * 78 - 17, 74, 34, 7);
    }
    // Main wing (high wing) with ailerons and tip tanks.
    const wingGrad = ctx.createLinearGradient(-215, 0, 215, 0);
    wingGrad.addColorStop(0, '#0f6f7d'); wingGrad.addColorStop(0.5, '#17a2b0'); wingGrad.addColorStop(1, '#0f6f7d');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-218, -34); ctx.quadraticCurveTo(-120, -52, 0, -50); ctx.quadraticCurveTo(120, -52, 218, -34);
    ctx.lineTo(210, -16); ctx.quadraticCurveTo(110, -28, 0, -27); ctx.quadraticCurveTo(-110, -28, -210, -16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e4572e';
    ctx.fillRect(-218, -37, 34, 17); ctx.fillRect(184, -37, 34, 17);
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('BUCKETLINE', 0, -33);
    // Wing struts.
    ctx.strokeStyle = '#0c5561'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-30, 16); ctx.lineTo(-128, -28); ctx.moveTo(30, 16); ctx.lineTo(128, -28); ctx.stroke();
    // Fuselage, seen from behind-above: tapered hull, cabin glass, tail.
    const hull = ctx.createLinearGradient(-46, 0, 46, 0);
    hull.addColorStop(0, '#b9cdd4'); hull.addColorStop(0.32, '#f7fbfc'); hull.addColorStop(0.62, '#e8f1f3'); hull.addColorStop(1, '#93aeb8');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(0, -96);                       // nose top
    ctx.quadraticCurveTo(40, -82, 44, -34);
    ctx.quadraticCurveTo(46, 22, 30, 52);
    ctx.quadraticCurveTo(16, 66, 0, 66);
    ctx.quadraticCurveTo(-16, 66, -30, 52);
    ctx.quadraticCurveTo(-46, 22, -44, -34);
    ctx.quadraticCurveTo(-40, -82, 0, -96);
    ctx.fill();
    ctx.fillStyle = '#e4572e'; ctx.fillRect(-44, 8, 88, 13); // cheatline
    // Cabin glass with pilot silhouettes.
    const glass = ctx.createLinearGradient(0, -84, 0, -44);
    glass.addColorStop(0, '#bfe9f7'); glass.addColorStop(1, '#2c6d8f');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -62, 31, 24, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(16,38,52,.9)';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(side * 13, -58, 8, 0, 7); ctx.fill(); ctx.fillRect(side * 13 - 9, -52, 18, 14); }
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-11, -72, 13, 6, -0.5, 0, 7); ctx.fill();
    // Belly tank doors.
    ctx.fillStyle = S.dropping ? '#28434f' : '#5d7d89';
    ctx.beginPath(); ctx.ellipse(-13, 44, 13, 17, 0.25, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(13, 44, 13, 17, -0.25, 0, 7); ctx.fill();
    // Tail fin + stabilizer (nearest the camera, drawn last of the airframe).
    ctx.fillStyle = '#12909f';
    ctx.beginPath(); ctx.moveTo(-118, 58); ctx.lineTo(118, 58); ctx.lineTo(104, 76); ctx.lineTo(-104, 76); ctx.fill();
    ctx.fillStyle = '#e4572e'; ctx.fillRect(-118, 58, 26, 18); ctx.fillRect(92, 58, 26, 18);
    const fin = ctx.createLinearGradient(0, -6, 0, 84);
    fin.addColorStop(0, '#17a2b0'); fin.addColorStop(1, '#0c5b68');
    ctx.fillStyle = fin;
    ctx.beginPath();
    ctx.moveTo(-7, 84); ctx.quadraticCurveTo(-9, 26, -4, -2); ctx.quadraticCurveTo(0, -14, 6, -2);
    ctx.quadraticCurveTo(10, 30, 8, 84); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(1, 34, 9, 0, 7); ctx.fill();
    ctx.fillStyle = '#0c5b68'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.fillText('B', 1, 39);
    // Propeller blur over the nose + spinner.
    const spin = S.time * (6 + P.throttle * 46);
    ctx.strokeStyle = 'rgba(30,44,52,.20)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(0, -98, 58, 12, Math.sin(spin) * 0.14, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.20)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, -98, 58, 12, Math.sin(spin) * 0.14, 0, 7); ctx.stroke();
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(0, -98, 9, 0, 7); ctx.fill();
    // Nav lights + strobe.
    const blink = (S.time * 1.4) % 1 < 0.12;
    ctx.fillStyle = '#ff4040'; ctx.beginPath(); ctx.arc(-216, -27, blink ? 7 : 4.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#37e08b'; ctx.beginPath(); ctx.arc(216, -27, blink ? 7 : 4.5, 0, 7); ctx.fill();
    if (S.scooping) { // spray rooster-tail while skimming
      ctx.fillStyle = 'rgba(230,248,255,.75)';
      for (let i = 0; i < 26; i++) {
        const a = (i / 26 - 0.5) * 1.5, r = 60 + ((S.time * 260 + i * 37) % 120);
        ctx.beginPath(); ctx.arc(Math.sin(a) * r * 1.15, 84 + Math.abs(Math.cos(a)) * r * 0.34, 3.6, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
  }

  panel(x, y, w, h, r = 12) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(8,22,32,.78)';
    ctx.strokeStyle = 'rgba(140,220,240,.45)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
  }

  drawHud(S) {
    const { ctx, W, H } = this, P = S.plane;
    ctx.textAlign = 'center';
    // Compass tape across the top.
    this.panel(W / 2 - 235, 12, 470, 46);
    ctx.font = 'bold 17px system-ui, sans-serif';
    for (let d = -90; d <= 90; d += 30) {
      const h = ((Math.round(P.hdg / 30) * 30 + d) % 360 + 360) % 360;
      const x = W / 2 + (d - (P.hdg % 30)) * 2.45;
      if (x < W / 2 - 222 || x > W / 2 + 222) continue;
      const label = h === 0 ? 'N' : h === 90 ? 'E' : h === 180 ? 'S' : h === 270 ? 'W' : String(h / 10).padStart(2, '0');
      ctx.fillStyle = 'NSEW'.includes(label) ? '#ffd23c' : '#cfeaf2';
      ctx.fillText(label, x, 42);
      ctx.fillRect(x - 1, 46, 2, 7);
    }
    ctx.fillStyle = '#ff7a3c';
    ctx.beginPath(); ctx.moveTo(W / 2 - 8, 58); ctx.lineTo(W / 2 + 8, 58); ctx.lineTo(W / 2, 70); ctx.fill();
    ctx.fillStyle = 'rgba(8,22,32,.82)'; ctx.beginPath(); ctx.roundRect(W / 2 - 62, 62, 124, 32, 9); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(`HDG ${String(Math.round(P.hdg) % 360).padStart(3, '0')}°`, W / 2, 85);
    // Altitude tape (left) and speed tape (right): the lit instruments.
    const altFt = Math.max(0, Math.round(P.alt * 3.281));
    this.tape(18, H * 0.30, 'ALT', altFt, 'ft', 500, '#7ee2ff');
    this.tape(W - 118, H * 0.30, 'SPD', Math.round(P.speed), 'kt', 20, '#ffd23c');
    // Mission panel, top-left.
    this.panel(16, 14, 302, 118);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd23c'; ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(S.level.name.toUpperCase(), 32, 42);
    ctx.fillStyle = '#eaf7fb'; ctx.font = '600 16px system-ui, sans-serif';
    const firesLeft = S.fires.filter(f => !f.dead).length;
    ctx.fillText(`🔥 Fires burning: ${firesLeft} / ${S.fires.length}`, 32, 68);
    ctx.fillText(`🎯 ${S.objective}`, 32, 92);
    const tLeft = Math.max(0, S.level.timeLimit - S.elapsed);
    ctx.fillStyle = tLeft < 60 ? '#ff8a7a' : '#bfe3ee';
    ctx.fillText(`⏱ ${Math.floor(tLeft / 60)}:${String(Math.floor(tLeft % 60)).padStart(2, '0')}   💨 wind ${S.level.wind} kt`, 32, 116);
    // Score panel, top-right.
    this.panel(W - 238, 14, 222, 84);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffe27a'; ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(String(S.score).padStart(6, '0'), W - 34, 52);
    ctx.fillStyle = '#bfe3ee'; ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(`SCORE   best ${S.best}`, W - 34, 78);
    // Bottom instrument panel: round gauges.
    const pw = 640, px = W / 2 - pw / 2, py = H - 118;
    this.panel(px, py, pw, 104, 16);
    this.gauge(px + 74, py + 52, 40, P.throttle, 'THR', `${Math.round(P.throttle * 100)}%`, '#ffb347');
    this.gauge(px + 196, py + 52, 40, S.tank / 100, 'TANK', `${Math.round(S.tank)}%`, '#57c4ff');
    this.gauge(px + 318, py + 52, 40, S.fuel / 100, 'FUEL', `${Math.round(S.fuel)}%`, S.fuel < 22 ? '#ff6b57' : '#9fe870');
    this.gauge(px + 440, py + 52, 40, S.hull / 100, 'HULL', `${Math.round(S.hull)}%`, S.hull < 40 ? '#ff6b57' : '#e8f1f3');
    // Artificial horizon.
    const hx = px + 562, hy = py + 52;
    ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, 40, 0, 7); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(P.roll);
    ctx.fillStyle = '#2e7fb8'; ctx.fillRect(-46, -46 + P.pitch * 60, 92, 46);
    ctx.fillStyle = '#7a5a36'; ctx.fillRect(-46, P.pitch * 60, 92, 46);
    ctx.fillStyle = '#fff'; ctx.fillRect(-46, P.pitch * 60 - 1.5, 92, 3);
    ctx.restore();
    ctx.strokeStyle = '#cfeaf2'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(hx, hy, 40, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(hx - 24, hy); ctx.lineTo(hx - 7, hy); ctx.lineTo(hx, hy + 6); ctx.lineTo(hx + 7, hy); ctx.lineTo(hx + 24, hy); ctx.stroke();
    ctx.fillStyle = '#cfeaf2'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('ATTITUDE', hx, py + 104 - 4);
    // Vertical speed + state chips.
    ctx.textAlign = 'left'; ctx.font = 'bold 16px system-ui, sans-serif';
    const vs = Math.round(P.vs * 196.85);
    ctx.fillStyle = 'rgba(8,22,32,.7)'; ctx.beginPath(); ctx.roundRect(18, H - 118, 150, 104, 12); ctx.fill();
    ctx.fillStyle = '#cfeaf2'; ctx.fillText('VERT SPEED', 32, H - 88);
    ctx.fillStyle = vs < -700 ? '#ff8a7a' : '#fff'; ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`${vs > 0 ? '+' : ''}${vs}`, 32, H - 56);
    ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = '#9fc6d4';
    ctx.fillText('ft/min', 32, H - 34);
    const chip = P.onWater ? '🌊 ON THE WATER' : P.stall ? '⚠ STALL' : S.scooping ? '💧 SCOOPING' : S.dropping ? '💦 DROPPING' : '✈ AIRBORNE';
    ctx.textAlign = 'right'; ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(8,22,32,.7)'; ctx.beginPath(); ctx.roundRect(W - 218, H - 118, 200, 44, 12); ctx.fill();
    ctx.fillStyle = P.stall ? '#ff6b57' : '#ffe27a'; ctx.fillText(chip, W - 34, H - 90);
    ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = '#bfe3ee';
    ctx.fillText('H help · P pause · M mute', W - 34, H - 48);
    // Centre message + stall warning.
    if (P.stall && S.mode === 'fly' && Math.floor(S.time * 3) % 2 === 0) {
      ctx.textAlign = 'center'; ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.fillStyle = '#ff5040'; ctx.fillText('⚠ STALL — NOSE DOWN, ADD POWER', W / 2, H * 0.24);
    }
    if (S.msgT > 0) {
      ctx.textAlign = 'center'; ctx.font = 'bold 25px system-ui, sans-serif';
      ctx.globalAlpha = clamp(S.msgT, 0, 1);
      ctx.fillStyle = 'rgba(8,22,32,.66)';
      const wdt = ctx.measureText(S.msg).width + 44;
      ctx.beginPath(); ctx.roundRect(W / 2 - wdt / 2, H * 0.155, wdt, 44, 12); ctx.fill();
      ctx.fillStyle = '#ffe9a8'; ctx.fillText(S.msg, W / 2, H * 0.155 + 30);
      ctx.globalAlpha = 1;
    }
    // Minimap, bottom-right above chips: lake, fires, aircraft.
    this.minimap(S, W - 218, H - 330, 200, 196);
  }

  tape(x, y, label, value, unit, step, color) {
    const { ctx } = this;
    this.panel(x, y, 100, 172);
    ctx.textAlign = 'center';
    ctx.fillStyle = color; ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(label, x + 50, y + 26);
    ctx.font = '600 14px system-ui, sans-serif'; ctx.fillStyle = '#9fc6d4';
    const base = Math.round(value / step) * step;
    for (let i = -2; i <= 2; i++) {
      const v = base + i * step, yy = y + 102 - i * 34 + ((value - base) / step) * 34;
      if (v < 0 || yy < y + 40 || yy > y + 140) continue;
      ctx.fillText(String(v), x + 50, yy + 5);
      ctx.fillRect(x + 8, yy, 14, 2); ctx.fillRect(x + 78, yy, 14, 2);
    }
    ctx.fillStyle = '#0a1c28'; ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x + 8, y + 82, 84, 40, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 25px system-ui, sans-serif';
    ctx.fillText(String(value), x + 50, y + 110);
    ctx.fillStyle = color; ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(unit, x + 50, y + 158);
  }

  gauge(x, y, r, frac, label, text, color) {
    const { ctx } = this;
    ctx.fillStyle = '#0d2735'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(160,220,240,.5)'; ctx.lineWidth = 2; ctx.stroke();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(x, y, r - 9, a0, a1); ctx.stroke();
    ctx.strokeStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r - 9, a0, a0 + (a1 - a0) * clamp(frac, 0, 1)); ctx.stroke();
    const na = a0 + (a1 - a0) * clamp(frac, 0, 1);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(na) * (r - 16), y + Math.sin(na) * (r - 16)); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill();
    ctx.textAlign = 'center'; ctx.fillStyle = '#cfeaf2'; ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(label, x, y - 15);
    ctx.fillStyle = color; ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(text, x, y + r - 9);
  }

  minimap(S, x, y, w, h) {
    const { ctx } = this;
    this.panel(x, y, w, h);
    const mx = wx => x + 12 + (wx + 1900) / 4200 * (w - 24);
    const my = wy => y + h - 12 - (wy + 2100) / 4200 * (h - 24);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 10); ctx.clip();
    ctx.fillStyle = '#14506e'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#2e6b3e'; ctx.beginPath(); ctx.moveTo(mx(-260), y);
    for (let wy = 2100; wy >= -2100; wy -= 300) ctx.lineTo(mx(-260 + 320 * Math.sin(wy / 950)), my(wy));
    ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd23c';
    for (let i = 0; i < 9; i++) { ctx.fillRect(mx(-1250 + i * 95) - 1.5, my(-620) - 1.5, 3, 3); }
    for (const c of S.cabins) { ctx.fillStyle = '#fff'; ctx.fillRect(mx(c.x) - 2.5, my(c.y) - 2.5, 5, 5); }
    for (const f of S.fires) {
      ctx.fillStyle = f.dead ? '#8a8a8a' : (Math.floor(S.time * 3) % 2 ? '#ff5a2a' : '#ffb347');
      ctx.beginPath(); ctx.arc(mx(f.x), my(f.y), f.dead ? 3.5 : 6, 0, 7); ctx.fill();
    }
    const P = S.plane;
    ctx.save(); ctx.translate(mx(P.x), my(P.y)); ctx.rotate(P.hdg * D2R);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0a2a3a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore(); ctx.restore();
    ctx.fillStyle = '#cfeaf2'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('LAKEFIRE CHART', x + 12, y + 20);
  }

  button(S, x, y, w, h, label, action, primary = false) {
    const { ctx } = this;
    const hover = S.mouse.x >= x && S.mouse.x <= x + w && S.mouse.y >= y && S.mouse.y <= y + h;
    ctx.fillStyle = primary ? (hover ? '#ff8a4c' : '#e4572e') : (hover ? 'rgba(38,84,104,.95)' : 'rgba(14,42,58,.9)');
    ctx.strokeStyle = primary ? '#ffd9b0' : 'rgba(150,220,240,.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 13); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 19px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h / 2 + 7);
    S.buttons.push({ x, y, w, h, action });
  }

  drawTitle(S) {
    const { ctx, W, H } = this;
    const g = ctx.createLinearGradient(0, 0, W * 0.72, 0);
    g.addColorStop(0, 'rgba(5,24,36,.88)'); g.addColorStop(1, 'rgba(5,24,36,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd23c'; ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillText('✈  LAKEFIRE PATROL', 56, 84);
    ctx.fillStyle = '#fff'; ctx.font = '900 76px system-ui, sans-serif';
    ctx.fillText('BUCKETLINE', 52, 158);
    ctx.font = '600 21px system-ui, sans-serif'; ctx.fillStyle = '#cfeaf2';
    ctx.fillText('Fly the water-bomber seaplane: skim the lake to fill', 56, 198);
    ctx.fillText('the belly tank, soak the forest fires, splash down safe.', 56, 226);
    ctx.font = '600 17px system-ui, sans-serif'; ctx.fillStyle = '#9fc6d4';
    const lines = [
      'W / S or wheel — throttle        ↑ ↓ — pitch (or hold mouse)',
      'A / D or ← → — bank & turn     F (hold, low over lake) — scoop',
      'SPACE / click — drop water     P pause · H help · M mute',
      'Stall below 55 kt. Hard splashes bend the hull.',
      'Refuel & repair floating by the dock. Cabins must survive!',
    ];
    lines.forEach((l, i) => ctx.fillText(l, 56, 272 + i * 27));
    S.levels.forEach((L, i) => {
      this.button(S, 56, 428 + i * 62, 430, 50,
        `${L.name}  ·  ${L.fires.length} fires${S.cleared[i] ? '  ★ cleared' : ''}`,
        () => S.startLevel(i), i === S.levelIdx);
    });
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffe9a8'; ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText(`Best score ${S.best} · click a patrol or press 1–3`, 56, 428 + 3 * 62 + 16);
  }

  drawPause(S) {
    const { ctx, W, H } = this;
    ctx.fillStyle = 'rgba(4,18,28,.62)'; ctx.fillRect(0, 0, W, H);
    this.panel(W / 2 - 320, H / 2 - 250, 640, 500, 20);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23c'; ctx.font = '900 42px system-ui, sans-serif';
    ctx.fillText(S.mode === 'help' ? 'PILOT HANDBOOK' : 'PAUSED', W / 2, H / 2 - 188);
    ctx.fillStyle = '#eaf7fb'; ctx.font = '600 19px system-ui, sans-serif';
    const lines = [
      'Take off: full throttle (W), ease ↑ past 62 kt.',
      'Scoop: skim the lake at 50–90 kt, hold F — tank fills, spray flies.',
      'Drop: SPACE over the orange ring; lead the fire, mind the wind.',
      'Land: gentle, wings level, under 85 kt on the buoy lane.',
      'Watch ALT / SPD / HDG, tank, fuel and hull on the panel.',
      'Below 55 kt you stall: nose down, power up. Trees and hills bite.',
      'Floating by the dock refuels and patches the hull.',
      'Mouse: hold and move to steer, wheel = throttle, click = drop.',
    ];
    lines.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 - 132 + i * 34));
    this.button(S, W / 2 - 150, H / 2 + 158, 300, 54, '▶  RESUME  (P)', () => S.resume(), true);
  }

  drawEnd(S) {
    const { ctx, W, H } = this, win = S.mode === 'win';
    ctx.fillStyle = win ? 'rgba(6,34,30,.55)' : 'rgba(40,10,6,.58)'; ctx.fillRect(0, 0, W, H);
    this.panel(W / 2 - 330, H / 2 - 262, 660, 524, 22);
    ctx.textAlign = 'center';
    ctx.font = '64px system-ui, sans-serif';
    ctx.fillText(win ? '🏆' : '💥', W / 2, H / 2 - 168);
    ctx.fillStyle = win ? '#9fe870' : '#ff8a7a'; ctx.font = '900 46px system-ui, sans-serif';
    ctx.fillText(win ? 'FIRES OUT — SPLASHDOWN!' : S.loseReason || 'DOWN IN THE LAKE', W / 2, H / 2 - 112);
    ctx.fillStyle = '#eaf7fb'; ctx.font = '600 20px system-ui, sans-serif';
    const rows = [
      `Fires extinguished   ${S.stats.firesOut} / ${S.fires.length}`,
      `Water dropped        ${S.stats.drops} loads · ${S.stats.hits} on target`,
      `Cabins standing      ${S.cabins.filter(c => !c.burned).length} / ${S.cabins.length}`,
      `Flight time          ${Math.floor(S.elapsed / 60)}:${String(Math.floor(S.elapsed % 60)).padStart(2, '0')}`,
      `Hull / fuel left     ${Math.round(S.hull)}% / ${Math.round(S.fuel)}%`,
    ];
    rows.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 - 56 + i * 34));
    if (win) {
      ctx.font = '40px system-ui, sans-serif'; ctx.fillStyle = '#ffd23c';
      ctx.fillText('★'.repeat(S.stars) + '☆'.repeat(3 - S.stars), W / 2, H / 2 + 142);
    }
    ctx.fillStyle = '#ffe27a'; ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText(`SCORE ${S.score}${S.score >= S.best && S.score > 0 ? '  ·  NEW BEST!' : ''}`, W / 2, H / 2 + 188);
    if (win && S.levelIdx < 2)
      this.button(S, W / 2 - 320, H / 2 + 206, 300, 54, 'NEXT PATROL ▶', () => S.startLevel(S.levelIdx + 1), true);
    this.button(S, win && S.levelIdx < 2 ? W / 2 + 20 : W / 2 - 310, H / 2 + 206, 290, 54,
      win ? '↻ FLY AGAIN' : '↻ TRY AGAIN', () => S.startLevel(S.levelIdx), !(win && S.levelIdx < 2));
    this.button(S, W / 2 - 140, H / 2 + 268 - 54, 280, 0.1, '', () => {}); // spacer guard (zero-height, unclickable)
    S.buttons.pop();
    ctx.fillStyle = '#9fc6d4'; ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('Enter = again · Esc = patrol select', W / 2, H / 2 - 232);
  }
}
