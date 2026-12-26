// GLB の中の部品名を読む。3D ライブラリを使わず、先頭の JSON だけを見る。
import { readFileSync } from 'node:fs';
export function glbParts(url) {
  const b = readFileSync(url);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  return json.nodes.filter(n => 'mesh' in n).map(n => n.name);
}
