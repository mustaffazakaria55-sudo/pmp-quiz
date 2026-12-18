(function () {
'use strict';
/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const L = 'ABCD';
const KEY = 'pmpquiz.v1';
const app = $('#app');
const Q = QUESTIONS;
const byId = Object.fromEntries(Q.map(q => [q.id, q]));
const chapterIds = Object.keys(CHAPTERS).map(Number);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmtTime = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

/* ---------- storage ---------- */
const DEF = { stats: {}, flags: {}, theme: 'auto', shuffleQ: true, shuffleO: false, filter: 'all', session: null, history: [] };
let S = (() => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { return Object.assign({}, DEF); } })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
let timerId = null, deferredInstall = null;

/* ---------- theme / toast ---------- */
function applyTheme() { document.documentElement.dataset.theme = S.theme; }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }
applyTheme();
$('#themeBtn').onclick = () => { S.theme = { auto: 'dark', dark: 'light', light: 'auto' }[S.theme]; applyTheme(); save(); toast('Theme: ' + S.theme); };
$('#homeBtn').onclick = () => { stopTimer(); renderHome(); };
$('#browseBtn').onclick = () => { stopTimer(); renderBrowse(); };
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; $('#installBtn').hidden = false; });
$('#installBtn').onclick = async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; $('#installBtn').hidden = true; };
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

/* ---------- pools & stats ---------- */
function pool(ch, filter) {
  let l = Q.filter(q => ch === 'all' || q.ch === +ch);
  if (filter === 'new') l = l.filter(q => !S.stats[q.id]);
  else if (filter === 'missed') l = l.filter(q => S.stats[q.id] && !S.stats[q.id].l);
  else if (filter === 'flag') l = l.filter(q => S.flags[q.id]);
  return l;
}
function chapterStats(ch) {
  const l = Q.filter(q => q.ch === ch); let seen = 0, right = 0;
  l.forEach(q => { const s = S.stats[q.id]; if (s) { seen++; if (s.l) right++; } });
  return { total: l.length, seen, right };
}
function record(id, ok) { const s = S.stats[id] || { a: 0, c: 0, l: false }; s.a++; if (ok) s.c++; s.l = ok; s.t = Date.now(); S.stats[id] = s; }
const correctIdx = q => q.a.map(l => L.indexOf(l));
const isRight = (q, v) => v !== undefined && correctIdx(q).includes(v);

/* ---------- sessions ---------- */
function startSession({ mode, title, ids, shuffleO, limit }) {
  if (!ids.length) { toast('No questions match this selection'); return; }
  const perm = {};
  if (shuffleO) ids.forEach(id => perm[id] = shuffle([0, 1, 2, 3]));
  S.session = { mode, title, ids, idx: 0, ans: {}, perm, used: 0, limit: limit || 0, done: false, review: false, shuffled: !!shuffleO };
  save(); renderQuiz();
}
const ses = () => S.session;
const usedSecs = () => ses().used + (ses().tick ? (Date.now() - ses().tick) / 1000 : 0);
function stopTimer() { clearInterval(timerId); timerId = null; const s = ses(); if (s && s.tick) { s.used = usedSecs(); s.tick = 0; save(); } }
function startTimer() {
  const s = ses(); stopTimer();
  if (s.done || s.review) return;
  s.tick = Date.now();
  timerId = setInterval(() => {
    const el = $('#timer'); if (!el) return;
    if (s.limit) {
      const rem = s.limit - usedSecs(); el.textContent = '⏱ ' + fmtTime(rem); el.classList.toggle('low', rem < 300);
      if (rem <= 0) { toast("Time's up!"); finish(); }
    } else el.textContent = '⏱ ' + fmtTime(usedSecs());
  }, 1000);
}

/* ---------- Home ---------- */
function renderHome() {
  window.scrollTo(0, 0);
  const total = Q.length, seen = Object.keys(S.stats).length;
  const right = Object.values(S.stats).filter(s => s.l).length;
  const att = Object.values(S.stats).reduce((a, s) => a + s.a, 0), cor = Object.values(S.stats).reduce((a, s) => a + s.c, 0);
  const flags = Object.keys(S.flags).length;
  const cur = ses() && !ses().done ? ses() : null;
  const chips = (key, opts) => `<div class="chips" role="group">${opts.map(([v, t]) => `<button class="chip" data-set="${key}" data-v="${v}" aria-pressed="${String(S[key]) === String(v)}">${t}</button>`).join('')}</div>`;
  app.innerHTML = `
  <h1>PMP Exam Practice</h1>
  <p class="muted">${total} questions from <i>PMP Exam Prep: Over 600 Practice Questions</i> (PMBOK® Guide 6th Edition) – each with the book’s explanation. Works offline once installed.</p>
  ${cur ? `<div class="card" style="border-color:var(--pri)"><div class="row"><div class="grow"><b>Resume: ${esc(cur.title)}</b><div class="muted small">Question ${cur.idx + 1} of ${cur.ids.length} · ${Object.keys(cur.ans).length} answered</div></div>
    <button class="btn" id="resume">Resume</button><button class="btn ghost" id="discard">Discard</button></div></div>` : ''}
  <div class="card"><div class="stats">
    <div class="stat"><b>${seen}/${total}</b>Questions attempted</div>
    <div class="stat"><b>${att ? pct(cor, att) + '%' : '–'}</b>Overall accuracy</div>
    <div class="stat"><b>${right}</b>Currently correct</div>
    <div class="stat"><b>${flags}</b>Bookmarked</div></div>
    <div class="bar ok" style="margin-top:.8rem" aria-hidden="true"><i style="width:${pct(right, total)}%"></i></div></div>

  <h2>Practice settings</h2>
  <div class="card">
    <div class="small muted" style="margin-bottom:.3rem">Which questions?</div>
    ${chips('filter', [['all', 'All'], ['new', 'Unanswered'], ['missed', 'Missed'], ['flag', 'Bookmarked']])}
    <div class="row" style="margin-top:.5rem">
      <label class="switch"><input type="checkbox" id="shQ" ${S.shuffleQ ? 'checked' : ''}> Shuffle question order</label>
      <label class="switch"><input type="checkbox" id="shO" ${S.shuffleO ? 'checked' : ''}> Shuffle answer choices</label>
    </div>
  </div>

  <h2>Practice by chapter</h2>
  <div class="grid">
    <button class="ch" data-ch="all"><span class="num">Everything</span><span class="name">All chapters (${total})</span>
      <div class="bar"><i style="width:${pct(seen, total)}%"></i></div><div class="meta"><span>${seen} attempted</span><span>${right} correct</span></div></button>
    ${chapterIds.map(c => { const st = chapterStats(c); return `<button class="ch" data-ch="${c}"><span class="num">${c === 15 ? 'Final exam' : 'Chapter ' + c}</span><span class="name">${esc(CHAPTERS[c])}</span>
      <div class="bar"><i style="width:${pct(st.seen, st.total)}%"></i></div><div class="meta"><span>${st.seen}/${st.total} attempted</span><span>${st.right} correct</span></div></button>`; }).join('')}
  </div>

  <h2 style="margin-top:1.4rem">Mock exam</h2>
  <div class="card">
    <p class="muted small" style="margin-top:0">Timed, no feedback until you finish. Allows ~77 seconds per question (same pace as the 180-question PMP exam).</p>
    <div class="row">
      <label>Questions <select id="exN"><option>25</option><option>50</option><option>100</option><option selected>180</option></select></label>
      <label>From <select id="exCh"><option value="all">All chapters</option>${chapterIds.map(c => `<option value="${c}">${c === 15 ? 'Final Exam' : 'Ch ' + c + ' – ' + esc(CHAPTERS[c])}</option>`).join('')}</select></label>
      <button class="btn" id="exStart">Start mock exam</button>
    </div>
  </div>
  <div class="row" style="margin-bottom:1rem">
    <button class="btn sec" id="q10">⚡ Quick 10</button><button class="btn sec" id="q20">⚡ Quick 20</button>
  </div>

  ${S.history.length ? `<h2>Recent results</h2><div class="card">${S.history.slice(0, 6).map(h => `<div class="row" style="justify-content:space-between;padding:.3rem 0;border-bottom:1px solid var(--line)"><span>${esc(h.title)}<span class="muted small"> · ${new Date(h.t).toLocaleDateString()}</span></span><b>${h.c}/${h.n} (${pct(h.c, h.n)}%)</b></div>`).join('')}</div>` : ''}
  <div class="row" style="justify-content:space-between;margin:1.5rem 0 3rem">
    <span class="muted small">Study aid only – not affiliated with PMI®. Progress is saved on this device.</span>
    <button class="btn danger sm" id="reset">Reset progress</button></div>`;
  $$('[data-set]').forEach(b => b.onclick = () => { S.filter = b.dataset.v; save(); renderHome(); });
  $('#shQ').onchange = e => { S.shuffleQ = e.target.checked; save(); };
  $('#shO').onchange = e => { S.shuffleO = e.target.checked; save(); };
  $$('.ch').forEach(b => b.onclick = () => {
    const l = pool(b.dataset.ch, S.filter); const ids = l.map(q => q.id);
    startSession({ mode: 'practice', title: (b.dataset.ch === 'all' ? 'All chapters' : (+b.dataset.ch === 15 ? 'Final Exam' : 'Ch ' + b.dataset.ch + ' – ' + CHAPTERS[b.dataset.ch])) + (S.filter !== 'all' ? ' (' + S.filter + ')' : ''), ids: S.shuffleQ ? shuffle(ids) : ids, shuffleO: S.shuffleO });
  });
  $('#exStart').onclick = () => {
    const n = +$('#exN').value, ch = $('#exCh').value; const ids = shuffle(pool(ch, 'all').map(q => q.id)).slice(0, n);
    startSession({ mode: 'exam', title: 'Mock exam (' + ids.length + ')', ids, shuffleO: S.shuffleO, limit: Math.round(ids.length * 230 * 60 / 180) });
  };
  const quick = n => () => { const ids = shuffle(pool('all', S.filter === 'all' ? 'all' : S.filter).map(q => q.id)).slice(0, n); startSession({ mode: 'practice', title: 'Quick ' + n, ids, shuffleO: S.shuffleO }); };
  $('#q10').onclick = quick(10); $('#q20').onclick = quick(20);
  if (cur) { $('#resume').onclick = () => renderQuiz(); $('#discard').onclick = () => { if (confirm('Discard this session?')) { S.session = null; save(); renderHome(); } }; }
  $('#reset').onclick = () => { if (confirm('Erase all progress, bookmarks and history on this device?')) { S.stats = {}; S.flags = {}; S.history = []; S.session = null; save(); renderHome(); toast('Progress reset'); } };
}

/* ---------- Quiz ---------- */
function fmtExpl(t) {
  const parts = t.replace(/([.!?])\s+(?=[A-Z“(])/g, '$1\u0001').split('\u0001'); const out = [];
  for (let i = 0; i < parts.length; i += 3) out.push(parts.slice(i, i + 3).join(' '));
  return out.map(p => `<p>${esc(p)}</p>`).join('');
}
function qState(id) {
  const s = ses(), q = byId[id], v = s.ans[id];
  if (v === undefined) return '';
  if (s.mode === 'practice' || s.review || s.done) return isRight(q, v) ? 'ok' : 'bad';
  return 'ans';
}
function renderQuiz() {
  const s = ses(); if (!s) return renderHome();
  window.scrollTo(0, 0);
  const id = s.ids[s.idx], q = byId[id], perm = s.perm[id] || [0, 1, 2, 3];
  const v = s.ans[id], cidx = correctIdx(q);
  const reveal = s.review || (s.mode === 'practice' && v !== undefined);
  const locked = s.review || s.done || (s.mode === 'practice' && v !== undefined);
  const last = s.idx === s.ids.length - 1;
  const answered = Object.keys(s.ans).length;
  const right = v !== undefined && cidx.includes(v);
  app.innerHTML = `
  <div class="qhead">
    <div class="row"><span class="tag">${q.ch === 15 ? 'Final Exam' : 'Ch ' + q.ch}</span><span class="muted small">${esc(s.title)}</span></div>
    <div class="row">${s.mode === 'exam' && !s.review ? `<span class="timer" id="timer">⏱ …</span>` : (!s.review ? `<span class="timer" id="timer">⏱ …</span>` : '')}
    <button class="btn ghost sm flag-btn" id="flag" aria-pressed="${!!S.flags[id]}">${S.flags[id] ? '★ Bookmarked' : '☆ Bookmark'}</button></div>
  </div>
  <div class="row small muted" style="justify-content:space-between"><span>Question ${s.idx + 1} of ${s.ids.length}</span><span>${answered} answered</span></div>
  <div class="bar" style="margin:.3rem 0 .8rem"><i style="width:${pct(s.idx + 1, s.ids.length)}%"></i></div>
  <div class="card">
    <div class="qtext">${esc(q.q)}</div>
    <div class="opts" role="group" aria-label="Answer choices">
      ${perm.map((oi, p) => {
        let cls = ''; if (reveal) cls = cidx.includes(oi) ? 'ok' : (v === oi ? 'bad' : ''); else if (v === oi) cls = 'sel';
        return `<button class="opt ${cls}" data-p="${p}" ${locked ? 'disabled' : ''} aria-pressed="${v === oi}"><span class="l">${L[p]}</span><span>${esc(q.o[oi])}</span></button>`;
      }).join('')}
    </div>
    ${reveal ? `<div class="fb ${right ? 'ok' : 'bad'}" aria-live="polite">
      <h3>${v === undefined ? 'Not answered' : (right ? '✓ Correct' : '✗ Incorrect')}</h3>
      <div class="ans-line">Correct answer: ${cidx.map(i => L[perm.indexOf(i)] + '. ' + esc(q.o[i])).join(' / ')}</div>
      <h3 style="margin-top:.8rem">Explanation</h3>${fmtExpl(q.e)}
      ${(q.img || []).map(src => `<img src="${src}" alt="Network diagram from the book's explanation" loading="lazy">`).join('')}
      ${s.shuffled ? `<p class="small muted">Answer choices were shuffled; any option letters mentioned inside the explanation refer to the book’s original order (A–D).</p>` : ''}
      <div class="src">Source: PMP Exam Prep Over 600 Practice Questions – ${q.ch === 15 ? 'Final Exam' : 'Chapter ' + q.ch} · Q${q.n}</div></div>` : ''}
  </div>
  <div class="navbar">
    <button class="btn ghost" id="prev" ${s.idx === 0 ? 'disabled' : ''}>← Prev</button>
    ${s.review ? `<button class="btn sec" id="toRes">Back to results</button>` : (s.mode === 'exam' || last ? `<button class="btn sec" id="finish">Finish</button>` : '<span></span>')}
    <button class="btn" id="next" ${last ? 'disabled' : ''}>${s.mode === 'practice' && v === undefined && !s.review ? 'Skip →' : 'Next →'}</button>
  </div>
  <details class="palwrap"><summary>Question navigator</summary>
    <div class="pal">${s.ids.map((x, i) => `<button class="${qState(x)} ${i === s.idx ? 'cur' : ''} ${S.flags[x] ? 'fl' : ''}" data-go="${i}" aria-label="Question ${i + 1}">${i + 1}</button>`).join('')}</div></details>`;
  $$('.opt').forEach(b => b.onclick = () => choose(+b.dataset.p));
  $('#flag').onclick = () => { if (S.flags[id]) delete S.flags[id]; else S.flags[id] = 1; save(); renderQuiz(); };
  $('#prev').onclick = () => go(s.idx - 1); $('#next').onclick = () => go(s.idx + 1);
  $$('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
  if ($('#finish')) $('#finish').onclick = () => { const un = s.ids.length - Object.keys(s.ans).length; if (!un || confirm(`${un} question${un > 1 ? 's are' : ' is'} unanswered. Finish anyway?`)) finish(); };
  if ($('#toRes')) $('#toRes').onclick = () => { s.review = false; renderResults(); };
  if (!s.review && !s.done) startTimer(); else stopTimer();
  if (!s.review) { const t = $('#timer'); if (t && !s.limit) t.textContent = '⏱ ' + fmtTime(usedSecs()); else if (t) t.textContent = '⏱ ' + fmtTime(s.limit - usedSecs()); }
}
function go(i) { const s = ses(); if (i < 0 || i >= s.ids.length) return; s.idx = i; save(); renderQuiz(); }
function choose(p) {
  const s = ses(); if (s.review || s.done) return;
  const id = s.ids[s.idx], q = byId[id]; if (s.mode === 'practice' && s.ans[id] !== undefined) return;
  const oi = (s.perm[id] || [0, 1, 2, 3])[p]; s.ans[id] = oi;
  if (s.mode === 'practice') record(id, correctIdx(q).includes(oi));
  save(); renderQuiz();
  if (s.mode === 'practice') { const fb = $('.fb'); if (fb && window.innerWidth < 720) fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
}
function finish() {
  const s = ses(); stopTimer(); s.done = true; s.used = s.used || 0;
  let c = 0;
  s.ids.forEach(id => { const q = byId[id], v = s.ans[id]; const ok = isRight(q, v); if (ok) c++; if (s.mode === 'exam' && v !== undefined) record(id, ok); else if (s.mode === 'exam') record(id, false); });
  S.history.unshift({ t: Date.now(), title: s.title, c, n: s.ids.length, mode: s.mode }); S.history = S.history.slice(0, 30);
  save(); renderResults();
}

/* ---------- Results ---------- */
function renderResults() {
  const s = ses(); window.scrollTo(0, 0); stopTimer();
  const n = s.ids.length; let c = 0, un = 0; const by = {};
  s.ids.forEach(id => { const q = byId[id], v = s.ans[id]; const b = by[q.ch] || (by[q.ch] = { c: 0, n: 0 }); b.n++; if (v === undefined) un++; if (isRight(q, v)) { c++; b.c++; } });
  const wrong = s.ids.filter(id => !isRight(byId[id], s.ans[id]));
  app.innerHTML = `<h1>Results</h1><p class="muted">${esc(s.title)}</p>
  <div class="card score"><div class="ring" style="--p:${pct(c, n)}"><div>${pct(c, n)}%</div></div>
    <div><div style="font-size:1.3rem"><b>${c}</b> / ${n} correct</div>
      <div class="muted">${n - c - un} incorrect · ${un} unanswered</div><div class="muted">Time: ${fmtTime(s.used)}</div></div></div>
  <div class="card"><h3>By chapter</h3><div class="brk">${Object.keys(by).map(k => `<div class="r"><span>${+k === 15 ? 'Final Exam' : 'Ch ' + k + ' – ' + esc(CHAPTERS[k])}</span><div class="bar ok"><i style="width:${pct(by[k].c, by[k].n)}%"></i></div><b>${by[k].c}/${by[k].n}</b></div>`).join('')}</div></div>
  <div class="row" style="margin-bottom:2rem">
    <button class="btn" id="revAll">Review all answers</button>
    <button class="btn sec" id="revWrong" ${wrong.length ? '' : 'disabled'}>Review incorrect (${wrong.length})</button>
    <button class="btn sec" id="retry" ${wrong.length ? '' : 'disabled'}>Retry incorrect</button>
    <button class="btn ghost" id="home">Home</button></div>`;
  $('#revAll').onclick = () => { s.review = true; s.idx = 0; renderQuiz(); };
  $('#revWrong').onclick = () => { s.review = true; s.ids = wrong; s.idx = 0; s.title += ' – review'; renderQuiz(); };
  $('#retry').onclick = () => startSession({ mode: 'practice', title: 'Retry incorrect', ids: shuffle(wrong), shuffleO: S.shuffleO });
  $('#home').onclick = renderHome;
}

/* ---------- Browse / search ---------- */
let bq = '', bch = 'all', bshown = 30;
function renderBrowse() {
  window.scrollTo(0, 0);
  app.innerHTML = `<h1>Browse all questions</h1>
  <div class="row" style="margin-bottom:.8rem"><div class="grow"><input type="search" id="bs" placeholder="Search questions, options or explanations…" value="${esc(bq)}" aria-label="Search"></div>
  <select id="bc" aria-label="Chapter"><option value="all">All chapters</option>${chapterIds.map(c => `<option value="${c}" ${String(c) === bch ? 'selected' : ''}>${c === 15 ? 'Final Exam' : 'Ch ' + c + ' – ' + esc(CHAPTERS[c])}</option>`).join('')}</select></div>
  <div id="bl"></div>`;
  const draw = () => {
    const t = bq.trim().toLowerCase();
    const l = Q.filter(q => (bch === 'all' || q.ch === +bch) && (!t || (q.q + ' ' + q.o.join(' ') + ' ' + q.e).toLowerCase().includes(t)));
    $('#bl').innerHTML = `<p class="muted small">${l.length} result${l.length === 1 ? '' : 's'}</p>` + l.slice(0, bshown).map(q => `
      <details class="bqitem"><summary><span class="tag">${q.ch === 15 ? 'Final' : 'Ch ' + q.ch} · Q${q.n}</span> ${esc(q.q.length > 170 ? q.q.slice(0, 170) + '…' : q.q)}</summary>
      <div class="in"><div class="qtext" style="margin-top:0">${esc(q.q)}</div>
      ${q.o.map((o, i) => `<div style="margin:.25rem 0;${q.a.includes(L[i]) ? 'font-weight:700;color:var(--ok)' : ''}">${L[i]}. ${esc(o)}${q.a.includes(L[i]) ? ' ✓' : ''}</div>`).join('')}
      <h3 style="margin-top:.8rem">Explanation</h3>${fmtExpl(q.e)}${(q.img || []).map(src => `<img src="${src}" alt="Diagram" style="max-width:100%;background:#fff" loading="lazy">`).join('')}</div></details>`).join('')
      + (l.length > bshown ? `<button class="btn sec" id="more">Show more</button>` : '');
    if ($('#more')) $('#more').onclick = () => { bshown += 30; draw(); };
  };
  let to; $('#bs').oninput = e => { bq = e.target.value; bshown = 30; clearTimeout(to); to = setTimeout(draw, 150); };
  $('#bc').onchange = e => { bch = e.target.value; bshown = 30; draw(); };
  draw();
}

/* ---------- keyboard ---------- */
document.addEventListener('keydown', e => {
  if (!ses() || !$('.opts') || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase(); const i = 'abcd'.indexOf(k) >= 0 ? 'abcd'.indexOf(k) : '1234'.indexOf(k);
  if (i >= 0 && k.length === 1) { choose(i); e.preventDefault(); }
  else if (k === 'arrowright' || k === 'enter') { const b = $('#next'); if (b && !b.disabled && document.activeElement.tagName !== 'BUTTON') { b.click(); e.preventDefault(); } else if (k === 'arrowright' && b && !b.disabled) b.click(); }
  else if (k === 'arrowleft') { const b = $('#prev'); if (b && !b.disabled) b.click(); }
  else if (k === 'f') { const b = $('#flag'); if (b) b.click(); }
});
window.addEventListener('pagehide', () => { const s = ses(); if (s && s.tick) { s.used = usedSecs(); s.tick = 0; } save(); });

/* ---------- welcome pop-up ---------- */
function showWelcome() {
  try { if (sessionStorage.getItem('pmpquiz.welcome')) return; } catch (e) {}
  const m = document.createElement('div');
  m.className = 'modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'wtitle');
  m.innerHTML = `<div class="box">
    <h2 id="wtitle">Welcome 👋</h2>
    <p>Hi, thank you for visiting this website. I’m Mustaffa, the developer of this simple project, and I’d like to let you know that this website does not store any of your personal data. Your progress stays only on your own device.</p>
    <p>All the question material is not entirely mine. Credit goes to Andrew N. Ramdayal for preparing these PMP exam preparation questions.</p>
    <p>Please connect with me on LinkedIn:</p>
    <p style="text-align:center;margin:.4rem 0"><a class="li-btn" href="https://www.linkedin.com/in/ahmad-mustaffa-b00b231a9/" target="_blank" rel="noopener noreferrer" aria-label="Connect with Mustaffa on LinkedIn (opens in a new tab)" title="LinkedIn">
      <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false"><path fill="currentColor" d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg></a></p>
    <div class="row" style="justify-content:flex-end;margin-top:1rem"><button class="btn" id="wcont">Continue</button></div></div>`;
  document.body.appendChild(m);
  const close = () => { try { sessionStorage.setItem('pmpquiz.welcome', '1'); } catch (e) {} m.remove(); document.removeEventListener('keydown', esc2); };
  const esc2 = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc2);
  $('#wcont', m).onclick = close; $('#wcont', m).focus();
}

/* ---------- boot ---------- */
if (S.session && S.session.tick) S.session.tick = 0;
renderHome();
showWelcome();
})();
