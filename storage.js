// Una transacción guarda juntos la ficha y el audio. La lista solo lee fichas.
const name = 'bendito:' + new URL('./', import.meta.url).pathname;
export const db = new Promise((resolve, reject) => {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => {
    for (const store of ['tracks', 'audio']) req.result.createObjectStore(store);
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export async function read(store, key) {
  const database = await db;
  return new Promise((resolve, reject) => {
    const s = database.transaction(store).objectStore(store);
    const req = key === undefined ? s.getAll() : s.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function write(track, blob, remove = false) {
  const database = await db;
  return new Promise((resolve, reject) => {
    const tx = database.transaction(['tracks', 'audio'], 'readwrite');
    const meta = tx.objectStore('tracks'),
      audio = tx.objectStore('audio');
    if (remove) {
      meta.delete(track.id);
      audio.delete(track.id);
    } else {
      meta.put(track, track.id);
      if (blob) audio.put(blob, track.id);
    }
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error || Error('Falló el guardado.'));
  });
}
