const ISBN10_REGEX = /^\d{9}[\dX]$/;
const ISBN13_REGEX = /^\d{13}$/;

/**
 * Normaliza un código ISBN eliminando guiones, espacios y convirtiendo a mayúsculas.
 */
export function normalizeIsbn(rawIsbn: string): string {
  return rawIsbn.replace(/[-\s]/g, '').trim().toUpperCase();
}

/**
 * Valida la estructura y dígito verificador módulo 11 de un ISBN-10.
 */
export function isValidIsbn10(rawIsbn: string): boolean {
  const isbn = normalizeIsbn(rawIsbn);
  if (!ISBN10_REGEX.test(isbn)) {
    return false;
  }

  let sum = 0;
  for (let index = 0; index < 10; index += 1) {
    const char = isbn[index];
    const digit = char === 'X' ? 10 : Number.parseInt(char, 10);
    sum += digit * (10 - index);
  }

  return sum % 11 === 0;
}

/**
 * Valida la estructura y dígito verificador módulo 10 de un ISBN-13.
 */
export function isValidIsbn13(rawIsbn: string): boolean {
  const isbn = normalizeIsbn(rawIsbn);
  if (!ISBN13_REGEX.test(isbn)) {
    return false;
  }

  let sum = 0;
  for (let index = 0; index < 13; index += 1) {
    const digit = Number.parseInt(isbn[index], 10);
    sum += index % 2 === 0 ? digit : digit * 3;
  }

  return sum % 10 === 0;
}

/**
 * Convierte un ISBN-10 válido a su equivalente ISBN-13 (prefijo 978).
 * Retorna null si la entrada no es un ISBN-10 válido.
 */
export function isbn10ToIsbn13(rawIsbn: string): string | null {
  const isbn10 = normalizeIsbn(rawIsbn);
  if (!isValidIsbn10(isbn10)) {
    return null;
  }

  const core = `978${isbn10.slice(0, 9)}`;
  let sum = 0;
  for (let index = 0; index < 12; index += 1) {
    const digit = Number.parseInt(core[index], 10);
    sum += index % 2 === 0 ? digit : digit * 3;
  }

  const checkDigit = (10 - (sum % 10)) % 10;
  return `${core}${checkDigit}`;
}

/**
 * Convierte un ISBN-13 válido con prefijo 978 a su equivalente ISBN-10.
 * Los ISBN-13 con prefijo 979 no tienen equivalente ISBN-10 y retornan null.
 */
export function isbn13ToIsbn10(rawIsbn: string): string | null {
  const isbn13 = normalizeIsbn(rawIsbn);
  if (!isValidIsbn13(isbn13) || !isbn13.startsWith('978')) {
    return null;
  }

  const body = isbn13.slice(3, 12);
  let sum = 0;
  for (let index = 0; index < 9; index += 1) {
    const digit = Number.parseInt(body[index], 10);
    sum += digit * (10 - index);
  }

  const remainder = (11 - (sum % 11)) % 11;
  const checkChar = remainder === 10 ? 'X' : String(remainder);
  return `${body}${checkChar}`;
}

/**
 * Devuelve la lista ordenada y sin duplicados de códigos ISBN a consultar
 * (el ISBN normalizado original y, cuando aplica, su equivalente ISBN-13 / ISBN-10).
 */
export function getIsbnLookupCandidates(rawIsbn: string): string[] {
  const normalized = normalizeIsbn(rawIsbn);
  if (!normalized) {
    return [];
  }

  const candidates: string[] = [normalized];

  if (normalized.length === 10) {
    const equivalent13 = isbn10ToIsbn13(normalized);
    if (equivalent13 && !candidates.includes(equivalent13)) {
      candidates.push(equivalent13);
    }
  } else if (normalized.length === 13) {
    const equivalent10 = isbn13ToIsbn10(normalized);
    if (equivalent10 && !candidates.includes(equivalent10)) {
      candidates.push(equivalent10);
    }
  }

  return candidates;
}
