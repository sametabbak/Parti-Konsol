// Sallanan Kule — sıra tabanlı, fizikli kule yapma oyunu.
// Sırası gelen oyuncunun evi vinçte sallanır; telefonundaki BIRAK düğmesiyle bırakır.
//
// Modlar:
//  😈 Kıskanç      — herkes aynı kuleyi yapar, gizli kartlarla birbirini sabote eder; kuleyi yıkan –1 puan.
//  🤝 Dostane      — birlikte en yüksek kuleyi yapın; kart yok, ara sıra rüzgâr eser; 3 hak.
//  ⚔️ Takım Savaşı — iki takım, iki kule; ilk 20 kata çıkan ya da rakibi yıkan turu alır (2 tur alan kazanır).
//  🧍 Tek Kişilik  — tek başına rekor denemesi; her 5 katta "Kule ruhu" sana rastgele bir kart oynar; 3 hak.
//
// İlk 16 kat kaide genişliğinde; sonra her kat daralır. 12 katta bir oyun kalas desteği atar:
// alttaki katlar sabitlenir, tepedeki evin hizasında düz bir kalas zemin oluşur.

import { drawHouse, drawArch, drawPlank, drawPlankBetween, drawPerson, makePerson, outline, archParts, PALETTE } from './tower-art.js';

const VW = 1600, VH = 900;                 // zoom 1'de görünen dünya alanı
const BASE_W = 440;                        // kaide (ve ilk 16 katın) genişliği
const PLINTH_H = 30;
const BASE_TOP = 790;                      // kaide üst yüzeyi
const GROUND_Y = BASE_TOP + PLINTH_H;      // meydan zemini
const ROPE = 230;
const CRANE_GAP = 430;                     // kule tepesi ile vinç makarası arası
const AIM_TIME = 12;                       // sn; süre dolunca ev kendiliğinden düşer
const MAX_CARDS = 2;
const PERFECT_PX = 8;
const STEP = 1000 / 60;
const CONST_FLOORS = 16;
const SHRINK = 0.93;
const MIN_W = 190;
const SUPPORT_EVERY = 12;
const JEALOUS_ROUNDS = 5;
const LIVES = 3;
const VERSUS_TARGET = 20;
const VERSUS_WINS = 2;
const SOLO_EVENT_EVERY = 5;
const DUPLEX_CHANCE = 0.15;                // dubleks (iki katlı) ev olasılığı
const DUPLEX_H = 150;
const LAND_DELAY = 0.3;                    // ev kuleye değdikten sonra sıranın geçmesi için bekleme (sn)

export const CARDS = {
  wind: { icon: '💨', name: 'Rüzgâr', desc: 'Vinç çılgınca sallanır, düşerken rüzgâr eser' },
  bomb: { icon: '💣', name: 'Bomba', desc: 'Ev kuleye değince patlar, kule sarsılır' },
  odd: { icon: '🔻', name: 'Ters Ev', desc: 'Ev altı dar, üstü geniş bir biçime döner' },
  ice: { icon: '🧊', name: 'Buz', desc: 'Ev buz gibi kaygan olur' },
  arch: { icon: '🏛️', name: 'Kemer', desc: 'Ev, iki dar ayaklı Roma kapısına döner' },
};
const CARD_TYPES = Object.keys(CARDS);

const MODE_NAMES = { jealous: '😈 Kıskanç', friendly: '🤝 Dostane', versus: '⚔️ Takım Savaşı', solo: '🧍 Tek Kişilik' };
const TEAMS = [
  { name: 'Turuncu Takım', color: '#ff8c2e' },
  { name: 'Mavi Takım', color: '#2ec5ff' },
];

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

const store = {
  get(k) { try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; } },
  set(k, v) { try { localStorage.setItem(k, String(v)); } catch {} },
};

export default class Tower {
  constructor(api) {
    this.api = api;
    this.canvas = api.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.onResize = () => this.resize();
    this.stopped = false;
    this.camY = 60;
    this.zoom = 1;
  }

  // ---------- Yaşam döngüsü ----------
  async start(players, opts = {}) {
    this.mode = opts.mode || 'jealous';
    this.M = await loadMatter();
    if (this.stopped) return;
    addEventListener('resize', this.onResize);
    this.resize();
    this.clouds = Array.from({ length: 50 }, (_, i) => ({ x: rand(-900, VW + 900), y: 600 - i * 170 + rand(-60, 60), r: rand(40, 90) }));
    this.stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.6, 2) }));
    this.decor = this.makeDecor();
    this.order = players.map((p) => p.id);
    this.soloId = players[0] && players[0].id;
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
    const players = this.api.players();
    this.order = this.order.filter((id) => players.some((p) => p.id === id));
    for (const p of players) if (!this.order.includes(p.id)) this.order.push(p.id);
    this.score = {};
    this.cards = {};
    this.perfects = {};
    for (const id of this.order) {
      this.score[id] = 0;
      this.perfects[id] = 0;
      this.cards[id] = this.usesCards() ? [pick(CARD_TYPES)] : [];
    }
    if (this.mode === 'versus') {
      this.teams = [[], []];
      this.order.forEach((id, i) => this.teams[i % 2].push(id));
    }
    this.round = 1;
    this.lives = LIVES;
    this.best = 0;
    this.teamWins = [0, 0];
    this.recordKey = `pk_tower_record_${this.mode}`;
    this.allTime = store.get(this.recordKey);
    this.newRecord = false;
    this.newRound();
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.onResize);
    clearTimeout(this.abortTimer);
  }

  usesCards() { return this.mode === 'jealous' || this.mode === 'versus'; }
  player(id) { return this.api.players().find((p) => p.id === id); }
  isParticipant(id) { return this.mode === 'solo' ? id === this.soloId : this.order.includes(id); }
  teamOf(id) { return this.teams ? this.teams.findIndex((t) => t.includes(id)) : -1; }
  members(lane) {
    if (this.mode === 'versus') return this.teams[lane.team];
    if (this.mode === 'solo') return [this.soloId];
    return this.order;
  }
  laneOf(id) {
    if (this.mode === 'versus') return this.lanes.find((l) => l.team === this.teamOf(id));
    return this.lanes[0];
  }

  // ---------- Tur kurulumu ----------
  newRound() {
    const M = this.M;
    if (!this.engine) {
      this.engine = M.Engine.create({ positionIterations: 10, velocityIterations: 8 });
      this.engine.gravity.y = 1.5;
      M.Events.on(this.engine, 'collisionStart', (e) => this.onCollision(e));
    }
    M.Composite.clear(this.engine.world, false);
    this.ground = M.Bodies.rectangle(800, GROUND_Y + 100, 12000, 200, { isStatic: true, friction: 1 });
    M.Composite.add(this.engine.world, this.ground);

    const xs = this.mode === 'versus' ? [330, 1270] : [800];
    this.lanes = xs.map((x, i) => this.makeLane(i, x));
    for (const lane of this.lanes) {
      const m = this.members(lane);
      lane.firstId = m.length ? m[(this.round - 1) % m.length] : null;
    }
    this.particles = [];
    this.floaters = [];
    this.crashLane = null;
    this.roundMsg = null;
    this.panicUntil = 0;
    this.people = this.makePeople();
    this.setState('intro', 1.8);
    this.api.sfx.count();
    this.sendViews();
  }

  makeLane(id, x) {
    const base = this.M.Bodies.rectangle(x, BASE_TOP + PLINTH_H / 2, BASE_W, PLINTH_H, { isStatic: true, friction: 1 });
    this.M.Composite.add(this.engine.world, base);
    return {
      id, x, team: this.mode === 'versus' ? id : null, base,
      blocks: [], decks: [], supports: [],
      topY: BASE_TOP, topRef: { x, y: BASE_TOP }, count: 0, pivotX: x,
      state: 'idle', timer: 0, activeId: null, lastIdx: -1,
      spec: null, effects: null, swing: null, cardsPlayed: new Set(),
      falling: null, fallInfo: null, prevTopRef: null, lastDropper: null, lastEventAt: 0, lastTick: 0,
    };
  }

  makePeople() {
    const list = [];
    for (const lane of this.lanes) {
      const n = this.mode === 'versus' ? 6 : 9;
      for (let i = 0; i < n; i++) {
        const seed = Math.floor(Math.random() * 1e9);
        list.push({
          lane: lane.id, home: lane.x, x: lane.x + rand(-520, 520), dir: Math.random() < 0.5 ? -1 : 1,
          speed: rand(22, 42), phase: rand(0, 6), idle: rand(0, 2), depth: rand(0, 12), H: rand(40, 47),
          look: makePerson(seed), panic: 0, jump: 0,
        });
      }
    }
    return list;
  }

  makeDecor() {
    const d = [];
    for (let x = -1800; x < 3400; x += 230) {
      const near = [330, 800, 1270].some((c) => Math.abs(x - c) < 280);
      if (near) continue;
      d.push({ x: x + rand(-40, 40), kind: Math.random() < 0.5 ? 'tree' : 'lamp', s: rand(0.85, 1.15) });
    }
    return d;
  }

  setState(s, timer = 0) { this.state = s; this.timer = timer; }

  // ---------- Sıra ----------
  startTurn(lane, id) {
    if (!id) return;
    lane.activeId = id;
    lane.spec = this.randomSpec(lane, id);
    lane.effects = { wind: 0, bomb: false, ice: false };
    lane.cardsPlayed = new Set();
    lane.swing = {
      t: rand(0, 10),
      amp: 0.42 + Math.min(0.42, lane.count * 0.025),
      w: (Math.PI * 2) / (2.4 - Math.min(0.9, lane.count * 0.045)),
    };
    lane.state = 'aim';
    lane.timer = AIM_TIME;
    lane.lastTick = AIM_TIME;

    // Moda özel olaylar
    if (this.mode === 'friendly' && lane.count >= 4 && Math.random() < 0.25) {
      this.applyCard(lane, 'wind', null, '🌬️ Rüzgâr esiyor!');
    }
    const bucket = Math.floor(lane.count / SOLO_EVENT_EVERY);
    if (this.mode === 'solo' && bucket > (lane.lastEventAt || 0)) {
      lane.lastEventAt = bucket;
      const t = pick(CARD_TYPES);
      this.applyCard(lane, t, null, `🎲 Kule ruhu: ${CARDS[t].icon} ${CARDS[t].name}!`);
    }
    this.sendViews();
    this.api.vibrate(id, [40, 60, 40]);
  }

  nextTurn(lane) {
    const m = this.members(lane);
    if (!m.length) return;
    let idx = m.indexOf(lane.activeId);
    if (idx < 0) idx = lane.lastIdx;
    lane.lastIdx = (idx + 1) % m.length;
    this.startTurn(lane, m[lane.lastIdx]);
  }

  floorWidth(n) {
    return n <= CONST_FLOORS ? BASE_W : Math.max(MIN_W, Math.round(BASE_W * Math.pow(SHRINK, n - CONST_FLOORS)));
  }

  randomSpec(lane, id) {
    const p = this.player(id) || {};
    const n = lane.count + 1;
    const w = this.floorWidth(n);
    let h = pick([72, 78, 84]);
    let kind, floors = 1;
    if (n === 1) kind = 'door';
    else if (Math.random() < DUPLEX_CHANCE) { kind = 'duplex'; h = DUPLEX_H; floors = 2; }
    else if (w < 260) kind = pick(['narrow', 'windows']);
    else kind = pick(['windows', 'balcony', 'windows', 'door']);
    return { w, h, floors, shape: 'rect', kind, wall: pick(PALETTE.walls), color: p.color || '#9aa4b2', owner: id, seed: Math.floor(Math.random() * 1e9) };
  }

  pivot(lane) { return { x: lane.pivotX, y: lane.topY - CRANE_GAP }; }

  hangPose(lane) {
    const { t, amp, w } = lane.swing;
    const th = amp * Math.sin(w * t);
    const dth = amp * w * Math.cos(w * t);
    const pv = this.pivot(lane);
    const L = ROPE + lane.spec.h / 2;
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
    if (this.state !== 'play') return;
    if (data.type === 'drop') {
      const lane = this.lanes.find((l) => l.activeId === id && l.state === 'aim');
      if (lane) this.drop(lane);
    }
    if (data.type === 'card') this.playCard(id, data.card);
  }

  // Ekranın klavyesiyle test: Boşluk = 1. kule, L = 2. kule
  onKey(key) {
    if (this.state !== 'play') return false;
    const lane = key === 'l' || key === 'L' ? this.lanes[1] : (key === ' ' || key === 'a' || key === 'A' || key === 'Enter') ? this.lanes[0] : null;
    if (lane && lane.state === 'aim') { this.drop(lane); return true; }
    return false;
  }

  playCard(id, type) {
    if (!this.usesCards()) return;
    const target = this.mode === 'versus' ? this.lanes.find((l) => l.team !== this.teamOf(id)) : this.lanes[0];
    if (!target || target.state !== 'aim' || target.activeId === id || target.cardsPlayed.has(id)) return;
    const hand = this.cards[id] || [];
    const i = hand.indexOf(type);
    if (i < 0) return;
    hand.splice(i, 1);
    target.cardsPlayed.add(id);
    this.applyCard(target, type, this.player(id));
    this.sendViews();
  }

  applyCard(lane, type, by, label) {
    const c = CARDS[type];
    if (type === 'wind') {
      lane.effects.wind = lane.effects.wind ? -lane.effects.wind : (Math.random() < 0.5 ? -1 : 1);
      lane.swing.amp = Math.min(1.25, lane.swing.amp * (by ? 1.6 : 1.3));
      lane.swing.w *= by ? 1.45 : 1.2;
    } else if (type === 'odd') {
      lane.spec.shape = 'inverted';
      lane.spec.w = clamp(lane.spec.w, 220, 300);
      lane.spec.h = 84;
      lane.spec.floors = 1;
      if (lane.spec.kind === 'duplex') lane.spec.kind = 'windows';
    } else if (type === 'arch') {
      lane.spec.shape = 'arch';
      lane.spec.w = 140;
      lane.spec.h = 150;
      lane.spec.floors = 1;
    } else if (type === 'ice') {
      lane.effects.ice = true;
    } else if (type === 'bomb') {
      lane.effects.bomb = true;
    }
    lane.timer = Math.max(lane.timer, 3);  // sabote edilen oyuncuya tepki süresi
    this.api.sfx.card();
    const pv = this.pivot(lane);
    const text = label || `${by ? by.name : '?'}: ${c.icon} ${c.name}!`;
    this.floaters.push({ text, x: pv.x, y: pv.y + 80, color: by ? by.color : '#fff', life: 2.2, size: 44 });
    if (lane.activeId) {
      const msg = by ? `${by.name} sana ${c.icon} ${c.name} oynadı!` : (label || `${c.icon} ${c.name}`);
      this.api.send(lane.activeId, { toast: msg, vibrate: [70, 50, 70] });
    }
  }

  drop(lane) {
    const M = this.M;
    const pose = this.hangPose(lane);
    const spec = lane.spec;
    const opts = {
      friction: lane.effects.ice ? 0.01 : 0.9,
      frictionStatic: lane.effects.ice ? 0.02 : 1.4,
      restitution: 0.02,
      density: 0.002,
    };
    let body;
    if (spec.shape === 'arch') {
      const ap = archParts(spec.w, spec.h);
      const parts = [...ap.legs, ap.lintel].map((r) => M.Bodies.rectangle(pose.x + r.x, pose.y + r.y, r.w, r.h, opts));
      body = M.Body.create({ parts, ...opts });
    } else if (spec.shape === 'inverted') {
      body = M.Bodies.fromVertices(pose.x, pose.y, [outline('inverted', spec.w, spec.h)], opts);
    } else {
      body = M.Bodies.rectangle(pose.x, pose.y, spec.w, spec.h, { ...opts, chamfer: { radius: 4 } });
    }
    const off = { x: pose.x - body.position.x, y: pose.y - body.position.y };
    M.Body.setAngle(body, pose.angle);
    // Sarkacın hızı büyük ölçüde sönümlenir: ev görüldüğü yerden neredeyse dümdüz düşer
    const L = ROPE + spec.h / 2;
    M.Body.setVelocity(body, { x: Math.cos(pose.th) * L * pose.dth * 0.04 / 60, y: -Math.sin(pose.th) * L * pose.dth * 0.04 / 60 });
    body.plugin = { house: true, lane: lane.id, off, w: spec.w, h: spec.h, floors: spec.floors || 1, kind: spec.kind, wall: spec.wall, color: spec.color, owner: spec.owner, seed: spec.seed, ice: lane.effects.ice, bomb: lane.effects.bomb, shape: spec.shape };
    M.Composite.add(this.engine.world, body);
    lane.falling = body;
    lane.fallInfo = { t: 0, landed: false, after: 0, bombed: false, wind: lane.effects.wind };
    lane.prevTopRef = { ...lane.topRef };
    lane.lastDropper = lane.activeId;
    lane.state = 'fall';
    this.api.sfx.drop();
    this.sendViews();
  }

  onCollision(e) {
    for (const lane of this.lanes) {
      const f = lane.falling;
      if (!f || lane.fallInfo.landed) continue;
      for (const pair of e.pairs) {
        if (pair.bodyA.parent !== f && pair.bodyB.parent !== f) continue;
        lane.fallInfo.landed = true;
        this.api.sfx.thud(Math.min(1, f.speed / 12));
        if (f.plugin.bomb) (this.pendingExplode ||= []).push(lane);
        break;
      }
    }
  }

  explode(lane) {
    const M = this.M;
    const body = lane.falling;
    if (!body) return;
    const c = { x: body.position.x, y: body.position.y };
    M.Composite.remove(this.engine.world, body);
    lane.fallInfo.bombed = true;
    lane.falling = null;
    const R = 270;
    for (const b of lane.blocks) {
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
      for (const lane of this.lanes) {
        const f = lane.falling;
        if (lane.state === 'fall' && f && lane.fallInfo.wind && lane.fallInfo.t < 1.4) {
          M.Body.applyForce(f, f.position, { x: lane.fallInfo.wind * 0.00032 * f.mass, y: 0 });
        }
      }
      M.Engine.update(this.engine, STEP);
      if (this.pendingExplode && this.pendingExplode.length) {
        const list = this.pendingExplode; this.pendingExplode = [];
        for (const lane of list) this.explode(lane);
      }
      this.acc -= STEP;
      steps++;
    }
    if (steps === 4) this.acc = 0;

    // Efektler
    this.shake = Math.max(0, (this.shake || 0) - dt * 40);
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.life -= dt; }
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < GROUND_Y + 40);
    for (const f of this.floaters) { f.y -= 50 * dt; f.life -= dt; }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    this.updatePeople(dt);

    for (const lane of this.lanes) {
      const tgtX = clamp(lane.topRef.x, lane.x - 200, lane.x + 200);
      lane.pivotX += (tgtX - lane.pivotX) * Math.min(1, dt * 1.5);
    }
    this.updateCamera(dt);

    switch (this.state) {
      case 'intro':
        this.timer -= dt;
        if (this.timer <= 0) {
          this.setState('play');
          for (const lane of this.lanes) this.startTurn(lane, lane.firstId);
        }
        break;
      case 'play':
        for (const lane of this.lanes) {
          if ((lane.state === 'aim' || lane.state === 'fall') && this.collapsed(lane)) {
            this.laneCrash(lane, lane.state === 'fall' ? lane.activeId : (lane.lastDropper || lane.activeId));
            return;
          }
          if (lane.state === 'aim') {
            lane.swing.t += dt;
            lane.timer -= dt;
            const c = Math.ceil(lane.timer);
            if (c <= 3 && c !== lane.lastTick && c > 0) { lane.lastTick = c; this.api.sfx.tick(); }
            if (lane.timer <= 0) this.drop(lane);
          } else if (lane.state === 'fall') {
            this.updateFall(lane, dt);
            if (this.state !== 'play') return;
          }
        }
        break;
      case 'roundover':
        this.timer -= dt;
        if (this.timer <= 0) this.nextRoundOrOver();
        break;
    }
  }

  updatePeople(dt) {
    const now = performance.now();
    for (const p of this.people) {
      if (p.jump > 0) p.jump = Math.max(0, p.jump - dt * 2.2);
      let speed = p.speed;
      if (p.panic > 0) {
        p.panic -= dt;
        speed = 170;
        p.dir = p.x >= p.home ? 1 : -1;
      } else if (p.idle > 0) {
        p.idle -= dt;
        speed = 0;
      } else {
        if (Math.random() < dt * 0.12) { p.idle = rand(0.8, 3); if (Math.random() < 0.5) p.dir *= -1; }
        if (p.x < p.home - 560) p.dir = 1;
        if (p.x > p.home + 560) p.dir = -1;
      }
      p.x += p.dir * speed * dt;
      if (speed) p.phase += speed * dt * 0.16;
      else p.phase *= 0.9;
    }
    this.peopleTime = now;
  }

  // Kamera: normalde vinç + kule tepesi; Takım modunda iki kuleyi birden sığdırır;
  // kule yıkılınca uzaklaşır ve zemine kadar tüm yıkılışı gösterir.
  updateCamera(dt) {
    const lanes = this.lanes;
    let top, bottom, rate = 2.5;
    if (this.state === 'roundover' && this.crashLane) {
      top = Math.min(this.crashTop - 430, ...lanes.map((l) => l.topY - 430));  // üstte yazıya yer kalsın
      bottom = GROUND_Y + 150;
      rate = 2;
    } else {
      top = Math.min(...lanes.map((l) => l.topY - CRANE_GAP - 200));
      bottom = Math.max(...lanes.map((l) => l.topY + 250));
    }
    const span = Math.max(VH, bottom - top);
    const zoom = clamp(VH / span, 0.16, this.mode === 'versus' ? 0.82 : 1);  // Takım modunda iki kule rahat sığsın
    const viewH = VH / zoom;
    if (top + viewH > GROUND_Y + 150) top = GROUND_Y + 150 - viewH;
    const k = Math.min(1, dt * rate);
    this.zoom += (zoom - this.zoom) * k;
    this.camY += (top - this.camY) * k;
  }

  // Ev kuleye değdikten kısa bir süre sonra sıra geçer; kulenin tamamen durulması beklenmez.
  // Sonradan yıkılırsa suç son bırakana yazılır (bkz. update).
  updateFall(lane, dt) {
    const fi = lane.fallInfo;
    fi.t += dt;
    if (fi.landed) fi.after += dt;
    if ((fi.landed && fi.after > LAND_DELAY) || fi.t > 6) this.resolve(lane);
  }

  // Bir ev meydan zeminine değdiyse kule yıkılmış sayılır
  collapsed(lane) {
    const list = lane.blocks.concat(lane.falling ? [lane.falling] : []);
    return list.some((b) => b.bounds.max.y > BASE_TOP + 14);
  }

  resolve(lane) {
    const fi = lane.fallInfo;
    const p = this.player(lane.activeId);
    let pts = 0;
    let prevCount = lane.count;
    if (fi.bombed) {
      this.floaters.push({ text: 'Kule ayakta kaldı!', x: lane.pivotX, y: lane.topY - 60, color: '#fff', life: 1.8, size: 40 });
    } else if (lane.falling) {
      const b = lane.falling;
      lane.blocks.push(b);
      prevCount = lane.count;
      lane.count += b.plugin.floors || 1;   // dubleks 2 kat sayılır
      const ref = lane.prevTopRef;
      let ang = b.angle % (Math.PI / 2);
      if (ang > Math.PI / 4) ang -= Math.PI / 2;
      if (ang < -Math.PI / 4) ang += Math.PI / 2;
      const o = rotv(b.plugin.off, b.angle);
      const cx = b.position.x + o.x;
      const perfect = Math.abs(cx - ref.x) < PERFECT_PX && Math.abs(ang) < 0.06 && b.position.y < ref.y;
      const fl = b.plugin.floors || 1;
      pts = fl + (perfect ? 2 : 0);   // normal ev 1 / 3, dubleks 2 / 4
      if (perfect) {
        this.api.sfx.perfect();
        b.plugin.waveUntil = performance.now() + 2500;
        this.floaters.push({ text: `KUSURSUZ! +${pts}`, x: cx, y: b.position.y - 60, color: '#ffd23f', life: 1.8, size: 56 });
        for (let i = 0; i < 26; i++) {
          const a = Math.random() * Math.PI * 2, s = rand(120, 420);
          this.particles.push({ x: cx, y: b.position.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 200, life: rand(0.4, 0.9), color: pick(['#ffd23f', '#fff', b.plugin.color]), size: rand(3, 7) });
        }
        for (const pp of this.people) if (pp.lane === lane.id && Math.random() < 0.7) pp.jump = 1;
        if (p) this.perfects[p.id] = (this.perfects[p.id] || 0) + 1;
        if (p && this.usesCards() && this.cards[p.id] && this.cards[p.id].length < MAX_CARDS) {
          const card = pick(CARD_TYPES);
          this.cards[p.id].push(card);
          this.api.send(p.id, { toast: `Yeni gizli kart: ${CARDS[card].icon} ${CARDS[card].name}`, vibrate: [40, 40, 120] });
        }
      } else {
        this.floaters.push({ text: `+${pts}`, x: cx, y: b.position.y - 50, color: '#fff', life: 1.2, size: 40 });
      }
    }
    if (p) this.score[p.id] = (this.score[p.id] || 0) + pts;
    // 12, 24, 36… katı geçince destek (dubleks bir eşiği atlayabilir)
    const supportDue = !fi.bombed && lane.falling && Math.floor(prevCount / SUPPORT_EVERY) < Math.floor(lane.count / SUPPORT_EVERY);
    lane.falling = null;
    this.updateTop(lane);
    if (supportDue) this.buildSupport(lane);
    if (this.mode === 'friendly' || this.mode === 'solo') this.best = Math.max(this.best, lane.count);

    if (this.mode === 'versus' && lane.count >= VERSUS_TARGET) {
      this.teamWinsRound(lane.team, `${TEAMS[lane.team].name} ${VERSUS_TARGET} kata ulaştı!`);
      return;
    }
    this.nextTurn(lane);
  }

  updateTop(lane) {
    let top = { x: lane.x, y: BASE_TOP }, minY = BASE_TOP;
    for (const b of lane.blocks.concat(lane.decks)) {
      if (b.bounds.min.y < minY) {
        minY = b.bounds.min.y;
        const o = b.plugin.off ? rotv(b.plugin.off, b.angle) : { x: 0, y: 0 };
        top = { x: b.position.x + o.x, y: b.position.y + o.y };
      }
    }
    lane.topY = minY;
    lane.topRef = top;
  }

  // Kalas desteği: alttaki katlar sabitlenir, tepedeki evin hizasında (yerini değiştirmeden) düz bir zemin kurulur
  buildSupport(lane) {
    const M = this.M;
    if (!lane.blocks.length) return;
    for (const b of lane.blocks) if (!b.isStatic) { M.Body.setStatic(b, true); b.plugin.locked = true; }
    const byHeight = lane.blocks.slice().sort((a, b) => a.bounds.min.y - b.bounds.min.y);
    const top = byHeight[0];
    const T = 16;
    const deckW = Math.max(top.plugin.w || 200, 200) + 70;
    const topSurface = top.bounds.min.y;
    const o = rotv(top.plugin.off || { x: 0, y: 0 }, top.angle);
    const dx = top.position.x + o.x;
    const deck = M.Bodies.rectangle(dx, topSurface - T / 2, deckW, T, { isStatic: true, friction: 1, frictionStatic: 1.5 });
    deck.plugin = { deck: true, w: deckW, h: T };
    M.Composite.add(this.engine.world, deck);
    lane.decks.push(deck);

    // Eğik tepe ile düz zemin arasındaki boşluğa takoz
    const vs = top.vertices.filter((v) => v.y < top.position.y);
    const lv = vs.reduce((a, v) => (v.x < a.x ? v : a), vs[0]);
    const rv = vs.reduce((a, v) => (v.x > a.x ? v : a), vs[0]);
    const wedge = [lv, rv, { x: rv.x, y: topSurface }, { x: lv.x, y: topSurface }].map((v) => ({ x: v.x, y: v.y }));
    const below = byHeight[Math.min(2, byHeight.length - 1)];
    const yB = below.position.y;
    lane.supports.push({
      wedge,
      braces: [
        { x1: dx - deckW / 2 + 10, y1: topSurface - T / 2 + 4, x2: below.bounds.min.x - 2, y2: yB },
        { x1: dx + deckW / 2 - 10, y1: topSurface - T / 2 + 4, x2: below.bounds.max.x + 2, y2: yB },
      ],
    });
    this.updateTop(lane);

    this.api.sfx.thud(1);
    setTimeout(() => this.api.sfx.thud(0.8), 140);
    this.floaters.push({ text: '🪵 Kalas desteği!', x: dx, y: topSurface - 70, color: '#ffe0a8', life: 2, size: 46 });
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2, sp = rand(80, 300);
      this.particles.push({ x: dx + rand(-deckW / 2, deckW / 2), y: topSurface, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 150, life: rand(0.4, 0.9), color: pick(['#c98d52', '#e7c08a', '#9a6534']), size: rand(3, 6) });
    }
  }

  // ---------- Tur sonu ----------
  laneCrash(lane, blameId) {
    const p = this.player(blameId);
    const name = p ? p.name : 'Biri';
    this.crashLane = lane;
    this.crashTop = lane.topY;
    for (const l of this.lanes) { l.state = 'idle'; }
    if (this.mode === 'jealous') {
      if (p) this.score[p.id] = (this.score[p.id] || 0) - 1;
      this.roundMsg = { title: `${name} kuleyi yıktı!`, sub: `–1 puan · Kule ${lane.count} kata ulaştı`, color: p ? p.color : '#fff' };
    } else if (this.mode === 'versus') {
      const other = 1 - lane.team;
      this.teamWins[other]++;
      this.roundMsg = { title: `${TEAMS[other].name} turu aldı!`, sub: `${name} ${TEAMS[lane.team].name}'nın kulesini yıktı (${lane.count} kat)`, color: TEAMS[other].color };
    } else {
      this.lives--;
      this.best = Math.max(this.best, lane.count);
      const left = this.lives > 0 ? `Kalan hak: ${this.lives}` : 'Hakkınız bitti';
      this.roundMsg = { title: `Kule ${lane.count} katta yıkıldı`, sub: `${left} · En iyi: ${this.best} kat`, color: p ? p.color : '#fff' };
    }
    // Meydandaki insanlar kaçışır, balkondakiler panikler
    this.panicUntil = performance.now() + 4000;
    for (const pp of this.people) if (pp.lane === lane.id || Math.abs(pp.x - lane.x) < 700) pp.panic = rand(2.5, 4);
    this.setState('roundover', 4.6);
    this.api.sfx.crash();
    this.shake = 16;
    for (const pl of this.api.players()) this.api.vibrate(pl.id, pl.id === blameId ? [500] : [80]);
    this.sendViews();
  }

  teamWinsRound(team, title) {
    this.teamWins[team]++;
    for (const l of this.lanes) l.state = 'idle';
    this.roundMsg = { title, sub: `Skor: ${TEAMS[0].name} ${this.teamWins[0]} – ${this.teamWins[1]} ${TEAMS[1].name}`, color: TEAMS[team].color };
    this.api.sfx.win();
    for (const pp of this.people) if (pp.lane === this.lanes[team].id) pp.jump = 1;
    this.setState('roundover', 4);
    this.sendViews();
  }

  nextRoundOrOver() {
    let over;
    if (this.mode === 'jealous') over = this.round >= JEALOUS_ROUNDS;
    else if (this.mode === 'versus') over = Math.max(...this.teamWins) >= VERSUS_WINS;
    else over = this.lives <= 0;
    if (over) this.gameOver();
    else { this.round++; this.newRound(); }
  }

  gameOver() {
    this.setState('over');
    this.api.sfx.win();
    if (this.mode === 'jealous') {
      const ranking = this.ranking();
      const best = ranking.length ? ranking[0].score : 0;
      ranking.forEach((r, i) => {
        const win = r.score === best;
        this.api.send(r.id, { view: 'gameover', win, text: win ? 'Kazandın! 🏆' : `${i + 1}. oldun`, score: `${r.score} puan` });
      });
    } else if (this.mode === 'versus') {
      const w = this.teamWins[0] > this.teamWins[1] ? 0 : 1;
      this.winnerTeam = w;
      for (const p of this.api.players()) {
        const t = this.teamOf(p.id);
        this.api.send(p.id, { view: 'gameover', win: t === w, text: t === w ? `${TEAMS[w].name} kazandı! 🏆` : `${TEAMS[w].name} kazandı`, score: `${this.teamWins[0]} – ${this.teamWins[1]}` });
      }
    } else {
      this.newRecord = this.best > this.allTime;
      if (this.newRecord) { this.allTime = this.best; store.set(this.recordKey, this.best); }
      for (const p of this.api.players()) {
        this.api.send(p.id, { view: 'gameover', win: this.newRecord, text: this.newRecord ? 'Yeni rekor! 🏆' : 'Oyun bitti', score: `En iyi kule ${this.best} kat · Rekor ${this.allTime} kat` });
      }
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
    // Sırası gelen oyuncu çıkarsa sıranın nereden devam edeceğini önceden hesapla
    const resume = this.lanes.map((lane) => {
      const m = this.members(lane);
      const idx = m.indexOf(lane.activeId);
      return { lane, gone: lane.state === 'aim' && !ids.has(lane.activeId), kept: m.slice(0, Math.max(0, idx)).filter((id) => ids.has(id)).length };
    });

    this.order = this.order.filter((id) => ids.has(id));
    if (this.teams) this.teams = this.teams.map((t) => t.filter((id) => ids.has(id)));
    for (const p of players) {
      if (this.order.includes(p.id)) continue;
      this.order.push(p.id);
      this.score[p.id] = 0;
      this.perfects[p.id] = 0;
      this.cards[p.id] = this.usesCards() ? [pick(CARD_TYPES)] : [];
      if (this.teams) (this.teams[0].length <= this.teams[1].length ? this.teams[0] : this.teams[1]).push(p.id);
    }

    const enough = this.mode === 'solo' ? ids.has(this.soloId)
      : this.mode === 'versus' ? this.teams.every((t) => t.length > 0)
      : this.mode === 'jealous' ? this.order.length >= 2 : this.order.length >= 1;
    if (!enough) {
      if (this.state === 'abort') return;
      this.setState('abort');
      this.abortTimer = setTimeout(() => this.api.backToLobby(), 3000);
      return;
    }
    if (this.state === 'play') {
      for (const r of resume) {
        if (!r.gone) continue;
        r.lane.lastIdx = r.kept - 1;
        r.lane.activeId = null;
        this.nextTurn(r.lane);
      }
    }
    this.sendViews();
  }

  // ---------- Telefonlara durum ----------
  sendViews() {
    if (!this.cards || !this.lanes) return;
    for (const p of this.api.players()) {
      if (!this.isParticipant(p.id)) {
        const solo = this.player(this.soloId);
        this.api.send(p.id, { view: 'spectate', text: `${solo ? solo.name : 'Biri'} tek başına kule yapıyor. İzle, sonra sıra sende!` });
        continue;
      }
      const lane = this.laneOf(p.id);
      if (!lane) continue;
      const laneState = this.state === 'play' ? lane.state : this.state;
      const isActive = this.state === 'play' && lane.activeId === p.id;
      const a = this.player(lane.activeId);
      const opp = this.mode === 'versus' ? this.lanes.find((l) => l !== lane) : lane;
      const canCard = this.usesCards() && this.state === 'play' && opp && opp.state === 'aim'
        && opp.activeId !== p.id && !opp.cardsPlayed.has(p.id) && (this.cards[p.id] || []).length > 0;

      let title = '', titleColor = '#fff', sub = '';
      if (this.state === 'intro') {
        title = this.mode === 'jealous' ? `Tur ${this.round}/${JEALOUS_ROUNDS}` : this.mode === 'versus' ? `Tur ${this.round}` : `${LIVES - this.lives + 1}. deneme`;
        sub = 'Başlıyor…';
      } else if (this.state === 'roundover' && this.roundMsg) {
        title = this.roundMsg.title; titleColor = this.roundMsg.color; sub = this.roundMsg.sub;
      } else if (laneState === 'fall') {
        title = 'Ev düşüyor…';
      } else if (laneState === 'aim' && !isActive && a) {
        title = this.mode === 'versus' ? `Takım arkadaşın ${a.name} oynuyor` : `Sıra ${a.name}'de`;
        titleColor = a.color;
        if (this.mode === 'jealous') sub = canCard ? 'Bir kart oynayıp onu sabote edebilirsin 😈' : (this.cards[p.id] || []).length ? 'Bu tur kartını oynadın' : 'Kusursuz yerleştir, kart kazan';
        else if (this.mode === 'versus') sub = canCard ? 'Rakip takımın evini sabote edebilirsin 😈' : 'Kusursuz yerleştir, kart kazan';
        else sub = 'Birlikte en yükseğe! Sıranı bekle.';
      }

      let info, scoreText;
      if (this.mode === 'jealous') { info = `${MODE_NAMES.jealous} · Tur ${this.round}/${JEALOUS_ROUNDS}`; scoreText = `${this.score[p.id] || 0} puan`; }
      else if (this.mode === 'versus') { const t = lane.team; info = `${TEAMS[t].name} · ${this.teamWins[t]}–${this.teamWins[1 - t]}`; scoreText = `${lane.count}/${VERSUS_TARGET} kat`; }
      else { info = `${MODE_NAMES[this.mode]} · Hak ${'❤'.repeat(Math.max(0, this.lives))}`; scoreText = `En iyi ${this.best} kat`; }

      const hint = isActive && laneState === 'aim'
        ? 'Evin tam ortaya geldiği anda bas. Kusursuz yerleştirme +3 puan' + (this.usesCards() ? ' ve yeni kart!' : '!')
        : this.usesCards() ? (this.mode === 'versus' ? 'Kartlar rakip takımın sırasında oynanır. Kimse kartlarını göremez.' : 'Kartlar başkasının sırasında oynanır. Kimse senin kartlarını göremez.')
          : this.mode === 'solo' ? `Her ${SOLO_EVENT_EVERY} katta Kule ruhu sana bir kart oynar!` : 'Bu modda kart yok. Kuleyi birlikte koruyun.';

      this.api.send(p.id, {
        view: 'tower', color: p.color, state: laneState, active: isActive,
        activeName: a ? a.name : '', activeColor: a ? a.color : '#fff',
        timer: isActive && laneState === 'aim' ? lane.timer : 0,
        title, titleColor, sub, info, scoreText, hint,
        showCards: this.usesCards(),
        cards: (this.cards[p.id] || []).map((t) => ({ type: t, ...CARDS[t] })),
        canCard,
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
    if (!this.engine || !this.lanes) return;
    const c = this.ctx, { s, ox, oy } = this.view;
    const z = this.zoom;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Gökyüzü: yükseldikçe kararır, yıldızlar çıkar
    const alt = clamp(-this.camY / 3200, 0, 1);
    this.alt = alt;
    const g = c.createLinearGradient(0, 0, 0, innerHeight);
    g.addColorStop(0, mix('#6ec3f0', '#060a1c', alt));
    g.addColorStop(1, mix('#cdeefc', '#1b2a5a', alt));
    c.fillStyle = g;
    c.fillRect(0, 0, innerWidth, innerHeight);
    if (alt > 0.3) {
      c.fillStyle = `rgba(255,255,255,${(alt - 0.3) * 1.2})`;
      for (const st of this.stars) c.fillRect(st.x * innerWidth, st.y * innerHeight, st.s, st.s);
    }

    const sh = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    c.save();
    c.translate(ox + (VW * s) / 2 + sh, oy + sh * 0.5);
    c.scale(s * z, s * z);
    c.translate(-800, -this.camY);
    const halfW = VW / z / 2 + 200;

    // Bulutlar (paralaks)
    c.fillStyle = `rgba(255,255,255,${0.55 * (1 - alt)})`;
    for (const cl of this.clouds) {
      const y = cl.y + this.camY * 0.4;
      c.beginPath();
      c.ellipse(cl.x, y, cl.r * 1.8, cl.r * 0.55, 0, 0, Math.PI * 2);
      c.ellipse(cl.x + cl.r * 0.7, y - cl.r * 0.3, cl.r, cl.r * 0.6, 0, 0, Math.PI * 2);
      c.fill();
    }

    this.drawGround(c, 800 - halfW, 800 + halfW);
    for (const lane of this.lanes) this.drawPlinth(c, lane);

    // Evler
    const now = performance.now();
    for (const b of this.M.Composite.allBodies(this.engine.world)) {
      if (b.plugin && b.plugin.house) this.drawHouseAt(c, b.position.x, b.position.y, b.angle, b.plugin, now);
    }

    // Kalas destekleri
    for (const lane of this.lanes) {
      for (const sp of lane.supports) {
        const w = sp.wedge;
        c.fillStyle = '#a8713e';
        c.beginPath(); c.moveTo(w[0].x, w[0].y); for (let i = 1; i < w.length; i++) c.lineTo(w[i].x, w[i].y); c.closePath(); c.fill();
        for (const br of sp.braces) drawPlankBetween(c, br.x1, br.y1, br.x2, br.y2, 12);
      }
      for (const d of lane.decks) {
        c.save(); c.translate(d.position.x, d.position.y); c.rotate(d.angle);
        drawPlank(c, d.plugin.w, d.plugin.h);
        c.restore();
      }
    }

    // Meydandaki insanlar (kulenin önünden geçerler)
    const people = this.people.slice().sort((a, b) => a.depth - b.depth);
    for (const p of people) {
      drawPerson(c, p.x, GROUND_Y + 4 + p.depth, p.H, { ...p.look, phase: p.phase, facing: p.dir, panic: p.panic > 0, jump: p.jump });
    }

    // Vinçler ve sallanan evler
    for (const lane of this.lanes) this.drawCrane(c, lane, halfW, now);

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
      c.font = `900 ${f.size / Math.max(0.5, z)}px system-ui, sans-serif`;
      c.lineWidth = 8; c.strokeStyle = 'rgba(0,0,0,.55)';
      c.strokeText(f.text, f.x, f.y);
      c.fillStyle = f.color;
      c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;
    c.restore();

    this.drawHud(c);
  }

  drawGround(c, x0, x1) {
    // Çimen ve arnavut kaldırımlı meydan
    c.fillStyle = '#6aa84f';
    c.fillRect(x0, GROUND_Y + 30, x1 - x0, 4000);
    const g = c.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + 40);
    g.addColorStop(0, '#c9bfae'); g.addColorStop(1, '#a89c87');
    c.fillStyle = g;
    c.fillRect(x0, GROUND_Y, x1 - x0, 32);
    c.strokeStyle = 'rgba(90,75,55,.25)'; c.lineWidth = 1.5;
    for (let row = 0; row < 3; row++) {
      const y = GROUND_Y + 4 + row * 10;
      c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke();
      for (let x = Math.floor(x0 / 18) * 18 + (row % 2) * 9; x < x1; x += 18) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 10); c.stroke(); }
    }
    c.fillStyle = '#5b9443';
    c.fillRect(x0, GROUND_Y + 32, x1 - x0, 6);
    // Ağaçlar ve sokak lambaları
    for (const d of this.decor) {
      if (d.x < x0 - 100 || d.x > x1 + 100) continue;
      const y = GROUND_Y + 2;
      if (d.kind === 'tree') {
        c.fillStyle = '#7a5532'; c.fillRect(d.x - 5 * d.s, y - 60 * d.s, 10 * d.s, 60 * d.s);
        c.fillStyle = '#4e8f3a';
        c.beginPath(); c.arc(d.x, y - 85 * d.s, 34 * d.s, 0, Math.PI * 2); c.arc(d.x - 22 * d.s, y - 66 * d.s, 24 * d.s, 0, Math.PI * 2); c.arc(d.x + 22 * d.s, y - 66 * d.s, 24 * d.s, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,.12)';
        c.beginPath(); c.arc(d.x - 10 * d.s, y - 96 * d.s, 14 * d.s, 0, Math.PI * 2); c.fill();
      } else {
        c.fillStyle = '#2f3440'; c.fillRect(d.x - 3, y - 95, 6, 95);
        c.fillRect(d.x - 10, y - 6, 20, 6);
        c.fillStyle = (this.alt || 0) > 0.4 ? '#ffe08a' : '#f5f1e0';
        c.beginPath(); c.arc(d.x, y - 100, 9, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#2f3440'; c.fillRect(d.x - 10, y - 112, 20, 5);
      }
    }
  }

  drawPlinth(c, lane) {
    const x = lane.x;
    c.fillStyle = '#8f8a80';
    c.fillRect(x - BASE_W / 2 - 24, GROUND_Y - 10, BASE_W + 48, 10);
    c.fillStyle = '#6e6a62';
    c.fillRect(x - BASE_W / 2, BASE_TOP, BASE_W, PLINTH_H - 10);
    c.fillStyle = '#b3ada1';
    c.fillRect(x - BASE_W / 2, BASE_TOP, BASE_W, 5);
    c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = 1.5;
    for (let xx = x - BASE_W / 2 + 40; xx < x + BASE_W / 2; xx += 40) { c.beginPath(); c.moveTo(xx, BASE_TOP + 5); c.lineTo(xx, BASE_TOP + PLINTH_H - 10); c.stroke(); }
    if (lane.team !== null) {
      // Takım bayrağı
      const t = TEAMS[lane.team];
      c.fillStyle = '#3a3f4b'; c.fillRect(x - BASE_W / 2 - 40, GROUND_Y - 150, 5, 150);
      c.fillStyle = t.color;
      c.beginPath(); c.moveTo(x - BASE_W / 2 - 35, GROUND_Y - 150); c.lineTo(x - BASE_W / 2 + 25, GROUND_Y - 135); c.lineTo(x - BASE_W / 2 - 35, GROUND_Y - 120); c.closePath(); c.fill();
    }
  }

  drawCrane(c, lane, halfW, now) {
    const pv = this.pivot(lane);
    const span = this.mode === 'versus' ? 370 : halfW;
    const x0 = (this.mode === 'versus' ? lane.x : 800) - span, x1 = (this.mode === 'versus' ? lane.x : 800) + span;
    c.fillStyle = lane.team !== null ? TEAMS[lane.team].color : '#f2b51d';
    c.fillRect(x0, pv.y - 46, x1 - x0, 26);
    c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 3;
    for (let x = x0; x < x1; x += 40) {
      c.beginPath(); c.moveTo(x, pv.y - 46); c.lineTo(x + 20, pv.y - 20); c.lineTo(x + 40, pv.y - 46); c.stroke();
    }
    c.fillStyle = '#2b2f3d';
    roundRect(c, pv.x - 34, pv.y - 26, 68, 30, 6); c.fill();

    if (lane.state === 'aim' || this.state === 'intro') {
      const pose = lane.state === 'aim' ? this.hangPose(lane) : null;
      const end = pose ? pose.ropeEnd : { x: pv.x, y: pv.y + ROPE };
      // Kusursuz hizalama kılavuzu
      if (pose) {
        c.strokeStyle = 'rgba(255,255,255,.25)';
        c.setLineDash([8, 10]); c.lineWidth = 2;
        c.beginPath(); c.moveTo(lane.topRef.x, lane.topY - 10); c.lineTo(lane.topRef.x, pv.y + ROPE); c.stroke();
        c.setLineDash([]);
      }
      c.strokeStyle = '#1d1f29'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(pv.x, pv.y); c.lineTo(end.x, end.y); c.stroke();
      if (pose) {
        this.drawHouseAt(c, pose.x, pose.y, pose.angle, { ...lane.spec, off: { x: 0, y: 0 }, ice: lane.effects.ice, bomb: lane.effects.bomb }, now);
        c.fillStyle = '#1d1f29';
        c.beginPath(); c.arc(end.x, end.y, 7, 0, Math.PI * 2); c.fill();
      }
    }
  }

  // Gövde konumu (kütle merkezi) ve açısıyla evi çizer
  drawHouseAt(c, x, y, angle, info, now) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    if (info.off) c.translate(info.off.x, info.off.y);
    if (info.shape === 'arch') {
      drawArch(c, info.w, info.h, { accent: info.color });
    } else {
      drawHouse(c, info.w, info.h, {
        kind: info.kind, wall: info.wall, accent: info.color, seed: info.seed,
        shape: info.shape === 'inverted' ? 'inverted' : 'rect',
        ice: info.ice, bomb: info.bomb, night: (this.alt || 0) > 0.6, t: now / 1000,
        wave: info.waveUntil > now, panic: this.panicUntil > now,
      });
    }
    c.restore();
  }

  // ---------- HUD ----------
  drawHud(c) {
    const W = innerWidth;
    c.textBaseline = 'middle';
    if (this.mode === 'versus') this.drawVersusHud(c);
    else if (this.mode === 'jealous') this.drawJealousHud(c);
    else this.drawCoopHud(c);

    // Üst orta: sıra ve süre (tek kuleli modlar)
    const lane0 = this.lanes[0];
    const a = this.player(lane0.activeId);
    if (this.mode !== 'versus' && this.state === 'play' && a && (lane0.state === 'aim' || lane0.state === 'fall')) {
      c.textAlign = 'center';
      c.font = '900 40px system-ui, sans-serif';
      c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,.45)';
      c.strokeText(`Sıra: ${a.name}`, W / 2, 46);
      c.fillStyle = a.color;
      c.fillText(`Sıra: ${a.name}`, W / 2, 46);
      if (lane0.state === 'aim') this.timerBar(c, W / 2, 76, 320, lane0.timer / AIM_TIME, a.color);
    }
    // Sağ üst: kat sayısı (tek kuleli modlar)
    if (this.mode !== 'versus') {
      c.textAlign = 'right';
      c.font = '900 46px system-ui, sans-serif';
      c.fillStyle = '#fff';
      c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,.4)';
      c.strokeText(`${lane0.count}`, W - 30, 48);
      c.fillText(`${lane0.count}`, W - 30, 48);
      c.font = '600 16px system-ui, sans-serif';
      c.fillStyle = 'rgba(255,255,255,.85)';
      c.fillText('kat', W - 30, 84);
    }

    const cx = W / 2, cy = innerHeight / 2;
    if (this.state === 'intro') {
      const t = this.mode === 'jealous' ? `Tur ${this.round}` : this.mode === 'versus' ? `Tur ${this.round}` : `${LIVES - this.lives + 1}. deneme`;
      const sub = this.mode === 'versus' ? `İlk ${VERSUS_TARGET} kata çıkan ya da rakibi yıkan turu alır` : a ? `İlk ev: ${a.name}` : '';
      banner(c, cx, cy * 0.7, t, '#fff', 100, `${MODE_NAMES[this.mode]} · ${sub}`);
    } else if (this.state === 'roundover' && this.roundMsg) {
      banner(c, cx, 150, this.roundMsg.title, this.roundMsg.color, 56, this.roundMsg.sub);
    } else if (this.state === 'over') {
      this.drawOver(c);
    } else if (this.state === 'abort') {
      banner(c, cx, cy, 'Yeterli oyuncu kalmadı', '#fff', 60, 'Lobiye dönülüyor…');
    }
  }

  timerBar(c, x, y, w, f, color) {
    f = clamp(f, 0, 1);
    c.fillStyle = 'rgba(0,0,0,.35)';
    roundRect(c, x - w / 2, y, w, 10, 5); c.fill();
    c.fillStyle = f < 0.25 ? '#ff3b6b' : color;
    roundRect(c, x - w / 2, y, w * f, 10, 5); c.fill();
  }

  panel(c, x, y, w, h) {
    c.fillStyle = 'rgba(8,12,24,.62)';
    roundRect(c, x, y, w, h, 18); c.fill();
  }

  drawJealousHud(c) {
    const rows = this.order.map((id) => ({ id, p: this.player(id) })).filter((r) => r.p);
    const bw = 300, rh = 46, lane = this.lanes[0];
    this.panel(c, 20, 20, bw, 58 + rows.length * rh);
    c.font = '700 18px system-ui, sans-serif'; c.textAlign = 'left';
    c.fillStyle = 'rgba(255,255,255,.7)';
    c.fillText(`${MODE_NAMES.jealous} · Tur ${this.round}/${JEALOUS_ROUNDS}`, 38, 48);
    rows.forEach((r, i) => {
      const y = 92 + i * rh;
      const isA = r.id === lane.activeId && this.state === 'play';
      if (isA) { c.fillStyle = 'rgba(255,255,255,.12)'; roundRect(c, 28, y - 19, bw - 16, 38, 10); c.fill(); }
      c.fillStyle = r.p.color;
      c.beginPath(); c.arc(48, y, 11, 0, Math.PI * 2); c.fill();
      c.textAlign = 'left'; c.fillStyle = '#fff';
      c.font = `${isA ? 800 : 600} 20px system-ui, sans-serif`;
      c.fillText((isA ? '▶ ' : '') + r.p.name, 68, y);
      const nc = (this.cards[r.id] || []).length;
      for (let k = 0; k < nc; k++) { c.fillStyle = 'rgba(255,255,255,.75)'; roundRect(c, bw - 62 - k * 18, y - 11, 13, 22, 3); c.fill(); }
      c.textAlign = 'right'; c.font = '800 22px system-ui, sans-serif'; c.fillStyle = '#fff';
      c.fillText(this.score[r.id] || 0, bw, y);
    });
  }

  drawCoopHud(c) {
    const ids = this.mode === 'solo' ? [this.soloId] : this.order;
    const rows = ids.map((id) => ({ id, p: this.player(id) })).filter((r) => r.p);
    const bw = 320, rh = 40, lane = this.lanes[0];
    this.panel(c, 20, 20, bw, 128 + rows.length * rh);
    c.textAlign = 'left';
    c.font = '800 19px system-ui, sans-serif'; c.fillStyle = '#fff';
    c.fillText(MODE_NAMES[this.mode], 38, 48);
    c.font = '700 18px system-ui, sans-serif';
    c.fillStyle = '#ff6b8a';
    c.fillText('❤'.repeat(Math.max(0, this.lives)) + '♡'.repeat(Math.max(0, LIVES - this.lives)), 38, 80);
    c.fillStyle = 'rgba(255,255,255,.8)';
    c.textAlign = 'right';
    c.fillText(`En iyi: ${Math.max(this.best, lane.count)} kat`, bw, 80);
    c.fillText(`Rekor: ${this.allTime} kat`, bw, 108);
    c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,.6)';
    c.fillText('★ kusursuz', 38, 108);
    c.textAlign = 'left';
    rows.forEach((r, i) => {
      const y = 140 + i * rh;
      const isA = r.id === lane.activeId && this.state === 'play';
      if (isA) { c.fillStyle = 'rgba(255,255,255,.12)'; roundRect(c, 28, y - 17, bw - 16, 34, 10); c.fill(); }
      c.fillStyle = r.p.color; c.beginPath(); c.arc(48, y, 10, 0, Math.PI * 2); c.fill();
      c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = `${isA ? 800 : 600} 19px system-ui, sans-serif`;
      c.fillText((isA ? '▶ ' : '') + r.p.name, 68, y);
      c.textAlign = 'right'; c.fillStyle = '#ffd23f'; c.font = '700 18px system-ui, sans-serif';
      c.fillText(`★ ${this.perfects[r.id] || 0}`, bw, y);
    });
  }

  drawVersusHud(c) {
    const W = innerWidth;
    c.textAlign = 'center';
    c.font = '700 18px system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.35)';
    const head = `${MODE_NAMES.versus} · Tur ${this.round} · ${VERSUS_WINS} tur alan kazanır`;
    c.strokeText(head, W / 2, 26); c.fillText(head, W / 2, 26);
    c.font = '900 44px system-ui, sans-serif';
    const sc = `${this.teamWins[0]} – ${this.teamWins[1]}`;
    c.strokeText(sc, W / 2, 66);
    c.fillStyle = '#fff'; c.fillText(sc, W / 2, 66);

    this.lanes.forEach((lane, i) => {
      const t = TEAMS[lane.team];
      const bw = 330, x = i === 0 ? 20 : W - 20 - bw;
      const ids = this.teams[lane.team];
      this.panel(c, x, 20, bw, 92 + ids.length * 34);
      c.fillStyle = t.color; roundRect(c, x, 20, bw, 8, 4); c.fill();
      c.textAlign = 'left'; c.font = '800 21px system-ui, sans-serif'; c.fillStyle = t.color;
      c.fillText(t.name, x + 18, 52);
      c.textAlign = 'right'; c.fillStyle = '#fff'; c.font = '900 24px system-ui, sans-serif';
      c.fillText(`${lane.count}/${VERSUS_TARGET}`, x + bw - 18, 52);
      if (lane.state === 'aim') this.timerBar(c, x + bw / 2, 72, bw - 36, lane.timer / AIM_TIME, t.color);
      ids.forEach((id, k) => {
        const p = this.player(id); if (!p) return;
        const y = 106 + k * 34;
        const isA = id === lane.activeId && this.state === 'play';
        c.fillStyle = p.color; c.beginPath(); c.arc(x + 30, y, 9, 0, Math.PI * 2); c.fill();
        c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = `${isA ? 800 : 600} 18px system-ui, sans-serif`;
        c.fillText((isA ? '▶ ' : '') + p.name, x + 48, y);
        const nc = (this.cards[id] || []).length;
        for (let q = 0; q < nc; q++) { c.fillStyle = 'rgba(255,255,255,.75)'; roundRect(c, x + bw - 30 - q * 16, y - 10, 11, 20, 3); c.fill(); }
      });
    });
  }

  drawOver(c) {
    const W = innerWidth, H = innerHeight, cx = W / 2, cy = H / 2;
    c.fillStyle = 'rgba(5,7,13,.75)';
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    if (this.mode === 'jealous') {
      const rk = this.ranking();
      const best = rk.length ? rk[0].score : 0;
      const winners = rk.filter((r) => r.score === best).map((r) => r.p.name).join(' & ');
      c.font = '900 80px system-ui, sans-serif';
      c.fillStyle = rk.length ? rk[0].p.color : '#fff';
      c.fillText(`${winners} kazandı!`, cx, cy - 170);
      c.font = '700 30px system-ui, sans-serif';
      rk.slice(0, 8).forEach((r, i) => { c.fillStyle = r.p.color; c.fillText(`${i + 1}. ${r.p.name} — ${r.score} puan`, cx, cy - 80 + i * 44); });
    } else if (this.mode === 'versus') {
      const w = this.winnerTeam ?? 0;
      c.font = '900 84px system-ui, sans-serif';
      c.fillStyle = TEAMS[w].color;
      c.fillText(`${TEAMS[w].name} kazandı!`, cx, cy - 90);
      c.font = '800 54px system-ui, sans-serif'; c.fillStyle = '#fff';
      c.fillText(`${this.teamWins[0]} – ${this.teamWins[1]}`, cx, cy);
      c.font = '600 24px system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,.75)';
      c.fillText(this.teams[w].map((id) => (this.player(id) || {}).name).filter(Boolean).join(' · '), cx, cy + 60);
    } else {
      c.font = '900 84px system-ui, sans-serif';
      c.fillStyle = this.newRecord ? '#ffd23f' : '#fff';
      c.fillText(this.newRecord ? 'Yeni rekor! 🏆' : 'Oyun bitti', cx, cy - 150);
      c.font = '800 46px system-ui, sans-serif'; c.fillStyle = '#fff';
      c.fillText(`En iyi kule: ${this.best} kat`, cx, cy - 60);
      c.font = '600 26px system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,.75)';
      c.fillText(`Bu ekrandaki rekor: ${this.allTime} kat`, cx, cy - 10);
      const ids = this.mode === 'solo' ? [this.soloId] : this.order;
      ids.forEach((id, i) => {
        const p = this.player(id); if (!p) return;
        c.fillStyle = p.color; c.font = '700 26px system-ui, sans-serif';
        c.fillText(`${p.name} — ★ ${this.perfects[id] || 0} kusursuz, ${this.score[id] || 0} puan`, cx, cy + 50 + i * 38);
      });
    }
    c.font = '500 22px system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,.7)';
    c.fillText('Yönetici telefonundan “Tekrar oyna” ya da “Menüye dön”ü seçebilir', cx, H - 70);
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
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.fillText(sub, x, y + size * 0.55 + 6);
  }
}

function rotv(v, a) {
  const cs = Math.cos(a), sn = Math.sin(a);
  return { x: v.x * cs - v.y * sn, y: v.x * sn + v.y * cs };
}

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

function roundRect(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
