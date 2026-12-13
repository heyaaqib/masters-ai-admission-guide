/* AI MS Guide — all interactivity. Data lives in programs.js (window.PROGRAMS).
   Pure logic (filtering, sorting, matching, money) sits at the top so it can be unit-tested in Node. */
'use strict';

const RATES = { USD: 1, EUR: 0.91, GBP: 0.79, INR: 83.5 };   // USD -> display currency
const SYMBOL = { USD: '$', EUR: '€', GBP: '£', INR: '₹' };
const LIVING = { usa: 20000, canada: 14000, europe: 12000, australia: 15000, asia: 8000, 'middle-east': 12000, africa: 5000, latam: 6000 };
const REGION_NAME = { usa: 'United States', canada: 'Canada', europe: 'Europe', asia: 'Asia', australia: 'Australia / NZ', 'middle-east': 'Middle East & North Africa', africa: 'Sub-Saharan Africa', latam: 'Latin America' };
const SPEC_TERMS = {   // spec chip -> words that count as a match in specs, tags or programme title
  'deep learning': ['deep learning', 'neural'], nlp: ['nlp', 'natural language', 'language technolog', 'speech'],
  'computer vision': ['computer vision', 'vision', 'image'], 'reinforcement learning': ['reinforcement'],
  'ai safety': ['safety', 'trustworthy', 'alignment'], robotics: ['robot'], 'data science': ['data science', 'data analytics'],
  'ml theory': ['theory', 'theoretical', 'statistical learning', 'probabilistic'], 'ai ethics': ['ethic', 'responsible', 'fair'],
  health: ['health', 'medical', 'biomed', 'bio'], generative: ['generative', 'llm', 'large language'],
  autonomous: ['autonomous', 'self-driving', 'autonomy'], finance: ['financ', 'fintech'], sustainability: ['sustainab', 'climate', 'energy'],
};
const DUR_BUCKET = { 1: [0, 1.4], 2: [1.5, 2.4], 3: [2.5, 99] };
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const haystack = p => p._hay || (p._hay = fold([p.name, p.program, p.country, p.specs, p.tags.join(' ')].join(' ')));

function matches(p, f) {
  if (f.q && !fold(f.q).split(/\s+/).every(w => haystack(p).includes(w))) return false;
  if (f.region !== 'all' && p.region !== f.region) return false;
  if (f.country !== 'all' && p.country !== f.country) return false;
  if (f.gre !== 'all' && p.gre !== f.gre) return false;
  if (f.funded === 'yes' && !p.funded) return false;
  if (f.budget !== 'all') {
    if (p.usd == null) return false;
    const [lo, hi] = { free: [0, 0], u10: [1, 9999], u25: [10000, 24999], u40: [25000, 39999], o40: [40000, Infinity] }[f.budget];
    if (p.usd < lo || p.usd > hi) return false;
  }
  if (f.dur !== 'all') {
    const [lo, hi] = DUR_BUCKET[f.dur];
    if (!p.dur || p.dur[1] < lo || p.dur[0] > hi) return false;     // range overlaps the bucket
  }
  if (f.accept !== 'all') {
    const a = p.accept;
    if (a == null) return false;
    if (f.accept === 'competitive' && !(a < 15)) return false;
    if (f.accept === 'moderate' && !(a >= 15 && a <= 30)) return false;
    if (f.accept === 'open' && !(a > 30)) return false;
  }
  if (f.qs !== 'all') {
    const r = p.qs;
    if (f.qs === 'none') return r == null;
    if (r == null) return false;
    if (f.qs === '500plus' ? r <= 500 : r > +f.qs) return false;
  }
  if (f.specs.size && ![...f.specs].some(s => (SPEC_TERMS[s] || [s]).some(t => haystack(p).includes(t)))) return false;
  return true;
}

// Unknown values always sort last, whichever direction is chosen.
const last = (a, b, cmp) => (a == null) - (b == null) || (a == null ? 0 : cmp(a, b));
const SORTS = {
  default: (a, b) => a.id - b.id,
  'tuition-asc': (a, b) => last(a.usd, b.usd, (x, y) => x - y) || a.id - b.id,
  'tuition-desc': (a, b) => last(a.usd, b.usd, (x, y) => y - x) || a.id - b.id,
  'qs-asc': (a, b) => last(a.qs, b.qs, (x, y) => x - y) || a.id - b.id,
  'name-asc': (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id - b.id,
  'gre-free': (a, b) => ({ no: 0, optional: 1, yes: 2 }[a.gre] ?? 3) - ({ no: 0, optional: 1, yes: 2 }[b.gre] ?? 3) || a.id - b.id,
  funded: (a, b) => b.funded - a.funded || a.id - b.id,
  match: (a, b, m) => ({ good: 0, safety: 1, reach: 2 }[m[a.id]] ?? 3) - ({ good: 0, safety: 1, reach: 2 }[m[b.id]] ?? 3) || a.id - b.id,
};

function query(programs, f, sort, matchMap = {}) {
  return programs.filter(p => matches(p, f)).sort((a, b) => SORTS[sort](a, b, matchMap));
}

// Profile score 0–8 vs. selectivity. "Safety" = strong profile at an accessible programme; "Reach" = profile below its bar.
function profileScore({ gpa, gre, ielts, toefl }, programGre) {
  let s = gpa >= 3.7 ? 3 : gpa >= 3.4 ? 2 : gpa >= 3.0 ? 1 : 0;
  s += gre >= 165 ? 3 : gre >= 160 ? 2 : gre >= 155 ? 1 : (!gre && programGre !== 'yes') ? 2 : 0;
  s += (ielts >= 7.5 || toefl >= 110) ? 2 : (ielts >= 7 || toefl >= 100) ? 1 : (!ielts && !toefl) ? 1 : 0;
  return s;
}
function matchType(profile, p) {
  const s = profileScore(profile, p.gre), a = p.accept ?? 30;
  if (a <= 12) return s >= 7 ? 'good' : 'reach';
  if (a <= 25) return s >= 6 ? 'good' : 'reach';
  return s >= 6 ? 'safety' : s >= 3 ? 'good' : 'reach';
}

function money(usd, cur) {
  if (usd == null) return 'Not published';
  if (usd === 0) return 'Free / fully funded';
  const v = Math.round(usd * RATES[cur]);
  if (cur === 'INR') return '₹' + (v >= 1e5 ? (v / 1e5).toFixed(2) + ' L' : v.toLocaleString('en-IN'));
  return SYMBOL[cur] + v.toLocaleString(cur === 'EUR' ? 'de-DE' : 'en-US');
}

if (typeof module !== 'undefined') module.exports = { matches, query, SORTS, matchType, money, SPEC_TERMS };

/* ───────────────────────────── DOM ───────────────────────────── */
if (typeof document !== 'undefined') (() => {
  const P = window.PROGRAMS, byId = new Map(P.map(p => [p.id, p]));
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const PAGE = 24, FILTERS = ['q', 'region', 'country', 'gre', 'budget', 'funded', 'dur', 'accept', 'qs'];

  const state = { specs: new Set(), sort: 'default', cur: 'USD', shown: PAGE, match: {}, compare: new Set(),
                  shortlist: new Set(store.get('aiGuideShortlist.v2', [])) };
  const filters = () => Object.fromEntries(FILTERS.map(k => [k, $('#f-' + k).value.trim() || (k === 'q' ? '' : 'all')]).concat([['specs', state.specs]]));

  // Country list comes from the data, so every country with programmes is filterable.
  const counts = P.reduce((m, p) => (m[p.country] = (m[p.country] || 0) + 1, m), {});
  $('#f-country').insertAdjacentHTML('beforeend', Object.keys(counts).sort().map(c =>
    `<option value="${esc(c)}">${esc(P.find(p => p.country === c).flag)} ${esc(c)} (${counts[c]})</option>`).join(''));
  $$('[data-count]').forEach(el => el.textContent = P.length);

  const card = p => {
    const m = state.match[p.id], saved = state.shortlist.has(p.id);
    const rows = p.rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
    return `<article class="uni-card" data-id="${p.id}">
<div class="uni-rank"><span>${p.id}</span><span>Rank</span></div>
<div class="uni-body"><div class="uni-top"><div class="uni-head"><h3 class="uni-name">${esc(p.name)}</h3><h4 class="uni-program">${esc(p.program)}</h4></div>
<div class="uni-badges">${m ? `<span class="match-badge ${m}">${{ good: '✓ Match', reach: '◎ Reach', safety: '◉ Safety' }[m]}</span>` : ''}<span class="uni-country">${esc(p.flag)} ${esc(p.country)}</span><span class="qs-badge">${esc(p.badge)}</span></div>
<div class="card-actions"><button class="btn-heart${saved ? ' saved' : ''}" data-action="save" aria-pressed="${saved}" aria-label="${saved ? 'Remove from' : 'Save to'} shortlist">${saved ? '♥' : '♡'}</button>
<label class="compare-wrap"><input class="compare-cb" type="checkbox" data-action="compare"${state.compare.has(p.id) ? ' checked' : ''}/><span class="compare-label">Compare</span></label></div></div>
<div class="uni-tags">${p.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
<p class="uni-desc">${esc(p.desc)}</p>
${p.tip ? `<div class="insider-tip" role="note"><span class="insider-label">💡 Insider Insight</span><p class="insider-text"><em>${esc(p.tip)}</em></p></div>` : ''}
<div class="tuition-line"><span>Est. annual tuition (intl): <strong class="gold">${money(p.usd, state.cur)}</strong></span>${p.usd != null ? '<button class="btn-cost-estimate" data-action="cost">💰 Budget</button>' : ''}</div>
<table class="card-detail-table"><tbody>${rows}</tbody></table>
<div class="schol-label">Funding Opportunities</div><div class="schol-list">${p.scholarships.map(s => `<span class="schol-tag">${esc(s)}</span>`).join('')}</div>
</div></article>`;
  };

  let results = [];
  function render(resetPage) {
    if (resetPage) state.shown = PAGE;
    const f = filters();
    results = query(P, f, state.sort, state.match);
    $('#programGrid').innerHTML = results.slice(0, state.shown).map(card).join('') ||
      '<p class="empty-results">No programmes match these filters. Try removing one.</p>';
    const more = results.length - state.shown;
    $('#showMore').hidden = more <= 0;
    $('#showMore').textContent = `Show ${Math.min(more, PAGE)} more (${more} hidden)`;
    $('#resultsCount').innerHTML = `<strong>${results.length}</strong> of ${P.length} programmes match`;
    const active = FILTERS.filter(k => f[k] && f[k] !== 'all').length + (state.specs.size ? 1 : 0);
    $('#resetFilters').textContent = active ? `✕ Reset (${active})` : '✕ Reset all';
  }

  // Shortlist
  function renderShortlist() {
    const items = [...state.shortlist].map(id => byId.get(id)).filter(Boolean);
    $('#shortlistCount').textContent = items.length;
    $('#sidebarEmpty').hidden = items.length > 0;
    $('#sidebarFooter').hidden = !items.length;
    $('#sidebarList').innerHTML = items.map(p => `<div class="sl-item"><div class="sl-info"><div class="sl-name">${esc(p.name)}</div><div class="sl-program">${esc(p.program)}</div></div><button class="sl-remove" data-action="unsave" data-id="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button></div>`).join('');
    store.set('aiGuideShortlist.v2', [...state.shortlist]);
  }
  function toggleSave(id) { state.shortlist.has(id) ? state.shortlist.delete(id) : state.shortlist.add(id); renderShortlist(); render(); }

  function exportShortlist() {
    const items = [...state.shortlist].map(id => byId.get(id));
    const w = window.open('', '_blank');
    if (!w) return alert('Allow pop-ups to export your shortlist.');
    w.document.write(`<!doctype html><meta charset="utf-8"><title>My AI Master's Shortlist</title><style>body{font:15px/1.6 Georgia,serif;max-width:680px;margin:40px auto;color:#1a2b40}section{border:1px solid #dce8ff;border-left:4px solid #2e5fac;border-radius:8px;padding:16px 20px;margin:16px 0;break-inside:avoid}th{text-align:left;color:#7d90a8;width:35%;font-weight:400}td,th{padding:4px 8px;border-bottom:1px solid #eef1f8}@media print{button{display:none}}</style>
<h1>My AI Master's Shortlist</h1><p>${new Date().toLocaleDateString()} · ${items.length} programme(s) · verify everything on official pages</p><button onclick="print()">Print / Save as PDF</button>
${items.map((p, i) => `<section><h2>${i + 1}. ${esc(p.name)}</h2><em>${esc(p.program)} · ${esc(p.country)}</em><table>${p.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}<tr><th>Specialisations</th><td>${esc(p.tags.join(', '))}</td></tr></table></section>`).join('')}`);
    w.document.close();
  }

  // Compare
  function toggleCompare(id, cb) {
    if (cb.checked && state.compare.size >= 3) { cb.checked = false; return alert('You can compare up to 3 programmes at once.'); }
    cb.checked ? state.compare.add(id) : state.compare.delete(id);
    $('#compareCount').textContent = state.compare.size;
    $('#compareFloatBtn').classList.toggle('visible', state.compare.size >= 2);
  }
  function openCompare() {
    const ps = [...state.compare].map(id => byId.get(id));
    const keys = [...new Set(ps.flatMap(p => p.rows.map(r => r[0])))];
    $('#compareModalBody').innerHTML = `<div class="compare-grid">${ps.map(p => `<div class="compare-col"><div class="compare-col-head"><h3>${esc(p.name)}</h3><p>${esc(p.program)}</p></div>
<div class="compare-row"><div class="compare-key">Est. annual tuition</div><div class="compare-val">${money(p.usd, state.cur)}</div></div>
<div class="compare-row"><div class="compare-key">QS world rank</div><div class="compare-val">${p.qs ? '#' + p.qs : 'Not world-ranked'}</div></div>
${keys.map(k => `<div class="compare-row"><div class="compare-key">${esc(k)}</div><div class="compare-val">${esc((p.rows.find(r => r[0] === k) || [, '—'])[1])}</div></div>`).join('')}</div>`).join('')}</div>`;
    openModal('#compareModal');
  }

  function openCost(p) {
    const living = LIVING[p.region], misc = 3500, total = p.usd + living + misc;
    $('#costModalBody').innerHTML = `<p class="cost-uni">${esc(p.name)}</p><div class="cost-breakdown">
<div class="cost-line"><span class="cost-line-label">Annual tuition (international)</span><span class="cost-line-val gold">${money(p.usd, state.cur)}</span></div>
<div class="cost-line"><span class="cost-line-label">Living costs · ${esc(REGION_NAME[p.region])} average</span><span class="cost-line-val teal">${money(living, state.cur)}</span></div>
<div class="cost-line"><span class="cost-line-label">Books, health &amp; misc.</span><span class="cost-line-val">${money(misc, state.cur)}</span></div></div>
<div class="cost-total-line"><span class="cost-total-label">Estimated yearly budget</span><span class="cost-total-val">~${money(total, state.cur)}</span></div>
<p class="cost-note">Regional averages, not city-specific. Verify with the university.</p>`;
    openModal('#costModal');
  }

  const openModal = sel => { $(sel).classList.add('open'); document.body.style.overflow = 'hidden'; };
  const closeAll = () => { $$('.modal-overlay.open,.cost-modal-overlay.open,.sidebar.open,.sidebar-overlay.open').forEach(el => el.classList.remove('open')); document.body.style.overflow = ''; };

  function checkEligibility() {
    const n = id => parseFloat($(id).value) || 0;
    const profile = { gpa: n('#eligGPA'), gre: n('#eligGRE'), ielts: n('#eligIELTS'), toefl: n('#eligTOEFL') };
    if (!profile.gpa && !profile.gre) return alert('Enter at least your GPA or GRE Quant score.');
    state.match = Object.fromEntries(results.map(p => [p.id, matchType(profile, p)]));
    const c = { good: 0, reach: 0, safety: 0 };
    Object.values(state.match).forEach(t => c[t]++);
    ['good', 'reach', 'safety'].forEach(t => $('#' + t + 'Count').textContent = c[t]);
    $('#eligSummary').innerHTML = `GPA <strong>${profile.gpa || 'N/A'}</strong> · GRE Q <strong>${profile.gre || 'N/A'}</strong> — checked against the <strong>${results.length}</strong> programmes currently matching your filters`;
    $('#eligResults').classList.add('show');
    $('#sortSelect').value = state.sort = 'match';
    render(true);
    $('#programs').scrollIntoView({ behavior: 'smooth' });
  }

  // Events
  $('#advancedFilters').addEventListener('input', e => { if (e.target.id === 'f-q') { clearTimeout(render.t); render.t = setTimeout(() => render(true), 200); } });
  $('#advancedFilters').addEventListener('change', e => { if (e.target.id !== 'f-q') render(true); });
  $('#sortSelect').addEventListener('change', e => { state.sort = e.target.value; render(true); });
  $('#currencyToggle').addEventListener('change', e => { state.cur = e.target.value; render(); });
  $('#showMore').addEventListener('click', () => { state.shown += PAGE; render(); });
  $('#resetFilters').addEventListener('click', () => {
    FILTERS.forEach(k => $('#f-' + k).value = k === 'q' ? '' : 'all');
    state.specs.clear(); state.match = {}; $$('.spec-tag-btn.active').forEach(b => b.classList.remove('active'));
    if (state.sort === 'match') $('#sortSelect').value = state.sort = 'default';
    $('#eligResults').classList.remove('show');
    render(true);
  });

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-action]'); if (!t) return;
    const id = +(t.dataset.id || t.closest('[data-id]')?.dataset.id);
    switch (t.dataset.action) {
      case 'save': return toggleSave(id);
      case 'unsave': return toggleSave(id);
      case 'compare': return toggleCompare(id, t);
      case 'cost': return openCost(byId.get(id));
      case 'spec': {
        const s = t.dataset.spec, on = !state.specs.has(s);
        on ? state.specs.add(s) : state.specs.delete(s);
        t.classList.toggle('active', on); t.setAttribute('aria-pressed', on);
        return render(true);
      }
      case 'open-compare': return openCompare();
      case 'open-shortlist': $('#shortlistSidebar').classList.add('open'); return $('#sidebarOverlay').classList.add('open');
      case 'export': return exportShortlist();
      case 'clear': state.shortlist.clear(); renderShortlist(); return render();
      case 'close': return closeAll();
      case 'eligibility': return checkEligibility();
      case 'faq': { const open = t.getAttribute('aria-expanded') !== 'true'; t.setAttribute('aria-expanded', open); return $('#' + t.getAttribute('aria-controls')).classList.toggle('open', open); }
      case 'top': return scrollTo({ top: 0, behavior: 'smooth' });
      case 'theme': return setTheme(document.documentElement.dataset.theme !== 'dark');
    }
  });
  $$('.modal-overlay,.cost-modal-overlay').forEach(o => o.addEventListener('click', e => e.target === o && closeAll()));
  document.addEventListener('keydown', e => e.key === 'Escape' && closeAll());
  addEventListener('scroll', () => $('#backTopBtn').classList.toggle('visible', scrollY > 600), { passive: true });

  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('#themeIcon').textContent = dark ? '☀️' : '🌙'; $('#themeLabel').textContent = dark ? 'Light' : 'Dark';
    store.set('aiGuideTheme.v2', dark);
  }
  setTheme(store.get('aiGuideTheme.v2', false));

  // Checklist progress (persisted per checkbox)
  const chks = $$('.chk-item'), saved = store.get('aiGuideChecklist', {});
  const progress = () => { const n = chks.filter(c => c.checked).length; $('#chkProgressFill').style.width = (n / chks.length * 100) + '%'; $('#chkProgressLabel').textContent = `${n} of ${chks.length} tasks completed`; };
  chks.forEach(c => { c.checked = !!saved[c.id]; c.addEventListener('change', () => { saved[c.id] = c.checked; store.set('aiGuideChecklist', saved); progress(); }); });
  if (chks.length) progress();

  // Reveal-on-scroll for the "Future of AI" section
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('fut-ai-visible');
    $$('.fut-ai-bar-fill[data-width]', e.target).forEach(b => b.style.width = b.dataset.width + '%');
    io.unobserve(e.target);
  }), { threshold: 0.07 });
  $$('.fut-ai-animate').forEach(el => io.observe(el));

  renderShortlist(); render(true);
})();
