#!/usr/bin/env node
// CLI: node cli/dynscript.js сценарий.txt --platform tiktok [--json]
import { readFileSync } from 'node:fs';
import { analyze } from '../src/analyzer.js';
import { PLATFORM_LIST } from '../src/platforms.js';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const has = (name) => args.includes(`--${name}`);

if (has('help') || has('h')) {
  console.log(`Dynamic Script — анализ удержания сценария

Использование:
  dynscript <файл.txt> [--platform <id>] [--json]
  cat script.txt | dynscript --platform tiktok

Площадки: ${PLATFORM_LIST.map((p) => p.id).join(', ')}`);
  process.exit(0);
}

const platform = flag('platform') || flag('p') || 'youtube';
const file = args.find((a, i) => !a.startsWith('--') && !['--platform', '--p'].includes(args[i - 1]));
let text;
try {
  text = file ? readFileSync(file, 'utf8') : readFileSync(0, 'utf8');
} catch (e) {
  console.error(`Не удалось прочитать ${file || 'stdin'}: ${e.message}`);
  process.exit(1);
}

const r = analyze(text, platform);
if (has('json')) {
  console.log(JSON.stringify({ ...r, marks: undefined }, null, 2));
  process.exit(0);
}

const c = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = c('1'), red = c('31'), yellow = c('33'), green = c('32'), dim = c('2');
const color = (v) => (v >= 70 ? green : v >= 50 ? yellow : red)(String(v));
const bar = (v) => '█'.repeat(Math.round(v / 5)).padEnd(20, '░');

if (r.empty) {
  console.log('Сценарий пустой.');
  process.exit(1);
}

console.log(`\n${bold(`${r.platform.icon}  ${r.platform.name}`)} ${dim(r.platform.format)}`);
console.log(`\n${bold('Оценка удержания:')} ${color(r.score)}/100  ${r.grade}\n`);
console.log(`  Хук        ${bar(r.breakdown.hook)} ${color(r.breakdown.hook)}`);
console.log(`  Темп       ${bar(r.breakdown.pacing)} ${color(r.breakdown.pacing)}`);
console.log(`  Ясность    ${bar(r.breakdown.clarity)} ${color(r.breakdown.clarity)}`);
console.log(`  Структура  ${bar(r.breakdown.structure)} ${color(r.breakdown.structure)}`);
console.log(`\n${dim(`Слов: ${r.wordCount} · ≈${r.duration} · фраз: ${r.sentenceCount} · вопросов: ${r.questions} · петель: ${r.openLoops}/${r.expectedLoops}`)}`);

console.log(`\n${bold('Кривая энергии:')}`);
for (const t of r.timeline) console.log(`  ${t.from.padStart(5)} ${bar(t.energy)} ${color(t.energy)} ${dim(t.preview.slice(0, 40))}`);

if (r.suggestions.length) {
  console.log(`\n${bold('Что улучшить:')}`);
  const icon = { high: red('●'), medium: yellow('●'), low: dim('●') };
  for (const s of r.suggestions) console.log(`  ${icon[s.level]} ${bold(s.title)}: ${s.detail}`);
}
console.log('');
