'use strict';
const KEY = 'expense.v1', BACKUP_KEY = 'expense.lastBackup';
const CATS = {
  out: ['餐飲', '交通', '購物', '日用品', '居住', '娛樂', '醫療', '其他'],
  in: ['薪資', '獎金', '投資', '其他']
};
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const money = n => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US');
const sum = a => a.reduce((t, x) => t + x.amount, 0);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;   // 一律用 textContent，備註不會被當成 HTML
  return e;
}

/* ---------- 資料 ---------- */
function validItem(x) {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id) return false;
  if (!Object.hasOwn(CATS, x.type) || typeof x.cat !== 'string' || !x.cat) return false;
  if (!Number.isSafeInteger(x.amount) || x.amount <= 0 || typeof x.note !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date)) return false;
  const [y, m, d] = x.date.split('-').map(Number);
  return ymd(new Date(y, m - 1, d)) === x.date;
}
let loadFailed = false;
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const a = JSON.parse(raw);
    if (!Array.isArray(a)) throw new Error('format');
    return a;
  } catch (e) { loadFailed = true; return []; }
}
let items = load();
function save(next) {
  if (loadFailed) { alert('原有資料讀取失敗。為避免蓋掉資料，這次沒有儲存。'); return false; }
  try { localStorage.setItem(KEY, JSON.stringify(next)); }
  catch (e) { alert('儲存失敗，手機空間可能不足。這次的變更沒有存入。'); return false; }
  items = next;
  return true;
}

/* ---------- 畫面 ---------- */
const now = new Date();
let cur = new Date(now.getFullYear(), now.getMonth(), 1), view = 'list', statType = 'out';
const monthKey = d => ymd(d).slice(0, 7);
const inMonth = d => items.filter(x => x.date.startsWith(monthKey(d)));

function render() {
  $('monthName').textContent = `${cur.getFullYear()} 年 ${cur.getMonth() + 1} 月`;
  $('monthBar').style.visibility = view === 'settings' ? 'hidden' : '';
  for (const v of ['list', 'stats', 'settings']) $('view-' + v).hidden = v !== view;
  document.querySelectorAll('nav [data-view]').forEach(b =>
    b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  ({ list: renderList, stats: renderStats, settings: renderSettings })[view]();
}

function renderList() {
  const a = inMonth(cur), out = sum(a.filter(x => x.type === 'out')), inc = sum(a.filter(x => x.type === 'in'));
  $('sumOut').textContent = money(out); $('sumIn').textContent = money(inc); $('sumNet').textContent = money(inc - out);
  const box = $('list'); box.replaceChildren();
  if (!a.length) { box.append(el('p', 'empty', '這個月還沒有記錄，按右下角的 ＋ 新增')); return; }
  const days = new Map();
  a.forEach(x => days.has(x.date) ? days.get(x.date).push(x) : days.set(x.date, [x]));
  [...days.keys()].sort().reverse().forEach(date => {
    const list = days.get(date).reverse(), [y, m, d] = date.split('-').map(Number);
    const head = el('div', 'day'), dayOut = sum(list.filter(x => x.type === 'out'));
    head.append(el('span', '', `${m}/${d}（${'日一二三四五六'[new Date(y, m - 1, d).getDay()]}）`));
    if (dayOut) head.append(el('span', 'num', '支出 ' + money(dayOut)));
    const g = el('div', 'items');
    list.forEach(x => {
      const b = el('button', 'item'), main = el('span', 'main', x.cat);
      if (x.note) main.append(el('small', '', x.note));
      b.append(main, el('b', '', (x.type === 'in' ? '+' : '') + money(x.amount)));
      b.onclick = () => openForm(x);
      g.append(b);
    });
    box.append(head, g);
  });
}

function renderStats() {
  const name = statType === 'out' ? '支出' : '收入';
  document.querySelectorAll('#statType button').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === statType));
  const a = inMonth(cur).filter(x => x.type === statType), total = sum(a), by = new Map();
  $('catTitle').textContent = `${name} ${money(total)}`;
  a.forEach(x => by.set(x.cat, (by.get(x.cat) || 0) + x.amount));
  const rows = [...by].sort((p, q) => q[1] - p[1]), box = $('catBars');
  box.replaceChildren();
  if (!rows.length) box.append(el('p', 'empty', `這個月沒有${name}記錄`));
  rows.forEach(([cat, v]) => {
    const r = el('div', 'bar'), l = el('div', 'lab'), t = el('div', 'track'), f = el('div', 'fill');
    const pct = v / total * 100;
    l.append(el('span', '', cat), el('span', 'num', `${money(v)}・${pct < 1 ? '<1' : Math.round(pct)}%`));
    f.style.width = v / rows[0][1] * 100 + '%';
    t.append(f); r.append(l, t); box.append(r);
  });

  $('trendTitle').textContent = `近 6 個月${name}`;
  const months = [...Array(6)].map((_, i) => new Date(cur.getFullYear(), cur.getMonth() - 5 + i, 1));
  const vals = months.map(d => sum(inMonth(d).filter(x => x.type === statType))), max = Math.max(...vals, 1);
  $('trend').replaceChildren(...months.map((d, i) => {
    const c = el('button', 'col' + (i === 5 ? ' now' : '')), p = el('span', 'plot'), bar = el('i');
    const v = vals[i];
    bar.style.height = v ? Math.max(2, v / max * 96) + 'px' : '0';
    p.append(el('span', '', v >= 10000 ? '$' + +(v / 10000).toFixed(1) + '萬' : money(v)), bar);
    c.append(p, el('span', '', `${d.getMonth() + 1}月`));
    c.title = `${d.getFullYear()} 年 ${d.getMonth() + 1} 月：${money(v)}`;
    c.setAttribute('aria-label', c.title);
    c.onclick = () => { cur = d; render(); };
    return c;
  }));
}

function renderSettings() {
  const last = localStorage.getItem(BACKUP_KEY);
  $('backupInfo').textContent = `目前共 ${items.length} 筆。上次備份：${last || '還沒有備份過'}`;
}

/* ---------- 新增 / 修改 ---------- */
let editing = null, fType = 'out', fCat = '';
function openForm(x) {
  editing = x || null;
  fType = x ? x.type : 'out'; fCat = x ? x.cat : '';
  $('dlgTitle').textContent = x ? '修改' : '新增';
  $('amount').value = x ? x.amount.toLocaleString('en-US') : '';
  const today = new Date();
  $('date').value = x ? x.date : monthKey(cur) === monthKey(today) ? ymd(today) : ymd(cur);
  $('note').value = x ? x.note : '';
  $('del').hidden = !x; $('err').textContent = '';
  drawForm(); $('dlg').showModal();
  if (!x) $('amount').focus(); else $('dlgTitle').scrollIntoView();
}
function drawForm() {
  document.querySelectorAll('#formType button').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === fType));
  const names = CATS[fType].includes(fCat) || !fCat ? CATS[fType] : [...CATS[fType], fCat];
  $('cats').replaceChildren(...names.map(c => {
    const b = el('button', '', c); b.type = 'button'; b.setAttribute('aria-pressed', c === fCat);
    b.onclick = () => { fCat = c; drawForm(); };
    return b;
  }));
}
document.querySelectorAll('#formType button').forEach(b => b.onclick = () => {
  if (fType !== b.dataset.type) { fType = b.dataset.type; fCat = ''; drawForm(); }
});
$('amount').oninput = e => {
  const s = e.target.value.replace(/,/g, '');
  if (/^\d{1,9}$/.test(s)) e.target.value = Number(s).toLocaleString('en-US');
};
$('form').onsubmit = e => {
  e.preventDefault();
  const s = $('amount').value.replace(/,/g, '').trim(), amount = /^\d{1,9}$/.test(s) ? Number(s) : 0;
  const x = { id: editing ? editing.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    type: fType, amount, cat: fCat, date: $('date').value, note: $('note').value.trim() };
  const err = !amount ? '金額請填 1 以上的整數（最多 9 位數）' : !fCat ? '請選擇分類' : !validItem(x) ? '請選擇日期' : '';
  $('err').textContent = err;
  if (err) return;
  if (!save(editing ? items.map(i => i.id === x.id ? x : i) : [...items, x])) return;
  const [y, m] = x.date.split('-').map(Number);
  cur = new Date(y, m - 1, 1); $('dlg').close(); render(); toast('已儲存');
};
$('cancel').onclick = () => $('dlg').close();
$('del').onclick = () => {
  if (!confirm(`確定刪除「${editing.cat} ${money(editing.amount)}」？刪除後無法復原。`)) return;
  if (save(items.filter(i => i.id !== editing.id))) { $('dlg').close(); render(); toast('已刪除'); }
};

/* ---------- 備份 ---------- */
async function sendFile(name, type, text) {
  const file = new File([text], name, { type });
  if (navigator.maxTouchPoints > 0 && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = el('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
$('btnBackup').onclick = async () => {
  const day = ymd(new Date());
  if (!await sendFile(`記帳備份_${day}.json`, 'application/json', JSON.stringify({ app: 'expense', version: 1, items }))) return;
  try { localStorage.setItem(BACKUP_KEY, day); } catch (e) { /* 只影響顯示的備份日期 */ }
  renderSettings(); toast('已匯出備份');
};
const csvCell = v => '"' + String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"';
$('btnCsv').onclick = () => {
  const rows = [...items].sort((a, b) => a.date.localeCompare(b.date))
    .map(x => [x.date, x.type === 'out' ? '支出' : '收入', x.cat, x.amount, x.note].map(csvCell).join(','));
  sendFile(`記帳_${ymd(new Date())}.csv`, 'text/csv', '\ufeff' + ['日期,類型,分類,金額,備註', ...rows].join('\r\n'));
};
$('btnRestore').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  let data;
  try { data = JSON.parse(await f.text()); } catch (x) { data = null; }
  if (!data || data.app !== 'expense' || !Array.isArray(data.items) || !data.items.every(validItem)) {
    alert('這不是記帳 App 的備份檔，或檔案已損壞。沒有更動任何資料。'); return;
  }
  const map = new Map(items.map(x => [x.id, x])), before = map.size;
  data.items.forEach(({ id, type, amount, cat, date, note }) => {
    if (!map.has(id)) map.set(id, { id, type, amount, cat, date, note });
  });
  const added = map.size - before;
  if (!added) { alert('備份檔裡的記錄都已經在手機裡，不需要還原。'); return; }
  if (!confirm(`會加回 ${added} 筆，手機裡現有的 ${before} 筆不變。要還原嗎？`)) return;
  if (save([...map.values()])) { render(); toast(`已加回 ${added} 筆`); }
};

/* ---------- 其他 ---------- */
let timer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(timer); timer = setTimeout(() => $('toast').classList.remove('on'), 1800); }
const move = n => { cur = new Date(cur.getFullYear(), cur.getMonth() + n, 1); render(); };
$('prev').onclick = () => move(-1); $('next').onclick = () => move(1);
$('add').onclick = () => openForm();
document.querySelectorAll('nav [data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; render(); scrollTo(0, 0); });
document.querySelectorAll('#statType button').forEach(b => b.onclick = () => { statType = b.dataset.type; render(); });
window.addEventListener('storage', e => { if (e.key === KEY) { items = load(); render(); } });
render();
if (loadFailed) alert('記帳資料讀取失敗，請先不要清除 Safari 資料。');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('離線功能無法啟用', e));
