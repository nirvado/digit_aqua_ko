// 블렌더 3D 모델(assets/models/F###.glb)을 그려 수족관용 그림 assets/fish/F###.webp 를 만들어요(머리는 오른쪽).
// 납작하게 누운 모델(넙치·가자미·홍어)은 위에서 본 그림이 되고, fish 폴더의 views.json 에 종마다 어느 쪽 그림인지 적어요.
//   npm start &                          (앱 서버를 띄워 두고)
//   node tools/render_sprites.mjs [F158 F235 …]   (id 를 안 주면 전부)
import { readdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = process.env.APP_URL || 'http://localhost:5173/';
const only = process.argv.slice(2);
const ids = readdirSync(join(root, 'assets/models')).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4))
  .filter((id) => !only.length || only.includes(id)).sort();
const viewsFile = join(root, 'assets/fish/views.json');
const views = existsSync(viewsFile) ? JSON.parse(readFileSync(viewsFile, 'utf8')) : {};

// 독도 생물은 지내는 방식(fish.json 의 kind)에 따라: 붙어 서는 종·헤엄치는 종 = 넓은 쪽 옆에서(stand), 바닥에 놓인 종 = 위에서(lie)
const kinds = Object.fromEntries(JSON.parse(readFileSync(join(root, 'src/data/fish.json'), 'utf8')).species.map((s) => [s.catalogId, s.stand ? 'stand' : s.kind]));
const flipOf = (id) => id.startsWith('DF'); // 독도 새 어류 5종은 모델 머리가 왼쪽
const viewOf = (id) => (id.startsWith('F') ? 'auto' : kinds[id] === 'still' || kinds[id] === 'crawl' ? 'lie' : 'stand');

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'),
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 600000 });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('쪽 오류:', e.message));
await page.goto(base + 'tools/render_sprites.html', { waitUntil: 'load' });
await page.waitForFunction('window.ready');
let n = 0;
for (const id of ids) {
  try {
    const r = await page.evaluate((u, v, f) => window.renderFish(u, v, f), `${base}assets/models/${id}.glb`, viewOf(id), flipOf(id));
    writeFileSync(join(root, 'assets/fish', id + '.webp'), Buffer.from(r.data.split(',')[1], 'base64'));
    views[id] = r.view;
    n++;
  } catch (e) { console.log('△', id, e.message.split('\n')[0]); }
}
await browser.close();
writeFileSync(viewsFile, JSON.stringify(Object.fromEntries(Object.entries(views).sort()), null, 0) + '\n');
console.log(`${n}/${ids.length}종 그림 → assets/fish/`);
