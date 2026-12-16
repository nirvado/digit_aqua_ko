// 장면 명세를 수족관에서 재생: 구간마다 해역·카메라·물고기를 바꾸고, 사이를 검정으로 부드럽게 이어요.
export class ScenePlayer {
  constructor(aq, speciesById, { onSegment } = {}) {
    this.aq = aq;
    this.byId = speciesById;
    this.onSegment = onSegment;
    this.scene = null;
  }

  play(scene, { speed = 1 } = {}) {
    this.scene = scene;
    this.speed = speed;
    this.order = [];
    const laps = scene.loop ? scene.loop.laps : 1;
    for (let l = 0; l < laps; l++) this.order.push(...scene.segments);
    this.i = -1;
    this.t = 0;
    this.elapsed = 0;
    this.next();
  }

  stop() { this.scene = null; this.aq.fade = 0; }

  next() {
    this.i++;
    const total = this.scene.loop ? this.scene.loop.trimToSec : Infinity;
    if (this.i >= this.order.length || this.elapsed >= total) { this.stop(); return; }
    const seg = this.order[this.i];
    this.t = 0;
    const aq = this.aq;
    aq.clear();
    aq.setHabitat(seg.habitat);
    aq.mixDepth = !!this.scene.mixDepth && seg.camera.type !== 'descend';
    aq.section();
    const crowd = seg.species.length > 100 ? 0.2 : seg.species.length > 40 ? 0.35 : 1; // 종이 많은 구간은 마릿수를 줄여 화면이 메워지지 않게
    for (const { id, count } of seg.species) {
      const sp = this.byId.get(id);
      if (sp) aq.release(sp, Math.max(1, Math.round(count * crowd)));
    }
    if (seg.camera.type === 'descend') aq.descend(seg.camera.fromDepth, seg.camera.toDepth, seg.durationSec / this.speed);
    this.onSegment && this.onSegment(seg, this.i, this.order.length);
  }

  tick(dt) {
    if (!this.scene) return;
    const seg = this.order[this.i];
    this.t += dt * this.speed;
    this.elapsed += dt * this.speed;
    const fadeSec = (this.scene.loop && this.scene.loop.crossfadeSec) || 1.2;
    const left = seg.durationSec - this.t;
    this.aq.fade = this.t < fadeSec ? 1 - this.t / fadeSec : left < fadeSec ? 1 - left / fadeSec : 0;
    if (left <= 0) this.next();
  }
}
