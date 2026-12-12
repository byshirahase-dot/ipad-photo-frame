// 純粋なロジック（DOMなし）。node --test で検査できる。
import { growthStage } from './chick.js';

export const SNAP = 5;
export const STORAGE_KEY = 'piyo-planner-v1';
export const VERSION = 5;

// ---------- 日付・時刻 ----------
const pad = (n) => String(n).padStart(2, '0');
export function dateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(k, n) {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
export function weekday(k) { return parseKey(k).getDay(); }
export function minutesOfDay(d) { return d.getHours() * 60 + d.getMinutes(); }
export function fmtTime(min) { return `${Math.floor(min / 60)}:${pad(min % 60)}`; }
export function parseTime(s) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(s).trim());
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v <= 1440 ? v : null;
}
export const snap = (min) => Math.round(min / SNAP) * SNAP;
export const WEEK_NAMES = ['にち', 'げつ', 'か', 'すい', 'もく', 'きん', 'ど'];

let seq = 0;
export function uid(prefix = 'x') {
  seq = (seq + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

// ---------- 初期データ ----------
export const COLORS = ['#FFB3BA', '#FFD9A8', '#FFF1A8', '#C8F0B0', '#A8E6CF', '#A8D8FF', '#C9C2FF', '#F3C4FB', '#FFCFE0', '#D7E3C0', '#BDE0FE', '#E2CFC4', '#FDE2A7'];
export const LIFE_COLOR = '#FFFFFF';
const TEMPLATE_NAMES = [
  ['公文', 30], ['フォトン しゅくだい', 45], ['計算プリント', 1], ['新聞スクラップ', 20], ['音読', 10], ['漢字ノート', 15],
  ['算ド', 15], ['漢ド', 15], ['英検アプリ', 15], ['漢字道場', 15], ['オンライン英会話', 25], ['ソロタッチ', 15], ['ピアノ', 20],
];
// せいかつ（ごはん・おふろ など）：タイムラインに置くだけ。「おわった」や連続記録には数えない
const LIFE_NAMES = [['lf6', 'あさごはん', 20, '🍳'], ['lf1', 'おひるごはん', 45, '🍙'], ['lf2', 'ばんごはん', 45, '🍚'], ['lf3', 'おふろ', 30, '🛁'], ['lf4', 'いどう', 20, '🚶'], ['lf5', 'おやつ', 15, '🍪']];

// ピアノは わけて やる
function decorateTemplate(t) {
  if (t.name === 'ピアノ' && t.split === undefined) t.split = true;
  return t;
}
const plain = (name) => String(name).replace(/[\s　]/g, '');

export function defaultState() {
  const weekly = {};
  for (let w = 0; w < 7; w++) {
    const school = w >= 1 && w <= 5;
    weekly[w] = { schoolEnd: school ? 15 * 60 : null, events: [], presets: school ? ['tp1', 'tp5', 'tp13'] : [] };
  }
  weekly[1].events.push({ id: 'ev-ninja', name: '忍者ナイン', start: 16 * 60 + 30, end: 17 * 60 + 30 });
  return {
    version: VERSION,
    settings: {
      viewStart: 6 * 60, viewEnd: 21 * 60, closeTime: 20 * 60 + 30, schoolStart: 8 * 60,
      autoFrom: 9 * 60, autoGap: 5,
      milestones: [7, 14, 30, 60, 100], milestoneEvery: 100,
    },
    weekly,
    templates: [
      ...TEMPLATE_NAMES.map(([name, duration], i) => decorateTemplate({ id: `tp${i + 1}`, name, duration, color: COLORS[i % COLORS.length], kind: 'todo' }))
        .flatMap((t) => (t.id === 'tp2' ? [{ ...t, pair: 'tp14' }, { id: 'tp14', name: 'フォトン せつめい', duration: 60, color: t.color, kind: 'todo', pair: 'tp2' }] : [t])),
      ...LIFE_NAMES.map(([id, name, duration, icon]) => ({ id, name, duration, color: LIFE_COLOR, icon, kind: 'life' })),
    ],
    days: {},
    chick: { food: 0, fedCount: 0, crying: false },
    streak: { count: 0, best: 0, lastEvaluated: null },
    items: [],
    stars: 0,
    equipped: { head: null, face: null, neck: null, room: {} },
  };
}

/** 読み込んだデータを最新の形にそろえる（足りない項目は初期値で埋める・古い形式を変換する） */
export function normalizeState(raw) {
  const d = defaultState();
  if (!raw || typeof raw !== 'object') return d;
  const s = { ...d, ...raw };
  s.settings = { ...d.settings, ...(raw.settings || {}) };
  s.weekly = { ...d.weekly, ...(raw.weekly || {}) };
  for (let w = 0; w < 7; w++) s.weekly[w] = { schoolEnd: null, events: [], presets: [], ...s.weekly[w] };
  s.templates = Array.isArray(raw.templates) ? raw.templates : d.templates;
  s.days = raw.days && typeof raw.days === 'object' ? raw.days : {};
  s.chick = { ...d.chick, ...(raw.chick || {}) };
  s.streak = { ...d.streak, ...(raw.streak || {}) };
  s.items = Array.isArray(raw.items) ? raw.items : [];
  s.equipped = { ...d.equipped, ...(raw.equipped || {}) };
  s.equipped.room = { ...(s.equipped.room || {}) };
  const ver = raw.version || 1;
  if (ver < 2) migrateV1(s, d);
  if (ver < 3) migrateV2(s, d);
  if (ver < 4) for (const t of s.templates) if (t.kind !== 'life') decorateTemplate(t);
  if (ver < 5) migrateV4(s);
  s.version = VERSION;
  return s;
}

/** v1 → v2：テンプレートに種類をつけ、せいかつを追加。置いたやることを「きょうやること」に変換 */
function migrateV1(s, d) {
  for (const t of s.templates) t.kind ||= 'todo';
  for (const t of d.templates) if (t.kind === 'life' && !s.templates.some((x) => x.id === t.id)) s.templates.push(t);
  for (let w = 0; w < 7; w++) s.weekly[w].presets = [];
  for (const day of Object.values(s.days)) {
    day.todos ||= [];
    day.init = true;
    for (const t of day.tasks || []) {
      if (t.todoId || t.kind === 'life') continue;
      const todo = { id: uid('d'), name: t.name, color: t.color, total: t.duration, rewarded: !!t.rewarded, kind: 'todo' };
      day.todos.push(todo);
      t.todoId = todo.id;
      t.kind = 'todo';
      delete t.rewarded;
    }
  }
}

/** v2 → v3：あさごはんを追加し、朝も見えるように表示の開始を早める（初期値のままなら） */
function migrateV2(s, d) {
  const life = d.templates.filter((t) => t.kind === 'life');
  life.forEach((t, i) => {
    if (s.templates.some((x) => x.id === t.id)) return;
    const firstLife = s.templates.findIndex((x) => x.kind === 'life');
    if (i === 0 && firstLife >= 0) s.templates.splice(firstLife, 0, t);
    else s.templates.push(t);
  });
  if (s.settings.viewStart === 9 * 60) s.settings.viewStart = 6 * 60;
}

/** v4 → v5：フォトンを「フォトン しゅくだい」「フォトン せつめい」の ペア（1日ごとに入れかわる）に。計算プリントは 1分 */
function migrateV4(s) {
  const find = (names) => s.templates.find((t) => t.kind !== 'life' && names.includes(plain(t.name)));
  let sh = find(['フォトンしゅくだい', 'フォトン宿題']);
  let se = find(['フォトンせつめい', 'フォトン説明']);
  const base = s.templates.find((t) => t.cycle || (t.kind !== 'life' && plain(t.name) === 'フォトン'));
  if (base && !sh && !se) {
    const c = base.cycle || [{ label: 'しゅくだい', duration: 45 }, { label: 'せつめい', duration: 60 }];
    const root = base.name;
    se = { id: uid('tp'), name: `${root} ${c[1].label}`, duration: c[1].duration, color: base.color, kind: 'todo' };
    Object.assign(base, { name: `${root} ${c[0].label}`, duration: c[0].duration });
    sh = base;
    s.templates.splice(s.templates.indexOf(base) + 1, 0, se);
    for (const day of Object.values(s.days)) for (const t of day.todos || []) if (t.tplId === base.id && t.variant === 1) t.tplId = se.id;
  }
  for (const t of s.templates) delete t.cycle;
  for (const day of Object.values(s.days)) for (const t of day.todos || []) delete t.variant;
  if (sh && se && !sh.pair && !se.pair) setPair(s, sh.id, se.id);
  const calc = find(['計算プリント']);
  if (calc) calc.duration = 1;
}

export function validateBackup(obj) {
  return !!(obj && typeof obj === 'object' && obj.version >= 1 && Array.isArray(obj.templates) && obj.settings && obj.weekly);
}

// ---------- 1日の予定 ----------
const emptyDay = () => ({ init: false, overrides: {}, todos: [], tasks: [], extras: [], events: [] });
export function getDay(state, k, create = false) {
  let day = state.days[k];
  if (!day && create) day = state.days[k] = emptyDay();
  if (day) { day.overrides ||= {}; day.tasks ||= []; day.extras ||= []; day.todos ||= []; day.events ||= []; }
  return day || emptyDay();
}

/** その日を初めて開いたとき、曜日の「きょうやること」をいれる */
export function ensureDay(state, k) {
  const day = getDay(state, k, true);
  if (day.init) return day;
  day.init = true;
  if (isLocked(state, k)) return day;
  const added = new Set();
  for (const id of state.weekly[weekday(k)]?.presets || []) {
    const tp = state.templates.find((t) => t.id === id && t.kind !== 'life');
    if (!tp || added.has(tp.id)) continue;
    const pick = pairNext(state, k, tp); // ペアは まえの回と ちがうほう
    added.add(tp.id); added.add(pick.id);
    addTodo(state, k, pick, { preset: true });
  }
  return day;
}

export function addTodo(state, k, tpl, extra = {}) {
  const todo = { id: uid('d'), name: tpl.name, color: tpl.color, total: tpl.duration, rewarded: false, kind: 'todo' };
  if (tpl.id && state.templates.some((t) => t.id === tpl.id)) todo.tplId = tpl.id;
  if (tpl.split) todo.split = true;
  Object.assign(todo, extra);
  getDay(state, k, true).todos.push(todo);
  return todo;
}

// ---------- 1日ごとに 入れかわる ペア（フォトン しゅくだい ⇄ フォトン せつめい） ----------
export const partnerOf = (state, tpl) => (tpl?.pair ? state.templates.find((t) => t.id === tpl.pair && t.kind !== 'life') || null : null);
/** ペアを つくる（まえの あいては はずす） */
export function setPair(state, aId, bId) {
  if (aId === bId) return false;
  const a = state.templates.find((t) => t.id === aId), b = state.templates.find((t) => t.id === bId);
  if (!a || !b) return false;
  unpair(state, aId); unpair(state, bId);
  a.pair = b.id; b.pair = a.id;
  return true;
}
export function unpair(state, id) {
  const a = state.templates.find((t) => t.id === id);
  const b = partnerOf(state, a);
  if (a) delete a.pair;
  if (b) delete b.pair;
}
/** ペアの どちらを いれるか：その日までに いちばん さいごに いれたほうの はんたい（はじめては tpl） */
export function pairNext(state, k, tpl) {
  const p = partnerOf(state, tpl);
  if (!p) return tpl;
  const keys = Object.keys(state.days).filter((x) => x <= k).sort();
  for (let i = keys.length - 1; i >= 0; i--) {
    const same = (state.days[keys[i]].todos || []).filter((t) => t.tplId === tpl.id || t.tplId === p.id);
    if (same.length) return same[same.length - 1].tplId === tpl.id ? p : tpl;
  }
  return tpl;
}
/** やることを ペアの あいてに かえる（まだ おいていない ときだけ） */
export function swapPair(state, k, todoId) {
  const day = getDay(state, k);
  const todo = day.todos.find((t) => t.id === todoId);
  const p = partnerOf(state, state.templates.find((t) => t.id === todo?.tplId));
  if (!todo || !p || blocksOf(day, todoId).length) return false;
  Object.assign(todo, { tplId: p.id, name: p.name, total: p.duration, color: p.color });
  return true;
}

export function removeTodo(state, k, todoId) {
  const day = getDay(state, k, true);
  const todo = day.todos.find((t) => t.id === todoId);
  if (todo?.rewarded && state.chick.food > 0) state.chick.food -= 1;
  day.todos = day.todos.filter((t) => t.id !== todoId);
  day.tasks = day.tasks.filter((t) => t.todoId !== todoId);
}

export const blocksOf = (day, todoId) => day.tasks.filter((t) => t.todoId === todoId);
export const placedMin = (day, todo) => blocksOf(day, todo.id).reduce((a, t) => a + t.duration, 0);
export const doneMin = (day, todo) => blocksOf(day, todo.id).filter((t) => t.done).reduce((a, t) => a + t.duration, 0);
export const unplacedMin = (day, todo) => Math.max(0, todo.total - placedMin(day, todo));
export const isTodoComplete = (day, todo) => doneMin(day, todo) >= todo.total && todo.total > 0;

/** やることの状態をそろえる：のばしたら合計も増やす／ぜんぶ終わったらごはん1つ */
export function syncTodo(state, k, todoId) {
  const day = getDay(state, k);
  const todo = day.todos.find((t) => t.id === todoId);
  if (!todo) return 0;
  const placed = placedMin(day, todo);
  if (placed > todo.total) todo.total = placed;
  const complete = isTodoComplete(day, todo);
  if (complete && !todo.rewarded) { todo.rewarded = true; state.chick.food += 1; return 1; }
  if (!complete && todo.rewarded && state.chick.food > 0) { todo.rewarded = false; state.chick.food -= 1; return -1; }
  return 0;
}

/** タイムラインにブロックを置く（todoId があれば「やること」、なければ「せいかつ」） */
export function placeBlock(state, k, { todoId = null, name, color, icon, start, duration }) {
  const day = getDay(state, k, true);
  const block = { id: uid('t'), todoId, kind: todoId ? 'todo' : 'life', name, color, start, duration, done: false };
  if (icon) block.icon = icon;
  day.tasks.push(block);
  if (todoId) syncTodo(state, k, todoId);
  return block;
}

export function removeBlock(state, k, blockId) {
  const day = getDay(state, k, true);
  const b = day.tasks.find((t) => t.id === blockId);
  day.tasks = day.tasks.filter((t) => t.id !== blockId);
  if (b?.todoId) syncTodo(state, k, b.todoId);
  return b;
}

/** その日だけの よてい（はいしゃ など） */
export function addDayEvent(state, k, { name, start, end }) {
  const ev = { id: uid('de'), name, start, end };
  getDay(state, k, true).events.push(ev);
  return ev;
}
export function removeDayEvent(state, k, id) {
  const day = getDay(state, k, true);
  day.events = day.events.filter((e) => e.id !== id);
}

/**
 * ブロックの時間を変える（ゆびで のばす・ちぢめる）。
 * おわった ブロックを ちぢめたら「はやく おわった」として やることの合計も へらす。
 * まだの ブロックを ちぢめたら、のこりは「きょうやること」に もどる。のばすと合計が ふえる。
 */
export function resizeBlock(state, k, blockId, start, duration) {
  const day = getDay(state, k);
  const b = day.tasks.find((t) => t.id === blockId);
  if (!b) return 0;
  const old = b.duration;
  b.start = start;
  b.duration = duration;
  if (!b.todoId) return 0;
  const todo = day.todos.find((t) => t.id === b.todoId);
  if (todo && b.done && duration < old) todo.total = Math.max(SNAP, todo.total - (old - duration));
  return syncTodo(state, k, b.todoId);
}

/** 「いま おわった！」：おわりを いまの時間に そろえて おわったにする */
export function finishNow(state, k, blockId, nowMin) {
  const day = getDay(state, k);
  const b = day.tasks.find((t) => t.id === blockId);
  if (!b || !b.todoId) return null;
  b.done = true;
  const end = snap(nowMin);
  let food = 0;
  if (end > b.start && end !== b.start + b.duration && canPlace(state, k, b.start, end - b.start, b.id)) {
    food = resizeBlock(state, k, b.id, b.start, end - b.start);
  } else food = syncTodo(state, k, b.todoId);
  return { task: b, food };
}

/** ブロックを はんぶんに：のこりは「きょうやること」にもどる */
export function halveBlock(state, k, blockId) {
  const b = getDay(state, k).tasks.find((t) => t.id === blockId);
  if (!b || b.duration < 2 * SNAP) return false;
  b.duration = Math.max(SNAP, snap(b.duration / 2));
  if (b.todoId) syncTodo(state, k, b.todoId);
  return true;
}

/** その日の決まった予定（曜日のデフォルト＋その日の上書き） */
export function fixedForDay(state, k, { includeRemoved = false } = {}) {
  const w = state.weekly[weekday(k)] || { schoolEnd: null, events: [] };
  const day = getDay(state, k);
  const base = [];
  if (w.schoolEnd != null) {
    base.push({ id: 'school', name: 'がっこう', start: state.settings.schoolStart, end: w.schoolEnd, kind: 'school' });
  }
  for (const e of w.events) base.push({ id: e.id, name: e.name, start: e.start, end: e.end, kind: 'event' });
  const out = day.events.map((e) => ({ ...e, kind: 'event', dayOnly: true }));
  for (const b of base) {
    const o = day.overrides[b.id];
    if (o?.removed) { if (includeRemoved) out.push({ ...b, removed: true }); continue; }
    if (o) out.push({ ...b, start: o.start, end: o.end, overridden: true });
    else out.push(b);
  }
  return out.sort((a, b) => a.start - b.start);
}

const overlaps = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

/** その時間に置けるか（ほかのブロック・決まった予定と重ならないか） */
export function canPlace(state, k, start, duration, ignoreTaskId = null) {
  const end = start + duration;
  if (duration < 1 || start < 0 || end > 1440) return false;
  for (const f of fixedForDay(state, k)) if (overlaps(start, end, f.start, f.end)) return false;
  for (const t of getDay(state, k).tasks) {
    if (t.id === ignoreTaskId) continue;
    if (overlaps(start, end, t.start, t.start + t.duration)) return false;
  }
  return true;
}

/** 置ける範囲の中か（重なっていても よい） */
export function inBounds(state, start, duration) {
  return duration >= 1 && start >= 0 && start + duration <= 1440;
}

/** その日に 重なっている ところの一覧 [{start, end, names:[a,b], ids:[a,b]}]（はやい順） */
export function findOverlaps(state, k) {
  const items = [
    ...fixedForDay(state, k).map((f) => ({ id: `f:${f.id}`, name: f.name, start: f.start, end: f.end })),
    ...getDay(state, k).tasks.map((t) => ({ id: t.id, name: t.name, start: t.start, end: t.start + t.duration })),
  ];
  const out = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (overlaps(a.start, a.end, b.start, b.end)) {
        out.push({ start: Math.max(a.start, b.start), end: Math.min(a.end, b.end), names: [a.name, b.name], ids: [a.id, b.id] });
      }
    }
  }
  return out.sort((x, y) => x.start - y.start);
}

/** 重なるブロックを よこに ならべるための 列わり：id → {col, cols} */
export function layoutColumns(blocks) {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = {};
  let group = [], groupEnd = -1;
  const flush = () => {
    const colEnds = [];
    for (const b of group) {
      let c = colEnds.findIndex((e) => e <= b.start);
      if (c < 0) { c = colEnds.length; colEnds.push(b.end); } else colEnds[c] = b.end;
      out[b.id] = { col: c, cols: 0 };
    }
    for (const b of group) out[b.id].cols = colEnds.length;
    group = [];
  };
  for (const b of sorted) {
    if (group.length && b.start >= groupEnd) flush();
    group.push(b);
    groupEnd = Math.max(groupEnd, b.end);
  }
  if (group.length) flush();
  return out;
}

/** 決まった予定を、その日だけ別の時間にできるか（ブロックと重ならないか） */
export function canMoveFixed(state, k, fixedId, start, end) {
  if (!(end > start) || start < 0 || end > 1440) return false;
  for (const t of getDay(state, k).tasks) if (overlaps(start, end, t.start, t.start + t.duration)) return false;
  for (const f of fixedForDay(state, k)) if (f.id !== fixedId && overlaps(start, end, f.start, f.end)) return false;
  return true;
}

export function isLocked(state, k) {
  return !!state.streak.lastEvaluated && k <= state.streak.lastEvaluated;
}

/** 置ける最初のすき間 */
export function firstFreeSlot(state, k, duration, from) {
  const s = state.settings;
  for (let t = snap(Math.max(from ?? s.viewStart, s.viewStart)); t + duration <= s.viewEnd; t += SNAP) {
    if (canPlace(state, k, t, duration)) return t;
  }
  return null;
}

// ---------- おわった・ごはん ----------
/** ブロックの「おわった」を切りかえる。food はごはんの増減（やることが ぜんぶ終わったときに +1） */
export function setDone(state, k, taskId, done) {
  const t = getDay(state, k).tasks.find((x) => x.id === taskId);
  if (!t || !t.todoId) return null;
  t.done = !!done;
  const food = syncTodo(state, k, t.todoId);
  return { task: t, food };
}

export function feed(state) {
  if (state.chick.food <= 0) return null;
  const before = growthStage(state.chick.fedCount);
  state.chick.food -= 1;
  state.chick.fedCount += 1;
  const wasCrying = state.chick.crying;
  state.chick.crying = false;
  const after = growthStage(state.chick.fedCount);
  return { grew: after > before, stage: after, wasCrying };
}

// ---------- マイルストーン ----------
export function isMilestone(settings, n) {
  if (n <= 0) return false;
  const list = [...settings.milestones].sort((a, b) => a - b);
  if (list.includes(n)) return true;
  const last = list[list.length - 1] ?? 0;
  const every = settings.milestoneEvery;
  return every > 0 && n > last && (n - last) % every === 0;
}
export function nextMilestone(settings, n) {
  for (let i = n + 1; i < n + 100000; i++) if (isMilestone(settings, i)) return i;
  return null;
}
export function prevMilestone(settings, n) {
  for (let i = n; i > 0; i--) if (isMilestone(settings, i)) return i;
  return 0;
}

// ---------- 1日の終わりの判定 ----------
/**
 * 締め時刻を過ぎた日を、まだ判定していない日から順にまとめて判定する。
 * アプリを開かなかった日もここでさかのぼって判定される。
 * 終わらなかった分（のこりの時間）は、次の日の「きょうやること」に送る。
 * @param {string[]} catalog アイテムIDの一覧（もらう順）
 * @returns {Array} events  {type:'advance'|'reset'|'milestone', date, ...}
 */
export function evaluateDays(state, now, catalog = []) {
  const events = [];
  const today = dateKey(now);
  const target = minutesOfDay(now) >= state.settings.closeTime ? today : addDays(today, -1);
  if (!state.streak.lastEvaluated) state.streak.lastEvaluated = addDays(today, -1);
  let k = addDays(state.streak.lastEvaluated, 1);
  let guard = 0;
  while (k <= target && guard++ < 20000) {
    const day = state.days[k];
    const todos = day?.todos || [];
    if (todos.length === 0) {
      if (day) day.result = 'empty';
    } else if (todos.every((t) => isTodoComplete(day, t))) {
      day.result = 'complete';
      state.streak.count += 1;
      state.streak.best = Math.max(state.streak.best, state.streak.count);
      events.push({ type: 'advance', date: k, count: state.streak.count });
      if (isMilestone(state.settings, state.streak.count)) {
        const owned = new Set(state.items.map((i) => i.itemId));
        const itemId = catalog.find((id) => !owned.has(id)) || null;
        if (itemId) state.items.push({ itemId, date: k, milestone: state.streak.count });
        else state.stars = (state.stars || 0) + 1;
        events.push({ type: 'milestone', date: k, count: state.streak.count, itemId });
      }
    } else {
      day.result = 'failed';
      const from = state.streak.count;
      state.streak.count = 0;
      state.chick.crying = true;
      const left = todos.filter((t) => !isTodoComplete(day, t));
      const next = addDays(k, 1);
      for (const t of left) {
        const rest = Math.max(SNAP, snap(t.total - doneMin(day, t)));
        const keep = Object.fromEntries(['tplId', 'split', 'chunk'].filter((f) => t[f] !== undefined).map((f) => [f, t[f]]));
        addTodo(state, next, { name: t.name, color: t.color, duration: rest }, { ...keep, carriedFrom: t.carriedFrom || k });
      }
      events.push({ type: 'reset', date: k, from, left: left.length });
    }
    state.streak.lastEvaluated = k;
    k = addDays(k, 1);
  }
  return events;
}

// ---------- おまかせで ならべる ----------
/** ならべはじめる時刻：きょうは いま から／がっこうの日は げこう から／おやすみの日は autoFrom から */
export function autoStart(state, k, nowMin = null) {
  const s = state.settings;
  const school = fixedForDay(state, k).find((f) => f.kind === 'school');
  let t = school ? school.end : (s.autoFrom ?? 9 * 60);
  if (nowMin != null) t = Math.max(t, Math.ceil(nowMin / SNAP) * SNAP);
  return Math.max(t, s.viewStart);
}
/** のこりの時間を いくつに わけるか（chunk が あれば その長さ／わけて やる なら 2〜3こ） */
export function piecesOf(day, todo) {
  const rem = unplacedMin(day, todo);
  if (rem <= 0) return [];
  let size = rem;
  if (todo.chunk && todo.chunk < rem) size = todo.chunk;
  else if (todo.split && rem >= 20) size = Math.max(SNAP, Math.ceil(rem / (rem >= 45 ? 3 : 2) / SNAP) * SNAP);
  const out = [];
  for (let left = rem; left > 0; left -= size) out.push(Math.min(size, left));
  return out;
}
/** from〜until の あいだで、あいている いちばん はやい 時刻 */
export function findSlot(state, k, duration, from, until) {
  for (let t = Math.ceil(from / SNAP) * SNAP; t + duration <= until; t += SNAP) if (canPlace(state, k, t, duration)) return t;
  return null;
}
/** ひとつ おく：cursor 以降の あいている ところへ。おけたら ブロック、だめなら null */
export function placeNext(state, k, todo, duration, cursor) {
  const t = findSlot(state, k, duration, cursor, state.settings.closeTime);
  if (t == null) return null;
  return placeBlock(state, k, { todoId: todo.id, name: todo.name, color: todo.color, start: t, duration });
}
/** つぎに おく 時刻のめやす（さいごに おいた ブロックの おわり＋やすみ） */
export const nextCursor = (state, block) => block.start + block.duration + (state.settings.autoGap ?? 5);

/** おまかせ：のこっている やることを じゅんばんに あいている時間へ。わけるものは あいだを あける */
export function autoSchedule(state, k, nowMin = null) {
  const day = getDay(state, k);
  const queue = day.todos.map((t, i) => ({ t, i, pieces: piecesOf(day, t) })).filter((x) => x.pieces.length);
  const order = [];
  let last = null;
  while (queue.some((q) => q.pieces.length)) {
    const ready = queue.filter((q) => q.pieces.length);
    const pick = ready.filter((q) => q !== last).sort((a, b) => b.pieces.length - a.pieces.length || a.i - b.i)[0] || ready[0];
    order.push({ t: pick.t, duration: pick.pieces.shift() });
    last = pick;
  }
  let cursor = autoStart(state, k, nowMin);
  const placed = [];
  for (const o of order) {
    const b = placeNext(state, k, o.t, o.duration, cursor);
    if (!b) continue;
    placed.push(b.id);
    cursor = nextCursor(state, b);
  }
  const left = day.todos.filter((t) => unplacedMin(day, t) > 0).map((t) => t.id);
  return { placed, left };
}

// ---------- ならべなおす ----------
/** まだ おわっていない やることの ブロック（ならべなおす たいしょう） */
export const undoneBlocks = (day) => day.tasks.filter((t) => t.todoId && !t.done);
/** まだの ブロックを いったん はずす。もとに もどす ための コピーを かえす */
export function clearUndone(state, k) {
  const day = getDay(state, k);
  const saved = undoneBlocks(day).map((b) => ({ ...b }));
  day.tasks = day.tasks.filter((t) => !(t.todoId && !t.done));
  return saved;
}
/** clearUndone の まえに もどす（あとから おいた まだの ブロックは はずす） */
export function restoreUndone(state, k, saved) {
  const day = getDay(state, k);
  day.tasks = day.tasks.filter((t) => !(t.todoId && !t.done)).concat(saved.map((b) => ({ ...b })));
  for (const id of new Set(saved.map((b) => b.todoId))) syncTodo(state, k, id);
}
