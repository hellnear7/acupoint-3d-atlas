// 背景の要因を調べる画面。検査の入口（exam.js）の中で使う。
// 手がかりの選択はこの変数の中だけに置く。保存も、URL への記録もしない。
import { h, icon, ruby, replace } from '../ui/dom.js';
import { ASKS, Background, MARKS } from '../core/background.js';
import { TestLibrary } from '../core/tests.js';
import { Kana } from '../core/kana.js';
import { articleParts, markStep } from './article.js';

const CARE = [['needle', '鍼灸'], ['manual', '徒手'], ['exercise', '運動・助言']];
/** 受診の急ぎ方の札。 */
const WHEN = { now: 'すぐ救急車', today: '当日中', soon: '数日のうち', plan: '急がない' };
/** 長いページの中で、目当ての節へ移る札。 */
const JUMPS = [['factor-strength', '根拠の強さ'], ['checks', '調べ方'], ['factor-care', 'すること']];

export function createBackground({ data, shared, ui, labels, player, body, animations, symptoms, rig, loadTests, loadSymptom, loadBackground }) {
  /** kind は、手がかりの並び（聞いたこと・見たこと・触ったこと）のうち、いま出しているもの。 */
  let kit = null, current = null, check = null, active = false, turn = 0, listTop = 0, kind = 0, watcher = null;
  const chosen = new Set();
  /** よみがなは、1 つの画面の中で最初に出た所だけに付ける。 */
  let kana = data.kana, seen = new Set();
  const parts = articleParts({ kana: { split: t => kana.split(t, seen) }, source: id => kit.sources.get(id) });
  const { text, name, list, sec, unsure, sources, steps, explain, fold, chain } = parts;
  const cite = ids => ids?.length > 0 && h('details', { class: 'cite' }, h('summary', {}, `出典（${ids.length}）`), sources(ids));
  const head = (...content) => h('div', { class: 'panel-head' }, content);
  const home = () => `#/exam/${kit.id}/background`;
  /** 要因の名前。補足（aka）は小さく添える。 */
  const title = f => [name(f), f.aka && h('span', { class: 'aka' }, '（', ruby(f.aka, f.akaKana), '）')];
  const mark = (v, ask) => h('span', { class: 'answer', dataset: { mark: v } }, ask === 'mechanism' && v === 'part' ? '一部の段だけ' : MARKS[v]);
  const scrollTo = id => document.getElementById(id)?.scrollIntoView({ block: 'start' });
  /** ツボや運動を見に行ったときの、読んでいた要因と位置。戻ったら続きから読めるようにする。 */
  let left = null;

  // ---------- 一覧 ----------
  const row = (f, why) => h('a', { class: 'item test', href: `${home()}/${f.id}`, dataset: { factor: f.id }, onclick: () => { listTop = ui.panel.scrollTop; } },
    h('span', {}, h('span', { class: 'name' }, title(f)), h('span', { class: 'sub' }, why ?? text(f.short))), icon('next'));
  const line = ({ factor, clues }) => row(factor, `手がかり: ${clues.map(c => c.label).join('、')}`);
  /** 急ぐ受診があるか。急がないものだけなら、要因を見ながら受診をすすめてよい。 */
  const waits = refer => refer.some(c => c.refer.urgency !== 'plan');
  function renderResult() {
    const found = kit.match(chosen), refer = kit.refer(chosen);
    return h('div', { id: 'clue-result', role: 'status' }, chosen.size === 0 ? h('p', { class: 'muted' }, '当てはまるものを選ぶと、関わっているかもしれない要因がここに出る。')
      : [refer.map(c => h('div', { class: `note outcome ${c.refer.urgency}`, dataset: { refer: c.id } }, h('b', {}, c.refer.title), h('p', {}, text(c.refer.text)), cite(c.refer.sources))),
        [...chosen].map(id => kit.clues.get(id)).filter(c => c.say).map(c => h('div', { class: 'note', dataset: { say: c.id } }, h('b', {}, c.label), h('p', {}, text(c.say)), cite(c.sources))),
        found.length > 0 && (waits(refer) ? [h('p', { class: 'note warn', id: 'clue-wait' }, '検査や施術を進めない。この先は、受診のあとに考える。'), h('details', { id: 'clue-later' }, h('summary', {}, h('b', {}, `受診のあとで読む要因（${found.length}）`)), found.map(line))]
          : h('section', { id: 'clue-next' }, h('h3', {}, '次に確かめる要因'), h('p', { class: 'muted' }, '並びは、先に聞くものから。手がかりの数は、原因である確かさを表さない。'), found.map(line))),
        h('button', { type: 'button', class: 'btn', id: 'btn-clear-clues', onclick: () => { chosen.clear(); redraw(); document.getElementById('clues').scrollIntoView({ block: 'nearest' }); } }, icon('reset'), '選んだものをすべて消す')]);
  }
  function pick(id) {
    if (!chosen.delete(id)) chosen.add(id);
    redraw();
  }
  function redraw() {
    for (const b of ui.panel.querySelectorAll('[data-clue]')) b.setAttribute('aria-pressed', String(chosen.has(b.dataset.clue)));
    document.getElementById('clue-result').replaceWith(renderResult());
    replace(document.getElementById('clue-tabs'), clueTabs());
    watchResult();
  }
  /** 並びごとに、選んだ数を添える。別の並びで選んだものを忘れないように。 */
  const clueTabs = () => kit.data.clues.map((g, i) => { const n = g.items.filter(c => chosen.has(c.id)).length; return h('button', { type: 'button', role: 'tab', dataset: { kind: i }, 'aria-selected': String(i === kind), onclick: () => { kind = i; replace(document.getElementById('clue-tabs'), clueTabs()); replace(document.getElementById('clue-chips'), clueChips()); } }, g.name, n > 0 && h('b', { class: 'n' }, ` ${n}`)); });
  function clueChips() {
    const { items } = kit.data.clues[kind];
    return [items.some(c => c.refer) && h('p', { class: 'muted', id: 'clue-partial' }, 'ここにあるのは、背景の要因に関わる一部だけ。ほかの受診のサインは、上の一覧で先に確かめる。'),
      items.map(c => h('button', { type: 'button', class: 'chip', dataset: { clue: c.id }, 'aria-pressed': String(chosen.has(c.id)), onclick: () => pick(c.id) }, c.label))];
  }
  /** 選んだ結果が見えていないときだけ、そこへ移るボタンを下に出す。 */
  function watchResult() {
    watcher?.disconnect();
    const button = document.getElementById('btn-to-result'), result = document.getElementById('clue-result');
    button.hidden = true;
    if (!chosen.size) return;
    const n = kit.match(chosen).length, [first] = kit.refer(chosen);
    replace(button, first ? first.refer.title : `確かめる要因 ${n} つを見る`, icon('next'));
    button.dataset.urgency = first?.refer.urgency ?? '';
    watcher = new IntersectionObserver(([e]) => { button.hidden = e.isIntersecting || e.boundingClientRect.top < e.rootBounds.top; }, { root: ui.panel, threshold: 0.05 });
    watcher.observe(result);
  }
  function renderList() {
    current = check = null;
    seen = new Set();
    player.rest();
    body.highlight([]);
    const { data: d } = kit;
    replace(ui.panel, head(h('div', { class: 'row between' }, h('h1', {}, '背景の要因'), h('a', { class: 'btn quiet', id: 'btn-background-home', href: shared.backgroundBack?.href ?? '#/exam' }, icon('back'), shared.backgroundBack?.label ?? '検査'))),
      h('div', { class: 'panel-body exam', dataset: { background: kit.id } },
        h('div', { class: 'note warn', id: 'background-flags' }, h('p', {}, '学習用で、診断の代わりにはならない。先に、受診をすすめるサインが無いことを確かめる。'),
          h('details', {}, h('summary', {}, h('b', {}, '受診をすすめるサインの一覧')), kit.flags.map(f => h('section', {}, h('h4', {}, f.label), f.lead && h('p', { class: 'muted' }, text(f.lead)), list(f.signs)))),
          h('a', { class: 'btn', href: `#/exam/${kit.id}` }, '検査の最初から、1 つずつ確かめる', icon('next'))),
        h('div', { class: 'step-head' }, h('h2', {}, `「${kit.name}」に関わるもの`), h('p', {}, text(d.intro))),
        fold(d.view.title, d.view.items.map(x => h('section', {}, h('h4', {}, x.title), h('p', {}, text(x.text)))), cite(d.view.sources)),
        h('section', { id: 'clues' }, h('h3', {}, '手がかりから探す'), h('p', { class: 'muted' }, '患者を想定して、当てはまるものを選ぶ。いくつ選んでもよい。選んだものは保存も送信もせず、ページを閉じると消える。'), h('div', { class: 'segment wide', role: 'tablist', id: 'clue-tabs' }, clueTabs()), h('div', { class: 'chips', id: 'clue-chips' }, clueChips()), renderResult()),
        kit.groups.map(g => h('section', { dataset: { group: g.id } }, h('h3', {}, g.name), h('p', { class: 'muted' }, text(g.about)), g.factors.map(f => row(f)))),
        h('section', { id: 'retest' }, h('h3', {}, d.retest.title), h('p', {}, text(d.retest.about)), steps(d.retest.steps), fold('変化から言えること・言えないこと', h('p', {}, text(d.retest.limits)), cite(d.retest.sources))),
        unsure(d.unverified),
        h('button', { type: 'button', class: 'btn primary', id: 'btn-to-result', hidden: true, onclick: () => document.getElementById('clue-result').scrollIntoView({ block: 'start' }) })));
    ui.panel.scrollTop = listTop;
    listTop = 0;
    watchResult();
  }

  // ---------- 1 つの要因 ----------
  const strength = f => h('table', { class: 'grid strength', dataset: { field: 'strength' } }, h('tbody', {}, ASKS.map(([id, ask]) => h('tr', { dataset: { ask: id } }, h('th', { scope: 'row' }, ask), h('td', {}, mark(f.strength[id].mark, id), h('p', {}, text(f.strength[id].text)), cite(f.strength[id].sources))))));
  function renderCheck(f) {
    const all = kit.checksOf(f), { test: t, read } = check;
    return h('section', { id: 'checks' }, h('h3', {}, '調べ方'), h('p', { class: 'muted' }, '押すと、3D の体で動きを見られる。'),
      all.length > 1 && h('div', { class: 'chips', role: 'group', 'aria-label': '調べ方' }, all.map(c => h('button', { type: 'button', class: 'chip', dataset: { check: c.test.id }, 'aria-pressed': String(c.test === t), onclick: () => { check = c; render({ keep: true }); show3d(); } }, c.test.name))),
      h('div', { class: 'card', dataset: { test: t.id } }, h('h4', {}, name(t)), h('p', { dataset: { field: 'read' } }, text(read)),
        t.position && h('p', {}, h('b', {}, '姿勢: '), text(t.position)), steps(t.steps, i => player.goTo(animations[t.animation].frames.findIndex(x => x.step === i))),
        h('p', {}, h('b', {}, '陽性の見方: '), text(t.positive)), h('div', { class: 'note warn' }, h('b', {}, '注意すること'), list(t.cautions)),
        explain(t), fold('確かさと出典', h('p', {}, text(t.limits)), unsure(t.unverified), sources(t.sources))));
  }
  const point = code => { const p = data.pointByCode.get(code); return h('a', { class: 'chip', href: `#/points/${code}`, dataset: { point: code }, onclick: () => { shared.back = { code, href: `${home()}/${current.id}`, label: '背景の要因に戻る' }; } }, ruby(p.name, p.kana), h('b', {}, ` ${code}`)); };
  const care = f => CARE.filter(([id]) => f.care[id]?.length).map(([id, label]) => h('section', { dataset: { care: id } }, h('h4', {}, label), h('ul', { class: 'care-points' }, f.care[id].map(x => h('li', { class: 'care-point plain' }, h('p', {}, text(x.text)),
    (x.points || x.lessons || x.links) && h('div', { class: 'chips' }, x.points?.map(point), x.lessons?.map(l => h('a', { class: 'chip', href: `#/care/exercise/${l.path}`, onclick: () => { shared.lessonBack = `${home()}/${current.id}`; } }, icon('play'), l.label)), x.links?.map(l => h('a', { class: 'chip', href: l.href }, l.label))), cite(x.sources))))));
  function render({ keep = false } = {}) {
    const f = current, { before, after } = kit.beside(f.id), at = ui.panel.scrollTop;
    seen = new Set();
    const move = (x, label, id) => (x ? h('a', { class: 'btn', id, href: `${home()}/${x.id}` }, label === '前へ' && icon('back'), label, label === '次へ' && icon('next')) : h('span'));
    replace(ui.panel, head(h('div', { class: 'row between' }, h('h1', {}, '背景の要因'), h('a', { class: 'btn quiet', id: 'btn-background-back', href: home() }, icon('back'), '一覧'))),
      h('div', { class: 'panel-body exam', dataset: { factor: f.id } },
        h('div', { class: 'step-head' }, h('span', { class: 'tag info' }, kit.groups.find(g => g.id === f.group).name), h('h2', { dataset: { field: 'title' } }, name(f)), f.aka && h('p', { class: 'en' }, ruby(f.aka, f.akaKana)), h('p', {}, text(f.about))),
        h('section', { class: 'says plus', dataset: { field: 'can' } }, h('div', {}, h('b', {}, '言えること: '), text(f.answer.can))),
        h('section', { class: 'says minus', dataset: { field: 'cannot' } }, h('div', {}, h('b', {}, '言えないこと: '), text(f.answer.cannot))),
        h('nav', { class: 'chips', id: 'factor-jumps', 'aria-label': 'このページの中' }, JUMPS.filter(([id]) => id !== 'checks' || f.checks.length).map(([id, label]) => h('button', { type: 'button', class: 'chip', dataset: { jump: id }, onclick: () => scrollTo(id) }, label))),
        f.refer?.length > 0 && h('div', { class: `note outcome ${f.refer[0].urgency}`, dataset: { field: 'refer' } }, h('b', {}, '先に受診をすすめるもの'), h('dl', { class: 'compare' }, f.refer.map(r => [h('dt', {}, h('span', { class: 'tag when', dataset: { urgency: r.urgency } }, WHEN[r.urgency]), ' ', text(r.text)), h('dd', {}, text(r.action))])), cite([...new Set(f.refer.flatMap(r => r.sources))])),
        h('section', { id: 'factor-strength' }, h('h3', {}, '根拠の強さ'), h('p', { class: 'muted' }, '「差が無い」は、調べた範囲で差が無かったという意味。'), strength(f)),
        fold('考えられているつながり', chain(f.chain)),
        f.more?.map((m, i) => (m.fold || i > 0 ? fold(m.title, h('p', {}, m.text && text(m.text)), m.items && list(m.items), m.rows && table(m), cite(m.sources)) : sec(m.title, h('div', {}, m.text && h('p', {}, text(m.text)), m.items && list(m.items), m.rows && table(m), cite(m.sources))))),
        f.checks.length > 0 && renderCheck(f),
        h('section', { id: 'factor-care' }, h('h3', {}, 'すること'), h('p', { class: 'muted' }, '研究で使われた内容。治療の指示ではない。徒手には、資格の決まりがある。'), care(f), h('a', { class: 'btn', id: 'btn-to-retest', href: `${home()}/retest` }, '1 つ試したら、同じ動作で変化を見る', icon('next'))),
        f.avoid && h('div', { class: 'note warn', dataset: { field: 'avoid' } }, h('b', {}, 'しないこと・慎重にすること'), list(f.avoid.items), cite(f.avoid.sources)),
        unsure(f.unverified),
        h('p', { class: 'note warn' }, '学習用で、診断の代わりにはならない。'),
        h('div', { class: 'row between' }, move(before, '前へ', 'btn-factor-before'), move(after, '次へ', 'btn-factor-after'))));
    ui.panel.scrollTop = keep ? at : 0;
  }
  /** 4 列の表は、1 行ずつのまとまりにする。この画面の一覧の幅は、PC でもスマホと同じくらいしかない。狭い列では、よみがなが列より広くなるので付けない。 */
  function table(m) {
    const stack = m.head.length > 3, cell = stack ? text : x => x;
    return h('table', { class: `grid${stack ? ' stack' : ''}` }, h('thead', {}, h('tr', {}, m.head.map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, m.rows.map(r => h('tr', {}, r.map((x, i) => h(i ? 'td' : 'th', i ? { dataset: { label: m.head[i] } } : { scope: 'row' }, cell(x)))))));
  }

  /** again は、体のモデルが後から届いたとき。動きは最初からにせず、いまのコマのまま出す。 */
  function show3d({ again = false } = {}) {
    const t = check?.test, animation = t && animations[t.animation];
    body.highlight(t?.targets ?? [], animation?.side ?? null);
    if (animation && again) player.refresh(); else if (animation) player.start(animation, t.steps, { title: t.name }); else player.rest();
  }

  return {
    async route(symptom, id) {
      active = true;
      const mine = ++turn;
      delete ui.app.dataset.stage;
      labels.set('exam:target', { show: false });
      if (kit?.id !== symptom.id) {
        replace(ui.panel, h('div', { class: 'panel-body exam' }, h('p', { role: 'status' }, '背景の要因を読み込んでいます')));
        const [found, own, files] = await Promise.all([loadBackground(symptom), loadSymptom(symptom), loadTests(symptoms)]);
        if (!active || mine !== turn) return;
        if (!found || !own || !files) {
          replace(ui.panel, head(h('h1', {}, '背景の要因')), h('div', { class: 'panel-body exam' }, h('p', { class: 'note warn', role: 'alert', id: 'background-failed' }, '背景の要因を読み込めなかった。通信の状態を確かめて、もう一度読み込む。'), h('button', { type: 'button', class: 'btn primary', id: 'btn-background-reload', onclick: () => this.route(symptom, id) }, icon('reset'), 'もう一度読み込む')));
          return;
        }
        chosen.clear();
        kit = new Background(found, own, new TestLibrary(...files));
        kana = new Kana([...data.kana.terms, ...Object.entries(found.terms)]);
      }
      const next = kit.byId.get(id) ?? null, back = next && left?.factor === next ? left : null;
      left = null;
      if (next !== current) check = null;
      current = next;
      if (!current) { renderList(); if (id === 'retest') scrollTo('retest'); return; }
      check ??= back?.check ?? kit.checksOf(current)[0] ?? null;
      render();
      if (back) ui.panel.scrollTop = back.top;
      show3d();
    },
    leave() { active = false; left = current && { factor: current, check, top: ui.panel.scrollTop }; current = check = null; },
    /** 検査を最初からやり直すとき。前の患者について選んだものを、次の患者に持ち越さない。 */
    clear() { chosen.clear(); },
    refresh() { if (check) show3d({ again: true }); else player.rest(); },
    escape() { if (current) location.hash = home(); else location.hash = '#/exam'; },
    /** 手順の印を付ける相手は、いま出ている調べ方だけ。 */
    mark: i => markStep(ui.panel.querySelector('#checks') ?? ui.panel, i),
  };
}
