// 데스크탑 앱: 앱 서버(server.mjs)를 안에서 띄우고 그 화면을 창으로 열어요.
//   npm run app        (개발 중 바로 열기)
//   npm run dist:mac   (맥에서 dist/ 에 .dmg · .zip 만들기)
import { app, BrowserWindow, Menu, shell, dialog } from 'electron';
import { createServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// 작품(장면·컷·완성 영상)은 문서 폴더에 둬요 — 앱을 새로 깔아도 남도록
const projects = join(app.getPath('documents'), 'DigitAqua');
mkdirSync(projects, { recursive: true });
process.env.AQUA_PROJECTS = projects;
process.env.AQUA_UPDATES = join(app.getPath('userData'), 'updates');
globalThis.aquaQuit = () => app.quit();
globalThis.aquaOpen = (url) => shell.openExternal(url);
// Finder 에서 연 앱은 PATH 가 짧아 Homebrew 의 ffmpeg · python3 를 못 찾으므로 덧붙임
if (process.platform === 'darwin') process.env.PATH = `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}`;

const freePort = () => new Promise((res, rej) => {
  const s = createServer();
  s.once('error', rej);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
});

let win = null;
let port = 0;

function open() {
  win = new BrowserWindow({ width: 1600, height: 960, minWidth: 1100, minHeight: 700, backgroundColor: '#06131f', title: '디지털 수족관',
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.loadURL(`http://127.0.0.1:${port}/`);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.on('closed', () => { win = null; });
}

const menu = () => Menu.buildFromTemplate([
  ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
  { label: '파일', submenu: [
    { label: '설정 · 업데이트…', accelerator: 'CmdOrCtrl+,', click: () => win?.webContents.executeJavaScript('window.aquaSettings && window.aquaSettings()') },
    { label: '작품 폴더 열기', accelerator: 'CmdOrCtrl+Shift+O', click: () => shell.openPath(projects) },
    process.platform === 'darwin' ? { role: 'close', label: '창 닫기' } : { role: 'quit', label: '끝내기' },
  ] },
  { role: 'editMenu', label: '편집' },
  { label: '보기', submenu: [
    { role: 'reload', label: '다시 불러오기' }, { role: 'togglefullscreen', label: '전체 화면' },
    { type: 'separator' }, { role: 'zoomIn', label: '크게' }, { role: 'zoomOut', label: '작게' }, { role: 'resetZoom', label: '원래 크기' },
    { type: 'separator' }, { role: 'toggleDevTools', label: '개발자 도구' },
  ] },
  { role: 'windowMenu', label: '창' },
]);

app.whenReady().then(async () => {
  try {
    port = Number(process.env.AQUA_PORT) || await freePort();
    process.env.PORT = String(port);
    await import('../server.mjs');
  } catch (e) {
    dialog.showErrorBox('디지털 수족관', `앱을 시작하지 못했어요.\n${e.message || e}`);
    return app.quit();
  }
  Menu.setApplicationMenu(menu());
  open();
  app.on('activate', () => { if (!win) open(); });
});

app.on('window-all-closed', () => app.quit());
