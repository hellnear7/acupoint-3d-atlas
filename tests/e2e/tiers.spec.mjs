// ツボの分け方（実務・試験・そのほか）のオンオフ。
import { readFileSync } from 'node:fs';
import { test, expect, App } from './app.mjs';
import { tiersOf } from '../../js/core/points.js';

const points = JSON.parse(readFileSync(new URL('../../data/acupoints.json', import.meta.url))).acupoints;
const count = (...tiers) => points.filter(p => tiersOf(p).some(t => tiers.includes(t))).length;
const off = points.find(p => !p.practical && p.study);

class TierApp extends App {
  tier(id) { return this.$(`#tiers [data-tier="${id}"]`); }
  rows() { return this.$('#point-list .item'); }
}

test('最初は「実務でよく使う」だけが出る。オンオフは一覧と 3D に効き、読み直しても残る', async ({ page }) => {
  const app = new TierApp(page);
  await app.open();
  await expect(app.rows()).toHaveCount(count('practical'));
  await expect(app.tier('practical')).toHaveAttribute('aria-checked', 'true');
  await app.loaded();
  await app.cameraStill();
  const before = await app.frame();
  await app.tier('study').click();
  await expect(app.rows()).toHaveCount(count('practical', 'study'));
  await page.waitForTimeout(200);
  expect(await app.changed(before, await app.frame()), '3D の印が増える').toBeGreaterThan(0.0005);
  await app.tier('practical').click();
  await expect(app.rows()).toHaveCount(count('study'));
  await page.reload();
  await expect(app.rows()).toHaveCount(count('study'));
  await app.tier('study').click();
  await expect(app.$('#tiers')).toContainText('どれかをオンにすると');
});

test('名前で探すと、オフの分け方のツボも見つかる。開くと、どの分け方かが分かる', async ({ page }) => {
  const app = new TierApp(page);
  await app.open();
  await app.$('#search-input').fill(off.code);
  await expect(app.$(`#point-list [data-code="${off.code}"]`)).toContainText('オフ');
  await expect(app.$('#off-count')).toBeVisible();
  await app.$(`#point-list [data-code="${off.code}"]`).click();
  await expect(app.$('#point-tiers')).toContainText('試験・教育で重視');
});

test('クイズの範囲にも、オンオフが効く', async ({ page }) => {
  const app = new TierApp(page);
  await app.open('#/quiz');
  await expect(app.$('#quiz-range')).toContainText(`${count('practical')} 穴`);
  await app.tier('study').click();
  await expect(app.$('#quiz-range')).toContainText(`${count('practical', 'study')} 穴`);
  await app.tier('study').click();
  await app.tier('practical').click();
  await expect(app.$('#btn-quiz-start')).toBeDisabled();
});

test('分け方を変えても、保存してあるお気に入りとメモは消えない', async ({ page }) => {
  await page.addInitScript(code => { localStorage.acupoint_3d_atlas_v2 ??= JSON.stringify({ favorites: [code], notes: { [code]: '覚え方' } }); }, off.code);
  const app = new TierApp(page);
  await app.open();
  await app.tier('practical').click();
  await app.tier('rest').click();
  // お気に入りだけを出すと、オフの分け方のツボでも出る
  await app.$('#btn-favorites').click();
  await expect(app.rows()).toHaveCount(1);
  await app.rows().first().click();
  await expect(app.$('#memo')).toHaveValue('覚え方');
  expect(await page.evaluate(() => JSON.parse(localStorage.acupoint_3d_atlas_v2))).toEqual({ favorites: [off.code], notes: { [off.code]: '覚え方' } });
});

test('ツボの詳細に、取り方・深さの測り方ごとの値・注意・出典が出て、横にはみ出さない', async ({ page }) => {
  const app = new TierApp(page);
  for (const code of ['BL23', 'ST36', points.find(p => p.find && !p.depths).code]) {
    const p = points.find(x => x.code === code);
    await app.open(`#/points/${code}`);
    await expect(app.field('title')).toBeVisible();
    if (p.find) await expect(app.field('find')).toContainText(p.find.slice(0, 8));
    if (p.depths) for (const kind of new Set(p.depths.map(d => d.kind))) await expect(app.field('depth')).toContainText(kind); else await expect(app.field('depth')).toContainText(/未確認|載せていない/);
    await expect(app.field('caution')).toHaveCount(p.caution || p.cautions?.length ? 1 : 0);
    const wide = await page.evaluate(() => { const right = document.querySelector('#detail').getBoundingClientRect().right; return [...document.querySelectorAll('#detail *')].filter(e => e.getBoundingClientRect().right > right + 1).length; });
    expect(wide, code).toBe(0);
  }
});

test('症状で絞って、合うツボがオフの分け方にだけあるときは、無いと言わずに知らせて出せる', async ({ page }) => {
  const app = new TierApp(page);
  await app.open();
  const hit = points.filter(p => p.effects.includes('歯痛'));
  await app.toggle('effect', '歯痛');
  const on = hit.filter(p => p.practical).length;
  if (on) await expect(app.$('#btn-show-off')).toContainText(`あと ${hit.length - on} 穴`); else await expect(app.$('#point-list')).toContainText(`オフの分け方に ${hit.length} 穴ある`);
  await app.$(on ? '#btn-show-off' : '#point-list .empty button').click();
  await expect(app.rows()).toHaveCount(hit.length);
});

test('分け方のオンオフは、詳細の前後のツボと、図鑑の近くのツボにも効く', async ({ page }) => {
  const app = new TierApp(page);
  await app.open('#/points/ST36');
  const stomach = points.filter(p => p.meridian === 'ST'), at = stomach.findIndex(p => p.code === 'ST36'), before = stomach.slice(0, at).filter(p => p.practical).at(-1);
  await expect(app.$(`#detail a.btn[href="#/points/${before.code}"]`)).toBeVisible();
  await app.open('#/anatomy/muscle/piriformis-muscle');
  const near = points.filter(p => p.muscleIds.includes('piriformis-muscle')), on = near.filter(p => p.practical);
  await expect(app.$('#detail a.chip[href^="#/points/"]')).toHaveCount(on.length);
  if (near.length > on.length) await expect(app.$('#detail')).toContainText(`オフの分け方のツボが ${near.length - on.length} 穴`);
});
