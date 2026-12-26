// 科目の図: 状態の切り替え・順に送る・大きく見る・言葉での説明。
import { readFileSync } from 'node:fs';
import { test, expect, App } from './app.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url)));
const index = load('data/study/index.json'), all = index.subjects.filter(s => s.figures).flatMap(s => load(`data/study/${s.figures}`).figures.map(f => ({ ...f, subject: s.id })));
const chips = all.find(f => f.states?.length > 1 && !f.steps), steps = all.find(f => f.steps && f.states.some(s => s.aside)), warned = all.find(f => f.warns);

class FigureApp extends App {
  async unit(f) { await this.open(`#/study/${f.subject}/${f.unit}`); await expect(this.$(`.exam[data-unit="${f.unit}"]`)).toBeVisible({ timeout: 15_000 }); return this.$(`[data-figure="${f.id}"]`).first(); }
}
/** いま出ている説明。ほかの状態の説明は、高さをそろえるために隠して重ねてある。 */
const say = fig => fig.locator('.fig-say:not([data-off])');

test('状態を選ぶと、図と説明が変わり、下の絵の位置は動かない', async ({ page }) => {
  const app = new FigureApp(page), fig = await app.unit(chips), [a, b] = chips.states;
  await expect(say(fig)).toContainText(a.text.slice(0, 8));
  const look = () => fig.locator('.fig-svg').evaluate(s => [...s.querySelectorAll('*')].map(e => e.getAttribute('class')).join()), top = () => fig.evaluate(e => e.querySelector('.fig-svg').getBoundingClientRect().top - e.getBoundingClientRect().top);
  const before = await look(), at = await top();
  await fig.locator(`[data-state="${b.id}"]`).click();
  await expect(fig.locator(`[data-state="${b.id}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(say(fig)).toHaveCount(1);
  await expect(say(fig)).toContainText(b.text.slice(0, 8));
  expect(await look()).not.toBe(before);
  expect(Math.abs((await top()) - at)).toBeLessThan(1);
});

test('順番のある図は「全体」から始まり、1 段ずつ送れて、最後の段から「全体」へ戻れる。自動では始まらず、押すと最後まで進んで止まる', async ({ page }) => {
  await page.clock.install();
  const app = new FigureApp(page), fig = await app.unit(steps), order = steps.states.filter(s => s.id !== 'all' && !s.aside), n = order.length, place = fig.locator('.fig-place');
  await page.clock.runFor(20_000);
  await expect(place).toHaveText(`全 ${n} 段`);
  // 「全体」では、どこも薄くしない
  await expect(fig.locator('.fig-svg .dim')).toHaveCount(0);
  await expect(fig.locator('[data-fig="back"]')).toBeDisabled();
  // 続けて押せるように、送っても「次の段」の場所が変わらない
  const next = fig.locator('[data-fig="next"]'), spot = () => next.evaluate((e, id) => e.getBoundingClientRect().top - document.querySelector(`[data-figure="${id}"]`).getBoundingClientRect().top, steps.id), at = await spot();
  await next.click();
  await expect(place).toHaveText(`1 / ${n}`);
  await expect(say(fig)).toContainText(`1. ${order[0].label}`);
  expect(Math.abs((await spot()) - at)).toBeLessThan(1);
  await next.click();
  await expect(place).toHaveText(`2 / ${n}`);
  await fig.locator('[data-fig="back"]').click();
  await expect(place).toHaveText(`1 / ${n}`);
  await fig.locator('[data-fig="play"]').click();
  await expect(fig.locator('[data-fig="play"]')).toHaveAttribute('data-playing', 'true');
  await page.clock.runFor(15_000 * n);
  await expect(place).toHaveText(`${n} / ${n}`);
  await expect(fig.locator('[data-fig="play"]')).toHaveAttribute('data-playing', 'false');
  await expect(next).toContainText('全体へ');
  await next.click();
  await expect(place).toHaveText(`全 ${n} 段`);
});

test('順番の外の状態を見たあとは、元の段へ戻れて、続きへも進める', async ({ page }) => {
  const app = new FigureApp(page), fig = await app.unit(steps), aside = steps.states.find(s => s.aside), n = steps.states.filter(s => s.id !== 'all' && !s.aside).length;
  const chip = fig.locator(`[data-state="${aside.id}"]`), place = fig.locator('.fig-place'), next = fig.locator('[data-fig="next"]');
  await next.click();
  await next.click();
  await expect(place).toHaveText(`2 / ${n}`);
  await chip.click();
  await expect(say(fig)).toContainText(aside.text.slice(0, 8));
  await expect(place).toHaveText('ほか');
  await fig.locator('[data-fig="back"]').click();
  await expect(place).toHaveText(`2 / ${n}`);
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await chip.click();
  await next.click();
  await expect(place).toHaveText(`3 / ${n}`);
});

test('大きく見ると、同じ状態のまま開く。閉じる・Esc・戻る操作のどれでも、単元に残り、見ていた状態を引き継ぐ', async ({ page }) => {
  const app = new FigureApp(page), fig = await app.unit(chips), [a, b] = chips.states, box = app.$('dialog.fig-dialog'), url = page.url();
  const pressed = (root, s) => expect(root.locator(`[data-state="${s.id}"]`)).toHaveAttribute('aria-pressed', 'true');
  let now = a, other = b;
  for (const close of [() => box.locator('[data-fig="close"]').click(), () => page.keyboard.press('Escape'), () => page.goBack()]) {
    await fig.locator('[data-fig="large"]').click();
    await expect(box).toBeVisible();
    await pressed(box, now);
    await box.locator(`[data-state="${other.id}"]`).click();
    await close();
    await expect(box).toHaveCount(0);
    await pressed(fig, other);
    expect(page.url()).toBe(url);
    [now, other] = [other, now];
  }
  // 閉じたあとの戻る操作は、ふつうに前の画面へ戻る
  await page.evaluate(h => { location.hash = h; }, `#/study/${chips.subject}`);
  await expect(app.$(`.exam[data-subject="${chips.subject}"]`)).toBeVisible();
  await page.goBack();
  await expect(fig).toBeVisible();
});

// 目立たせる所が、図の上から下まで散らばる図と、どの段も薄くしない図
for (const id of ['medical-overview-04-a', 'clinical-general-12-a']) test(`大きく見る窓では、元の図より大きく出て、選んだ所が見える位置へ動く（${id}）`, async ({ page }) => {
  const f = all.find(f => f.id === id), app = new FigureApp(page), fig = await app.unit(f), box = app.$('dialog.fig-dialog');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const wide = root => root.locator('.fig-svg').evaluate(e => { const r = e.getBoundingClientRect(), v = e.viewBox.baseVal; return Math.min(r.width, (r.height * v.width) / v.height); }), small = await wide(fig);
  await fig.locator('[data-fig="large"]').click();
  await expect.poll(() => wide(box)).toBeGreaterThan(small * 1.4);
  /** 目立たせた所を囲む四角が、枠に入っているか。枠より大きいときは、先頭が見えているか。 */
  const seen = () => box.locator('.fig-pan').evaluate(pan => {
    const o = pan.getBoundingClientRect(), all = [...pan.querySelectorAll('.lit:not(.off)')].map(e => e.getBoundingClientRect()).filter(r => r.width || r.height), edge = (pick, key) => pick(...all.map(r => r[key]));
    const fits = (from, to, low, high) => from >= low - 1 && (to <= high + 1 || (to - from > high - low - 30 && from < low + 40));
    return { count: all.length, x: fits(edge(Math.min, 'left'), edge(Math.max, 'right'), o.left, o.right), y: fits(edge(Math.min, 'top'), edge(Math.max, 'bottom'), o.top, o.bottom) };
  });
  for (const s of f.states.slice(1)) {
    await box.locator(f.steps ? '[data-fig="next"]' : `[data-state="${s.id}"]`).click();
    const { count, x, y } = await seen();
    expect([count > 0, x, y], s.label).toEqual([true, true, true]);
    expect(await wide(box), s.label).toBeGreaterThan(small * 0.99);
  }
  const was = await wide(box);
  await box.locator('[data-fig="plus"]').click();
  expect(await wide(box)).toBeGreaterThan(was * 1.2);
  await box.locator('[data-fig="minus"]').click();
  await box.locator('[data-fig="minus"]').click();
  expect(await wide(box)).toBeLessThan(was * 1.05);
});

test('安全の注意は、ほかの注と分けて、最初から見える。大きく見る窓でも出る', async ({ page }) => {
  const app = new FigureApp(page), fig = await app.unit(warned);
  await expect(fig.locator('.fig-warn')).toBeVisible();
  await expect(fig.locator('.fig-warn li')).toHaveCount(warned.warns.length);
  await fig.locator('[data-fig="large"]').click();
  await expect(app.$('dialog.fig-dialog .fig-warn li')).toHaveCount(warned.warns.length);
  await expect(app.$('dialog.fig-dialog .fig-warn')).toBeInViewport();
});

test('図を操作している間は、下に固定したボタンが引っ込み、一覧を動かすと戻る。「要点へ」で図を飛ばせて、画面全体はずれない', async ({ page }) => {
  const app = new FigureApp(page), fig = await app.unit(chips), actions = app.$('.sticky-actions');
  await expect(actions).toBeVisible();
  await fig.locator('.fig-svg').evaluate(e => e.scrollIntoView({ block: 'center' }));
  await fig.locator(`[data-state="${chips.states[1].id}"]`).click();
  await expect(actions).toBeHidden();
  await app.$('#panel').evaluate(e => { e.scrollTop += 60; });
  await expect(actions).toBeVisible();
  await app.$('#btn-to-points').click();
  await expect(app.$('[data-field="points"] li').first()).toBeInViewport();
  await expect(app.$('#nav')).toBeInViewport({ ratio: 1 });
});

const flows = all.find(f => f.parts?.some(p => p.flow) && f.states?.length > 1), plays = all.find(f => f.parts?.some(p => p.play)), played = plays.states.find(s => plays.parts.some(p => p.play?.[s.id]));
/** 図の中で、いま流れている粒の数と、動いている部品の数。 */
const motion = fig => fig.evaluate(e => ({ flow: [...e.querySelectorAll('.flow')].filter(x => getComputedStyle(x).display !== 'none').length, play: [...e.querySelectorAll('.mover')].flatMap(x => x.getAnimations()).filter(a => !(a instanceof CSSTransition) && a.playState === 'running').length }));
const pickSecond = (fig, f) => fig.locator(f.steps ? '[data-fig="next"]' : `[data-state="${f.states[1].id}"]`).click();

test('流れる粒は 5 秒で止まり、手技の動きも数回で止まる', async ({ page }) => {
  const app = new FigureApp(page);
  let fig = await app.unit(plays);
  await fig.locator(`[data-state="${played.id}"]`).click();
  expect((await motion(fig)).play).toBeGreaterThan(0);
  await expect.poll(async () => (await motion(fig)).play, { timeout: 12_000 }).toBe(0);
  await page.clock.install();
  fig = await app.unit(flows);
  await pickSecond(fig, flows);
  expect((await motion(fig)).flow).toBeGreaterThan(0);
  await page.clock.runFor(5_500);
  expect((await motion(fig)).flow).toBe(0);
});

test('動きを減らす設定の端末では、流れる粒も手技の動きも出さない', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const app = new FigureApp(page);
  let fig = await app.unit(flows);
  await pickSecond(fig, flows);
  expect(await fig.locator('.flow').count()).toBeGreaterThan(0);
  expect(await motion(fig)).toEqual({ flow: 0, play: 0 });
  fig = await app.unit(plays);
  await fig.locator(`[data-state="${played.id}"]`).click();
  expect(await motion(fig)).toEqual({ flow: 0, play: 0 });
});

test('ほかの単元の要点も元にした図には、その単元へのリンクがある', async ({ page }) => {
  const f = all.find(f => f.from.also), other = f.from.also[0].unit, subject = index.subjects.find(s => s.units.some(u => u.id === other)), app = new FigureApp(page), fig = await app.unit(f);
  await fig.locator(`.fig-also a[href="#/study/${subject.id}/${other}"]`).click();
  await expect(app.$(`.exam[data-unit="${other}"]`)).toBeVisible({ timeout: 15_000 });
});

test('問題から「要点を読む」で来ると、図を飛ばして要点が見える', async ({ page }) => {
  const app = new FigureApp(page);
  await app.unit(chips);
  await app.$('#btn-drill-unit').click();
  await app.$('#btn-drill-giveup').click();
  await app.$('#btn-drill-read').click();
  const points = app.$('[data-field="points"] li').first();
  await expect(points).toBeInViewport();
  await expect(app.$('#btn-drill-unit')).toContainText('続ける');
});

// 図が多いので、科目ごとに分けて同時に動かす
for (const subject of index.subjects.filter(s => s.figures)) test(`${subject.name}: どの図のどの状態でも、文字がはみ出さず、重ならず、12px より小さくならない。言葉での説明がある`, async ({ page }) => {
  await page.setViewportSize({ width: Math.min(360, page.viewportSize().width), height: 780 });
  // 部品が動き終わるのを待たずに測れるように、動きを減らす
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const app = new FigureApp(page), mine = all.filter(f => f.subject === subject.id), units = [...new Map(mine.map(f => [f.unit, f])).values()];
  await app.unit(units[0]);
  for (const f of units) {
    await page.evaluate(h => { location.hash = h; }, `#/study/${f.subject}/${f.unit}`);
    await expect(app.$(`.exam[data-unit="${f.unit}"]`)).toBeVisible({ timeout: 15_000 });
    await expect(app.$('#unit-figures > .figs > .fig')).toHaveCount(mine.filter(x => x.unit === f.unit).length);
    const bad = await app.$('#unit-figures').evaluate(root => [...root.querySelectorAll('.fig')].flatMap(fig => {
      const s = fig.querySelector('.fig-svg'), k = s.getBoundingClientRect().width / s.viewBox.baseVal.width, found = new Set(), name = fig.dataset.figure;
      if (!fig.querySelector('.fig-words li')) found.add(`${name}: 言葉での説明が無い`);
      const measure = where => {
        const frame = s.getBoundingClientRect(), words = [...s.querySelectorAll('text')].filter(t => t.getClientRects().length && t.textContent.trim()).map(t => { const r = t.getBoundingClientRect(), h = parseFloat(t.getAttribute('font-size')) * k, y = (r.top + r.bottom) / 2; return { text: t.textContent, size: h, l: r.left, r: r.right, t: y - h * 0.42, b: y + h * 0.42 }; });
        for (const w of words) {
          if (w.size < 12) found.add(`${name}: 「${w.text}」の文字が ${w.size.toFixed(1)}px`);
          if (w.l < frame.left - 2 || w.r > frame.right + 2 || w.t < frame.top - 2 || w.b > frame.bottom + 2) found.add(`${name}: 「${w.text}」がはみ出す（${where}）`);
        }
        words.forEach((a, i) => words.slice(i + 1).forEach(b => { if (a.l + 1 < b.r && b.l + 1 < a.r && a.t + 1 < b.b && b.t + 1 < a.b) found.add(`${name}: 「${a.text}」と「${b.text}」が重なる（${where}）`); }));
      };
      measure('最初');
      for (const next = fig.querySelector('[data-fig="next"]'); next && !next.textContent.includes('全体へ');) { next.click(); measure(fig.querySelector('.fig-place').textContent); }
      for (const chip of fig.querySelectorAll('[data-state]')) { chip.click(); measure(chip.textContent); }
      return [...found];
    }));
    expect(bad).toEqual([]);
    expect(await app.$('#panel').evaluate(e => e.scrollWidth - e.clientWidth), f.unit).toBeLessThanOrEqual(1);
    // 一覧の中身がページの高さを伸ばすと、送ったときに画面全体がずれる
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), f.unit).toBe(0);
  }
});

test('図が遅いときは、要点を先に出し、届いたら図を足す。読んでいる所は動かない', async ({ page }) => {
  const app = new FigureApp(page);
  let send;
  const late = new Promise(done => { send = done; });
  await page.route('**/data/study/figures/**', async r => { await late; await r.continue(); });
  await app.open(`#/study/${chips.subject}/${chips.unit}`);
  await expect(app.$('#figures-wait')).toBeVisible({ timeout: 15_000 });
  const term = app.$('[data-field="terms"]');
  await term.evaluate(e => e.scrollIntoView());
  const top = () => term.evaluate(e => e.getBoundingClientRect().top), was = await top();
  send();
  await expect(app.$(`[data-figure="${chips.id}"]`).first()).toBeAttached();
  await expect(app.$('#figures-wait')).toHaveCount(0);
  expect(Math.abs((await top()) - was)).toBeLessThan(2);
});

test('図が読めなくても、要点と問題は使える。通信が戻ると、押して図を足せる', async ({ page }) => {
  const app = new FigureApp(page), url = '**/data/study/figures/**';
  page.allowProblems(/figures|Failed to load|読み込め/);
  await page.route(url, r => r.abort());
  await app.unit(chips);
  await expect(app.$('#figures-failed')).toBeVisible();
  await expect(app.$('[data-field="points"] li').first()).toBeVisible();
  await expect(app.$('#btn-drill-unit')).toBeVisible();
  await app.$('#btn-figures-reload').click();
  await expect(app.$('#figures-failed')).toBeVisible();
  await page.unroute(url);
  await app.$('#btn-figures-reload').click();
  await expect(app.$(`[data-figure="${chips.id}"]`).first()).toBeVisible();
  await expect(app.$('#figures-failed')).toHaveCount(0);
});
