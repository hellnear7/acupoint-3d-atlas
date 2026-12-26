// 検索用の正規化。全角半角・大文字小文字・カタカナとひらがな・空白の違いを無視する。
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, ' ')
    .trim();
}

export function matches(query, haystack) {
  const q = normalize(query);
  return q === '' || normalize(haystack).includes(q);
}
