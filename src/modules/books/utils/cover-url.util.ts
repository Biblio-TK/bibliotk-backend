const GOOGLE_BOOKS_COVER_HOSTS = new Set([
  'books.google.com',
  'books.googleusercontent.com',
]);

function upgradeAndParseCoverUrl(
  rawUrl: string | null | undefined,
): URL | null {
  if (typeof rawUrl !== 'string') {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const httpsUrl = trimmed.replace(/^http:\/\//i, 'https://');

  try {
    return new URL(httpsUrl);
  } catch {
    return null;
  }
}

/**
 * Normaliza una URL de portada proveniente de Google Books usando HTTPS, `zoom=1` y sin `edge=curl`.
 */
export function normalizeGoogleBooksCoverUrl(
  rawUrl: string | null | undefined,
): string | null {
  const parsed = upgradeAndParseCoverUrl(rawUrl);
  if (!parsed) {
    return null;
  }

  if (parsed.searchParams.get('edge')?.toLowerCase() === 'curl') {
    parsed.searchParams.delete('edge');
  }

  parsed.searchParams.set('zoom', '1');
  return parsed.toString();
}

/**
 * Normaliza una URL de portada proveniente de Open Library usando HTTPS y `?default=false` para evitar píxeles vacíos 1×1.
 */
export function normalizeOpenLibraryCoverUrl(
  rawUrl: string | null | undefined,
): string | null {
  const parsed = upgradeAndParseCoverUrl(rawUrl);
  if (!parsed) {
    return null;
  }

  parsed.searchParams.set('default', 'false');
  return parsed.toString();
}

/**
 * Normaliza una URL externa según su proveedor conocido (Google Books u Open Library) manteniendo HTTPS.
 */
export function normalizeExternalCoverUrlForProvider(
  rawUrl: string | null | undefined,
): string | null {
  const parsed = upgradeAndParseCoverUrl(rawUrl);
  if (!parsed) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (GOOGLE_BOOKS_COVER_HOSTS.has(host)) {
    return normalizeGoogleBooksCoverUrl(parsed.toString());
  }
  if (host === 'covers.openlibrary.org') {
    return normalizeOpenLibraryCoverUrl(parsed.toString());
  }

  return parsed.toString();
}
