// 블렌더에서 만든 3D 물고기(GLB, 뼈대 + Swim_Loop)를 앱용으로 가볍게 줄여 assets/models/F###.glb 로 들여놓아요.
//   npm i --no-save @gltf-transform/cli
//   node tools/import_models.mjs <GLB 폴더(F###_국명.glb)> [--force]
// 텍스처는 WebP, 정점은 양자화, 삼각형은 1/4 로 줄임(종당 2~3MB → 약 0.3MB). 뼈대와 Swim_Loop 는 그대로.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = process.argv[2];
const force = process.argv.includes('--force');
if (!src) { console.error('GLB 폴더를 주세요'); process.exit(1); }
const out = join(root, 'assets', 'models');
mkdirSync(out, { recursive: true });
let made = 0, kept = 0, failed = 0;
for (const f of readdirSync(src).filter((n) => /^[A-Z]{1,2}\d+.*\.glb$/.test(n)).sort()) {
  const id = f.match(/^([A-Z]{1,2}\d+)/)[1];
  const dst = join(out, id + '.glb');
  if (!force && existsSync(dst) && statSync(dst).mtimeMs >= statSync(join(src, f)).mtimeMs) { kept++; continue; }
  try {
    execFileSync('npx', ['gltf-transform', 'optimize', join(src, f), dst, '--compress', 'quantize', '--texture-compress', 'webp',
      '--simplify', 'true', '--simplify-ratio', '0.25', '--simplify-error', '0.002',
      '--flatten', 'false', '--join', 'false', '--palette', 'false', '--instance', 'false'], { stdio: 'pipe' });
    made++;
  } catch (e) { failed++; console.log('△', id, String(e.stderr || e.message).trim().split('\n').pop()); }
}
console.log(`${made}개 들여놓음 · ${kept}개 그대로 · ${failed}개 실패 → ${out}`);
