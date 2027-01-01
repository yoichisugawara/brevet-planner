// Excel(.xlsx)を読むだけの小さな部品
async function inflate(u8) { const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }
export async function unzip(buf, re = /\.(xml|rels)$/) {
  const v = new DataView(buf), u = new Uint8Array(buf); let e = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Excel(.xlsx)として読めないファイルです。');
  const n = v.getUint16(e + 10, true); let o = v.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < n; i++) {
    if (v.getUint32(o, true) !== 0x02014b50) break;
    const m = v.getUint16(o + 10, true), cs = v.getUint32(o + 20, true), us = v.getUint32(o + 24, true), nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true), lo = v.getUint32(o + 42, true);
    const name = new TextDecoder().decode(u.subarray(o + 46, o + 46 + nl)), d = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
    if (re.test(name) && us < 40e6) out[name] = async () => new TextDecoder().decode(m === 8 ? await inflate(u.subarray(d, d + cs)) : u.subarray(d, d + cs));
    o += 46 + nl + xl + cl;
  }
  return out;
}
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
const T = (e, n) => [...e.getElementsByTagNameNS('*', n)];
// 取り消し線の文字は、主催者がやめた内容なので読まない
const cut = e => T(e, 'strike').some(k => !/^(0|false)$/.test(k.getAttribute('val') || ''));
const text = e => T(e, 't').filter(t => t.parentNode.localName !== 'rPh' && !(t.parentNode.localName === 'r' && cut(t.parentNode))).map(t => t.textContent).join('');
export async function readXlsx(buf) {
  const z = await unzip(buf); if (!z['xl/workbook.xml']) throw new Error('Excel(.xlsx)として読めないファイルです。');
  const ss = z['xl/sharedStrings.xml'] ? T(xml(await z['xl/sharedStrings.xml']()), 'si').map(text) : [];
  const rel = {}; if (z['xl/_rels/workbook.xml.rels']) T(xml(await z['xl/_rels/workbook.xml.rels']()), 'Relationship').forEach(r => rel[r.getAttribute('Id')] = r.getAttribute('Target'));
  let off = []; if (z['xl/styles.xml']) { const d = xml(await z['xl/styles.xml']()), F = T(d, 'fonts')[0], X = T(d, 'cellXfs')[0]; if (F && X) { const k = T(F, 'font').map(cut); off = T(X, 'xf').map(x => !!k[+x.getAttribute('fontId')]); } }
  const out = [];
  for (const s of T(xml(await z['xl/workbook.xml']()), 'sheet')) {
    const id = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'); let f = rel[id]; if (!f) continue; f = f.startsWith('/') ? f.slice(1) : 'xl/' + f; if (!z[f]) continue;
    const rows = [];
    for (const r of T(xml(await z[f]()), 'row')) { const ri = +r.getAttribute('r') - 1; if (ri > 20000) break; const row = rows[ri] = [];
      for (const c of T(r, 'c')) { const a = (c.getAttribute('r') || '').match(/^[A-Z]+/); if (!a) continue; let ci = 0; for (const ch of a[0]) ci = ci * 26 + ch.charCodeAt(0) - 64; if (ci > 200 || off[+c.getAttribute('s')]) continue; const t = c.getAttribute('t'), v = T(c, 'v')[0]?.textContent; row[ci - 1] = t === 's' ? ss[+v] : t === 'inlineStr' ? text(c) : v ?? null; } }
    out.push({ name: s.getAttribute('name'), rows: Array.from(rows, r => r || []) });
  }
  return out;
}
/** CSV も同じ形で返す */
export function readCsv(t) { const rows = [[]]; let c = '', q = false; for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += x; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === ',' || x === '\t') { rows.at(-1).push(c); c = ''; } else if (x === '\n') { rows.at(-1).push(c.replace(/\r$/, '')); c = ''; rows.push([]); } else c += x; } rows.at(-1).push(c); return [{ name: 'CSV', rows }]; }
