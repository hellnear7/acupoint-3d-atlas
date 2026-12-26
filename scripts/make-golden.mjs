// 作り替える前のアプリを動かして、絞り込みの期待値を採る。
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { App } from '../tests/e2e/app.mjs';
const cases = [
  {}, { search: 'LI4' }, { search: '合谷' }, { search: 'ごうこく' }, { search: '迷走神経' }, { search: '大腸経' }, { search: 'li' }, { search: 'zzz' },
  { chips: [['effect', '腰痛']] }, { chips: [['effect', '腰痛'], ['effect', '膝痛']] }, { chips: [['effect', '腰痛'], ['effect', '膝痛']], logic: 'AND' },
  { chips: [['group', '原穴']] }, { chips: [['group', '五兪穴']] }, { chips: [['region', '背部・腰']] }, { chips: [['evidence', '臨床研究多']] },
  { chips: [['region', '下肢'], ['evidence', '伝統・経験中心'], ['effect', '腰痛']] }, { chips: [['effect', '腰痛']], search: '坐骨' },
];
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage({ viewport: { width: 1280, height: 800 }, baseURL: process.argv[2] });
const app = new App(page); await app.open();
for (const c of cases) {
  for (const [k, n] of c.chips || []) await app.toggle(k, n);
  if (c.logic) await app.logic(c.logic);
  if (c.search) await app.search(c.search);
  await app.tab('list'); c.codes = await app.codes();
  if (c.logic) await app.logic('OR');
  await app.reset();
}
writeFileSync(new URL('../tests/e2e/golden-filters.json', import.meta.url), JSON.stringify(cases, null, 1) + '\n');
console.log(cases.map(c => JSON.stringify({ ...c, codes: c.codes.length })).join('\n'));
await b.close();
