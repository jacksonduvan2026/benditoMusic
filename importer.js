const MiB = 1024 * 1024;
const types = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
};
export const formatSize = (n) =>
  n < MiB ? (n / 1024).toFixed(1) + ' KB' : (n / MiB).toFixed(1) + ' MB';
function job(data, update, transfer = []) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./media-worker.js', import.meta.url));
    const timer = setTimeout(
      () =>
        finish(reject, Error('La extracción tardó demasiado. Prueba con un archivo más corto.')),
      300000
    );
    function finish(callback, value) {
      clearTimeout(timer);
      worker.terminate();
      callback(value);
    }
    worker.onmessage = ({ data: m }) => {
      if (m.blob) finish(resolve, m.blob);
      else if (m.error) finish(reject, Error(m.error));
      else update(m.value, m.stage);
    };
    worker.onerror = () => finish(reject, Error('El dispositivo no pudo completar la conversión.'));
    worker.postMessage(data, transfer);
  });
}
function metadata(file) {
  return new Promise((resolve) => {
    try {
      window.jsmediatags.read(file, {
        onSuccess: (r) => resolve(r.tags),
        onError: () => resolve({}),
      });
    } catch {
      resolve({});
    }
  });
}
async function probe(blob, kind = 'audio') {
  const media = document.createElement(kind),
    url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => {
        clearTimeout(timer);
        reject(Error('Safari no reconoce el audio o el archivo está dañado.'));
      };
      const timer = setTimeout(fail, 12000);
      media.preload = 'metadata';
      media.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve(media.duration);
      };
      media.onerror = fail;
      media.src = url;
    });
  } finally {
    media.onerror = media.onloadedmetadata = null;
    media.removeAttribute('src');
    media.load();
    URL.revokeObjectURL(url);
  }
}
async function convert(file, ext, update) {
  if (['mp4', 'm4a', 'm4v', 'mov'].includes(ext)) {
    try {
      const result = await job(
        {
          mode: 'demux',
          file,
          keepAudioContainer: ext === 'm4a' && !file.type.startsWith('video/'),
        },
        update
      );
      // Materializa solo los bytes de salida: ningún slice del video entra en IndexedDB.
      const parts = [];
      for (let at = 0; at < result.size; at += MiB)
        parts.push(new Blob([await result.slice(at, at + MiB).arrayBuffer()]));
      const blob = new Blob(parts, { type: 'audio/mp4' });
      await probe(blob);
      return { blob, method: ext === 'm4a' ? 'M4A sin recodificar' : 'AAC sin recodificar' };
    } catch {
      // Algunos MOV con audio PCM aparecen sin pista reconocida en MP4Box.
      // Los siguientes lectores comprueban si se puede recuperar esa pista.
    }
  }
  // decodeAudioData necesita el archivo completo y PCM expandido. Solo se
  // intenta con duración conocida y un presupuesto conservador para iPhone.
  const seconds = await probe(file, 'video').catch(() => NaN);
  if (file.size <= 32 * MiB && seconds > 0 && seconds <= 180) {
    let ctx;
    try {
      update(12, 'Decodificando el audio');
      ctx = new AudioContext({ sampleRate: 44100 });
      const pcm = await ctx.decodeAudioData(await file.arrayBuffer());
      if (pcm.numberOfChannels > 2) throw Error('Se requiere mezcla de canales.');
      const channels = Array.from({ length: pcm.numberOfChannels }, (_, i) =>
        pcm.getChannelData(i).slice()
      );
      const blob = await job(
        { mode: 'mp3', channels, rate: pcm.sampleRate },
        update,
        channels.map((x) => x.buffer)
      );
      return { blob, method: 'MP3 · 192 kb/s' };
    } catch {
      /* El último intento se ejecuta en un worker independiente. */
    } finally {
      if (ctx) await ctx.close().catch(() => {});
    }
  }
  if (file.size > 128 * MiB || seconds > 1800)
    throw Error(
      'El video supera el límite de conversión en iPhone (128 MB o 30 min). Importa una versión más corta o el audio extraído.'
    );
  update(5, 'Iniciando FFmpeg local');
  return { blob: await job({ mode: 'ffmpeg', file }, update), method: 'AAC convertido' };
}
// La clave se mantiene al volver a importar el mismo original en otro equipo.
async function identity(file) {
  const sample = new Blob([
    String(file.size),
    file.slice(0, 65536),
    file.slice(Math.floor(file.size / 2), Math.floor(file.size / 2) + 65536),
    file.slice(-65536),
  ]);
  const hash = await crypto.subtle.digest('SHA-256', await sample.arrayBuffer());
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}
async function cover(picture) {
  if (!picture?.data?.length || picture.data.length > 12 * MiB) return '';
  const url = URL.createObjectURL(
    new Blob([Uint8Array.from(picture.data)], { type: picture.format })
  );
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas'),
      scale = Math.min(1, 360 / Math.max(img.width, img.height));
    canvas.width = Math.max(1, img.width * scale);
    canvas.height = Math.max(1, img.height * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return '';
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function prepare(file, known, update) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!types[ext] && !['mp4', 'm4v', 'mov', 'webm'].includes(ext))
    throw Error('Formato no compatible.');
  const id = await identity(file);
  if (known.has(id)) throw Error('Ya está en tu biblioteca.');
  update(3, 'Leyendo etiquetas');
  const tags = await metadata(file);
  const video = !types[ext] || file.type.startsWith('video/');
  let blob,
    method = '';
  if (video || ext === 'm4a') ({ blob, method } = await convert(file, ext, update));
  else blob = file.slice(0, file.size, types[ext]);
  await probe(blob);
  update(95, 'Guardando el audio');
  const track = {
    id,
    title: tags.title || file.name.replace(/\.[^.]+$/, ''),
    artist: tags.artist || 'Blessd',
    album: tags.album || '',
    art: await cover(tags.picture),
    size: blob.size,
    added: Date.now(),
  };
  return {
    track,
    blob,
    message: [
      method,
      formatSize(blob.size),
      video
        ? file.size >= blob.size
          ? 'Ahorraste ' + formatSize(file.size - blob.size)
          : 'Aumentó ' + formatSize(blob.size - file.size)
        : '',
    ]
      .filter(Boolean)
      .join(' · '),
  };
}
