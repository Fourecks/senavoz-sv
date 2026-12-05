const lessaVirtual = 'https://www.youtube.com/@lessavirtual';
export const universityDictionary = 'https://editorial.ues.edu.sv/dees-lessa/';

export const catalogGroups = [
  { name: 'Abecedario', source: 'Abecedario LESSA · Asociación Paracentral Salvadoreña', url: 'https://www.youtube.com/watch?v=Aau7ywl_9Nc',
    terms: [...'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'] },
  { name: 'Números', source: 'LESSA Virtual', url: lessaVirtual,
    terms: Array.from({ length: 21 }, (_, i) => String(i)) },
  { name: 'Saludos y conversación', source: 'Vocabulario de LESSA Virtual', url: lessaVirtual,
    terms: ['Hola', 'Buenos días', 'Buenas tardes', 'Buenas noches', 'Adiós', 'Gracias', 'Por favor', 'Permiso', 'Sí', 'No', 'Ayuda', 'No entiendo', '¿Cómo estás?', '¿Cuál es tu nombre?', '¿Dónde?', '¿Cuándo?', '¿Quién?', '¿Qué?', '¿Por qué?'] },
  { name: 'Días y tiempo', source: 'Días de la semana · LESSA Virtual', url: 'https://www.youtube.com/watch?v=q2Cex8vxr_M',
    terms: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo', 'Hoy', 'Ayer', 'Mañana'] },
  { name: 'Frutas y alimentos', source: 'Frutas en LESSA · LESSA Virtual', url: 'https://www.youtube.com/watch?v=GUa6_9jjs7I',
    terms: ['Manzana', 'Banano', 'Naranja', 'Mango', 'Piña', 'Sandía', 'Uva', 'Papaya', 'Agua', 'Pan', 'Arroz', 'Frijoles'] },
  { name: 'Universidad y estudio', source: 'DEES-LESSA · Universidad de El Salvador', url: universityDictionary,
    terms: ['Universidad', 'Facultad', 'Estudiante', 'Docente', 'Aula', 'Biblioteca', 'Clase', 'Examen', 'Inscripción', 'Beca', 'Graduación', 'Ingeniería', 'Laboratorio', 'Investigación'] },
];

export function searchKey(text: string) {
  return text.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '').trim();
}
