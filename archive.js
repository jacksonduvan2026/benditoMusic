// ZIP estándar sin compresión: los audios ya están comprimidos. Una entrada
// por canción permite restaurar una biblioteca grande de manera secuencial.
import { read, write } from './storage.js';

const types = {
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/flac': 'flac',
  'audio/wav': 'wav', 'audio/ogg': 'ogg'
};
const manifestName = 'biblioteca.json';
const idPattern = /^[a-f0-9]{64}$/;
const options = { useWebWorkers: false, useCompressionStream: false };
const strings = value => Array.isArray(value) && value.every(x => typeof x === 'string');

export function validLibrary(data) {
  return data && strings(data.favorites) && Array.isArray(data.lists) &&
    data.lists.every(p => p && typeof p.id === 'string' && typeof p.name === 'string' && strings(p.ids));
}

function audioPath(track, type) {
  const title = track.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 65) || 'Canción';
  return 'Canciones/' + title + '-' + track.id + '.' + types[type];
}

export async function makeArchive(library, progress) {
  const { ZipWriter, BlobWriter, BlobReader, TextReader } = window.zip;
  const writer = new ZipWriter(new BlobWriter('application/zip'), { ...options, level: 0 });
  const tracks = await read('tracks');
  const entries = [];
  for (const [i, track] of tracks.entries()) {
    progress('Preparando canción ' + (i + 1) + ' de ' + tracks.length);
    const blob = await read('audio', track.id);
    if (!blob || !types[blob.type]) throw Error('No se pudo respaldar «' + track.title + '».');
    const path = audioPath(track, blob.type);
    await writer.add(path, new BlobReader(blob), { level: 0 });
    entries.push({ ...track, path, type: blob.type, size: blob.size });
  }
  const manifest = { format: 'bendito-completo', version: 1, tracks: entries, ...library };
  await writer.add(manifestName, new TextReader(JSON.stringify(manifest)), { level: 0 });
  return writer.close();
}

export async function restoreArchive(file, known, progress, onTrack) {
  const { ZipReader, BlobReader, BlobWriter, TextWriter } = window.zip;
  const reader = new ZipReader(new BlobReader(file), options);
  try {
    const entries = await reader.getEntries();
    const files = new Map(entries.map(e => [e.filename, e]));
    const manifest = files.get(manifestName);
    if (files.size !== entries.length || !manifest || manifest.uncompressedSize > 128 * 1024 * 1024 ||
        manifest.compressionMethod !== 0) throw Error('Elige el ZIP creado con «Descargar biblioteca completa».');
    const data = JSON.parse(await manifest.getData(new TextWriter(), { checkSignature: true }));
    if (data.format !== 'bendito-completo' || data.version !== 1 || !validLibrary(data) || !Array.isArray(data.tracks))
      throw Error('El manifiesto del respaldo no es válido.');
    const ids = new Set(), paths = new Set();
    for (const t of data.tracks) {
      const e = files.get(t?.path);
      if (!t || !idPattern.test(t.id) || ids.has(t.id) || paths.has(t.path) ||
          !Object.hasOwn(types, t.type) || typeof t.title !== 'string' || typeof t.artist !== 'string' ||
          typeof t.album !== 'string' || !Number.isFinite(t.added) || typeof t.art !== 'string' ||
          (t.art && !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(t.art)) ||
          !t.path.startsWith('Canciones/') || !e || e.directory || e.encrypted || e.compressionMethod !== 0 ||
          !Number.isSafeInteger(t.size) || t.size <= 0 || t.size !== e.uncompressedSize || t.size !== e.compressedSize)
        throw Error('El ZIP está incompleto o contiene una ficha de canción inválida.');
      ids.add(t.id); paths.add(t.path);
    }
    let added = 0;
    for (const [i, t] of data.tracks.entries()) {
      progress('Restaurando canción ' + (i + 1) + ' de ' + data.tracks.length);
      if (known.has(t.id)) continue;
      const blob = await files.get(t.path).getData(new BlobWriter(t.type), { checkSignature: true });
      const track = { id: t.id, title: t.title, artist: t.artist, album: t.album, art: t.art, added: t.added, size: t.size };
      await write(track, blob);
      onTrack(track);
      added++;
    }
    return { library: data, added, existing: data.tracks.length - added };
  } finally { await reader.close(); }
}