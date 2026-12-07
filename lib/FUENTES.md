# Dependencias incluidas

Estos archivos se sirven desde esta carpeta. Los enlaces identifican el código fuente para quien mantenga el proyecto.

| Componente | Distribución | Fuente |
| --- | --- | --- |
| MP4Box.js | Paquete npm `mp4box@0.5.4`, archivo `dist/mp4box.all.min.js` | [GPAC](https://github.com/gpac/mp4box.js/tree/v0.5.4) |
| lamejs | Distribución de navegador `lame.min.js` | [lamejs](https://github.com/zhuker/lamejs) y [LAME](https://lame.sourceforge.net/) |
| jsmediatags | Distribución `dist/jsmediatags.min.js` | [jsmediatags](https://github.com/aadsm/jsmediatags) |
| FFmpeg.wasm | Paquete npm `@ffmpeg/core@0.12.10`, archivos `dist/umd/ffmpeg-core.js` y `ffmpeg-core.wasm`, un solo hilo | [Distribución](https://github.com/ffmpegwasm/ffmpeg.wasm) y [fuentes del motor](https://github.com/ffmpegwasm/ffmpeg.wasm-core) |

Los avisos de licencia se encuentran junto a las distribuciones. La aplicación usa FFmpeg y LAME sin modificar sus algoritmos.

El respaldo completo usa [zip.js 2.7.57](https://github.com/gildas-lormeau/zip.js/tree/v2.7.57). Distribución local en lib/zip.min.js, licencia en lib/LICENSE-zip.
