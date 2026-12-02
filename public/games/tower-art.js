// Sallanan Kule — ev çizimleri. Hepsi gövdenin merkezine göre (0,0) yerel koordinatta çizer,
// böylece oyunda gövdenin konumu ve açısıyla dönüştürülüp aynen kullanılabilir.

export const PALETTE = {
  walls: ['#f3e3c3', '#f6d6c2', '#dfe9ef', '#e4efd9', '#f2e7d9', '#ead7e6'],
  stone: '#cfc6b4',
  wood: '#b07a45',
  woodDark: '#7a4f28',
  glass: '#9fd6f2',
  glassNight: '#ffd88a',
};

function rr(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

// Gövde biçimleri (fizik gövdesiyle aynı köşeler)
export function outline(shape, w, h) {
  if (shape === 'inverted') {
    return [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w * 0.22, y: h / 2 }, { x: -w * 0.22, y: h / 2 }];
  }
  return [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }];
}

// ---------- İnsanlar ----------
const SKINS = ['#f1c9a5', '#e0ac85', '#c68863', '#8d5a3b', '#f6d9bf'];
const SHIRTS = ['#e85d5d', '#3d8bd9', '#f2b33d', '#4caf6e', '#9b6bd6', '#e8783a', '#2fb5a8', '#d9d9d9', '#465a7a'];
const PANTS = ['#2f3b55', '#4a3a2c', '#5a5a64', '#1f2a3a', '#6b4b2e'];
const HAIRS = ['#2b1d14', '#5a3a22', '#a8742f', '#d9b25a', '#1a1a1a', '#8c8c8c'];

/** Tohuma bağlı, her seferinde aynı sonucu veren sözde rastgele sayı (0..1) */
export function rnd(seed, i = 0) {
  let x = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35);
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; x = Math.imul(x, 0x297a2d39); x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

export function makePerson(seed) {
  const pk = (arr, i) => arr[Math.floor(rnd(seed, i) * arr.length)];
  return { skin: pk(SKINS, 1), shirt: pk(SHIRTS, 2), pants: pk(PANTS, 3), hair: pk(HAIRS, 4), long: rnd(seed, 5) < 0.4 };
}

/**
 * Ayakta duran/yürüyen insan. (x, feetY) ayak tabanı, H boy (px).
 * p = { skin, shirt, pants, hair, long, phase (yürüme), facing (-1/1), panic, wave, jump }
 */
export function drawPerson(c, x, feetY, H, p) {
  const sw = Math.sin(p.phase || 0);
  const lift = p.jump ? -Math.abs(Math.sin(p.jump * Math.PI)) * H * 0.35 : 0;
  const y = feetY + lift;
  const headR = H * 0.12, bodyH = H * 0.36, legH = H * 0.4, bw = H * 0.26;
  const hip = y - legH, shoulder = hip - bodyH;
  c.save();
  c.lineCap = 'round';
  // Bacaklar
  c.strokeStyle = p.pants; c.lineWidth = H * 0.09;
  c.beginPath(); c.moveTo(x - bw * 0.18, hip); c.lineTo(x - bw * 0.18 + sw * H * 0.1, y); c.stroke();
  c.beginPath(); c.moveTo(x + bw * 0.18, hip); c.lineTo(x + bw * 0.18 - sw * H * 0.1, y); c.stroke();
  // Kollar
  c.strokeStyle = p.shirt; c.lineWidth = H * 0.075;
  const armY = shoulder + H * 0.04;
  if (p.panic || p.wave) {
    const wv = p.wave ? Math.sin((p.t || 0) * 10) * H * 0.08 : 0;
    c.beginPath(); c.moveTo(x - bw * 0.45, armY); c.lineTo(x - bw * 0.85 - wv, armY - H * 0.28); c.stroke();
    if (p.panic) { c.beginPath(); c.moveTo(x + bw * 0.45, armY); c.lineTo(x + bw * 0.85, armY - H * 0.28); c.stroke(); }
    else { c.beginPath(); c.moveTo(x + bw * 0.45, armY); c.lineTo(x + bw * 0.55, armY + H * 0.26); c.stroke(); }
  } else {
    c.beginPath(); c.moveTo(x - bw * 0.45, armY); c.lineTo(x - bw * 0.5 - sw * H * 0.08, armY + H * 0.26); c.stroke();
    c.beginPath(); c.moveTo(x + bw * 0.45, armY); c.lineTo(x + bw * 0.5 + sw * H * 0.08, armY + H * 0.26); c.stroke();
  }
  // Gövde
  c.fillStyle = p.shirt;
  rr(c, x - bw / 2, shoulder, bw, bodyH + H * 0.03, bw * 0.3); c.fill();
  // Baş ve saç
  const hy = shoulder - headR * 0.95;
  if (p.long) { c.fillStyle = p.hair; rr(c, x - headR * 1.05, hy - headR * 0.6, headR * 2.1, headR * 2.1, headR); c.fill(); }
  c.fillStyle = p.skin;
  c.beginPath(); c.arc(x, hy, headR, 0, Math.PI * 2); c.fill();
  c.fillStyle = p.hair;
  c.beginPath(); c.arc(x, hy - headR * 0.15, headR * 1.02, Math.PI * 1.05, Math.PI * 1.95); c.fill();
  // Göz (yön)
  c.fillStyle = '#222';
  const f = p.facing || 1;
  c.fillRect(x + f * headR * 0.35 - 1, hy - 1, 2, 2);
  if (p.panic) { c.fillRect(x - f * headR * 0.1 - 1, hy - 1, 2, 2); c.beginPath(); c.arc(x + f * headR * 0.1, hy + headR * 0.5, headR * 0.25, 0, Math.PI * 2); c.fill(); }
  c.restore();
}

/** Pencere arkasında görünen sakin (baş ve omuzlar) */
function windowPerson(c, cx, cy, ww, wh, p, night, t = 0) {
  const ph = p.ph || 0;
  // Ara sıra pencereden uzaklaşır
  if (Math.sin(t * 0.21 + ph) > 0.86) return;
  c.save();
  c.beginPath(); c.rect(cx - ww / 2, cy - wh / 2, ww, wh); c.clip();
  const px = cx + ((p.dx || 0) * 0.18 + 0.14 * Math.sin(t * 0.6 + ph)) * ww;
  const headR = Math.min(ww * 0.22, wh * 0.17);
  const shY = cy + wh * 0.18 + Math.sin(t * 1.7 + ph) * 0.8;
  // Ara sıra el sallar
  if (Math.sin(t * 0.45 + ph * 2) > 0.9) {
    c.strokeStyle = night ? 'rgba(60,35,25,.85)' : p.skin; c.lineWidth = Math.max(2, ww * 0.1); c.lineCap = 'round';
    const wv = Math.sin(t * 12) * ww * 0.08;
    c.beginPath(); c.moveTo(px + ww * 0.25, shY + 2); c.lineTo(px + ww * 0.36 + wv, shY - headR * 2.2); c.stroke();
  }
  c.fillStyle = night ? 'rgba(60,35,25,.85)' : p.shirt;
  rr(c, px - ww * 0.36, shY, ww * 0.72, wh, ww * 0.2); c.fill();
  c.fillStyle = night ? 'rgba(60,35,25,.85)' : p.skin;
  c.beginPath(); c.arc(px, shY - headR * 0.9, headR, 0, Math.PI * 2); c.fill();
  if (!night) {
    c.fillStyle = p.hair;
    c.beginPath(); c.arc(px, shY - headR * 1.05, headR * 1.03, Math.PI * 1.05, Math.PI * 1.95); c.fill();
  }
  c.restore();
}

function polyPath(c, pts) {
  c.beginPath();
  c.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
  c.closePath();
}

function windowAt(c, cx, cy, ww, wh, accent, opts = {}) {
  // Panjurlar
  if (!opts.noShutters) {
    c.fillStyle = accent;
    rr(c, cx - ww / 2 - ww * 0.42, cy - wh / 2, ww * 0.38, wh, 2); c.fill();
    rr(c, cx + ww / 2 + ww * 0.04, cy - wh / 2, ww * 0.38, wh, 2); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 1;
    for (const sx of [cx - ww / 2 - ww * 0.42, cx + ww / 2 + ww * 0.04]) {
      for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(sx + 2, cy - wh / 2 + (wh * k) / 4); c.lineTo(sx + ww * 0.38 - 2, cy - wh / 2 + (wh * k) / 4); c.stroke(); }
    }
  }
  // Çerçeve + cam
  c.fillStyle = '#fbf7ef';
  rr(c, cx - ww / 2 - 3, cy - wh / 2 - 3, ww + 6, wh + 6, 3); c.fill();
  const g = c.createLinearGradient(0, cy - wh / 2, 0, cy + wh / 2);
  g.addColorStop(0, opts.night ? PALETTE.glassNight : '#cdeefc');
  g.addColorStop(1, opts.night ? '#f0a84a' : PALETTE.glass);
  c.fillStyle = g;
  if (opts.arched) {
    c.beginPath();
    c.moveTo(cx - ww / 2, cy + wh / 2);
    c.lineTo(cx - ww / 2, cy - wh / 2 + ww / 2);
    c.arc(cx, cy - wh / 2 + ww / 2, ww / 2, Math.PI, 0);
    c.lineTo(cx + ww / 2, cy + wh / 2);
    c.closePath(); c.fill();
  } else {
    c.fillRect(cx - ww / 2, cy - wh / 2, ww, wh);
  }
  if (opts.person) windowPerson(c, cx, cy, ww, wh, opts.person, opts.night, opts.t);
  c.strokeStyle = '#fbf7ef'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(cx, cy - wh / 2); c.lineTo(cx, cy + wh / 2); c.moveTo(cx - ww / 2, cy); c.lineTo(cx + ww / 2, cy); c.stroke();
  // Pencere altı
  c.fillStyle = shade(accent, -0.35);
  c.fillRect(cx - ww / 2 - 5, cy + wh / 2 + 2, ww + 10, 4);
}

/**
 * Ev bloğu çizer.
 * s = { kind: 'door'|'balcony'|'windows'|'narrow'|'duplex', wall, accent, shape: 'rect'|'inverted', ice, bomb, night, seed, t, wave, panic }
 */
export function drawHouse(c, w, h, s) {
  const pts = outline(s.shape || 'rect', w, h);
  const top = -h / 2, bot = h / 2;
  c.save();
  polyPath(c, pts);
  c.save();
  c.clip();

  // Duvar
  const wall = s.wall || PALETTE.walls[0];
  const g = c.createLinearGradient(0, top, 0, bot);
  g.addColorStop(0, shade(wall, 0.12));
  g.addColorStop(1, shade(wall, -0.08));
  c.fillStyle = g;
  c.fillRect(-w / 2, top, w, h);

  // İnce sıva/tuğla dokusu
  c.strokeStyle = 'rgba(0,0,0,.045)'; c.lineWidth = 1;
  for (let y = top + 14; y < bot; y += 10) { c.beginPath(); c.moveTo(-w / 2, y); c.lineTo(w / 2, y); c.stroke(); }

  // Saçak (üstte, oyuncu rengi) + dişli korniş
  const eave = Math.max(9, Math.min(h * 0.15, 13));
  c.fillStyle = s.accent;
  c.fillRect(-w / 2, top, w, eave);
  c.fillStyle = shade(s.accent, -0.3);
  c.fillRect(-w / 2, top + eave, w, 3);
  c.fillStyle = 'rgba(255,255,255,.35)';
  c.fillRect(-w / 2, top, w, 2.5);
  c.fillStyle = shade(s.accent, -0.2);
  for (let x = -w / 2 + 6; x < w / 2 - 4; x += 12) c.fillRect(x, top + eave + 3, 6, 4);

  // Kaide şeridi (altta taş)
  const plinth = Math.max(6, Math.min(h * 0.09, 8));
  c.fillStyle = PALETTE.stone;
  c.fillRect(-w / 2, bot - plinth, w, plinth);
  c.strokeStyle = 'rgba(0,0,0,.12)';
  for (let x = -w / 2 + 18; x < w / 2; x += 22) { c.beginPath(); c.moveTo(x, bot - plinth); c.lineTo(x, bot); c.stroke(); }

  // İçerik alanı
  const innerTop = top + eave + 7, innerBot = bot - plinth - 4;
  const ih = innerBot - innerTop, cy = innerTop + ih / 2;
  const kind = s.kind || 'windows';
  const seed = s.seed || 0;
  const t = s.t || 0;
  let wi = 0;
  // Her pencerenin arkasında ~%40 olasılıkla bir sakin
  const resident = () => {
    const i = wi++;
    if (s.residents === false || rnd(seed, 50 + i) > 0.4) return null;
    return { ...makePerson(seed * 31 + i), dx: rnd(seed, 80 + i) * 2 - 1, ph: rnd(seed, 160 + i) * 6.283 };
  };

  if (kind === 'duplex') {
    // İki katlı ev: katlar arası silme + iki kata uzanan merdiven penceresi
    const mid = (innerTop + innerBot) / 2;
    c.fillStyle = PALETTE.stone;
    c.fillRect(-w / 2, mid - 3, w, 6);
    c.fillStyle = shade(s.accent, -0.15);
    c.fillRect(-w / 2, mid - 6, w, 3);
    stairWindow(c, w / 2 - 30, innerTop + 1, innerBot + 2, s, resident(), t);
    const upperKind = rnd(seed, 7) < 0.5 ? 'balcony' : 'windows';
    const lowerKind = rnd(seed, 8) < 0.5 ? 'door' : 'windows';
    drawStory(c, s, innerTop, mid - 7, upperKind, resident, -26, w - 84, t, seed, 1);
    drawStory(c, s, mid + 6, innerBot, lowerKind, resident, -26, w - 84, t, seed, 2);
  } else {
    drawStory(c, s, innerTop, innerBot, kind, resident, 0, s.shape === 'inverted' ? w * 0.5 : w - 20, t, seed, 0);
  }

  // Buzlu ev: buz kaplaması + saçaktan sarkan buz sarkıtları
  if (s.ice) {
    c.fillStyle = 'rgba(190,235,255,.55)';
    c.fillRect(-w / 2, top, w, h);
    c.fillStyle = 'rgba(255,255,255,.9)';
    c.fillRect(-w / 2, top, w, eave * 0.7);
    c.fillStyle = 'rgba(225,247,255,.95)';
    for (let x = -w / 2 + 6; x < w / 2 - 4; x += 13) {
      const L = 8 + ((x * 7919) % 9 + 9) % 9;
      c.beginPath(); c.moveTo(x, top + eave); c.lineTo(x + 7, top + eave); c.lineTo(x + 3.5, top + eave + L); c.closePath(); c.fill();
    }
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-w * 0.3, cy - 8); c.lineTo(-w * 0.18, cy + 6); c.moveTo(w * 0.15, cy - 10); c.lineTo(w * 0.27, cy); c.stroke();
  }

  // Bombalı ev: kızgın tuğla rengi + ortada fitilli dinamit demeti
  if (s.bomb) {
    c.fillStyle = 'rgba(60,20,20,.55)';
    c.fillRect(-w / 2, top, w, h);
    drawDynamite(c, 0, cy + 2, Math.min(ih * 0.9, 44), s.t || 0);
  }
  c.restore();

  // Dış hat
  polyPath(c, pts);
  c.lineWidth = 3;
  c.strokeStyle = s.ice ? '#86cdee' : 'rgba(40,30,25,.55)';
  c.stroke();
  c.restore();
}

/** Bir katın pencere/kapı/balkon düzeni. x0: yatay kaydırma, usable: kullanılabilir genişlik */
function drawStory(c, s, innerTop, innerBot, kind, resident, x0, usable, t, seed, story) {
  const ih = innerBot - innerTop, cy = innerTop + ih / 2;
  const ww = Math.min(26, ih * 0.5), wh = Math.min(ih * 0.72, 34);
  const slot = ww * 1.9 + 14;
  let n = Math.max(1, Math.floor(usable / slot));

  if (kind === 'door' && n >= 2) {
    // Ortada kemerli kapı, yanlarda pencereler
    const dw = Math.min(30, ih * 0.55), dh = ih * 0.92;
    c.fillStyle = shade(PALETTE.wood, -0.1);
    c.beginPath();
    c.moveTo(x0 - dw / 2, innerBot + 4);
    c.lineTo(x0 - dw / 2, innerBot + 4 - dh + dw / 2);
    c.arc(x0, innerBot + 4 - dh + dw / 2, dw / 2, Math.PI, 0);
    c.lineTo(x0 + dw / 2, innerBot + 4);
    c.closePath(); c.fill();
    c.strokeStyle = PALETTE.woodDark; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#f2d36b';
    c.beginPath(); c.arc(x0 + dw * 0.25, innerBot + 4 - dh * 0.42, 2.2, 0, Math.PI * 2); c.fill();
    const side = Math.floor((n - 1) / 2);
    for (let i = 1; i <= Math.max(1, side); i++) {
      windowAt(c, x0 - dw / 2 - i * slot + slot / 2 - 4, cy, ww, wh, s.accent, { night: s.night, person: resident(), t });
      windowAt(c, x0 + dw / 2 + i * slot - slot / 2 + 4, cy, ww, wh, s.accent, { night: s.night, person: resident(), t });
    }
    return;
  }
  if (kind === 'narrow') n = Math.min(n, 2);
  const total = n * slot;
  for (let i = 0; i < n; i++) {
    const x = x0 - total / 2 + slot / 2 + i * slot;
    windowAt(c, x, cy, ww, wh, s.accent, { night: s.night, arched: kind === 'narrow', person: resident(), t });
  }
  if (kind === 'balcony') {
    // Ortadaki pencerelerin önünde ferforje balkon
    const bw = Math.min(total * 0.6, slot * 2.2);
    const by = cy + wh / 2 + 4;
    c.fillStyle = shade(PALETTE.stone, -0.1);
    c.fillRect(x0 - bw / 2 - 6, by, bw + 12, 5);
    // Balkonda bir ya da iki sakin: yavaşça gezinir, ara sıra el sallar (korkuluğun arkasında)
    const nb = s.residents === false ? 0 : 1 + Math.floor(rnd(seed, 99 + story) * 2);
    const H = Math.min((innerBot - innerTop + 20) * 0.85, 46);
    for (let k = 0; k < nb; k++) {
      const ph = rnd(seed, 140 + k + story * 5) * 6.283;
      const base = x0 - bw / 2 + 14 + rnd(seed, 120 + k + story * 5) * (bw - 28);
      const range = Math.min(18, bw * 0.2);
      const px = clampN(base + Math.sin(t * 0.35 + ph) * range, x0 - bw / 2 + 8, x0 + bw / 2 - 8);
      const vel = Math.cos(t * 0.35 + ph);
      drawPerson(c, px, by, H, {
        ...makePerson(seed * 7 + k + story * 13), facing: vel >= 0 ? 1 : -1,
        phase: Math.abs(vel) > 0.35 ? t * 6 + ph : 0,
        wave: !!s.wave || Math.sin(t * 0.5 + ph * 3) > 0.93, panic: !!s.panic, t,
      });
    }
    c.strokeStyle = '#3b3b45'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x0 - bw / 2 - 4, by - 12); c.lineTo(x0 + bw / 2 + 4, by - 12); c.stroke();
    for (let x = x0 - bw / 2 - 2; x <= x0 + bw / 2 + 2; x += 7) { c.beginPath(); c.moveTo(x, by - 12); c.lineTo(x, by); c.stroke(); }
    // Saksı çiçekleri
    for (const fx of [x0 - bw / 2 + 6, x0 + bw / 2 - 6]) {
      c.fillStyle = '#b5532f'; c.fillRect(fx - 5, by - 7, 10, 7);
      c.fillStyle = '#4d9c3c'; c.beginPath(); c.arc(fx, by - 10, 6, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ff6b8a'; c.beginPath(); c.arc(fx - 2, by - 12, 2.2, 0, Math.PI * 2); c.arc(fx + 3, by - 10, 2, 0, Math.PI * 2); c.fill();
    }
  }
}

/** Dubleksin iki kata uzanan merdiven penceresi; içinde merdiven ve inip çıkan bir sakin */
function stairWindow(c, x, y1, y2, s, person, t) {
  const w = 30;
  const top = y1 + w / 2;
  c.fillStyle = '#fbf7ef';
  c.beginPath();
  c.moveTo(x - w / 2 - 3, y2); c.lineTo(x - w / 2 - 3, top); c.arc(x, top, w / 2 + 3, Math.PI, 0); c.lineTo(x + w / 2 + 3, y2); c.closePath(); c.fill();
  const g = c.createLinearGradient(0, y1, 0, y2);
  g.addColorStop(0, s.night ? PALETTE.glassNight : '#cdeefc');
  g.addColorStop(1, s.night ? '#f0a84a' : PALETTE.glass);
  c.fillStyle = g;
  c.save();
  c.beginPath();
  c.moveTo(x - w / 2, y2 - 3); c.lineTo(x - w / 2, top); c.arc(x, top, w / 2, Math.PI, 0); c.lineTo(x + w / 2, y2 - 3); c.closePath();
  c.fill();
  c.clip();
  // Merdiven basamakları (çapraz)
  c.strokeStyle = 'rgba(120,85,50,.55)'; c.lineWidth = 2;
  const steps = 7;
  for (let i = 0; i <= steps; i++) {
    const yy = y2 - 6 - (i * (y2 - y1 - 14)) / steps;
    const xx = x - w / 2 + (i * w) / steps;
    c.beginPath(); c.moveTo(xx - 4, yy); c.lineTo(xx + 5, yy); c.lineTo(xx + 5, yy - (y2 - y1 - 14) / steps); c.stroke();
  }
  // Merdivende inip çıkan sakin
  if (person) {
    const f = (Math.sin(t * 0.5 + (person.ph || 0)) + 1) / 2;
    const px = x - w / 2 + 6 + f * (w - 12);
    const fy = y2 - 6 - f * (y2 - y1 - 20);
    drawPerson(c, px, fy, 30, { ...person, facing: Math.cos(t * 0.5 + (person.ph || 0)) >= 0 ? 1 : -1, phase: t * 5, t });
  }
  c.restore();
  c.strokeStyle = '#fbf7ef'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(x, y1); c.lineTo(x, y2 - 3); c.stroke();
}

function clampN(v, a, b) { return Math.max(a, Math.min(b, v)); }

function drawDynamite(c, x, y, size, t) {
  const sw = size * 0.28, sh = size * 0.9;
  for (let i = -1; i <= 1; i++) {
    c.fillStyle = '#d63a2f';
    rr(c, x + i * sw - sw / 2, y - sh / 2, sw - 2, sh, 3); c.fill();
    c.fillStyle = 'rgba(255,255,255,.25)';
    c.fillRect(x + i * sw - sw / 2 + 2, y - sh / 2 + 2, 2, sh - 4);
  }
  c.fillStyle = '#2b2b2b';
  c.fillRect(x - sw * 1.55, y - 3, sw * 3.1, 6);
  // Fitil ve kıvılcım
  c.strokeStyle = '#3a3a3a'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(x, y - sh / 2); c.quadraticCurveTo(x + 8, y - sh / 2 - 10, x + 14, y - sh / 2 - 6); c.stroke();
  const fl = 1 + 0.3 * Math.sin(t * 30);
  c.fillStyle = '#ffd23f';
  c.beginPath(); c.arc(x + 14, y - sh / 2 - 6, 4 * fl, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#ff7a1a';
  c.beginPath(); c.arc(x + 14, y - sh / 2 - 6, 2.2 * fl, 0, Math.PI * 2); c.fill();
}

/**
 * Roma şehir kapısı biçimli dar "Kemer" parçası: iki ayak, üstte kemerle birleşir.
 * Fizik gövdesi: iki ayak + üst kiriş (bileşik gövde). Üstü düz, üzerine ev konabilir.
 */
export function archParts(w, h) {
  const leg = w * 0.28, lintel = h * 0.34;
  return {
    legs: [
      { x: -w / 2 + leg / 2, y: lintel / 2, w: leg, h: h - lintel },
      { x: w / 2 - leg / 2, y: lintel / 2, w: leg, h: h - lintel },
    ],
    lintel: { x: 0, y: -h / 2 + lintel / 2, w, h: lintel },
  };
}

export function drawArch(c, w, h, s) {
  const leg = w * 0.28, lintel = h * 0.34;
  const top = -h / 2, bot = h / 2;
  const openW = w - leg * 2;
  const springY = top + lintel + openW / 2 * 0.1;
  c.save();
  // Taş kütle (kemer boşluğu oyulmuş)
  c.beginPath();
  c.moveTo(-w / 2, bot);
  c.lineTo(-w / 2, top);
  c.lineTo(w / 2, top);
  c.lineTo(w / 2, bot);
  c.lineTo(w / 2 - leg, bot);
  c.lineTo(w / 2 - leg, springY + openW / 2);
  c.arc(0, springY + openW / 2, openW / 2, 0, Math.PI, true);
  c.lineTo(-w / 2 + leg, bot);
  c.closePath();
  c.save();
  c.clip();
  const g = c.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, '#d9cdb4'); g.addColorStop(0.5, '#ece2cc'); g.addColorStop(1, '#c9bc9f');
  c.fillStyle = g;
  c.fillRect(-w / 2, top, w, h);
  // Taş sıraları
  c.strokeStyle = 'rgba(90,70,40,.28)'; c.lineWidth = 1.5;
  for (let y = top + 16, row = 0; y < bot; y += 16, row++) {
    c.beginPath(); c.moveTo(-w / 2, y); c.lineTo(w / 2, y); c.stroke();
    for (let x = -w / 2 + (row % 2 ? 10 : 22); x < w / 2; x += 24) { c.beginPath(); c.moveTo(x, y - 16); c.lineTo(x, y); c.stroke(); }
  }
  // Kemer taşları (voussoir) ve kilit taşı oyuncu renginde
  const R = openW / 2, cy = springY + openW / 2;
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    c.strokeStyle = 'rgba(90,70,40,.4)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(Math.cos(a) * R, cy + Math.sin(a) * R); c.lineTo(Math.cos(a) * (R + 14), cy + Math.sin(a) * (R + 14)); c.stroke();
  }
  c.fillStyle = s.accent;
  c.beginPath();
  c.moveTo(-7, cy - R - 16); c.lineTo(7, cy - R - 16); c.lineTo(5, cy - R + 1); c.lineTo(-5, cy - R + 1); c.closePath(); c.fill();
  // Üst saçak bandı (oyuncu rengi)
  c.fillStyle = s.accent;
  c.fillRect(-w / 2, top, w, Math.max(8, h * 0.08));
  c.restore();
  // Dış hat
  c.lineWidth = 3; c.strokeStyle = 'rgba(70,55,35,.6)';
  c.stroke();
  c.restore();
}

/** Ahşap kalas (yerel merkezli, yatay). */
export function drawPlank(c, len, thick) {
  const g = c.createLinearGradient(0, -thick / 2, 0, thick / 2);
  g.addColorStop(0, '#c98d52'); g.addColorStop(1, '#9a6534');
  c.fillStyle = g;
  rr(c, -len / 2, -thick / 2, len, thick, 3); c.fill();
  c.strokeStyle = 'rgba(80,45,15,.35)'; c.lineWidth = 1;
  for (let k = 1; k < 3; k++) {
    c.beginPath();
    c.moveTo(-len / 2 + 4, -thick / 2 + (thick * k) / 3);
    c.bezierCurveTo(-len / 6, -thick / 2 + (thick * k) / 3 - 2, len / 6, -thick / 2 + (thick * k) / 3 + 2, len / 2 - 4, -thick / 2 + (thick * k) / 3);
    c.stroke();
  }
  c.strokeStyle = 'rgba(70,40,15,.7)'; c.lineWidth = 2;
  rr(c, -len / 2, -thick / 2, len, thick, 3); c.stroke();
  c.fillStyle = '#4a4a52';
  for (const nx of [-len / 2 + 8, len / 2 - 8]) { c.beginPath(); c.arc(nx, 0, 2.2, 0, Math.PI * 2); c.fill(); }
}

/** İki nokta arasında kalas (çapraz payanda için). */
export function drawPlankBetween(c, x1, y1, x2, y2, thick) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  c.save();
  c.translate((x1 + x2) / 2, (y1 + y2) / 2);
  c.rotate(Math.atan2(y2 - y1, x2 - x1));
  drawPlank(c, len, thick);
  c.restore();
}
