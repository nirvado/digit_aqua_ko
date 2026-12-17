import { HABITATS, DEPTH_ZONES, habitatMeta, filterSpecies, defaultCount } from './catalog.js';
import { Aquarium, loadSprite } from './aquarium.js';
import { buildScene, MODES } from './scene.js';
import { ScenePlayer } from './player.js';
import { CanvasRecorder, download } from './recorder.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

const data = await fetch('src/data/fish.json').then((r) => r.json());
const species = data.species.filter((s) => s.model); // 수족관에는 3D 모델이 만들어진 종만 (제작 탭의 진행표는 도감 전체)
const byId = new Map(species.map((s) => [s.id, s]));
for (const s of species) if (s.sheet) loadSprite(s.id, s.sheet);

const aq = new Aquarium($('tank'));
const recorder = new CanvasRecorder($('tank'));
const player = new ScenePlayer(aq, byId, {
  onSegment: (seg, i, n) => { $('sceneInfo').textContent = `${i + 1}/${n} · ${seg.habitatKo}${seg.zoneKo ? ' · ' + seg.zoneKo : ''} · ${seg.durationSec}초`; refresh(); },
});

// 고른 바다(aq.habitat)가 목록의 해역 거르기를 겸해요. zones = 고른 수심 구간(비면 전부).
const state = { zones: [], repOnly: false, query: '', mix: false };
const seaFilter = () => (aq.habitat ? [aq.habitat] : []);

// 조건에 맞는 종: 해역 + 수심 구간 (+ 대표 어종만)
const pool = (repOnly) => filterSpecies(species, { habitats: seaFilter(), zones: state.zones, repOnly });
// 대표 어종이 정해지지 않은 조건이면 전체를 씀
const repPool = () => { const r = pool(true); return r.length ? r : pool(false); };

function visibleSpecies() {
  const q = state.query.trim().toLowerCase();
  return pool(state.repOnly).filter((s) => !q || s.ko.includes(q) || s.en.toLowerCase().includes(q) || s.sci.toLowerCase().includes(q));
}

// 여러 종을 한꺼번에 풀기: 종이 많을수록 종마다 마릿수를 줄여요
function releaseMany(list) {
  player.stop();
  aq.clear();
  const k = list.length > 100 ? 0.2 : list.length > 40 ? 0.35 : 1;
  for (const s of list) aq.release(s, Math.max(1, Math.round(defaultCount(s) * k)));
  refresh();
}

// ── 바다 고르기 ──
function seaButtons() {
  const box = $('seaButtons');
  box.innerHTML = '';
  for (const code of [null, ...Object.keys(HABITATS)]) {
    const b = el('button', { textContent: habitatMeta(code).ko, className: aq.habitat === code ? 'on' : '' });
    b.onclick = () => { aq.setHabitat(code); setView(habitatMeta(code).view || 8); releaseMany(repPool()); aq.section(); seaButtons(); };
    box.append(b);
  }
}

// ── 수심 구간 ──
function zoneFilter() {
  const box = $('zoneFilter');
  box.innerHTML = '';
  for (const z of DEPTH_ZONES) {
    const on = state.zones.includes(z.id);
    const b = el('button', { textContent: `${z.ko} ${z.range[0]}m~`, className: on ? 'on' : 'ghost', title: `${z.range[0]}–${z.range[1]}m` });
    b.onclick = () => { state.zones = on ? state.zones.filter((id) => id !== z.id) : [...state.zones, z.id]; zoneFilter(); refresh(); };
    box.append(b);
  }
}

function mixButtons() {
  $('byDepth').className = state.mix ? 'ghost' : 'on';
  $('mixed').className = state.mix ? 'on' : 'ghost';
}
const setMix = (on) => { state.mix = on; player.stop(); aq.setMix(on); mixButtons(); };
$('byDepth').onclick = () => setMix(false);
$('mixed').onclick = () => setMix(true);

// ── 물고기 목록 ──
function speciesList() {
  const ul = $('speciesList');
  ul.innerHTML = '';
  const counts = aq.counts();
  const sea = aq.habitat;
  for (const s of visibleSpecies()) {
    const isRep = sea ? (s.rep || []).includes(sea) : (s.rep || []).length > 0;
    const name = el('div', { className: 'name', innerHTML: `${isRep ? '<span class="rep" title="대표 어종">★</span>' : ''}${s.ko}<small>${s.habitats.map((h) => HABITATS[h].ko).join('·')} · ${s.depth[0]}–${s.depth[1]}m</small>` });
    name.onclick = () => showCard(s);
    const count = el('span', { className: 'count', textContent: counts[s.id] || '' });
    const add = el('button', { textContent: '+', title: '풀어놓기 (오른쪽 클릭: 빼기)' });
    add.onclick = () => { player.stop(); aq.release(s, s.school ? 3 : 1); refresh(); };
    const li = el('li', {}, name, count, add);
    li.oncontextmenu = (e) => { e.preventDefault(); aq.remove(s.id); refresh(); };
    ul.append(li);
  }
}

function refresh() {
  speciesList();
  hud();
  $('poolInfo').textContent = `${habitatMeta(aq.habitat).ko}${state.zones.length ? ' · 고른 수심 구간' : ''}: 전체 ${pool(false).length}종 · 대표 ${pool(true).length}종`;
}

function hud() {
  const cam = aq.mode === 'camera';
  $('hud').innerHTML = `
    <div><small>물고기 종</small><b>${aq.groups.size}<i>종</i></b></div>
    <div><small>헤엄치는 수</small><b>${aq.fish.length}<i>마리</i></b></div>
    <div><small>${cam ? '카메라 수심' : '화면 폭'}</small><b>${cam ? Math.round(aq.camera.depth + aq.camera.span / 2) : aq.viewM}<i>m</i></b></div>
    <div><small>${habitatMeta(aq.habitat).ko}</small><span class="chip">${aq.mixDepth ? '섞어서' : '수심대로'}</span></div>`;
}

function showCard(s) {
  const c = $('card');
  c.hidden = false;
  c.innerHTML = `<h3>${s.ko}</h3><div class="muted">${s.en !== s.sci ? s.en + ' · ' : ''}<i>${s.sci}</i></div>
    <dl><dt>서식지</dt><dd>${s.habitats.map((h) => HABITATS[h].ko).join(', ')}</dd>
    <dt>수심</dt><dd>${s.depth[0]}–${s.depth[1]} m${s.depthEstimated ? ' (추정)' : ''}</dd>
    <dt>몸길이</dt><dd>약 ${s.lengthCm} cm</dd>
    ${s.familyKo ? `<dt>분류</dt><dd>${s.familyKo}</dd>` : ''}
    ${s.notes ? `<dt>특징</dt><dd>${s.notes}</dd>` : ''}</dl>`;
  clearTimeout(showCard.t);
  showCard.t = setTimeout(() => (c.hidden = true), 8000);
}

const setView = (m) => { aq.setView(m); $('viewM').value = aq.viewM; $('viewMv').textContent = `${aq.viewM}m`; hud(); };
$('viewM').oninput = (e) => setView(e.target.value);
$('search').oninput = (e) => { state.query = e.target.value; speciesList(); };
$('repOnly').onchange = (e) => { state.repOnly = e.target.checked; speciesList(); };
$('releaseRep').onclick = () => releaseMany(repPool());
$('releaseAll').onclick = () => releaseMany(pool(false));
$('clearTank').onclick = () => { player.stop(); aq.clear(); refresh(); };
$('tank').onclick = (e) => {
  const r = e.target.getBoundingClientRect();
  const s = aq.fishAt(e.clientX - r.left, e.clientY - r.top);
  if (s) showCard(s);
};

// ── 장면(3단계) ──
for (const [k, v] of Object.entries(MODES)) $('mode').append(el('option', { value: k, textContent: v }));
for (const [k, v] of Object.entries(HABITATS)) $('depthHabitat').append(el('option', { value: k, textContent: v.ko, selected: k === 'jeju' }));
const syncModeUI = () => {
  $('depthHabitatWrap').hidden = $('mode').value !== 'depth';
  $('totalWrap').hidden = $('mode').value !== 'longform';
};
$('mode').onchange = syncModeUI;
syncModeUI();

function currentScene() {
  // 수조에 있는 물고기들로 만들어요(비어 있으면 지금 조건의 대표 어종)
  const inTank = Object.keys(aq.counts());
  return buildScene({
    mode: $('mode').value,
    species,
    selected: inTank.length ? inTank : repPool().map((s) => s.id),
    habitat: $('depthHabitat').value,
    segmentSec: Number($('segSec').value) || 20,
    totalSec: (Number($('totalMin').value) || 120) * 60,
    mixDepth: state.mix,
  });
}

$('playScene').onclick = () => player.play(currentScene());
$('stopScene').onclick = () => { player.stop(); aq.mixDepth = state.mix; aq.section(); $('sceneInfo').textContent = ''; refresh(); };
$('exportScene').onclick = () => {
  const scene = currentScene();
  download(new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' }), `scene_${scene.mode}.json`);
};
$('record').onclick = async () => {
  const b = $('record');
  if (recorder.active) { await recorder.stop(`aquarium_${Date.now()}.webm`); b.textContent = '● 녹화'; b.className = 'ghost'; }
  else { recorder.start(30); b.textContent = '■ 녹화 멈추고 저장'; b.className = 'rec'; }
};

// ── 탭(수족관 / 제작)과 작품 저장 ──
let studio = null;
async function showTab(tab) {
  for (const b of document.querySelectorAll('#tabs button[data-tab]')) b.className = b.dataset.tab === tab ? 'on' : '';
  $('aquaView').hidden = tab !== 'aqua';
  $('studioView').hidden = tab !== 'studio';
  if (tab === 'aqua') aq.resize();
  if (tab === 'studio') {
    studio ||= await import('./studio.js');
    studio.open($('studioView'), { species: data.species, goAquarium: () => showTab('aqua') });
  }
}
for (const b of document.querySelectorAll('#tabs button[data-tab]')) b.onclick = () => { setBare(false); showTab(b.dataset.tab); };
// 바다만 보기(물멍): 패널과 숫자 카드를 숨김. H 키로도 바꿔요
const setBare = (on) => { document.body.classList.toggle('bare', on); $('hidePanel').textContent = on ? '← 메뉴 다시 보기' : '바다만 보기'; };
const toggleBare = () => setBare(!document.body.classList.contains('bare'));
$('hidePanel').onclick = toggleBare;
addEventListener('keydown', (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') setBare(false);
  else if (e.code === 'KeyH') toggleBare();
});

$('saveProject').onclick = async () => {
  const name = $('projectName').value.trim();
  if (!name) { $('saveInfo').textContent = '작품 이름을 적어 주세요.'; return; }
  try {
    const r = await fetch('api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, scene: currentScene() }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    $('saveInfo').textContent = '';
    await showTab('studio');
    studio.select(j.name, 4);
  } catch (e) {
    $('saveInfo').textContent = `저장하지 못했어요: ${e.message || e}. 앱을 npm start 로 띄웠는지 확인해 주세요.`;
  }
};

// ── 설정 · 앱 업데이트 ──
import('./settings.js').then((m) => m.init());

// 처음 화면: 제주 바다에 제주 대표 어종 (?sea=east|west|south|jeju|dokdo|all, ?mix=1, ?fill=all, ?view=화면 폭(m), ?capture=1 로 바꿔 열 수 있어요)
const q = new URLSearchParams(location.search);
const sea0 = q.get('sea') || 'jeju';
aq.setHabitat(HABITATS[sea0] ? sea0 : null);
setView(q.get('view') || habitatMeta(aq.habitat).view || 8);
state.mix = q.get('mix') === '1';
aq.mixDepth = state.mix;
seaButtons();
zoneFilter();
mixButtons();
releaseMany(q.get('fill') === 'all' ? pool(false) : repPool());
if (q.get('tab') === 'studio') showTab('studio');
let hudT = 0;
if (q.get('capture') === '1') {
  // 프레임 단위로 그리기(영상으로 뽑을 때): 밖에서 window.aquaStep(1/30) 을 부를 때마다 한 프레임 — tools/capture.mjs
  window.aquaStep = (dt) => { player.tick(dt); aq.step(dt); aq.render(); hud(); };
  // ?project=이름 이면 그 작품의 장면 명세를 재생(제작 화면의 「앱 화면으로 영상 뽑기」)
  window.aquaPlay = async () => {
    const name = q.get('project');
    const scene = name ? await fetch(`projects/${encodeURIComponent(name)}/scene.json`).then((r) => r.json()) : currentScene();
    player.play(scene);
  };
  document.body.classList.add('capture');
  aq.resize();
} else {
  aq.start((dt) => { player.tick(dt); if ((hudT += dt) > 0.5) { hudT = 0; hud(); } });
}
