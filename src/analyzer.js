// Анализатор удержания сценария. Без зависимостей: работает и в браузере, и в Node.
import { getPlatform } from './platforms.js';

const L = '\\p{L}';

// Слова-паразиты и «вода».
const FILLERS = [
  'как бы', 'в общем', 'в принципе', 'короче', 'типа', 'на самом деле', 'собственно',
  'так сказать', 'ну вот', 'вот это вот', 'значит', 'в целом', 'как говорится', 'по сути',
  'basically', 'actually', 'literally', 'kind of', 'sort of', 'you know', 'i mean',
];

// Плохие начала: зритель уходит, пока автор здоровается.
const WEAK_OPENERS = [
  'всем привет', 'привет', 'здравствуйте', 'добрый день', 'добрый вечер', 'с вами',
  'меня зовут', 'в этом видео', 'сегодня мы', 'сегодня я', 'хочу рассказать', 'давайте поговорим',
  'hello', 'hi guys', 'hey guys', 'welcome back', 'in this video', 'today we', 'my name is',
];

// Слова, создающие интригу и любопытство.
const INTRIGUE = [
  'секрет', 'ошибк', 'никто', 'никогда', 'почему', 'правд', 'шок', 'запрещ', 'скрыва',
  'не знал', 'неправильно', 'перестань', 'хватит', 'стоп', 'внимание', 'единствен', 'странн',
  'опасн', 'бесплатн', 'деньг', 'миллион', 'за 5 минут', 'за минуту', 'лайфхак', 'топ',
  'secret', 'mistake', 'nobody', 'never', 'why', 'truth', 'stop', 'wrong', 'only', 'free', 'hack',
];

// Открытые петли: обещание, которое держит зрителя до конца.
const OPEN_LOOPS = [
  'но об этом', 'в конце', 'дальше', 'досмотри', 'чуть позже', 'сейчас покажу', 'и вот тут',
  'но сначала', 'но это не всё', 'самое интересное', 'самое главное', 'запомни', 'а теперь',
  'и тут', 'оказалось', 'но есть одно', 'спойлер', 'часть 2', 'вторая часть',
  'stay until', 'at the end', 'later in', 'but first', 'but wait', 'here\'s the thing', 'turns out',
];

// Призывы к действию.
const CTA = [
  'подпиш', 'лайк', 'коммент', 'напиши', 'сохрани', 'отправь', 'поделись', 'ссылк', 'промокод',
  'переходи', 'жми', 'нажми', 'колокольч', 'директ', 'смотри следующ', 'переходи по',
  'subscribe', 'like', 'comment', 'save', 'share', 'link in', 'follow', 'click',
];

const DIRECT = /(?<![\p{L}])(ты|тебе|тебя|тобой|твой|твоя|твои|твоё|вы|вам|вас|ваш|ваша|ваши|you|your|you're)(?![\p{L}])/iu;

const STOP = new Set(('это этот эта эти того тому тоже чтобы когда если потом только очень можно нужно было были будет будут есть ' +
  'свой своя свои себя который которая которые которых такой такая такие тогда здесь там теперь просто всего всех ' +
  'более менее даже уже ещё еще после перед через между этого этой этих этом that this with have from they them there ' +
  'their what which would could should about into just your will been were than then').split(' '));

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function phraseRegex(list, { prefix = false } = {}) {
  // prefix=true: ищем начало слова (корень), иначе — целую фразу.
  const body = list.map(escapeRe).join('|');
  return new RegExp(`(?<![${L}])(?:${body})${prefix ? '' : `(?![${L}])`}`, 'giu');
}

const RE_FILLER = phraseRegex(FILLERS);
const RE_INTRIGUE = phraseRegex(INTRIGUE, { prefix: true });
const RE_LOOP = phraseRegex(OPEN_LOOPS, { prefix: true });
const RE_CTA = phraseRegex(CTA, { prefix: true });
const RE_WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

const count = (re, text) => (text.match(re) || []).length;
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const round = (v) => Math.round(v);

export function splitSentences(text) {
  const out = [];
  const re = /[^.!?…\n]+[.!?…]*["»”)]*/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const t = raw.trim();
    if (!t || !/[\p{L}\p{N}]/u.test(t)) continue;
    const start = m.index + lead;
    out.push({ text: t, start, end: start + t.length, words: t.match(RE_WORD) || [] });
  }
  return out;
}

function findAll(re, text, type) {
  const res = [];
  for (const m of text.matchAll(re)) res.push({ type, start: m.index, end: m.index + m[0].length, text: m[0] });
  return res;
}

function findRepeats(text) {
  // Одно и то же слово (по корню) чаще одного раза в окне 12 слов.
  const words = [...text.matchAll(RE_WORD)].map((m) => ({ w: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
  const marks = [];
  const lastSeen = new Map();
  words.forEach((item, i) => {
    if (item.w.length < 5 || STOP.has(item.w) || /^\d+$/.test(item.w)) return;
    const stem = item.w.slice(0, Math.max(4, Math.min(6, item.w.length - 2)));
    const prev = lastSeen.get(stem);
    if (prev !== undefined && i - prev <= 12) {
      marks.push({ type: 'repeat', start: item.start, end: item.end, text: text.slice(item.start, item.end) });
    }
    lastSeen.set(stem, i);
  });
  return marks;
}

function sentenceEnergy(s, p) {
  const n = s.words.length;
  let e = 50;
  if (n <= p.maxSentenceWords * 0.5) e += 12;
  else if (n <= p.maxSentenceWords) e += 4;
  else if (n > p.maxSentenceWords * 1.5) e -= 28;
  else e -= 14;
  if (/\?/.test(s.text)) e += 14;
  if (/!/.test(s.text)) e += 6;
  if (/\d/.test(s.text)) e += 8;
  if (DIRECT.test(s.text)) e += 8;
  e += 12 * Math.min(1, count(RE_LOOP, s.text));
  e += 8 * Math.min(1, count(RE_INTRIGUE, s.text));
  e -= 10 * count(RE_FILLER, s.text);
  return clamp(e);
}

function analyzeHook(sentences, p) {
  const budget = Math.max(6, Math.round((p.wpm / 60) * p.hookSeconds));
  const hook = [];
  let words = 0;
  for (const s of sentences) {
    if (words >= budget) break;
    hook.push(s);
    words += s.words.length;
  }
  const text = hook.map((s) => s.text).join(' ');
  const lower = text.toLowerCase();
  const first = sentences[0];
  const notes = [];
  let score = 45;

  const weak = WEAK_OPENERS.find((w) => lower.startsWith(w));
  if (weak) { score -= 30; notes.push(`Начало «${weak}…» — зритель уходит, пока ты здороваешься. Начни с сути.`); }
  if (/\?/.test(text)) score += 15; else notes.push('Добавь в хук вопрос, на который зритель захочет узнать ответ.');
  if (/\d/.test(text)) score += 10;
  if (DIRECT.test(text)) score += 10; else notes.push('Обратись к зрителю напрямую («ты», «вы») — так хук бьёт лично.');
  if (count(RE_INTRIGUE, text)) score += 15; else notes.push('В хуке нет интриги: ошибки, секрета, запрета или неожиданного факта.');
  if (count(RE_LOOP, text)) score += 8;
  if (first) {
    const n = first.words.length;
    if (n <= Math.min(12, p.maxSentenceWords)) score += 10;
    else if (n > p.maxSentenceWords) { score -= 15; notes.push(`Первая фраза слишком длинная (${n} слов). Сократи до ${Math.min(12, p.maxSentenceWords)}.`); }
  }
  return { score: clamp(round(score)), text, budget, seconds: p.hookSeconds, notes };
}

function stdev(arr) {
  if (arr.length < 2) return 0;
  const m = arr.reduce((a, b) => a + b, 0) / arr.length;
  return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length);
}

const fmtTime = (sec) => {
  sec = Math.round(sec);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

/**
 * Главная функция: анализ сценария под выбранную площадку.
 * @param {string} text  — текст сценария
 * @param {string} platformId — youtube | shorts | tiktok | reels | podcast | ads
 */
export function analyze(text, platformId = 'youtube') {
  const p = getPlatform(platformId);
  text = String(text || '');
  const sentences = splitSentences(text);
  const allWords = text.match(RE_WORD) || [];
  const wordCount = allWords.length;
  const durationSec = (wordCount / p.wpm) * 60;

  if (!wordCount) {
    return { platform: p, empty: true, score: 0, wordCount: 0, sentences: [], marks: [], suggestions: [], timeline: [] };
  }

  // --- Отметки в тексте
  const fillers = findAll(RE_FILLER, text, 'filler');
  const loops = findAll(RE_LOOP, text, 'loop');
  const ctas = findAll(RE_CTA, text, 'cta');
  const repeats = findRepeats(text);
  const longSentences = sentences.filter((s) => s.words.length > p.maxSentenceWords);
  const marks = [
    ...longSentences.map((s) => ({ type: 'long', start: s.start, end: s.end, text: s.text })),
    ...fillers, ...repeats, ...loops, ...ctas,
  ];

  // --- Энергия по времени (кривая удержания)
  const energies = sentences.map((s) => sentenceEnergy(s, p));
  const segCount = Math.min(12, sentences.length);
  const timeline = [];
  let wordsSoFar = 0;
  for (let i = 0; i < segCount; i++) {
    const a = Math.floor((i * sentences.length) / segCount);
    const b = Math.floor(((i + 1) * sentences.length) / segCount);
    const seg = energies.slice(a, b);
    const segWords = sentences.slice(a, b).reduce((acc, s) => acc + s.words.length, 0);
    const energy = round(seg.reduce((x, y) => x + y, 0) / seg.length);
    timeline.push({
      index: i,
      from: fmtTime((wordsSoFar / p.wpm) * 60),
      energy,
      risk: energy < 45 ? 'high' : energy < 55 ? 'medium' : 'low',
      preview: sentences[a].text.slice(0, 80),
      start: sentences[a].start,
    });
    wordsSoFar += segWords;
  }

  // --- Подсчёты
  const hook = analyzeHook(sentences, p);
  const lens = sentences.map((s) => s.words.length);
  const avgLen = wordCount / Math.max(1, sentences.length);
  const rhythm = stdev(lens);
  const questions = sentences.filter((s) => /\?/.test(s.text)).length;
  const directCount = count(new RegExp(DIRECT.source, 'giu'), text);
  const fillerDensity = (fillers.length / wordCount) * 100;
  const avgEnergy = energies.reduce((a, b) => a + b, 0) / energies.length;
  const expectedLoops = Math.max(1, Math.floor(durationSec / p.loopEvery));
  const tailStart = sentences[Math.max(0, sentences.length - Math.max(2, Math.ceil(sentences.length * 0.2)))].start;
  const ctaAtEnd = ctas.some((c) => c.start >= tailStart);

  // --- Баллы
  const pacing = clamp(round(avgEnergy + (rhythm >= 3 ? 8 : rhythm >= 1.5 ? 3 : -8)));
  const clarity = clamp(round(100 - (longSentences.length / sentences.length) * 120 - Math.min(40, fillerDensity * 8) - Math.min(30, (repeats.length / wordCount) * 400)));
  let structure = 40;
  structure += Math.min(30, (loops.length / expectedLoops) * 30);
  structure += p.needsCta ? (ctaAtEnd ? 20 : ctas.length ? 10 : 0) : 20;
  const [dMin, dMax] = p.duration;
  if (durationSec >= dMin * 0.7 && durationSec <= dMax * 1.15) structure += 10;
  structure = clamp(round(structure));
  const score = clamp(round(hook.score * 0.35 + pacing * 0.25 + clarity * 0.2 + structure * 0.2));

  // --- Советы
  const suggestions = [];
  const add = (level, title, detail) => suggestions.push({ level, title, detail });
  hook.notes.forEach((n) => add(hook.score < 50 ? 'high' : 'medium', 'Хук', n));
  if (durationSec > dMax * 1.15) add('high', 'Хронометраж', `≈${fmtTime(durationSec)} — длинно для ${p.name} (лучше ${fmtTime(dMin)}–${fmtTime(dMax)}). Вырежи всё, что не двигает историю.`);
  else if (durationSec < dMin * 0.7) add('medium', 'Хронометраж', `≈${fmtTime(durationSec)} — коротковато для ${p.name} (обычно ${fmtTime(dMin)}–${fmtTime(dMax)}).`);
  if (longSentences.length) add(longSentences.length / sentences.length > 0.25 ? 'high' : 'medium', 'Длинные фразы', `${longSentences.length} фраз(ы) длиннее ${p.maxSentenceWords} слов. Разбей их — на слух такие фразы теряются.`);
  if (fillers.length) add(fillerDensity > 2 ? 'high' : 'low', 'Слова-паразиты', `Найдено ${fillers.length}: ${[...new Set(fillers.map((f) => f.text.toLowerCase()))].slice(0, 6).join(', ')}. Удали — темп вырастет.`);
  if (repeats.length > 2) add('low', 'Повторы', `${repeats.length} повтор(а/ов) слов рядом. Замени синонимами или убери.`);
  if (loops.length < expectedLoops) add(durationSec > 60 ? 'high' : 'medium', 'Открытые петли', `Нужно примерно ${expectedLoops}, а найдено ${loops.length}. Добавляй каждые ~${p.loopEvery < 60 ? p.loopEvery + ' сек' : Math.round(p.loopEvery / 6) / 10 + ' мин'}: «но самое интересное дальше», «и тут оказалось…».`);
  if (rhythm < 2 && sentences.length > 4) add('medium', 'Монотонный ритм', 'Фразы одной длины звучат усыпляюще. Чередуй короткие удары и фразы подлиннее.');
  if (!questions && sentences.length > 3) add('medium', 'Вопросы', 'В тексте нет вопросов. Вопрос зрителю включает его внимание.');
  if (directCount / wordCount < 0.01 && wordCount > 30) add('low', 'Обращение к зрителю', 'Мало «ты/вы». Говори со зрителем, а не о теме.');
  if (p.needsCta && !ctaAtEnd) add('medium', 'Призыв к действию', `В конце нет призыва. Для ${p.name}: ${p.id === 'reels' ? '«сохрани / отправь другу»' : p.id === 'tiktok' ? '«напиши в комментах…»' : p.id === 'ads' ? '«переходи по ссылке, промокод…»' : '«подпишись и смотри следующее видео»'}.`);
  const dips = timeline.filter((t) => t.risk === 'high');
  if (dips.length) add('high', 'Провалы удержания', `Энергия падает на отрезках: ${dips.map((d) => d.from).join(', ')}. Здесь зрители уйдут — добавь поворот, вопрос или факт.`);
  const order = { high: 0, medium: 1, low: 2 };
  suggestions.sort((a, b) => order[a.level] - order[b.level]);

  return {
    platform: p,
    empty: false,
    score,
    grade: score >= 80 ? 'Огонь 🔥' : score >= 65 ? 'Хорошо 👍' : score >= 45 ? 'Можно лучше 🛠️' : 'Зритель уйдёт 😴',
    breakdown: { hook: hook.score, pacing, clarity, structure },
    hook,
    wordCount,
    sentenceCount: sentences.length,
    duration: fmtTime(durationSec),
    durationSec: round(durationSec),
    avgSentence: Math.round(avgLen * 10) / 10,
    questions,
    openLoops: loops.length,
    expectedLoops,
    fillers: fillers.length,
    repeats: repeats.length,
    longSentences: longSentences.length,
    cta: ctas.length,
    timeline,
    marks,
    suggestions,
  };
}
