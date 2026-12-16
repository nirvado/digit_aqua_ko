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

const sprites = new Map(); // id -> HTMLImageElement (3D 물고기 시트가 있으면)

export function loadSprite(id, url) {
  const img = new Image();
  img.onload = () => sprites.set(id, img);
  img.src = url;
}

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
    this.baseLen = clamp(18 + sp.lengthCm * 1.1, 16, 140) * this.z;
    this.len = this.baseLen * aq.sizeScale;
  }

  update(dt, aq, mates) {
    const sp = this.sp;
    this.len = this.baseLen * aq.sizeScale;
    // 목표 수심대 안에 머물기 (섞어 풀기면 바다 전체가 범위)
    const [d0, d1] = aq.rangeOf(sp);
    const top = aq.depthToY(d0);
    const bot = aq.depthToY(d1);
    const bottomFish = sp.bottom ? aq.depthToY(aq.mixDepth ? aq.seaDepth : d1) - 10 : null;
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
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.phase += dt * (2 + Math.abs(this.vx) / 12);

    // 화면 밖으로 나가면 반대편에서
    const m = this.len * 2;
    if (this.x < -m) this.x = aq.w + m;
    if (this.x > aq.w + m) this.x = -m;
  }

  draw(g, aq) {
    const sp = this.sp;
    const dir = this.vx < 0 ? -1 : 1;
    const L = this.len;
    const [hRatio, tailRatio] = BODY[sp.body] || BODY.torpedo;
    const H = L * hRatio;
    const wag = Math.sin(this.phase) * 0.35;
    const fog = clamp((1.15 - this.z) * 0.9 + aq.darkness * 0.5, 0, 0.75);

    g.save();
    g.translate(this.x, this.y);
    g.scale(dir, 1);
    g.globalAlpha = 1 - fog * 0.75;

    const img = sprites.get(sp.id);
    if (img) {
      const w = L * 1.3, h = w * (img.height / img.width);
      g.rotate(wag * 0.08);
      g.drawImage(img, -w / 2, -h / 2, w, h);
    } else if (sp.body === 'ribbon') {
      // 갈치처럼 긴 몸: 물결치는 띠
      g.strokeStyle = sp.colors[1];
      g.lineWidth = Math.max(2, L * 0.07);
      g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const px = L * 0.6 - t * L * 1.4;
        const py = Math.sin(this.phase - t * 5) * L * 0.06 * t;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      g.stroke();
      g.fillStyle = '#111';
      g.beginPath(); g.arc(L * 0.52, -L * 0.012, Math.max(1.2, L * 0.02), 0, TAU); g.fill();
    } else {
      // 꼬리
      const tx = -L * 0.48;
      g.fillStyle = sp.colors[0];
      g.beginPath();
      g.moveTo(tx + L * 0.06, 0);
      g.lineTo(tx - L * tailRatio, -L * tailRatio * 0.7 + wag * L * 0.12);
      g.lineTo(tx - L * tailRatio * 0.75, wag * L * 0.12);
      g.lineTo(tx - L * tailRatio, L * tailRatio * 0.7 + wag * L * 0.12);
      g.closePath();
      g.fill();
      // 몸통: 등은 짙게, 배는 밝게
      const grad = g.createLinearGradient(0, -H / 2, 0, H / 2);
      grad.addColorStop(0, sp.colors[0]);
      grad.addColorStop(1, sp.colors[1]);
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(0, 0, L * 0.5, H / 2, 0, 0, TAU);
      g.fill();
      // 무늬
      g.save();
      g.clip();
      g.globalAlpha *= 0.35;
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
      // 등지느러미
      g.fillStyle = sp.colors[0];
      g.globalAlpha *= 0.8;
      g.beginPath();
      g.moveTo(-L * 0.15, -H * 0.42);
      g.quadraticCurveTo(L * 0.02, -H * 0.85, L * 0.15, -H * 0.4);
      g.fill();
      // 눈
      g.globalAlpha = 1 - fog * 0.6;
      g.fillStyle = '#f4f4f0';
      g.beginPath(); g.arc(L * 0.33, -H * 0.1, Math.max(1.5, L * 0.045), 0, TAU); g.fill();
      g.fillStyle = '#111';
      g.beginPath(); g.arc(L * 0.34, -H * 0.1, Math.max(1, L * 0.025), 0, TAU); g.fill();
    }

    g.restore();
  }

  hit(px, py) {
    return Math.abs(px - this.x) < this.len * 0.6 && Math.abs(py - this.y) < this.len * 0.4;
  }
}

export class Aquarium {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.fish = [];
    this.groups = new Map();
    this.sizeScale = 1; // 종이 많을 때 물고기를 작게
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
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = r.width;
    this.h = r.height;
  }

  get meta() { return habitatMeta(this.habitat); }

  /** 이 종이 머무는 수심 범위 [m, m] */
  rangeOf(sp) {
    if (this.mixDepth) return [2, this.seaDepth * 0.97];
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
    for (const f of this.fish) f.y = this.homeY(f.sp);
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
    this.fish.sort((a, b) => a.z - b.z);
    this.fit();
  }

  // 물고기가 많을수록 작게 그려 화면이 메워지지 않게
  fit() {
    const n = this.fish.length;
    this.sizeScale = n > 300 ? 0.45 : n > 150 ? 0.6 : n > 80 ? 0.8 : 1;
  }

  remove(id) {
    this.fish = this.fish.filter((f) => f.sp.id !== id);
    this.groups.delete(id);
    this.fit();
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

  step(dt) {
    this.time += dt;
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
