/* Attention: the AI master's guide. Pure logic first (tested in Node: tests/platform.test.js), DOM after. */
'use strict';

const FX = { USD: 1, EUR: 0.91, GBP: 0.79, INR: 83.5 };
const SYM = { USD: '$', EUR: '€', GBP: '£', INR: '₹' };
const REGION = { usa: 'United States', canada: 'Canada', europe: 'Europe', asia: 'Asia', australia: 'Australia & NZ', 'middle-east': 'Middle East & N. Africa', africa: 'Sub-Saharan Africa', latam: 'Latin America' };
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const hay = p => p._h || (p._h = fold([p.uni, p.name, p.program, p.country, p.specs, p.tags.join(' ')].join(' ')));

// ── attention model: query tokens score every programme, softmax with temperature ──
const TOKENS = [
  ['europe', '#2340FF', p => +(p.region === 'europe')], ['asia', '#FF3B1F', p => +(p.region === 'asia')], ['usa', '#121212', p => +(p.region === 'usa')], ['canada', '#E08A00', p => +(p.region === 'canada')],
  ['<$10k', '#0A8F6A', p => p.usd == null ? 0 : p.usd < 10000 ? 1 : p.usd < 15000 ? .4 : 0], ['<$30k', '#0A8F6A', p => p.usd == null ? 0 : p.usd < 30000 ? 1 : p.usd < 38000 ? .4 : 0], ['free', '#0A8F6A', p => +(p.usd === 0)],
  ['no_gre', '#7A3CF0', p => p.gre === 'no' ? 1 : p.gre === 'optional' ? .6 : 0], ['funded', '#C2185B', p => +!!p.funded],
  ['robotics', '#2340FF', p => +/robot/.test(hay(p))], ['nlp', '#FF3B1F', p => +/nlp|natural language|language tech|speech/.test(hay(p))], ['vision', '#E08A00', p => +/vision/.test(hay(p))],
  ['top_100', '#121212', p => p.qs && p.qs <= 100 ? 1 : p.qs && p.qs <= 300 ? .5 : 0]];
function attend(P, on, temp) {
  const toks = TOKENS.filter(t => on.has(t[0]));
  const prior = p => p.qs ? .8 * (1 - Math.log(p.qs) / Math.log(1500)) : 0;
  const logit = P.map(p => prior(p) + toks.reduce((s, t) => s + 3 * t[2](p), 0));
  const m = Math.max(...logit), ex = logit.map(l => Math.exp((l - m) / temp)), Z = ex.reduce((a, b) => a + b, 0);
  return { toks, prob: new Map(P.map((p, i) => [p.id, ex[i] / Z])) };
}

// ── list filters (same rules the old guide's tests proved) ──
function matches(p, f) {
  if (f.q && !fold(f.q).split(/\s+/).every(w => hay(p).includes(w))) return false;
  if (f.uni && p.uni !== f.uni) return false;
  if (f.region !== 'all' && p.region !== f.region) return false;
  if (f.country !== 'all' && p.country !== f.country) return false;
  if (f.gre !== 'all' && p.gre !== f.gre) return false;
  if (f.funded === 'yes' && !p.funded) return false;
  if (f.budget !== 'all') {
    if (p.usd == null) return false;
    const [lo, hi] = { free: [0, 0], u10: [1, 9999], u25: [10000, 24999], u40: [25000, 39999], o40: [40000, Infinity] }[f.budget];
    if (p.usd < lo || p.usd > hi) return false;
  }
  if (f.qs !== 'all') { if (f.qs === 'none') return p.qs == null; if (p.qs == null || p.qs > +f.qs) return false; }
  return true;
}
const last = (a, b, cmp) => (a == null) - (b == null) || (a == null ? 0 : cmp(a, b));
const SORTS = {
  attention: (a, b, pr) => pr.get(b.id) - pr.get(a.id) || a.id - b.id,
  rank: (a, b) => a.id - b.id,
  qs: (a, b) => last(a.qs, b.qs, (x, y) => x - y) || a.id - b.id,
  cheap: (a, b) => last(a.usd, b.usd, (x, y) => x - y) || a.id - b.id,
  dear: (a, b) => last(a.usd, b.usd, (x, y) => y - x) || a.id - b.id,
  name: (a, b) => a.uni.localeCompare(b.uni, 'en', { sensitivity: 'base' }) || a.id - b.id,
};
const query = (P, f, sort, pr) => P.filter(p => matches(p, f)).sort((a, b) => SORTS[sort](a, b, pr));

// ── cost ruler: bands and the programmes under the needle ──
const BANDS = [
  { lo: 0, hi: 0, c: '#00A86B', t: '#0B0B0B', k: 'Free', h: n => `${n} cost nothing.` },
  { lo: 1, hi: 9999, c: '#2B59FF', t: '#FFFFFF', k: 'Under $10k', h: n => `${n} cost under $10,000 a year.` },
  { lo: 10000, hi: 24999, c: '#FF5A1F', t: '#0B0B0B', k: '$10k–25k', h: n => `${n} cost $10,000 to $25,000.` },
  { lo: 25000, hi: 39999, c: '#FF3E8A', t: '#0B0B0B', k: '$25k–40k', h: n => `${n} cost $25,000 to $40,000.` },
  { lo: 40000, hi: Infinity, c: '#0B0B0B', t: '#F4F2EE', k: '$40k+', h: n => `${n} cost $40,000 or more.` }];
const bandOf = v => BANDS.findIndex(b => v >= b.lo && v <= b.hi);
// Programmes shown under the needle: same price band as the needle, closest first (fixes $100 showing $0 programmes).
function underNeedle(P, val, n = 4, win = 5000) {
  const b = bandOf(val);
  return P.filter(p => p.usd != null && bandOf(p.usd) === b && Math.abs(p.usd - val) <= (b === 0 ? 0 : win))
    .sort((x, y) => Math.abs(x.usd - val) - Math.abs(y.usd - val) || x.id - y.id).slice(0, n);
}
function topCountries(P, b, n = 4) {
  const c = {}; P.filter(p => p.usd != null && bandOf(p.usd) === b).forEach(p => c[p.country] = (c[p.country] || 0) + 1);
  return Object.entries(c).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, n);
}

function money(usd, cur = 'USD') {
  if (usd == null) return 'Not published';
  if (usd === 0) return 'Free';
  const v = Math.round(usd * FX[cur] / 10) * 10;
  if (cur === 'INR') return '₹' + (v >= 1e5 ? (v / 1e5).toFixed(1) + ' L' : v.toLocaleString('en-IN'));
  return SYM[cur] + v.toLocaleString('en-US');
}

if (typeof module !== 'undefined') module.exports = { TOKENS, attend, matches, query, SORTS, BANDS, bandOf, underNeedle, topCountries, money };

/* ───────────────────────────── DOM ───────────────────────────── */
if (typeof document !== 'undefined') (() => {
  const P = window.PROGRAMS, byId = new Map(P.map(p => [p.id, p]));
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const UNIS = [...new Set(P.map(p => p.uni))].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  $$('[data-n=programmes]').forEach(e => e.textContent = P.length);
  $$('[data-n=universities]').forEach(e => e.textContent = UNIS.length);
  $$('[data-n=countries]').forEach(e => e.textContent = new Set(P.map(p => p.country).filter(c => !/^Pan-Afric/.test(c))).size);

  // ── model ──
  const on = new Set(store.get('att.tokens', ['europe', 'robotics', '<$10k', 'no_gre']));
  let temp = 1, pr = new Map(), top = [];
  const list = { q: '', uni: '', region: 'all', country: 'all', gre: 'all', funded: 'all', budget: 'all', qs: 'all', sort: 'attention', shown: 40, cur: 'USD' };

  $('#toks').innerHTML = TOKENS.map(([k, c]) => `<button class="tok" type="button" data-k="${k}" style="--c:${c}" aria-pressed="${on.has(k)}">${k}<i aria-hidden="true"></i></button>`).join('');
  const svg = $('#svg'), NS = 'http://www.w3.org/2000/svg';
  function model() {
    const r = attend(P, on, temp); pr = r.prob; const toks = r.toks;
    top = [...P].sort((a, b) => pr.get(b.id) - pr.get(a.id) || a.id - b.id).slice(0, 24);
    const W = {}; toks.forEach(t => W[t[0]] = top.map(p => t[2](p)));
    $('#prompt').innerHTML = `<span class="gt">&gt;</span>` + toks.map(t => `<span>${esc(t[0])}</span>`).join('') + `<i class="caret" aria-hidden="true"></i>`;
    const p0 = pr.get(top[0].id);
    $('#rows').innerHTML = top.map(p => `<button class="row" type="button" data-id="${p.id}"><i class="dot" style="background:${p.region === 'europe' ? '#2340FF' : p.region === 'asia' ? '#FF3B1F' : '#121212'}"></i><b>${esc(p.uni)}</b><span>${(pr.get(p.id) * 100).toFixed(1)}%</span><i class="bar" style="transform:scaleX(${Math.min(1, pr.get(p.id) / p0)})"></i></button>`).join('');
    $('#pred').innerHTML = `${esc(top[0].uni)}<em>p = ${(p0 * 100).toFixed(1)}%</em>`;
    beams(toks, W); heat(toks, W); store.set('att.tokens', [...on]);
    if (list.sort === 'attention') renderList();
  }
  function beams(toks, W) {
    const mid = svg.getBoundingClientRect(); if (!mid.width) return;
    const rows = $$('#rows .row'), want = new Map();
    toks.forEach(t => {
      const b = $(`.tok[data-k="${t[0]}"]`).getBoundingClientRect(), y0 = b.top + b.height / 2 - mid.top;
      W[t[0]].forEach((w, j) => {
        if (!w) return; const r = rows[j].getBoundingClientRect(), y1 = r.top + r.height / 2 - mid.top;
        want.set(t[0] + '|' + top[j].id, { d: `M-2 ${y0.toFixed(1)} C ${(mid.width * .45).toFixed(1)} ${y0.toFixed(1)}, ${(mid.width * .55).toFixed(1)} ${y1.toFixed(1)}, ${mid.width + 2} ${y1.toFixed(1)}`, y0, c: t[1], w: .8 + w * 2.6 * (pr.get(top[j].id) / pr.get(top[0].id)) ** .5, o: .25 + .65 * w });
      });
    });
    [...svg.children].forEach(p => { if (!want.has(p.dataset.id)) { p.style.opacity = 0; setTimeout(() => p.remove(), 700); } });
    want.forEach((v, id) => {
      let p = [...svg.children].find(x => x.dataset.id === id);
      if (!p) { p = document.createElementNS(NS, 'path'); p.setAttribute('class', 'beam'); p.dataset.id = id; const y = v.y0.toFixed(1); p.style.d = `path("M-2 ${y} C -2 ${y}, -2 ${y}, -2 ${y}")`; p.style.opacity = 0; svg.appendChild(p); p.getBoundingClientRect(); }
      p.style.stroke = v.c; p.style.strokeWidth = v.w; p.style.opacity = v.o; p.style.d = `path("${v.d}")`;
    });
  }
  function heat(toks, W) {
    $('#hm').innerHTML = toks.length ? `<table><thead><tr><th></th>${top.map(p => `<th scope="col">${esc(p.uni.replace(/\s*\(.*\)/, '').slice(0, 28))}</th>`).join('')}</tr></thead><tbody>${toks.map((t, a) => `<tr><th scope="row">${esc(t[0])}</th>${W[t[0]].map((w, j) => `<td style="--w:${(.06 + .94 * w).toFixed(2)};--d:${a * 24 + j}" title="${t[0]} × ${esc(top[j].uni)}: ${w}"></td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p>Switch on a token to see the map.</p>';
  }
  $('#toks').addEventListener('click', e => { const b = e.target.closest('.tok'); if (!b) return; const k = b.dataset.k; on.has(k) ? on.delete(k) : on.add(k); b.setAttribute('aria-pressed', on.has(k)); model(); });
  $('#temp').addEventListener('input', e => { temp = +e.target.value; $('#tv').textContent = temp.toFixed(1); model(); });
  $('#rows').addEventListener('click', e => { const r = e.target.closest('.row'); if (r) openDetail(+r.dataset.id); });
  new ResizeObserver(() => model()).observe($('.mid'));

  // ── cost ruler ──
  const priced = P.filter(p => p.usd != null), MAX = Math.ceil(Math.max(...priced.map(p => p.usd)) / 1000) * 1000 + 1000;
  const counts = BANDS.map(b => priced.filter(p => p.usd >= b.lo && p.usd <= b.hi).length);
  const mobile = matchMedia('(max-width:760px)').matches, PX = mobile ? 52 : 110, STEP = 1000, TW = MAX / STEP * PX;
  const bins = {}; priced.forEach(p => { const k = p.usd === 0 ? 0 : Math.max(1, Math.round(p.usd / STEP)); (bins[k] = bins[k] || []).push(p); });
  const dotH = mobile ? 9 : 13;
  $('#track').style.width = TW + 'px';
  $('#track').insertAdjacentHTML('afterbegin', Object.entries(bins).map(([k, ps]) => `<div class="bin" data-k="${k}" style="left:${k * PX}px">${ps.slice(0, Math.floor((mobile ? .26 : .38) * innerHeight / dotH)).map(() => '<i></i>').join('')}</div>`).join(''));
  $('#scale').style.width = TW + 'px';
  $('#scale').innerHTML = Array.from({ length: MAX / STEP + 1 }, (_, k) => `<span class="tk" style="left:${k * PX}px;height:${k % 10 ? 10 : 22}px">${k % 10 ? '' : `<b>$${k}k</b>`}</span>`).join('');
  const ride = $('#ride'); ride.style.height = (TW + innerHeight) + 'px';
  let cur = -1, shownVal = -1;
  function setBand(i) {
    if (i === cur) return; const b = BANDS[i], w = $('#wash'), pin = $('#pin');
    const tc = topCountries(P, i).map(([c, n]) => `${esc(c)} (${n})`).join(', ');
    $('#band').innerHTML = `${b.h(counts[i])}<span>Most of them in ${tc}.</span>`;
    w.style.background = b.c; w.classList.remove('go'); void w.offsetWidth; w.classList.add('go');
    pin.style.setProperty('--fg', b.t);
    clearTimeout(setBand.t); setBand.t = setTimeout(() => { pin.style.setProperty('--bg', b.c); w.classList.remove('go'); }, reduce ? 0 : 720);
    cur = i;
  }
  function ruler() {
    const r = ride.getBoundingClientRect(), span = ride.offsetHeight - innerHeight, p = Math.min(1, Math.max(0, -r.top / span));
    const val = Math.round(p * MAX / 100) * 100;
    $('#track').style.transform = `translateX(${innerWidth / 2 - p * TW}px)`;
    $('#num').innerHTML = '$' + val.toLocaleString('en-US') + '<small>/yr</small>';
    setBand(bandOf(val));
    if (val !== shownVal) {
      shownVal = val; const k = val === 0 ? 0 : Math.max(1, Math.round(val / STEP));
      $$('.bin.on').forEach(b => b.classList.remove('on')); $(`.bin[data-k="${k}"]`)?.classList.add('on');
      const ps = underNeedle(P, val);
      $('#names').innerHTML = ps.map(p => `<span><b>${esc(p.uni)}</b><br>${esc(p.country)} · ${money(p.usd)}</span>`).join('');
    }
  }
  let tick = false; addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(() => { ruler(); tick = false; }); } }, { passive: true });
  addEventListener('resize', ruler); ruler();

  // ── complete list ──
  $('#l-country').insertAdjacentHTML('beforeend', [...new Set(P.map(p => p.country))].sort().map(c => `<option>${esc(c)}</option>`).join(''));
  const saved = new Set(store.get('att.shortlist', []));
  function renderList() {
    const r = query(P, list, list.sort, pr);
    $('#lcount').innerHTML = `<strong>${r.length}</strong> of ${P.length} programmes${list.uni ? ` at ${esc(list.uni)} <button type="button" class="linkish" id="clearUni">show all universities</button>` : ''}`;
    $('#ltable').innerHTML = r.slice(0, list.shown).map(p => `<tr>
      <td><button class="lname" type="button" data-id="${p.id}"><b>${esc(p.uni)}</b><span>${esc(p.program)}</span></button></td>
      <td>${esc(p.country)}</td><td class="num">${money(p.usd, list.cur)}${p.online ? ' <small>online, total</small>' : ''}</td>
      <td class="num">${p.qs ? '#' + p.qs : 'n/a'}</td><td>${{ no: 'No', optional: 'Optional', yes: 'Required' }[p.gre] || 'n/a'}</td>
      <td class="num">${p.accept != null ? '~' + p.accept + '%' : 'n/a'}</td>
      <td>${p.verified ? `<a class="ver" href="${esc(p.verified.src)}" title="${esc(p.verified.note)}">✓ checked</a>` : '<span class="unver">as listed</span>'}</td>
      <td><button class="save" type="button" data-id="${p.id}" aria-pressed="${saved.has(p.id)}" aria-label="${saved.has(p.id) ? 'Remove from' : 'Add to'} shortlist">${saved.has(p.id) ? '★' : '☆'}</button></td></tr>`).join('') || '<tr><td colspan="8" class="empty">No programmes match. Remove a filter.</td></tr>';
    $('#lmore').hidden = r.length <= list.shown; $('#lmore').textContent = `Show ${Math.min(40, r.length - list.shown)} more`;
  }
  $('#lfilters').addEventListener('input', e => { const id = e.target.id.replace('l-', ''); if (!(id in list)) return; list[id] = e.target.value; list.shown = 40; clearTimeout(renderList.t); renderList.t = setTimeout(renderList, id === 'q' ? 150 : 0); });
  $('#lmore').addEventListener('click', () => { list.shown += 40; renderList(); });
  $('#lreset').addEventListener('click', () => { ['q', 'region', 'country', 'gre', 'funded', 'budget', 'qs'].forEach(k => { list[k] = k === 'q' ? '' : 'all'; $('#l-' + k).value = list[k]; }); list.uni = ''; renderList(); });
  document.addEventListener('click', e => {
    if (e.target.id === 'clearUni') { list.uni = ''; renderList(); }
    const n = e.target.closest('.lname'); if (n) openDetail(+n.dataset.id);
    const s = e.target.closest('.save'); if (s) toggleSave(+s.dataset.id);
    const u = e.target.closest('[data-uni]'); if (u) { ['q', 'region', 'country', 'gre', 'funded', 'budget', 'qs'].forEach(k => { list[k] = k === 'q' ? '' : 'all'; $('#l-' + k).value = list[k]; }); list.uni = u.dataset.uni; list.sort = 'rank'; $('#l-sort').value = 'rank'; renderList(); $('#all').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); }
    if (e.target.closest('[data-close]')) closeDetail();
  });

  // ── universities A–Z ──
  const per = {}; P.forEach(p => (per[p.uni] = per[p.uni] || { n: 0, c: p.country }).n++);
  const letters = [...new Set(UNIS.map(u => fold(u)[0].toUpperCase()))];
  $('#az').innerHTML = letters.map(l => `<a href="#uni-${l}">${l}</a>`).join('');
  $('#unis-inner').innerHTML = letters.map(l => `<section class="ul" id="uni-${l}" aria-label="${l}"><h3>${l}</h3><ul>${UNIS.filter(u => fold(u)[0].toUpperCase() === l).map(u => `<li><button type="button" data-uni="${esc(u)}"><b>${esc(u)}</b><span>${esc(per[u].c)} · ${per[u].n} programme${per[u].n > 1 ? 's' : ''}</span></button></li>`).join('')}</ul></section>`).join('');

  // ── detail drawer + shortlist ──
  let lastFocus = null;
  function openDetail(id) {
    lastFocus = document.activeElement;
    const p = byId.get(id), d = $('#detail');
    $('#dbody').innerHTML = `<p class="dk">${esc(p.country)} · ${esc(REGION[p.region])}</p><h2 id="dtitle">${esc(p.uni)}</h2><p class="dp">${esc(p.program)}</p>
      <div class="dfig"><div><b>${money(p.usd, list.cur)}</b><span>${p.online ? 'total, online' : 'tuition per year (intl)'}</span></div><div><b>${p.qs ? '#' + p.qs : 'n/a'}</b><span>QS world rank</span></div><div><b>${p.accept != null ? '~' + p.accept + '%' : 'n/a'}</b><span>acceptance</span></div></div>
      ${p.verified ? `<p class="vbox">✓ Tuition checked ${p.verified.checked} against <a href="${esc(p.verified.src)}">${esc(p.verified.note)}</a>${p.verified.level === 'secondary' ? ' (secondary source)' : ''}.</p>` : `<p class="vbox un">Figures as listed in the guide's research and not yet checked against the university. Confirm on the official programme page before you apply.</p>`}
      <p>${esc(p.desc)}</p>${p.tip ? `<p class="tip">${esc(p.tip)}</p>` : ''}
      <table class="dt">${p.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
      <p class="dk">Funding</p><p>${p.scholarships.map(esc).join(' · ')}</p>
      <button class="dsave" type="button" data-id="${p.id}">${saved.has(p.id) ? 'Remove from shortlist' : 'Add to shortlist'}</button>`;
    d.classList.add('open'); d.setAttribute('aria-hidden', 'false'); $('#dclose').focus();
  }
  function closeDetail() { $('#detail').classList.remove('open'); $('#detail').setAttribute('aria-hidden', 'true'); lastFocus?.focus?.(); }
  $('#detail').addEventListener('click', e => { const b = e.target.closest('.dsave'); if (b) { toggleSave(+b.dataset.id); b.textContent = saved.has(+b.dataset.id) ? 'Remove from shortlist' : 'Add to shortlist'; } });
  addEventListener('keydown', e => { if (e.key === 'Escape') closeDetail(); });
  function toggleSave(id) { saved.has(id) ? saved.delete(id) : saved.add(id); store.set('att.shortlist', [...saved]); renderList(); renderShort(); }
  function renderShort() {
    $('#scount').textContent = saved.size;
    const items = [...saved].map(id => byId.get(id)).filter(Boolean);
    $('#slist').innerHTML = items.length ? items.map(p => `<li><button class="lname" type="button" data-id="${p.id}"><b>${esc(p.uni)}</b><span>${esc(p.program)} · ${money(p.usd)}</span></button><button class="save" type="button" data-id="${p.id}" aria-pressed="true" aria-label="Remove">★</button></li>`).join('') : '<li class="empty">Star programmes in the list to keep them here.</li>';
  }
  $('#copy').addEventListener('click', async () => {
    const txt = [...saved].map(id => byId.get(id)).map(p => `${p.uni}: ${p.program} (${p.country}) · ${money(p.usd)} · QS ${p.qs ?? 'n/a'}`).join('\n');
    try { await navigator.clipboard.writeText(txt || 'Shortlist is empty'); $('#copy').textContent = 'Copied'; } catch { $('#copy').textContent = 'Copy failed: select the list instead'; }
    setTimeout(() => $('#copy').textContent = 'Copy shortlist', 1800);
  });

  const ver = P.filter(p => p.verified);
  $('#nver').textContent = ver.length;
  $('#srcs').innerHTML = ver.map(p => `<li><b>${esc(p.uni)}</b>, ${esc(p.program)}: ${money(p.usd)}${p.online ? ' total' : ' a year'}. <a href="${esc(p.verified.src)}">${esc(p.verified.note)}</a>${p.verified.level === 'secondary' ? ' (secondary)' : ''}</li>`).join('');
  model(); renderList(); renderShort();
})();
