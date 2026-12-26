// 骨・筋肉の項目に、カメラを寄せる。図鑑とクイズで使う。
import { focusParts } from '../viewer/aim.js';

export const focusItem = ({ stage, layers, data }, item, side) => focusParts(stage, layers, {
  layer: item.kind, parts: item.parts, limb: data.anatomy.region(item.region).limb, blocker: item.kind === 'muscle' ? 'bone' : null,
  side: side ?? defaultSide(layers, item),
});
/** 左右があるものは、指定が無ければ左を見る。 */
export const defaultSide = (layers, item) => (layers.hasSides(item.kind, item.parts) ? 'l' : null);
