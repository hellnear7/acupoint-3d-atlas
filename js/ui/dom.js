// 画面の部品を作る小さな関数。文字は必ず textContent で入れ、HTML 文字列は受け付けない。
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && !k.startsWith('aria') && k !== 'role' && k !== 'list' && k !== 'for') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of [children].flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function replace(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

/** よみがな付きの名前。漢字の無い名前（「オーバーテスト」など）には、よみがなを付けない。 */
export const ruby = (text, kana) => (kana && /[一-龥々]/.test(text) ? h('ruby', {}, text, h('rt', {}, kana)) : document.createTextNode(text));

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  return append(el, children);
}

const ICONS = {
  point: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.500C19 14.800 12 21 12 21Z M12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
  bone: 'M7.500 9.500 14.500 16.500 M9.500 7.500 16.500 14.500 M7.500 9.500a2.500 2.500 0 1 1-1.500-4.500 2.500 2.500 0 1 1 3.500 2.500 M14.500 16.500a2.500 2.500 0 1 0 3.500 2.500 2.500 2.500 0 1 0-1.500-4.500',
  exam: 'M12 3v5 M12 8H6v4 M12 8h6v4 M3.500 12h5v4h-5Z M15.500 12h5v4h-5Z M18 16v4',
  care: 'M5 19 15 9 M13.500 7.500l3 3 M15 9l4-4 M17.500 3.500l3 3 M4 20l1.500-1.500 M7 12.500c-1.500-2-1-4.500.5-5.500 M11.500 17c2 1.500 4.500 1 5.500-.5',
  study: 'M12 6.500C10 5 7 4.500 3.500 4.500v13.500c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4.500C17 4.500 14 5 12 6.500Z M12 6.500V20',
  quiz: 'M9 9a3 3 0 1 1 4.500 2.600c-.9.500-1.500 1.200-1.500 2.400 M12 17.500v.1 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M20 20l-4-4',
  close: 'M6 6l12 12 M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  star: 'M12 4l2.500 5.200 5.700.8-4.100 4 1 5.700L12 17l-5.100 2.700 1-5.700-4.100-4 5.700-.8Z',
  layers: 'M12 4 3.500 8.500 12 13l8.500-4.500Z M3.500 12.500 12 17l8.500-4.500 M3.500 16.500 12 21l8.500-4.500',
  play: 'M8 5v14l11-7Z',
  pause: 'M8 5v14 M16 5v14',
  reset: 'M4 12a8 8 0 1 0 2.500-5.800 M4 4v4.500h4.500',
  zoom: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M20 20l-4-4 M11 8v6 M8 11h6',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  down: 'M5 9l7 7 7-7',
  hide: 'M4 4l16 16 M9.500 5.500A9.500 9.500 0 0 1 21 12a14 14 0 0 1-2.500 3.300 M6 7.500A13.500 13.500 0 0 0 3 12c2 4 5.500 6 9 6 1.300 0 2.500-.3 3.600-.7',
};
export const icon = name => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));
