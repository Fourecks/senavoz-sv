# Verificación

## Compilación

Ejecutar `npm run build` para validar TypeScript y generar el paquete web.

## Prueba manual en navegador

- Permitir cámara y confirmar que aparecen los puntos de la mano.
- Rechazar permiso o apagar cámara y revisar que se muestre una explicación útil.
- Crear una etiqueta, capturar muestras y recargar la página; confirmar persistencia.
- Probar una etiqueta entrenada y un gesto no incluido; revisar que el sistema puede abstenerse.
- Probar voz automática al reconocer una seña, voz manual al desactivarla y reinicio de la detección.
- Borrar una etiqueta y toda la biblioteca; confirmar que desaparecen de IndexedDB.
- Repetir con una persona distinta para observar y documentar el efecto de la calibración personalizada.

## Límite de la medición

No publicar porcentajes de precisión hasta separar ejemplos de entrenamiento y evaluación y probar con varias personas, señas y condiciones de cámara.
