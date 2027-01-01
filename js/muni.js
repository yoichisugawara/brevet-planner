// 位置から都道府県と市区町村を調べる。境界のデータはアプリに入っているので、通信せず、圏外でも使える
// 境界: 国土数値情報(行政区域データ 2025年版、CC BY 4.0)を、共同通信社 japan-choropleth の加工版からさらに間引いたもの
let M = null; const memo = new Map();
const line = s => { const o = []; let i = 0, a = 0, b = 0; const rd = () => { let r = 0, k = 0, v; do { v = s.charCodeAt(i++) - 63; r |= (v & 31) << k; k += 5; } while (v >= 32); return r & 1 ? ~(r >> 1) : r >> 1; }; while (i < s.length) { a += rd(); b += rd(); o.push(a, b); } return o; };
export function use(d) {
  const A = d.a.map(line), B = A.map(l => { const b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < l.length; i += 2) { b[0] = Math.min(b[0], l[i]); b[1] = Math.min(b[1], l[i + 1]); b[2] = Math.max(b[2], l[i]); b[3] = Math.max(b[3], l[i + 1]); } return b; });
  M = d.n.map(([p, n], i) => { const L = d.g[i].flat().map(j => j < 0 ? ~j : j), b = L.reduce((o, j) => [Math.min(o[0], B[j][0]), Math.min(o[1], B[j][1]), Math.max(o[2], B[j][2]), Math.max(o[3], B[j][3])], [1e9, 1e9, -1e9, -1e9]); const [id, K] = d.k?.[i] || ['', []], C = K.map(([c20, c10]) => ({ c20, c10, area: d.c[c10][0], office: d.c[c10][1] })), t = K[0] && d.c[K[0][1]][2]; return { pref: d.pref[p], name: n, b, arcs: L.map(j => A[j]), jma: C, tenki: t ? 'https://tenki.jp/forecast/' + (t.endsWith('/') ? t : `${t}/${+id}/1hour.html`) : '' }; }); memo.clear();
}
export const load = async () => { if (!M) { const r = await fetch('data/muni.json'); if (!r.ok) throw new Error('市区町村のデータを読めませんでした。'); use(await r.json()); } };
/** { pref, name, jma: 気象庁の区域, tenki: tenki.jpの1時間天気 } か null。境界を間引いてあるので、海沿いや橋の上では1km以内のいちばん近い所を返す */
export function muni(lat, lon) {
  if (!M || lat == null || lon == null) return null; const key = `${(+lat).toFixed(4)},${(+lon).toFixed(4)}`; if (memo.has(key)) return memo.get(key);
  const x = lon * 1e4 + .013, y = lat * 1e4 + .017, k = Math.cos(lat * Math.PI / 180); let hit = null, near = null, nd = 90;
  for (const m of M) {
    if (x < m.b[0] - 120 || x > m.b[2] + 120 || y < m.b[1] - 90 || y > m.b[3] + 90) continue; let c = false, d = 1e9;
    for (const l of m.arcs) for (let i = 2; i < l.length; i += 2) { const ax = l[i - 2], ay = l[i - 1], bx = l[i], by = l[i + 1]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c; if (hit) continue; const ux = (bx - ax) * k, uy = by - ay, vx = (x - ax) * k, vy = y - ay, L = ux * ux + uy * uy, t = L ? Math.max(0, Math.min(1, (vx * ux + vy * uy) / L)) : 0, e = Math.hypot(vx - t * ux, vy - t * uy); if (e < d) d = e; }
    if (c) { hit = m; break; } if (d < nd) { nd = d; near = m; }
  }
  const m = hit || near, r = m && { pref: m.pref, name: m.name, jma: m.jma, tenki: m.tenki }; if (memo.size > 3000) memo.clear(); memo.set(key, r); return r;
}
