import { HABITATS, habitatMeta, filterSpecies, defaultCount } from './catalog.js';
import { Aquarium, loadSprite } from './aquarium.js';
import { buildScene, MODES } from './scene.js';
import { ScenePlayer } from './player.js';
import { CanvasRecorder, download } from './recorder.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

// ?data=catalog 이면 도감 분류에서 만든 파일(src/data/fish.catalog.json)로
const dataName = new URLSearchParams(location.search).get('data') === 'catalog' ? 'fish.catalog.json' : 'fish.json';
const data = await fetch(`src/data/${dataName}`).then((r) => r.json());
const species = data.species;
const byId = new Map(species.map((s) => [s.id, s]));
for (const s of species) if (s.sheet) loadSprite(s.id, s.sheet);

const aq = new Aquarium($('tank'));
const recorder = new CanvasRecorder($('tank'));
const player = new ScenePlayer(aq, byId, {
  onSegment: (seg, i, n) => { $('sceneInfo').textContent = `${i + 1}/${n} · ${seg.habitatKo}${seg.zoneKo ? ' · ' + seg.zoneKo : ''} · ${seg.durationSec}초`; refreshCounts(); },
});

const state = { filter: [], query: '' };

// ── 바다 고르기 ──
function seaButtons() {
  const box = $('seaButtons');
  box.innerHTML = '';
  for (const code of [null, ...Object.keys(HABITATS)]) {
    const b = el('button', { textContent: habitatMeta(code).ko, className: aq.habitat === code ? 'on' : '' });
    b.onclick = () => { player.stop(); aq.setHabitat(code); aq.section(); seaButtons(); hud(); };
    box.append(b);
  }
}

// ── 물고기 목록 ──
function habitatFilter() {
  const box = $('habitatFilter');
  box.innerHTML = '';
  for (const [code, m] of Object.entries(HABITATS)) {
    const b = el('button', { textContent: m.ko, className: state.filter.includes(code) ? 'on' : 'ghost' });
    b.onclick = () => {
      state.filter = state.filter.includes(code) ? state.filter.filter((c) => c !== code) : [...state.filter, code];
      habitatFilter();
      speciesList();
    };
    box.append(b);
  }
}

function visibleSpecies() {
  const q = state.query.trim();
  return filterSpecies(species, { habitats: state.filter })
    .filter((s) => !q || s.ko.includes(q) || s.en.toLowerCase().includes(q.toLowerCase()));
}

function speciesList() {
  const ul = $('speciesList');
  ul.innerHTML = '';
  const counts = aq.counts();
  for (const s of visibleSpecies()) {
    const name = el('div', { className: 'name', innerHTML: `${s.ko}<small>${s.habitats.map((h) => HABITATS[h].ko).join('·')} · ${s.depth[0]}–${s.depth[1]}m</small>` });
    name.onclick = () => showCard(s);
    const count = el('span', { className: 'count', textContent: counts[s.id] || '' });
    const add = el('button', { textContent: '+', title: '풀어놓기' });
    add.onclick = () => { player.stop(); aq.release(s, s.school ? 3 : 1); refreshCounts(); };
    const li = el('li', {}, name, count, add);
    li.oncontextmenu = (e) => { e.preventDefault(); aq.remove(s.id); refreshCounts(); };
    ul.append(li);
  }
}

function refreshCounts() { speciesList(); hud(); }

function hud() {
  const total = aq.fish.length;
  const sea = habitatMeta(aq.habitat).ko;
  $('hud').textContent = `${sea} · 물고기 ${total}마리${aq.mode === 'camera' ? ` · 수심 ${Math.round(aq.camera.depth + aq.camera.span / 2)}m` : ''}`;
}

function showCard(s) {
  const c = $('card');
  c.hidden = false;
  c.innerHTML = `<h3>${s.ko}</h3><div class="muted">${s.en} · <i>${s.sci}</i></div>
    <dl><dt>서식지</dt><dd>${s.habitats.map((h) => HABITATS[h].ko).join(', ')}</dd>
    <dt>수심</dt><dd>${s.depth[0]}–${s.depth[1]} m</dd>
    <dt>몸길이</dt><dd>약 ${s.lengthCm} cm</dd>
    <dt>무리</dt><dd>${s.school ? '무리 지어 다님' : '혼자 또는 소수'}</dd>
    ${s.notes ? `<dt>특징</dt><dd>${s.notes}</dd>` : ''}</dl>`;
  clearTimeout(showCard.t);
  showCard.t = setTimeout(() => (c.hidden = true), 8000);
}

$('search').oninput = (e) => { state.query = e.target.value; speciesList(); };
$('releaseAll').onclick = () => { player.stop(); for (const s of visibleSpecies()) if (!aq.groups.has(s.id)) aq.release(s, defaultCount(s)); refreshCounts(); };
$('clearTank').onclick = () => { player.stop(); aq.clear(); refreshCounts(); };
$('tank').onclick = (e) => {
  const r = e.target.getBoundingClientRect();
  const s = aq.fishAt(e.clientX - r.left, e.clientY - r.top);
  if (s) showCard(s);
};

// ── 장면(3단계) ──
for (const [k, v] of Object.entries(MODES)) $('mode').append(el('option', { value: k, textContent: v }));
for (const [k, v] of Object.entries(HABITATS)) $('depthHabitat').append(el('option', { value: k, textContent: v.ko }));
const syncModeUI = () => {
  $('depthHabitatWrap').hidden = $('mode').value !== 'depth';
  $('totalWrap').hidden = $('mode').value !== 'longform';
};
$('mode').onchange = syncModeUI;
syncModeUI();

function currentScene() {
  // 수조에 물고기가 있으면 그 물고기들로, 비어 있으면 보이는 목록 전체로
  const inTank = Object.keys(aq.counts());
  return buildScene({
    mode: $('mode').value,
    species,
    selected: inTank.length ? inTank : visibleSpecies().map((s) => s.id),
    habitat: $('depthHabitat').value,
    segmentSec: Number($('segSec').value) || 20,
    totalSec: (Number($('totalMin').value) || 120) * 60,
  });
}

$('playScene').onclick = () => player.play(currentScene());
$('stopScene').onclick = () => { player.stop(); $('sceneInfo').textContent = ''; };
$('exportScene').onclick = () => {
  const scene = currentScene();
  download(new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' }), `scene_${scene.mode}.json`);
};
$('record').onclick = async () => {
  const b = $('record');
  if (recorder.active) { await recorder.stop(`aquarium_${Date.now()}.webm`); b.textContent = '● 녹화'; b.className = 'ghost'; }
  else { recorder.start(30); b.textContent = '■ 녹화 멈추고 저장'; b.className = 'rec'; }
};

// 처음 화면: 전체 바다에 모든 물고기
seaButtons();
habitatFilter();
const crowd = species.length > 40 ? 0.25 : 1;
if (species.length > 40) aq.sizeScale = 0.5;
for (const s of species) aq.release(s, Math.max(1, Math.round(defaultCount(s) * crowd)));
refreshCounts();
let hudT = 0;
aq.start((dt) => { player.tick(dt); if ((hudT += dt) > 0.5) { hudT = 0; hud(); } });
