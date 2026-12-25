// Веб-версия (iPad/PWA): то же, что делает server.py, но прямо в браузере.
const SHEET_ID = "1QCnuoKpnOB42M0Bnh4HOZgHdnWXiXc4OJwcC3qsiEtc";
const BASE = `https://docs.google.com/spreadsheets/d/${SHEET_ID}`;

function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const num = s => { s = (s || '').trim().replace(/[\s\u00a0]/g, '').replace(',', '.'); if (!s) return null; const v = Number(s); return Number.isFinite(v) ? v : null; };
const get = async (url, bin) => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return bin ? r.arrayBuffer() : r.text(); };

async function listTabs() {
  const html = await get(`${BASE}/htmlview`);
  return [...html.matchAll(/items\.push\(\{name: "([^"]*)".*?gid: "(\d+)"/g)].map(m => [m[1], m[2]]);
}

// гиперлинки из колонки L («Сделка»): {имя листа: {номер строки: url}}
async function loadLinks() {
  const z = await JSZip.loadAsync(await get(`${BASE}/export?format=xlsx`, true));
  const dom = async n => new DOMParser().parseFromString(await z.file(n).async('string'), 'application/xml');
  const wb = await dom('xl/workbook.xml'), wr = await dom('xl/_rels/workbook.xml.rels');
  const wrels = {}; for (const e of wr.getElementsByTagName('Relationship')) wrels[e.getAttribute('Id')] = e.getAttribute('Target');
  const out = {};
  for (const sh of wb.getElementsByTagName('sheet')) {
    const rid = sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id');
    let t = wrels[rid].replace(/^\//, ''); const path = t.startsWith('xl/') ? t : 'xl/' + t;
    const relsPath = path.replace('worksheets/', 'worksheets/_rels/') + '.rels';
    if (!z.file(relsPath)) continue;
    const urls = {}; for (const e of (await dom(relsPath)).getElementsByTagName('Relationship')) if ((e.getAttribute('Type') || '').endsWith('/hyperlink')) urls[e.getAttribute('Id')] = e.getAttribute('Target');
    const links = {};
    for (const h of (await dom(path)).getElementsByTagName('hyperlink')) {
      const m = /^L(\d+)$/.exec(h.getAttribute('ref') || ''); const id = h.getAttribute('r:id');
      if (m && urls[id]) links[+m[1]] = urls[id];
    }
    out[sh.getAttribute('name')] = links;
  }
  return out;
}

window.TRADES_API = async function () {
  let links = {};
  const [tabs, l] = await Promise.all([listTabs(), loadLinks().catch(() => ({}))]);
  links = l;
  const texts = await Promise.all(tabs.map(([, gid]) => get(`${BASE}/export?format=csv&gid=${gid}`)));
  const trades = [];
  tabs.forEach(([name], ti) => {
    parseCSV(texts[ti]).forEach((row, i) => {
      const rownum = i + 1; if (rownum === 1) return;
      while (row.length < 22) row.push('');
      const dm = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(row[4].trim()); if (!dm) return;
      const date = `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
      const risk = num(row[1]), pnl = num(row[2]); let rr = num(row[15]);
      if (rr === null && pnl !== null && risk) rr = pnl / risk;
      if (rr === null && !row[14].trim()) return;
      trades.push({
        sheet: name, n: row[0], date, time: row[6].trim() || '0:00:00', ticker: row[3].trim(), session: row[7].trim(),
        side: row[10].trim(), tvhType: row[13].trim(), result: row[14].trim(), rr: rr ?? 0, usd: pnl, risk,
        pot: num(row[16]), dirOk: row[17].trim(), tvhOk: row[18].trim(), note: row[20].trim(), link: (links[name] || {})[rownum] || '',
      });
    });
  });
  const secs = t => { const p = t.split(':').map(Number); return p[0] * 3600 + (p[1] || 0) * 60 + (p[2] || 0); };
  trades.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : secs(a.time) - secs(b.time));
  return trades;
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

// режим запуска и метка версии (для диагностики на iPad)
(() => {
  const sa = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const de = document.documentElement;
  const upd = () => { de.classList.toggle('sa', sa); de.classList.toggle('wide', innerWidth >= 700); };
  upd(); addEventListener('resize', upd);
  document.addEventListener('DOMContentLoaded', () => {
    const h = document.querySelector('h1'); if (!h) return;
    const m = document.createElement('small'); m.style.cssText = 'font-weight:400;color:#8794a6;margin-left:8px;font-size:11px';
    m.textContent = 'v25.12 16:40 · ' + (sa ? 'приложение' : 'Safari'); h.appendChild(m);
  });
})();

// Постоянные индикаторы прокрутки на сенсорных экранах (iOS не даёт стилизовать системные полосы)
(() => {
  if (!(matchMedia('(hover: none)').matches || location.hash === '#sb')) return;
  const SEL = '.scroll, .col .list, #day .dbody, .box';
  const mk = (cls, parent) => { const t = document.createElement('div'); t.className = 'sbar ' + cls; const i = document.createElement('i'); t.appendChild(i); parent.appendChild(t); return t; };
  function attach(el) {
    if (el._sb) return; el._sb = true;
    const p = el.parentElement; if (getComputedStyle(p).position === 'static') p.style.position = 'relative';
    const v = mk('v', p), h = mk('h', p);
    const upd = () => {
      const hasV = el.scrollHeight > el.clientHeight + 1, hasH = el.scrollWidth > el.clientWidth + 1;
      const L = el.offsetLeft, T = el.offsetTop, W = el.clientWidth, H = el.clientHeight;
      v.style.display = hasV ? 'block' : 'none'; h.style.display = hasH ? 'block' : 'none';
      if (hasV) {
        const len = H - (hasH ? 8 : 0) - 4, th = Math.max(28, len * H / el.scrollHeight), max = el.scrollHeight - H;
        v.style.cssText = `display:block;left:${L + W - 6}px;top:${T + 2}px;height:${len}px`;
        v.firstChild.style.cssText = `top:${(len - th) * (max ? el.scrollTop / max : 0)}px;height:${th}px`;
      }
      if (hasH) {
        const len = W - (hasV ? 8 : 0) - 4, tw = Math.max(28, len * W / el.scrollWidth), max = el.scrollWidth - W;
        h.style.cssText = `display:block;left:${L + 2}px;top:${T + H - 6}px;width:${len}px`;
        h.firstChild.style.cssText = `left:${(len - tw) * (max ? el.scrollLeft / max : 0)}px;width:${tw}px`;
      }
    };
    el.addEventListener('scroll', upd, { passive: true });
    new ResizeObserver(upd).observe(el);
    new MutationObserver(upd).observe(el, { childList: true, subtree: true });
    addEventListener('resize', upd); upd();
  }
  const scan = () => document.querySelectorAll(SEL).forEach(attach);
  document.addEventListener('DOMContentLoaded', () => { scan(); new MutationObserver(scan).observe(document.body, { childList: true }); });
})();
