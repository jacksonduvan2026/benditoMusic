/* Cada tarea vive en su propio worker. Al terminarlo se libera la memoria
   del analizador, del codificador o del sistema de archivos de FFmpeg. */
const MiB = 1024 * 1024;
const report = (value, stage) => postMessage({ value, stage });
const bytes = (...v) => Uint8Array.from(v);
const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
function words(...numbers) {
  const data = new DataView(new ArrayBuffer(numbers.length * 4));
  numbers.forEach((v, i) => data.setUint32(i * 4, v));
  return data.buffer;
}
function box(type, ...parts) {
  const body = new Blob(parts);
  return new Blob([words(body.size + 8), ascii(type), body]);
}
const full = (type, ...parts) => box(type, words(0), ...parts);
// Reescribe el contenedor M4A clásico con un solo chunk y la descripción AAC
// original (incluye esds). Los offsets apuntan exclusivamente a bytes de audio.
async function demux(file, keepAudioContainer) {
  importScripts('./lib/mp4box.js');
  const mp4 = MP4Box.createFile(false);
  let info, failure;
  mp4.onReady = (data) => {
    info = data;
  };
  mp4.onError = () => {
    failure = true;
  };
  for (let at = 0; at < file.size; ) {
    const chunk = await file.slice(at, at + MiB).arrayBuffer();
    chunk.fileStart = at;
    const next = mp4.appendBuffer(chunk);
    if (failure) throw Error('Contenedor MP4 dañado.');
    at = next > at ? next : at + chunk.byteLength;
    report(Math.min(60, Math.round((at / file.size) * 60)), 'Leyendo la tabla de audio');
  }
  mp4.flush();
  if (!info) throw Error('No se pudo leer el contenedor.');
  if (!info.audioTracks.length) throw Error('SIN_AUDIO');
  // Un M4A de solo audio puede conservar ALAC, AAC y sus etiquetas originales.
  if (
    keepAudioContainer &&
    !info.videoTracks.length &&
    info.tracks.length === info.audioTracks.length &&
    !mp4.meta
  ) {
    return file.slice(0, file.size, 'audio/mp4');
  }
  const track = info.audioTracks.find((t) => /^mp4a\.40\./i.test(t.codec));
  if (!track) throw Error('La pista requiere conversión.');
  const samples = mp4.getTrackSamplesInfo(track.id);
  if (!samples.length || samples.length > 2000000) throw Error('Tabla de audio no compatible.');
  const desc = samples[0].description;
  const stream = new DataStream(undefined, 0, DataStream.BIG_ENDIAN);
  desc.write(stream);
  const spans = [],
    runs = [],
    sizes = new Uint8Array(samples.length * 4);
  const view = new DataView(sizes.buffer);
  let start = -1,
    end = -1,
    total = 0,
    duration = 0;
  for (const [i, s] of samples.entries()) {
    if (s.description !== desc || s.offset < 0 || s.offset + s.size > file.size || !s.duration)
      throw Error('Muestras de audio no compatibles.');
    if (s.offset !== end) {
      if (start >= 0) spans.push(file.slice(start, end));
      start = s.offset;
    }
    end = s.offset + s.size;
    view.setUint32(i * 4, s.size);
    const last = runs[runs.length - 1];
    if (last && last[1] === s.duration) last[0]++;
    else runs.push([1, s.duration]);
    duration += s.duration;
    total += s.size;
  }
  spans.push(file.slice(start, end));
  if (total > 0xfffffff0 || duration > 0xffffffff) throw Error('Pista demasiado larga.');
  const matrix = words(65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824);
  const ftyp = box('ftyp', ascii('M4A '), words(0), ascii('M4A isommp42'));
  const stbl = box(
    'stbl',
    full('stsd', words(1), stream.buffer),
    full('stts', words(runs.length), new Blob(runs.map((r) => words(...r)))),
    full('stsc', words(1, 1, samples.length, 1)),
    full('stsz', words(0, samples.length), sizes),
    full('stco', words(1, ftyp.size + 8))
  );
  const dref = full('dref', words(1), box('url ', words(1)));
  const minf = box('minf', full('smhd', words(0)), box('dinf', dref), stbl);
  const mdia = box(
    'mdia',
    full('mdhd', words(0, 0, track.timescale, duration, 0x55c40000)),
    full('hdlr', words(0), ascii('soun'), words(0, 0, 0), ascii('Audio\0')),
    minf
  );
  const tkhd = box(
    'tkhd',
    words(3, 0, 0, 1, 0, duration, 0, 0, 0, 0x01000000),
    matrix,
    words(0, 0)
  );
  const mvhd = full(
    'mvhd',
    words(0, 0, track.timescale, duration, 65536, 0x01000000, 0, 0),
    matrix,
    words(0, 0, 0, 0, 0, 0, 2)
  );
  report(85, 'Empaquetando AAC sin pérdida');
  return new Blob(
    [ftyp, box('mdat', new Blob(spans)), box('moov', mvhd, box('trak', tkhd, mdia))],
    { type: 'audio/mp4' }
  );
}
function encode({ channels, rate }) {
  importScripts('./lib/lame.min.js');
  const encoder = new lamejs.Mp3Encoder(channels.length, rate, 192);
  const blocks = [];
  for (let at = 0; at < channels[0].length; at += 1152) {
    const pcm = channels.map((ch) =>
      Int16Array.from(
        ch.subarray(at, at + 1152),
        (x) => Math.max(-1, Math.min(1, x)) * (x < 0 ? 32768 : 32767)
      )
    );
    const data = encoder.encodeBuffer(...pcm);
    if (data.length) blocks.push(data);
    if (at % (1152 * 100) === 0)
      report(25 + Math.round((60 * at) / channels[0].length), 'Convirtiendo a MP3');
  }
  blocks.push(encoder.flush());
  return new Blob(blocks, { type: 'audio/mpeg' });
}
async function ffmpeg(file) {
  importScripts('./lib/ffmpeg-core.js');
  const core = await createFFmpegCore({
    wasmBinary: await (await fetch('./lib/ffmpeg-core.wasm')).arrayBuffer(),
  });
  core.FS.mkdir('/entrada');
  core.FS.mount(
    core.FS.filesystems.WORKERFS,
    { blobs: [{ name: 'original', data: file }] },
    '/entrada'
  );
  core.setProgress(({ progress }) =>
    report(Math.round(Math.min(1, progress) * 85), 'Extrayendo con FFmpeg')
  );
  core.exec(
    '-hide_banner',
    '-i',
    '/entrada/original',
    '-map',
    '0:a:0',
    '-vn',
    '-sn',
    '-dn',
    '-ac',
    '2',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    'salida.m4a'
  );
  if (core.ret !== 0)
    throw Error('No se encontró una pista de audio extraíble o el archivo está dañado.');
  return new Blob([core.FS.readFile('salida.m4a')], { type: 'audio/mp4' });
}
onmessage = async ({ data }) => {
  try {
    const blob =
      data.mode === 'demux'
        ? await demux(data.file, data.keepAudioContainer)
        : data.mode === 'mp3'
        ? encode(data)
        : await ffmpeg(data.file);
    postMessage({ blob });
  } catch (e) {
    postMessage({ error: e.message || 'No se pudo extraer el audio.' });
  }
};
