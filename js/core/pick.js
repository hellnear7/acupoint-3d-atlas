/** 押した印から、これより奥にあるものは選ばない。体の裏側の印を取り違えないため。 */
const DEPTH = 0.1;

/**
 * 押した所の印を選ぶ。手前にあるものを優先し、同じくらいの奥行きなら、押した所に一番近いものにする。
 * origin と direction は、押した所から奥へ向かう線。spots は { code, at } の並び、radius は、その場所の印に当たる半径を返す関数。
 */
export function pickNearest({ origin, direction }, spots, radius) {
  const hits = [];
  for (const { code, at } of spots) {
    const dx = at.x - origin.x, dy = at.y - origin.y, dz = at.z - origin.z;
    const distance = dx * direction.x + dy * direction.y + dz * direction.z;
    const off = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - distance * distance));
    if (distance > 0 && off < radius(at)) hits.push({ code, distance, off });
  }
  if (!hits.length) return null;
  const front = Math.min(...hits.map(h => h.distance));
  const { code, distance } = hits.filter(h => h.distance < front + DEPTH).reduce((a, b) => (b.off < a.off ? b : a));
  return { code, distance };
}
