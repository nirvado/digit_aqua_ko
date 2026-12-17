// 앱 화면을 프레임 단위로 찍어 영상(mp4)으로 만들어요 — 실시간 녹화와 달리 끊김이 없고 길이가 정확해요.
//   npm i --no-save puppeteer-core     (크롬은 설치된 것을 씀: CHROME=/usr/bin/google-chrome)
//   npm start &                         (앱을 http://localhost:5173 에 띄워 두고)
//   node tools/capture.mjs out.mp4 --sec 10 [--query "sea=jeju&mix=1"] [--size 1920x1080] [--fps 30] [--scene]
// --scene 은 화면의 「장면 재생」(영상 모드)을 처음부터 재생하며 찍어요. 필요: ffmpeg.
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const out = args[0] || 'aquarium.mp4';
const sec = Number(opt('sec', 10));
const fps = Number(opt('fps', 30));
const [w, h] = opt('size', '1920x1080').split('x').map(Number);
const url = `${opt('url', 'http://localhost:5173/')}?capture=1&${opt('query', '')}`;

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'), args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction('window.aquaStep');
if (args.includes('--scene')) await page.evaluate('window.aquaPlay()');
for (let i = 0; i < fps * 2; i++) await page.evaluate(`window.aquaStep(${1 / fps})`); // 2초 미리 돌려 자리 잡기

const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const total = Math.round(sec * fps);
for (let i = 0; i < total; i++) {
  const data = await page.evaluate(`(window.aquaStep(${1 / fps}), document.getElementById('tank').toDataURL('image/jpeg', 0.92))`);
  ff.stdin.write(Buffer.from(data.split(',')[1], 'base64'));
  if (i % (fps * 5) === 0) console.log(`${Math.round(i / fps)}/${sec}초`);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
await browser.close();
console.log('완성:', out);
