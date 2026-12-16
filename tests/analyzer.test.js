import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, splitSentences } from '../src/analyzer.js';
import { PLATFORM_LIST } from '../src/platforms.js';
import { SAMPLES, STRUCTURES, HOOKS } from '../src/templates.js';

test('пустой текст', () => {
  const r = analyze('', 'tiktok');
  assert.equal(r.empty, true);
  assert.equal(r.score, 0);
});

test('разбивка на фразы сохраняет позиции', () => {
  const text = 'Привет! Как дела?\nВсё хорошо.';
  const s = splitSentences(text);
  assert.equal(s.length, 3);
  for (const x of s) assert.equal(text.slice(x.start, x.end), x.text);
});

test('сильный хук получает больше баллов, чем «всем привет»', () => {
  const weak = analyze('Всем привет, с вами мой канал. Сегодня поговорим о блоге.', 'tiktok');
  const strong = analyze('Почему ты теряешь 80% зрителей за 3 секунды? Это главная ошибка.', 'tiktok');
  assert.ok(strong.breakdown.hook > weak.breakdown.hook + 30);
});

test('находит слова-паразиты, петли и призыв', () => {
  const r = analyze('Короче, это важно. Но самое интересное дальше. Подпишись на канал!', 'youtube');
  const types = new Set(r.marks.map((m) => m.type));
  assert.ok(types.has('filler'));
  assert.ok(types.has('loop'));
  assert.ok(types.has('cta'));
});

test('хронометраж зависит от площадки', () => {
  const text = 'слово '.repeat(400);
  const yt = analyze(text, 'youtube');
  const tt = analyze(text, 'tiktok');
  assert.ok(yt.durationSec > tt.durationSec);
  assert.ok(tt.suggestions.some((s) => s.title === 'Хронометраж'));
});

test('все площадки работают и имеют шаблоны', () => {
  for (const p of PLATFORM_LIST) {
    const r = analyze(SAMPLES.tiktok, p.id);
    assert.ok(r.score >= 0 && r.score <= 100, p.id);
    assert.ok(r.timeline.length > 0, p.id);
    assert.ok(STRUCTURES[p.id]?.length, `структуры для ${p.id}`);
    assert.ok(HOOKS[p.id]?.length, `хуки для ${p.id}`);
  }
});

test('хороший пример лучше плохого', () => {
  assert.ok(analyze(SAMPLES.tiktok, 'tiktok').score > analyze(SAMPLES.youtube, 'tiktok').score);
});
