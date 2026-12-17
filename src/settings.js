// 설정 창: 앱 업데이트(GitHub Release 에서 새 버전 확인 → 내려받기 → 설치)와, 저장소를 내려받아 쓰는 경우의 git pull.
const $ = (id) => document.getElementById(id);
const post = (act) => fetch(`api/update/${act}`, { method: 'POST' }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; });
let timer = null;

function show(s, note = '') {
  $('updCur').textContent = `v${s.current}`;
  $('updLatest').textContent = s.latest ? `v${s.latest}` : '-';
  const busy = s.phase === 'checking' || s.phase === 'downloading' || s.phase === 'installing';
  $('updCheck').disabled = busy;
  $('updGet').hidden = !(s.available && s.asset && s.phase !== 'ready' && s.phase !== 'installing');
  $('updGet').disabled = s.phase === 'downloading';
  $('updGet').textContent = s.phase === 'downloading' ? `내려받는 중 ${Math.round(s.progress * 100)}%` : s.packaged ? `내려받아 설치 (${s.asset?.mb || '?'}MB)` : `내려받기 (${s.asset?.mb || '?'}MB)`;
  $('updInstall').hidden = !(s.phase === 'ready' && s.packaged);
  $('updBarWrap').hidden = s.phase !== 'downloading';
  $('updBar').style.width = `${Math.round(s.progress * 100)}%`;
  $('updNotes').hidden = !(s.available && s.notes);
  $('updNotes').textContent = s.notes || '';
  $('updGit').hidden = !s.git;
  $('updPullLog').hidden = !s.pullLog;
  $('updPullLog').textContent = s.pullLog || '';
  $('updDot').hidden = !s.available;
  $('updMsg').textContent = note || s.error
    || (s.phase === 'checking' ? 'GitHub 에서 확인하는 중이에요…'
      : s.phase === 'installing' ? '앱을 끄고 새 버전으로 바꿔 넣는 중이에요. 곧 다시 열려요.'
      : s.phase === 'ready' ? (s.packaged ? `v${s.latest} 을(를) 받아 두었어요. 설치하면 앱이 잠깐 꺼졌다가 다시 열려요.` : `받아 두었어요: ${s.file}`)
      : s.available ? `새 버전 v${s.latest} 이(가) 있어요.`
      : s.latest ? '지금 버전이 최신이에요.'
      : '「업데이트 확인」을 누르면 GitHub 에 올라온 새 버전을 찾아요.');
  clearTimeout(timer);
  if (s.phase === 'downloading' && !$('settings').hidden) timer = setTimeout(refresh, 700);
  // 다 받으면 설치한 앱에서는 바로 설치로 이어 감
  if (s.phase === 'ready' && s.packaged && show.auto) { show.auto = false; run('install'); }
}

const refresh = () => fetch('api/update').then((r) => r.json()).then((s) => show(s)).catch(() => {});
async function run(act) {
  try { show(await post(act)); if (act === 'download') timer = setTimeout(refresh, 500); }
  catch (e) { const s = await fetch('api/update').then((r) => r.json()); show(s, String(e.message || e)); }
}

export function init() {
  if (location.search.includes('capture=1')) return;
  const open = () => { $('settings').hidden = false; refresh(); };
  window.aquaSettings = open;
  $('openSettings').onclick = open;
  $('closeSettings').onclick = () => { $('settings').hidden = true; };
  $('settings').onclick = (e) => { if (e.target === $('settings')) $('settings').hidden = true; };
  $('updCheck').onclick = () => { $('updMsg').textContent = 'GitHub 에서 확인하는 중이에요…'; run('check'); };
  $('updGet').onclick = () => { show.auto = true; run('download'); };
  $('updInstall').onclick = () => run('install');
  $('updPage').onclick = async () => { const s = await post('open').catch(() => null); if (s && !navigator.userAgent.includes('Electron')) window.open(s.page, '_blank'); };
  $('updPull').onclick = async () => { $('updPull').disabled = true; await run('pull'); $('updPull').disabled = false; };
  // 앱을 열 때 한 번 조용히 확인해, 새 버전이 있으면 「설정」 옆에 점을 켬
  post('check').then((s) => { $('updDot').hidden = !s.available; }).catch(() => {});
}
