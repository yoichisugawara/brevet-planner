// チェーン店の公式の店舗一覧(All the Places、CC0)。0.5度ごとのファイルを、ルートが通るところだけ読む。作り方は shops.py
import { dist } from './core.js';
const CH = [['セブン-イレブン', /セブン[-‐－ー・]?\s*イレブン|7-?eleven|^セブン(?!ヴォ)/i], ['ファミリーマート', /ファミリー?\s*マート|ファミマ|family\s*mart/i], ['ローソンストア100', /ローソンストア100|LAWSON STORE 100/i], ['ナチュラルローソン', /ナチュラルローソン|natural lawson/i], ['ローソン', /ローソン|lawson/i], ['ミニストップ', /ミニストップ|ministop/i], ['デイリーヤマザキ', /(?:ニュー)?デイリーヤマザキ|ヤマザキデイリー(?:ストア)?ー?|デイリーストア/i], ['セイコーマート', /セイコーマート|セコマ|seicomart/i], ['ポプラ', /ポプラ/], ['NewDays', /new\s*days|ニューデイズ/i], ...[
  ['牛丼', { 吉野家: /吉野家|yoshinoya/i, 松屋: /(?:^|[\s　])松屋(?!銀座|浅草|町)/, すき家: /すき家|sukiya/i, なか卯: /なか卯|nakau/i }],
  ['ファミレス', { ガスト: /(?:^|[\s　])(?:ステーキ)?ガスト(?!ロ)|(?:^|\s)gusto/i, バーミヤン: /バーミヤン|bamiyan/i, ジョナサン: /ジョナサン|jonathan'?s/i, 夢庵: /夢庵/, デニーズ: /デニーズ|denny['’]?s/i, ココス: /(?:^|[\s　])ココス(?!ナカムラ)|coco['’]?s(?!\w)/i, ビッグボーイ: /ビッグボーイ|ビクトリアステーション/, ジョイフル: /ジョイフル(?![\s　]*(?:本田|山新|エーケー|ホンダ|タウン))|^joyfull/i, ロイヤルホスト: /ロイヤルホスト|royal\s*host/i, びっくりドンキー: /びっくり\s*ドンキー/, 和食さと: /和食さと/, サイゼリヤ: /サイゼリ[ヤア]|saizeriya/i, さわやか: /(?:レストラン|ハンバーグ)[\s　]*さわやか|^さわやか/ }],
  ['ファストフード', { マクドナルド: /マクドナルド|mcdonald/i, モスバーガー: /モスバーガー|mos\s*burger/i, ケンタッキー: /ケンタッキー|(?:^|\s)kfc/i, ミスタードーナツ: /ミスタード[ーォ]?ナツ|mister\s*donut/i, バーガーキング: /バーガーキング|burger\s*king/i, ロッテリア: /ロッテリア|lotteria/i, ゼッテリア: /ゼッテリア|zetteria/i }],
  ['そば、うどん、ラーメン', { ゆで太郎: /ゆで太郎/, 名代富士そば: /(?:名代)?[\s　]*富士そば/, 小諸そば: /小諸そば/, 箱根そば: /箱根そば/, 山田うどん: /山田うどん/, 丸亀製麺: /丸亀製麺|marugame/i, はなまるうどん: /はなまるうどん/, 資さんうどん: /資さん(?:うどん)?/, リンガーハット: /リンガーハット|ringer\s*hut/i, 日高屋: /日高屋/, 餃子の王将: /餃子の王将/, ラーメン魁力屋: /(?:ラーメン)?[\s　]*魁力屋/, ラーメン山岡家: /(?:ラーメン)?[\s　]*山岡家/, 天下一品: /天下一品/, 幸楽苑: /幸楽苑/ }],
  ['定食、カレー', { CoCo壱番屋: /coco\s*壱番屋?|ココイチ|カレーハウスCoCo/i, やよい軒: /やよい軒/, 大戸屋: /大戸屋/, 松のや: /(?:^|[\s　])松のや/ }],
  ['カフェ', { コメダ珈琲店: /コメダ珈琲店?|コメダ/, ドトール: /ドトール(?:コーヒーショップ|コーヒー)?|doutor/i, スターバックス: /スターバックス(?:[\s　]*コーヒー)?|スタバ|starbucks(?:\s*coffee)?/i }],
].flatMap(([c, o]) => Object.entries(o).map(([k, r]) => [k, r, c]))];
const KC = Object.fromEntries(CH.map(c => [c[0], c[2] || 'コンビニ'])), BIG = CH.filter(c => !c[2]).map(c => c[0]), FOOD = [...new Set(CH.map(c => c[2]).filter(Boolean))];
/** 飲食チェーンの種類ごとの正規表現(OpenStreetMapを調べるとき用)。i を付けて使う */
export const FQ = { 牛丼: '吉野家|松屋|すき家|なか卯', ファミレス: "ガスト|バーミヤン|bamiyan|ジョナサン|夢庵|デニーズ|denny|ココス|COCO'?S|ビッグボーイ|ジョイフル|ロイヤルホスト|びっくりドンキー|和食さと|サイゼリ|saizeriya|さわやか", ファストフード: 'マクドナルド|mcdonald|モスバーガー|ケンタッキー|KFC|ロッテリア|ゼッテリア|ミスタード|バーガーキング|burger king|フレッシュネス', 'そば、うどん、ラーメン': 'ゆで太郎|富士そば|小諸そば|箱根そば|山田うどん|丸亀製麺|はなまるうどん|資さん|リンガーハット|日高屋|餃子の王将|魁力屋|山岡家|天下一品|幸楽苑|来来亭|一蘭|スガキヤ', '定食、カレー': 'CoCo壱|ココイチ|やよい軒|大戸屋|松のや|まいどおおきに', カフェ: 'コメダ|ドトール|doutor|スターバックス|starbucks|タリーズ|tully' };
/** 名前からチェーンを見分ける。{ k: 正式なチェーン名, t: 名前の中の表記, i: 位置, c: 種類 } */
export function chain(name) { const s = String(name || ''); for (const [k, r] of CH) { const m = s.match(r); if (m) { const sp = m[0].match(/^[\s　]*/)[0].length; return { k, t: m[0].slice(sp), i: m.index + sp, c: KC[k] }; } } return null; }
const norm = s => String(s || '').normalize('NFKC').replace(/[\s　・]/g, '').replace(/店$/, ''), sideOf = s => (s.match(/[（(]((?:左|右)[^）)]*)[）)]\s*$/) || [''])[0];
/** 名前に支店名が入っているか。「ローソン（左前）」「PC1 ローソン」は入っていない */
export function branch(name) { const c = chain(name); if (!c) return null; return String(name).slice(c.i + c.t.length).replace(sideOf(name), '').trim(); }
/** 支店名を入れる。「PC1」や「（左前）」は残す */
export function fullName(name, shop) { const c = chain(name); return `${name.slice(0, c.i)}${shop.k} ${shop.b}${sideOf(name)}`; }
let IX; const TL = new Map(); let base = f => fetch('data/shop/' + f).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
export const setBase = f => { base = f; IX = null; TL.clear(); };
const tile = k => { if (!TL.has(k)) TL.set(k, base(k + '.json').catch(e => { TL.delete(k); throw e; })); return TL.get(k); };
const hrs = v => v === 1 ? '24/7' : v || '';
/** ルートから r km 以内の店。[{ k, b, name, km, d, side, lat, lon, oh, id }]。往復するところは、通るたびに1件 */
export async function near(trk, r = .2, a = 0, b = trk.total) {
  IX ||= await base('index.json'); const has = new Set(IX.t), cell = new Set(), need = new Set(), g = .01, m = Math.ceil(r / .9) + 0; // 0.01度の升目で、ルートのそばだけに絞る
  for (let k = a; ; k += .4) { const c = trk.at(Math.min(k, b)), y = Math.floor(c[0] / g), x = Math.floor(c[1] / g); for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) cell.add((y + i) * 1e5 + x + j); for (const u of [-.02, .02]) for (const v of [-.02, .02]) { const t = `${Math.floor((c[0] + u) * 2)}_${Math.floor((c[1] + v) * 2)}`; if (has.has(t)) need.add(t); } if (k >= b) break; }
  const o = []; await Promise.all([...need].map(async t => { const T = await tile(t), [y, x] = t.split('_').map(n => n / 2); for (const [k, L] of Object.entries(T)) L.forEach(([p, q, n, h24, wc], i) => { const lat = y + p / 1e5, lon = x + q / 1e5; if (!cell.has(Math.floor(lat / g) * 1e5 + Math.floor(lon / g))) return; for (const h of trk.nearest(lat, lon)?.all || []) { if (h.d > r || h.km < a - .2 || h.km > b + .2) continue; const c0 = trk.at(h.km), br = trk.bearing(Math.max(0, h.km - .05), .1), an = Math.atan2((lon - c0[1]) * Math.cos(lat * Math.PI / 180), lat - c0[0]) * 180 / Math.PI; o.push({ id: `s${t}${k.slice(0, 2)}${i}@${Math.round(h.km)}`, k, b: n, name: `${k} ${n}`.trim(), km: h.km, d: h.d, side: ((an - br + 540) % 360) - 180 >= 0 ? '右' : '左', lat, lon, oh: hrs(h24), ...(wc ? { wc: 1 } : {}) }); } }); }));
  return o.sort((x, y) => x.km - y.km);
}
/** ある場所から r km 以内の店を、近い順に(直線距離) */
export async function around(lat, lon, r = 1.5) { IX ||= await base('index.json'); const T = new Set(); for (const u of [-.02, .02]) for (const v of [-.02, .02]) T.add(`${Math.floor((lat + u) * 2)}_${Math.floor((lon + v) * 2)}`); const o = []; for (const t of T) { if (!IX.t.includes(t)) continue; const [y, x] = t.split('_').map(n => n / 2); for (const [k, L] of Object.entries(await tile(t))) { if (!BIG.includes(k)) continue; for (const [p, q, n, h24] of L) { const la = y + p / 1e5, lo = x + q / 1e5, d = dist([la, lo], [lat, lon]); if (d <= r) o.push({ name: `${k} ${n}`, d, lat: la, lon: lo, oh: hrs(h24) }); } } } return o.sort((a, b) => a.d - b.d); }
export const isConv = s => BIG.includes(s.k);
/** 検索結果(OpenStreetMap)と公式の一覧を合わせる。店名は公式に直し、足りない店を足し、公式にない店には印を付ける */
export function merge(list, shops, { cats, radius = .2 }) {
  const o = [], used = new Set(); for (const x of list) { if (x.mg) { o.push(x); const s = shops.find(s => s.name === x.name && Math.abs(s.km - x.km) < .5); if (s) used.add(s); continue; } /* 前の検索で照合済み */ if (x.cat === 'コンビニ' && /銀行|信用金庫|信金|信用組合|農協|郵便局/.test(x.name)) continue; const c = (x.cat === 'コンビニ' || FOOD.includes(x.cat)) && chain(x.name); if (!c) { o.push(x); continue; }
    const D = s => dist([s.lat, s.lon], [x.lat, x.lon]), L = shops.filter(s => (s.k === c.k || s.k.includes('ローソン') && c.k.includes('ローソン')) && D(s) < (BIG.includes(s.k) ? .15 : .25)).sort((p, q) => D(p) - D(q)), s = L.find(s => Math.abs(s.km - x.km) < .5);
    if (s) { if (used.has(s)) continue; used.add(s); } const n = s || L[0]; /* 往復で、片方の通過だけ一覧側にないときは、名前と営業時間だけ使う */
    if (n) o.push({ ...x, name: n.name, oh: n.oh || x.oh, ...(n.wc ? { wc: 1 } : {}) }); else o.push(BIG.includes(c.k) && !c.k.includes('ストア') ? { ...x, gone: true } : x); }
  for (const s of shops) { const cat = KC[s.k] || 'コンビニ'; if (used.has(s) || s.d > radius + .02 || !cats.includes(cat)) continue; o.push({ id: s.id, km: s.km, d: s.d, side: s.side, name: s.name, cat, type: cat === 'コンビニ' ? 'コンビニ' : '食事', lat: s.lat, lon: s.lon, oh: s.oh, ...(s.wc ? { wc: 1 } : {}) }); }
  for (const x of o) x.mg = 1; return o.sort((a, b) => a.km - b.km);
}
/** 計画の地点に合う店。sure: 1軒に決まる、list: 選べる候補、off: 支店名が一致する店の場所が、計画の距離とずれている */
export function match(q, shops) {
  const c = chain(q.name); if (!c) return null; const b = norm(branch(q.name)), L = shops.filter(s => s.k === c.k && s.d <= .2), w = s => Math.abs(s.km - q.km);
  if (b) { const s = L.filter(s => norm(s.b) === b).sort((x, y) => w(x) - w(y))[0]; return s && w(s) > .4 && w(s) < 5 ? { off: s } : {}; }
  const N = L.filter(s => w(s) <= 1.2).sort((x, y) => w(x) - w(y)); if (!N.length) return {}; return w(N[0]) <= .35 && (!N[1] || N[1].b === N[0].b || w(N[1]) >= w(N[0]) + .5) ? { sure: N[0] } : { list: N.slice(0, 6) };
}
