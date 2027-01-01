// チェーン店の公式の店舗一覧(All the Places、CC0)。0.5度ごとのファイルを、ルートが通るところだけ読む。作り方は shops.py
import { dist } from './core.js';
const CH = [['セブン-イレブン', /セブン[-‐－ー・]?\s*イレブン|7-?eleven|^セブン(?!ヴォ)/i], ['ファミリーマート', /ファミリー?\s*マート|ファミマ|family\s*mart/i], ['ローソンストア100', /ローソンストア100|LAWSON STORE 100/i], ['ナチュラルローソン', /ナチュラルローソン|natural lawson/i], ['ローソン', /ローソン|lawson/i], ['ミニストップ', /ミニストップ|ministop/i], ['デイリーヤマザキ', /(?:ニュー)?デイリーヤマザキ|ヤマザキデイリー(?:ストア)?ー?|デイリーストア/i], ['セイコーマート', /セイコーマート|セコマ|seicomart/i], ['ポプラ', /ポプラ/], ['NewDays', /new\s*days|ニューデイズ/i], ['吉野家', /吉野家/], ['松屋', /(?:^|[\s　])松屋/]];
const GY = ['吉野家', '松屋'], BIG = CH.map(c => c[0]).filter(c => !GY.includes(c));
/** 名前からチェーンを見分ける。{ k: 正式なチェーン名, t: 名前の中の表記, i: 位置 } */
export function chain(name) { const s = String(name || ''); for (const [k, r] of CH) { const m = s.match(r); if (m) return { k, t: m[0], i: m.index }; } return null; }
const norm = s => String(s || '').normalize('NFKC').replace(/[\s　・]/g, '').replace(/店$/, ''), sideOf = s => (s.match(/[（(]((?:左|右)[^）)]*)[）)]\s*$/) || [''])[0];
/** 名前に支店名が入っているか。「ローソン（左前）」「PC1 ローソン」は入っていない */
export function branch(name) { const c = chain(name); if (!c) return null; return String(name).slice(c.i + c.t.length).replace(sideOf(name), '').trim(); }
/** 支店名を入れる。「PC1」や「（左前）」は残す */
export function fullName(name, shop) { const c = chain(name); return `${name.slice(0, c.i)}${shop.k} ${shop.b}${sideOf(name)}`; }
let IX; const TL = new Map(); let base = f => fetch('data/shop/' + f).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
export const setBase = f => { base = f; IX = null; TL.clear(); };
const tile = k => { if (!TL.has(k)) TL.set(k, base(k + '.json').catch(e => { TL.delete(k); throw e; })); return TL.get(k); };
/** ルートから r km 以内の店。[{ k, b, name, km, d, side, lat, lon, oh, id }]。往復するところは、通るたびに1件 */
export async function near(trk, r = .2, a = 0, b = trk.total) {
  IX ||= await base('index.json'); const has = new Set(IX.t), cell = new Set(), need = new Set(), g = .01, m = Math.ceil(r / .9) + 0; // 0.01度の升目で、ルートのそばだけに絞る
  for (let k = a; ; k += .4) { const c = trk.at(Math.min(k, b)), y = Math.floor(c[0] / g), x = Math.floor(c[1] / g); for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) cell.add((y + i) * 1e5 + x + j); for (const u of [-.02, .02]) for (const v of [-.02, .02]) { const t = `${Math.floor((c[0] + u) * 2)}_${Math.floor((c[1] + v) * 2)}`; if (has.has(t)) need.add(t); } if (k >= b) break; }
  const o = []; await Promise.all([...need].map(async t => { const T = await tile(t), [y, x] = t.split('_').map(n => n / 2); for (const [k, L] of Object.entries(T)) L.forEach(([p, q, n, h24], i) => { const lat = y + p / 1e5, lon = x + q / 1e5; if (!cell.has(Math.floor(lat / g) * 1e5 + Math.floor(lon / g))) return; for (const h of trk.nearest(lat, lon)?.all || []) { if (h.d > r || h.km < a - .2 || h.km > b + .2) continue; const c0 = trk.at(h.km), br = trk.bearing(Math.max(0, h.km - .05), .1), an = Math.atan2((lon - c0[1]) * Math.cos(lat * Math.PI / 180), lat - c0[0]) * 180 / Math.PI; o.push({ id: `s${t}${k.slice(0, 2)}${i}@${Math.round(h.km)}`, k, b: n, name: `${k} ${n}`.trim(), km: h.km, d: h.d, side: ((an - br + 540) % 360) - 180 >= 0 ? '右' : '左', lat, lon, oh: h24 ? '24/7' : '' }); } }); }));
  return o.sort((x, y) => x.km - y.km);
}
/** ある場所から r km 以内の店を、近い順に(直線距離) */
export async function around(lat, lon, r = 1.5) { IX ||= await base('index.json'); const T = new Set(); for (const u of [-.02, .02]) for (const v of [-.02, .02]) T.add(`${Math.floor((lat + u) * 2)}_${Math.floor((lon + v) * 2)}`); const o = []; for (const t of T) { if (!IX.t.includes(t)) continue; const [y, x] = t.split('_').map(n => n / 2); for (const [k, L] of Object.entries(await tile(t))) { if (!BIG.includes(k)) continue; for (const [p, q, n, h24] of L) { const la = y + p / 1e5, lo = x + q / 1e5, d = dist([la, lo], [lat, lon]); if (d <= r) o.push({ name: `${k} ${n}`, d, lat: la, lon: lo, oh: h24 ? '24/7' : '' }); } } } return o.sort((a, b) => a.d - b.d); }
export const isConv = s => BIG.includes(s.k);
/** 検索結果(OpenStreetMap)と公式の一覧を合わせる。店名は公式に直し、足りない店を足し、公式にない店には印を付ける */
export function merge(list, shops, { cats, radius = .2 }) {
  const o = [], used = new Set(); for (const x of list) { if (x.cat === 'コンビニ' && /銀行|信用金庫|信金|信用組合|農協|郵便局/.test(x.name)) continue; const c = ['コンビニ', '牛丼'].includes(x.cat) && chain(x.name); if (!c) { o.push(x); continue; }
    const s = shops.filter(s => (s.k === c.k || s.k.includes('ローソン') && c.k.includes('ローソン')) && Math.abs(s.km - x.km) < .5 && dist([s.lat, s.lon], [x.lat, x.lon]) < .15).sort((p, q) => dist([p.lat, p.lon], [x.lat, x.lon]) - dist([q.lat, q.lon], [x.lat, x.lon]))[0];
    if (s) { if (used.has(s)) continue; used.add(s); o.push({ ...x, name: s.name, oh: x.oh || s.oh }); } else o.push(BIG.includes(c.k) && !c.k.includes('ストア') ? { ...x, gone: true } : x); }
  for (const s of shops) { const cat = GY.includes(s.k) ? '牛丼' : 'コンビニ'; if (used.has(s) || s.d > radius + .02 || !cats.includes(cat)) continue; o.push({ id: s.id, km: s.km, d: s.d, side: s.side, name: s.name, cat, type: cat === '牛丼' ? '食事' : 'コンビニ', lat: s.lat, lon: s.lon, oh: s.oh }); }
  return o.sort((a, b) => a.km - b.km);
}
/** 計画の地点に合う店。sure: 1軒に決まる、list: 選べる候補、off: 支店名が一致する店の場所が、計画の距離とずれている */
export function match(q, shops) {
  const c = chain(q.name); if (!c) return null; const b = norm(branch(q.name)), L = shops.filter(s => s.k === c.k && s.d <= .2), w = s => Math.abs(s.km - q.km);
  if (b) { const s = L.filter(s => norm(s.b) === b).sort((x, y) => w(x) - w(y))[0]; return s && w(s) > .4 && w(s) < 5 ? { off: s } : {}; }
  const N = L.filter(s => w(s) <= 1.2).sort((x, y) => w(x) - w(y)); if (!N.length) return {}; return w(N[0]) <= .35 && (!N[1] || N[1].b === N[0].b || w(N[1]) >= w(N[0]) + .5) ? { sure: N[0] } : { list: N.slice(0, 6) };
}
