// 公開のGoogleスプレッドシートを、画面から直接読む。見た目どおりの表(htmlview)を使う。CSVの出力は、数字の列にある見出しや文字が抜けるため使わない
const BASE = 'https://docs.google.com/spreadsheets/d/';
export function parseSheets(text) { const o = []; for (const m of String(text).matchAll(/docs\.google\.com\/(?:a\/[^/\s]+\/)?spreadsheets\/(?:u\/\d+\/)?d\/(e\/)?([A-Za-z0-9_-]{20,120})([^\s]*)/g)) { const id = (m[1] || '') + m[2], g = m[3].match(/[?&#]gid=(\d{1,12})/); if (!o.some(x => x.id === id)) o.push({ id, gid: g?.[1] || '' }); } return o; }
export const sheetUrl = u => `${BASE}${u.id}/${u.id.startsWith('e/') ? 'pubhtml' : 'htmlview'}`;
const js = s => { try { return JSON.parse(`"${s.replace(/\\x([0-9a-f]{2})/gi, '\\u00$1').replace(/\\([^"\\/bfnrtu])/g, '$1')}"`); } catch { return s; } };
/** 最初のページから、表の名前とシートの番号を取り出す */
export function parseIndex(html) { const t = new DOMParser().parseFromString(html, 'text/html').querySelector('title')?.textContent || ''; return { title: t.replace(/\s+-\s+Google\s*(Drive|Sheets|スプレッドシート|ドライブ|スプレッドシート)\s*$/i, '').trim().slice(0, 100), tabs: [...html.matchAll(/items\.push\(\{\s*name:\s*"((?:[^"\\]|\\.)*)"[^}]*?\bgid:\s*"(\d+)"/g)].map(m => ({ name: js(m[1]).slice(0, 60), gid: m[2] })) }; }
/** 表を行の配列に戻す。結合したセルは、左上だけに値を置く */
export function parseTable(html) {
  const d = new DOMParser().parseFromString(html, 'text/html'), out = []; for (const e of [...d.querySelectorAll('br')]) e.replaceWith('\n'); let down = [];
  // 取り消し線の文字は、主催者がやめた内容なので読まない
  const off = [...d.querySelectorAll('style')].flatMap(s => [...s.textContent.matchAll(/([^{}]+)\{([^}]*line-through[^}]*)\}/g)].flatMap(m => m[1].match(/\.s\d+/g) || [])); for (const e of [...d.querySelectorAll('td span, td s, td strike')]) if (e.localName !== 'span' || /line-through/.test(e.getAttribute('style') || '')) e.remove();
  for (const r of d.querySelectorAll('table.waffle tr')) { const C = [...r.children].filter(c => c.localName === 'td' && !/freezebar/.test(c.className)); if (!C.length) continue; const row = [], nx = []; let i = 0; const skip = () => { while (down[i] > 0) { nx[i] = down[i] - 1; row[i++] = ''; } };
    for (const c of C) { skip(); const w = Math.min(100, +c.getAttribute('colspan') || 1), n = +c.getAttribute('rowspan') || 1, v = off.some(k => c.classList.contains(k.slice(1))) ? '' : c.textContent.replace(/\u00a0/g, ' ').trim(); for (let k = 0; k < w; k++) { row[i] = k ? '' : v; if (n > 1) nx[i] = n - 1; i++; } } skip(); down = nx; out.push(row); if (out.length > 20000) break; }
  return out;
}
const NO = 'このスプレッドシートを読めませんでした。通信を確かめてください。閲覧が「リンクを知っている全員」になっていないシートは、URLからは読めません。その場合は、Excel（.xlsx）で保存して、ファイルで入れてください。';
async function get(u) { const c = new AbortController(), t = setTimeout(() => c.abort(), 30000); try { const r = await fetch(u, { credentials: 'omit', signal: c.signal, referrerPolicy: 'strict-origin-when-cross-origin' }); if (r.status === 404) throw new Error('スプレッドシートが見つかりませんでした。URLを確かめてください。'); if (!r.ok) throw new Error(NO); return await r.text(); } catch (e) { throw /[ぁ-ん]/.test(e.message) ? e : new Error(NO); } finally { clearTimeout(t); } }
/** { title, url, sheets: [{ name, rows }] } */
export async function fetchSheet(u) {
  const url = sheetUrl(u), x = parseIndex(await get(url)), T = (x.tabs.length ? x.tabs : [{ name: '', gid: u.gid || '0' }]).slice(0, 20), sheets = [];
  for (let i = 0; i < T.length; i += 4) sheets.push(...await Promise.all(T.slice(i, i + 4).map(async t => ({ name: t.name, rows: parseTable(await get(`${url}/sheet?headers=true&gid=${t.gid}`)) }))));
  return { title: x.title || 'スプレッドシート', url, sheets };
}
