// Three.js の使う部分だけを lib/three.js にまとめる。three を更新したら `npm run build:lib` を実行してコミットする。
import { build } from 'esbuild';
import { copyFile, readFile, writeFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile('node_modules/three/package.json', 'utf8'));
await build({
  stdin: {
    contents: `
      export {
        AmbientLight, Bone, BoxGeometry, BufferAttribute, BufferGeometry, Box3, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide,
        Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera,
        Quaternion, Raycaster, RingGeometry, Scene, Skeleton, SkinnedMesh, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry,
        Uint16BufferAttribute, Vector2, Vector3, WebGLRenderer, Euler, MathUtils
      } from 'three';
      export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
      export { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: 'lib/three.js', legalComments: 'none',
  banner: { js: `/*! three.js r${version} (MIT) https://github.com/mrdoob/three.js — scripts/build-lib.mjs で生成。手で直さない */` },
});
const from = 'node_modules/three/examples/jsm/libs/draco/gltf';
for (const f of ['draco_decoder.wasm', 'draco_wasm_wrapper.js']) await copyFile(`${from}/${f}`, `lib/draco/${f}`);
await copyFile('node_modules/three/LICENSE', 'lib/three.LICENSE.txt');
await writeFile('lib/README.md', `# lib/\n\n- \`three.js\` — three.js ${version}（MIT、\`three.LICENSE.txt\`）の使う部分だけをまとめたもの\n- \`draco/\` — three.js に付属する Draco デコーダー（Apache-2.0、https://github.com/google/draco）\n\n\`npm run build:lib\` で作り直す。手で直さない。\n`);
