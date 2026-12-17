// 3D 보기에 쓰는 three.js 파일만 vendor/three/ 로 옮겨 둬요(npm run vendor).
// 데스크탑 앱을 묶을 때 node_modules 의 examples 폴더가 빠져서, 앱이 쓰는 파일은 저장소에 따로 둡니다.
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const from = join(root, 'node_modules', 'three');
const to = join(root, 'vendor', 'three');
const files = [
  ['build/three.module.js', 'build/three.module.js'], ['build/three.core.js', 'build/three.core.js'], ['LICENSE', 'LICENSE'],
  ...['loaders/GLTFLoader.js', 'controls/OrbitControls.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js'].map((f) => [`examples/jsm/${f}`, `addons/${f}`]),
];
for (const [a, b] of files) { mkdirSync(dirname(join(to, b)), { recursive: true }); cpSync(join(from, a), join(to, b)); }
console.log(`three ${JSON.parse(readFileSync(join(from, 'package.json'), 'utf8')).version} → vendor/three (${files.length}개)`);
