import { analyze } from '../src/analyzer.js';
import { PLATFORM_LIST, getPlatform } from '../src/platforms.js';
import { HOOKS, STRUCTURES, SAMPLES } from '../src/templates.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (sec) => (sec < 60 ? `${sec} сек` : sec % 60 ? `${Math.floor(sec / 60)} мин ${sec % 60} сек` : `${sec / 60} мин`);

const state = {
  platform: localStorage.getItem('ds.platform') || 'youtube',
  view: 'analyze',
};
const textarea = $('#script');

// ---------- Вкладки площадок
function renderPlatformTabs() {
  $('#platforms').innerHTML = PLATFORM_LIST.map(
    (p) => `<button role="tab" class="platform ${p.id === state.platform ? 'active' : ''}" data-id="${p.id}" aria-selected="${p.id === state.platform}">
      <span>${p.icon}</span>${esc(p.name)}</button>`,
  ).join('');
}

function renderPlatformInfo() {
  const p = getPlatform(state.platform);
  $('#platform-info').innerHTML = `
    <div class="chip">⏱ Хронометраж: <b>${fmt(p.duration[0])} – ${fmt(p.duration[1])}</b></div>
    <div class="chip">🪝 Хук: <b>первые ${fmt(p.hookSeconds)}</b></div>
    <div class="chip">🗣 Темп речи: <b>${p.wpm} слов/мин</b></div>
    <div class="chip">🔁 Новый крючок: <b>каждые ${fmt(p.loopEvery)}</b></div>
    <div class="chip">✂️ Фраза: <b>до ${p.maxSentenceWords} слов</b></div>`;
}

function setPlatform(id) {
  state.platform = id;
  localStorage.setItem('ds.platform', id);
  textarea.value = localStorage.getItem(`ds.text.${id}`) || '';
  renderPlatformTabs();
  renderPlatformInfo();
  renderAll();
}

// ---------- Анализ
function highlight(text, marks) {
  // Берём неперекрывающиеся отметки; длинная фраза — фон, остальное — поверх.
  const priority = { filler: 0, cta: 1, loop: 2, repeat: 3 };
  const inner = marks.filter((m) => m.type !== 'long').sort((a, b) => a.start - b.start || priority[a.type] - priority[b.type]);
  const longs = marks.filter((m) => m.type === 'long');
  const picked = [];
  let lastEnd = -1;
  for (const m of inner) if (m.start >= lastEnd) { picked.push(m); lastEnd = m.end; }

  const isLong = (i) => longs.some((l) => i >= l.start && i < l.end);
  let html = '';
  let i = 0;
  let open = false;
  const pushText = (from, to) => {
    for (let k = from; k < to; k++) {
      const want = isLong(k);
      if (want !== open) { html += want ? '<span class="m-long">' : '</span>'; open = want; }
      html += esc(text[k]);
    }
  };
  for (const m of picked) {
    pushText(i, m.start);
    html += `<mark class="m-${m.type}">${esc(text.slice(m.start, m.end))}</mark>`;
    i = m.end;
  }
  pushText(i, text.length);
  if (open) html += '</span>';
  return html.replace(/\n/g, '<br>');
}

const scoreColor = (v) => (v >= 70 ? 'good' : v >= 50 ? 'mid' : 'bad');

function renderReport(r) {
  if (r.empty) {
    $('#report').innerHTML = `<div class="empty">
      <div class="big">✍️</div>
      <p>Вставь сценарий слева или нажми <b>«Пример»</b>.</p>
      <p class="muted">Оценка подстроится под ${esc(r.platform.name)}: хук, темп, длину и призыв.</p></div>`;
    $('#highlight').innerHTML = '';
    return;
  }
  const b = r.breakdown;
  const meter = (label, v, hint) => `
    <div class="meter"><div class="meter-top"><span>${label}</span><b class="${scoreColor(v)}">${v}</b></div>
    <div class="track"><div class="fill ${scoreColor(v)}" style="width:${v}%"></div></div><small>${hint}</small></div>`;

  $('#report').innerHTML = `
    <div class="score-card ${scoreColor(r.score)}">
      <div class="ring" style="--v:${r.score}"><span>${r.score}</span></div>
      <div><div class="grade">${r.grade}</div><div class="muted">Оценка удержания для ${esc(r.platform.name)}</div></div>
    </div>

    <div class="stats">
      <div><b>${r.duration}</b><span>длительность</span></div>
      <div><b>${r.wordCount}</b><span>слов</span></div>
      <div><b>${r.avgSentence}</b><span>слов во фразе</span></div>
      <div><b>${r.openLoops}/${r.expectedLoops}</b><span>петель</span></div>
    </div>

    ${meter('🪝 Хук', b.hook, `первые ${fmt(r.hook.seconds)} ≈ ${r.hook.budget} слов`)}
    ${meter('⚡ Темп', b.pacing, 'энергия и разнообразие ритма')}
    ${meter('🔍 Ясность', b.clarity, 'длинные фразы, паразиты, повторы')}
    ${meter('🧱 Структура', b.structure, 'петли, призыв, хронометраж')}

    <h3>Кривая удержания</h3>
    <div class="timeline">
      ${r.timeline.map((t) => `<button class="bar ${t.risk}" style="--h:${t.energy}%" data-start="${t.start}" title="${esc(t.from)} — энергия ${t.energy}\n${esc(t.preview)}"><span>${t.from}</span></button>`).join('')}
    </div>
    <p class="muted small">Низкие красные столбики — места, где зрители скорее всего уйдут. Нажми, чтобы перейти к тексту.</p>

    <h3>Что улучшить</h3>
    ${r.suggestions.length ? `<ul class="tips">${r.suggestions.map((s) => `<li class="${s.level}"><b>${esc(s.title)}</b>${esc(s.detail)}</li>`).join('')}</ul>` : '<p>Замечаний нет — сценарий в отличной форме 🔥</p>'}
  `;
  $('#highlight').innerHTML = highlight(textarea.value, r.marks);
}

function renderAnalysis() {
  renderReport(analyze(textarea.value, state.platform));
}

// ---------- Структура / хуки / советы
function renderStructure() {
  const p = getPlatform(state.platform);
  const list = STRUCTURES[p.id] || [];
  $('#view-structure').innerHTML = `<h2>${p.icon} Структуры для ${esc(p.name)}</h2>
    <div class="cards">${list.map((s) => `
      <article class="card"><h3>${esc(s.name)}</h3>
        <ol class="steps">${s.steps.map(([t, d]) => `<li><span class="time">${esc(t)}</span>${esc(d)}</li>`).join('')}</ol>
        <button class="ghost use" data-template="${esc(s.steps.map(([t, d]) => `[${t}] ${d}\n`).join('\n'))}">Вставить как черновик</button>
      </article>`).join('')}</div>`;
}

function renderHooks() {
  const p = getPlatform(state.platform);
  const items = [...(HOOKS[p.id] || []), ...HOOKS.common];
  $('#view-hooks').innerHTML = `<h2>🪝 Формулы хуков для ${esc(p.name)}</h2>
    <p class="muted">Нажми на формулу, чтобы скопировать. Замени [скобки] своим.</p>
    <div class="hooks">${items.map((h) => `<button class="hook" data-copy="${esc(h)}">${esc(h)}</button>`).join('')}</div>`;
}

function renderTips() {
  const p = getPlatform(state.platform);
  $('#view-tips').innerHTML = `<h2>💡 Как удерживать зрителя в ${esc(p.name)}</h2>
    <p class="muted">${esc(p.format)}</p>
    <ul class="tips plain">${p.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
}

function renderAll() {
  renderAnalysis();
  renderStructure();
  renderHooks();
  renderTips();
}

// ---------- События
$('#platforms').addEventListener('click', (e) => {
  const b = e.target.closest('.platform');
  if (b) setPlatform(b.dataset.id);
});

document.querySelector('.views').addEventListener('click', (e) => {
  const b = e.target.closest('.view');
  if (!b) return;
  document.querySelectorAll('.view').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.panel').forEach((x) => x.classList.toggle('active', x.id === `view-${b.dataset.view}`));
});

let timer;
textarea.addEventListener('input', () => {
  localStorage.setItem(`ds.text.${state.platform}`, textarea.value);
  clearTimeout(timer);
  timer = setTimeout(renderAnalysis, 150);
});

$('#sample').addEventListener('click', () => {
  const short = ['shorts', 'tiktok', 'reels', 'ads'].includes(state.platform);
  textarea.value = short ? SAMPLES.tiktok : SAMPLES.youtube;
  textarea.dispatchEvent(new Event('input'));
});
$('#clear').addEventListener('click', () => {
  textarea.value = '';
  textarea.dispatchEvent(new Event('input'));
});

$('#report').addEventListener('click', (e) => {
  const b = e.target.closest('.bar');
  if (!b) return;
  const pos = Number(b.dataset.start);
  textarea.focus();
  textarea.setSelectionRange(pos, pos);
  const lines = textarea.value.slice(0, pos).split('\n').length;
  textarea.scrollTop = Math.max(0, (lines - 3) * 22);
});

document.addEventListener('click', async (e) => {
  const copy = e.target.closest('[data-copy]');
  if (copy) {
    try { await navigator.clipboard.writeText(copy.dataset.copy); } catch { /* нет доступа к буферу */ }
    copy.classList.add('copied');
    setTimeout(() => copy.classList.remove('copied'), 900);
  }
  const use = e.target.closest('[data-template]');
  if (use) {
    textarea.value = use.dataset.template;
    textarea.dispatchEvent(new Event('input'));
    document.querySelector('.view[data-view="analyze"]').click();
    textarea.focus();
  }
});

setPlatform(state.platform);
