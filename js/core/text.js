// 検索用の正規化。全角半角・大文字小文字・カタカナとひらがな・空白・字体（臀と殿、頸と頚など）・数字の書き方の違いを無視する。
const VARIANTS = { 臀: '殿', 頸: '頚', 靭: '靱', 鼠: '鼡', 彎: '弯', 缺: '欠', 鐘: '鍾', 攢: '攅' };
const DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const kanjiNumber = n => (n >= 20 ? String(n) : (n >= 10 ? '十' : '') + DIGITS[n % 10]);

export function normalize(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[臀頸靭鼠彎缺鐘攢]/g, c => VARIANTS[c])
    .replace(/第(\d+)/g, (_, n) => `第${kanjiNumber(Number(n))}`)
    .replace(/\s+/g, ' ')
    .trim();
}

export function matches(query, haystack) {
  const q = normalize(query);
  return q === '' || normalize(haystack).includes(q);
}
