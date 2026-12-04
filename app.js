const $ = (id) => document.getElementById(id);
const HKEY = 'writewise_history';

// ---------- Tabs ----------
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
  $('write').classList.toggle('hidden', t.dataset.tab !== 'write');
  $('history').classList.toggle('hidden', t.dataset.tab !== 'history');
  if (t.dataset.tab === 'history') renderHistory();
}));

// ---------- Helpers ----------
const settings = () => ({ type: $('type').value, tone: $('tone').value, language: $('language').value, length: $('length').value });
let answers = '';

async function api(path, body) {
  const res = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

async function run(fn) {
  $('error').classList.add('hidden'); $('loader').classList.remove('hidden');
  document.querySelectorAll('.actions button').forEach((b) => (b.disabled = true));
  try { await fn(); }
  catch (e) { $('error').textContent = e.message; $('error').classList.remove('hidden'); }
  finally { $('loader').classList.add('hidden'); document.querySelectorAll('.actions button').forEach((b) => (b.disabled = false)); }
}

function needRequest() {
  const r = $('request').value.trim();
  if (!r) throw new Error('Please describe what you want to write.');
  return r;
}

// ---------- History ----------
const loadHistory = () => { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch { return []; } };
function saveHistory(entry) {
  const h = loadHistory(); h.unshift({ ...entry, date: new Date().toLocaleString() });
  try { localStorage.setItem(HKEY, JSON.stringify(h.slice(0, 50))); } catch {}
}
function renderHistory() {
  const h = loadHistory(), box = $('historyList'); box.innerHTML = '';
  if (!h.length) { box.innerHTML = '<p class="sub">No writing history yet.</p>'; return; }
  h.forEach((e) => {
    const c = card(e.content, e.title);
    const m = document.createElement('div'); m.className = 'meta'; m.textContent = `${e.date} • ${e.type} • ${e.tone} • ${e.language}`;
    c.prepend(m); box.appendChild(c);
  });
}
$('btnClear').onclick = () => { if (confirm('Delete all history?')) { localStorage.removeItem(HKEY); renderHistory(); } };

// ---------- Output cards ----------
function card(text, title) {
  const c = document.createElement('div'); c.className = 'card';
  if (title) { const h = document.createElement('h4'); h.textContent = title; c.appendChild(h); }
  const pre = document.createElement('pre'); pre.textContent = text; c.appendChild(pre);
  const t = document.createElement('div'); t.className = 'tools';
  const add = (label, fn) => { const b = document.createElement('button'); b.className = 'mini'; b.textContent = label; b.onclick = () => fn(b); t.appendChild(b); };

  add('Copy', async (b) => { try { await navigator.clipboard.writeText(pre.textContent); b.textContent = 'Copied ✓'; setTimeout(() => (b.textContent = 'Copy'), 1500); } catch { alert('Copy failed.'); } });
  add('Download', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([pre.textContent], { type: 'text/plain' }));
    a.download = 'writewise-' + Date.now() + '.txt'; a.click(); URL.revokeObjectURL(a.href);
  });
  add('Fix grammar', (b) => improve('grammar', pre, b));
  add('Rewrite', (b) => improve('rewrite', pre, b));
  add('Translate', (b) => improve('translate', pre, b));
  c.appendChild(t); return c;
}

async function improve(action, pre, btn) {
  const old = btn.textContent; btn.disabled = true; btn.textContent = '...';
  try { pre.textContent = (await api('improve', { text: pre.textContent, action, ...settings() })).text; }
  catch (e) { alert(e.message); }
  finally { btn.disabled = false; btn.textContent = old; }
}

function show(list) {
  const out = $('outputs'); out.innerHTML = '';
  list.forEach((t, i) => out.appendChild(card(t, list.length > 1 ? `Version ${i + 1}` : '')));
}

// ---------- Main actions ----------
$('btnGenerate').onclick = () => run(async () => {
  const request = needRequest(), s = settings();
  const { text: content } = await api('generate', { topic: request, answers, ...s });
  show([content]); saveHistory({ ...s, content, title: request.slice(0, 60) });
});

$('btnVersions').onclick = () => run(async () => {
  const request = needRequest(), s = settings();
  const { versions } = await api('versions', { topic: request, answers, count: 3, ...s });
  show(versions); saveHistory({ ...s, content: versions[0], title: request.slice(0, 60) + ' (v1)' });
});

$('btnQuestions').onclick = () => run(async () => {
  const request = needRequest(), box = $('questions');
  const { questions } = await api('questions', { topic: request });
  box.innerHTML = '';
  if (!questions.length) { box.innerHTML = '<p>Your request has enough detail. Click Generate!</p>'; box.classList.remove('hidden'); return; }
  box.innerHTML = '<h4>A few quick questions (optional)</h4>';
  questions.forEach((q) => {
    const d = document.createElement('div'); d.className = 'q';
    d.innerHTML = '<label></label><input type="text">'; d.querySelector('label').textContent = q; box.appendChild(d);
  });
  const b = document.createElement('button'); b.className = 'primary'; b.textContent = 'Use answers & generate';
  b.onclick = () => {
    answers = [...box.querySelectorAll('.q')].map((d) => d.querySelector('input').value.trim() && `${d.querySelector('label').textContent} ${d.querySelector('input').value.trim()}`).filter(Boolean).join('\n');
    box.classList.add('hidden'); $('btnGenerate').click();
  };
  box.appendChild(b); box.classList.remove('hidden');
});

$('request').addEventListener('input', () => { answers = ''; });
