// 利用状況の集計(Googleアナリティクス)。測定IDが空なら、何も読み込まず、何も送らない。
// Googleの部品は、別の箱(ga.html、sandbox)の中だけで動かす。計画、保存した内容、APIキー、画面の題名やURLには触れられない。
// 箱に渡すのは、下の表にある決まった言葉だけ。計画の名前や地名などの自由な文字は渡さない。
export const GA_ID = 'G-PH7GFF5662'; // 空にすると、通信も案内も止まる
export const HOST = 'yoichisugawara.github.io';
export const SCREENS = ['plan', 'files', 'setup', 'edit', 'speed', 'rest', 'stp', 'avoid', 'search', 'ride', 'weather', 'map', 'print', 'set', 'info', 'ready', 'off', 'share', 'trains', 'elev', 'vers', 'ver', 'help', 'news', 'calc'];
/** 画面のボタン(data-act) → 数える機能の名前 */
export const ACTS = { make: 'make_plan', swapdo: 'swap_route', rw: 'import_url', airead: 'read_with_ai', auto: 'find_rests', autoadd: 'add_rests', stpok: 'stop_times', avs: 'avoid_crowd', debtv: 'raise_speed', debtr: 'cut_rests', find: 'search_shops', send: 'send_plan', offmap: 'save_map', gpx: 'export_', pdf: 'print_pdf' };
const FMT = ['gpx', 'tcx', 'fit', 'kml', 'csv'];
/** 送ってよい名前に直す。決まった言葉でなければ null */
export const eventOf = (act, v) => { const n = Object.hasOwn(ACTS, act) ? ACTS[act] : null; return n === 'export_' ? FMT.includes(v) ? n + v : null : n; };
let keep = null, box = null, ready = false, q = [], last = '';
const cfg = { id: GA_ID, host: HOST };
export const setup = o => Object.assign(cfg, o); // テスト用
export const usable = () => /^G-[A-Z0-9]{4,20}$/.test(cfg.id) && (cfg.host === 'localhost' || location.protocol === 'https:') && location.hostname === cfg.host;
export const newCid = () => { const a = crypto.getRandomValues(new Uint32Array(1))[0]; return `${a}.${Math.floor(Date.now() / 1000)}`; };
if (typeof addEventListener === 'function') addEventListener('message', e => { const s = e.data?.ses; if (box && e.source === box.contentWindow && typeof s === 'string' && /^[\w.$-]{5,200}$/.test(s)) keep?.(s); });
/** ses: 前に使った時刻と回数(箱が知らせてくる)。cid: この端末のブラウザーごとの、でたらめな番号 */
export function start(cid, ver, ses, onSes) {
  if (box || !usable() || !navigator.onLine) return; box = document.createElement('iframe'); box.setAttribute('sandbox', 'allow-scripts'); box.referrerPolicy = 'no-referrer'; box.hidden = true; box.title = '利用状況の集計'; box.setAttribute('aria-hidden', 'true');
  box.onload = () => { ready = true; post({ start: { id: cfg.id, cid, ver, ses } }); q.forEach(post); q = []; }; keep = onSes; box.src = 'ga.html'; document.body.append(box);
}
export function stop() { box?.remove(); box = null; ready = false; q = []; last = ''; }
const post = m => { if (!box) return; ready ? box.contentWindow?.postMessage(m, '*') : q.length < 50 && q.push(m); };
export const screen = v => { if (box && v !== last && SCREENS.includes(v)) { last = v; post({ screen: v }); } };
export const act = (a, v) => { const n = box && eventOf(a, v); if (n) post({ use: n }); };
