import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultState, normalizeState, ensureDay, getDay, addTodo, placeBlock, addDayEvent, removeTodo, setDone, evaluateDays,
  autoSchedule, autoStart, piecesOf, placeNext, nextCursor, setVariant, nextVariant, fmtTime, unplacedMin,
  undoneBlocks, clearUndone, restoreUndone,
} from '../../js/logic.js';

const MON = '2026-12-07';
const SAT = '2026-12-12';
const tpl = (s, name) => s.templates.find((t) => t.name === name);
const lines = (s, k) => getDay(s, k).tasks.slice().sort((a, b) => a.start - b.start).map((b) => `${b.name} ${fmtTime(b.start)}-${fmtTime(b.start + b.duration)}`);

test('defaults: フォトン alternates しゅくだい45／せつめい60, ピアノ is split', () => {
  const s = defaultState();
  assert.deepEqual(tpl(s, 'フォトン').cycle, [{ label: 'しゅくだい', duration: 45 }, { label: 'せつめい', duration: 60 }]);
  assert.equal(tpl(s, 'ピアノ').split, true);
  assert.equal(s.settings.autoFrom, 540);
});

test('migration v3 → v4 decorates フォトン and ピアノ, keeps other templates', () => {
  const s = normalizeState({ version: 3, settings: {}, weekly: {}, templates: [
    { id: 'a', name: 'フォトン', duration: 20, kind: 'todo' }, { id: 'b', name: 'ピアノ', duration: 30, kind: 'todo' }, { id: 'c', name: '公文', duration: 30, kind: 'todo' }] });
  assert.equal(s.templates[0].duration, 45);
  assert.ok(s.templates[0].cycle);
  assert.equal(s.templates[1].split, true);
  assert.equal(s.templates[2].split, undefined);
  assert.equal(s.templates[2].cycle, undefined);
});

test('フォトン alternates day by day; switching by hand; removed one does not count', () => {
  const s = defaultState();
  const ph = tpl(s, 'フォトン');
  const a = addTodo(s, MON, ph);
  assert.deepEqual([a.name, a.total, a.variant], ['フォトン（しゅくだい）', 45, 0]);
  const b = addTodo(s, '2026-12-08', ph);
  assert.deepEqual([b.name, b.total], ['フォトン（せつめい）', 60]);
  // てで かえる
  assert.equal(setVariant(s, '2026-12-08', b.id, 0), true);
  assert.equal(getDay(s, '2026-12-08').todos[0].name, 'フォトン（しゅくだい）');
  const c = addTodo(s, '2026-12-09', ph);
  assert.equal(c.name, 'フォトン（せつめい）');
  // けした回は かぞえない
  removeTodo(s, '2026-12-09', c.id);
  assert.equal(nextVariant(s, '2026-12-09', ph), 1);
  // おいたあとは かえられない
  placeBlock(s, MON, { todoId: a.id, name: a.name, color: a.color, start: 16 * 60, duration: 45 });
  assert.equal(setVariant(s, MON, a.id, 1), false);
});

test('piecesOf: split todos → 2 pieces (3 if 45+), chunk wins, others stay whole', () => {
  const s = defaultState();
  const day = getDay(s, MON, true);
  const piano = addTodo(s, MON, tpl(s, 'ピアノ'));
  assert.deepEqual(piecesOf(day, piano), [10, 10]);
  piano.total = 45;
  assert.deepEqual(piecesOf(day, piano), [15, 15, 15]);
  piano.total = 30; piano.chunk = 5;
  assert.deepEqual(piecesOf(day, piano), [5, 5, 5, 5, 5, 5]);
  const kumon = addTodo(s, MON, tpl(s, '公文'));
  assert.deepEqual(piecesOf(day, kumon), [30]);
  const small = addTodo(s, MON, { ...tpl(s, 'ピアノ'), duration: 15 });
  assert.deepEqual(piecesOf(day, small), [15], 'short ones are not split');
});

test('autoStart: school day = after school; holiday = autoFrom; today = not before now', () => {
  const s = defaultState();
  assert.equal(autoStart(s, MON), 15 * 60);
  assert.equal(autoStart(s, SAT), 9 * 60);
  assert.equal(autoStart(s, SAT, 10 * 60 + 2), 10 * 60 + 5);
  getDay(s, MON, true).overrides.school = { removed: true };
  assert.equal(autoStart(s, MON), 9 * 60, 'no school that day');
});

test('autoSchedule on Monday: fills free time after school, ピアノ split apart, 忍者 and meals avoided, 5 min breaks', () => {
  const s = defaultState();
  ensureDay(s, MON); // 公文 30・音読 10・ピアノ 20
  placeBlock(s, MON, { name: 'おやつ', color: '#fff', start: 15 * 60 + 40, duration: 15 }); // せいかつ
  const r = autoSchedule(s, MON);
  assert.equal(r.left.length, 0);
  const day = getDay(s, MON);
  const blocks = day.tasks.filter((t) => t.todoId).sort((a, b) => a.start - b.start);
  // どれも 重ならない・下校後・締めより前
  for (const b of blocks) assert.ok(b.start >= 15 * 60 && b.start + b.duration <= s.settings.closeTime);
  for (let i = 1; i < blocks.length; i++) assert.ok(blocks[i].start >= blocks[i - 1].start + blocks[i - 1].duration);
  const piano = blocks.filter((b) => b.name === 'ピアノ');
  assert.equal(piano.length, 2);
  const idx = piano.map((p) => blocks.indexOf(p));
  assert.ok(idx[1] - idx[0] >= 2, 'something in between the ピアノ pieces');
  assert.ok(!blocks.some((b) => b.start < 17 * 60 + 30 && b.start + b.duration > 16 * 60 + 30), 'not during 忍者ナイン');
  assert.ok(!blocks.some((b) => b.start < 15 * 60 + 55 && b.start + b.duration > 15 * 60 + 40), 'not during おやつ');
  assert.ok(day.todos.every((t) => unplacedMin(day, t) === 0));
});

test('autoSchedule keeps already-placed blocks and only places the rest', () => {
  const s = defaultState();
  ensureDay(s, MON);
  const kumon = getDay(s, MON).todos[0];
  placeBlock(s, MON, { todoId: kumon.id, name: kumon.name, color: kumon.color, start: 19 * 60, duration: 30 });
  const r = autoSchedule(s, MON);
  assert.equal(r.placed.length, 3, '音読 + 2 ピアノ');
  assert.equal(getDay(s, MON).tasks.find((t) => t.todoId === kumon.id).start, 19 * 60);
});

test('autoSchedule: what does not fit before the close time stays in the tray', () => {
  const s = defaultState();
  const k = SAT;
  addDayEvent(s, k, { name: 'おでかけ', start: 9 * 60, end: 19 * 60 + 30 });
  addTodo(s, k, tpl(s, '公文'));
  addTodo(s, k, { ...tpl(s, 'フォトン') }, { variant: 1, name: 'フォトン（せつめい）', total: 60 });
  const r = autoSchedule(s, k);
  assert.deepEqual(lines(s, k), ['公文 19:30-20:00']);
  assert.equal(r.left.length, 1);
});

test('autoSchedule on today starts from now', () => {
  const s = defaultState();
  addTodo(s, SAT, tpl(s, '公文'));
  autoSchedule(s, SAT, 13 * 60 + 12);
  assert.deepEqual(lines(s, SAT), ['公文 13:15-13:45']);
});

test('order mode helpers: placeNext + nextCursor place one after another with a break', () => {
  const s = defaultState();
  const a = addTodo(s, SAT, tpl(s, '音読'));
  const b = addTodo(s, SAT, tpl(s, '公文'));
  let cur = autoStart(s, SAT);
  const x = placeNext(s, SAT, b, 30, cur);
  cur = nextCursor(s, x);
  const y = placeNext(s, SAT, a, 10, cur);
  assert.deepEqual([x.start, y.start], [540, 575]);
  s.settings.closeTime = 590;
  assert.equal(placeNext(s, SAT, a, 30, nextCursor(s, y)), null, 'no room before the close time');
});

test('carry-over keeps the フォトン kind, so the next one alternates correctly', () => {
  const s = defaultState();
  s.streak.lastEvaluated = '2026-12-06';
  const ph = addTodo(s, MON, tpl(s, 'フォトン'));
  evaluateDays(s, new Date('2026-12-07T21:00:00+09:00'), []);
  const carried = getDay(s, '2026-12-08').todos.find((t) => t.carriedFrom);
  assert.deepEqual([carried.name, carried.variant, carried.tplId], [ph.name, 0, ph.tplId]);
});

test('ならべなおす: clearUndone keeps done blocks and life items, restoreUndone puts everything back', () => {
  const s = defaultState();
  ensureDay(s, MON);
  placeBlock(s, MON, { name: 'おやつ', color: '#fff', start: 15 * 60, duration: 15 });
  autoSchedule(s, MON);
  const day = getDay(s, MON);
  const kumon = day.tasks.find((t) => t.name === '公文');
  setDone(s, MON, kumon.id, true);
  const before = JSON.stringify(day.tasks.slice().sort((a, b) => a.start - b.start));
  const saved = clearUndone(s, MON);
  assert.equal(saved.length, 3, '音読 + ピアノ×2');
  assert.deepEqual(day.tasks.map((t) => t.name).sort(), ['おやつ', '公文']);
  assert.equal(undoneBlocks(day).length, 0);
  // ならべなおしてから もとに もどす
  autoSchedule(s, MON, 18 * 60);
  restoreUndone(s, MON, saved);
  assert.equal(JSON.stringify(day.tasks.slice().sort((a, b) => a.start - b.start)), before);
  assert.equal(s.chick.food, 1, 'food for 公文 is untouched');
});
