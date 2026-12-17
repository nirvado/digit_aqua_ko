// 디지털 수족관 앱 서버: 화면(정적 파일) + 제작 화면이 쓰는 API. 외부 라이브러리 없이 Node 만으로 돌아요.
//   node server.mjs [--port 5173]
// 제작 단계(도감 → 3D 시트 → 블렌더 3D 모델 → 장면 → 영상 컷 → 합성)의 진행 상태를 파일에서 읽고,
// 영상 작업(video/aqua_video.py · tools/capture.mjs)을 대신 돌려 줘요. 이 컴퓨터에서만 접속돼요(127.0.0.1).
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as updater from './updater.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[process.argv.indexOf('--port') + 1]) || Number(process.env.PORT) || 5173;
const PROJECTS = process.env.AQUA_PROJECTS || join(ROOT, 'projects'); // 데스크탑 앱은 ~/Documents/DigitAqua 를 씀
const CONFIG = join(PROJECTS, 'config.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const readJson = (p, d = null) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return d; } };
const writeJson = (p, v) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(v, null, 2)); };
const list = (d, re) => { try { return readdirSync(d).filter((n) => re.test(n)); } catch { return []; } };
const slug = (s) => String(s || '').trim().replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60);
const config = () => ({ haloDir: process.env.HALO_DIR || '', python: 'python3', ...readJson(CONFIG, {}) });

// ── 단계별 진행 상태 ──────────────────────────────────────
const SEAS = ['jeju', 'dokdo', 'east', 'west', 'south'];

function status() {
  const data = readJson(join(ROOT, 'src', 'data', 'fish.json'), { species: [] });
  const sprites = new Set(list(join(ROOT, 'assets', 'fish'), /^[A-Z]{1,2}\d+\.webp$/).map((n) => n.slice(0, -5)));
  const models = new Set(list(join(ROOT, 'assets', 'models'), /^[A-Z]{1,2}\d+\.glb$/).map((n) => n.slice(0, -4)));
  const species = data.species.map((s) => ({
    id: s.id, cid: s.catalogId, ko: s.ko, sci: s.sci, habitats: s.habitats, rep: s.rep || [], body: s.body,
    sheet: !!s.hasSheet || sprites.has(s.catalogId), sprite: sprites.has(s.catalogId), model: models.has(s.catalogId),
  }));
  const count = (arr) => ({ total: arr.length, rep: arr.filter((s) => s.rep.length).length, sheet: arr.filter((s) => s.sheet).length,
    sprite: arr.filter((s) => s.sprite).length, model: arr.filter((s) => s.model).length });
  const seas = Object.fromEntries(SEAS.map((h) => [h, count(species.filter((s) => s.habitats.includes(h)))]));
  return {
    source: data.source || '', all: count(species), seas, species,
    concepts: list(join(ROOT, 'assets', 'concepts'), /\.(png|jpg|webp)$/),
    projects: projects(), config: config(), tools: toolCheck(),
  };
}

let toolCache = null;
function toolCheck() {
  if (toolCache) return toolCache;
  const has = (cmd, args) => new Promise((r) => { const p = spawn(cmd, args, { stdio: 'ignore' }); p.on('error', () => r(false)); p.on('close', (c) => r(c === 0)); });
  toolCache = { ffmpeg: null, python: null };
  has('ffmpeg', ['-version']).then((v) => (toolCache.ffmpeg = v));
  has(config().python, ['--version']).then((v) => (toolCache.python = v));
  return toolCache;
}

// ── 작품(프로젝트): projects/<이름>/ 에 scene.json · shots.json · keys/ · clips/ · 완성 영상 ──
function projectInfo(name) {
  const dir = join(PROJECTS, name);
  const scene = readJson(join(dir, 'scene.json'));
  if (!scene) return null;
  const plan = readJson(join(dir, 'shots.json'));
  const made = readJson(join(dir, 'made.json'), {});
  const fails = readJson(join(dir, 'failures.json'), {});
  const shots = (plan?.shots || []).map((s) => ({
    id: s.id, segment: s.segment, sec: s.sec, start: s.start, prompt: s.clipPrompt,
    key: existsSync(join(dir, 'keys', s.id + '.png')), clip: existsSync(join(dir, 'clips', s.id + '.mp4')),
    fake: made[s.id]?.engine === 'fake', error: fails[s.id] || '',
  }));
  const file = (n) => (existsSync(join(dir, n)) ? { url: `/projects/${encodeURIComponent(name)}/${encodeURIComponent(n)}?t=${Math.round(statSync(join(dir, n)).mtimeMs)}`, mb: +(statSync(join(dir, n)).size / 1e6).toFixed(1) } : null);
  return {
    name, mode: scene.mode, title: scene.title, durationSec: scene.durationSec, mixDepth: !!scene.mixDepth, loop: scene.loop,
    segments: scene.segments.map((s) => ({ id: s.id, habitatKo: s.habitatKo, zoneKo: s.zoneKo, durationSec: s.durationSec, species: s.species.length, camera: s.camera.type })),
    clipSec: plan?.clipSec || null, shots,
    final: file(`${scene.mode}.mp4`), lap: file('lap.mp4'), appVideo: file('app.mp4'),
    updated: Math.round(statSync(join(dir, 'scene.json')).mtimeMs),
  };
}
const projects = () => list(PROJECTS, /./).filter((n) => existsSync(join(PROJECTS, n, 'scene.json'))).map(projectInfo).filter(Boolean).sort((a, b) => b.updated - a.updated);

// ── 작업 실행: 한 번에 하나씩, 로그는 메모리에 ─────────────
const jobs = new Map();
let seq = 0;
function run(project, step, opt = {}) {
  const name = slug(project);
  const dir = join(PROJECTS, name);
  if (!existsSync(join(dir, 'scene.json'))) throw new Error('작품이 없어요');
  if ([...jobs.values()].some((j) => j.state === 'running')) throw new Error('다른 작업이 돌고 있어요 — 끝난 뒤에 눌러 주세요');
  const cfg = config();
  const py = join(ROOT, 'video', 'aqua_video.py');
  let cmd, args;
  if (step === 'plan') {
    [cmd, args] = [cfg.python, [py, 'plan', join(dir, 'scene.json'), '-o', dir, '--clip-sec', String(Math.min(30, Math.max(2, Number(opt.clipSec) || 10)))]];
  } else if (step === 'make') {
    args = [py, 'make', dir];
    if (opt.engine === 'halo') {
      if (!cfg.haloDir || !existsSync(join(cfg.haloDir, 'scripts', 'anime_assets.py'))) throw new Error('Halo 폴더를 찾지 못했어요 — 아래에 Halo 폴더 경로를 적고 저장해 주세요');
      args.push('--halo', cfg.haloDir);
    } else args.push('--fake');
    if (opt.only) args.push('--only', String(opt.only).replace(/[^\w,\-가-힣]/g, ''));
    cmd = cfg.python;
  } else if (step === 'assemble') {
    args = [py, 'assemble', dir];
    if (opt.music) { if (!existsSync(opt.music)) throw new Error('음악 파일을 찾지 못했어요: ' + opt.music); args.push('--music', opt.music, '--gain', String(Math.min(1, Math.max(0, Number(opt.gain) || 0.15)))); }
    cmd = cfg.python;
  } else if (step === 'capture') {
    const sec = Math.min(600, Math.max(3, Number(opt.sec) || 30));
    [cmd, args] = [process.execPath, [join(ROOT, 'tools', 'capture.mjs'), join(dir, 'app.mp4'), '--scene', '--sec', String(sec), '--size', opt.size === '720' ? '1280x720' : '1920x1080',
      '--url', `http://127.0.0.1:${PORT}/`, '--query', `project=${encodeURIComponent(name)}`]];
  } else throw new Error('모르는 작업: ' + step);
  const id = String(++seq);
  const job = { id, project: name, step, state: 'running', log: '', started: Date.now() };
  jobs.set(id, job);
  // 데스크탑 앱(Electron) 안에서는 앱 실행 파일을 Node 로 돌려 써요
  const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, PYTHONUNBUFFERED: '1', ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) } });
  job.stop = () => { if (job.state === 'running') { job.state = 'failed'; job.log += '\n멈췄어요.'; p.kill(); } };
  const add = (b) => { job.log = (job.log + b.toString()).slice(-20000); };
  p.stdout.on('data', add);
  p.stderr.on('data', add);
  p.on('error', (e) => { job.state = 'failed'; add(`\n실행하지 못했어요: ${e.message}`); });
  p.on('close', (code) => { if (job.state === 'running') job.state = code === 0 ? 'done' : 'failed'; job.ended = Date.now(); });
  return job;
}

// ── HTTP ────────────────────────────────────────────────
const body = (req) => new Promise((res, rej) => { let s = ''; req.on('data', (c) => { s += c; if (s.length > 5e6) rej(new Error('너무 커요')); }); req.on('end', () => { try { res(s ? JSON.parse(s) : {}); } catch (e) { rej(e); } }); });
const send = (res, code, v) => { res.writeHead(code, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };

async function api(req, res, path) {
  if (req.method === 'POST' && (req.headers.origin || '').length && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.origin)) return send(res, 403, { error: '다른 곳에서 온 요청이에요' });
  if (path === '/api/status') return send(res, 200, status());
  // 앱 업데이트(설정 창)
  if (path === '/api/update') return send(res, 200, updater.status());
  if (path.startsWith('/api/update/') && req.method === 'POST') {
    const act = path.slice(12);
    if (act === 'check') return send(res, 200, await updater.check());
    if (act === 'download') return send(res, 200, await updater.download());
    if (act === 'install') return send(res, 200, updater.install());
    if (act === 'pull') return send(res, 200, await updater.pull());
    if (act === 'open') { globalThis.aquaOpen?.(updater.status().page); return send(res, 200, updater.status()); }
  }
  if (path === '/api/projects' && req.method === 'POST') {
    const b = await body(req);
    const name = slug(b.name);
    if (!name) return send(res, 400, { error: '작품 이름을 적어 주세요' });
    if (b.scene?.schema !== 'digit-aqua/scene@1') return send(res, 400, { error: '장면 명세가 아니에요' });
    writeJson(join(PROJECTS, name, 'scene.json'), b.scene);
    return send(res, 200, projectInfo(name));
  }
  if (path === '/api/config' && req.method === 'POST') {
    const b = await body(req);
    const cfg = { ...readJson(CONFIG, {}) };
    if (typeof b.haloDir === 'string') cfg.haloDir = b.haloDir.trim().replace(/^~(?=\/)/, process.env.HOME || '~');
    writeJson(CONFIG, cfg);
    return send(res, 200, config());
  }
  if (path === '/api/run' && req.method === 'POST') {
    const b = await body(req);
    return send(res, 200, run(b.project, b.step, b));
  }
  const stop = path.match(/^\/api\/jobs\/(\d+)\/stop$/);
  if (stop && req.method === 'POST') { jobs.get(stop[1])?.stop(); return send(res, 200, jobs.get(stop[1]) || {}); }
  const m = path.match(/^\/api\/jobs\/(\d+)$/);
  if (m) return jobs.has(m[1]) ? send(res, 200, jobs.get(m[1])) : send(res, 404, { error: '작업이 없어요' });
  if (path === '/api/jobs') return send(res, 200, [...jobs.values()].slice(-10));
  return send(res, 404, { error: '없는 주소' });
}

function file(req, res, path) {
  const rel = normalize(decodeURIComponent(path)).replace(/^([/\\])+/, '');
  const inProjects = rel === 'projects' || rel.startsWith('projects' + sep);   // 작품 폴더는 앱 밖에 있을 수 있어요
  const base = inProjects ? PROJECTS : ROOT;
  const full = resolve(base, inProjects ? rel.slice(9) : rel || 'index.html');
  if (full !== base && !full.startsWith(base + sep)) { res.writeHead(403); return res.end(); }
  let st;
  try { st = statSync(full); } catch { res.writeHead(404); return res.end('없는 파일'); }
  const target = st.isDirectory() ? join(full, 'index.html') : full;
  if (st.isDirectory() && !existsSync(target)) { res.writeHead(404); return res.end(); }
  const size = st.isDirectory() ? statSync(target).size : st.size;
  const head = { 'content-type': TYPES[extname(target).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');   // 영상은 구간 요청으로 틀어요
  if (range && size) {
    const a = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const b = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (a > b || a >= size) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 });
    return createReadStream(target, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { ...head, 'content-length': size });
  createReadStream(target).pipe(res);
}

createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path.startsWith('/api/')) return api(req, res, path).catch((e) => send(res, 400, { error: e.message }));
  if (/^\/(\.git|projects\/config\.json)/.test(path)) { res.writeHead(404); return res.end(); }
  file(req, res, path);
}).listen(PORT, '127.0.0.1', () => console.log(`디지털 수족관: http://localhost:${PORT}  (제작 화면: 위쪽 「제작」 탭)`));
