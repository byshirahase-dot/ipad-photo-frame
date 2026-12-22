// いんさつ用の シンプルな よていひょう（紙には これだけが でる）
import { parseKey, fmtTime, WEEK_NAMES, getDay, fixedForDay, unplacedMin, blocksOf } from './logic.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** その日の よていを 時間じゅんに ならべた 行 */
export function printRows(state, key) {
  const day = getDay(state, key);
  const rows = fixedForDay(state, key).map((f) => ({ start: f.start, end: f.end, name: f.name, kind: 'fixed', color: null }));
  for (const t of day.tasks) {
    const life = t.kind === 'life';
    const parts = life ? [] : blocksOf(day, t.todoId).sort((a, b) => a.start - b.start);
    const part = parts.length > 1 ? `（${parts.indexOf(t) + 1}/${parts.length}）` : '';
    rows.push({
      start: t.start, end: t.start + t.duration, name: `${t.icon ? `${t.icon} ` : ''}${t.name}${part}`,
      kind: life ? 'life' : 'todo', done: !!t.done, color: t.color,
    });
  }
  return rows.sort((a, b) => a.start - b.start || a.end - b.end);
}

export function printHtml(state, key) {
  const d = parseKey(key);
  const day = getDay(state, key);
  const rows = printRows(state, key);
  const rest = day.todos.filter((t) => unplacedMin(day, t) > 0);
  const body = rows.length ? rows.map((r) => `<tr class="p-${r.kind}">
      <td class="p-time">${fmtTime(r.start)}〜${fmtTime(r.end)}</td>
      <td class="p-name"${r.color ? ` style="--c:${r.color}"` : ''}>${esc(r.name)}</td>
      <td class="p-check">${r.kind === 'todo' ? (r.done ? '☑' : '☐') : ''}</td></tr>`).join('')
    : '<tr><td colspan="3" class="p-empty">よていは まだ ないよ</td></tr>';
  return `<h1>${d.getMonth() + 1}がつ${d.getDate()}にち（${WEEK_NAMES[d.getDay()]}）の よてい</h1>
    <table class="p-table">${body}</table>
    ${rest.length ? `<div class="p-rest"><b>じかんが まだ きまっていない やること</b>
      <ul>${rest.map((t) => `<li>☐ ${esc(t.name)}（${unplacedMin(day, t)}ふん）</li>`).join('')}</ul></div>` : ''}`;
}

/** 画面には みえない いんさつ用の シートを その日の ないように する */
export function updatePrintSheet(state, key) {
  let el = document.getElementById('print-sheet');
  if (!el) {
    el = document.createElement('div');
    el.id = 'print-sheet';
    document.body.appendChild(el);
  }
  el.dataset.key = key;
  el.innerHTML = printHtml(state, key);
}
