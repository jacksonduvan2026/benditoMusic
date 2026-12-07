// Opcional. Se activa editando la constante y alojando tracks.json y los
// audios bajo el mismo origen HTTPS. La instalación personal no hace peticiones.
export const privateLibrary = { enabled: false, catalog: './tracks.json' };
export async function remoteTracks() {
  if (!privateLibrary.enabled) return [];
  const url = new URL(privateLibrary.catalog, location.href);
  if (url.origin !== location.origin) throw Error('El catálogo debe compartir origen con la app.');
  const response = await fetch(url);
  if (!response.ok) throw Error('No se pudo abrir el catálogo privado.');
  return (await response.json()).map(({ src, title, artist, album }) => {
    const media = new URL(src, url);
    if (media.origin !== url.origin) throw Error('Audio fuera del servidor privado.');
    return {
      id: 'url:' + media.href,
      url: media.href,
      title,
      artist: artist || 'Blessd',
      album: album || '',
      added: 0,
      size: 0,
    };
  });
}
