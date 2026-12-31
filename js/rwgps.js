// Ride with GPS の公開ルートを、画面から直接読む。サーバーもログインも使わない
const DIR = { left: '左折', 'slight left': '斜め左', 'sharp left': '鋭角に左', right: '右折', 'slight right': '斜め右', 'sharp right': '鋭角に右', straight: '直進', 'u turn': 'Uターン', uturn: 'Uターン' }, S = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export function parseUrls(text) { const o = []; for (const m of String(text).matchAll(/ridewithgps\.com\/(?:[a-z]{2}\/)?(routes|trips)\/(\d{1,12})([^\s]*)/gi)) { const c = m[3].match(/privacy_code=([A-Za-z0-9_-]{4,80})/); if (!o.some(x => x.id === m[2] && x.kind === m[1])) o.push({ kind: m[1].toLowerCase(), id: m[2], code: c?.[1] || '' }); } return o; }
export function convert(j, id) {
  const r = j?.route || j?.trip || j, N = v => v != null && v !== '' && Number.isFinite(+v) ? +v : null; const pts = (r?.track_points || []).map(p => [N(p.y), N(p.x), N(p.e)]).filter(p => p[0] != null && p[1] != null && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
  if (pts.length < 2) throw new Error('このルートには線のデータが入っていませんでした。');
  const cp = (r.course_points || []).filter(c => N(c.d) != null || N(c.y) != null).map(c => ({ d: N(c.d), lat: N(c.y), lon: N(c.x), t: S(c.t, 30).toLowerCase(), n: S(c.n, 120), desc: S(c.description, 300) }));
  const cues = cp.filter(c => c.d != null).map(c => ({ m: c.d, name: c.n || DIR[c.t] || c.t || '', dir: DIR[c.t] || '', road: '', info: c.desc })).filter(c => c.name);
  const ctl = c => /^(PC|CP|通過|チェック|フォト|PHOTO|CONTROL|コントロール)/i.test(c.n.normalize('NFKC')); const wpts = cp.filter(c => c.lat != null && c.n && (ctl(c) || /control|food|water|rest|summit|sprint|toilet|store|hotel|camp/.test(c.t))).map(c => ({ lat: c.lat, lon: c.lon, m: c.d, name: c.n }));
  for (const p of r.points_of_interest || []) if (N(p.lat) != null && N(p.lng) != null && S(p.name, 5)) wpts.push({ lat: +p.lat, lon: +p.lng, m: null, name: S(p.name, 80) });
  return { name: S(r.name, 100) || `ルート${id}`, pts, wpts, cues };
}
export async function fetchRoute(u) {
  let r; try { r = await fetch(`https://ridewithgps.com/${u.kind}/${u.id}.json${u.code ? '?privacy_code=' + encodeURIComponent(u.code) : ''}`, { credentials: 'omit' }); } catch { throw new Error('Ride with GPSにつながりませんでした。通信を確かめて、もう一度お試しください。'); }
  if (r.status === 404) throw new Error('ルートが見つかりませんでした。URLを確かめてください。'); if (r.status === 401 || r.status === 403) throw new Error('公開されていないルートのため、URLからは読めません。共有リンク（privacy_codeの付いたURL）を貼るか、Ride with GPSで書き出したGPXを読み込んでください。'); if (!r.ok) throw new Error(`Ride with GPSから読み込めませんでした（${r.status}）。書き出したGPXなら読み込めます。`);
  let j; try { j = await r.json(); } catch { throw new Error('Ride with GPSの返事を読めませんでした。書き出したGPXなら読み込めます。'); } return convert(j, u.id);
}
