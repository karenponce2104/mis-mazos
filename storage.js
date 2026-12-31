// Guarda todo en este dispositivo (IndexedDB). index.html usa esta misma interfaz.
{
const open = new Promise((ok, no) => {
  const r = indexedDB.open('mis-mazos', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('imgs'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (store, mode, fn) => {
  const d = await open;
  return new Promise((ok, no) => {
    const t = d.transaction(store, mode), q = fn(t.objectStore(store));
    t.oncomplete = () => ok(q?.result);
    t.onerror = t.onabort = () => no({ code: t.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'error' });
  });
};
const all = async s => {
  const [k, v] = await Promise.all([tx(s, 'readonly', o => o.getAllKeys()), tx(s, 'readonly', o => o.getAll())]);
  return new Map(k.map((x, i) => [x, v[i]]));
};
const docs = new Map(), blobs = new Map(), IMG = window.IMG = new Map(), subs = new Set();
const ready = (async () => {
  for (const [k, v] of await all('docs')) docs.set(k, v);
  for (const [k, v] of await all('imgs')) { blobs.set(k, v); IMG.set(k, URL.createObjectURL(v)); }
  navigator.storage?.persist?.().catch(() => {});
})();
let t; const chan = window.BroadcastChannel ? new BroadcastChannel('mis-mazos') : null;
const fire = () => { clearTimeout(t); t = setTimeout(() => subs.forEach(f => f()), 30); };
if (chan) chan.onmessage = e => { const { p, v } = e.data; v ? docs.set(p, v) : docs.delete(p); fire(); };
const save = async (p, v) => {
  await tx('docs', 'readwrite', o => v ? o.put(v, p) : o.delete(p));
  v ? docs.set(p, v) : docs.delete(p); chan?.postMessage({ p, v }); fire();
};
const db = {
  doc: p => ({ set: v => save(p, v), delete: () => save(p, null) }),
  collection(p) {
    const q = { orderBy: () => q, limit: () => q, onSnapshot(f) {
      const n = p.length + 1, g = () => f({ metadata: { fromCache: false }, docs: [...docs].filter(([k]) => k.startsWith(p + '/') && !k.includes('/', n)).map(([k, v]) => ({ id: k.slice(n), data: () => v })) });
      subs.add(g); setTimeout(() => subs.has(g) && g(), 0); return () => subs.delete(g);
    } };
    return q;
  }
};
const assets = {
  async upload(b, id = 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)) {
    await tx('imgs', 'readwrite', o => o.put(b, id)); blobs.set(id, b); IMG.set(id, URL.createObjectURL(b)); return { id };
  },
  async delete(id) { await tx('imgs', 'readwrite', o => o.delete(id)); blobs.delete(id); IMG.delete(id); },
  dataUrl: id => new Promise((ok, no) => { const b = blobs.get(id); if (!b) return ok(null); const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); })
};
const en = /\b(the|is|are|was|were|you|she|he|they|have|has|had|would|to|of|and|it|with|for|been|however)\b/gi, es = /[áéíóúñ¿¡]|\b(el|la|los|las|es|un|una|que|de|en|por|con|para|del|se|al)\b/gi;
const tts = !window.speechSynthesis ? null : {
  stop: () => speechSynthesis.cancel(),
  speak: s => new Promise(ok => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(s); u.lang = (s.match(en) || []).length > (s.match(es) || []).length ? 'en-US' : 'es-MX'; u.onend = u.onerror = () => ok(); speechSynthesis.speak(u); })
};
const downloads = { async save({ filename, data }) {
  const f = new File([data], filename, { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
} };
const caps = { db, assets, tts, downloads, user: { id: async () => 'yo' } };
window.claude = { use: async n => { await ready; return caps[n] ?? null; } };
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
}
