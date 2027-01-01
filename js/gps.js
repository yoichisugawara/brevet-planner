// サイコンと地図サービス向けの書き出し。形式ごとの違い(FIT、TCX、GPX、KML)はここだけで扱う
import { compute, dist, hm, isControl, plainName, Track } from './core.js';
const esc = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);
const nk = s => String(s ?? '').normalize('NFKC'), one = s => String(s ?? '').replace(/\s+/g, ' ').trim(), cut = (s, n) => [...one(s)].slice(0, n).join('').trim();

// ---------- 曲がり角
// 向き: [画面や名前に使う短い字, 曲がる側(左-1 右1), FITの番号, TCXの種別]
const T = { L: ['左', -1, 6, 'Left'], R: ['右', 1, 7, 'Right'], S: ['直', 0, 8, 'Straight'], SL: ['斜左', -1, 19, 'Left'], SR: ['斜右', 1, 21, 'Right'], HL: ['鋭左', -1, 20, 'Left'], HR: ['鋭右', 1, 22, 'Right'], U: ['Uターン', 0, 23, 'Generic'] };
export function turnOf(dir) {
  const d = nk(dir).replace(/\s/g, ''); if (/Uターン|ユーターン|折り?返|u-?turn/i.test(d)) return 'U'; const l = /左|left/i.test(d), r = /右|right/i.test(d); if (l === r) return /直進|道なり|straight/i.test(d) ? 'S' : null;
  return (/鋭角|sharp/i.test(d) ? 'H' : /直進|[↖↗]|斜め?|前方|[左右]前|slight|keep|bear|道なり/i.test(d) ? 'S' : '') + (l ? 'L' : 'R');
}
const KT = { '┳': 'T字路', '┻': 'T字路', 'T': 'T字路', 'Y': 'Y字路', '╋': '十字路', '十': '十字路', '+': '十字路', '┣': '分岐', '┫': '分岐', '├': '分岐', '┤': '分岐', 'ト': '分岐' };
/** サイコンに出せる交差点の名前。信号の印や罫線の記号は言葉にする */
const spot = s => {
  let n = one(nk(String(s).replace(/[\uFE0E\uFE0F]/g, ''))); const q = n.match(/[「『［\[](.+?)[」』］\]]/); if (/^S$/i.test(n)) return '信号'; if (KT[n]) return KT[n];
  if (q && !/^(PC|CP|通過|チェック)/i.test(n)) return q[1].trim(); n = n.replace(/^S(?=\s*[^\x00-\x7f])\s*/, '').replace(/^[┣┫├┤]\s*字路/, '分岐').replace(/[┳┻╋┣┫├┤]/g, c => KT[c] + ' ').replace(/(^|\s)S(?=\s|$)/g, '$1信号'); return one(n.replace(/^[^\p{L}\p{N}(]+/u, '')) || '信号';
};
/** 曲がり角の位置を、ルートの線が実際に曲がっている所に合わせる。キューシートの距離は0.1km単位で、線の距離とも少しずれるため */
export function placeCues(p, trk) {
  const near = (a, b) => ((b - a + 540) % 360) - 180, hd = (a, b) => Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI;
  const C = [...p.cues].sort((a, b) => a.km - b.km).map(c => { const t = turnOf(c.dir); return { c, t, side: t ? T[t][1] : 0 }; });
  const find = (x, exp, w, min) => { let best = null; const m = x.c.km + exp, a = Math.max(min, m - w, .02), b = Math.min(trk.total, m + w); for (let j = Math.max(1, trk.idx(Math.max(0, a))); j < trk.pts.length - 1 && trk.D[j] <= b; j++) { const k = trk.D[j]; if (k < a) continue; const q = trk.pts[j], g = near(hd(trk.at(k - .03), q), hd(q, trk.at(k + .03))) * x.side; if (g < (/^S/.test(x.t) ? 12 : 30)) continue; const s = Math.min(g, 90) / 90 - Math.abs(k - m) / w; if (!best || s > best.s) best = { s, k }; } return best?.k ?? null; };
  // 1回目で前後のずれの傾向をつかみ、2回目はその近くだけを探す。別の角への取り違えを防ぐ
  const dev = C.map(x => { const k = x.side && x.c.km > .05 ? find(x, 0, .4, 0) : null; return k == null ? null : k - x.c.km; }), med = i => { const L = dev.map((d, j) => [d, Math.abs(j - i)]).filter(x => x[0] != null).sort((a, b) => a[1] - b[1]).slice(0, 7).map(x => x[0]).sort((a, b) => a - b); return L.length ? L[L.length >> 1] : 0; };
  let prev = 0; C.forEach((x, i) => { const e = med(i), k = x.side && x.c.km > .05 ? find(x, e, .18, prev ? prev + .005 : 0) : null; x.sure = !x.side || x.c.km <= .05 || k != null; x.km = k ?? (x.c.km <= .05 ? x.c.km : Math.min(trk.total, Math.max(prev, x.c.km + e))); prev = x.km; });
  return C;
}

// ---------- 走る順に並べた線と地点
const REST = ['休憩', '仮眠', '寄り道', '離脱', '食事', '補給', '景色'], FOOD = ['食事', '補給', 'コンビニ', '道の駅', '店'];
/** opt: detour(往復を線に入れる) cues(曲がり角) controls rests shops。d は書き出す線の上の距離(m) */
export function course(p, trk, opt = {}) {
  const o = { detour: true, cues: true, controls: true, rests: true, shops: true, ...opt }, rows = compute(p), M = [];
  const pts = [], D = []; const push = q => { const l = pts.at(-1); if (l && l[0] === q[0] && l[1] === q[1]) return; D.push(l ? D.at(-1) + dist(l, q) * 1000 : 0); pts.push([q[0], q[1], q[2] ?? null]); };
  const ds = o.detour ? p.points.filter(q => q.path?.length > 1).sort((a, b) => a.km - b.km) : [], J = []; let from = 0;
  for (const q of ds) { trk.slice(from, q.km).forEach(push); const a = D.at(-1); q.path.forEach(push); J.push({ q, km: q.km, a, b: D.at(-1) }); from = q.km; } trk.slice(from, trk.total).forEach(push);
  // 正規の距離 → 線の上の距離。after は、離脱ポイントに戻ったあと
  const way = (km, after) => { let s = 0; for (const j of J) if (j.km < km - 1e-6 || after && j.km <= km + 1e-6) s += j.b - j.a; return km / (trk.k || 1) * 1000 + s; };
  const want = t => isControl(t) ? o.controls : REST.includes(t) ? o.rests : o.shops, add = x => M.push(x);
  const lim = r => r.lim != null ? `制限${hm(r.lim)}` : '', kmt = r => Math.abs(r.act - r.km) > .049 ? `${r.act.toFixed(1)}km（正規${r.km.toFixed(1)}km）` : `${r.km.toFixed(1)}km`;
  const C = o.cues ? placeCues(p, trk) : [], used = new Set();
  for (const r of rows) {
    const q = r.q, j = J.find(j => j.q === q), c = C.find(x => !used.has(x) && Math.abs(x.c.km - r.km) < .051 && (isControl(q.type) || spot(x.c.name) === q.name)); if (!want(q.type)) { if (q.type !== '離脱' || !j) continue; }
    else { if (c) used.add(c); add({ name: q.name, type: q.type, kind: isControl(q.type) ? 'ctl' : FOOD.includes(q.type) ? 'food' : 'pt', d: way(c ? c.km : r.km), at: q.lat != null ? [q.lat, q.lon] : null, t: c?.t || null, desc: [c && c.c.dir ? c.c.dir : '', lim(r), `予定${hm(r.arr)}`, kmt(r), r.back ? `${hm(r.back.t)}にここへ戻る` : '', q.memo || ''].filter(Boolean).join(' ') }); }
    if (j && o.rests) { const t = new Track(j.q.path), L = (q.legs || []).reduce((a, b) => a + b, 0) || 1; let g = 0; for (const [i, x] of (r.outs || []).entries()) { g += q.legs[i]; if (x.s.lat == null) continue; const n = t.nearest(x.s.lat, x.s.lon, g / L * t.total); add({ name: x.s.name, type: x.s.type, kind: FOOD.includes(x.s.type) ? 'food' : 'pt', d: j.a + (n ? n.km / (t.total || 1) : g / L) * (j.b - j.a), at: [x.s.lat, x.s.lon], t: null, desc: [`予定${hm(x.arr)}`, `${x.act.toFixed(1)}km`, x.s.memo || ''].filter(Boolean).join(' ') }); } }
    else if (!j && o.rests) for (const x of r.outs || []) if (x.s.lat != null) add({ name: x.s.name, type: x.s.type, kind: 'pt', d: way(r.km), off: true, at: [x.s.lat, x.s.lon], t: null, desc: [`予定${hm(x.arr)}`, x.s.memo || ''].filter(Boolean).join(' ') });
  }
  for (const x of C) if (!used.has(x)) { const c = x.c, n = spot(c.name), road = one(c.road); add({ name: [x.t ? T[x.t][0] : '', n, road].filter(Boolean).join(' '), type: '曲がり角', kind: 'cue', d: way(x.km, true), at: null, t: x.t, desc: [c.dir, one(c.info)].filter(Boolean).join(' ') }); }
  const end = D.at(-1) || 0; M.forEach(m => m.d = Math.max(0, Math.min(end, m.d))); M.sort((a, b) => a.d - b.d);
  // 地点の位置に線の点を足し、長い直線は100mごとに点を置く。時刻で照らす機種のため、地点は必ず線の点と重ねる
  const P = [], put = (q, d) => { P.push({ lat: q[0], lon: q[1], ele: q[2], d }); return P.length - 1; }; let m = 0; const on = M.filter(x => !x.off); if (!pts.length) return { pts: P, marks: [], name: p.name };
  put(pts[0], 0); while (m < on.length && on[m].d < .5) on[m++].i = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = D[i] - D[i - 1], at = d => { const t = L ? (d - D[i - 1]) / L : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] != null && b[2] != null ? a[2] + (b[2] - a[2]) * t : a[2] ?? b[2]]; };
    const go = d => { const n = Math.floor((d - P.at(-1).d) / 100), s = P.at(-1).d, w = (d - s) / (n + 1); for (let k = 1; k <= n; k++) put(at(s + w * k), s + w * k); };
    while (m < on.length && on[m].d < D[i] - .5) { const d = on[m].d; if (d - P.at(-1).d > .5) { go(d); put(at(d), d); } on[m++].i = P.length - 1; }
    go(D[i]); put(b, D[i]); while (m < on.length && on[m].d <= D[i] + .5) on[m++].i = P.length - 1;
  }
  const v = 18 / 3.6; let t = 0; for (const [i, q] of P.entries()) { t = i ? Math.max(t + 1, Math.round(q.d / v)) : 0; q.t = t; }
  return { pts: P, marks: M, name: p.name, unsure: C.filter(x => !x.sure && !used.has(x)).map(x => x.c), turns: C.length };
}
const T0 = Date.UTC(2024, 0, 1), iso = t => new Date(T0 + t * 1000).toISOString().replace('.000', ''), ll = (a, b) => `lat="${a.toFixed(6)}" lon="${b.toFixed(6)}"`;

// ---------- GPX。地点はwpt。線の外にある店は実際の位置に置く。on なら全部を線の上に置く
export function toGPX(p, trk, opt = {}) {
  const c = course(p, trk, opt), w = c.marks.map(m => { const q = c.pts[m.i], [a, b] = m.at && (m.off || !opt.on) ? m.at : [q.lat, q.lon]; return `<wpt ${ll(a, b)}><name>${esc(one(m.name))}</name><desc>${esc(one(m.desc))}</desc><type>${esc(m.type)}</type></wpt>`; });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Brevet Planner" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${esc(p.name)}</name></metadata>\n${w.join('\n')}\n<trk><name>${esc(p.name)}</name><trkseg>\n${c.pts.map(q => `<trkpt ${ll(q.lat, q.lon)}>${q.ele != null ? `<ele>${(+q.ele).toFixed(1)}</ele>` : ''}</trkpt>`).join('\n')}\n</trkseg></trk>\n</gpx>\n`;
}
// ---------- TCX。規格で名前は10字、コース名は15字まで。全文はNotesに入れ、名前はNotesの先頭と同じにする(Ride with GPSの読み方に合わせる)
export function toTCX(p, trk, opt = {}) {
  const c = course(p, trk, opt), a = c.pts[0], z = c.pts.at(-1), pos = q => `<Position><LatitudeDegrees>${q.lat.toFixed(6)}</LatitudeDegrees><LongitudeDegrees>${q.lon.toFixed(6)}</LongitudeDegrees></Position>`, nm = esc(cut(p.name, 15) || 'Route');
  const ty = m => m.kind === 'cue' && m.t ? T[m.t][3] : m.kind === 'food' ? 'Food' : 'Generic';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2 http://www.garmin.com/xmlschemas/TrainingCenterDatabasev2.xsd">\n<Folders><Courses><CourseFolder Name="Courses"><CourseNameRef><Id>${nm}</Id></CourseNameRef></CourseFolder></Courses></Folders>\n<Courses><Course><Name>${nm}</Name>\n<Lap><TotalTimeSeconds>${z.t}</TotalTimeSeconds><DistanceMeters>${z.d.toFixed(1)}</DistanceMeters><BeginPosition>${pos(a).slice(10, -11)}</BeginPosition><EndPosition>${pos(z).slice(10, -11)}</EndPosition><Intensity>Active</Intensity></Lap>\n<Track>\n${c.pts.map(q => `<Trackpoint><Time>${iso(q.t)}</Time>${pos(q)}${q.ele != null ? `<AltitudeMeters>${(+q.ele).toFixed(1)}</AltitudeMeters>` : ''}<DistanceMeters>${q.d.toFixed(1)}</DistanceMeters></Trackpoint>`).join('\n')}\n</Track>\n${c.marks.filter(m => !m.off).map(m => { const q = c.pts[m.i]; return `<CoursePoint><Name>${esc(cut(m.name, 10))}</Name><Time>${iso(q.t)}</Time>${pos(q)}<PointType>${ty(m)}</PointType><Notes>${esc([...one(m.name + ' ' + m.desc)].slice(0, 200).join(''))}</Notes></CoursePoint>`; }).join('\n')}\n</Course></Courses>\n</TrainingCenterDatabase>\n`;
}
// ---------- FIT(コース)。数字の意味はGarminのFIT Profileによる
const CRC = [0, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
export const crc16 = (b, c = 0) => { for (const x of b) { c = (c >> 4) & 0xfff ^ CRC[c & 15] ^ CRC[x & 15]; c = (c >> 4) & 0xfff ^ CRC[c & 15] ^ CRC[x >> 4]; } return c; };
export function toFIT(p, trk, opt = {}) {
  const c = course(p, trk, opt), out = [], enc = new TextEncoder(), E = T0 / 1000 - 631065600, now = Math.floor(Date.now() / 1000) - 631065600;
  const SZ = { e: [1, 0], u8: [1, 2], u16: [2, 0x84], s32: [4, 0x85], u32: [4, 0x86], u32z: [4, 0x8c] }, text = (s, n) => { let t = ''; for (const ch of one(s)) { if (enc.encode(t + ch).length > n - 1) break; t += ch; } const b = new Uint8Array(n); b.set(enc.encode(t.trim())); return b; };
  // 定義: [項目番号, 型]。型が数なら、その長さの文字列
  const def = (l, g, F) => { out.push(0x40 | l, 0, 0, g & 255, g >> 8, F.length); for (const [n, t] of F) out.push(n, ...(typeof t === 'number' ? [t, 7] : SZ[t])); return v => { out.push(l); F.forEach(([, t], i) => { if (typeof t === 'number') return out.push(...text(v[i], t)); const n = SZ[t][0]; let x = Math.round(v[i]) >>> 0; for (let k = 0; k < n; k++) { out.push(x & 255); x >>>= 8; } }); }; };
  const sc = d => d * 2 ** 31 / 180, a = c.pts[0], z = c.pts.at(-1), ele = c.pts.every(q => q.ele != null);
  def(0, 0, [[0, 'e'], [1, 'u16'], [2, 'u16'], [3, 'u32z'], [4, 'u32']])([6, 255, 1, now || 1, now]);
  def(1, 31, [[4, 'e'], [5, 46]])([2, p.name || 'Route']);
  def(2, 19, [[253, 'u32'], [2, 'u32'], [3, 's32'], [4, 's32'], [5, 's32'], [6, 's32'], [7, 'u32'], [8, 'u32'], [9, 'u32']])([E + z.t, E, sc(a.lat), sc(a.lon), sc(z.lat), sc(z.lon), z.t * 1000, z.t * 1000, z.d * 100]);
  const ev = def(3, 21, [[253, 'u32'], [0, 'e'], [1, 'e'], [4, 'u8']]); ev([E, 0, 0, 0]);
  const rec = def(4, 20, [[253, 'u32'], [0, 's32'], [1, 's32'], [5, 'u32'], ...(ele ? [[2, 'u16']] : [])]); for (const q of c.pts) rec([E + q.t, sc(q.lat), sc(q.lon), q.d * 100, ...(ele ? [Math.max(0, (q.ele + 500) * 5)] : [])]);
  const M = c.marks.filter(m => !m.off); if (M.length) { const cp = def(5, 32, [[254, 'u16'], [1, 'u32'], [2, 's32'], [3, 's32'], [4, 'u32'], [5, 'e'], [6, 49]]); M.forEach((m, i) => { const q = c.pts[m.i]; cp([i, E + q.t, sc(q.lat), sc(q.lon), q.d * 100, m.kind === 'cue' && m.t ? T[m.t][2] : m.kind === 'food' ? 4 : 0, m.name]); }); }
  ev([E + z.t, 0, 9, 0]);
  const n = out.length, h = [14, 0x20, 2132 & 255, 2132 >> 8, n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24, 46, 70, 73, 84], hc = crc16(h), all = new Uint8Array(n + 16); all.set([...h, hc & 255, hc >> 8]); all.set(out, 14); const fc = crc16(all.subarray(0, n + 14)); all.set([fc & 255, fc >> 8], n + 14); return all;
}
// ---------- KML(Googleマイマップ)。フォルダとMultiGeometryは読まれないので、線と地点を並べるだけにする
const COL = { ctl: 'ff1a1ad0', food: 'ff0a7ae6', cue: 'ff808080', pt: 'ff3c8c1e' };
export function toKML(p, trk, opt = {}) {
  const c = course(p, trk, { ...opt, detour: false }), pt = (a, b) => `${b.toFixed(6)},${a.toFixed(6)}`, line = (n, id, L) => `<Placemark><name>${esc(n)}</name><styleUrl>#${id}</styleUrl><LineString><tessellate>1</tessellate><coordinates>${L.map(q => pt(q[0], q[1])).join(' ')}</coordinates></LineString></Placemark>`;
  const outs = opt.detour === false ? [] : p.points.filter(q => q.path?.length > 1);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(p.name)}</name>\n<Style id="line"><LineStyle><color>ffd66000</color><width>5</width></LineStyle></Style><Style id="out"><LineStyle><color>ffb4329b</color><width>5</width></LineStyle></Style>${Object.entries(COL).map(([k, v]) => `<Style id="${k}"><IconStyle><color>${v}</color><Icon><href>https://www.gstatic.com/mapspro/images/stock/503-wht-blank_maps.png</href></Icon></IconStyle></Style>`).join('')}\n${line(p.name, 'line', trk.pts)}\n${outs.map(q => line(`${q.name}からの往復`, 'out', q.path)).join('\n')}\n${c.marks.map(m => { const q = c.pts[m.i], [a, b] = m.at || [q.lat, q.lon]; return `<Placemark><name>${esc(one(m.name))}</name><description>${esc(one(m.desc))}</description><styleUrl>#${m.kind}</styleUrl><Point><coordinates>${pt(a, b)}</coordinates></Point></Placemark>`; }).join('\n')}\n</Document></kml>\n`;
}

// ---------- 機種ごとの形式。f は [形式, 補足] で先頭がおすすめ、h は入れ方、t は曲がり角や地点の出方(確かめた範囲)。on は地点を線の上に置く、max は地点の上限
const CUE0 = '公式の資料では、ファイルの曲がり角を案内に使うかを確かめられませんでした。', BYAPP = a => ['書き出したファイルをスマホに保存します。', `${a}で読み込みます。`, 'アプリからサイコンへ送ります。'];
export const FMT = { fit: ['FIT', toFIT, 'application/octet-stream'], tcx: ['TCX', toTCX, 'application/vnd.garmin.tcx+xml'], gpx: ['GPX', toGPX, 'application/gpx+xml'], kml: ['KML', toKML, 'application/vnd.google-earth.kml+xml'] };
export const DEV = {
  wahoo: { n: 'Wahoo（ELEMNT ACE、ROAM、BOLT）', f: [['fit', ''], ['tcx', 'FITで曲がり角が出ないとき'], ['gpx', '地点を地図に印で出したいとき']], h: ['書き出したファイルを、スマホのWahooアプリで開きます。', '読み込んだルートを、ELEMNTに送ります。'], t: '曲がり角と地点を、案内の点として入れます。いつもRide with GPSから入れているときは、「使うもの」でRide with GPSを選ぶ方法もあります。' },
  rwgps: { n: 'Ride with GPS', f: [['tcx', '曲がり角と交差点名を残す'], ['gpx', '地点をPOIにする']], h: ['Ride with GPSのアップロードの画面で、書き出したファイルを選びます。', 'ルートとして保存し、キューシートを見比べます。', 'いつもの方法でサイコンへ送ります。'], t: '利用者の報告では、TCXの曲がり角はキューシートに、GPXの地点はPOIになります。公式の説明では確かめられていないので、読み込んだあとに見比べてください。' },
  garmin: { n: 'Garmin Edge（パソコンとUSB）', f: [['fit', ''], ['tcx', 'FITを読めないとき'], ['gpx', '標準の形式。矢印は出ない機種があります']], h: ['EdgeをUSBでパソコンにつなぎます。', '書き出したファイルを、Edgeの「Garmin」の中の「NewFiles」に入れます。', '取り外して電源を入れ、コースの一覧で選びます。'], t: '曲がり角と地点は「コースポイント」になります。名前は、機種により10文字ほどで切れます。Edgeのターンガイダンスを入れたままだと、案内が二重に出ることがあります。' },
  gconnect: { n: 'Garmin Edge（スマホのGarmin Connect）', f: [['gpx', '']], on: true, h: ['書き出したファイルを、スマホのGarmin Connectで開きます。', 'コースとして保存し、Edgeへ送ります。'], t: 'ルート上の地点はコースポイントに変わるという報告がありますが、向きの矢印は出ません。TCXは曲がり角が消え、FITは本体で開けないという報告があるため、GPXにしています。矢印も出したいときは、パソコンとUSBで入れてください。' },
  karoo: { n: 'Hammerhead Karoo', f: [['tcx', 'Ride with GPSに読み込む'], ['gpx', '直接読み込む（線だけ）']], h: ['Ride with GPSに、書き出したTCXを読み込みます。', 'HammerheadとRide with GPSをつなぎ、同期します。'], t: '利用者の報告では、直接読み込んだGPXの地点は消えます。' },
  bryton: { n: 'Bryton', f: [['gpx', '']], h: BYAPP('Bryton Activeアプリ'), t: '説明書にあるのはGPXの読み込みです。地点は、アプリの「POI」でも足せます。' + CUE0 },
  igps: { n: 'iGPSPORT', f: [['gpx', ''], ['tcx', 'iGS60、iGS618、iGS620'], ['fit', 'iGS60、iGS618、iGS620']], h: BYAPP('iGPSPORTのアプリ'), t: '共有の画面から開けないときは、アプリの中から読み込むと通るという報告があります。' + CUE0 },
  magene: { n: 'Magene', f: [['gpx', '']], h: BYAPP('OnelapFitアプリ'), t: '説明書にあるのはGPXの読み込みです。' + CUE0 },
  coros: { n: 'COROS DURA', f: [['gpx', '']], max: 200, h: BYAPP('COROSアプリ'), t: '公式の案内にあるのはGPXで、地点は200個未満がすすめられています。' + CUE0 },
  xoss: { n: 'XOSS', f: [['gpx', '']], h: BYAPP('XOSSアプリのRoutebook'), t: '公式の案内にあるのはGPXです。' + CUE0 },
  cycplus: { n: 'CYCPLUS', f: [['gpx', '']], h: BYAPP('CYCPLUS Fitアプリ'), t: 'アプリの更新履歴に、GPXの読み込みと、ルートの曲がる案内の追加が載っています。' + CUE0 },
  lezyne: { n: 'Lezyne', f: [['tcx', ''], ['gpx', '線だけ']], h: BYAPP('GPS Ally+アプリ'), t: '読み込むときに「Notes」を選ぶと、交差点名が省かれずに出ます。' },
  other: { n: 'そのほかのサイコン', f: [['gpx', '多くの機種が読める形式'], ['tcx', '曲がり角の案内も入る形式'], ['fit', '曲がり角の案内も入る形式']], h: ['その機種の説明書で、読める形式を確かめます。', 'FITかTCXが読めるなら、そちらを選びます。', '読めないときはGPXを選びます。'], t: 'GPXは、線だけを読み、曲がり角と地点を使わない機種があります。' },
  google: { n: 'Googleマイマップ', f: [['kml', ''], ['gpx', '標準の形式']], map: true, h: ['パソコンのブラウザでGoogleマイマップを開き、新しい地図を作ります。', '「インポート」で、書き出したファイルを選びます。'], t: 'ルートの線と地点を見るための地図です。この線のとおりに道案内はしません。Googleマップの案内は、道をGoogleが選びます。' } };
