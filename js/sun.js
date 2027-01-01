// 太陽の高さと、走る間の夜の区間
import { timeAt, rideMin } from './core.js';
/** 太陽の高さ(度)。ms=時刻 */
export function sunAlt(ms, lat, lon) { const r = Math.PI / 180, d = ms / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * r, q = 280.459 + .98564736 * d, L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = (23.439 - 3.6e-7 * d) * r, ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), H = (280.46061837 + 360.98564736629 * d + lon) * r - ra; return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(H)) / r; }
/** 日の入りから日の出まで。太陽の上の端が地平線に隠れている間 */
export const isNight = (ms, lat, lon) => sunAlt(ms, lat, lon) < -.833;
/** 夜に走る区間。[{ a, b, ta, tb, min, set, rise }] set/rise=区間の端が日の入り/日の出なら、その時刻。min=走る時間だけ */
export function nightRuns(p, trk, rows, d0, step = .5) {
  if (!Number.isFinite(d0)) return []; const n = Math.max(1, Math.round(p.total / step)), o = []; let pv = null;
  for (let i = 0; i <= n; i++) {
    const k = p.total * i / n, t = i === n ? rows.at(-1)?.arr ?? timeAt(p, rows, k) : timeAt(p, rows, k), c = trk.at(k), f = t => isNight(d0 + t * 6e4, c[0], c[1]), v = f(t), l = o.at(-1);
    if (pv && v !== pv.v) { let x = pv.t, y = t; while (y - x > .2) { const m = (x + y) / 2; f(m) === pv.v ? x = m : y = m; } /* 境目の距離。休憩中なら、その地点 */ let a = pv.k, b = k; while (b - a > .01) { const m = (a + b) / 2; timeAt(p, rows, m) <= y ? a = m : b = m; } if (v) o.push({ a, ta: y, set: y }); else Object.assign(l, { b: a, tb: y, rise: y }); } else if (!pv && v) o.push({ a: 0, ta: t });
    pv = { k, t, v };
  }
  const l = o.at(-1); if (l && l.b == null) Object.assign(l, { b: p.total, tb: pv.t }); return o.map(x => ({ ...x, min: rideMin(p, x.a, x.b) }));
}
