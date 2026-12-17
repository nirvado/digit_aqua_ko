// 제작 화면: 도감 → 3D 시트 → 블렌더 3D 모델 → 수족관 장면 → 영상 컷 → 합성 을 단계별로 보고 돌려요.
// 진행 상태와 작업 실행은 server.mjs 의 API(/api/…)가 맡아요.
const SEA = { jeju: '제주', dokdo: '독도', east: '동해', west: '서해', south: '남해' };
const MODE = { all: '모든 물고기를 하나의 바다에', habitat: '서식지별', depth: '수심 따라 내려가기', longform: '롱폼 물멍' };
const STEPS = [
  { n: 1, title: '도감 분류', sub: '종·해역·수심' },
  { n: 2, title: '3D 시트', sub: '시트와 옆모습 그림' },
  { n: 3, title: '블렌더 3D 모델', sub: '뼈대·헤엄 동작' },
  { n: 4, title: '수족관 장면', sub: '작품 만들기' },
  { n: 5, title: '영상 컷', sub: '컷 계획과 생성' },
  { n: 6, title: '합성', sub: '이어 붙이기·음악' },
];

const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n[k] = v;
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false));
  return n;
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (sec) => (sec >= 3600 ? `${(sec / 3600).toFixed(sec % 3600 ? 1 : 0)}시간` : sec >= 60 ? `${Math.round(sec / 60)}분` : `${Math.round(sec)}초`);

const st = { root: null, ctx: null, data: null, step: 1, sea: 'jeju', project: null, picked: null, job: null, viewer: null, error: '', showAllShots: false };

async function get(path) {
  const r = await fetch(path, { cache: 'no-store' });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

export async function open(root, ctx) {
  st.root = root;
  st.ctx = ctx;
  await refresh();
}

/** 작품을 고르고 그 단계로 */
export function select(name, step) {
  st.project = name;
  if (step) st.step = step;
  render();
}

async function refresh() {
  try {
    st.data = await get('api/status');
    st.error = '';
    if (!st.project || !st.data.projects.some((p) => p.name === st.project)) st.project = st.data.projects[0]?.name || null;
  } catch (e) {
    st.error = '제작 화면은 앱 서버가 있어야 열려요. 터미널에서 npm start 로 앱을 띄운 뒤 다시 열어 주세요.';
  }
  render();
}

const project = () => st.data.projects.find((p) => p.name === st.project) || null;

// 단계마다 얼마나 됐는지 (왼쪽 단계 목록의 숫자)
function progress(n) {
  const d = st.data, sea = d.seas[st.sea], p = project();
  if (n === 1) return `${d.all.total}종`;
  if (n === 2) return `${sea.sprite}/${sea.total}`;
  if (n === 3) return `${sea.model}/${sea.total}`;
  if (n === 4) return d.projects.length ? `작품 ${d.projects.length}개` : '없음';
  if (n === 5) return p?.shots.length ? `${p.shots.filter((s) => s.clip).length}/${p.shots.length}` : '-';
  if (n === 6) return p?.final ? '완성' : '-';
}

function render() {
  const root = st.root;
  root.innerHTML = '';
  if (st.error) { root.append(h('div', { class: 'st-empty' }, st.error)); return; }
  const nav = h('div', { class: 'st-steps' },
    h('div', { class: 'st-seas' }, Object.entries(SEA).map(([k, v]) => h('button', { class: st.sea === k ? 'on' : 'ghost', onclick: () => { st.sea = k; st.picked = null; render(); } }, v))),
    STEPS.map((s) => h('button', { class: 'st-step' + (st.step === s.n ? ' on' : ''), onclick: () => { st.step = s.n; render(); } },
      h('span', { class: 'num' }, String(s.n)), h('span', { class: 'ttl' }, s.title, h('small', {}, s.sub)), h('span', { class: 'prog' }, progress(s.n)))),
    h('button', { class: 'ghost st-refresh', onclick: refresh }, '새로 고침'));
  const body = h('div', { class: 'st-body' });
  root.append(nav, body);
  [null, stepCatalog, stepSheets, stepModels, stepScene, stepShots, stepFinal][st.step](body);
}

const bar = (a, b) => h('div', { class: 'st-bar', title: `${a}/${b}` }, h('i', { style: `width:${b ? Math.round((a / b) * 100) : 0}%` }), h('span', {}, `${a}/${b}`));
const head = (title, desc) => [h('h2', {}, title), desc && h('p', { class: 'muted' }, desc)];

// ① 도감 분류
function stepCatalog(el) {
  const d = st.data;
  el.append(...head('① 도감 분류', `${d.source || '도감'} — 종마다 해역·수심·크기를 정리한 데이터예요. 대표 어종과 수심 값은 자문 전 초안이에요.`));
  const rows = [['전체', d.all], ...Object.entries(SEA).map(([k, v]) => [v, d.seas[k]])];
  el.append(h('table', { class: 'st-table' },
    h('tr', {}, ['해역', '종 수', '대표 어종', '3D 시트', '옆모습 그림', '3D 모델'].map((t) => h('th', {}, t))),
    rows.map(([name, c]) => h('tr', {}, h('td', {}, name), h('td', {}, String(c.total)), h('td', {}, String(c.rep)),
      h('td', {}, bar(c.sheet, c.total)), h('td', {}, bar(c.sprite, c.total)), h('td', {}, bar(c.model, c.total))))));
  el.append(h('p', { class: 'muted' }, '도감 데이터가 바뀌면: python3 tools/import_catalog.py <fish_catalog.json>'));
}

// ②③ 종 격자 (옆모습 그림 / 3D 모델)
function grid(el, kind) {
  const list = st.data.species.filter((s) => s.habitats.includes(st.sea));
  const ok = (s) => (kind === 'model' ? s.model : s.sprite);
  const done = list.filter(ok), todo = list.filter((s) => !ok(s));
  const cell = (s) => h('button', { class: 'st-cell' + (ok(s) ? '' : ' todo') + (st.picked === s.cid ? ' on' : ''), title: `${s.cid} ${s.sci}`, onclick: () => { st.picked = s.cid; render(); } },
    s.sprite ? h('img', { src: `assets/fish/${s.cid}.webp`, loading: 'lazy', alt: '' }) : h('span', { class: 'noimg' }, s.sheet ? '시트만' : '없음'),
    h('span', { class: 'nm' }, (s.rep.includes(st.sea) ? '★ ' : '') + s.ko),
    kind === 'model' && s.model ? h('span', { class: 'tag' }, '3D') : null);
  el.append(h('h3', {}, `완료 ${done.length}종`), h('div', { class: 'st-grid' }, done.map(cell)));
  if (todo.length) el.append(h('h3', {}, `남은 ${todo.length}종`), h('div', { class: 'st-grid' }, todo.map(cell)));
}

function stepSheets(el) {
  const c = st.data.seas[st.sea];
  el.append(...head(`② 3D 시트 — ${SEA[st.sea]}`, '종마다 여러 방향을 한 장에 그린 3D 시트를 만들고, 거기서 옆모습을 오려 수족관에서 헤엄치는 그림으로 써요.'));
  el.append(h('div', { class: 'st-kpis' }, h('div', {}, h('b', {}, `${c.sheet}/${c.total}`), '3D 시트'), h('div', {}, h('b', {}, `${c.sprite}/${c.total}`), '옆모습 그림'), h('div', {}, h('b', {}, String(c.rep)), '대표 어종')));
  grid(el, 'sprite');
  el.append(h('p', { class: 'muted' }, '새 시트가 오면: python3 tools/cut_sprites.py <sheets_3d 폴더> 다음에 import_catalog.py'));
}

function stepModels(el) {
  const c = st.data.seas[st.sea];
  el.append(...head(`③ 블렌더 3D 모델 — ${SEA[st.sea]}`, '시트 그림으로 블렌더에서 만든 3D 물고기예요. 뼈대 14개와 헤엄 동작(Swim_Loop)이 들어 있어요. 종을 누르면 돌려 볼 수 있어요.'));
  const view = h('div', { class: 'st-viewer' });
  const info = h('div', { class: 'st-viewinfo muted' }, '3D 모델이 있는 종을 눌러 주세요.');
  el.append(h('div', { class: 'st-kpis' }, h('div', {}, h('b', {}, `${c.model}/${c.total}`), '3D 모델'), h('div', {}, h('b', {}, String(c.total - c.model)), '남은 종')),
    h('div', { class: 'st-viewwrap' }, view, info));
  grid(el, 'model');
  el.append(h('p', { class: 'muted' }, '새 모델이 오면: node tools/import_models.mjs <GLB 폴더> 다음에 import_catalog.py'));
  const list = st.data.species.filter((s) => s.habitats.includes(st.sea));
  const s = list.find((x) => x.cid === st.picked && x.model) || (st.picked ? null : list.find((x) => x.model && x.rep.includes(st.sea)) || list.find((x) => x.model));
  if (!s) { if (st.picked) info.textContent = '이 종은 아직 3D 모델이 없어요.'; return; }
  showModel(view, info, s);
}

async function showModel(view, info, s) {
  try {
    if (!st.viewer) { const { FishViewer } = await import('./viewer3d.js'); st.viewer = new FishViewer(document.createElement('div')); st.viewer.el.className = 'st-canvas'; }
    view.append(st.viewer.el);
    st.viewer.resize();
    info.textContent = `${s.ko} 불러오는 중…`;
    const m = await st.viewer.show(`assets/models/${s.cid}.glb`);
    info.innerHTML = `<b>${esc(s.ko)}</b> <i>${esc(s.sci)}</i> · 삼각형 ${m.triangles.toLocaleString()}개 · 뼈 ${m.bones}개 · 동작 ${esc(m.clips.join(', ') || '없음')} · 끌어서 돌려 보기`;
  } catch (e) {
    info.textContent = `3D 모델을 열지 못했어요: ${e.message || e}`;
  }
}

// ④ 수족관 장면(작품)
function projectPicker() {
  const ps = st.data.projects;
  if (!ps.length) return null;
  return h('div', { class: 'st-projects' }, ps.map((p) => h('button', { class: p.name === st.project ? 'on' : 'ghost', onclick: () => { st.project = p.name; st.showAllShots = false; render(); } }, p.name)));
}

function stepScene(el) {
  el.append(...head('④ 수족관 장면', '「수족관」 탭에서 바다와 물고기를 고르고 영상 모드를 정한 뒤 「작품으로 저장」을 누르면 여기에 작품이 생겨요.'));
  el.append(h('div', { class: 'row' }, h('button', { onclick: st.ctx.goAquarium }, '수족관에서 새 작품 만들기')));
  const p = project();
  if (!p) { el.append(h('div', { class: 'st-empty' }, '아직 작품이 없어요.')); return; }
  el.append(projectPicker() || '');
  el.append(h('div', { class: 'st-kpis' }, h('div', {}, h('b', {}, MODE[p.mode] || p.mode), '모드'), h('div', {}, h('b', {}, mmss(p.durationSec)), '길이'),
    h('div', {}, h('b', {}, String(p.segments.length)), '구간'), h('div', {}, h('b', {}, p.mixDepth ? '섞어서' : '수심대로'), '풀어놓기')));
  if (p.loop) el.append(h('p', { class: 'muted' }, `한 바퀴 ${mmss(p.segments.reduce((a, s) => a + s.durationSec, 0))}를 ${p.loop.laps}번 되풀이해 ${mmss(p.durationSec)}를 채워요. 생성 비용은 한 바퀴 분량이에요.`));
  el.append(h('table', { class: 'st-table' }, h('tr', {}, ['구간', '바다', '수심 구간', '카메라', '길이', '종 수'].map((t) => h('th', {}, t))),
    p.segments.map((s) => h('tr', {}, h('td', {}, s.id), h('td', {}, s.habitatKo), h('td', {}, s.zoneKo || '-'), h('td', {}, { drift: '옆으로 천천히', descend: '아래로 내려감', follow: '따라가기' }[s.camera] || s.camera), h('td', {}, mmss(s.durationSec)), h('td', {}, String(s.species))))));
  el.append(h('div', { class: 'row' }, h('button', { onclick: () => { st.step = 5; render(); } }, '다음: 영상 컷 →')));
}

// 작업 실행과 로그
async function runJob(step, opt = {}) {
  try {
    st.job = await post('api/run', { project: st.project, step, ...opt });
    render();
    poll();
  } catch (e) {
    st.job = { state: 'failed', step, log: e.message || String(e) };
    render();
  }
}
async function poll() {
  if (!st.job?.id) return;
  try { st.job = await get(`api/jobs/${st.job.id}`); } catch { return; }
  const pre = st.root.querySelector('.st-log pre');
  if (st.job.state === 'running') {
    if (pre) { pre.textContent = st.job.log; pre.scrollTop = pre.scrollHeight; }
    setTimeout(poll, 800);
  } else {
    await refresh();
  }
}
function logBox() {
  const j = st.job;
  if (!j) return null;
  const label = { plan: '컷 계획', make: '컷 만들기', assemble: '합성', capture: '앱 화면 영상' }[j.step] || j.step;
  const state = { running: '돌아가는 중…', done: '끝났어요', failed: '실패했어요' }[j.state];
  const stop = j.state === 'running' && j.id ? h('button', { class: 'ghost', onclick: () => post(`api/jobs/${j.id}/stop`, {}).catch(() => {}) }, '멈추기') : null;
  return h('div', { class: 'st-log ' + j.state }, h('div', {}, `${label}: ${state} `, stop), h('pre', {}, j.log || ''));
}
const busy = () => st.job?.state === 'running';

// ⑤ 영상 컷
function stepShots(el) {
  el.append(...head('⑤ 영상 컷', '장면을 AI 영상 한 컷 길이로 나누고, 컷마다 첫 그림과 영상을 만들어요. 이어지는 컷은 앞 컷의 마지막 장면에서 시작해요.'));
  const p = project();
  if (!p) { el.append(h('div', { class: 'st-empty' }, '먼저 ④에서 작품을 만들어 주세요.')); return; }
  el.append(projectPicker() || '');
  const t = st.data.tools;
  if (t.ffmpeg === false || t.python === false) el.append(h('p', { class: 'st-warn' }, `이 컴퓨터에 ${[t.python === false && 'python3', t.ffmpeg === false && 'ffmpeg'].filter(Boolean).join(', ')} 가 없어서 영상 작업을 돌릴 수 없어요.`));

  const clipSec = h('input', { type: 'number', min: 2, max: 30, value: p.clipSec || 10 });
  el.append(h('div', { class: 'st-card' }, h('h3', {}, '1. 컷 계획'),
    h('div', { class: 'row' }, h('label', {}, '한 컷 길이(초) ', clipSec), h('button', { disabled: busy(), onclick: () => runJob('plan', { clipSec: clipSec.value }) }, p.shots.length ? '다시 계획' : '컷 계획 만들기')),
    p.shots.length ? h('p', { class: 'muted' }, `컷 ${p.shots.length}개 · 첫 그림 ${p.shots.filter((s) => s.start === 'key').length}장 · 영상 ${mmss(p.shots.reduce((a, s) => a + s.sec, 0))}`) : null));

  if (p.shots.length) {
    const made = p.shots.filter((s) => s.clip).length, fake = p.shots.filter((s) => s.clip && s.fake).length, bad = p.shots.filter((s) => s.error).length;
    const halo = h('input', { type: 'text', placeholder: 'Halo 폴더 경로 (예: ~/halo)', value: st.data.config.haloDir || '' });
    el.append(h('div', { class: 'st-card' }, h('h3', {}, '2. 컷 만들기'), bar(made, p.shots.length),
      h('p', { class: 'muted' }, `${fake ? `이 중 ${fake}개는 자리 채움(시험용)이에요. ` : ''}${bad ? `실패 ${bad}개. ` : ''}이미 만든 컷은 다시 만들지 않아요.`),
      h('div', { class: 'row' },
        h('button', { disabled: busy(), onclick: () => runJob('make', { engine: 'fake' }) }, '자리 채움으로 흐름 확인 (무료)'),
        h('button', { disabled: busy(), onclick: () => runJob('make', { engine: 'halo' }) }, 'Halo 엔진으로 만들기 (AI, 비용 발생)')),
      h('div', { class: 'row' }, halo, h('button', { class: 'ghost', onclick: async () => { try { st.data.config = await post('api/config', { haloDir: halo.value }); render(); } catch (e) { alertLine(el, e); } } }, 'Halo 폴더 저장')),
      h('p', { class: 'muted' }, '그림·영상 모델은 Halo 설정(config/anime.json 의 engine)을 그대로 써요. 참조 그림: assets/concepts/ 의 바다 컨셉, 종마다의 옆모습 그림.')));
    el.append(logBox() || '');
    const shots = st.showAllShots ? p.shots : p.shots.slice(0, 24);
    const base = `projects/${encodeURIComponent(p.name)}`;
    el.append(h('div', { class: 'st-shots' }, shots.map((s) => h('div', { class: 'st-shot' + (s.error ? ' bad' : ''), title: s.error || s.prompt },
      s.key ? h('img', { src: `${base}/keys/${encodeURIComponent(s.id)}.png?t=${p.updated}`, loading: 'lazy', alt: '' }) : h('span', { class: 'noimg' }, '그림 없음'),
      h('span', { class: 'nm' }, s.id), h('span', { class: 'tag' + (s.clip ? (s.fake ? ' fake' : ' ok') : '') }, s.error ? '실패' : s.clip ? (s.fake ? '자리 채움' : '완료') : `${s.sec}초`)))));
    if (p.shots.length > shots.length) el.append(h('button', { class: 'ghost', onclick: () => { st.showAllShots = true; render(); } }, `나머지 ${p.shots.length - shots.length}개 보기`));
    el.append(h('div', { class: 'row' }, h('button', { onclick: () => { st.step = 6; render(); } }, '다음: 합성 →')));
  } else el.append(logBox() || '');
}
function alertLine(el, e) { el.append(h('p', { class: 'st-warn' }, e.message || String(e))); }

// ⑥ 합성
function stepFinal(el) {
  el.append(...head('⑥ 합성', '구간마다 컷을 잇고 앞뒤를 부드럽게 넘긴 뒤, 롱폼이면 길이만큼 되풀이해요. 음악은 고른 파일을 깔아요.'));
  const p = project();
  if (!p) { el.append(h('div', { class: 'st-empty' }, '먼저 ④에서 작품을 만들어 주세요.')); return; }
  el.append(projectPicker() || '');
  const made = p.shots.filter((s) => s.clip).length;
  const music = h('input', { type: 'text', placeholder: '음악 파일 경로 (비우면 음악 없이)', style: 'flex:1' });
  const gain = h('input', { type: 'number', min: 0, max: 1, step: 0.05, value: 0.15 });
  el.append(h('div', { class: 'st-card' }, h('h3', {}, 'AI 영상 컷으로 합성'),
    h('p', { class: 'muted' }, made ? `만든 컷 ${made}/${p.shots.length}개로 합성해요. 완성 길이 ${mmss(p.durationSec)}.` : '아직 만든 컷이 없어요. ⑤에서 컷을 먼저 만들어 주세요.'),
    h('div', { class: 'row' }, music, h('label', {}, '음악 크기 ', gain)),
    h('div', { class: 'row' }, h('button', { disabled: busy() || !made, onclick: () => runJob('assemble', { music: music.value.trim(), gain: gain.value }) }, p.final ? '다시 합성' : '합성하기')),
    p.final ? h('div', {}, h('video', { src: p.final.url, controls: true, preload: 'metadata' }), h('p', { class: 'muted' }, `projects/${p.name}/${p.mode}.mp4 · ${p.final.mb}MB${p.shots.some((s) => s.clip && s.fake) ? ' · 자리 채움 컷이 섞여 있어요(시험용)' : ''}`)) : null));

  const lap = p.segments.reduce((a, s) => a + s.durationSec, 0);
  const sec = h('input', { type: 'number', min: 3, max: 600, value: Math.min(600, Math.round(lap)) });
  el.append(h('div', { class: 'st-card' }, h('h3', {}, '앱 화면으로 영상 뽑기 (AI 없이, 무료)'),
    h('p', { class: 'muted' }, '수족관 화면에서 이 작품의 장면을 재생하며 프레임 단위로 찍어요. 초안이나 미리보기로 쓰기 좋아요.'),
    h('div', { class: 'row' }, h('label', {}, '길이(초) ', sec), h('button', { disabled: busy(), onclick: () => runJob('capture', { sec: sec.value }) }, p.appVideo ? '다시 뽑기' : '영상 뽑기')),
    p.appVideo ? h('div', {}, h('video', { src: p.appVideo.url, controls: true, preload: 'metadata' }), h('p', { class: 'muted' }, `projects/${p.name}/app.mp4 · ${p.appVideo.mb}MB`)) : null));
  el.append(logBox() || '');
}
