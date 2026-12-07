import { makeArchive, restoreArchive, validLibrary } from './archive.js';
import { prepare, formatSize } from './importer.js';
import { read, write } from './storage.js';
import { remoteTracks } from './private-library.js';

const $ = (id) => document.getElementById(id),
  audio = $('audio');
const fallback = './icons/cover.png',
  tracks = new Map(),
  key = 'bendito:' + new URL('./', location.href).pathname;
function load(name, defaultValue) {
  try {
    return JSON.parse(localStorage.getItem(key + name)) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}
function save(name, value) {
  try {
    localStorage.setItem(key + name, JSON.stringify(value));
  } catch {
    notify('No se pudieron guardar las preferencias. Revisa el espacio.');
  }
}
let library = load('library', { favorites: [], lists: [] });
let state = load('player', { order: [], at: 0, position: 0, repeat: 0, shuffle: false });
let tab = 'all',
  listId = '',
  limit = 50,
  queueLimit = 50,
  serial = 0,
  activeId = '',
  source = '',
  visible = [],
  timer,
  toastTimer,
  lastSaved = 0;
const current = () => tracks.get(activeId);
const time = (s) =>
  Number.isFinite(s)
    ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
    : '0:00';
function node(tag, text = '', className = '') {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}
function button(label, action, className = '') {
  const e = node('button', label, className);
  e.onclick = action;
  return e;
}
function piece(parent, ...children) {
  parent.replaceChildren(...children);
}
function notify(message) {
  const t = $('toast');
  (document.querySelector('dialog[open]:last-of-type') || document.body).append(t);
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 5000);
}
function sheet(title, ...children) {
  $('sheetTitle').textContent = title;
  piece($('sheetBody'), ...children);
  if (!$('sheet').open) $('sheet').showModal();
}
document
  .querySelectorAll('[data-close]')
  .forEach((b) => (b.onclick = () => b.closest('dialog').close()));
function saveLibrary() {
  save('library', library);
}
// Guarda también al pausar, al mover la barra y cuando Safari oculta la página.
function remember() {
  if (activeId && audio.readyState >= 1 && Number.isFinite(audio.currentTime))
    state.position = audio.currentTime;
  save('player', state);
}
function image(t) {
  const img = node('img');
  img.alt = '';
  img.loading = 'lazy';
  img.src = t.art || fallback;
  return img;
}
function selectedList() {
  return library.lists.find((p) => p.id === listId);
}
// La navegación por lotes evita crear cientos de filas al abrir la biblioteca.
function render() {
  const all = [...tracks.values()],
    list = selectedList(),
    query = $('search').value.toLocaleLowerCase('es').trim();
  $('count').textContent = all.length + ' ' + (all.length === 1 ? 'canción' : 'canciones');
  document
    .querySelectorAll('[data-tab]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
  const panel = $('collections');
  panel.hidden = tab !== 'lists';
  if (!panel.hidden) {
    const select = node('select');
    select.setAttribute('aria-label', 'Playlist');
    library.lists.forEach((p) =>
      select.add(new Option(p.name, p.id, p.id === listId, p.id === listId))
    );
    select.onchange = () => {
      listId = select.value;
      limit = 50;
      render();
    };
    const actions = node('div', '', 'actions');
    actions.append(button('＋ Crear', () => nameList()));
    if (list)
      actions.append(
        select,
        button('Renombrar', () => nameList(list)),
        button('Borrar', () => {
          if (confirm('¿Borrar la playlist «' + list.name + '»?')) {
            library.lists = library.lists.filter((p) => p !== list);
            listId = library.lists[0]?.id || '';
            saveLibrary();
            render();
          }
        })
      );
    piece(panel, actions);
  }
  const ids = new Set(tab === 'fav' ? library.favorites : list?.ids);
  visible = all.filter(
    (t) =>
      (tab === 'all' || ids.has(t.id)) &&
      [t.title, t.artist, t.album].join(' ').toLocaleLowerCase('es').includes(query)
  );
  const sort = $('sort').value;
  visible.sort((a, b) =>
    sort === 'recent'
      ? b.added - a.added
      : (a[sort] || '').localeCompare(b[sort] || '', 'es') || a.title.localeCompare(b.title, 'es')
  );
  const fragment = document.createDocumentFragment();
  visible.slice(0, limit).forEach((t) => {
    const row = node('div', '', 'row'),
      info = node('span'),
      play = button('', () => fromList(t.id), 'song');
    info.append(node('b', t.title), node('small', [t.artist, t.album].filter(Boolean).join(' · ')));
    play.append(image(t), info);
    if (activeId === t.id) play.classList.add('on');
    const fav = library.favorites.includes(t.id);
    const heart = button(
      fav ? '♥' : '♡',
      () => {
        library.favorites = fav
          ? library.favorites.filter((id) => id !== t.id)
          : [...library.favorites, t.id];
        saveLibrary();
        render();
      },
      'icon'
    );
    heart.setAttribute('aria-label', (fav ? 'Quitar de' : 'Añadir a') + ' favoritos: ' + t.title);
    heart.setAttribute('aria-pressed', String(fav));
    const menu = button('•••', () => trackMenu(t), 'icon');
    menu.setAttribute('aria-label', 'Opciones de ' + t.title);
    row.append(play, heart, menu);
    fragment.append(row);
  });
  if (!visible.length)
    fragment.append(
      node(
        'p',
        !all.length
          ? 'Importa tu música para empezar'
          : query
          ? 'Sin coincidencias'
          : tab === 'fav'
          ? 'Marca una canción con el corazón.'
          : list
          ? 'Añade canciones desde el menú •••.'
          : 'Crea tu primera playlist.',
        'empty'
      )
    );
  piece($('tracks'), fragment);
  $('more').hidden = visible.length <= limit;
}
function nameList(existing) {
  const name = prompt(
    existing ? 'Nuevo nombre' : 'Nombre de la playlist',
    existing?.name || ''
  )?.trim();
  if (!name) return;
  if (existing) existing.name = name;
  else {
    const p = { id: crypto.randomUUID(), name, ids: [] };
    library.lists.push(p);
    listId = p.id;
  }
  saveLibrary();
  render();
}
function trackMenu(t) {
  const opts = [
    button('Añadir a la cola', () => {
      state.order.push(t.id);
      if (!current()) selectTrack(state.order.length - 1, false);
      else remember();
      $('sheet').close();
      notify('Añadida a la cola.');
    }),
    button('Añadir a playlist', () => {
      const options = library.lists.map((p) =>
        button(p.name, () => {
          if (!p.ids.includes(t.id)) p.ids.push(t.id);
          saveLibrary();
          $('sheet').close();
          render();
        })
      );
      sheet(
        'Elegir playlist',
        ...options,
        button('＋ Crear playlist', () => {
          nameList();
          trackMenu(t);
        })
      );
    }),
  ];
  if (tab === 'lists' && selectedList())
    opts.push(
      button('Quitar de esta playlist', () => {
        const p = selectedList();
        p.ids = p.ids.filter((id) => id !== t.id);
        saveLibrary();
        $('sheet').close();
        render();
      })
    );
  if (!t.url)
    opts.push(
      button('Editar título y artista', () => {
        const fields = ['Título', 'Artista'].map((label, i) => {
          const l = node('label', label),
            input = node('input');
          input.type = 'text';
          input.value = i ? t.artist : t.title;
          l.append(input);
          return l;
        });
        sheet(
          'Editar canción',
          ...fields,
          button('Guardar', async () => {
            const [title, artist] = fields.map((l) => l.lastChild.value.trim());
            if (!title) return notify('Escribe un título.');
            const changed = { ...t, title, artist: artist || 'Blessd' };
            try {
              await write(changed);
              tracks.set(t.id, changed);
              $('sheet').close();
              render();
              updatePlayer();
            } catch {
              notify('No se pudo guardar el cambio.');
            }
          })
        );
      }),
      button('Eliminar canción', async () => {
        if (!confirm('¿Eliminar «' + t.title + '» de este dispositivo?')) return;
        try {
          await write(t, null, true);
        } catch {
          return notify('No se pudo eliminar.');
        }
        const before = state.order.slice(0, state.at).filter((id) => id !== t.id).length;
        state.order = state.order.filter((id) => id !== t.id);
        state.at = Math.min(before, Math.max(0, state.order.length - 1));
        tracks.delete(t.id);
        library.favorites = library.favorites.filter((id) => id !== t.id);
        library.lists.forEach((p) => (p.ids = p.ids.filter((id) => id !== t.id)));
        saveLibrary();
        if (activeId === t.id) {
          await selectTrack(state.at, false);
        }
        remember();
        $('sheet').close();
        render();
        storageInfo();
      })
    );
  sheet(t.title, ...opts);
}
document.querySelectorAll('[data-tab]').forEach(
  (b) =>
    (b.onclick = () => {
      tab = b.dataset.tab;
      listId = selectedList()?.id || library.lists[0]?.id || '';
      limit = 50;
      render();
    })
);
$('more').onclick = () => {
  limit += 50;
  render();
};
$('search').oninput = $('sort').onchange = () => {
  limit = 50;
  render();
};
async function storageInfo() {
  const used = [...tracks.values()].reduce((sum, t) => sum + t.size, 0);
  let label = 'Audios: ' + formatSize(used) + ' · Espacio libre desconocido';
  try {
    const e = await navigator.storage.estimate();
    if (e.quota)
      label =
        'Audios: ' +
        formatSize(used) +
        ' · ' +
        formatSize(Math.max(0, e.quota - e.usage)) +
        ' libres aprox.';
  } catch {}
  $('space').textContent = label;
}
$('import').onclick = () => {
  navigator.storage?.persist?.().catch(() => {});
  $('files').click();
};
$('files').onchange = async (e) => {
  const pending = Array.from(e.target.files);
  e.target.value = '';
  if (!pending.length) return;
  $('import').disabled = true;
  $('importStatus').hidden = false;
  piece($('results'));
  const total = pending.length;
  while (pending.length) {
    const file = pending.shift(),
      name = file.name;
    const update = (value, stage) => {
      $('stage').textContent = total - pending.length + '/' + total + ' · ' + name + ' · ' + stage;
      $('progress').value = value;
    };
    try {
      const { track, blob, message } = await prepare(file, tracks, update);
      await write(track, blob);
      tracks.set(track.id, track);
      $('results').append(node('li', name + ' — ' + message));
      render();
    } catch (err) {
      $('results').append(
        node(
          'li',
          name +
            ' — ' +
            (err.name === 'QuotaExceededError'
              ? 'Almacenamiento lleno. Libera espacio.'
              : err.message)
        )
      );
    }
  }
  $('progress').value = 100;
  $('stage').textContent = 'Importación terminada. Revisa los resultados.';
  $('results').parentElement.open = true;
  $('import').disabled = false;
  storageInfo();
};
function shuffled(ids) {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function fromList(id) {
  const ids = visible.map((t) => t.id);
  state.order = state.shuffle ? [id, ...shuffled(ids.filter((x) => x !== id))] : ids;
  selectTrack(state.order.indexOf(id), true);
}
// Con el service worker, play() conserva el gesto del usuario y admite peticiones Range.
async function selectTrack(at, play, position = 0) {
  const version = ++serial;
  audio.onloadedmetadata = null;
  activeId = '';
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (source) {
    URL.revokeObjectURL(source);
    source = '';
  }
  state.at = at;
  state.position = position;
  const t = tracks.get(state.order[at]);
  if (!t) {
    updatePlayer();
    remember();
    return;
  }
  try {
    let src = t.url;
    if (!src && navigator.serviceWorker?.controller) src = './__audio/' + t.id;
    if (!src) {
      const blob = await read('audio', t.id);
      if (version !== serial) return;
      if (!blob) throw Error('Falta el archivo de audio.');
      source = URL.createObjectURL(blob);
      src = source;
    }
    activeId = t.id;
    audio.onloadedmetadata = () => {
      if (position > 0 && Number.isFinite(audio.duration))
        audio.currentTime = Math.min(position, audio.duration);
      updateTime();
    };
    audio.src = src;
    save('player', state);
    updatePlayer();
    render();
    if (play) await audio.play();
  } catch (e) {
    if (version === serial)
      notify(
        e.name === 'NotAllowedError'
          ? 'Toca ▶ para iniciar la reproducción.'
          : 'No se pudo reproducir este audio.'
      );
  }
}
function toggle() {
  if (!current()) return;
  if (audio.paused)
    audio.play().catch(() => notify('Toca reproducir de nuevo o revisa el formato.'));
  else audio.pause();
}
function advance(automatic = false) {
  if (automatic && state.repeat === 2) return selectTrack(state.at, true);
  if (state.at + 1 < state.order.length) return selectTrack(state.at + 1, true);
  if (state.repeat === 1) return selectTrack(0, true);
  if (automatic) {
    state.position = 0;
    audio.currentTime = 0;
    remember();
  }
}
function previous() {
  if (audio.currentTime > 3 || state.at === 0) {
    audio.currentTime = 0;
    return;
  }
  selectTrack(state.at - 1, true);
}
function updatePlayer() {
  const t = current();
  $('mini').hidden = !t;
  if (!t) {
    if ($('player').open) $('player').close();
    if (navigator.mediaSession) navigator.mediaSession.metadata = null;
    return;
  }
  $('title').textContent = $('miniTitle').textContent = t.title;
  $('artist').textContent = $('miniArtist').textContent = t.artist;
  $('art').src = document.querySelector('.miniArt').src = t.art || fallback;
  $('shuffle').setAttribute('aria-pressed', String(state.shuffle));
  $('repeat').setAttribute('aria-pressed', String(!!state.repeat));
  $('repeat').textContent = ['↻', '↻ ∞', '↻ 1'][state.repeat];
  $('repeat').setAttribute(
    'aria-label',
    'Repetir: ' + ['desactivado', 'todo', 'una'][state.repeat]
  );
  if ('mediaSession' in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist,
      album: t.album,
      artwork: [
        {
          src: t.art || new URL(fallback, location.href).href,
          type: t.art ? 'image/jpeg' : 'image/png',
        },
      ],
    });
  }
  playState();
  updateTime();
}
function playState() {
  for (const id of ['play', 'miniPlay']) {
    $(id).textContent = audio.paused ? '▶' : 'Ⅱ';
    $(id).setAttribute('aria-label', audio.paused ? 'Reproducir' : 'Pausar');
  }
  if (navigator.mediaSession)
    navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
}
function updateTime() {
  const duration = audio.duration,
    position = audio.currentTime;
  $('seek').disabled = !Number.isFinite(duration);
  $('seek').max = duration || 1;
  $('seek').value = position || 0;
  $('elapsed').textContent = time(position);
  $('duration').textContent = time(duration);
  if (Number.isFinite(duration) && duration > 0)
    try {
      navigator.mediaSession?.setPositionState?.({
        duration,
        playbackRate: audio.playbackRate,
        position: Math.min(position, duration),
      });
    } catch {}
}
$('seek').oninput = (e) => {
  if (Number.isFinite(audio.duration)) audio.currentTime = Number(e.target.value);
};
$('expand').onclick = () => $('player').showModal();
$('miniPlay').onclick = $('play').onclick = toggle;
$('next').onclick = () => advance();
$('prev').onclick = previous;
$('repeat').onclick = () => {
  state.repeat = (state.repeat + 1) % 3;
  remember();
  updatePlayer();
};
$('shuffle').onclick = () => {
  state.shuffle = !state.shuffle;
  const rest = state.order.splice(state.at + 1);
  state.order.push(...(state.shuffle ? shuffled(rest) : rest));
  remember();
  updatePlayer();
};
audio.onended = () => advance(true);
audio.onplay = playState;
audio.onpause = () => {
  playState();
  if (activeId) remember();
};
audio.onerror = () => {
  if (activeId) notify('El audio no se puede reproducir en este dispositivo.');
};
audio.ontimeupdate = () => {
  updateTime();
  if (Date.now() - lastSaved > 1000) {
    remember();
    lastSaved = Date.now();
  }
  checkSleep();
};
audio.onseeked = remember;
window.addEventListener('pagehide', remember);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) remember();
  else checkSleep();
});
function checkSleep() {
  if (state.sleepUntil && Date.now() >= state.sleepUntil) {
    state.sleepUntil = 0;
    audio.pause();
    $('sleep').value = '0';
    remember();
  }
}
$('sleep').onchange = () => {
  clearTimeout(timer);
  const minutes = Number($('sleep').value);
  state.sleepMinutes = minutes;
  state.sleepUntil = minutes ? Date.now() + minutes * 60000 : 0;
  if (minutes) timer = setTimeout(checkSleep, minutes * 60000);
  remember();
};
if (navigator.mediaSession) {
  const actions = {
    play: () => audio.play().catch(() => {}),
    pause: () => audio.pause(),
    nexttrack: () => advance(),
    previoustrack: previous,
    seekto: (d) => {
      if (Number.isFinite(audio.duration))
        audio.currentTime = Math.min(audio.duration, Math.max(0, d.seekTime));
    },
  };
  for (const [name, action] of Object.entries(actions))
    try {
      navigator.mediaSession.setActionHandler(name, action);
    } catch {}
}
function showQueue() {
  const rows = state.order.slice(state.at + 1, state.at + 1 + queueLimit).map((id, i) => {
    const at = state.at + i + 1,
      row = node('div', '', 'row');
    row.append(node('span', tracks.get(id)?.title || ''));
    for (const [delta, symbol] of [
      [-1, '↑'],
      [1, '↓'],
    ]) {
      const b = button(symbol, () => {
        const j = at + delta;
        [state.order[j], state.order[at]] = [state.order[at], state.order[j]];
        remember();
        showQueue();
      });
      b.disabled = at + delta <= state.at || at + delta >= state.order.length;
      b.setAttribute('aria-label', (delta < 0 ? 'Subir ' : 'Bajar ') + tracks.get(id)?.title);
      row.append(b);
    }
    return row;
  });
  if (!rows.length) rows.push(node('p', 'La cola está vacía.'));
  if (state.order.length > state.at + queueLimit + 1)
    rows.push(
      button('Ver más', () => {
        queueLimit += 50;
        showQueue();
      })
    );
  sheet('Lo que sigue', ...rows);
}
$('queue').onclick = () => {
  queueLimit = 50;
  showQueue();
};
function exportBackup() {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ format: 'bendito-music', version: 1, ...library }, null, 2)], {
      type: 'application/json',
    })
  );
  const a = node('a');
  a.href = url;
  a.download = 'BenditoMusic-respaldo.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function mergeLibrary(data) {
  library.favorites = [...new Set([...library.favorites, ...data.favorites])];
  for (const p of data.lists) {
    const old = library.lists.find((x) => x.id === p.id);
    if (old) old.ids = [...new Set([...old.ids, ...p.ids])];
    else library.lists.push({ id: p.id, name: p.name, ids: [...new Set(p.ids)] });
  }
  saveLibrary();
  listId = library.lists[0]?.id || '';
  render();
}
$('backupFile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    if (f.size > 4 * 1024 * 1024) throw Error();
    const data = JSON.parse(await f.text());
    if (data.format !== 'bendito-music' || data.version !== 1 || !validLibrary(data)) throw Error();
    mergeLibrary(data);
    notify('Respaldo combinado. Reimporta los originales que falten.');
  } catch {
    notify('Elige un respaldo JSON válido de Bendito Music.');
  }
};
let archiveBusy = false;
let downloadUrl = '';
function releaseArchive() {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = '';
}
$('sheet').addEventListener('close', releaseArchive);

async function completeBackup(file) {
  if (archiveBusy) return;
  archiveBusy = true;
  releaseArchive();
  const status = node('p', 'Preparando…');
  status.setAttribute('role', 'status');
  const close = $('sheet').querySelector('[data-close]');
  const prevent = e => e.preventDefault();
  $('sheet').addEventListener('cancel', prevent);
  close.disabled = true;
  sheet(file ? 'Restaurar biblioteca' : 'Descargar biblioteca completa', status);
  const progress = message => { status.textContent = message; };
  try {
    if (file) {
      navigator.storage?.persist?.().catch(() => {});
      const result = await restoreArchive(file, tracks, progress, t => tracks.set(t.id, t));
      mergeLibrary(result.library);
      progress('Biblioteca restaurada. Canciones añadidas: ' + result.added + '. Ya presentes: ' + result.existing + '.');
    } else {
      const blob = await makeArchive(structuredClone(library), progress);
      downloadUrl = URL.createObjectURL(blob);
      const a = node('a', 'Guardar archivo ZIP');
      a.href = downloadUrl;
      a.download = 'BenditoMusic-biblioteca-' + new Date().toISOString().slice(0,10) + '.zip';
      a.className = 'download';
      $('sheetBody').append(a);
      progress('Copia lista (' + formatSize(blob.size) + '). Guárdala para pasarla a otro dispositivo.');
    }
  } catch (e) {
    const detail = e.name === 'QuotaExceededError' ? 'Espacio insuficiente.' :
      file ? 'Comprueba que sea un ZIP completo exportado desde Bendito Music.' : 'Comprueba el espacio disponible.';
    progress(detail + (file ? ' Puedes reintentar; se conservan las canciones ya guardadas.' : ' Vuelve a intentar la descarga.'));
  } finally {
    archiveBusy = false;
    close.disabled = false;
    $('sheet').removeEventListener('cancel', prevent);
    render();
    storageInfo();
  }
}
$('archiveFile').onchange = e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) completeBackup(file);
};
$('settings').onclick = async () => {
  const status = node('p', $('space').textContent),
    persist = node('p', 'Consultando almacenamiento…');
  sheet(
    'Ajustes',
    status,
    persist,
    node(
      'p',
      'El ZIP lleva los audios, sus carátulas, tus favoritos y playlists. El JSON guarda solo favoritos y playlists.'
    ),
    button('Descargar biblioteca completa (ZIP)', () => completeBackup()),
    button('Restaurar biblioteca desde ZIP', () => $('archiveFile').click()),
    button('Respaldar en JSON', exportBackup),
    button('Importar respaldo JSON', () => $('backupFile').click()),
    node('p', offlineStatus)
  );
  const granted = await navigator.storage?.persisted?.().catch(() => false);
  persist.textContent = granted
    ? 'Almacenamiento persistente concedido.'
    : 'Persistencia sin confirmar en este navegador.';
};
let offlineStatus = 'Preparando la app sin conexión…';
if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('./sw.js', { type: 'module', updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      offlineStatus = 'Disponible sin conexión.';
    })
    .catch(() => {
      offlineStatus = 'No se pudo preparar el modo sin conexión.';
    });
} else offlineStatus = 'El modo sin conexión requiere HTTPS o localhost.';
$('install').hidden =
  !(
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ) ||
  navigator.standalone ||
  matchMedia('(display-mode: standalone)').matches;
async function init() {
  try {
    for (const t of [...(await read('tracks')), ...(await remoteTracks())]) tracks.set(t.id, t);
    state.order = state.order.filter((id) => tracks.has(id));
    state.at = Math.min(state.at, Math.max(0, state.order.length - 1));
    listId = library.lists[0]?.id || '';
    render();
    storageInfo();
    if (state.order.length) await selectTrack(state.at, false, state.position);
    if (state.sleepUntil > Date.now()) {
      $('sleep').value = String(state.sleepMinutes);
      timer = setTimeout(checkSleep, state.sleepUntil - Date.now());
    } else checkSleep();
  } catch {
    notify('No se pudo abrir la biblioteca. Comprueba los permisos y el espacio.');
  }
}
init();
