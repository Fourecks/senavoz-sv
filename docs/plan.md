# SeñaVoz SV
## Documento de visión, alcance y plan técnico

**Versión:** 0.1  
**Estado:** Propuesta inicial para Code Jam  
**Fecha:** 5 de diciembre de 2026

## 1. Resumen

SeñaVoz SV será una aplicación web que usa la cámara para detectar la posición de las manos, reconocer un vocabulario pequeño y validado de Lengua de Señas Salvadoreña (LESSA), mostrar el resultado como texto y reproducirlo en voz.

El primer prototipo no pretende traducir conversaciones completas ni representar toda LESSA. Permitirá probar un conjunto acotado de señas aisladas. Incluirá un panel de configuración para agregar etiquetas y grabar ejemplos propios, de modo que se pueda calibrar el reconocedor sin entrenar una red neuronal desde cero.

## 2. Problema y propuesta de valor

En algunas interacciones cotidianas entre una persona que se comunica en LESSA y una persona oyente, puede faltar una forma rápida de expresar una palabra o necesidad. SeñaVoz SV explora una ayuda de comunicación para encuentros breves: la persona hace una seña, la aplicación propone texto y la persona decide si lo reproduce en voz.

La herramienta debe presentarse como apoyo experimental. No reemplaza a intérpretes ni garantiza una traducción correcta.

## 3. Objetivo del MVP

Demostrar de extremo a extremo que una persona puede:

1. Abrir una página y permitir el acceso a la cámara.
2. Ver si la aplicación detecta su mano.
3. Añadir una etiqueta y grabar ejemplos de una seña estática.
4. Probar esa seña en modo de reconocimiento.
5. Ver el texto propuesto y reproducirlo en voz.
6. Corregir o eliminar sus ejemplos de entrenamiento.

## 4. Usuarios y escenarios

### Usuario principal

Persona que hace una seña frente a la cámara para comunicar una palabra o frase breve a alguien oyente.

### Usuario de calibración

La misma persona u otra persona autorizada que añade ejemplos de cómo hace una seña para personalizar el vocabulario del dispositivo.

### Escenario de demostración

Una persona abre SeñaVoz SV en una laptop, selecciona el modo de configuración, registra varias señas elegidas con apoyo de una persona conocedora de LESSA, prueba el reconocimiento y usa el botón Hablar para comunicar el texto en voz alta.

## 5. Alcance funcional del MVP

### Incluido

- Interfaz web adaptable a laptop y móvil.
- Solicitud explícita de permiso de cámara y vista previa.
- Detección de una o dos manos, según viabilidad de implementación.
- Indicador visual cuando la mano está dentro del área de captura.
- Modo de configuración y captura de ejemplos etiquetados.
- Vocabulario cerrado administrado por el usuario.
- Reconocimiento inicial de señas estáticas aisladas.
- Texto reconocido en pantalla.
- Botón para pronunciar el texto y opción de activar pronunciación automática.
- Umbral de confianza configurable internamente y estado “No estoy seguro”.
- Guardado local de vocabulario y ejemplos.
- Acciones para probar, corregir, añadir ejemplos y borrar una etiqueta.
- Aviso claro sobre el carácter experimental y los límites del sistema.

### Fuera del MVP

- Traducción continua de conversaciones o frases completas.
- Reconocimiento robusto de señas dinámicas.
- Interpretación de gramática, expresiones faciales, postura y contexto.
- Traducción de español escrito a señas mediante avatar.
- Cuentas, autenticación, sincronización en nube o panel administrativo remoto.
- Garantía de precisión para todas las personas, edades, cámaras o condiciones de iluminación.
- Uso como servicio de interpretación médica, legal o de emergencia.

## 6. Stack propuesto

| Capa | Tecnología propuesta | Función |
|---|---|---|
| Interfaz | React + TypeScript | Pantallas de cámara, configuración y pruebas |
| Entorno de desarrollo | Vite | Servidor local y empaquetado web |
| Detección de manos | MediaPipe Tasks Vision, paquete @mediapipe/tasks-vision | Localizar puntos de referencia de manos en cuadros de video |
| Captura de cámara | API getUserMedia del navegador | Obtener el video después del permiso del usuario |
| Reconocedor inicial | Clasificador k-NN sencillo implementado en TypeScript | Comparar la seña observada con ejemplos etiquetados |
| Síntesis de voz | Web Speech API, SpeechSynthesis | Pronunciar en voz el texto reconocido |
| Almacenamiento local | IndexedDB | Guardar etiquetas, ejemplos de puntos y preferencias |
| Estilos | CSS o Tailwind CSS | Diseño adaptable y estados visuales |
| Pruebas automatizadas | Vitest para lógica; pruebas manuales en navegador | Verificar clasificación, flujo de captura y reproducción |
| Publicación futura | Hosting estático HTTPS | Permitir el uso de cámara desde un sitio publicado |

Las dependencias y sus versiones exactas se fijarán al iniciar la implementación y se documentarán en el archivo de dependencias del proyecto. La cámara generalmente requiere un contexto seguro como HTTPS o localhost.

## 7. Arquitectura del reconocimiento

### Flujo por cuadro

1. La cámara entrega un cuadro de video al navegador.
2. MediaPipe detecta los puntos de referencia de la mano.
3. La aplicación representa la mano como coordenadas, no como una etiqueta semántica.
4. La aplicación normaliza las coordenadas para reducir el efecto de la posición y el tamaño de la mano en la imagen.
5. El clasificador compara esos puntos con los ejemplos de la biblioteca local.
6. La interfaz muestra la etiqueta propuesta solo si la distancia y la diferencia frente a la segunda mejor etiqueta pasan los criterios de confianza definidos.
7. La persona confirma o reproduce el texto.

### Por qué empezar con k-NN

Para un vocabulario pequeño y ejemplos capturados en el dispositivo, k-NN ofrece una forma sencilla de comparar nuevas muestras contra ejemplos existentes. Evita presentar la calibración como si entrenara un modelo general de LESSA. El resultado será personalizado a las personas y condiciones con las que se capturen los ejemplos.

Se revisará si la normalización propuesta conserva las diferencias importantes entre señas. No se debe eliminar la orientación de la palma si esta distingue dos señas.

### Señales dinámicas

Una seña dinámica requiere conservar una secuencia temporal de puntos, no solo un cuadro. Se deja fuera del primer reconocedor. En una fase futura se podría representar cada ejemplo como una secuencia de landmarks y evaluar métodos de comparación temporal antes de entrenar modelos más complejos.

## 8. Biblioteca de señas y entrenamiento

La “biblioteca” del MVP será un conjunto de etiquetas y ejemplos locales. No será una biblioteca oficial ni un modelo entrenado con toda LESSA.

### Esquema de datos inicial

- **Signo:** identificador, etiqueta mostrada, texto a pronunciar, tipo (estático/dinámico), estado y fecha de creación.
- **Ejemplo:** identificador del signo, vector normalizado de landmarks, mano detectada, fecha y perfil local.
- **Preferencias:** idioma de voz, pronunciación automática activada o desactivada y umbrales del reconocedor.

No se almacenará video crudo en el MVP. Los ejemplos serán puntos de referencia derivados de la detección. Si en el futuro se desea guardar imágenes o videos, se requerirán consentimiento explícito, finalidad clara y opciones para revisar y borrar esos datos.

### Flujo guiado de captura

1. El usuario crea una etiqueta, por ejemplo “necesito ayuda”.
2. La interfaz muestra la etiqueta y da instrucciones para colocar las manos dentro del marco.
3. La app espera a que detecte la mano con estabilidad.
4. El usuario ejecuta la seña y toca Grabar ejemplo.
5. La app guarda una muestra representativa de landmarks cuando la mano está estable.
6. El proceso se repite en capturas separadas, con pequeñas variaciones naturales de distancia y posición.
7. La app muestra cuántos ejemplos se han agregado y permite descartar muestras incorrectas.
8. El usuario prueba la seña sin ver cuál etiqueta se espera; luego agrega ejemplos si se confunde.

Como punto de partida, se puede pedir entre 10 y 20 repeticiones independientes por etiqueta. La cantidad final se ajustará con pruebas: muchos cuadros seguidos de una misma ejecución no cuentan como ejemplos independientes.

### Biblioteca base y personalización

- La biblioteca inicial del prototipo debe usar señas escogidas con una persona conocedora de LESSA.
- La calibración del usuario añade ejemplos a un perfil local; no convierte esos ejemplos en una referencia oficial.
- Una sola persona grabando ejemplos permite una demostración personalizada, pero no permite afirmar que el reconocimiento funcionará para todo el mundo.
- Para generalizar, se necesitarían ejemplos consentidos de varias personas y una validación con personas que no participaron en la captura.
- Las definiciones y videos de referencia solo se incorporarán si hay permiso de uso y atribución apropiada.

## 9. Flujo de pantallas

### Inicio

- Nombre y propósito breve.
- Botón Usar cámara.
- Botón Configurar señas.
- Aviso de prototipo experimental.

### Reconocimiento

- Vista de cámara con marco guía.
- Indicador Mano detectada / No se detecta una mano.
- Texto de la seña propuesta.
- Nivel o estado de confianza: Reconocida / Repite la seña / No estoy seguro.
- Botones Hablar, Corregir y Pausar.
- Historial temporal de las últimas frases, con botón para limpiar.

### Configuración

- Lista de etiquetas.
- Crear etiqueta con texto visible y texto hablado.
- Guía de captura y contador de ejemplos.
- Vista previa de landmarks para diagnóstico.
- Probar reconocimiento, corregir ejemplo y borrar etiqueta.
- Restablecer toda la biblioteca local.

## 10. Reglas de interacción y seguridad de uso

- La voz automática estará desactivada por defecto; la persona podrá activarla.
- La app no repetirá la misma palabra en cada cuadro de cámara. Tras reconocerla, esperará a que la mano salga del marco o a que el usuario reinicie la captura.
- Si el sistema duda, no debe inventar una palabra: mostrará “No estoy seguro”.
- Siempre debe existir una forma de corregir el texto antes de pronunciarlo.
- La persona debe poder detener la cámara y borrar sus ejemplos.
- La interfaz explicará que el reconocimiento depende de las señas y ejemplos agregados.
- No se afirmará que la aplicación traduce LESSA completa.

## 11. Privacidad

- Pedir permiso antes de activar la cámara.
- Mantener el procesamiento y almacenamiento local en el MVP, salvo que se decida explícitamente otra cosa.
- No enviar imágenes ni landmarks a un servidor.
- No guardar video crudo por defecto.
- Dar controles visibles para detener la cámara y borrar los datos locales.
- Explicar cualquier cambio futuro que implique sincronización, análisis remoto o uso de datos de otras personas.

## 12. Criterios de aceptación del MVP

El prototipo se considera demostrable cuando:

1. En localhost o HTTPS, el usuario puede dar permiso y ver la cámara.
2. El detector muestra puntos de referencia cuando encuentra una mano y un estado claro cuando no la encuentra.
3. Se puede crear al menos una etiqueta y guardar ejemplos asociados.
4. Los ejemplos sobreviven a una recarga del navegador en el mismo dispositivo.
5. El reconocedor distingue las etiquetas de prueba en condiciones similares a las de captura y se abstiene cuando no alcanza el umbral definido.
6. La interfaz muestra la etiqueta reconocida sin emitir voz repetida cuadro tras cuadro.
7. El botón Hablar lee el texto en un navegador con una voz compatible.
8. El usuario puede corregir o borrar ejemplos y eliminar todos los datos locales.
9. Al probar con alguien distinto de la persona que calibró, la interfaz no oculta que el rendimiento puede ser menor.

Las pruebas de aceptación se harán con el vocabulario realmente elegido y personas conocedoras de LESSA. No se establecerá una cifra de precisión hasta contar con un conjunto de prueba representativo.

## 13. Plan de documentación del proyecto

La documentación vivirá junto al código en Markdown y se actualizará en cada cambio que afecte instalación, uso, datos, arquitectura o alcance.

### Documentos previstos

- **README.md:** problema, alcance, requisitos, instalación local, ejecución, permisos de cámara, uso del MVP y límites conocidos.
- **docs/product.md:** usuarios, problema, objetivos, funciones del MVP, exclusiones y criterios de aceptación.
- **docs/architecture.md:** componentes, flujo de datos, detector, clasificador, almacenamiento y privacidad.
- **docs/sign-library.md:** formato de etiquetas y ejemplos, proceso de captura, validación cultural, permisos y reglas para agregar señas.
- **docs/testing.md:** pruebas unitarias, pruebas de navegador, protocolo de evaluación y resultados por condición.
- **docs/decisions/:** decisiones técnicas breves con contexto, elección y consecuencias; por ejemplo, por qué empezar con landmarks y k-NN.
- **CHANGELOG.md:** cambios visibles por versión.

### Regla de mantenimiento

Cada tarea que modifique comportamiento debe actualizar la documentación correspondiente en la misma entrega. Las afirmaciones sobre precisión, compatibilidad y vocabulario se respaldarán con pruebas o se identificarán claramente como pendientes. Las decisiones que cambien el alcance se registrarán antes de implementarse.

### Orden para construir la documentación

1. Aprobar alcance y exclusiones de este documento.
2. Crear README y product spec antes de programar.
3. Crear arquitectura cuando se confirme el flujo técnico.
4. Crear sign-library antes de recopilar ejemplos reales.
5. Registrar decisiones técnicas mientras se seleccionan dependencias.
6. Completar testing y changelog conforme exista código y resultados.

## 14. Plan de trabajo

### Etapa 1: Aterrizar vocabulario

- Elegir un grupo pequeño de señas estáticas que se puedan distinguir.
- Consultar a una persona conocedora de LESSA.
- Definir para cada seña su etiqueta y texto hablado.
- Registrar de quién es la validación y qué permisos se tienen para los materiales.

### Etapa 2: Esqueleto visual

- Crear el proyecto React + TypeScript + Vite.
- Construir pantallas de inicio, cámara, configuración y estado de permisos.
- Probar diseño adaptable sin reconocimiento todavía.

### Etapa 3: Cámara y landmarks

- Solicitar cámara.
- Mostrar video y landmarks detectados.
- Mostrar estados de error, carga y ausencia de mano.
- Evitar bloquear la interfaz al procesar cuadros.

### Etapa 4: Captura y biblioteca local

- Crear etiquetas.
- Capturar, revisar, borrar y guardar ejemplos en IndexedDB.
- Implementar restablecimiento y exportación diagnóstica opcional sin video.

### Etapa 5: Clasificador y texto

- Normalizar landmarks.
- Implementar k-NN inicial y abstención.
- Mostrar resultado estable y evitar detecciones duplicadas.
- Probar contra muestras no usadas durante la calibración.

### Etapa 6: Voz y acabado

- Integrar SpeechSynthesis.
- Dejar voz manual por defecto y ofrecer configuración de voz automática.
- Revisar accesibilidad de botones, mensajes y estados.
- Preparar una demo con limitaciones comunicadas con claridad.

## 15. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Confundir detección de manos con traducción de LESSA | Explicar que MediaPipe detecta landmarks; el clasificador local asigna etiquetas aprendidas |
| Sobreajuste a una sola persona | Llamar calibración personal al flujo y no prometer generalización |
| Elegir señas dinámicas para un clasificador estático | Validar previamente el vocabulario y aplazar las dinámicas |
| Etiquetas lingüísticamente incorrectas | Revisar cada seña con una persona conocedora de LESSA |
| Voz repetida o texto incorrecto | Confirmación manual por defecto, umbral, estado de duda y corrección |
| Cámara no disponible o sin permiso | Estados guiados y opción de probar sin cámara |
| Baja precisión en distintas luces o cámaras | Probar condiciones diferentes y documentar dónde falla |
| Uso de recursos lingüísticos sin permiso | Confirmar licencias y autorizaciones antes de incorporar materiales |

## 16. Recursos técnicos de referencia

- MediaPipe Hand Landmarker para Web: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js
- Web Speech API, síntesis de voz: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis
- La biblioteca lingüística inicial y sus materiales de referencia deben seleccionarse y verificarse con fuentes de LESSA y permisos aplicables antes de su incorporación.

## 17. Decisiones pendientes antes de implementar

1. Definir el conjunto inicial de señas con una persona conocedora de LESSA.
2. Confirmar si el primer demo será de una mano únicamente o si requiere dos manos.
3. Elegir laptop como dispositivo principal para el Code Jam; móvil puede quedar como diseño adaptable.
4. Decidir si el usuario crea todas las etiquetas o si el proyecto trae algunas etiquetas de demostración validadas.
5. Confirmar el nombre definitivo de la app y su estilo visual.

