const NAVEGADORES: ReadonlyArray<[RegExp, string]> = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\b(?:OPR|Opera)\//, 'Opera'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
  [/\bPostmanRuntime\//, 'Postman'],
  [/\bcurl\//, 'curl'],
];

const SISTEMAS: ReadonlyArray<[RegExp, string]> = [
  [/\bWindows NT\b/, 'Windows'],
  [/\bAndroid\b/, 'Android'],
  [/\b(?:iPhone|iPad|iPod)\b/, 'iOS'],
  [/\bMac OS X\b/, 'macOS'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bLinux\b/, 'Linux'],
];

const LONGITUD_MAXIMA = 120;

function buscar(
  userAgent: string,
  patrones: ReadonlyArray<[RegExp, string]>,
): string | undefined {
  return patrones.find(([patron]) => patron.test(userAgent))?.[1];
}

/**
 * Convierte un User-Agent en una descripción corta y legible
 * (p. ej. "Chrome en Windows"). Devuelve `null` si no hay User-Agent.
 */
export function describirDispositivo(
  userAgent: string | null | undefined,
): string | null {
  const ua = userAgent?.trim();
  if (!ua) {
    return null;
  }

  const navegador = buscar(ua, NAVEGADORES);
  const sistema = buscar(ua, SISTEMAS);

  const descripcion =
    navegador && sistema
      ? `${navegador} en ${sistema}`
      : (navegador ?? sistema ?? 'Dispositivo desconocido');

  return descripcion.slice(0, LONGITUD_MAXIMA);
}
