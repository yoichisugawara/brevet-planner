// 端末の中(IndexedDB)だけに保存する
let db; const open = () => db ||= new Promise((ok, ng) => { const r = indexedDB.open('brevet', 1); r.onupgradeneeded = () => { r.result.createObjectStore('plans', { keyPath: 'id' }); r.result.createObjectStore('kv'); }; r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
const run = async (s, m, f) => { const d = await open(); return new Promise((ok, ng) => { const t = d.transaction(s, m), q = f(t.objectStore(s)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => ng(t.error || new Error('保存できませんでした。')); }); };
export const savePlan = p => run('plans', 'readwrite', s => s.put(p));
export const loadPlan = id => run('plans', 'readonly', s => s.get(id));
export const delPlan = id => run('plans', 'readwrite', s => s.delete(id));
export const listPlans = async () => (await run('plans', 'readonly', s => s.getAll())).sort((a, b) => b.updated - a.updated);
export const get = async (k, d = null) => (await run('kv', 'readonly', s => s.get(k))) ?? d;
export const set = (k, v) => run('kv', 'readwrite', s => s.put(v, k));
