# Bendito Music

Reproductor personal de Blessd para iPhone. Arranca vacío. La música, las carátulas y la conversión de video se quedan en el dispositivo. No requiere una cuenta. La primera apertura prepara unos 31 MiB de recursos para usar la app sin conexión.

## 1. Probar en tu PC

Desde la carpeta que contiene `index.html`, abre PowerShell y ejecuta:

```powershell
py -m http.server 8000 --bind 127.0.0.1
```

Abre **http://127.0.0.1:8000/**. Mantén la ventana abierta mientras pruebas. En **Ajustes**, comprueba que aparece **Disponible sin conexión**. Puedes cerrar Ajustes y volver a abrirlo para actualizar el estado. Detén el servidor con **Ctrl+C**. Usa siempre la misma dirección y puerto para volver a tu biblioteca.

El iPhone necesita HTTPS para la instalación offline. El servidor de arriba es para el PC. Para hacer la misma prueba en el teléfono, usa la dirección de Pages del siguiente paso o un servidor HTTPS local con un certificado en el que el iPhone ya confíe.

## 2. Publicar gratis e instalar en el iPhone

1. En GitHub crea un repositorio **público** llamado `benditoMusic`. Para habilitar la rama `main` desde la interfaz, puedes inicializarlo con un README.
2. Clona el repositorio. Copia dentro **el contenido** del proyecto, incluido `.gitignore`. Comprueba que `index.html`, `sw.js`, `icons/` y `lib/` están en la raíz. Publica con Git desde PowerShell en el clon. Esto permite subir el archivo WASM, de unos 32 MB, que supera el límite de carga habitual desde la web.
   ```powershell
   git status --short
   git add .
   git diff --cached --name-only
   git commit -m "Publicar Bendito Music"
   git push origin main
   ```
3. Abre **Settings → Pages → Build and deployment → Source → Deploy from a branch**. Selecciona **main** y **/(root)**, y guarda. Cuando termine el despliegue abre **Visit site**. La dirección tiene la forma `https://TU-USUARIO.github.io/benditoMusic/`.
4. En Safari del iPhone abre esa dirección → **Compartir → Añadir a pantalla de inicio** (también puede decir **Agregar a Inicio**). Si aparece **Abrir como app web**, actívalo y toca **Añadir**. Abre el nuevo icono antes de importar.
5. En futuras publicaciones incrementa `VERSION` en `sw.js` y el número del pie de `index.html`. Abre la app con conexión, deja que descargue la actualización, cierra todas sus ventanas y vuelve a abrirla. Comprueba la versión en el pie.

## 3. Meter tus archivos

1. Guarda la música o los videos en **Archivos**. Si un video está en **Fotos**, usa **Compartir → Guardar en Archivos**. Si está en iCloud, descárgalo en el teléfono antes de probar en modo avión.
2. Desde el icono de Bendito Music toca **＋ Importar** y selecciona uno o varios archivos. Se admiten MP3, M4A, FLAC, WAV, OGG, MP4, MOV, M4V y WebM. Para avanzar en segundo plano durante la escucha, inicia primero la canción con un toque. Durante la importación mantén la app visible.
3. Abre **Resultados por archivo** para ver el método, el tamaño y el ahorro de cada video. Si un archivo falla, el lote continúa con el siguiente.
4. Toca una canción para escucharla y el mini-reproductor para abrir la carátula, la cola o el temporizador. El corazón guarda favoritos. Desde **Playlists** crea una lista y desde **•••** añade canciones, edita sus datos o elimínalas.
5. En **Ajustes → Respaldar en JSON** exporta favoritos y playlists. Para recuperar la biblioteca, importa el JSON y los mismos archivos originales. Las referencias se conservan aunque restaures primero el JSON. El respaldo se combina con tus listas existentes. Los audios y la posición de reproducción quedan fuera del JSON.

## Llevar toda tu biblioteca del computador al iPhone

1. En el computador, abre la versión **1.1.0** desde la misma dirección y navegador donde ya tienes canciones. En **Ajustes → Descargar biblioteca completa (ZIP)** espera a que se prepare y toca **Guardar archivo ZIP**.
2. Envíate el ZIP por WhatsApp como **Documento**. En el iPhone usa **Compartir → Guardar en Archivos**. También puedes transferirlo por cable o iCloud Drive.
3. Desde el icono de Bendito Music en el iPhone abre **Ajustes → Restaurar biblioteca desde ZIP** y selecciona el archivo tal como lo recibiste, sin descomprimir. Se recuperan audios, títulos editados, artistas, álbumes, carátulas, favoritos y playlists. Si habías importado videos, la copia lleva su audio extraído.
4. Espera el mensaje de restauración. Puedes usar la misma copia tras borrar los datos del navegador o en otro dispositivo. Las canciones existentes se conservan y se omiten los duplicados. Para ensayar con una biblioteca vacía sin tocar la original, usa otro perfil del navegador.
5. El ZIP de la **aplicación** sirve para actualizar su código. El ZIP **BenditoMusic-biblioteca** que descargas desde Ajustes contiene tus canciones personales. Guárdalo fuera del repositorio.

## 4. Comprobar tu iPhone

- **Sin conexión.** Espera a ver **Disponible sin conexión**, cierra la app, activa modo avión y abre desde el icono. Reproduce una canción y adelanta la barra.
- **Bloqueo y segundo plano.** Con dos canciones en cola, reproduce la primera, cambia de app y bloquea el teléfono. Prueba pausa, siguiente y anterior desde la pantalla bloqueada. Desbloquea, pausa en un segundo reconocible, cierra y vuelve a abrir. La app recupera la posición en pausa. Si iOS termina el proceso abruptamente, recupera el último punto guardado.
- **Persistencia.** La app solicita almacenamiento persistente al importar. Safari decide si lo concede. Borrar datos del sitio o eliminar la app puede vaciar la biblioteca. Guarda los originales. El espacio libre mostrado es la cuota estimada del navegador.
- **Formatos y memoria.** MP4Box copia la pista AAC por muestras. Si necesita conversión, Web Audio y LAME se intentan con duración conocida, máximo 32 MiB y 3 minutos. FFmpeg de un hilo usa lectura por demanda, máximo 128 MiB y 30 minutos cuando conoce la duración. Un archivo corrupto o con un códec incompatible puede fallar. Para videos largos, extrae el M4A en tu PC e importa ese audio.
- **Interrupciones.** Una llamada, el ahorro de energía o el cierre de la app pueden interrumpir el audio. El temporizador comprueba la hora al reproducir y al regresar a la app. Si iOS suspende JavaScript, la pausa puede retrasarse.

El catálogo privado opcional está desactivado en `private-library.js`. Para habilitarlo en tu propio servidor, activa `enabled` y coloca `tracks.json` junto a la app. El formato es un array como `[{"src":"./musica/tema.m4a","title":"Mi tema","artist":"Blessd","album":"Mi álbum"}]`. Tanto el catálogo como el audio deben estar bajo el mismo origen. Las pistas remotas requieren conexión.

Las dependencias y sus avisos están en `lib/`. Las pruebas con iPhone físico y pantalla bloqueada quedan pendientes.

**Verificado en Chromium para Windows.** Inicio vacío, importación por lotes, ID3, descarte del video mudo, MP4/AAC sin cambios de bytes, MOV/PCM a MP3, WAV, FLAC, OGG, WebM y M4A. También se probaron el motor FFmpeg local, favoritos, playlists, reproducción por rangos y la recuperación de la posición al reabrir sin conexión desde una subcarpeta.
