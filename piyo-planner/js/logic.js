// 純粋なロジック（DOMなし）。node --test で検査できる。
import { growthStage } from './chick.js';

export const SNAP = 5;
export const STORAGE_KEY = 'piyo-planner-v1';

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
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s).trim());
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
const TEMPLATE_NAMES = [
  ['公文', 30], ['フォトン', 20], ['計算プリント', 15], ['新聞スクラップ', 20], ['音読', 10], ['漢字ノート', 15],
  ['算ド', 15], ['漢ド', 15], ['英検アプリ', 15], ['漢字道場', 15], ['オンライン英会話', 25], ['ソロタッチ', 15], ['ピアノ', 20],
];

export function defaultState() {
  const weekly = {};
  for (let w = 0; w < 7; w++) weekly[w] = { schoolEnd: w >= 1 && w <= 5 ? 15 * 60 : null, events: [] };
  weekly[1].events.push({ id: 'ev-ninja', name: '忍者ナイン', start: 16 * 60 + 30, end: 17 * 60 + 30 });
  return {
    version: 1,
    settings: {
      viewStart: 9 * 60, viewEnd: 21 * 60, closeTime: 20 * 60 + 30, schoolStart: 8 * 60,
      milestones: [7, 14, 30, 60, 100], milestoneEvery: 100,
    },
    weekly,
    templates: TEMPLATE_NAMES.map(([name, duration], i) => ({ id: `tp${i + 1}`, name, duration, color: COLORS[i % COLORS.length] })),
    days: {},
    chick: { food: 0, fedCount: 0, crying: false },
    streak: { count: 0, best: 0, lastEvaluated: null },
    items: [],
    stars: 0,
    equipped: { head: null, face: null, neck: null, room: {} },
  };
}

/** 読み込んだデータを最新の形にそろえる（足りない項目は初期値で埋める） */
export function normalizeState(raw) {
  const d = defaultState();
  if (!raw || typeof raw !== 'object') return d;
  const s = { ...d, ...raw };
  s.settings = { ...d.settings, ...(raw.settings || {}) };
  s.weekly = { ...d.weekly, ...(raw.weekly || {}) };
  for (let w = 0; w < 7; w++) s.weekly[w] = { schoolEnd: null, events: [], ...s.weekly[w] };
  s.templates = Array.isArray(raw.templates) ? raw.templates : d.templates;
  s.days = raw.days && typeof raw.days === 'object' ? raw.days : {};
  s.chick = { ...d.chick, ...(raw.chick || {}) };
  s.streak = { ...d.streak, ...(raw.streak || {}) };
  s.items = Array.isArray(raw.items) ? raw.items : [];
  s.equipped = { ...d.equipped, ...(raw.equipped || {}) };
  s.equipped.room = { ...(s.equipped.room || {}) };
  return s;
}

export function validateBackup(obj) {
  return !!(obj && typeof obj === 'object' && obj.version === 1 && Array.isArray(obj.templates) && obj.settings && obj.weekly);
}

// ---------- 1日の予定 ----------
export function getDay(state, k, create = false) {
  let day = state.days[k];
  if (!day && create) day = state.days[k] = { overrides: {}, tasks: [], extras: [] };
  if (day) { day.overrides ||= {}; day.tasks ||= []; day.extras ||= []; }
  return day || { overrides: {}, tasks: [], extras: [] };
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
  const out = [];
  for (const b of base) {
    const o = day.overrides[b.id];
    if (o?.removed) { if (includeRemoved) out.push({ ...b, removed: true }); continue; }
    if (o) out.push({ ...b, start: o.start, end: o.end, overridden: true });
    else out.push(b);
  }
  return out.sort((a, b) => a.start - b.start);
}

const overlaps = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

/** その時間に置けるか（ほかのやること・決まった予定と重ならないか） */
export function canPlace(state, k, start, duration, ignoreTaskId = null) {
  const end = start + duration;
  if (duration < SNAP || start < 0 || end > 1440) return false;
  for (const f of fixedForDay(state, k)) if (overlaps(start, end, f.start, f.end)) return false;
  for (const t of getDay(state, k).tasks) {
    if (t.id === ignoreTaskId) continue;
    if (overlaps(start, end, t.start, t.start + t.duration)) return false;
  }
  return true;
}

/** 決まった予定を、その日だけ別の時間にできるか（やることと重ならないか） */
export function canMoveFixed(state, k, fixedId, start, end) {
  if (!(end > start) || start < 0 || end > 1440) return false;
  for (const t of getDay(state, k).tasks) if (overlaps(start, end, t.start, t.start + t.duration)) return false;
  for (const f of fixedForDay(state, k)) if (f.id !== fixedId && overlaps(start, end, f.start, f.end)) return false;
  return true;
}

export function isLocked(state, k) {
  return !!state.streak.lastEvaluated && k <= state.streak.lastEvaluated;
}

/** 置ける最初のすき間（あたらしいやることを自動で置くとき用） */
export function firstFreeSlot(state, k, duration, from) {
  const s = state.settings;
  for (let t = snap(Math.max(from ?? s.viewStart, s.viewStart)); t + duration <= s.viewEnd; t += SNAP) {
    if (canPlace(state, k, t, duration)) return t;
  }
  return null;
}

// ---------- おわった・ごはん ----------
export function setDone(state, k, taskId, done) {
  const t = getDay(state, k).tasks.find((x) => x.id === taskId);
  if (!t) return null;
  t.done = !!done;
  let food = 0;
  if (done && !t.rewarded) { t.rewarded = true; state.chick.food += 1; food = 1; }
  else if (!done && t.rewarded && state.chick.food > 0) { t.rewarded = false; state.chick.food -= 1; food = -1; }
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
 * @param {string[]} catalog アイテムIDの一覧（もらう順）
 * @returns {Array} events  {type:'advance'|'reset'|'milestone'|'empty', date, ...}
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
    const tasks = day?.tasks || [];
    if (tasks.length === 0) {
      if (day) day.result = 'empty';
    } else if (tasks.every((t) => t.done)) {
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
      events.push({ type: 'reset', date: k, from, left: tasks.filter((t) => !t.done).length });
    }
    state.streak.lastEvaluated = k;
    k = addDays(k, 1);
  }
  return events;
}
