// メイン画面：きょうやること＋こうほ＋タイムライン＋ひよこ
import {
  dateKey, addDays, parseKey, fmtTime, parseTime, snap, WEEK_NAMES, uid, COLORS, LIFE_COLOR, SNAP,
  getDay, ensureDay, fixedForDay, canPlace, canMoveFixed, findOverlaps, layoutColumns, isLocked, firstFreeSlot, setDone, minutesOfDay,
  addTodo, removeTodo, placeBlock, removeBlock, halveBlock, syncTodo, unplacedMin, doneMin, isTodoComplete, blocksOf,
  resizeBlock, finishNow, addDayEvent, removeDayEvent,
  autoSchedule, autoStart, piecesOf, placeNext, nextCursor, setVariant, nextVariant, undoneBlocks, clearUndone, restoreUndone,
} from './logic.js';
import { renderPanel, flyFood } from './panel.js';

export const PPM = 3; // 1分あたりのピクセル
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const label = (k) => { const d = parseKey(k); return `${d.getMonth() + 1}/${d.getDate()}(${WEEK_NAMES[d.getDay()]})`; };
const hourLabel = (h) => (h === 12 ? 'ひる12じ' : h < 12 ? `${h}じ` : `${h - 12}じ`);
const range = (a, b) => `${fmtTime(a)}〜${fmtTime(b)}`;
const isLife = (x) => x.kind === 'life';

export function currentKey(ctx) {
  const today = dateKey(new Date());
  return ctx.ui.dayOffset ? addDays(today, 1) : today;
}

/** トレイから1回ひっぱったときに置く長さ */
const pieceOf = (day, todo) => Math.min(todo.chunk || Infinity, unplacedMin(day, todo));

export function renderPlan(root, ctx) {
  const st = ctx.state;
  const s = st.settings;
  const today = dateKey(new Date());
  const key = currentKey(ctx);
  const locked = isLocked(st, key);
  const wasInit = !!st.days[key]?.init;
  const day = locked ? getDay(st, key) : ensureDay(st, key);
  if (!locked && !wasInit) ctx.save();
  const canCheck = key <= today;
  const oldWrap = root.querySelector('.timeline-wrap');
  const keepScroll = oldWrap && oldWrap.dataset.key === key ? oldWrap.scrollTop : null;

  const fixedAll = fixedForDay(st, key, { includeRemoved: true });
  const removed = fixedAll.filter((f) => f.removed);
  const fixed = fixedAll.filter((f) => !f.removed);
  const height = (s.viewEnd - s.viewStart) * PPM;
  const y = (min) => (min - s.viewStart) * PPM;

  // きょうやること（トレイ）
  // まだ おいていない ものを うえに（つぎに、おいたけど まだ おわっていない もの → できた もの）
  const trayRank = (t) => (isTodoComplete(day, t) ? 2 : unplacedMin(day, t) > 0 ? 0 : 1);
  const trayOrder = day.todos.map((t, i) => [t, i]).sort((a, b) => trayRank(a[0]) - trayRank(b[0]) || a[1] - b[1]).map(([t]) => t);
  const trayHtml = trayOrder.map((t) => {
    const un = unplacedMin(day, t);
    const done = isTodoComplete(day, t);
    const pct = Math.round((doneMin(day, t) / t.total) * 100);
    const can = !locked && un > 0;
    const meta = done ? 'できた！' : un > 0
      ? `のこり ${un}ふん${t.chunk && t.chunk < un ? `（${t.chunk}ふんずつ）` : ''}`
      : 'ぜんぶ おいたよ';
    return `<div class="todo ${done ? 'complete' : ''} ${un > 0 ? 'has-rest' : 'all-placed'} ${can ? 'draggable' : ''}" data-todo="${t.id}" style="--c:${t.color}">
      <div class="todo-top"><span class="todo-name">${esc(t.name)}</span>${done ? '<span class="todo-ok">✓</span>' : ''}${locked ? '' : '<button class="todo-x" aria-label="はずす">✕</button>'}</div>
      ${t.carriedFrom ? '<span class="badge">まえの日の のこり</span>' : ''}
      <div class="todo-meta">${meta}</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
    </div>`;
  }).join('');

  const chip = (t, src) => `<button class="chip ${isLife(t) ? 'life' : ''}" data-src="${src}" style="--c:${t.color}">
      <span class="chip-name">${t.icon ? `<span class="ico">${t.icon}</span>` : ''}${esc(t.name)}</span><span class="chip-min">${t.cycle ? `${esc(t.cycle[nextVariant(st, key, t)].label)} ` : ''}${tplDur(st, key, t)}ふん</span></button>`;
  const studyChips = st.templates.filter((t) => !isLife(t)).map((t) => chip(t, `tp:${t.id}`)).join('');
  const lifeChips = [...st.templates.filter(isLife).map((t) => chip(t, `tp:${t.id}`)), ...day.extras.map((t) => chip(t, `ex:${t.id}`))].join('');

  let ticks = '';
  for (let m = Math.ceil(s.viewStart / 15) * 15; m <= s.viewEnd; m += 15) {
    const hour = m % 60 === 0;
    ticks += `<div class="tick ${hour ? 'hour' : m % 30 === 0 ? 'half' : ''}" style="top:${y(m)}px">${hour ? `<span>${hourLabel(m / 60)}</span>` : ''}</div>`;
  }

  const overlapsNow = findOverlaps(st, key);
  const clashIds = new Set(overlapsNow.flatMap((o) => o.ids));
  const cols = layoutColumns([
    ...fixed.map((f) => ({ id: `f:${f.id}`, start: f.start, end: f.end })),
    ...day.tasks.map((t) => ({ id: t.id, start: t.start, end: t.start + t.duration })),
  ]);
  const colStyle = (id) => {
    const c = cols[id];
    if (!c || c.cols < 2) return '';
    return `left:calc(${(100 * c.col) / c.cols}% + ${c.col ? 2 : 0}px);right:auto;width:calc(${100 / c.cols}% - 2px);`;
  };
  const fixedHtml = fixed.map((f) => {
    const a = Math.max(f.start, s.viewStart), b = Math.min(f.end, s.viewEnd);
    if (b <= a) return '';
    return `<div class="block fixed kind-${f.kind} ${f.overridden ? 'overridden' : ''} ${f.dayOnly ? 'dayonly' : ''} ${clashIds.has(`f:${f.id}`) ? 'clash' : ''}" data-fixed="${f.id}" style="top:${y(a)}px;height:${(b - a) * PPM}px;${colStyle(`f:${f.id}`)}">
      <span class="time">${f.kind === 'school' ? `${fmtTime(f.end)} げこう` : range(f.start, f.end)}</span><span class="name">${esc(f.name)}</span>${f.overridden || f.dayOnly ? '<span class="tag">この日だけ</span>' : ''}</div>`;
  }).join('');

  const taskHtml = day.tasks.map((t) => {
    const life = isLife(t);
    const parts = life ? [] : blocksOf(day, t.todoId);
    const partLabel = parts.length > 1 ? `<span class="part">${parts.sort((a, b) => a.start - b.start).indexOf(t) + 1}/${parts.length}</span>` : '';
    return `<div class="block task ${life ? 'life' : ''} ${t.done ? 'done' : ''} ${t.duration <= 10 ? 'short' : ''} ${clashIds.has(t.id) ? 'clash' : ''}" data-id="${t.id}"
      style="top:${y(t.start)}px;height:${t.duration * PPM}px;--c:${t.color};${colStyle(t.id)}">
      <div class="block-main"><span class="time">${range(t.start, t.start + t.duration)}</span><span class="name">${t.icon ? `${t.icon} ` : ''}${esc(t.name)}</span>${partLabel}</div>
      ${canCheck && !life ? `<button class="check" aria-label="おわった">${t.done ? '✓' : ''}</button>` : ''}
      ${locked ? '' : `${t.duration > 10 ? '<div class="grip grip-top" aria-label="はじまりを かえる"><i></i></div>' : ''}<div class="grip grip-bottom" aria-label="おわりを かえる"><i></i></div>`}
    </div>`;
  }).join('');

  const nowMin = minutesOfDay(new Date());
  const nowLine = key === today && nowMin >= s.viewStart && nowMin <= s.viewEnd
    ? `<div class="now-line" style="top:${y(nowMin)}px"><span>いま</span></div>` : '';

  const doneCount = day.todos.filter((t) => isTodoComplete(day, t)).length;
  const status = locked
    ? `<div class="day-status locked">この日は おしまい ${day.result === 'complete' ? '🎉 ぜんぶ できた！' : ''}</div>`
    : day.todos.length ? `<div class="day-status">できた <b>${doneCount}</b> / ${day.todos.length}</div>` : '<div class="day-status">きょうやることを えらんでね</div>';

  root.innerHTML = `<section class="plan">
    <div class="daybar">
      <div class="seg">
        <button class="seg-btn ${ctx.ui.dayOffset ? '' : 'on'}" data-day="0">きょう <small>${label(today)}</small></button>
        <button class="seg-btn ${ctx.ui.dayOffset ? 'on' : ''}" data-day="1">あした <small>${label(addDays(today, 1))}</small></button>
      </div>
      ${status}
      ${locked ? '' : '<button class="btn add-event-btn">📅 よていを いれる <small>（おでかけ など）</small></button>'}
      ${removed.length && !locked ? `<div class="removed">けした よてい：${removed.map((f) => `<button class="mini" data-restore="${f.id}">${esc(f.name)} ↩︎</button>`).join('')}</div>` : ''}
    </div>
    <div class="plan-grid">
      <div class="left">
        <section class="today-panel">
          <h2>${key === today ? 'きょう' : 'あした'} やること</h2>
          ${locked ? '' : day.todos.some((t) => unplacedMin(day, t) > 0) ? `<div class="auto-btns">
            <button class="btn auto-btn">✨おまかせで<br>ならべる</button>
            <button class="btn order-btn">👆じゅんばん<br>を きめる</button></div>`
            : undoneBlocks(day).length ? '<div class="auto-btns one"><button class="btn redo-btn">🔄 ならべなおす</button></div>' : ''}
          <div class="tray">${trayHtml || `<p class="tray-empty">${locked ? 'なにも なかったよ' : 'したの こうほを タップするか、ここに ひっぱってね'}</p>`}</div>
          <div class="drop-hint">ここに おくと やることに なるよ</div>
          ${locked ? '' : '<p class="tray-help">こうほを タップで いれる・✕で はずす</p>'}
        </section>
        <aside class="palette">
          <div class="tray-trash">ここに もどすと やることから はずせるよ</div>
          ${locked ? '<p class="hint">この日は もう かえられないよ</p>' : '<p class="hint">ひっぱって うえの「やること」か じかんに おいてね</p>'}
          <h3>せいかつ</h3>
          <div class="chips">${lifeChips}</div>
          <h3>こうほ</h3>
          <div class="chips">${studyChips}</div>
          ${locked ? '' : '<button class="btn add-btn">＋ あたらしく つくる</button>'}
        </aside>
        <div class="trash">ここに もどすと はずせるよ</div>
      </div>
      <div class="timeline-wrap" data-key="${key}">
        <div class="timeline ${locked ? 'locked' : ''}" style="height:${height}px">${ticks}${fixedHtml}${taskHtml}${nowLine}</div>
      </div>
      <aside class="chick-panel"></aside>
    </div>
  </section>`;

  renderPanel(root.querySelector('.chick-panel'), ctx, key);

  const wrap = root.querySelector('.timeline-wrap');
  if (keepScroll != null) wrap.scrollTop = keepScroll;
  else {
    const school = fixed.find((f) => f.kind === 'school');
    let target = school ? school.end - 30 : s.viewStart;
    if (key === today) target = Math.max(target, nowMin - 45);
    wrap.scrollTop = Math.max(0, y(target));
  }

  root.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
    ctx.ui.dayOffset = Number(b.dataset.day);
    ctx.render();
  }));
  root.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', () => {
    const d = getDay(st, key, true);
    const saved = d.overrides[b.dataset.restore];
    delete d.overrides[b.dataset.restore];
    ctx.save(); ctx.render();
  }));
  root.querySelector('.add-btn')?.addEventListener('click', () => addNewDialog(ctx, key));
  root.querySelector('.add-event-btn')?.addEventListener('click', () => dayEventDialog(ctx, key));
  root.querySelector('.auto-btn')?.addEventListener('click', () => autoDialog(ctx, key));
  root.querySelector('.order-btn')?.addEventListener('click', () => orderDialog(ctx, key));
  root.querySelector('.redo-btn')?.addEventListener('click', () => redoDialog(ctx, key));
  root.querySelectorAll('.todo-x').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const todo = day.todos.find((t) => t.id === b.closest('.todo').dataset.todo);
    removeTodo(st, key, todo.id);
    ctx.save(); ctx.render();
    ctx.toast(`「${todo.name}」を やることから はずしたよ`);
  }));
  root.querySelectorAll('.check').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const id = b.closest('.task').dataset.id;
    const t = day.tasks.find((x) => x.id === id);
    const r = setDone(st, key, id, !t.done);
    ctx.save();
    if (r?.food > 0) flyFood(b, '+1 ごはん');
    ctx.render();
  }));

  setupDrag(root, ctx, key, locked);
}

// ---------- ドラッグ（指・マウス共通の Pointer Events） ----------
function setupDrag(root, ctx, key, locked) {
  const st = ctx.state;
  const s = st.settings;
  const day = getDay(st, key);
  const wrap = root.querySelector('.timeline-wrap');
  const tl = root.querySelector('.timeline');
  const left = root.querySelector('.left');
  const todayPanel = root.querySelector('.today-panel');
  let drag = null;

  // こうほ／せいかつ
  root.querySelector('.palette').addEventListener('pointerdown', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip || locked || drag) return;
    const item = findSource(st, day, chip.dataset.src);
    if (!item) return;
    const onTap = () => (isLife(item) ? quickPlace(ctx, key, { item }) : addToTray(ctx, key, item));
    const dur = tplDur(st, key, item);
    begin(e, { mode: 'new', from: 'cand', item, duration: dur, el: chip, grabX: 30, grabY: Math.min(22, (dur * PPM) / 2), onTap });
  });

  // きょうやること
  todayPanel.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.todo');
    if (!el || drag || e.target.closest('.todo-x')) return;
    const todo = day.todos.find((t) => t.id === el.dataset.todo);
    const onTap = () => todoDialog(ctx, key, todo);
    if (locked || unplacedMin(day, todo) <= 0) { begin(e, { mode: 'tap', el, onTap }, true); return; }
    const duration = pieceOf(day, todo);
    begin(e, { mode: 'new', from: 'tray', todo, item: todo, duration, el, grabX: 30, grabY: Math.min(22, (duration * PPM) / 2), onTap });
  });

  tl.addEventListener('pointerdown', (e) => {
    if (drag || e.target.closest('.check')) return;
    const fixedEl = e.target.closest('.fixed');
    if (fixedEl) {
      begin(e, { mode: 'tap', el: fixedEl, onTap: () => fixedDialog(ctx, key, fixedEl.dataset.fixed) }, true);
      return;
    }
    const blk = e.target.closest('.task');
    if (!blk) return;
    const task = day.tasks.find((t) => t.id === blk.dataset.id);
    const onTap = () => taskDialog(ctx, key, task);
    if (locked) { begin(e, { mode: 'tap', el: blk, onTap }, true); return; }
    const r = blk.getBoundingClientRect();
    if (e.target.closest('.grip-top')) begin(e, { mode: 'resize-top', task, el: blk, duration: task.duration, onTap });
    else if (e.target.closest('.grip')) begin(e, { mode: 'resize', task, el: blk, duration: task.duration, onTap });
    else begin(e, { mode: 'move', task, item: task, el: blk, duration: task.duration, grabX: e.clientX - r.left, grabY: e.clientY - r.top, onTap });
  });

  function begin(e, spec, tapOnly = false) {
    drag = { ...spec, pid: e.pointerId, x0: e.clientX, y0: e.clientY, cx: e.clientX, cy: e.clientY, active: false, tapOnly };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function activate() {
    drag.active = true;
    document.body.classList.add('dragging-active');
    if (!drag.mode.startsWith('resize')) {
      const g = document.createElement('div');
      g.className = `ghost ${isLife(drag.item) ? 'life' : ''}`;
      g.style.cssText = `--c:${drag.item.color};height:${drag.duration * PPM}px`;
      g.innerHTML = `<span class="name">${drag.item.icon || ''}${esc(drag.item.name)}</span><span class="gmin">${drag.duration}ふん</span>`;
      document.body.appendChild(g);
      drag.ghost = g;
    }
    if (drag.mode !== 'new') drag.el.classList.add('lifting');
    if (drag.mode === 'move') left.classList.add('show-trash');
    if (drag.from === 'tray') root.querySelector('.palette').classList.add('show-tray-trash');
    if (drag.from === 'cand' && !isLife(drag.item)) todayPanel.classList.add('can-drop');
    const p = document.createElement('div');
    p.className = 'preview';
    p.innerHTML = '<span class="pv-time"></span>';
    tl.appendChild(p);
    drag.preview = p;
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.cx = e.clientX; drag.cy = e.clientY;
    if (!drag.active) {
      if (Math.hypot(drag.cx - drag.x0, drag.cy - drag.y0) < 8) return;
      if (drag.tapOnly) { cleanup(); return; }
      activate();
    }
    e.preventDefault();
    update();
    autoScroll();
  }

  function update() {
    const wr = wrap.getBoundingClientRect();
    const tr = tl.getBoundingClientRect();
    const p = drag.preview;
    drag.over = drag.cx >= wr.left && drag.cx <= wr.right && drag.cy >= wr.top && drag.cy <= wr.bottom;
    if (drag.mode === 'resize') {
      const t = drag.task;
      const endMin = s.viewStart + (drag.cy - tr.top) / PPM;
      const dur = Math.max(SNAP, Math.min(snap(endMin - t.start), s.viewEnd - t.start));
      drag.newDuration = dur;
      drag.valid = true;
      drag.clash = !canPlace(st, key, t.start, dur, t.id);
      place(p, t.start, dur, !drag.clash);
      return;
    }
    if (drag.mode === 'resize-top') {
      const t = drag.task;
      const end = t.start + t.duration;
      const st0 = Math.max(s.viewStart, Math.min(snap(s.viewStart + (drag.cy - tr.top) / PPM), end - SNAP));
      drag.newStart = st0;
      drag.newDuration = end - st0;
      drag.valid = true;
      drag.clash = !canPlace(st, key, st0, end - st0, t.id);
      place(p, st0, end - st0, !drag.clash);
      return;
    }
    drag.ghost.style.transform = `translate(${drag.cx - drag.grabX}px, ${drag.cy - drag.grabY}px)`;
    const under = document.elementFromPoint(drag.cx, drag.cy);
    const overLeft = !!under && left.contains(under);
    drag.overTray = overLeft && todayPanel.contains(under);
    drag.overPalette = overLeft && root.querySelector('.palette').contains(under);
    root.querySelector('.palette').classList.toggle('tray-trash-hot', drag.from === 'tray' && drag.overPalette);
    drag.overLeft = overLeft;
    left.classList.toggle('trash-hot', drag.mode === 'move' && overLeft);
    todayPanel.classList.toggle('drop-hot', drag.from === 'cand' && !isLife(drag.item) && drag.overTray);
    if (!drag.over) { p.style.display = 'none'; drag.ghost.classList.remove('over'); return; }
    let start = snap(s.viewStart + (drag.cy - tr.top - drag.grabY) / PPM);
    start = Math.max(s.viewStart, Math.min(start, s.viewEnd - drag.duration));
    drag.start = start;
    drag.valid = true;
    drag.clash = !canPlace(st, key, start, drag.duration, drag.task?.id);
    drag.ghost.classList.add('over');
    place(p, start, drag.duration, !drag.clash);
  }

  function place(p, start, dur, ok) {
    p.style.display = '';
    p.style.top = `${(start - s.viewStart) * PPM}px`;
    p.style.height = `${dur * PPM}px`;
    p.classList.toggle('warn', !ok);
    p.classList.toggle('ok', ok);
    p.querySelector('.pv-time').textContent = range(start, start + dur);
  }

  function autoScroll() {
    if (drag.scrolling) return;
    const step = () => {
      if (!drag || !drag.active) return;
      const wr = wrap.getBoundingClientRect();
      const inX = drag.cx >= wr.left - 40 && drag.cx <= wr.right + 40;
      let v = 0;
      if (inX && drag.cy < wr.top + 60) v = -Math.min(18, (wr.top + 60 - drag.cy) / 3);
      else if (inX && drag.cy > wr.bottom - 60) v = Math.min(18, (drag.cy - (wr.bottom - 60)) / 3);
      if (!v) { drag.scrolling = false; return; }
      drag.scrolling = true;
      wrap.scrollTop += v;
      update();
      requestAnimationFrame(step);
    };
    step();
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    cleanup();
    if (!d.active) { d.onTap?.(); return; }
    const clash = () => {};
    const warn = () => ctx.toast('かさなって いるよ！ だいじょうぶ？');
    if (d.mode === 'resize' || d.mode === 'resize-top') {
      const ns = d.mode === 'resize-top' ? d.newStart : d.task.start;
      if (d.valid && (d.newDuration !== d.task.duration || ns !== d.task.start)) {
        const longer = d.newDuration > d.task.duration;
        resizeBlock(st, key, d.task.id, ns, d.newDuration);
        ctx.save();
        if (d.task.todoId) ctx.toast(longer ? `${d.newDuration}ふんに のばしたよ` : d.task.done ? `はやく おわったね！ ${d.newDuration}ふんに したよ` : `${d.newDuration}ふんに したよ。のこりは「やること」に もどったよ`);
        if (d.clash) warn();
      } else if (!d.valid) ctx.toast('ほかの よていと かさなるよ');
    } else if (d.mode === 'new') {
      if (d.over && d.valid) {
        if (d.from === 'tray') {
          placeBlock(st, key, { todoId: d.todo.id, name: d.todo.name, color: d.todo.color, start: d.start, duration: d.duration });
        } else if (isLife(d.item)) {
          placeBlock(st, key, { name: d.item.name, color: d.item.color, icon: d.item.icon, start: d.start, duration: d.duration });
        } else {
          const todo = addTodo(st, key, d.item);
          placeBlock(st, key, { todoId: todo.id, name: todo.name, color: todo.color, start: d.start, duration: d.duration });
        }
        ctx.save();
        ctx.toast(`${fmtTime(d.start)}に「${d.item.name}」を おいたよ`);
        if (d.clash) warn();
      } else if (d.over) clash();
      else if (d.from === 'cand' && !isLife(d.item) && d.overTray) addToTray(ctx, key, d.item, false);
      else if (d.from === 'tray' && d.overPalette) {
        removeTodo(st, key, d.todo.id);
        ctx.save();
        ctx.toast(`「${d.todo.name}」を やることから はずしたよ`);
      }
    } else if (d.mode === 'move') {
      if (d.over && d.valid) { d.task.start = d.start; ctx.save(); if (d.clash) warn(); }
      else if (d.over) clash();
      else if (d.overLeft) {
        removeBlock(st, key, d.task.id);
        ctx.save();
        ctx.toast(d.task.todoId ? `「${d.task.name}」を じかんから はずしたよ` : `「${d.task.name}」を はずしたよ`);
      }
    }
    ctx.render();
  }

  function onCancel(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const wasActive = drag.active;
    cleanup();
    if (wasActive) ctx.render();
  }

  function cleanup() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    document.body.classList.remove('dragging-active');
    if (drag) {
      drag.ghost?.remove();
      drag.preview?.remove();
      drag.el?.classList.remove('lifting');
      left.classList.remove('show-trash', 'trash-hot');
      todayPanel.classList.remove('can-drop', 'drop-hot');
      root.querySelector('.palette').classList.remove('show-tray-trash', 'tray-trash-hot');
    }
    drag = null;
  }
}

function findSource(st, day, src) {
  const [kind, id] = src.split(':');
  return (kind === 'tp' ? st.templates : day.extras).find((t) => t.id === id);
}

function addToTray(ctx, key, item, render = true) {
  addTodo(ctx.state, key, item);
  ctx.save();
  if (render) ctx.render();
  ctx.toast(`「${item.name}」を やることに いれたよ`);
}

/** あいている いちばん早い時間に置く */
function quickPlace(ctx, key, { item, todo }) {
  const st = ctx.state;
  const today = dateKey(new Date());
  const school = fixedForDay(st, key).find((f) => f.kind === 'school');
  let from = school ? school.end : st.settings.viewStart;
  if (key === today) from = Math.max(from, snap(minutesOfDay(new Date()) + 2));
  const duration = todo ? pieceOf(getDay(st, key), todo) : item.duration;
  const start = firstFreeSlot(st, key, duration, from);
  if (start == null) { ctx.toast('あいている じかんが ないよ'); return; }
  if (todo) placeBlock(st, key, { todoId: todo.id, name: todo.name, color: todo.color, start, duration });
  else placeBlock(st, key, { name: item.name, color: item.color, icon: item.icon, start, duration });
  ctx.save();
  ctx.render();
  ctx.toast(`${fmtTime(start)}に「${(todo || item).name}」を おいたよ`);
}

// ---------- ダイアログ ----------
function todoDialog(ctx, key, todo) {
  const st = ctx.state;
  const day = getDay(st, key);
  const locked = isLocked(st, key);
  const un = unplacedMin(day, todo);
  const parts = blocksOf(day, todo.id).sort((a, b) => a.start - b.start);
  const choices = [...new Set([5, 10, 15, 20, 30].filter((m) => m < un).concat(un >= 10 ? [snap(un / 2)] : []))].sort((a, b) => a - b);
  const html = `<h3 class="dlg-title" style="--c:${todo.color}">${esc(todo.name)}</h3>
    <p class="dlg-time">ぜんぶで ${todo.total}ふん${un > 0 ? `・のこり ${un}ふん` : ''}</p>
    ${todo.carriedFrom ? '<p class="dlg-hint">まえの日に おわらなかった ぶんだよ</p>' : ''}
    ${parts.length ? `<p class="dlg-hint">${parts.map((p) => `${range(p.start, p.start + p.duration)}${p.done ? '✓' : ''}`).join('　')}</p>` : ''}
    ${!locked && un > 0 ? `<div class="field">いっかいに おく じかん（わけて おけるよ）
      <div class="dur-pick">${[...choices, un].map((m) => `<button type="button" class="dur ${((todo.chunk || un) >= un ? un : todo.chunk) === m ? 'on' : ''}" data-d="${m}">${m === un ? 'ぜんぶ' : `${m}ふん`}</button>`).join('')}</div></div>` : ''}`;
  const buttons = [];
  const tpl = st.templates.find((t) => t.id === todo.tplId);
  if (!locked && tpl?.cycle && todo.variant !== undefined && !parts.length) {
    const v = (todo.variant + 1) % tpl.cycle.length;
    buttons.push({ label: `${tpl.cycle[v].label}回に かえる`, onClick: () => {
      setVariant(st, key, todo.id, v);
      ctx.save(); ctx.render();
    } });
  }
  if (!locked) buttons.push({ label: 'やることから けす', cls: 'btn-danger', onClick: () => {
    removeTodo(st, key, todo.id);
    ctx.save(); ctx.render();
  } });
  if (!locked && un > 0) buttons.push({ label: 'あいている じかんに おく', onClick: () => { quickPlace(ctx, key, { todo }); } });
  buttons.push({ label: 'とじる', cls: 'btn-primary' });
  ctx.modal({ html, buttons });
  const w = document.querySelector('.modal-backdrop:last-child');
  w.querySelectorAll('.dur').forEach((b) => b.addEventListener('click', () => {
    const m = Number(b.dataset.d);
    todo.chunk = m >= un ? null : m;
    ctx.save();
    w.querySelectorAll('.dur').forEach((x) => x.classList.toggle('on', x === b));
    ctx.render();
  }));
}

/** こうほの 長さ（こうごに くるものは つぎの回の 長さ） */
const tplDur = (st, key, t) => (t.cycle?.length ? t.cycle[nextVariant(st, key, t)].duration : t.duration);
const nowFor = (key) => (key === dateKey(new Date()) ? minutesOfDay(new Date()) : null);
const blockLine = (b) => `<li style="--c:${b.color}"><span class="ol-time">${range(b.start, b.start + b.duration)}</span>${esc(b.name)}</li>`;

/** おまかせ：のこりを ぜんぶ ならべて、けっかを みせる（もとに もどせる） */
function autoDialog(ctx, key, saved = null) {
  const st = ctx.state;
  const { placed, left } = autoSchedule(st, key, nowFor(key));
  const day = getDay(st, key);
  if (!placed.length) {
    if (saved) { restoreUndone(st, key, saved); ctx.save(); ctx.render(); }
    ctx.toast('あいている じかんが ないよ');
    return;
  }
  ctx.save(); ctx.render();
  const blocks = placed.map((id) => day.tasks.find((t) => t.id === id)).sort((a, b) => a.start - b.start);
  const leftNames = left.map((id) => day.todos.find((t) => t.id === id)?.name).filter(Boolean);
  ctx.modal({
    html: `<h3 class="dlg-title">こんなふうに ならべたよ！</h3>
      <ol class="order-list">${blocks.map(blockLine).join('')}</ol>
      ${leftNames.length ? `<p class="dlg-error">じかんが たりなくて はいらなかった：${leftNames.map(esc).join('、')}</p>` : ''}
      <p class="dlg-hint">あとから ひっぱって うごかせるよ</p>`,
    buttons: [
      { label: 'もとに もどす', onClick: () => {
        if (saved) restoreUndone(st, key, saved);
        else placed.forEach((id) => removeBlock(st, key, id));
        ctx.save(); ctx.render();
      } },
      { label: 'これで いいよ', cls: 'btn-primary' },
    ],
  });
}

/** じゅんばんを きめる：「つぎは なにを やる？」→ えらんだ じゅんに あいている時間へ */
function orderDialog(ctx, key, saved = null) {
  const st = ctx.state;
  let cursor = autoStart(st, key, nowFor(key));
  const placed = [];
  ctx.modal({
    cls: 'order-modal',
    html: `<h3 class="dlg-title">つぎは なにを やる？</h3>
      <ol class="order-list"></ol><div class="order-pick"></div><p class="dlg-error" hidden></p>`,
    buttons: [
      { label: 'ひとつ もどす', cls: 'undo-btn', onClick: () => {
        const p = placed.pop();
        if (p) { removeBlock(st, key, p.id); cursor = p.cursor; ctx.save(); ctx.render(); draw(); }
        return false;
      } },
      ...(saved ? [{ label: 'もとに もどす', onClick: () => { restoreUndone(st, key, saved); ctx.save(); ctx.render(); } }] : []),
      { label: 'おしまい', cls: 'btn-primary' },
    ],
  });
  const w = document.querySelector('.modal-backdrop:last-child');
  const draw = () => {
    const day = getDay(st, key);
    const left = day.todos.filter((t) => unplacedMin(day, t) > 0);
    const blocks = placed.map((p) => day.tasks.find((t) => t.id === p.id)).filter(Boolean);
    w.querySelector('.order-list').innerHTML = blocks.map(blockLine).join('');
    w.querySelector('.dlg-title').textContent = left.length ? (blocks.length ? 'つぎは なにを やる？' : 'さいしょは なにを やる？') : 'ぜんぶ ならべたよ！';
    w.querySelector('.order-pick').innerHTML = left.map((t) => `<button type="button" class="pick" data-pick="${t.id}" style="--c:${t.color}">
      <span class="pick-name">${esc(t.name)}</span><small>${piecesOf(day, t).length > 1 ? `${piecesOf(day, t)[0]}ふん（のこり ${unplacedMin(day, t)}ふん）` : `${unplacedMin(day, t)}ふん`}</small></button>`).join('');
    w.querySelector('.undo-btn').disabled = !placed.length;
    w.querySelector('.dlg-error').hidden = true;
    w.querySelectorAll('.pick').forEach((b) => b.addEventListener('click', () => {
      const d = getDay(st, key);
      const todo = d.todos.find((t) => t.id === b.dataset.pick);
      const blk = placeNext(st, key, todo, piecesOf(d, todo)[0], cursor);
      if (!blk) return showErr(w, 'もう あいている じかんが ないよ');
      placed.push({ id: blk.id, cursor });
      cursor = nextCursor(st, blk);
      ctx.save(); ctx.render(); draw();
    }));
  };
  draw();
}

/** ならべなおす：まだの やることを いったん はずして、おまかせ か じゅんばん で もういちど */
function redoDialog(ctx, key) {
  const st = ctx.state;
  const start = (fn) => () => {
    const saved = clearUndone(st, key);
    ctx.save(); ctx.render();
    setTimeout(() => fn(ctx, key, saved), 0);
  };
  ctx.modal({
    html: `<h3 class="dlg-title">どうやって ならべなおす？</h3>
      <p class="dlg-hint">まだ おわっていない やることを いったん はずして、ならべなおすよ。<br>おわったもの・ごはん・おでかけ などは そのままだよ。</p>`,
    cls: 'redo-modal',
    buttons: [
      { label: '✨ おまかせで ならべる', cls: 'btn-primary auto-choice', onClick: start(autoDialog) },
      { label: '👆 じゅんばんを きめる', cls: 'order-choice', onClick: start(orderDialog) },
      { label: 'やめる', cls: 'cancel' },
    ],
  });
}

function taskDialog(ctx, key, task) {
  const st = ctx.state;
  const locked = isLocked(st, key);
  const canCheck = key <= dateKey(new Date()) && !isLife(task);
  const buttons = [];
  if (!locked) buttons.push({ label: 'はずす', cls: 'btn-danger', onClick: () => {
    removeBlock(st, key, task.id);
    ctx.save(); ctx.render();
  } });
  if (!locked && !isLife(task) && task.duration >= 2 * SNAP) buttons.push({ label: '✂ はんぶんに わける', onClick: () => {
    halveBlock(st, key, task.id);
    ctx.save(); ctx.render();
    ctx.toast('のこりは「やること」に もどったよ。すきな じかんに おいてね');
  } });
  const nowMin = minutesOfDay(new Date());
  if (canCheck && !task.done && key === dateKey(new Date()) && nowMin > task.start + SNAP / 2 && nowMin < task.start + task.duration - 2) {
    buttons.push({ label: `いま おわった！（${fmtTime(snap(nowMin))}）`, cls: 'btn-good', onClick: () => {
      const r = finishNow(st, key, task.id, nowMin);
      ctx.save(); ctx.render();
      ctx.toast(r?.food > 0 ? 'はやく おわったね！ ごはんを 1こ もらったよ' : 'はやく おわったね！');
    } });
  }
  if (canCheck) buttons.push({ label: task.done ? 'まだ おわってない' : 'おわった！', cls: task.done ? '' : 'btn-good', onClick: () => {
    const r = setDone(st, key, task.id, !task.done);
    ctx.save(); ctx.render();
    if (r?.food > 0) ctx.toast('ごはんを 1こ もらったよ！ ひよこに あげよう');
  } });
  buttons.push({ label: 'とじる', cls: 'btn-primary' });
  ctx.modal({
    html: `<h3 class="dlg-title" style="--c:${task.color}">${task.icon || ''}${esc(task.name)}</h3>
      <p class="dlg-time">${range(task.start, task.start + task.duration)}（${task.duration}ふん）</p>
      ${locked ? '' : `<div class="adjust"><button type="button" class="btn adj" data-adj="-5">－5ふん</button><span>おわりの じかん</span><button type="button" class="btn adj" data-adj="5">＋5ふん</button></div>`}
      ${locked ? '' : '<p class="dlg-hint">うごかすときは ひっぱってね。うえ・したの ぼうを ひっぱると じかんが かわるよ。</p>'}`,
    buttons,
  });
  const w = document.querySelector('.modal-backdrop:last-child');
  w.querySelectorAll('[data-adj]').forEach((b) => b.addEventListener('click', () => {
    const nd = task.duration + Number(b.dataset.adj);
    if (nd < SNAP || task.start + nd > st.settings.viewEnd) return;
    resizeBlock(st, key, task.id, task.start, nd);
    ctx.save(); ctx.render();
    w.querySelector('.dlg-time').textContent = `${range(task.start, task.start + task.duration)}（${task.duration}ふん）`;
  }));
}

function dayEventDialog(ctx, key) {
  const st = ctx.state;
  const html = `<h3 class="dlg-title">この日だけの よてい</h3>
    <label class="field">なまえ <input type="text" name="name" maxlength="16" placeholder="れい：みんなで おでかけ" autocomplete="off"></label>
    <div class="form-row"><label>はじまり <input type="time" name="start" value="13:00"></label><label>おわり <input type="time" name="end" value="17:00"></label></div>
    <p class="dlg-error" hidden></p>`;
  ctx.modal({
    html,
    buttons: [{ label: 'やめる' }, { label: 'いれる', cls: 'btn-primary', onClick: (w) => {
      const name = w.querySelector('[name=name]').value.trim();
      const start = parseTime(w.querySelector('[name=start]').value);
      const end = parseTime(w.querySelector('[name=end]').value);
      if (!name) return showErr(w, 'なまえを いれてね');
      if (start == null || end == null || end <= start) return showErr(w, 'じかんを たしかめてね');
      addDayEvent(st, key, { name, start, end });
      ctx.save(); ctx.render();
      ctx.toast(`「${name}」を いれたよ`);
    } }],
  });
}

function fixedDialog(ctx, key, fixedId) {
  const st = ctx.state;
  const f = fixedForDay(st, key).find((x) => x.id === fixedId);
  if (!f) return;
  if (isLocked(st, key)) { ctx.modal({ html: `<h3 class="dlg-title">${esc(f.name)}</h3><p class="dlg-time">${range(f.start, f.end)}</p>` }); return; }
  const isSchool = f.kind === 'school';
  const t5 = (m) => fmtTime(m).padStart(5, '0');
  if (f.dayOnly) {
    ctx.modal({
      html: `<h3 class="dlg-title">${esc(f.name)}</h3><p class="dlg-hint">この日だけの よてい</p>
        <div class="form-row"><label>はじまり <input type="time" name="start" value="${t5(f.start)}"></label><label>おわり <input type="time" name="end" value="${t5(f.end)}"></label></div>
        <p class="dlg-error" hidden></p>`,
      buttons: [
        { label: 'けす', cls: 'btn-danger', onClick: () => { removeDayEvent(st, key, f.id); ctx.save(); ctx.render(); } },
        { label: 'じかんを かえる', cls: 'btn-primary', onClick: (w) => {
          const start = parseTime(w.querySelector('[name=start]').value);
          const end = parseTime(w.querySelector('[name=end]').value);
          if (start == null || end == null || end <= start) return showErr(w, 'じかんを たしかめてね');
          Object.assign(getDay(st, key, true).events.find((e) => e.id === f.id), { start, end });
          ctx.save(); ctx.render();
        } },
      ],
    });
    return;
  }
  const html = `<h3 class="dlg-title">${esc(f.name)}</h3>
    <p class="dlg-hint">この日だけ かえられるよ（いつもの よていは そのまま）</p>
    <div class="form-row">${isSchool ? `<input type="hidden" name="start" value="${t5(f.start)}">` : `<label>はじまり <input type="time" name="start" value="${t5(f.start)}"></label>`}
    <label>${isSchool ? 'げこう' : 'おわり'} <input type="time" name="end" value="${t5(f.end)}"></label></div>
    <p class="dlg-error" hidden></p>`;
  const buttons = [
    { label: 'この日だけ けす', cls: 'btn-danger', onClick: () => {
      getDay(st, key, true).overrides[f.id] = { removed: true };
      ctx.save(); ctx.render();
    } },
  ];
  if (f.overridden) buttons.push({ label: 'もとに もどす', onClick: (w) => {
    const d = getDay(st, key, true);
    const saved = d.overrides[f.id];
    delete d.overrides[f.id];
    ctx.save(); ctx.render();
  } });
  buttons.push({ label: 'この日だけ かえる', cls: 'btn-primary', onClick: (w) => {
    const start = parseTime(w.querySelector('[name=start]').value);
    const end = parseTime(w.querySelector('[name=end]').value);
    if (start == null || end == null || end <= start) return showErr(w, 'じかんを たしかめてね');
    getDay(st, key, true).overrides[f.id] = { start, end };
    ctx.save(); ctx.render();
  } });
  ctx.modal({ html, buttons });
}

function showErr(w, msg) {
  const el = w.querySelector('.dlg-error');
  el.textContent = msg;
  el.hidden = false;
  return false;
}

function addNewDialog(ctx, key) {
  const st = ctx.state;
  const durs = [5, 10, 15, 20, 30, 45, 60];
  const html = `<h3 class="dlg-title">あたらしく つくる</h3>
    <div class="field">しゅるい <div class="dur-pick kind-pick">
      <button type="button" class="dur on" data-k="todo">やること</button><button type="button" class="dur" data-k="life">せいかつ（ごはん・いどう など）</button><button type="button" class="dur" data-k="event">よてい（おでかけ など）</button></div></div>
    <label class="field">なまえ <input type="text" name="name" maxlength="16" placeholder="れい：としょかんの ほん" autocomplete="off"></label>
    <div class="form-row ev-only" hidden><label>はじまり <input type="time" name="start" value="13:00"></label><label>おわり <input type="time" name="end" value="17:00"></label></div>
    <div class="field not-ev">じかん <div class="dur-pick time-pick">${durs.map((d) => `<button type="button" class="dur ${d === 15 ? 'on' : ''}" data-d="${d}">${d}ふん</button>`).join('')}</div></div>
    <label class="check-field not-ev"><input type="checkbox" name="keep"> いつもの こうほにも いれる</label>
    <p class="dlg-error" hidden></p>`;
  const p = ctx.modal({
    html,
    buttons: [{ label: 'やめる' }, { label: 'つくる', cls: 'btn-primary', onClick: (w) => {
      const name = w.querySelector('[name=name]').value.trim();
      if (!name) return showErr(w, 'なまえを いれてね');
      const kind = w.querySelector('.kind-pick .on').dataset.k;
      if (kind === 'event') {
        const start = parseTime(w.querySelector('[name=start]').value);
        const end = parseTime(w.querySelector('[name=end]').value);
        if (start == null || end == null || end <= start) return showErr(w, 'じかんを たしかめてね');
        addDayEvent(st, key, { name, start, end });
        ctx.save(); ctx.render();
        ctx.toast(`「${name}」を よていに いれたよ`);
        return;
      }
      const duration = Number(w.querySelector('.time-pick .on').dataset.d);
      const used = new Set(st.templates.map((t) => t.color));
      const color = kind === 'life' ? LIFE_COLOR : COLORS.find((c) => !used.has(c)) || COLORS[Math.floor(Math.random() * COLORS.length)];
      const item = { id: uid('n'), name, duration, color, kind };
      if (w.querySelector('[name=keep]').checked) st.templates.push(item);
      else if (kind === 'life') getDay(st, key, true).extras.push(item);
      if (kind === 'todo') addTodo(st, key, item);
      ctx.save(); ctx.render();
      ctx.toast(kind === 'todo' ? '「やること」に いれたよ。ひっぱって じかんに おいてね' : '「せいかつ」に いれたよ');
    } }],
  });
  const w = document.querySelector('.modal-backdrop:last-child');
  for (const grp of w.querySelectorAll('.dur-pick')) {
    grp.querySelectorAll('.dur').forEach((b) => b.addEventListener('click', () => {
      grp.querySelectorAll('.dur').forEach((x) => x.classList.toggle('on', x === b));
      if (grp.classList.contains('kind-pick')) {
        const ev = b.dataset.k === 'event';
        w.querySelectorAll('.ev-only').forEach((x) => { x.hidden = !ev; });
        w.querySelectorAll('.not-ev').forEach((x) => { x.hidden = ev; });
        w.querySelector('[name=name]').placeholder = ev ? 'れい：みんなで おでかけ' : 'れい：としょかんの ほん';
      }
    }));
  }
  return p;
}
