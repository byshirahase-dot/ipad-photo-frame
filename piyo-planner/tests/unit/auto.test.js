import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultState, normalizeState, ensureDay, getDay, addTodo, placeBlock, addDayEvent, setDone, evaluateDays,
  autoSchedule, autoStart, piecesOf, placeNext, nextCursor, fmtTime, unplacedMin,
  undoneBlocks, clearUndone, restoreUndone,
} from '../../js/logic.js';

const MON = '2026-12-07';
const SAT = '2026-12-12';
const tpl = (s, name) => s.templates.find((t) => t.name === name);
const lines = (s, k) => getDay(s, k).tasks.slice().sort((a, b) => a.start - b.start).map((b) => `${b.name} ${fmtTime(b.start)}-${fmtTime(b.start + b.duration)}`);

test('defaults: no alternation or split settings; 計算プリント 5分; フォトン is a plain item', () => {
  const s = defaultState();
  assert.equal(s.templates.some((t) => t.cycle || t.split || t.pair), false);
  assert.equal(tpl(s, '計算プリント').duration, 5);
  assert.equal(tpl(s, 'フォトン').duration, 20);
});

test('migration v4 → v5 removes cycle/split/variant and sets 計算プリント to 5', () => {
  const s = normalizeState({ version: 4, settings: {}, weekly: {}, templates: [
    { id: 'a', name: 'フォトン', duration: 45, kind: 'todo', cycle: [{ label: 'x', duration: 45 }, { label: 'y', duration: 60 }] },
    { id: 'b', name: 'ピアノ', duration: 20, kind: 'todo', split: true },
    { id: 'c', name: '計算プリント', duration: 15, kind: 'todo' }],
  days: { [MON]: { init: true, tasks: [], todos: [{ id: 'd', tplId: 'a', variant: 1, split: true, name: 'フォトン（せつめい）', total: 60 }] } } });
  assert.deepEqual(s.templates.map((t) => [t.name, t.duration, 'cycle' in t, 'split' in t]), [['フォトン', 45, false, false], ['ピアノ', 20, false, false], ['計算プリント', 5, false, false]]);
  const td = s.days[MON].todos[0];
  assert.deepEqual(['variant' in td, 'split' in td, td.name, td.total], [false, false, 'フォトン（せつめい）', 60]);
});

test('piecesOf: whole remainder (no fixed split); chunk wins', () => {
  const s = defaultState();
  const day = getDay(s, MON, true);
  const t = addTodo(s, MON, tpl(s, '音読'));
  const cases = [[10, [10]], [20, [20]], [45, [45]], [60, [60]]];
  for (const [total, want] of cases) { t.total = total; assert.deepEqual(piecesOf(day, t), want, `${total}`); }
  t.total = 30; t.chunk = 10;
  assert.deepEqual(piecesOf(day, t), [10, 10, 10]);
});

test('autoStart: weekdays from 6:40, weekends from 9:00, today not before now', () => {
  const s = defaultState();
  assert.equal(autoStart(s, MON), 6 * 60 + 40);
  assert.equal(autoStart(s, SAT), 9 * 60);
  assert.equal(autoStart(s, SAT, 10 * 60 + 2), 10 * 60 + 5);
  assert.equal(autoStart(s, MON, 14 * 60), 14 * 60);
  s.settings.autoFromWeekday = 7 * 60;
  assert.equal(autoStart(s, MON), 7 * 60);
});

test('autoSchedule on Monday afternoon: list order, whole items, cut only to fit the gap before 忍者', () => {
  const s = defaultState();
  ensureDay(s, MON); // 公文 30・音読 10・ピアノ 20
  addTodo(s, MON, { name: 'フォトン しゅくだい', duration: 45, color: '#ccc' });
  placeBlock(s, MON, { name: 'ばんごはん', color: '#fff', start: 18 * 60, duration: 45 });
  const r = autoSchedule(s, MON, 14 * 60 + 30);
  assert.equal(r.left.length, 0);
  assert.deepEqual(lines(s, MON), [
    '公文 15:00-15:30', '音読 15:35-15:45', 'ピアノ 15:50-16:10', 'フォトン しゅくだい 16:15-16:30',
    'フォトン しゅくだい 17:30-18:00', 'ばんごはん 18:00-18:45',
  ]);
});

test('autoSchedule cuts a piece to fit a short gap and puts the rest after the obstacle', () => {
  const s = defaultState();
  addTodo(s, SAT, { name: 'フォトン', duration: 25, color: '#ccc' });
  addDayEvent(s, SAT, { name: 'おでかけ', start: 9 * 60 + 5, end: 12 * 60 });
  autoSchedule(s, SAT);
  assert.deepEqual(lines(s, SAT), ['フォトン 9:00-9:05', 'フォトン 12:00-12:20'], '5 + 20 is fine');
});

test('autoSchedule keeps already-placed blocks and only places the rest', () => {
  const s = defaultState();
  ensureDay(s, MON);
  const kumon = getDay(s, MON).todos[0];
  placeBlock(s, MON, { todoId: kumon.id, name: kumon.name, color: kumon.color, start: 19 * 60, duration: 30 });
  const r = autoSchedule(s, MON);
  assert.equal(r.placed.length, 2, '音読 + ピアノ');
  assert.equal(getDay(s, MON).tasks.find((t) => t.todoId === kumon.id).start, 19 * 60);
});

test('autoSchedule: only when there is truly no time before the close time does something stay in the tray', () => {
  const s = defaultState();
  addDayEvent(s, SAT, { name: 'おでかけ', start: 9 * 60, end: 20 * 60 });
  addTodo(s, SAT, tpl(s, '公文'));
  addTodo(s, SAT, { name: 'フォトン', duration: 60, color: '#ccc' });
  const r = autoSchedule(s, SAT);
  assert.deepEqual(lines(s, SAT), ['公文 20:00-20:30']);
  assert.equal(r.left.length, 1, 'フォトン is left');
});

test('autoSchedule on today starts from now', () => {
  const s = defaultState();
  addTodo(s, SAT, tpl(s, '音読'));
  autoSchedule(s, SAT, 13 * 60 + 12);
  assert.deepEqual(lines(s, SAT), ['音読 13:15-13:25']);
});

test('order mode helpers: placeNext + nextCursor place one after another with a break, and fit gaps', () => {
  const s = defaultState();
  const a = addTodo(s, SAT, tpl(s, '音読'));
  const b = addTodo(s, SAT, tpl(s, '公文'));
  let cur = autoStart(s, SAT);
  const x = placeNext(s, SAT, b, 30, cur);
  cur = nextCursor(s, x);
  const y = placeNext(s, SAT, a, 10, cur);
  assert.deepEqual([x.start, x.duration, y.start], [540, 30, 575]);
  s.settings.closeTime = 594;
  assert.equal(placeNext(s, SAT, a, 30, nextCursor(s, y)), null, 'less than 5 minutes left');
  s.settings.closeTime = 600;
  assert.equal(placeNext(s, SAT, b, 30, nextCursor(s, y)).duration, 10, 'only what fits');
});

test('ならべなおす: clearUndone keeps done blocks and life items, restoreUndone puts everything back', () => {
  const s = defaultState();
  ensureDay(s, MON);
  placeBlock(s, MON, { name: 'おやつ', color: '#fff', start: 15 * 60, duration: 15 });
  autoSchedule(s, MON);
  const day = getDay(s, MON);
  const kumon = day.tasks.filter((t) => t.name === '公文');
  kumon.forEach((b) => setDone(s, MON, b.id, true));
  const before = JSON.stringify(day.tasks.slice().sort((a, b) => a.start - b.start));
  const saved = clearUndone(s, MON);
  assert.equal(saved.length, 2, '音読 + ピアノ');
  assert.deepEqual(day.tasks.map((t) => t.name).sort(), ['おやつ', '公文']);
  assert.equal(undoneBlocks(day).length, 0);
  autoSchedule(s, MON, 18 * 60);
  restoreUndone(s, MON, saved);
  assert.equal(JSON.stringify(day.tasks.slice().sort((a, b) => a.start - b.start)), before);
  assert.equal(s.chick.food, 1, 'food for 公文 is untouched');
});

test('carry-over keeps tplId', () => {
  const s = defaultState();
  s.streak.lastEvaluated = '2026-12-06';
  const ph = addTodo(s, MON, tpl(s, 'フォトン'));
  evaluateDays(s, new Date('2026-12-07T21:00:00+09:00'), []);
  const carried = getDay(s, '2026-12-08').todos.find((t) => t.carriedFrom);
  assert.deepEqual([carried.name, carried.tplId], [ph.name, ph.tplId]);
});

test('autoSchedule on a weekday morning: from 6:40, before school, the rest after school', () => {
  const s = defaultState();
  ensureDay(s, MON);
  addTodo(s, MON, { name: 'フォトン', duration: 45, color: '#ccc' });
  placeBlock(s, MON, { name: 'あさごはん', color: '#fff', start: 7 * 60, duration: 20 });
  autoSchedule(s, MON);
  assert.deepEqual(lines(s, MON), ['公文 6:40-7:00', 'あさごはん 7:00-7:20', '公文 7:20-7:30', '音読 7:35-7:45', 'ピアノ 7:50-8:00', 'ピアノ 15:00-15:10', 'フォトン 15:15-16:00']);
});
