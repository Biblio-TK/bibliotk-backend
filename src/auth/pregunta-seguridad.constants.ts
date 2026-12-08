/**
 * Catálogo cerrado de preguntas de seguridad. Se evita que el usuario escriba
 * su propia pregunta para impedir preguntas triviales («¿1+1?») o con la
 * respuesta dentro del texto. Las preguntas piden datos personales difíciles de
 * deducir desde redes sociales o el expediente escolar.
 */
export const CATALOGO_PREGUNTAS_SEGURIDAD = [
  '¿Cómo se llamaba tu primera mascota?',
  '¿Cuál fue el primer libro que leíste por gusto?',
  '¿Cómo se llamaba tu maestra o maestro favorito de la primaria?',
  '¿Cuál era el apodo de tu mejor amigo de la infancia?',
  '¿En qué calle vivías cuando tenías diez años?',
  '¿Cuál fue el primer concierto o evento al que asististe?',
  '¿Cuál es el segundo nombre de tu hermano o hermana mayor?',
  '¿Cuál era tu platillo favorito cuando eras niño o niña?',
] as const;

export type PreguntaSeguridad = (typeof CATALOGO_PREGUNTAS_SEGURIDAD)[number];

/** Respuestas incorrectas consecutivas que bloquean el método. */
export const PREGUNTA_MAX_INTENTOS = 5;

/** Minutos que el método queda bloqueado tras superar los intentos. */
export const PREGUNTA_BLOQUEO_MINUTOS = 30;

/** Vigencia del token de un solo uso emitido al acertar la respuesta. */
export const PREGUNTA_TOKEN_TTL_MINUTOS = 10;

export const PREGUNTA_RESPUESTA_MIN = 2;
export const PREGUNTA_RESPUESTA_MAX = 100;

/**
 * Normaliza la respuesta antes de hashearla o compararla: sin acentos ni
 * diéresis, minúsculas, sin espacios extremos y con espacios internos
 * colapsados. Así «Firulais», « firuláis » y «FIRULAIS» son la misma respuesta.
 */
export function normalizarRespuestaSeguridad(respuesta: string): string {
  return respuesta
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}
