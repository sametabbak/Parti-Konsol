// Sallanan Kule — sıra tabanlı, fizikli kule yapma oyunu.
// Sırası gelen oyuncunun bloğu vinçte sallanır; telefonundaki BIRAK düğmesiyle bırakır.
// Kuleyi yıkan –1 puan alır ve tur biter. Kusursuz yerleştirme +3 puan ve gizli bir güç kartı kazandırır.
// Güç kartları başkasının sırasında, onun evine oynanır.
// İlk 16 kat kaide genişliğinde; sonra her kat daralır. 12 katta bir oyun kalas desteği atar:
// alttaki katlar sabitlenir, tepedeki evin hizasında düz bir kalas zemin oluşur.

import { drawHouse, drawArch, drawPlank, drawPlankBetween, outline, archParts, PALETTE } from './tower-art.js';

const VW = 1600, VH = 900;                 // görünen dünya alanı
const BASE = { x: 800, y: 820, w: 440, h: 60 };
const BASE_TOP = BASE.y - BASE.h / 2;      // 790
const ROPE = 230;
const CRANE_GAP = 430;                     // kule tepesi ile vinç makarası arası
const ROUNDS = 5;
const AIM_TIME = 12;                       // sn; süre dolunca blok kendiliğinden düşer
const MAX_CARDS = 2;
const PERFECT_PX = 8;
const STEP = 1000 / 60;
const CONST_FLOORS = 16;                   // bu kata kadar ev genişliği = kaide genişliği
const SHRINK = 0.93;                       // sonraki her katta genişlik çarpanı
const MIN_W = 190;                         // en dar ev
const SUPPORT_EVERY = 12;                  // kaç katta bir kalas desteği

export const CARDS = {
  wind: { icon: '💨', name: 'Rüzgâr', desc: 'Vinç çılgınca sallanır, düşerken rüzgâr eser' },
  bomb: { icon: '💣', name: 'Bomba', desc: 'Ev kuleye değince patlar, kule sarsılır' },
  odd: { icon: '🔻', name: 'Ters Ev', desc: 'Ev altı dar, üstü geniş bir biçime döner' },
  ice: { icon: '🧊', name: 'Buz', desc: 'Ev buz gibi kaygan olur' },
  arch: { icon: '🏛️', name: 'Kemer', desc: 'Ev, iki dar ayaklı Roma kapısına döner' },
};
const CARD_TYPES = Object.keys(CARDS);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function loadMatter() {
  if (window.Matter) return Promise.resolve(window.Matter);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = '/vendor/matter.min.js';
    s.onload = () => res(window.Matter);
    s.onerror = rej;
    document.head.appendChild(s);
  });
}

export default class Tower {
  constructor(api) {
    this.api = api;
    this.canvas = api.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.onResize = () => this.resize();
    this.stopped = false;
  }

  // ---------- Yaşam döngüsü ----------
  async start(players) {
    this.M = await loadMatter();
    if (this.stopped) return;
    addEventListener('resize', this.onResize);
    this.resize();
    this.clouds = Array.from({ length: 40 }, (_, i) => ({ x: rand(-200, VW + 200), y: 650 - i * 160 + rand(-60, 60), r: rand(40, 90) }));
    this.stars = Array.from({ length: 120 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.6, 2) }));
    this.order = players.map((p) => p.id);
    this.restart();
    this.last = performance.now();
    this.acc = 0;
    const loop = (t) => {
      if (this.stopped) return;
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      if (dt > 0) this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  restart() {
    if (!this.M) return;
    this.score = {};
    this.cards = {};
    for (const id of this.order) { this.score[id] = 0; this.cards[id] = [pick(CARD_TYPES)]; }
    this.round = 1;
    this.record = 0;
    this.newRound();
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.onResize);
    clearTimeout(this.abortTimer);
  }

  player(id) { return this.api.players().find((p) => p.id === id); }
  get active() { return this.player(this.activeId); }

  // ---------- Tur / sıra ----------
  newRound() {
    const M = this.M;
    if (!this.engine) {
      this.engine = M.Engine.create({ positionIterations: 10, velocityIterations: 8 });
      this.engine.gravity.y = 1.5;
      M.Events.on(this.engine, 'collisionStart', (e) => this.onCollision(e));
    }
    M.Composite.clear(this.engine.world, false);
    this.base = M.Bodies.rectangle(BASE.x, BASE.y, BASE.w, BASE.h, { isStatic: true, friction: 1, chamfer: { radius: 8 } });
    M.Composite.add(this.engine.world, this.base);
    this.blocks = [];
    this.decks = [];
    this.supports = [];
    this.topY = BASE_TOP;
    this.topRef = { x: BASE.x, y: BASE_TOP };
    this.count = 0;
    this.cam = 0;
    this.pivotX = BASE.x;
    this.particles = [];
    this.floaters = [];
    this.lastDropper = null;
    this.falling = null;
    const n = this.order.length;
    this.activeId = this.order[(this.round - 1) % n];
    this.setState('intro', 1.8);
    this.api.sfx.count();
    this.sendViews();
  }

  setState(s, timer = 0) { this.state = s; this.timer = timer; }

  startTurn(id) {
    this.activeId = id;
    this.spec = this.randomSpec();
    this.effects = { wind: 0, bomb: false, odd: false, ice: false };
    this.cardsPlayed = new Set();
    this.swing = {
      t: rand(0, 10),
      amp: 0.42 + Math.min(0.42, this.count * 0.025),
      w: (Math.PI * 2) / (2.4 - Math.min(0.9, this.count * 0.045)),
    };
    this.setState('aim', AIM_TIME);
    this.lastTick = AIM_TIME;
    this.sendViews();
    const p = this.active;
    if (p) this.api.vibrate(p.id, [40, 60, 40]);
  }

  nextTurn() {
    const n = this.order.length;
    let idx = this.order.indexOf(this.activeId);
    if (idx < 0) idx = (this.lastIdx ?? -1);
    this.lastIdx = (idx + 1) % n;
    this.startTurn(this.order[this.lastIdx]);
  }

  // Kat numarasına göre ev genişliği
  floorWidth(n) {
    return n <= CONST_FLOORS ? BASE.w : Math.max(MIN_W, Math.round(BASE.w * Math.pow(SHRINK, n - CONST_FLOORS)));
  }

  randomSpec() {
    const p = this.active || {};
    const n = this.count + 1;
    const w = this.floorWidth(n);
    const h = pick([72, 78, 84]);
    let kind;
    if (n === 1) kind = 'door';
    else if (w < 260) kind = pick(['narrow', 'windows']);
    else kind = pick(['windows', 'balcony', 'windows', 'door']);
    return { w, h, shape: 'rect', kind, wall: pick(PALETTE.walls), color: p.color || '#9aa4b2', owner: p.id };
  }

  pivot() { return { x: this.pivotX, y: this.topY - CRANE_GAP }; }

  hangPose() {
    const { t, amp, w } = this.swing;
    const th = amp * Math.sin(w * t);
    const dth = amp * w * Math.cos(w * t);
    const pv = this.pivot();
    const L = ROPE + this.spec.h / 2;
    return {
      th, dth,
      x: pv.x + Math.sin(th) * L,
      y: pv.y + Math.cos(th) * L,
      angle: -th * 0.2,
      ropeEnd: { x: pv.x + Math.sin(th) * ROPE, y: pv.y + Math.cos(th) * ROPE },
    };
  }

  // ---------- Girdiler ----------
  onInput(id, data) {
    if (data.type === 'drop' && id === this.activeId && this.state === 'aim') this.drop();
    if (data.type === 'card') this.playCard(id, data.card);
  }

  playCard(id, type) {
    if (this.state !== 'aim' || id === this.activeId || this.cardsPlayed.has(id)) return;
    const hand = this.cards[id] || [];
    const i = hand.indexOf(type);
    if (i < 0) return;
    hand.splice(i, 1);
    this.cardsPlayed.add(id);
    const p = this.player(id);
    const c = CARDS[type];
    if (type === 'wind') {
      this.effects.wind = this.effects.wind ? -this.effects.wind : (Math.random() < 0.5 ? -1 : 1);
      this.swing.amp = Math.min(1.25, this.swing.amp * 1.6);
      this.swing.w *= 1.45;
    } else if (type === 'odd') {
      this.spec.shape = 'inverted';
      this.spec.w = clamp(this.spec.w, 220, 300);
      this.spec.h = Math.max(this.spec.h, 80);
    } else if (type === 'arch') {
      this.spec.shape = 'arch';
      this.spec.w = 140;
      this.spec.h = 150;
    } else if (type === 'ice') {
      this.effects.ice = true;
    } else if (type === 'bomb') {
      this.effects.bomb = true;
    }
    this.timer = Math.max(this.timer, 3);  // sabote edilen oyuncuya tepki süresi
    this.api.sfx.card();
    const pv = this.pivot();
    this.floaters.push({ text: `${p ? p.name : '?'}: ${c.icon} ${c.name}!`, x: pv.x, y: pv.y + 80, color: p ? p.color : '#fff', life: 2.2, size: 44 });
    const a = this.active;
    if (a) this.api.send(a.id, { toast: `${p ? p.name : 'Biri'} sana ${c.icon} ${c.name} oynadı!`, vibrate: [70, 50, 70] });
    this.sendViews();
  }

  drop() {
    const M = this.M;
    const pose = this.hangPose();
    const spec = this.spec;
    const opts = {
      friction: this.effects.ice ? 0.01 : 0.9,
      frictionStatic: this.effects.ice ? 0.02 : 1.4,
      restitution: 0.02,
      density: 0.002,
    };
    let body;
    if (spec.shape === 'arch') {
      // İki ayak + üst kiriş: bileşik gövde, ayakların arası boş
      const ap = archParts(spec.w, spec.h);
      const parts = [...ap.legs, ap.lintel].map((r) => M.Bodies.rectangle(pose.x + r.x, pose.y + r.y, r.w, r.h, opts));
      body = M.Body.create({ parts, ...opts });
    } else if (spec.shape === 'inverted') {
      body = M.Bodies.fromVertices(pose.x, pose.y, [outline('inverted', spec.w, spec.h)], opts);
    } else {
      body = M.Bodies.rectangle(pose.x, pose.y, spec.w, spec.h, { ...opts, chamfer: { radius: 4 } });
    }
    // Çizim merkezi ile kütle merkezi farkı (Ters Ev ve Kemer'de sıfır değil)
    const off = { x: pose.x - body.position.x, y: pose.y - body.position.y };
    M.Body.setAngle(body, pose.angle);
    // Sarkacın teğet hızı (büyük ölçüde sönümlenmiş: blok neredeyse dümdüz düşer); Matter hızları adım başına pikseldir
    const L = ROPE + spec.h / 2;
    const vx = Math.cos(pose.th) * L * pose.dth * 0.04 / 60;
    const vy = -Math.sin(pose.th) * L * pose.dth * 0.04 / 60;
    M.Body.setVelocity(body, { x: vx, y: vy });
    body.plugin = { house: true, off, w: spec.w, h: spec.h, kind: spec.kind, wall: spec.wall, color: spec.color, owner: spec.owner, ice: this.effects.ice, bomb: this.effects.bomb, shape: spec.shape };
    M.Composite.add(this.engine.world, body);
    this.falling = body;
    this.fallInfo = { t: 0, landed: false, settle: 0, bombed: false, wind: this.effects.wind };
    this.prevTopRef = { ...this.topRef };
    this.lastDropper = this.activeId;
    this.setState('fall');
    this.api.sfx.drop();
    this.sendViews();
  }

  onCollision(e) {
    const f = this.falling;
    if (!f) return;
    for (const pair of e.pairs) {
      const other = pair.bodyA === f ? pair.bodyB : pair.bodyB === f ? pair.bodyA : null;
      if (!other) {
        // kule içindeki diğer çarpışmalar için hafif ses
        continue;
      }
      if (!this.fallInfo.landed) {
        this.fallInfo.landed = true;
        this.api.sfx.thud(Math.min(1, f.speed / 12));
        if (f.plugin.bomb) this.pendingExplode = f; // fizik adımı bitince patlat
      }
    }
  }

  explode(body) {
    const M = this.M;
    const c = { x: body.position.x, y: body.position.y };
    M.Composite.remove(this.engine.world, body);
    this.fallInfo.bombed = true;
    this.falling = null;
    const R = 270;
    for (const b of this.blocks) {
      if (b.isStatic) continue; // kalasla sabitlenmiş katlar etkilenmez
      const dx = b.position.x - c.x, dy = b.position.y - c.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > R) continue;
      const k = 4.2 * (1 - d / R);
      M.Body.setVelocity(b, { x: b.velocity.x + (dx / d) * k, y: b.velocity.y + (dy / d) * k - k * 0.35 });
      M.Body.setAngularVelocity(b, b.angularVelocity + rand(-0.04, 0.04) * (1 - d / R));
    }
    this.api.sfx.boom();
    this.shake = 22;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, s = rand(150, 700);
      this.particles.push({ x: c.x, y: c.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.4, 0.9), color: pick(['#ffb02e', '#ff5a2e', '#fff1a8', '#555']), size: rand(4, 10) });
    }
    for (const p of this.api.players()) this.api.vibrate(p.id, [120]);
  }

  // ---------- Güncelleme ----------
  update(dt) {
    if (!this.engine) return;
    const M = this.M;

    // Fizik: sabit adım
    this.acc += dt * 1000;
    let steps = 0;
    while (this.acc >= STEP && steps < 4) {
      if (this.state === 'fall' && this.falling && this.fallInfo.wind && this.fallInfo.t < 1.4) {
        M.Body.applyForce(this.falling, this.falling.position, { x: this.fallInfo.wind * 0.00032 * this.falling.mass, y: 0 });
      }
      M.Engine.update(this.engine, STEP);
      if (this.pendingExplode) { const b = this.pendingExplode; this.pendingExplode = null; this.explode(b); }
      this.acc -= STEP;
      steps++;
    }
    if (steps === 4) this.acc = 0;

    // Düşen parçaları temizle
    for (const b of M.Composite.allBodies(this.engine.world)) {
      if (!b.isStatic && b.position.y > BASE_TOP + 2600) M.Composite.remove(this.engine.world, b);
    }

    // Efektler
    this.shake = Math.max(0, (this.shake || 0) - dt * 40);
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.life -= dt; }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const f of this.floaters) { f.y -= 50 * dt; f.life -= dt; }
    this.floaters = this.floaters.filter((f) => f.life > 0);

    // Vinç kulenin tepesini yavaşça takip eder
    const tgtX = clamp(this.topRef.x, BASE.x - 200, BASE.x + 200);
    this.pivotX += (tgtX - this.pivotX) * Math.min(1, dt * 1.5);

    // Kamera
    // Kule yıkılınca kamera enkazı göstermek için kaideye iner
    const camTarget = this.state === 'roundover' ? 0 : Math.min(0, this.topY - CRANE_GAP - 200);
    this.cam += (camTarget - this.cam) * Math.min(1, dt * (this.state === 'roundover' ? 1.2 : 2.5));

    // Kule yıkıldı mı? (oyun durumlarında sürekli kontrol)
    if (['aim', 'fall'].includes(this.state) && this.collapsed()) {
      this.crash(this.state === 'fall' ? this.activeId : (this.lastDropper || this.activeId));
      return;
    }

    switch (this.state) {
      case 'intro':
        this.timer -= dt;
        if (this.timer <= 0) this.startTurn(this.activeId);
        break;
      case 'aim': {
        this.swing.t += dt;
        this.timer -= dt;
        const c = Math.ceil(this.timer);
        if (c <= 3 && c !== this.lastTick && c > 0) { this.lastTick = c; this.api.sfx.tick(); }
        if (this.timer <= 0) this.drop();
        break;
      }
      case 'fall': this.updateFall(dt); break;
      case 'roundover':
        this.timer -= dt;
        if (this.timer <= 0) {
          if (this.round >= ROUNDS) this.gameOver();
          else { this.round++; this.newRound(); }
        }
        break;
    }
  }

  updateFall(dt) {
    const fi = this.fallInfo;
    fi.t += dt;
    let moving = 0;
    for (const b of this.blocks.concat(this.falling ? [this.falling] : [])) {
      moving = Math.max(moving, b.speed, Math.abs(b.angularVelocity) * 40);
    }
    if (fi.landed && moving < 0.22) fi.settle += dt; else fi.settle = 0;
    if ((fi.landed && fi.settle > 0.45) || fi.t > 7) this.resolve();
  }

  collapsed() {
    const list = this.blocks.concat(this.falling ? [this.falling] : []);
    return list.some((b) => b.position.y > BASE_TOP + 70);
  }

  resolve() {
    const fi = this.fallInfo;
    const p = this.active;
    let pts = 0;
    if (fi.bombed) {
      this.floaters.push({ text: 'Kule ayakta kaldı!', x: this.pivotX, y: this.topY - 60, color: '#fff', life: 1.8, size: 40 });
    } else if (this.falling) {
      const b = this.falling;
      this.blocks.push(b);
      this.count++;
      const ref = this.prevTopRef;
      let ang = b.angle % (Math.PI / 2);
      if (ang > Math.PI / 4) ang -= Math.PI / 2;
      if (ang < -Math.PI / 4) ang += Math.PI / 2;
      const perfect = Math.abs(b.position.x - ref.x) < PERFECT_PX && Math.abs(ang) < 0.06 && b.position.y < ref.y;
      pts = perfect ? 3 : 1;
      if (perfect) {
        this.api.sfx.perfect();
        this.floaters.push({ text: 'KUSURSUZ! +3', x: b.position.x, y: b.position.y - 60, color: '#ffd23f', life: 1.8, size: 56 });
        for (let i = 0; i < 26; i++) {
          const a = Math.random() * Math.PI * 2, s = rand(120, 420);
          this.particles.push({ x: b.position.x, y: b.position.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 200, life: rand(0.4, 0.9), color: pick(['#ffd23f', '#fff', b.plugin.color]), size: rand(3, 7) });
        }
        if (p && this.cards[p.id] && this.cards[p.id].length < MAX_CARDS) {
          const card = pick(CARD_TYPES);
          this.cards[p.id].push(card);
          this.api.send(p.id, { toast: `Yeni gizli kart: ${CARDS[card].icon} ${CARDS[card].name}`, vibrate: [40, 40, 120] });
        }
      } else {
        this.floaters.push({ text: '+1', x: b.position.x, y: b.position.y - 50, color: '#fff', life: 1.2, size: 40 });
      }
    }
    if (p) this.score[p.id] = (this.score[p.id] || 0) + pts;
    const supportDue = !fi.bombed && this.falling && this.count > 0 && this.count % SUPPORT_EVERY === 0;
    this.falling = null;
    this.updateTop();
    if (supportDue) this.buildSupport();
    this.record = Math.max(this.record, this.count);
    this.nextTurn();
  }

  updateTop() {
    let top = { x: BASE.x, y: BASE_TOP }, minY = BASE_TOP;
    for (const b of this.blocks.concat(this.decks)) {
      if (b.bounds.min.y < minY) {
        minY = b.bounds.min.y;
        const o = b.plugin.off ? rot(b.plugin.off, b.angle, 0, 0) : { x: 0, y: 0 };
        top = { x: b.position.x + o.x, y: b.position.y + o.y };
      }
    }
    this.topY = minY;
    this.topRef = top;
  }

  // Kalas desteği: alttaki katlar sabitlenir, tepedeki evin hizasında (yerini değiştirmeden) düz bir zemin kurulur
  buildSupport() {
    const M = this.M;
    if (!this.blocks.length) return;
    for (const b of this.blocks) {
      if (!b.isStatic) { M.Body.setStatic(b, true); b.plugin.locked = true; }
    }
    const byHeight = this.blocks.slice().sort((a, b) => a.bounds.min.y - b.bounds.min.y);
    const top = byHeight[0];
    const T = 16;
    const deckW = Math.max(top.plugin.w || 200, 200) + 70;
    const topSurface = top.bounds.min.y;
    const o = rot(top.plugin.off || { x: 0, y: 0 }, top.angle, 0, 0);
    const dx = top.position.x + o.x;
    const deck = M.Bodies.rectangle(dx, topSurface - T / 2, deckW, T, { isStatic: true, friction: 1, frictionStatic: 1.5 });
    deck.plugin = { deck: true, w: deckW, h: T };
    M.Composite.add(this.engine.world, deck);
    this.decks.push(deck);

    // Eğik tepe ile düz zemin arasındaki boşluğa takoz
    const vs = top.vertices.filter((v) => v.y < top.position.y);
    const lv = vs.reduce((a, v) => (v.x < a.x ? v : a), vs[0]);
    const rv = vs.reduce((a, v) => (v.x > a.x ? v : a), vs[0]);
    const wedge = [lv, rv, { x: rv.x, y: topSurface }, { x: lv.x, y: topSurface }].map((v) => ({ x: v.x, y: v.y }));

    // Çapraz payandalar: zemin uçlarından iki kat aşağıdaki evin yanlarına
    const below = byHeight[Math.min(2, byHeight.length - 1)];
    const yB = below.position.y;
    this.supports.push({
      wedge,
      braces: [
        { x1: dx - deckW / 2 + 10, y1: topSurface - T / 2 + 4, x2: below.bounds.min.x - 2, y2: yB },
        { x1: dx + deckW / 2 - 10, y1: topSurface - T / 2 + 4, x2: below.bounds.max.x + 2, y2: yB },
      ],
    });
    this.updateTop();

    this.api.sfx.thud(1);
    setTimeout(() => this.api.sfx.thud(0.8), 140);
    this.floaters.push({ text: '🪵 Kalas desteği!', x: dx, y: topSurface - 70, color: '#ffe0a8', life: 2, size: 46 });
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2, sp = rand(80, 300);
      this.particles.push({ x: dx + rand(-deckW / 2, deckW / 2), y: topSurface, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 150, life: rand(0.4, 0.9), color: pick(['#c98d52', '#e7c08a', '#9a6534']), size: rand(3, 6) });
    }
  }

  crash(blameId) {
    const p = this.player(blameId);
    if (p) this.score[p.id] = (this.score[p.id] || 0) - 1;
    this.crashBy = p ? p.name : 'Biri';
    this.crashColor = p ? p.color : '#fff';
    this.falling = null;
    this.record = Math.max(this.record, this.count);
    this.setState('roundover', 3.6);
    this.api.sfx.crash();
    this.shake = 16;
    for (const pl of this.api.players()) this.api.vibrate(pl.id, pl.id === blameId ? [500] : [80]);
    this.sendViews();
  }

  gameOver() {
    this.setState('over');
    const ranking = this.ranking();
    const best = ranking[0].score;
    this.api.sfx.win();
    for (const r of ranking) {
      const win = r.score === best;
      this.api.send(r.id, { view: 'gameover', win, text: win ? 'Kazandın! 🏆' : `${ranking.findIndex((x) => x.id === r.id) + 1}. oldun`, score: `${r.score} puan` });
    }
  }

  ranking() {
    return this.order
      .map((id) => ({ id, p: this.player(id), score: this.score[id] || 0 }))
      .filter((r) => r.p)
      .sort((a, b) => b.score - a.score);
  }

  onPlayersChanged(players) {
    const ids = new Set(players.map((p) => p.id));
    const before = this.order.slice();
    this.order = this.order.filter((id) => ids.has(id));
    for (const p of players) {
      if (!this.order.includes(p.id)) {
        this.order.push(p.id);
        this.score[p.id] = 0;
        this.cards[p.id] = [pick(CARD_TYPES)];
      }
    }
    if (this.order.length < 2) {
      if (this.state === 'abort') return;
      this.setState('abort');
      this.abortTimer = setTimeout(() => this.api.backToLobby(), 3000);
      return;
    }
    // Sırası gelen oyuncu ayrıldıysa sıra bir sonrakine geçer
    if (this.state === 'aim' && !ids.has(this.activeId)) {
      const idx = before.indexOf(this.activeId);
      this.lastIdx = Math.max(-1, idx - 1 - before.slice(0, idx).filter((id) => !ids.has(id)).length);
      this.activeId = null;
      this.nextTurn();
      return;
    }
    this.sendViews();
  }

  // ---------- Telefonlara durum ----------
  sendViews() {
    if (!this.cards) return;
    const a = this.active;
    const msgs = {
      intro: `Tur ${this.round}/${ROUNDS} başlıyor…`,
      fall: 'Ev düşüyor…',
      roundover: `${this.crashBy} kuleyi yıktı!`,
      aim: '',
    };
    for (const p of this.api.players()) {
      if (!this.order.includes(p.id)) continue;
      const isActive = a && p.id === a.id;
      this.api.send(p.id, {
        view: 'tower',
        color: p.color,
        state: this.state,
        active: !!isActive,
        activeName: a ? a.name : '',
        activeColor: a ? a.color : '#fff',
        timer: this.state === 'aim' ? this.timer : 0,
        msg: msgs[this.state] || '',
        score: this.score[p.id] || 0,
        cards: (this.cards[p.id] || []).map((t) => ({ type: t, ...CARDS[t] })),
        canCard: this.state === 'aim' && !isActive && !(this.cardsPlayed && this.cardsPlayed.has(p.id)),
        round: this.round, rounds: ROUNDS,
      });
    }
  }

  // ---------- Çizim ----------
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.dpr = dpr;
    this.canvas.width = Math.round(innerWidth * dpr);
    this.canvas.height = Math.round(innerHeight * dpr);
    const s = Math.min(innerWidth / VW, innerHeight / VH);
    this.view = { s, ox: (innerWidth - VW * s) / 2, oy: (innerHeight - VH * s) / 2 };
  }

  draw() {
    if (!this.engine) return;
    const c = this.ctx, { s, ox, oy } = this.view;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Gökyüzü: yükseldikçe kararır, yıldızlar çıkar
    const alt = clamp(-this.cam / 3200, 0, 1);
    const top = mix('#6ec3f0', '#060a1c', alt), bot = mix('#cdeefc', '#1b2a5a', alt);
    const g = c.createLinearGradient(0, 0, 0, innerHeight);
    g.addColorStop(0, top); g.addColorStop(1, bot);
    c.fillStyle = g;
    c.fillRect(0, 0, innerWidth, innerHeight);
    if (alt > 0.3) {
      c.fillStyle = `rgba(255,255,255,${(alt - 0.3) * 1.2})`;
      for (const st of this.stars) c.fillRect(st.x * innerWidth, st.y * innerHeight, st.s, st.s);
    }

    const sh = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    c.save();
    c.translate(ox + sh, oy + sh * 0.5);
    c.scale(s, s);
    c.translate(0, -this.cam);

    // Bulutlar (paralaks)
    c.fillStyle = `rgba(255,255,255,${0.55 * (1 - alt)})`;
    for (const cl of this.clouds) {
      const y = cl.y + this.cam * 0.4;
      c.beginPath();
      c.ellipse(cl.x, y, cl.r * 1.8, cl.r * 0.55, 0, 0, Math.PI * 2);
      c.ellipse(cl.x + cl.r * 0.7, y - cl.r * 0.3, cl.r, cl.r * 0.6, 0, 0, Math.PI * 2);
      c.fill();
    }

    // Taş sütun ve kaide
    const colG = c.createLinearGradient(BASE.x - 200, 0, BASE.x + 200, 0);
    colG.addColorStop(0, '#4a4f63'); colG.addColorStop(0.5, '#6b7188'); colG.addColorStop(1, '#3b3f52');
    c.fillStyle = colG;
    c.beginPath();
    c.moveTo(BASE.x - BASE.w / 2 + 30, BASE_TOP + 40);
    c.lineTo(BASE.x + BASE.w / 2 - 30, BASE_TOP + 40);
    c.lineTo(BASE.x + 150, BASE_TOP + 3000);
    c.lineTo(BASE.x - 150, BASE_TOP + 3000);
    c.fill();
    c.fillStyle = '#2d3142';
    roundRect(c, BASE.x - BASE.w / 2, BASE_TOP, BASE.w, BASE.h, 8); c.fill();
    c.fillStyle = '#8a90a8';
    c.fillRect(BASE.x - BASE.w / 2 + 6, BASE_TOP, BASE.w - 12, 6);

    // Evler
    this.alt = alt;
    for (const b of this.M.Composite.allBodies(this.engine.world)) {
      if (!b.plugin || !b.plugin.house) continue;
      this.drawHouseAt(c, b.position.x, b.position.y, b.angle, b.plugin);
    }

    // Kalas destekleri
    for (const sp of this.supports) {
      const w = sp.wedge;
      c.fillStyle = '#a8713e';
      c.beginPath(); c.moveTo(w[0].x, w[0].y); for (let i = 1; i < w.length; i++) c.lineTo(w[i].x, w[i].y); c.closePath(); c.fill();
      for (const br of sp.braces) drawPlankBetween(c, br.x1, br.y1, br.x2, br.y2, 12);
    }
    for (const d of this.decks) {
      c.save(); c.translate(d.position.x, d.position.y); c.rotate(d.angle);
      drawPlank(c, d.plugin.w, d.plugin.h);
      c.restore();
    }

    // Kusursuz hizalama kılavuzu (ince kesikli çizgi)
    if (this.state === 'aim') {
      c.strokeStyle = 'rgba(255,255,255,.25)';
      c.setLineDash([8, 10]); c.lineWidth = 2;
      c.beginPath(); c.moveTo(this.topRef.x, this.topY - 10); c.lineTo(this.topRef.x, this.topY - CRANE_GAP + ROPE); c.stroke();
      c.setLineDash([]);
    }

    // Vinç
    const pv = this.pivot();
    c.fillStyle = '#f2b51d';
    c.fillRect(-200, pv.y - 46, VW + 400, 26);
    c.strokeStyle = '#a8790c'; c.lineWidth = 3;
    for (let x = -200; x < VW + 200; x += 40) {
      c.beginPath(); c.moveTo(x, pv.y - 46); c.lineTo(x + 20, pv.y - 20); c.lineTo(x + 40, pv.y - 46); c.stroke();
    }
    c.fillStyle = '#2b2f3d';
    roundRect(c, pv.x - 34, pv.y - 26, 68, 30, 6); c.fill();

    if (this.state === 'aim' || this.state === 'intro') {
      const pose = this.state === 'aim' ? this.hangPose() : null;
      const end = pose ? pose.ropeEnd : { x: pv.x, y: pv.y + ROPE };
      c.strokeStyle = '#1d1f29'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(pv.x, pv.y); c.lineTo(end.x, end.y); c.stroke();
      if (pose) {
        this.drawHouseAt(c, pose.x, pose.y, pose.angle, { ...this.spec, off: { x: 0, y: 0 }, ice: this.effects.ice, bomb: this.effects.bomb });
        c.fillStyle = '#1d1f29';
        c.beginPath(); c.arc(end.x, end.y, 7, 0, Math.PI * 2); c.fill();
      }
    }

    // Parçacıklar ve yazılar
    for (const p of this.particles) {
      c.globalAlpha = Math.min(1, p.life * 2);
      c.fillStyle = p.color;
      c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    c.globalAlpha = 1;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const f of this.floaters) {
      c.globalAlpha = Math.min(1, f.life * 1.5);
      c.font = `900 ${f.size}px system-ui, sans-serif`;
      c.lineWidth = 8; c.strokeStyle = 'rgba(0,0,0,.55)';
      c.strokeText(f.text, f.x, f.y);
      c.fillStyle = f.color;
      c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;
    c.restore();

    this.drawHud(c);
  }

  // Gövde konumu (kütle merkezi) ve açısıyla evi çizer
  drawHouseAt(c, x, y, angle, info) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    if (info.off) c.translate(info.off.x, info.off.y);
    if (info.shape === 'arch') {
      drawArch(c, info.w, info.h, { accent: info.color });
    } else {
      drawHouse(c, info.w, info.h, {
        kind: info.kind, wall: info.wall, accent: info.color,
        shape: info.shape === 'inverted' ? 'inverted' : 'rect',
        ice: info.ice, bomb: info.bomb, night: (this.alt || 0) > 0.6, t: performance.now() / 1000,
      });
    }
    c.restore();
  }

  drawHud(c) {
    const W = innerWidth;
    c.textBaseline = 'middle';

    // Sol: skor tablosu
    const rows = this.order.map((id) => ({ id, p: this.player(id) })).filter((r) => r.p);
    const bw = 300, rh = 46;
    c.fillStyle = 'rgba(8,12,24,.62)';
    roundRect(c, 20, 20, bw, 58 + rows.length * rh, 18); c.fill();
    c.font = '700 18px system-ui, sans-serif'; c.textAlign = 'left';
    c.fillStyle = 'rgba(255,255,255,.7)';
    c.fillText(`Tur ${this.round}/${ROUNDS}`, 38, 48);
    c.textAlign = 'right';
    c.fillText(`Rekor: ${this.record} kat`, bw, 48);
    rows.forEach((r, i) => {
      const y = 92 + i * rh;
      const isA = r.id === this.activeId && ['aim', 'fall', 'intro'].includes(this.state);
      if (isA) { c.fillStyle = 'rgba(255,255,255,.12)'; roundRect(c, 28, y - 19, bw - 16, 38, 10); c.fill(); }
      c.fillStyle = r.p.color;
      c.beginPath(); c.arc(48, y, 11, 0, Math.PI * 2); c.fill();
      c.textAlign = 'left';
      c.fillStyle = '#fff';
      c.font = `${isA ? 800 : 600} 20px system-ui, sans-serif`;
      c.fillText((isA ? '▶ ' : '') + r.p.name, 68, y);
      c.textAlign = 'right';
      // Gizli kart sayısı (türleri ekranda görünmez)
      const nc = (this.cards[r.id] || []).length;
      for (let k = 0; k < nc; k++) {
        c.fillStyle = 'rgba(255,255,255,.75)';
        roundRect(c, bw - 62 - k * 18, y - 11, 13, 22, 3); c.fill();
      }
      c.font = '800 22px system-ui, sans-serif';
      c.fillStyle = '#fff';
      c.fillText(this.score[r.id] || 0, bw, y);
    });

    // Üst orta: sıra ve süre
    const a = this.active;
    c.textAlign = 'center';
    if ((this.state === 'aim' || this.state === 'fall') && a) {
      c.font = '900 40px system-ui, sans-serif';
      c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,.45)';
      c.strokeText(`Sıra: ${a.name}`, W / 2, 46);
      c.fillStyle = a.color;
      c.fillText(`Sıra: ${a.name}`, W / 2, 46);
      if (this.state === 'aim') {
        const f = clamp(this.timer / AIM_TIME, 0, 1);
        c.fillStyle = 'rgba(0,0,0,.35)';
        roundRect(c, W / 2 - 160, 76, 320, 10, 5); c.fill();
        c.fillStyle = f < 0.25 ? '#ff3b6b' : a.color;
        roundRect(c, W / 2 - 160, 76, 320 * f, 10, 5); c.fill();
      }
    }
    // Sağ: yükseklik
    c.textAlign = 'right';
    c.font = '900 46px system-ui, sans-serif';
    c.fillStyle = '#fff';
    c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,.4)';
    c.strokeText(`${this.count}`, W - 30, 48);
    c.fillText(`${this.count}`, W - 30, 48);
    c.font = '600 16px system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.fillText('kat', W - 30, 84);

    // Ortadaki büyük mesajlar
    const cx = W / 2, cy = innerHeight / 2;
    if (this.state === 'intro') {
      banner(c, cx, cy, `Tur ${this.round}`, '#fff', 110, a ? `İlk ev: ${a.name}` : '');
    } else if (this.state === 'roundover') {
      banner(c, cx, cy, `${this.crashBy} kuleyi yıktı!`, this.crashColor, 72, `–1 puan · Kule ${this.count} kata ulaştı`);
    } else if (this.state === 'over') {
      c.fillStyle = 'rgba(5,7,13,.75)';
      c.fillRect(0, 0, W, innerHeight);
      const rk = this.ranking();
      const best = rk.length ? rk[0].score : 0;
      const winners = rk.filter((r) => r.score === best).map((r) => r.p.name).join(' & ');
      c.textAlign = 'center';
      c.font = '900 80px system-ui, sans-serif';
      c.fillStyle = rk.length ? rk[0].p.color : '#fff';
      c.fillText(`${winners} kazandı!`, cx, cy - 170);
      c.font = '700 30px system-ui, sans-serif';
      rk.slice(0, 8).forEach((r, i) => {
        c.fillStyle = r.p.color;
        c.fillText(`${i + 1}. ${r.p.name} — ${r.score} puan`, cx, cy - 80 + i * 44);
      });
      c.font = '500 22px system-ui, sans-serif';
      c.fillStyle = 'rgba(255,255,255,.7)';
      c.fillText('Yönetici telefonundan “Tekrar oyna” ya da “Menüye dön”ü seçebilir', cx, innerHeight - 70);
    } else if (this.state === 'abort') {
      banner(c, cx, cy, 'Yeterli oyuncu kalmadı', '#fff', 60, 'Lobiye dönülüyor…');
    }
  }
}

function banner(c, x, y, title, color, size, sub) {
  c.fillStyle = 'rgba(5,7,13,.55)';
  c.fillRect(0, y - size, innerWidth, size * 2 + (sub ? 30 : 0));
  c.textAlign = 'center';
  c.font = `900 ${size}px system-ui, sans-serif`;
  c.fillStyle = color;
  c.fillText(title, x, y - (sub ? 14 : 0));
  if (sub) {
    c.font = '600 26px system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,.8)';
    c.fillText(sub, x, y + size * 0.55 + 6);
  }
}

function rot(v, a, x, y) {
  const cs = Math.cos(a), sn = Math.sin(a);
  return { x: x + v.x * cs - v.y * sn, y: y + v.x * sn + v.y * cs };
}

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
