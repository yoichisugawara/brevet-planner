// 標高、地点、天気、雨、風、気温、昼夜を、同じ距離の目盛りで並べた横長の図
import { mark } from './icon.js'; import * as C from './core.js'; import * as SV from './services.js';
const h = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), wid = s => [...s].reduce((n, c) => n + (c > '\u2000' ? 12 : 7.5), 8), NV = '#27305C';
/** 時刻 t にいる距離 */
const cut = s => s.length > 7 ? s.slice(0, 6) + '…' : s;
export function kmAt(p, rows, t) { let a = 0, b = p.total; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; C.timeAt(p, rows, m) <= t ? a = m : b = m; } return a; }
/** W=図の幅、eh=標高の高さ、lab=名前の段数、nights=sun.jsのnightRuns、day=その日数あとの日付の文字、WT=風の色 */
export function elevChart({ p, trk, rows, W, eh, lab, nights, day, WT }) {
  const T = p.total, wx = !!p.weather, x = k => +(k / T * W).toFixed(1), at = k => C.wxAt(p, k, C.timeAt(p, rows, k)), s = [], tx = (X, y, t, c, a = 'middle', f = '') => s.push(`<text x="${X}" y="${y}" class="${c}" text-anchor="${a}"${f ? ` style="fill:${f}"` : ''}>${t}</text>`);
  const Y = { el: 28 + lab * 15 + 15 }; Y.sky = Y.el + eh + 4; Y.rain = Y.sky + 26; Y.wind = Y.rain + 40; Y.temp = Y.wind + 44; Y.km = wx ? Y.temp + 42 : Y.sky; const H = Y.km + 18;
  for (const r of nights) s.push(`<rect x="${x(r.a)}" y="18" width="${Math.max(0, x(r.b) - x(r.a))}" height="${Y.km - 18}" fill="${NV}" opacity=".26"/>`);
  for (const y of wx ? [Y.sky, Y.rain, Y.wind, Y.temp, Y.km] : [Y.km]) s.push(`<path d="M0 ${y - 2}H${W}" stroke="#C9CDD6"/>`);
  // 時刻
  const t0 = rows[0]?.dep ?? p.start, t1 = rows.at(-1).arr, st = [60, 120, 180, 360, 720].find(m => W / ((t1 - t0) / m) >= 42) || 1440; let lt = -99;
  for (let t = Math.ceil(t0 / st) * st; t < t1; t += st) { const X = x(kmAt(p, rows, t)); if (X < 18 || X > W - 18 || X - lt < 38) continue; lt = X; s.push(`<path d="M${X} 14V18" stroke="#6E6E73"/>`); tx(X, 11, t % 1440 === 0 && day(t / 1440) || C.hm(t), 't'); }
  const ks = [5, 10, 20, 50, 100, 200].find(v => x(v) > 44) || 500; for (let k = 0; k < T && x(k) <= W - 30; k += ks) { s.push(`<path d="M${x(k)} ${Y.km - 2}V${Y.km + 3}" stroke="#6E6E73"/>`); tx(x(k) + (k ? 0 : 1), Y.km + 15, k || '0km', 't', k ? 'middle' : 'start'); }
  // 標高。上の17pxは、日の出と日の入りの札のために空ける
  const E = []; for (let i = 0; i <= W; i += 2) E.push(trk.at(i / W * T)[2]); const has = E.some(e => e != null), lo = Math.min(0, ...E.map(e => e ?? 0)), mx = Math.max(50, Math.ceil(Math.max(0, ...E.map(e => e ?? 0)) / 50) * 50), gs = mx <= 200 ? 50 : mx <= 500 ? 100 : mx <= 1000 ? 250 : 500, ey = e => +(Y.el + eh - 2 - ((e ?? 0) - lo) / (mx - lo) * (eh - 26)).toFixed(1), EL = [];
  if (has) { for (let m = gs; m <= mx; m += gs) { EL.push([m, ey(m)]); s.push(`<path d="M0 ${ey(m)}H${W}" stroke="#AEB4C0" stroke-dasharray="2 4"/>`); } const L = E.map((e, i) => `${i * 2} ${ey(e)}`).join('L'); s.push(`<path d="M0 ${Y.el + eh - 2}L${L}V${Y.el + eh - 2}Z" fill="#8FA88A"/><path d="M${L}" fill="none" stroke="#3F5F3A" stroke-width="1.5"/>`); }
  // 地点。チェックを先に置き、重なる店は省く
  const lu = Array.from({ length: lab }, () => []), iu = [], pr = r => ['スタート', 'ゴール'].includes(r.q.type) ? 3 : C.isControl(r.q.type) ? 2 : 1;
  for (const r of [...rows].sort((a, b) => pr(b) - pr(a))) {
    const q = r.q, X = Math.min(W - 11, Math.max(11, x(r.km))), c = pr(r) > 1, m = mark(q.type, q.name, '#5F5F66'), t = { スタート: 'S', ゴール: 'G', 有人: '有', フォト: '写' }[q.type] || 'PC', ic = Y.el - 14; if (!c && iu.some(u => Math.abs(u - X) < 20)) continue; iu.push(X);
    s.push(`<path d="M${x(r.km)} ${ic + 10}V${ey(trk.at(r.km)[2])}" stroke="${c ? '#0060D0' : m.c}" stroke-width="${c ? 2 : 1.2}"/>`, c ? `<rect x="${X - 11}" y="${ic - 10}" width="22" height="20" rx="5" fill="${t === 'S' ? '#1E7B34' : t === 'G' ? '#1C1C1E' : '#0060D0'}" stroke="#fff"/><text x="${X}" y="${ic + 4.5}" text-anchor="middle" class="b" style="fill:#fff">${t}</text>` : `<circle cx="${X}" cy="${ic}" r="9" fill="#fff" stroke="${m.c}" stroke-width="2.5"/><text x="${X}" y="${ic + 4}" text-anchor="middle" class="e">${m.e}</text>`);
    const nm = c ? q.name.match(/^PC\s?\d+/i)?.[0] || ({ スタート: 'スタート', ゴール: 'ゴール' })[q.type] || cut(q.name) : m.s || cut(q.name), lb = c ? `${nm} ${C.hm(r.arr)}` : nm, w = wid(lb), an = X < w / 2 ? 'start' : X > W - w / 2 ? 'end' : 'middle', L = an === 'start' ? 0 : an === 'end' ? W - w : X - w / 2;
    for (let n = 0; n < lab; n++) if (!lu[n].some(([a, b]) => L < b && L + w > a)) { lu[n].push([L, L + w]); tx(an === 'start' ? 1 : an === 'end' ? W - 1 : X, ic - 14 - n * 15, h(lb), c ? 'b' : 'n', an); break; }
  }
  if (wx) {
    for (const r of SV.skyRuns(p, rows, Math.max(.5, T / 400))) if (r.t) { const w = x(r.b) - x(r.a); s.push(`<rect x="${x(r.a)}" y="${Y.sky}" width="${w + .5}" height="20" fill="${SV.SKY[r.t]}"/>`); if (w > wid(r.t)) tx((x(r.a) + x(r.b)) / 2, Y.sky + 14.5, r.t, 'b', 'middle', ['雨', '強めの雨'].includes(r.t) ? '#fff' : ''); }
    const bw = Math.max(5, x(2.5)); let la = -99; for (let X = 0; X < W - 1; X += bw) { const w = at((X + bw / 2) / W * T); if (!w?.rain) continue; const hh = Math.min(26, 3 + w.rain / 5 * 24); s.push(`<rect x="${X.toFixed(1)}" y="${(Y.rain + 34 - hh).toFixed(1)}" width="${(Math.min(bw, W - X) - 1).toFixed(1)}" height="${hh.toFixed(1)}" fill="${SV.SKY[SV.skyOf(w)]}" stroke="#24508F" stroke-width=".5"/>`); const M = X + bw / 2; if (M - la > 46 && M > 12 && M < W - 12) { la = M; tx(M.toFixed(1), (Y.rain + 31 - hh).toFixed(1), w.rain.toFixed(1), 'n'); } }
    for (const r of SV.coreRuns(p, trk, rows, Math.max(1, T / 200))) if (r.t) { const u = r.s ? 9 : 5; s.push(`<rect x="${x(r.a)}" y="${Y.wind + 5 - u / 2}" width="${x(r.b) - x(r.a) + .5}" height="${u}" fill="${WT[r.t]}"/>`); }
    for (let X = 26; X < W - 22; X += 52) { const k = X / W * T, w = at(k); if (!w || w.wd == null) continue; const br = trk.bearing(Math.max(0, k - 2.5), 5); s.push(`<g transform="translate(${X - 12} ${Y.wind + 25}) rotate(${Math.round((w.wd + 270 - br + 720) % 360)}) scale(${(.75 + Math.min(12, w.ws) / 16).toFixed(2)})"><path d="M0 -10L6 -2H2V10H-2V-2H-6Z" fill="${WT[C.relWind(br, w.wd)]}"/></g>`); tx(X + 5, Y.wind + 30, Math.round(w.ws) + 'm', 'b', 'start'); }
    const tp = []; for (let i = 0; i <= W; i += 6) tp.push(at(i / W * T)?.temp ?? null); const sm = tp.map((v, i) => { const a = v == null ? [] : tp.slice(Math.max(0, i - 5), i + 6).filter(y => y != null); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; }), ok = sm.filter(v => v != null);
    if (ok.length) { const a = Math.min(...ok), b = Math.max(...ok), ty = v => +(Y.temp + 34 - (b - a < .5 ? .5 : (v - a) / (b - a)) * 18).toFixed(1); let d = '', on = false; sm.forEach((v, i) => { if (v == null) { on = false; return; } d += `${on ? 'L' : 'M'}${i * 6} ${ty(v)}`; on = true; }); s.push(`<path d="${d}" fill="none" stroke="#B3261E" stroke-width="2"/>`); for (let X = 30; X < W - 14; X += 70) { const v = sm[Math.round(X / 6)]; if (v != null) tx(X, ty(v) - 4, Math.round(v) + '℃', 'n'); } }
  }
  let ls = -999; for (const [X, t, up] of nights.flatMap(r => [r.set != null && [x(r.a), r.set, false], r.rise != null && [x(r.b), r.rise, true]]).filter(Boolean)) {
    s.push(`<path d="M${X} 18V${Y.km - 2}" stroke="${NV}" stroke-dasharray="3 3"/>`); const t2 = `${up ? '日の出' : '日の入り'} ${C.hm(t)}`, w = wid(t2) + 2, L = X + 3 + w > W ? X - 3 - w : X + 3; if (L < ls) continue; ls = L + w;
    s.push(`<rect x="${L}" y="${Y.el + 1}" width="${w}" height="17" rx="4" fill="${up ? '#fff' : NV}" opacity=".93"/>`); tx(L + w / 2, Y.el + 13.5, t2, 'b', 'middle', up ? '' : '#fff'); }
  s.push(`<g data-cur><path d="M0 18V${Y.km - 2}" stroke="#E5484D" stroke-width="2"/><circle cy="0" r="5" fill="#E5484D" stroke="#fff" stroke-width="2"/></g>`);
  const g = [['標高', 20 + lab * 15], ...wx ? [['天気', Y.sky + 2], ['雨', Y.rain + 4, 'mm/時'], ['風', Y.wind + 4, '右が前'], ['気温', Y.temp + 10]] : []].map(([t, y, n]) => `<div style="top:${y}px">${t}${n ? `<small>${n}</small>` : ''}</div>`).join('') + EL.map(([m, y]) => `<div class="m" style="top:${y - 7}px">${m}m</div>`).join('');
  return { svg: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s.join('')}</svg>`, H, gut: g, x, y: k => ey(trk.at(k)[2]), has };
}
