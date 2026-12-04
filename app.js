'use strict';

const $ = (id) => document.getElementById(id);
const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];

const state = { rows: [], purity: '999', range: 90, showAll: false };

const store = {
  get(k, d) { try { const v = localStorage.getItem('gold:' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('gold:' + k, JSON.stringify(v)); } catch { /* ignore */ } },
};

// ---- Data -----------------------------------------------------------------
function parseCSV(text) {
  const lines = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x !== '')) lines.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); lines.push(row); }
  const [head, ...body] = lines;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
const t = (d) => Date.parse(d + 'T00:00:00Z');

function seriesDefs() {
  const p = state.purity;
  const defs = [
    { key: `spot_${p}`, name: 'Spot', color: 'var(--series-1)', line: true },
  ];
  if (p === '999') defs.push({ key: 'kijang_sell_g', name: 'Kijang Emas (jual)', color: 'var(--series-2)', line: true });
  defs.push({ key: `retail_${p}_sell`, name: 'Runcit (jual)', color: 'var(--series-3)', line: true });
  return defs;
}

function visibleRows() {
  if (!state.rows.length) return [];
  const last = t(state.rows[state.rows.length - 1].date);
  return state.range ? state.rows.filter((r) => t(r.date) > last - state.range * DAY) : state.rows;
}

function latestWith(key, beforeOrOn) {
  for (let i = state.rows.length - 1; i >= 0; i--) {
    const r = state.rows[i];
    if (beforeOrOn && r.date > beforeOrOn) continue;
    if (num(r[key]) != null) return r;
  }
  return null;
}

function regression(points) {
  const n = points.length;
  if (n < 3) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [x, y] of points) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const den = n * sxx - sx * sx;
  if (!den) return null;
  const slope = (n * sxy - sx * sy) / den;
  return { slope, icpt: (sy - slope * sx) / n };
}

// ---- Format ---------------------------------------------------------------
const rm = (v) => (v == null ? 'n/a' : 'RM' + v.toLocaleString('ms-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
function fmtDate(d, withYear = true) {
  const [y, m, dd] = d.split('-');
  return `${+dd} ${MONTHS[+m - 1]}${withYear ? ' ' + y : ''}`;
}
function delta(cur, ref) {
  if (cur == null || ref == null) return { text: 'n/a', cls: '' };
  const diff = cur - ref, pct = (diff / ref) * 100;
  const arrow = diff > 0 ? '▲' : diff < 0 ? '▼' : '■';
  return { text: `${arrow} ${rm(Math.abs(diff))} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`, cls: diff > 0 ? 'up' : diff < 0 ? 'down' : '' };
}
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v; else n.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) n.append(k);
  return n;
}

// ---- Tiles ----------------------------------------------------------------
function renderTiles() {
  const key = `spot_${state.purity}`;
  const last = latestWith(key);
  const tiles = $('tiles');
  tiles.replaceChildren();
  if (!last) return;
  const cur = num(last[key]);
  const ago = (days) => {
    const d = new Date(t(last.date) - days * DAY).toISOString().slice(0, 10);
    const r = latestWith(key, d);
    return r ? num(r[key]) : null;
  };
  const tile = (label, value, sub, cls = '', hero = false) =>
    el('div', { class: 'tile' + (hero ? ' hero' : '') },
      el('div', { class: 'label' }, label),
      el('div', { class: 'value ' + cls }, value),
      sub ? el('div', { class: 'sub' }, sub) : null);

  tiles.append(tile(`Spot ${state.purity} / gram`, rm(cur), fmtDate(last.date), '', true));
  for (const [label, d] of [['1 hari', 1], ['7 hari', 7], ['30 hari', 30]]) {
    const x = delta(cur, ago(d));
    tiles.append(tile(label, x.text.split(' (')[0], x.text.includes('(') ? '(' + x.text.split(' (')[1] : '', x.cls));
  }
  if (state.purity === '999') {
    const k = latestWith('kijang_sell_g');
    if (k) tiles.append(tile('Kijang Emas / gram', rm(num(k.kijang_sell_g)),
      `beli ${rm(num(k.kijang_buy_g))} · ${fmtDate(k.date)}`));
  }
}

// ---- Chart ----------------------------------------------------------------
const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function niceTicks(min, max, count = 5) {
  const span = max - min || 1;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= step0);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(6));
  return out;
}

function renderChart() {
  const box = $('chart');
  const rows = visibleRows();
  const defs = seriesDefs();
  const W = Math.max(320, box.clientWidth || 640), H = W < 500 ? 260 : 320;
  const m = { l: 46, r: 76, t: 12, b: 26 };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Carta harga emas per gram' });

  const series = defs.map((d) => ({
    ...d, pts: rows.filter((r) => num(r[d.key]) != null).map((r) => ({ x: t(r.date), y: num(r[d.key]), date: r.date })),
  })).filter((d) => d.pts.length);

  // Legend (always for >= 2 series)
  const legend = $('legend');
  legend.replaceChildren();
  const spot = series.find((d) => d.key.startsWith('spot'));
  const reg = spot ? regression(spot.pts.map((p) => [(p.x - spot.pts[0].x) / DAY, p.y])) : null;
  const items = series.map((d) => [d.name, d.color, false]);
  if (reg) items.push(['Trendline (spot)', 'var(--series-1)', true]);
  if (items.length >= 2) for (const [name, color, dash] of items) {
    legend.append(el('span', {}, el('i', { class: dash ? 'dash' : '', style: `border-color:${color}` }), name));
  }

  if (!series.length) {
    svg.append(Object.assign(s('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'empty' }), { textContent: 'Tiada data untuk tempoh ini.' }));
    box.replaceChildren(svg);
    $('trendNote').textContent = '';
    return;
  }

  const xs = series.flatMap((d) => d.pts.map((p) => p.x));
  const ys = series.flatMap((d) => d.pts.map((p) => p.y));
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= DAY; x1 += DAY; }
  const pad = (Math.max(...ys) - Math.min(...ys)) * 0.08 || 5;
  const yt = niceTicks(Math.min(...ys) - pad, Math.max(...ys) + pad);
  const y0 = yt[0], y1 = yt[yt.length - 1];
  const X = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);

  const grid = s('g', { class: 'grid' });
  for (const v of yt) {
    grid.append(s('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }));
    const lab = s('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' });
    lab.textContent = v.toFixed(0);
    grid.append(lab);
  }
  // x ticks: ~5 evenly spaced dates
  const nT = W < 500 ? 3 : 5;
  for (let i = 0; i <= nT; i++) {
    const v = x0 + ((x1 - x0) * i) / nT;
    const d = new Date(v).toISOString().slice(0, 10);
    const lab = s('text', { x: X(v), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === nT ? 'end' : 'middle' });
    lab.textContent = fmtDate(d, false);
    grid.append(lab);
  }
  svg.append(grid);

  // Trendline (linear regression over the spot points in range)
  if (reg) {
    const ax = spot.pts[0].x, bx = spot.pts[spot.pts.length - 1].x;
    const ya = reg.icpt, yb = reg.icpt + reg.slope * ((bx - ax) / DAY);
    svg.append(s('line', { x1: X(ax), y1: Y(ya), x2: X(bx), y2: Y(yb), stroke: 'var(--series-1)', 'stroke-width': 1.5, 'stroke-dasharray': '6 5', opacity: 0.8 }));
    const perDay = reg.slope, total = perDay * ((bx - ax) / DAY);
    const dir = Math.abs(perDay) < 0.05 ? 'mendatar' : perDay > 0 ? 'naik' : 'turun';
    $('trendNote').textContent = `Trendline spot ${state.purity} (regresi linear, ${spot.pts.length} titik): ${dir}, purata ${perDay >= 0 ? '+' : '−'}${rm(Math.abs(perDay))}/hari, ${total >= 0 ? '+' : '−'}${rm(Math.abs(total))} sepanjang tempoh ini.`;
  } else {
    $('trendNote').textContent = 'Trendline perlukan sekurang-kurangnya 3 titik harga spot dalam tempoh ini.';
  }

  // Series lines + dots + end labels
  const ends = [];
  for (const d of series) {
    const path = d.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
    if (d.pts.length > 1) svg.append(s('path', { d: path, class: 'series', stroke: d.color }));
    if (d.pts.length < 40) for (const p of d.pts) svg.append(s('circle', { cx: X(p.x), cy: Y(p.y), r: 3, fill: d.color, class: 'dot' }));
    const lp = d.pts[d.pts.length - 1];
    ends.push({ y: Y(lp.y), x: X(lp.x), text: d.name.split(' (')[0], color: d.color });
  }
  // direct labels at line ends, nudged apart
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  for (const e of ends) {
    const lab = s('text', { x: Math.min(e.x + 8, W - m.r + 8), y: e.y + 4, class: 'endlabel' });
    lab.textContent = e.text;
    svg.append(lab);
  }

  // Hover: crosshair + tooltip on nearest date
  const dates = [...new Set(rows.map((r) => r.date))].filter((d) => series.some((sr) => sr.pts.some((p) => p.date === d)));
  const cross = s('line', { class: 'cross', y1: m.t, y2: H - m.b, visibility: 'hidden' });
  svg.append(cross);
  const hit = s('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: 'transparent' });
  svg.append(hit);
  const tip = $('tip');
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    let best = null, bd = Infinity;
    for (const d of dates) { const dx = Math.abs(X(t(d)) - px); if (dx < bd) { bd = dx; best = d; } }
    if (!best) return;
    cross.setAttribute('x1', X(t(best))); cross.setAttribute('x2', X(t(best)));
    cross.setAttribute('visibility', 'visible');
    const row = rows.find((x) => x.date === best);
    tip.replaceChildren(el('b', {}, fmtDate(best)));
    for (const d of series) {
      const v = num(row[d.key]);
      if (v == null) continue;
      tip.append(el('div', { class: 'row' }, el('span', {}, el('i', { style: `background:${d.color}` }), d.name), rm(v)));
    }
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = ev.clientX + 14, top = ev.clientY - th - 10;
    if (left + tw > window.innerWidth - 8) left = ev.clientX - tw - 14;
    if (top < 8) top = ev.clientY + 16;
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  };
  const leave = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', leave);

  box.replaceChildren(svg);
}

// ---- Table ----------------------------------------------------------------
function renderTable() {
  const p = state.purity;
  const cols = [
    ['date', 'Tarikh'], [`spot_${p}`, `Spot ${p}`],
    ...(p === '999' ? [['kijang_sell_g', 'Kijang jual'], ['kijang_buy_g', 'Kijang beli']] : []),
    [`retail_${p}_sell`, 'Runcit jual'], [`retail_${p}_buy`, 'Runcit beli'],
  ];
  const thead = $('table').tHead, tbody = $('table').tBodies[0];
  thead.replaceChildren(el('tr', {}, ...cols.map(([, h]) => el('th', { scope: 'col' }, h))));
  const rows = [...state.rows].reverse().filter((r) => cols.slice(1).some(([k]) => num(r[k]) != null));
  const shown = state.showAll ? rows : rows.slice(0, 10);
  tbody.replaceChildren(...shown.map((r) => el('tr', { title: r.note || '' },
    ...cols.map(([k]) => {
      if (k === 'date') return el('td', {}, fmtDate(r.date));
      const v = num(r[k]);
      return el('td', { class: v == null ? 'na' : '' }, v == null ? '–' : v.toFixed(2));
    }))));
  $('toggleAll').hidden = rows.length <= 10;
  $('toggleAll').textContent = state.showAll ? 'Tunjuk 10 terkini' : `Tunjuk semua (${rows.length})`;
}

function render() {
  for (const b of $('puritySeg').children) b.setAttribute('aria-checked', String(b.dataset.v === state.purity));
  for (const b of $('rangeSeg').children) b.setAttribute('aria-checked', String(+b.dataset.v === state.range));
  $('chartTitle').textContent = `Harga emas ${state.purity} per gram (RM)`;
  renderTiles();
  renderChart();
  renderTable();
}

// ---- Wire up --------------------------------------------------------------
function segment(id, apply) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    apply(b.dataset.v);
    render();
  });
}
segment('puritySeg', (v) => { state.purity = v; store.set('purity', v); });
segment('rangeSeg', (v) => { state.range = +v; store.set('range', +v); });
$('toggleAll').addEventListener('click', () => { state.showAll = !state.showAll; renderTable(); });
let rz;
window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderChart, 150); });

async function init() {
  state.purity = store.get('purity', '999');
  state.range = store.get('range', 90);
  try {
    const res = await fetch('data/prices.csv', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    state.rows = parseCSV(await res.text()).sort((a, b) => a.date.localeCompare(b.date));
    const last = state.rows[state.rows.length - 1];
    $('updated').textContent = last ? `Data terkini: ${fmtDate(last.date)} · ${state.rows.length} hari direkod` : 'Tiada data lagi.';
    render();
  } catch (err) {
    console.error(err);
    $('updated').textContent = 'Gagal memuatkan data. Cuba muat semula halaman.';
  }
}
init();
