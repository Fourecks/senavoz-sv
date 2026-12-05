# SeñaVoz SV

Aplicación web para convertir un vocabulario personalizado de Lengua de Señas Salvadoreña (LESSA) en texto y voz. Reconoce posturas y movimientos breves que hayas entrenado. La traducción de conversaciones continuas queda fuera del prototipo.

[Abrir SeñaVoz SV en GitHub Pages](https://fourecks.github.io/senavoz-sv/)

## Cómo entrenar una seña

1. Abre **Catálogo LESSA**, busca un término y selecciónalo. La app lo agrega a tu biblioteca y deja lista la captura. Para una seña personal, crea una etiqueta en **Configurar señas**.
2. Activa la cámara y elige cuántas manos usa la seña. Selecciona **Postura** si basta la forma final o **Movimiento** si importa la trayectoria o el cambio de forma de los dedos.
3. Pulsa **Capturar en 3 segundos**. Para una postura, mantenla quieta al final de la cuenta. Para un movimiento, prepara la posición inicial y haz la seña una vez cuando aparezca **Grabando**. La grabación dura aproximadamente 1,8 segundos.
4. Guarda varias repeticiones y prueba desde **Reconocer**. Para señas que dependen de la ubicación junto al rostro, activa **Usar la posición respecto al rostro**.
5. Si la cámara se activa con demasiados gestos, selecciona **Preciso**. **Ágil** es el ajuste inicial y confirma antes las coincidencias claras.

## Catálogo, biblioteca y privacidad

- El sitio incluye **31 etiquetas y 365 ejemplos de postura** compartidos por el autor. **Solo entrenadas** en el catálogo reúne las señas con ejemplos que el reconocedor puede usar, incluidas las personales.
- El catálogo reúne 103 términos de práctica y enlaza al [diccionario DEES-LESSA de la Universidad de El Salvador](https://editorial.ues.edu.sv/dees-lessa/). Los recursos de consulta sirven como referencia. Cada entrada necesita capturas para que se pueda reconocer.
- La cámara se procesa en el navegador. Los ejemplos nuevos se guardan en IndexedDB como coordenadas. Los de movimiento guardan una secuencia corta de puntos, sin fotos ni video.
- Usa **Configurar señas → Exportar copia** para trasladar tus ejemplos. **Importar copia** los combina con tu biblioteca. Los archivos con ejemplos de postura de versiones anteriores siguen siendo compatibles.

## Arranque local

Requiere Node.js 22.12 o posterior, un navegador con cámara y conexión para cargar los modelos de MediaPipe. Chrome es el navegador recomendado.

```bash
npm ci
npm run dev
```

Abre [localhost:5173](http://localhost:5173) y concede permiso para la cámara. Para compilar usa `npm run build`. GitHub Pages se actualiza con los cambios en `main`.

La app usa React, TypeScript, Vite, MediaPipe, IndexedDB y la síntesis de voz del navegador. Compara posturas con los ejemplos guardados y alinea las secuencias de movimiento para tolerar pequeñas variaciones de velocidad. Consulta `docs/plan.md` para el alcance inicial.
