# Arquitectura inicial

1. La página solicita permiso de cámara mediante `getUserMedia`.
2. MediaPipe Hand Landmarker procesa cuadros en el navegador y entrega 21 landmarks.
3. `normalizeLandmarks` centra y escala la geometría de la mano; la orientación se conserva.
4. `predict` compara la muestra actual con los ejemplos guardados y se abstiene si la distancia o separación entre clases no es suficiente.
5. React mantiene el texto propuesto; `SpeechSynthesis` lo pronuncia al estabilizarse el reconocimiento. La voz automática viene activada. El botón Hablar permite repetir el resultado.
6. `db.ts` guarda etiquetas y vectores en IndexedDB. No se persiste video.

El detector entrega puntos de referencia, no significado lingüístico. El clasificador solo puede reconocer las etiquetas y ejemplos que se hayan agregado.
