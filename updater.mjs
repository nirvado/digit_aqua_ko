// 앱 업데이트: GitHub Release 의 새 버전(dmg)을 확인 → 내려받기 → 실행 중인 앱과 바꿔 넣고 다시 열기.
// 저장소를 내려받아(git clone) npm start 로 쓰는 경우에는 「GitHub에서 최신 코드 받기」(git pull)를 씁니다.
import { spawn, execFile } from 'node:child_process';
import { accessSync, constants, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const REPO = String(pkg.repository?.url || pkg.repository || '').replace(/^github:|^https:\/\/github\.com\/|\.git$/g, '') || 'nirvado/digit_aqua_ko';
const WORK = process.env.AQUA_UPDATES || join(tmpdir(), 'digitaqua-updates');

/** 실행 중인 .app 묶음 경로(…/DigitAqua.app). 앱으로 설치해 쓰는 중이 아니면 null */
export const bundlePath = (execPath = process.execPath) => (execPath.match(/^(.*?\.app)\/Contents\/MacOS\//) || [])[1] || null;

export const parseVer = (v) => String(v || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
export function newer(a, b) {
  const x = parseVer(a), y = parseVer(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/** Release 에 붙은 파일 가운데 이 컴퓨터에 맞는 dmg */
export function pickAsset(assets = [], arch = process.arch) {
  const dmgs = assets.filter((a) => /\.dmg$/i.test(a.name));
  return dmgs.find((a) => a.name.includes(arch)) || dmgs[0] || null;
}

const state = {
  current: pkg.version, repo: REPO, packaged: !!bundlePath(), git: existsSync(join(ROOT, '.git')),
  phase: 'idle',            // idle | checking | downloading | ready | installing
  latest: null, available: false, notes: '', page: `https://github.com/${REPO}/releases`, asset: null,
  progress: 0, file: null, error: '', checkedAt: 0, pullLog: '',
};
export const status = () => ({ ...state });

function explain(code) {
  if (code === 404) return '올라온 새 버전(Release)이 아직 없거나, 저장소가 비공개라 볼 수 없어요.';
  if (code === 403 || code === 429) return 'GitHub 요청 횟수 제한에 걸렸어요. 잠시 뒤에 다시 눌러 주세요.';
  return `GitHub 응답 ${code}`;
}

export async function check() {
  if (state.phase === 'downloading' || state.phase === 'installing') return status();
  state.phase = 'checking';
  state.error = '';
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'digit-aqua-app' } });
    if (!r.ok) throw new Error(explain(r.status));
    const j = await r.json();
    const a = pickAsset(j.assets);
    state.latest = String(j.tag_name || '').replace(/^v/, '');
    state.notes = String(j.body || '').slice(0, 2000);
    state.page = j.html_url || state.page;
    state.asset = a ? { name: a.name, mb: Math.round(a.size / 1e6), url: a.browser_download_url } : null;
    state.available = newer(state.latest, state.current);
    state.checkedAt = Date.now();
  } catch (e) {
    state.error = `확인하지 못했어요: ${e.message || e}`;
  }
  state.phase = state.file && existsSync(state.file) ? 'ready' : 'idle';
  return status();
}

export async function download() {
  if (state.phase === 'downloading') return status();
  if (!state.available || !state.asset) throw new Error('받을 새 버전이 없어요. 먼저 「업데이트 확인」을 눌러 주세요.');
  state.phase = 'downloading';
  state.progress = 0;
  state.error = '';
  (async () => {
    try {
      mkdirSync(WORK, { recursive: true });
      const file = join(WORK, state.asset.name);
      const r = await fetch(state.asset.url, { headers: { 'user-agent': 'digit-aqua-app' } });
      if (!r.ok || !r.body) throw new Error(explain(r.status));
      const total = Number(r.headers.get('content-length')) || state.asset.mb * 1e6;
      const out = createWriteStream(file + '.part');
      let got = 0;
      for await (const chunk of r.body) {
        got += chunk.length;
        state.progress = Math.min(0.999, got / total);
        if (!out.write(chunk)) await new Promise((res) => out.once('drain', res));
      }
      await new Promise((res, rej) => { out.on('error', rej); out.end(res); });
      renameSync(file + '.part', file);
      state.file = file;
      state.progress = 1;
      state.phase = 'ready';
    } catch (e) {
      state.error = `내려받지 못했어요: ${e.message || e}`;
      state.phase = 'idle';
    }
  })();
  return status();
}

// 앱이 꺼지기를 기다렸다가 dmg 안의 앱으로 바꿔 넣고 다시 여는 스크립트(앱과 따로 돌아요)
const INSTALL_SH = `#!/bin/bash
# 인자: <dmg> <앱 경로> <기다릴 pid> <기록 파일>
DMG="$1"; APP="$2"; PID="$3"; LOG="$4"
exec >>"$LOG" 2>&1
echo "== $(date '+%F %T') $DMG → $APP"
for i in $(seq 1 120); do kill -0 "$PID" 2>/dev/null || break; sleep 0.5; done
MNT=$(mktemp -d /tmp/digitaqua-dmg.XXXXXX)
giveup() { echo "실패: $1"; hdiutil detach "$MNT" -quiet 2>/dev/null; open "$DMG"; open "$APP" 2>/dev/null; exit 1; }
hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$MNT" "$DMG" || giveup "dmg 열기"
NEW=$(find "$MNT" -maxdepth 1 -name '*.app' | head -1)
[ -n "$NEW" ] || giveup "dmg 안에 앱이 없음"
rm -rf "$APP.new"
ditto "$NEW" "$APP.new" || giveup "새 앱 복사"
hdiutil detach "$MNT" -quiet
xattr -cr "$APP.new"
codesign --force --deep --sign - "$APP.new" || echo "경고: 임시 서명을 다시 하지 못함"
rm -rf "$APP.old"
[ -e "$APP" ] && { mv "$APP" "$APP.old" || giveup "기존 앱 옮기기"; }
mv "$APP.new" "$APP" || { mv "$APP.old" "$APP"; giveup "새 앱 넣기"; }
rm -rf "$APP.old"
echo "끝 — 다시 엽니다"
open "$APP"
`;

/** 받은 dmg 로 바꿔 넣기 시작. 부른 쪽은 곧바로 앱을 꺼야 해요(quit). */
export function install(quit) {
  const app = bundlePath();
  if (!app) throw new Error('맥에 설치한 앱(.app)에서만 바로 설치할 수 있어요. 지금은 아래 「내려받기 쪽 열기」로 dmg 를 받아 주세요.');
  if (!state.file || !existsSync(state.file)) throw new Error('받아 둔 파일이 없어요. 먼저 내려받아 주세요.');
  try { accessSync(dirname(app), constants.W_OK); } catch { throw new Error(`${dirname(app)} 폴더에 쓸 권한이 없어요. 받은 dmg(${state.file})를 직접 열어 설치해 주세요.`); }
  mkdirSync(WORK, { recursive: true });
  const sh = join(WORK, 'install.sh');
  writeFileSync(sh, INSTALL_SH, { mode: 0o755 });
  spawn('/bin/bash', [sh, state.file, app, String(process.pid), join(WORK, 'install.log')], { detached: true, stdio: 'ignore' }).unref();
  state.phase = 'installing';
  setTimeout(() => (quit || globalThis.aquaQuit || (() => process.exit(0)))(), 800);
  return status();
}

/** 저장소를 내려받아 쓰는 경우: git pull 로 최신 코드 받기 */
export function pull() {
  if (!state.git) throw new Error('git 으로 내려받은 폴더가 아니에요. 설치한 앱은 「업데이트 확인」을 써 주세요.');
  return new Promise((res) => {
    execFile('git', ['pull', '--ff-only'], { cwd: ROOT, timeout: 300000 }, (err, out, errOut) => {
      state.pullLog = `${out || ''}${errOut || ''}`.trim().slice(-2000) || (err ? String(err.message) : '');
      state.error = err ? 'git pull 이 실패했어요. 아래 기록을 확인해 주세요.' : '';
      res(status());
    });
  });
}

