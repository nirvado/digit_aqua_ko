// 캔버스 수족관: 바다 배경, 물고기(무리 짓기), 카메라(수심). 외부 라이브러리 없이 2D 캔버스로 그려요.
import { habitatMeta } from './catalog.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mix(hexA, hexB, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hexA), b = p(hexB);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
}

// 몸 모양: [길이 대비 높이, 꼬리 크기]
const BODY = {
  torpedo: [0.26, 0.32], slim: [0.2, 0.3], oval: [0.36, 0.34], deep: [0.48, 0.34],
  chunky: [0.4, 0.3], disc: [0.7, 0.26], flat: [0.42, 0.22], ribbon: [0.07, 0.08],
};

// 도감의 몸길이는 최대 기록이라, 흔히 보는 다 자란 크기로 이만큼 줄여 그려요(모든 종에 같은 비율)
const ADULT = 0.6;

const sprites = new Map(); // id -> HTMLImageElement (3D 물고기 시트가 있으면)

// 바다 배경 그림(해역마다 한 장, assets/backgrounds/<해역>.jpg). 전체 바다는 남해 그림을 씀.
const backgrounds = new Map();
function background(code) {
  const key = code || 'south';
  let img = backgrounds.get(key);
  if (!img) {
    img = new Image();
    img.src = `assets/backgrounds/${key}.jpg`;
    backgrounds.set(key, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

export function loadSprite(id, url) {
  const img = new Image();
  img.onload = () => sprites.set(id, img);
  img.src = url;
}

// 시트가 없는 종: 임시 모양을 한 번만 그려 두고(머리가 오른쪽, 정지 자세) 시트 그림과 똑같이 띠로 움직여요
const shapes = new Map();
function shapeSprite(sp) {
  let c = shapes.get(sp.id);
  if (c) return c;
  const L = 220;
  const [hRatio, tailRatio] = BODY[sp.body] || BODY.torpedo;
  const H = L * hRatio;
  const ribbon = sp.body === 'ribbon';
  const W = ribbon ? L * 1.5 : L * (1.06 + tailRatio);
  const Hc = ribbon ? L * 0.16 : Math.max(H * 1.9, L * tailRatio * 1.6);
  c = document.createElement('canvas');
  c.width = Math.ceil(W);
  c.height = Math.ceil(Hc);
  const g = c.getContext('2d');
  if (ribbon) {
    const th = L * 0.075;
    const grad = g.createLinearGradient(0, Hc / 2 - th / 2, 0, Hc / 2 + th / 2);
    grad.addColorStop(0, sp.colors[0]);
    grad.addColorStop(1, sp.colors[1]);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(4, Hc / 2);                                   // 꼬리 끝(가늘게)
    g.quadraticCurveTo(W * 0.5, Hc / 2 - th * 0.75, W - th * 0.6, Hc / 2 - th / 2);
    g.quadraticCurveTo(W, Hc / 2, W - th * 0.6, Hc / 2 + th / 2);
    g.quadraticCurveTo(W * 0.5, Hc / 2 + th * 0.75, 4, Hc / 2);
    g.fill();
    g.fillStyle = '#111';
    g.beginPath(); g.arc(W - th * 0.9, Hc / 2 - th * 0.12, th * 0.16, 0, TAU); g.fill();
  } else {
    g.translate(W - L * 0.53, Hc / 2);                     // 몸통 가운데
    const tx = -L * 0.48;
    g.fillStyle = sp.colors[0];
    g.beginPath();                                         // 꼬리
    g.moveTo(tx + L * 0.06, 0);
    g.lineTo(tx - L * tailRatio, -L * tailRatio * 0.7);
    g.lineTo(tx - L * tailRatio * 0.75, 0);
    g.lineTo(tx - L * tailRatio, L * tailRatio * 0.7);
    g.closePath();
    g.fill();
    g.beginPath();                                         // 등지느러미
    g.moveTo(-L * 0.15, -H * 0.42);
    g.quadraticCurveTo(L * 0.02, -H * 0.85, L * 0.15, -H * 0.4);
    g.fill();
    const grad = g.createLinearGradient(0, -H / 2, 0, H / 2); // 몸통: 등은 짙게, 배는 밝게
    grad.addColorStop(0, sp.colors[0]);
    grad.addColorStop(1, sp.colors[1]);
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(0, 0, L * 0.5, H / 2, 0, 0, TAU);
    g.fill();
    g.save();                                              // 무늬
    g.clip();
    g.globalAlpha = 0.35;
    g.fillStyle = sp.colors[sp.pattern === 'stripe' ? 1 : 0];
    if (sp.pattern === 'bars') for (let i = -2; i <= 2; i++) g.fillRect(i * L * 0.16 - L * 0.03, -H, L * 0.06, H * 2);
    if (sp.pattern === 'stripe') g.fillRect(-L * 0.5, -H * 0.08, L, H * 0.12);
    if (sp.pattern === 'spots' || sp.pattern === 'mottled') {
      const n = sp.pattern === 'spots' ? 7 : 12;
      for (let i = 0; i < n; i++) {
        const a = (i * 2.399) % TAU, r = (i / n) * 0.9;
        g.beginPath();
        g.arc(Math.cos(a) * r * L * 0.4, Math.sin(a) * r * H * 0.4, L * (sp.pattern === 'spots' ? 0.025 : 0.05), 0, TAU);
        g.fill();
      }
    }
    g.restore();
    g.fillStyle = '#f4f4f0';                               // 눈
    g.beginPath(); g.arc(L * 0.33, -H * 0.1, L * 0.045, 0, TAU); g.fill();
    g.fillStyle = '#111';
    g.beginPath(); g.arc(L * 0.34, -H * 0.1, L * 0.025, 0, TAU); g.fill();
  }
  shapes.set(sp.id, c);
  return c;
}

// 헤엄 동작: [몸이 옆으로 휘는 각(꼬리 끝, 라디안), 위아래 물결(길이 대비), 몸에 실리는 물결 수, 머리 쪽이 얼마나 덜 움직이는지]
function swimStyle(sp, aspect) {
  if (sp.view === 'top') return [0, 0.03, 1.0, 1.2];                           // 위에서 본 넙치·가자미·홍어: 몸 가장자리만 너울
  if (sp.body === 'ribbon' || aspect > 5.5) return [0.55, 0.045, 1.6, 1.1];   // 장어·갈치: 온몸이 물결
  if (sp.bottom || sp.body === 'flat') return [0.25, 0.04, 1.0, 1.4];         // 가자미·가오리: 위아래로 너울
  if (sp.body === 'chunky' || sp.body === 'disc') return [0.6, 0.016, 0.6, 2.4]; // 통통한 몸: 꼬리만
  return [0.75, 0.022, 0.75, 1.9];                                            // 보통: 뒤쪽 절반과 꼬리
}

// 여행(해안을 따라 이동)에서 오가는 구간. deep: 0 = 수면이 보이는 얕은 곳, 1 = 어두운 깊은 곳. depth = 이 구간에 나오는 종의 서식 수심(m, 임시값)
export const TRAVEL_ZONES = [
  { id: 'shore', ko: '연안 얕은 곳', depth: [0, 12], deep: 0 },
  { id: 'reef', ko: '암반·연산호 지대', depth: [10, 45], deep: 0.45 },
  { id: 'deep', ko: '깊은 바다', depth: [40, 500], deep: 1 },
];

class Fish {
  constructor(sp, aq, group) {
    this.sp = sp;
    this.group = group;
    this.z = rand(0.55, 1.15);           // 깊이감(앞뒤): 크기·속도·흐림
    this.x = rand(0, aq.w);
    this.y = aq.homeY(sp);
    this.dir = Math.random() < 0.5 ? -1 : 1;
    this.vx = this.dir * sp.speed * rand(25, 40) * this.z;
    this.vy = 0;
    this.phase = rand(0, TAU);
    this.flat = sp.view === 'top';       // 바닥에 붙어 사는 종(위에서 본 그림)
    if (this.flat) {
      this.u = Math.random();            // 바닥의 앞뒤 자리(0 = 멀리, 1 = 가까이)
      this.z = lerp(0.5, 1.15, this.u);
      this.rest = rand(0, 12);           // 남은 쉬는 시간(초)
      this.glide = 0;
      this.vx = 0;
      this.y = aq.floorY(this.u);
    }
    this.len = this.size(aq);
  }

  /** 화면에 그릴 몸길이(px): 실제 몸길이 × 화면 배율 × 앞뒤 거리 */
  size(aq) { return Math.max(5, this.sp.lengthCm * ADULT * aq.pxPerCm * this.z); }

  // 바닥에 붙어 사는 종: 대부분 가만히 있다가 가끔 바닥을 스치듯 조금 옮겨 가요
  updateFlat(dt, aq) {
    const sp = this.sp;
    const maxV = sp.speed * 45 * this.z;
    let target = 0;
    if (this.rest > 0) {
      this.rest -= dt;
      if (this.rest <= 0) { this.glide = rand(3, 8); if (Math.random() < 0.4) this.dir *= -1; }
    } else {
      this.glide -= dt;
      target = this.dir * maxV * 0.6;
      if (this.glide <= 0) this.rest = rand(8, 25);
    }
    this.vx = lerp(this.vx, target, Math.min(1, dt * 1.5));
    this.x += this.vx * dt;
    const home = aq.mode === 'section' ? aq.floorY(this.u) : aq.depthToY(Math.min(sp.depth[1], aq.seaDepth)) - 6 + this.u * 30;
    this.y = lerp(this.y, home, Math.min(1, dt * 2));
    this.phase += dt * (0.4 + Math.abs(this.vx) / 10);
    const m = this.len * 2;
    if (this.x < -m) this.x = aq.w + m;
    if (this.x > aq.w + m) this.x = -m;
  }

  // 여행 중: 지금 구간의 수심에 사는 종만 보여요. 새로 나올 물고기는 진행 방향(오른쪽) 화면 밖에서 들어오고, 빠질 물고기는 서서히 사라져요
  travelStep(dt, aq) {
    const tv = aq.travel, zd = tv.zone.depth, d = this.sp.depth;
    const on = d[0] <= zd[1] && d[1] >= zd[0];
    if (this.vis == null) this.vis = on ? 1 : 0;
    if (on && this.vis <= 0) {
      this.x = aq.w + this.len + rand(0, aq.w * 0.9);
      if (!this.flat) this.y = aq.homeY(this.sp);
      this.vis = 1;
    } else if (on) this.vis = Math.min(1, this.vis + dt / 2);
    else this.vis = Math.max(0, this.vis - dt / 3);
    this.x -= tv.speed * dt * (this.flat ? lerp(0.75, 1.1, this.u) : this.z); // 가까운 것일수록 빨리 흘러감
  }

  update(dt, aq, mates) {
    const sp = this.sp;
    this.len = this.size(aq);
    if (aq.travel) this.travelStep(dt, aq); else this.vis = 1;
    if (this.flat) return this.updateFlat(dt, aq);
    // 목표 수심대 안에 머물기 (섞어 풀기면 바다 전체가 범위)
    const [d0, d1] = aq.rangeOf(sp);
    const top = aq.depthToY(d0);
    const bot = aq.depthToY(d1);
    const bottomFish = sp.bottom ? aq.depthToY(aq.mixDepth || aq.travel ? aq.seaDepth : d1) - 10 : null;
    let ay = 0;
    if (bottomFish != null) ay += (bottomFish - this.y) * 0.8;
    else if (this.y < top) ay += (top - this.y) * 0.6;
    else if (this.y > bot) ay += (bot - this.y) * 0.6;
    ay += Math.sin(this.phase * 0.3) * 6;

    // 무리 짓기(같은 종끼리): 가까운 동료 쪽으로 모이고 방향을 맞춤
    if (sp.school && mates.length > 1) {
      let cx = 0, cy = 0, n = 0, avx = 0;
      for (const m of mates) {
        if (m === this) continue;
        const dx = m.x - this.x, dy = m.y - this.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 220 * 220) {
          cx += m.x; cy += m.y; avx += m.vx; n++;
          if (d2 < 22 * 22) { this.x -= dx * 0.02; this.y -= dy * 0.04; }
        }
      }
      if (n) {
        ay += (cy / n - this.y) * 0.5;
        this.vx = lerp(this.vx, avx / n, 0.02);
        this.vx += Math.sign(cx / n - this.x) * 0.5;
      }
    }

    // 가끔 방향 바꾸기
    if (Math.random() < 0.0015 * dt * 60 && !sp.school) this.vx *= -1;

    const maxV = sp.speed * 45 * this.z;
    this.vx = clamp(this.vx, -maxV, maxV);
    if (Math.abs(this.vx) < maxV * 0.35) this.vx = Math.sign(this.vx || 1) * maxV * 0.35;
    this.vy = lerp(this.vy, ay * 0.12, 0.05);
    this.dir = this.vx < 0 ? -1 : 1;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.phase += dt * (2 + Math.abs(this.vx) / 12);

    // 화면 밖으로 나가면 반대편에서
    const m = this.len * 2;
    if (this.x < -m) this.x = aq.w + m;
    if (this.x > aq.w + m) this.x = -m;
  }

  /**
   * 그림 한 장을 세로 띠로 나눠 헤엄치게 그려요(머리 = 오른쪽 띠, 꼬리 = 왼쪽 띠).
   * 몸은 화면 안쪽·바깥쪽으로 휘므로 옆에서 보면 그 자리의 띠가 좁아지고(cos), 꼬리 쪽으로 갈수록 크게 휘어요.
   * 여기에 작은 위아래 물결을 더해 꼬리지느러미가 살랑이게 해요.
   */
  draw(g, aq) {
    const sp = this.sp;
    const dir = this.dir;
    const vis = this.vis ?? 1;
    if (vis <= 0.01) return;
    const fog = clamp((1.15 - this.z) * 0.9 + aq.darkness * 0.5, 0, 0.75);
    const sheet = sprites.get(sp.id);
    const img = sheet || shapeSprite(sp);
    const w = this.len * (sheet ? 1.04 : img.width / 220);
    const h = w * (img.height / img.width);
    const [bend, wave, turns, stiff] = swimStyle(sp, img.width / img.height);
    const n = Math.round(clamp(w / 7, 10, aq.fish.length > 250 ? 16 : 56)); // 큰 물고기일수록 띠를 잘게
    const sw = img.width / n;
    const dw = w / n;
    const speedK = clamp(Math.abs(this.vx) / (sp.speed * 45 * this.z || 1), this.flat ? 0.08 : 0.45, 1); // 느릴 땐 작게 흔듦

    // 띠를 먼저 따로 둔 판(scratch)에 불투명하게 이어 그린 뒤 한 번에 옮겨요 — 반투명한 띠가 겹쳐 이음매가 보이지 않게
    const padY = wave * w + 2;
    const bw = w + 4, bh = h + padY * 2;
    const board = aq.scratches.find((b) => b.c.width >= bw * aq.dpr && b.c.height >= bh * aq.dpr) || aq.scratches[aq.scratches.length - 1];
    const sc = board.c;
    const k = Math.min(aq.dpr, sc.width / bw, sc.height / bh);
    const c = board.g;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, Math.ceil(bw * k) + 2, Math.ceil(bh * k) + 2);
    c.setTransform(k, 0, 0, k, 0, 0);
    let x = bw - 2;                                          // 머리 끝에서 꼬리 쪽으로 이어 붙임
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;                               // 0 = 머리, 1 = 꼬리
      const env = Math.pow(t, stiff);
      const a = this.phase - t * turns * TAU;
      const ww = dw * Math.cos(bend * speedK * env * Math.sin(a));
      const dy = wave * speedK * w * env * Math.sin(a - 0.9);
      x -= ww;
      c.drawImage(img, img.width - (i + 1) * sw, 0, sw, img.height, x - 0.5, padY + dy, ww + 1, h);
    }

    g.save();
    g.translate(this.x, this.y);
    if (this.flat) {
      // 바닥에 누운 몸을 비스듬히 내려다본 모습: 위에서 본 그림을 위아래로 눌러 그리고, 밑에 옅은 그림자
      const sq = aq.mode === 'section' ? 0.34 + 0.14 * this.u : 0.4;
      g.fillStyle = 'rgba(0,20,35,0.22)';
      g.beginPath();
      g.ellipse(w * 0.02, h * sq * 0.16, w * 0.44, h * sq * 0.42, 0, 0, TAU);
      g.fill();
      g.scale(dir, sq);
    } else {
      g.scale(dir, 1);
      g.rotate(clamp(this.vy / 60, -0.2, 0.2));             // 오르내릴 때 몸을 살짝 기울임
    }
    g.globalAlpha = (1 - fog * 0.3) * vis;
    g.drawImage(sc, 0, 0, bw * k, bh * k, -bw / 2, -bh / 2, bw, bh);
    g.restore();
  }

  hit(px, py) {
    return Math.abs(px - this.x) < this.len * 0.55 && Math.abs(py - this.y) < Math.max(8, this.len * (this.flat ? 0.2 : 0.3));
  }
}

export class Aquarium {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.fish = [];
    this.groups = new Map();
    this.viewM = 8; // 화면 가로에 담기는 바다 폭(m). 물고기는 실제 몸길이 비율 그대로 그려요(작을수록 당겨 찍은 화면)
    // 물고기 한 마리를 띠로 조립하는 판. 판이 크면 옮겨 그릴 때마다 느려서, 물고기 크기에 맞는 판을 골라 써요
    this.scratches = [[256, 160], [640, 400], [1600, 1000]].map(([w, h]) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return { c, g: c.getContext('2d') };
    });
    this.dpr = 1;
    this.travel = null; // 여행 중이면 { x, speed, zone, deep, hold }
    this.mixDepth = false; // true = 서식 수심과 상관없이 섞어서 헤엄침
    this.habitat = null;
    this.camera = { depth: 0, span: 120, target: null }; // depth = 화면 맨 위의 수심(m), span = 화면에 보이는 수심 폭
    this.mode = 'section'; // section = 해역 단면 전체를 한 화면에 / camera = 카메라가 실제 수심을 따라감
    this.particles = Array.from({ length: 120 }, () => ({ x: Math.random(), y: Math.random(), r: rand(0.5, 2), v: rand(3, 10) }));
    this.bubbles = [];
    this.fade = 0; // 0 = 보임, 1 = 검정
    this.time = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = r.width;
    this.h = r.height;
  }

  get meta() { return habitatMeta(this.habitat); }

  /** 실제 1cm 가 화면에서 몇 px 인지 */
  get pxPerCm() { return this.w / (this.viewM * 100); }

  /** 화면 폭(m)을 바꿔 당겨 찍거나 넓게 찍기 */
  setView(m) { this.viewM = clamp(Number(m) || 8, 1, 40); }

  /** 단면 화면에서 바닥(모래)의 y. u: 0 = 먼 쪽, 1 = 가까운 쪽 */
  floorY(u = 0.5) {
    const top = this.travel?.floorTop ?? (this.meta.floor || 0.66) + 0.05;
    return this.h * lerp(top, 0.95, u * u);
  }

  /** 이 종이 머무는 수심 범위 [m, m] */
  rangeOf(sp) {
    if (this.mixDepth || this.travel) return [2, this.seaDepth * 0.97];
    const d1 = Math.min(sp.depth[1], this.seaDepth);
    return [Math.min(sp.depth[0], d1), d1];
  }

  homeY(sp) {
    const [a, b] = this.rangeOf(sp);
    return this.depthToY(rand(a, b));
  }

  /** 수심대로 ↔ 섞어서 */
  setMix(on) {
    this.mixDepth = !!on;
    for (const f of this.fish) if (!f.flat) f.y = this.homeY(f.sp);
  }
  get seaDepth() { return this.meta.maxDepth; }

  // 수심(m) ↔ 화면 y
  depthToY(d) {
    if (this.mode === 'section') {
      // 단면: 위쪽(얕은 곳)을 넓게 보이도록 제곱근으로 눌러 담음
      const t = Math.sqrt(clamp(d, 0, this.seaDepth) / this.seaDepth);
      return lerp(this.h * 0.08, this.h * 0.92, t);
    }
    return ((d - this.camera.depth) / this.camera.span) * this.h;
  }

  yToDepth(y) {
    if (this.mode === 'section') {
      const t = clamp((y - this.h * 0.08) / (this.h * 0.84), 0, 1);
      return t * t * this.seaDepth;
    }
    return this.camera.depth + (y / this.h) * this.camera.span;
  }

  get darkness() {
    if (this.travel) return this.travel.deep * 0.55;
    const mid = this.mode === 'section' ? this.seaDepth * 0.3 : this.camera.depth + this.camera.span / 2;
    return clamp(mid / 400, 0, 0.9) * (1.1 - this.meta.light * 0.3);
  }

  waterAt(y) {
    const d = this.yToDepth(y);
    return mix(this.meta.water[0], this.meta.water[1], clamp(d / Math.max(this.seaDepth, 150), 0, 1));
  }

  setHabitat(code) { this.habitat = code; }

  clear() { this.fish = []; this.groups.clear(); }

  /** 종 하나를 count 마리 풀어놓기 */
  release(sp, count) {
    const list = this.groups.get(sp.id) || [];
    for (let i = 0; i < count; i++) {
      const f = new Fish(sp, this, sp.id);
      if (sp.school && list.length) { const lead = list[0]; f.x = lead.x + rand(-60, 60); f.y = lead.y + rand(-30, 30); f.vx = lead.vx; }
      list.push(f);
      this.fish.push(f);
    }
    this.groups.set(sp.id, list);
    this.sortFish();
  }

  // 그리는 순서: 바닥에 누운 종을 먼저(먼 것부터), 그 위에 헤엄치는 종(먼 것부터)
  sortFish() { this.fish.sort((a, b) => (b.flat - a.flat) || (a.z - b.z)); }

  remove(id) {
    this.fish = this.fish.filter((f) => f.sp.id !== id);
    this.groups.delete(id);
  }

  counts() {
    const out = {};
    for (const [id, list] of this.groups) out[id] = list.length;
    return out;
  }

  fishAt(px, py) {
    for (let i = this.fish.length - 1; i >= 0; i--) if (this.fish[i].hit(px, py)) return this.fish[i].sp;
    return null;
  }

  // 카메라를 수심 from → to 로 sec 초 동안 내리기
  descend(from, to, sec, span = 60) {
    this.travel = null;
    this.mode = 'camera';
    this.camera = { depth: from - span / 2, span, target: { from, to, sec, t: 0 } };
    // 물고기를 새 좌표계에 다시 놓기
    for (const f of this.fish) f.y = this.homeY(f.sp);
  }

  section() {
    this.mode = 'section';
    this.camera.target = null;
    for (const f of this.fish) f.y = this.homeY(f.sp);
  }

  /** 여행 시작: 해안을 따라 옆으로 흘러가며 얕은 곳·암반·깊은 곳을 무작위로 오가요. speed = 화면이 흐르는 빠르기(px/초) */
  startTravel(speed = 45) {
    this.section();
    const zone = TRAVEL_ZONES[0];
    this.travel = { x: 0, speed, zone, deep: zone.deep, hold: rand(14, 22), floorTop: null };
    for (const f of this.fish) { f.vis = null; if (!f.flat) f.y = this.homeY(f.sp); }
  }

  stopTravel() {
    this.travel = null;
    for (const f of this.fish) { f.vis = 1; f.y = f.flat ? this.floorY(f.u) : this.homeY(f.sp); }
  }

  /** 여행 중 다른 구간으로 옮기기(id 를 안 주면 지금과 다른 구간을 무작위로) */
  travelTo(id) {
    const tv = this.travel;
    if (!tv) return;
    const others = TRAVEL_ZONES.filter((z) => z !== tv.zone);
    tv.zone = TRAVEL_ZONES.find((z) => z.id === id) || others[Math.floor(Math.random() * others.length)];
    tv.hold = rand(16, 30);
  }

  step(dt) {
    this.time += dt;
    const tv = this.travel;
    if (tv) {
      tv.x += tv.speed * dt;
      if ((tv.hold -= dt) <= 0) this.travelTo();
      tv.deep += clamp(tv.zone.deep - tv.deep, -dt / 9, dt / 9); // 구간 사이는 몇 초에 걸쳐 천천히 오르내림
    }
    const c = this.camera;
    if (this.mode === 'camera' && c.target) {
      const tg = c.target;
      tg.t = Math.min(tg.sec, tg.t + dt);
      const k = tg.t / tg.sec;
      const ease = k * k * (3 - 2 * k);
      const before = c.depth;
      c.depth = lerp(tg.from, tg.to, ease) - c.span / 2;
      // 카메라가 내려간 만큼 물고기도 화면에서 위로 (세계에 고정)
      const dy = ((c.depth - before) / c.span) * this.h;
      for (const f of this.fish) f.y -= dy;
    }
    for (const list of this.groups.values()) for (const f of list) f.update(dt, this, list);
    for (const p of this.particles) { p.y -= (p.v * dt) / this.h; if (p.y < 0) { p.y = 1; p.x = Math.random(); } }
    if (Math.random() < dt * 1.5) this.bubbles.push({ x: rand(0, this.w), y: this.h + 10, r: rand(2, 5) });
    for (const b of this.bubbles) { b.y -= 40 * dt; b.x += Math.sin(this.time * 2 + b.r) * 0.3; }
    this.bubbles = this.bubbles.filter((b) => b.y > -10);
  }

  drawBackground() {
    const g = this.g, w = this.w, h = this.h;
    const img = background(this.habitat);
    if (img && this.travel) return this.drawTravel(img);
    if (img) {
      // 배경 그림을 화면에 꽉 차게. 카메라가 수심을 따라갈 땐 그림을 조금 키워 수심만큼 위아래로 옮기고 깊을수록 어둡게
      const cam = this.mode === 'camera';
      const k = Math.max(w / img.naturalWidth, h / img.naturalHeight) * (cam ? 1.3 : 1);
      const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
      const t = cam ? clamp((this.camera.depth + this.camera.span / 2) / this.seaDepth, 0, 1) : 0.5;
      g.drawImage(img, (w - dw) / 2, (h - dh) * t, dw, dh);
      if (cam) { g.fillStyle = `rgba(1,10,24,${clamp(this.darkness * 0.95, 0, 0.85)})`; g.fillRect(0, 0, w, h); }
      return;
    }
    const grad = g.createLinearGradient(0, 0, 0, h);
    for (let i = 0; i <= 4; i++) grad.addColorStop(i / 4, this.waterAt((h * i) / 4));
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    // 수면 근처 빛줄기
    const surfaceY = this.depthToY(0);
    const rayStrength = clamp(1 - this.yToDepth(0) / 60, 0, 1) * this.meta.light;
    if (rayStrength > 0.02) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const x = ((i + 0.5) / 7) * w + Math.sin(this.time * 0.2 + i) * 40;
        const gr = g.createLinearGradient(0, surfaceY, 0, surfaceY + h * 0.8);
        gr.addColorStop(0, `rgba(200,240,255,${0.12 * rayStrength})`);
        gr.addColorStop(1, 'rgba(200,240,255,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(x - 20, surfaceY);
        g.lineTo(x + 20, surfaceY);
        g.lineTo(x + 140, surfaceY + h * 0.8);
        g.lineTo(x - 40, surfaceY + h * 0.8);
        g.fill();
      }
      g.restore();
    }

    // 해저
    const floorY = this.depthToY(this.seaDepth);
    if (floorY < h + 40) {
      g.fillStyle = mix(this.meta.water[1], '#3a3328', 0.5);
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 20) g.lineTo(x, floorY + Math.sin(x * 0.013) * 14 + Math.sin(x * 0.041) * 6);
      g.lineTo(w, h);
      g.fill();
      // 해초
      g.strokeStyle = mix(this.meta.water[0], '#3f7a3a', 0.6);
      g.lineWidth = 3;
      for (let i = 0; i < 18; i++) {
        const x = (i / 18) * w + 15;
        g.beginPath();
        g.moveTo(x, floorY + 6);
        for (let k = 1; k <= 6; k++) g.lineTo(x + Math.sin(this.time * 0.8 + i + k * 0.6) * 6, floorY - k * 14 - (i % 3) * 6);
        g.stroke();
      }
    }
  }

  // 여행 배경: 배경 그림을 좌우로 뒤집어 가며 이어 붙여 끝없이 흘려보내요. 깊은 구간일수록 그림을 키워 수면을 화면 밖으로 밀고 어둡게 해요
  drawTravel(img) {
    const g = this.g, w = this.w, h = this.h, tv = this.travel;
    const d = tv.deep * tv.deep * (3 - 2 * tv.deep);
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight) * lerp(1, 1.5, d);
    const dw = Math.round(img.naturalWidth * k), dh = img.naturalHeight * k;
    const y = (h - dh) * d;
    tv.floorTop = (y + dh * ((this.meta.floor || 0.66) + 0.05)) / h;
    const cut = Math.round(img.naturalWidth * 0.008), sw = img.naturalWidth - cut * 2;
    const off = tv.x % (dw * 2);
    for (let x = -off, n = 0; x < w; x += dw, n++) {
      if (x + dw < 0) continue;
      // 그림 양끝의 어두운 테두리는 잘라내고 이어요
      if (n % 2) { g.save(); g.translate(x + dw, 0); g.scale(-1, 1); g.drawImage(img, cut, 0, sw, img.naturalHeight, -1, y, dw + 2, dh); g.restore(); }
      else g.drawImage(img, cut, 0, sw, img.naturalHeight, x - 1, y, dw + 2, dh);
    }
    if (d > 0.01) { g.fillStyle = `rgba(2,16,40,${0.62 * d})`; g.fillRect(0, 0, w, h); }
    // 얕은 곳에서 일렁이는 빛줄기
    const ray = (1 - d) * this.meta.light;
    if (ray > 0.05) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 9; i++) {
        const x = ((((i + 0.5) / 9) * w * 1.4 - tv.x * 0.25) % (w * 1.4) + w * 1.4) % (w * 1.4) - w * 0.2 + Math.sin(this.time * 0.25 + i * 1.7) * 30;
        const a = 0.07 * ray * (0.6 + 0.4 * Math.sin(this.time * 0.6 + i * 2.3));
        const gr = g.createLinearGradient(0, 0, 0, h * 0.85);
        gr.addColorStop(0, `rgba(210,245,255,${a})`);
        gr.addColorStop(1, 'rgba(210,245,255,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(x - 18, 0); g.lineTo(x + 22, 0); g.lineTo(x + 170, h * 0.85); g.lineTo(x - 30, h * 0.85);
        g.fill();
      }
      g.restore();
    }
  }

  drawOverlay() {
    const g = this.g;
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (const p of this.particles) { g.beginPath(); g.arc(p.x * this.w, p.y * this.h, p.r, 0, TAU); g.fill(); }
    g.strokeStyle = 'rgba(220,245,255,0.5)';
    for (const b of this.bubbles) { g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.stroke(); }
    // 가장자리 어둡게
    const v = g.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.3, this.w / 2, this.h / 2, this.w * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(0,0,0,${0.35 + this.darkness * 0.3})`);
    g.fillStyle = v;
    g.fillRect(0, 0, this.w, this.h);
    if (this.fade > 0) { g.fillStyle = `rgba(0,0,0,${this.fade})`; g.fillRect(0, 0, this.w, this.h); }
  }

  render() {
    this.drawBackground();
    for (const f of this.fish) f.draw(this.g, this);
    this.drawOverlay();
  }

  start(onFrame) {
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      onFrame && onFrame(dt);
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
}
