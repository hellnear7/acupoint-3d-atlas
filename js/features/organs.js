// 臓器の色分け。五臓六腑に当たらない部品は null を返し、表示しない。
const HIDE = /lymph| nodes?\b|parathyroid|salivary|facial node|supraclavicular|axillary|inguinal|iliac|popliteal|genitalia|testis|epididymis|deferens|seminal|prostate|mouth|tongue|gingiva|palate|tonsil|thyroid|pineal|peritoneal|mesocolon|meso-appendix|omentum|larynx|pharynx|nose|nasal/;
const COLORS = [
  [/lung|bronch|trachea/, '#93c5fd'], [/heart|atrium|ventricle|valve|papillary/, '#ef5a4e'], [/liver/, '#b06a2c'], [/gallbladder|biliary/, '#4fb56a'],
  [/spleen/, '#a97bd8'], [/stomach|o?esophagus/, '#fb9a4c'], [/pancrea/, '#f2cf45'], [/duodenum|jejunum|ileum|small intestine/, '#fdc38a'],
  [/colon|appendix|caecum|rectum|taenia/, '#d98a2b'], [/kidney|suprarenal/, '#3fa7dd'], [/bladder|urinary|ureter|urethra/, '#6cc7f2'],
];
export function organColor(name, group = '') {
  const s = `${name} ${group}`.toLowerCase();
  if (HIDE.test(s)) return null;
  return COLORS.find(([re]) => re.test(s))?.[1] ?? null;
}
