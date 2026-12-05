# SeñaVoz SV

Prototipo web local para reconocer un vocabulario pequeño y personalizable de señas estáticas, mostrar texto y reproducirlo en voz. No traduce LESSA completa.

## Requisitos

- macOS, Windows o Linux
- Node.js 22.12 o posterior
- Chrome recomendado
- Conexión a internet la primera vez para cargar los archivos de MediaPipe y el modelo de detección de manos

## Arranque local

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. El navegador pedirá permiso para usar la cámara. Para parar el servidor, vuelve a Terminal y presiona `Control + C`.

## Uso

1. Entra en **Configurar señas** y crea una etiqueta con el texto que se mostrará y pronunciará.
2. Con la cámara activa, selecciona la etiqueta y elige una o dos manos. Pulsa **Capturar en 3 segundos** y mantén la seña quieta hasta que termine la cuenta. Haz repeticiones separadas.
3. Agrega varias repeticiones de cada seña. Los ejemplos quedan en IndexedDB de ese navegador.
4. En **Reconocer**, muestra una seña y revisa el texto sugerido.
5. Cuando la app reconoce la seña, pronuncia el texto automáticamente. Puedes pasar a otra seña aprendida sin retirar la mano. Puedes desactivar esta opción y usar **Hablar** cuando quieras.

## Datos y límites

- El video no se guarda ni se envía a un servidor.
- El reconocimiento compara landmarks de la mano con los ejemplos capturados en ese mismo navegador.
- La calibración queda personalizada a las personas y condiciones usadas para grabar ejemplos.
- Reconoce posturas estáticas de una o dos manos. Para señas que se distinguen por su ubicación, activa **Usar la posición respecto al rostro**. Para **René** esta opción ya está activada. Graba la R junto a tus lentes y conserva tus ejemplos de la R normal por separado.
- Consulta `docs/plan.md` para alcance, arquitectura, criterios de aceptación y documentación prevista.

## Desarrollo

```bash
npm run build
```

La arquitectura inicial usa React + TypeScript + Vite, MediaPipe Tasks Vision, un k-NN pequeño implementado en TypeScript, IndexedDB y la Web Speech API.


## Catálogo y copias

- **Catálogo LESSA** agrupa términos para consultar y preparar etiquetas. Enlaza al diccionario DEES-LESSA de la Universidad de El Salvador y a recursos de práctica. Sus entradas requieren ejemplos grabados para que la cámara pueda reconocerlas.
- El sitio público trae una biblioteca inicial de 31 etiquetas y 365 ejemplos compartidos por el autor. Son coordenadas de la postura, sin fotos ni videos. Se incorporan una sola vez a cada navegador.
- **Configurar señas → Exportar copia** descarga la biblioteca de ese navegador. **Importar copia** combina las etiquetas y ejemplos con los que ya existen. No los reemplaza.
- El modo **Ágil** confirma rápido las coincidencias claras y espera un poco más cuando la postura es dudosa. Usa **Preciso** para requerir una postura más estable y reducir activaciones accidentales.
