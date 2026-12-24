// 設定画面（おうちのひと用）
import { fmtTime, parseTime, uid, COLORS, normalizeState, validateBackup, defaultState, dateKey, addDays, syncPresets } from './logic.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t5 = (m) => fmtTime(m).padStart(5, '0');
const DAYS = [1, 2, 3, 4, 5, 6, 0, 'h'];
const DAY_LABEL = { 0: '日', 1: '月', 2: '火', 3: '水', 4: '木', 5: '金', 6: '土', h: '学校やすみ' };
const dayName = (d) => (d === 'h' ? '学校やすみの日' : `${DAY_LABEL[d]}曜日`);
let selDay = 1;

export function renderSettings(root, ctx) {
  const st = ctx.state;
  const s = st.settings;
  const hol = selDay === 'h';
  const w = hol ? st.holidayProfile : st.weekly[selDay];
  const today = dateKey(new Date());

  root.innerHTML = `<section class="settings">
    <h1>おうちの人の設定</h1>

    <div class="card">
      <h2>曜日ごとの決まった予定</h2>
      <div class="day-tabs">${DAYS.map((d) => `<button class="day-tab ${d === 'h' ? 'hol-tab' : ''} ${d === selDay ? 'on' : ''}" data-wd="${d}">${DAY_LABEL[d]}</button>`).join('')}</div>
      ${hol ? `<h3 class="sub-h">学校が休みの期間（冬休み など）</h3>
      <table class="ev-table hol-table"><thead><tr><th>名前</th><th>から</th><th>まで</th><th></th></tr></thead><tbody>
        ${st.holidays.map((h, i) => `<tr data-hol="${i}" class="${h.to < today ? 'past' : ''}">
          <td><input type="text" data-f="name" value="${esc(h.name)}"></td>
          <td><input type="date" data-f="from" value="${h.from}"></td>
          <td><input type="date" data-f="to" value="${h.to}"></td>
          <td><button class="btn btn-danger mini" data-del-hol="${i}">削除</button></td></tr>`).join('') || '<tr><td colspan="4" class="note">まだ ありません</td></tr>'}
      </tbody></table>
      <button class="btn" id="add-hol">＋ 休みの期間を追加</button>
      <p class="note">この期間の月〜金は「学校なし」になり、下の予定と「きょうやること」が入ります。土日はいつもの土日の設定のままです。</p>
      <h3 class="sub-h">学校やすみの日の決まった予定</h3>
      <div class="form-row"><label class="check-field"><input type="checkbox" id="hol-weekday-ev" ${w.weekdayEvents !== false ? 'checked' : ''}> 曜日の決まった予定（習いごと など）も入れる</label></div>`
      : `<div class="form-row">
        <label class="check-field"><input type="checkbox" id="has-school" ${w.schoolEnd != null ? 'checked' : ''}> 学校あり</label>
        <label>下校時刻 <input type="time" id="school-end" value="${w.schoolEnd != null ? t5(w.schoolEnd) : '15:00'}" ${w.schoolEnd == null ? 'disabled' : ''}></label>
      </div>`}
      <table class="ev-table"><thead><tr><th>名前</th><th>開始</th><th>終了</th><th></th></tr></thead><tbody>
        ${w.events.map((e, i) => `<tr data-ev="${i}">
          <td><input type="text" data-f="name" value="${esc(e.name)}"></td>
          <td><input type="time" data-f="start" value="${t5(e.start)}"></td>
          <td><input type="time" data-f="end" value="${t5(e.end)}"></td>
          <td><button class="btn btn-danger mini" data-del-ev="${i}">削除</button></td></tr>`).join('')}
      </tbody></table>
      <button class="btn" id="add-ev">＋ 予定を追加（${dayName(selDay)}）</button>
      <h3 class="sub-h">${dayName(selDay)}の「きょうやること」（最初から入るもの）</h3>
      <div class="preset-chips">${st.templates.filter((t) => t.kind !== 'life').map((t) => `<button class="preset ${(w.presets || []).includes(t.id) ? 'on' : ''}" data-preset="${t.id}" style="--c:${t.color}">${esc(t.name)}</button>`).join('')}</div>
      <p class="note">タップで入れる／外す。その日を初めて開いたときに入ります。前の日に終わらなかった分は、締めの時刻のあと次の日に自動で入ります。</p>
      <p class="note">ここを変えても、すでに「その日だけ」変えた日はそのままです。</p>
    </div>

    <div class="card">
      <h2>やることテンプレート</h2>
      <table class="tp-table"><thead><tr><th>色</th><th>名前</th><th>分</th><th>種類</th><th>並べ替え</th><th></th></tr></thead><tbody>
        ${st.templates.map((t, i) => `<tr data-tp="${i}">
          <td><button class="swatch" data-color="${i}" style="background:${t.color}" aria-label="色を変える"></button></td>
          <td><input type="text" data-f="name" value="${esc(t.name)}"></td>
          <td><input type="number" min="5" max="240" step="5" data-f="duration" value="${t.duration}" inputmode="numeric"></td>
          <td><button class="btn mini kind-btn" data-kind="${i}">${t.kind === 'life' ? '生活' : '勉強'}</button></td>
          <td class="nowrap"><button class="btn mini" data-up="${i}" ${i === 0 ? 'disabled' : ''}>▲</button><button class="btn mini" data-down="${i}" ${i === st.templates.length - 1 ? 'disabled' : ''}>▼</button></td>
          <td><button class="btn btn-danger mini" data-del-tp="${i}">削除</button></td></tr>`).join('')}
      </tbody></table>
      <button class="btn" id="add-tp">＋ テンプレートを追加</button>
      <p class="note">「勉強」は「やること」の候補になり、終わったらごはんがもらえます。「生活」（ごはん・お風呂・移動など）は時間に置くだけで、連続記録には数えません。</p>
    </div>

    <div class="card">
      <h2>時間の設定</h2>
      <div class="form-grid">
        <label>1日の締めの時刻 <input type="time" id="closeTime" value="${t5(s.closeTime)}"></label>
        <label>タイムラインの表示 開始 <input type="time" id="viewStart" value="${t5(s.viewStart)}"></label>
        <label>タイムラインの表示 終了 <input type="time" id="viewEnd" value="${t5(s.viewEnd)}"></label>
        <label>学校の始まり <input type="time" id="schoolStart" value="${t5(s.schoolStart)}"></label>
        <label>平日（月〜金）に「おまかせ」で並べ始める時刻 <input type="time" id="autoFromWeekday" value="${t5(s.autoFromWeekday ?? 400)}"></label>
        <label>土日・学校やすみの日に「おまかせ」で並べ始める時刻 <input type="time" id="autoFrom" value="${t5(s.autoFrom ?? 540)}"></label>
        <label>「おまかせ」のあいだの休み（分） <input type="number" id="autoGap" min="0" max="30" step="5" value="${s.autoGap ?? 5}" inputmode="numeric"></label>
      </div>
      <p class="note">締めの時刻に、終わっていないやることが残っていると連続記録が0に戻ります（やることを置かなかった日は数えません）。</p>
    </div>

    <div class="card">
      <h2>ゲーム</h2>
      <div class="seg game-rule">
        <button class="seg-btn ${s.gameRule !== 'always' ? 'on' : ''}" data-rule="done">やることが全部おわったら遊べる</button>
        <button class="seg-btn ${s.gameRule === 'always' ? 'on' : ''}" data-rule="always">いつでも遊べる</button>
      </div>
      <p class="note">「ゲーム」のタブで、英検3級の たんごゲームと、わりざん（九九の逆）ゲームが遊べます。やることがない日は いつでも遊べます。</p>
    </div>

    <div class="card">
      <h2>マイルストーン</h2>
      <div class="form-grid">
        <label>日数（カンマ区切り） <input type="text" id="milestones" value="${s.milestones.join(', ')}"></label>
        <label>それ以降は何日ごと <input type="number" min="0" step="1" id="milestoneEvery" value="${s.milestoneEvery}"></label>
      </div>
      <p class="note">現在の連続：${st.streak.count}日（最高 ${st.streak.best}日）／判定済み：${st.streak.lastEvaluated || 'まだ'}</p>
    </div>

    <div class="card">
      <h2>バックアップ</h2>
      <p class="note">データはこのiPadの中だけに保存されています。ときどき書き出して、ファイルAppなどに保存してください。</p>
      <div class="form-row">
        <button class="btn btn-primary" id="export">JSONで書き出す</button>
        <label class="btn file-btn">JSONから復元<input type="file" id="import" accept="application/json,.json" hidden></label>
        <button class="btn btn-danger" id="reset-all">すべて初期化</button>
      </div>
    </div>
  </section>`;

  const rerender = () => { ctx.save(); renderSettings(root, ctx); };
  const $ = (sel) => root.querySelector(sel);

  root.querySelectorAll('[data-wd]').forEach((b) => b.addEventListener('click', () => { selDay = b.dataset.wd === 'h' ? 'h' : Number(b.dataset.wd); renderSettings(root, ctx); }));
  $('#has-school')?.addEventListener('change', (e) => { w.schoolEnd = e.target.checked ? parseTime($('#school-end').value) ?? 900 : null; rerender(); });
  $('#school-end')?.addEventListener('change', (e) => { const v = parseTime(e.target.value); if (v != null) { w.schoolEnd = v; ctx.save(); } });
  // 学校やすみ：期間を かえたら、もう ひらいた日の さいしょの やることを 入れかえる
  const resync = (force) => {
    const n = syncPresets(st, today, { force });
    if (n) ctx.toast(`${n}日分の「きょうやること」を入れかえました`);
  };
  $('#hol-weekday-ev')?.addEventListener('change', (e) => { w.weekdayEvents = e.target.checked; ctx.save(); });
  $('#add-hol')?.addEventListener('click', () => {
    st.holidays.push({ id: uid('hol'), name: '冬休み', from: today, to: addDays(today, 14) });
    resync(false); rerender();
  });
  root.querySelectorAll('[data-hol]').forEach((tr) => {
    const h = st.holidays[Number(tr.dataset.hol)];
    tr.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.dataset.f;
      if (f === 'name') { h.name = inp.value.trim() || h.name; ctx.save(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) { inp.value = h[f]; return; }
      const next = { ...h, [f]: inp.value };
      if (next.to < next.from) { ctx.toast('「まで」は「から」より後にしてください'); inp.value = h[f]; return; }
      h[f] = inp.value;
      resync(false); rerender();
    }));
  });
  root.querySelectorAll('[data-del-hol]').forEach((b) => b.addEventListener('click', () => {
    st.holidays.splice(Number(b.dataset.delHol), 1);
    resync(false); rerender();
  }));

  root.querySelectorAll('[data-ev]').forEach((tr) => {
    const ev = w.events[Number(tr.dataset.ev)];
    tr.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.dataset.f;
      if (f === 'name') ev.name = inp.value.trim() || ev.name;
      else {
        const v = parseTime(inp.value);
        if (v == null) return;
        const next = { ...ev, [f]: v };
        if (next.end <= next.start) { ctx.toast('終了は開始より後にしてください'); inp.value = t5(ev[f]); return; }
        ev[f] = v;
      }
      ctx.save();
    }));
  });
  root.querySelectorAll('[data-del-ev]').forEach((b) => b.addEventListener('click', () => { w.events.splice(Number(b.dataset.delEv), 1); rerender(); }));
  $('#add-ev').addEventListener('click', () => {
    const start = hol ? 10 * 60 : (w.schoolEnd ?? 15 * 60) + 60;
    w.events.push({ id: uid('ev'), name: 'ならいごと', start, end: start + 60 });
    rerender();
  });

  root.querySelectorAll('[data-tp]').forEach((tr) => {
    const tp = st.templates[Number(tr.dataset.tp)];
    tr.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
      if (inp.dataset.f === 'name') tp.name = inp.value.trim() || tp.name;
      else {
        const v = Math.round(Number(inp.value) / 5) * 5;
        if (v >= 5) tp.duration = v;
        inp.value = tp.duration;
      }
      ctx.save();
    }));
  });
  root.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
    const tp = st.templates[Number(b.dataset.color)];
    tp.color = COLORS[(COLORS.indexOf(tp.color) + 1) % COLORS.length];
    rerender();
  }));
  root.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.preset;
    w.presets ||= [];
    w.presets = w.presets.includes(id) ? w.presets.filter((x) => x !== id) : [...w.presets, id];
    if (hol) resync(true);
    rerender();
  }));
  root.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => {
    const tp = st.templates[Number(b.dataset.kind)];
    tp.kind = tp.kind === 'life' ? 'todo' : 'life';
    if (tp.kind === 'life') { for (let d = 0; d < 7; d++) st.weekly[d].presets = (st.weekly[d].presets || []).filter((x) => x !== tp.id); st.holidayProfile.presets = st.holidayProfile.presets.filter((x) => x !== tp.id); }
    rerender();
  }));
  const swap = (i, j) => { const a = st.templates; [a[i], a[j]] = [a[j], a[i]]; rerender(); };
  root.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.up); swap(i, i - 1); }));
  root.querySelectorAll('[data-down]').forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.down); swap(i, i + 1); }));
  root.querySelectorAll('[data-del-tp]').forEach((b) => b.addEventListener('click', async () => {
    const tp = st.templates[Number(b.dataset.delTp)];
    const ok = await ctx.modal({ html: `<p>「${esc(tp.name)}」を削除しますか？</p>`, buttons: [{ label: 'やめる', value: false }, { label: '削除', cls: 'btn-danger', value: true }] });
    if (ok === true) {
      st.templates.splice(st.templates.indexOf(tp), 1);
      for (let d = 0; d < 7; d++) st.weekly[d].presets = (st.weekly[d].presets || []).filter((x) => x !== tp.id);
      st.holidayProfile.presets = st.holidayProfile.presets.filter((x) => x !== tp.id);
      rerender();
    }
  }));
  $('#add-tp').addEventListener('click', () => {
    st.templates.push({ id: uid('tp'), name: 'あたらしいやること', duration: 15, color: COLORS[st.templates.length % COLORS.length], kind: 'todo' });
    rerender();
  });

  for (const id of ['closeTime', 'viewStart', 'viewEnd', 'schoolStart', 'autoFrom', 'autoFromWeekday']) {
    $(`#${id}`).addEventListener('change', (e) => {
      const v = parseTime(e.target.value);
      if (v == null) return;
      const next = { ...s, [id]: v };
      if (next.viewEnd - next.viewStart < 60) { ctx.toast('表示は1時間以上にしてください'); e.target.value = t5(s[id]); return; }
      s[id] = v;
      ctx.save();
    });
  }
  root.querySelectorAll('[data-rule]').forEach((b) => b.addEventListener('click', () => { s.gameRule = b.dataset.rule; rerender(); }));
  $('#autoGap').addEventListener('change', (e) => {
    const v = Math.min(30, Math.max(0, Math.round(Number(e.target.value) / 5) * 5 || 0));
    s.autoGap = v; e.target.value = v;
    ctx.save();
  });
  $('#milestones').addEventListener('change', (e) => {
    const list = [...new Set(e.target.value.split(/[,、\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
    if (list.length) s.milestones = list;
    e.target.value = s.milestones.join(', ');
    ctx.save();
  });
  $('#milestoneEvery').addEventListener('change', (e) => {
    const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
    s.milestoneEvery = v;
    e.target.value = v;
    ctx.save();
  });

  $('#export').addEventListener('click', () => exportJSON(ctx));
  $('#import').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!validateBackup(obj)) throw new Error('形式が違います');
      const ok = await ctx.modal({ html: '<p>今のデータを、このファイルの内容で置きかえます。よろしいですか？</p>', buttons: [{ label: 'やめる', value: false }, { label: '復元する', value: true }] });
      if (ok !== true) return;
      ctx.state = normalizeState(obj);
      ctx.save();
      ctx.toast('復元しました');
      ctx.render();
    } catch (err) {
      ctx.modal({ html: `<p>読み込めませんでした：${esc(err.message)}</p>` });
    } finally { e.target.value = ''; }
  });
  $('#reset-all').addEventListener('click', async () => {
    const ok = await ctx.modal({ html: '<p>すべてのデータ（予定・連続記録・アイテム・ひよこの成長）を消して最初からにします。よろしいですか？</p>', buttons: [{ label: 'やめる', value: false }, { label: '初期化する', cls: 'btn-danger', value: true }] });
    if (ok !== true) return;
    ctx.state = defaultState();
    ctx.save();
    ctx.render();
  });
}

async function exportJSON(ctx) {
  const json = JSON.stringify({ ...ctx.state, exportedAt: new Date().toISOString() }, null, 2);
  const name = `piyo-planner-${dateKey(new Date())}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
