import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ALLOWED_EXTERNAL_COVER_HOSTS } from '../storage.constants';

export const externalImageDeps = {
  lookup: (hostname: string) => dnsLookup(hostname, { all: true }),
};

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) {
    return true;
  }

  const octets = parts.map((part) => Number.parseInt(part, 10));
  if (octets.some((octet) => Number.isNaN(octet) || octet < 0 || octet > 255)) {
    return true;
  }

  const [a, b, c] = octets;

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved

  return false;
}

function expandIpv6Groups(ipv6: string): number[] | null {
  const withoutZone = ipv6.split('%')[0].toLowerCase();
  const segments = withoutZone.split('::');
  if (segments.length > 2) {
    return null;
  }

  const expandHalf = (half: string): number[] | null => {
    if (half.length === 0) {
      return [];
    }
    const items = half.split(':');
    const result: number[] = [];
    for (let idx = 0; idx < items.length; idx += 1) {
      const token = items[idx];
      if (token.includes('.')) {
        if (idx !== items.length - 1 || isIP(token) !== 4) {
          return null;
        }
        const octets = token.split('.').map((p) => Number.parseInt(p, 10));
        result.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) {
          return null;
        }
        result.push(Number.parseInt(token, 16));
      }
    }
    return result;
  };

  const left = expandHalf(segments[0]);
  if (!left) {
    return null;
  }

  if (segments.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = expandHalf(segments[1]);
  if (!right) {
    return null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }

  return [...left, ...Array<number>(missing).fill(0), ...right];
}

/**
 * Determina si una dirección IP pertenece a un rango privado, loopback, link-local o reservado.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip
    .trim()
    .replace(/^\[|\]$/g, '')
    .split('%')[0];
  const family = isIP(cleaned);

  if (family === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }

  if (family === 6) {
    const groups = expandIpv6Groups(cleaned);
    if (!groups) {
      return true;
    }

    const isAllZero = groups.every((g) => g === 0);
    if (isAllZero) {
      return true; // ::
    }

    const isLoopback =
      groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
    if (isLoopback) {
      return true; // ::1
    }

    const isIpv4Mapped =
      groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
    if (isIpv4Mapped) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff;
      const d = groups[7] & 0xff;
      return isPrivateOrReservedIpv4(`${a}.${b}.${c}.${d}`);
    }

    const first = groups[0];
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)

    return false;
  }

  return true;
}

/**
 * Verifica que el hostname pertenezca explícitamente a la lista blanca (o subdominios de `archive.org`) y no sea una IP literal.
 */
export function isAllowedExternalCoverHost(
  hostname: string,
  allowedHosts: readonly string[] = ALLOWED_EXTERNAL_COVER_HOSTS,
): boolean {
  const normalized = hostname
    .trim()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase();

  if (normalized.length === 0 || isIP(normalized) !== 0) {
    return false;
  }

  if (allowedHosts.includes(normalized)) {
    return true;
  }

  if (normalized.endsWith('.archive.org')) {
    return true;
  }

  return false;
}

/**
 * Valida protocolo HTTPS, lista blanca de dominios y resolución DNS sin IPs privadas para prevenir SSRF.
 */
export async function validateExternalCoverUrl(
  rawUrl: string,
  allowedHosts: readonly string[] = ALLOWED_EXTERNAL_COVER_HOSTS,
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BadRequestException('La URL de portada externa no es válida.');
  }

  if (parsed.protocol !== 'https:') {
    throw new BadRequestException(
      'Solo se permiten URLs HTTPS para descargar portadas externas.',
    );
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException(
      'La URL de portada externa no debe incluir credenciales embebidas.',
    );
  }

  if (parsed.port !== '' && parsed.port !== '443') {
    throw new BadRequestException(
      'Solo se permite el puerto HTTPS estándar al descargar portadas externas.',
    );
  }

  if (!isAllowedExternalCoverHost(parsed.hostname, allowedHosts)) {
    throw new BadRequestException(
      `El dominio de la portada (${parsed.hostname}) no pertenece a los proveedores permitidos.`,
    );
  }

  const normalizedHost = parsed.hostname
    .trim()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase();

  const records = await externalImageDeps.lookup(normalizedHost);
  if (!Array.isArray(records) || records.length === 0) {
    throw new BadRequestException(
      `No fue posible resolver el host ${normalizedHost}.`,
    );
  }

  if (records.some((record) => isPrivateOrReservedIp(record.address))) {
    throw new BadRequestException(
      `El host ${normalizedHost} resolvió a una dirección IP privada o reservada.`,
    );
  }

  return parsed;
}

/**
 * Normaliza la cabecera Content-Type sin parámetros adicionales (convirtiendo `image/jpg` en `image/jpeg`).
 */
export function normalizeImageMimeType(
  contentTypeHeader: string | null,
): string {
  if (!contentTypeHeader) {
    return '';
  }

  const baseType = contentTypeHeader.split(';')[0]?.trim().toLowerCase() ?? '';
  if (baseType === 'image/jpg') {
    return 'image/jpeg';
  }

  return baseType;
}

/**
 * Lee el cuerpo de una respuesta HTTP aplicando un límite estricto de tamaño en bytes.
 */
export async function readResponseBufferWithLimit(
  response: Response,
  maxBytes: number,
): Promise<Buffer> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (!Number.isNaN(declaredLength) && declaredLength > maxBytes) {
      throw new PayloadTooLargeException(
        `La portada externa excede el tamaño máximo permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`,
      );
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel();
            throw new PayloadTooLargeException(
              `La portada externa excede el tamaño máximo permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`,
            );
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }

    return Buffer.concat(chunks);
  }

  const arrayBuffer = await response.arrayBuffer();
  if (arrayBuffer.byteLength > maxBytes) {
    throw new PayloadTooLargeException(
      `La portada externa excede el tamaño máximo permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    );
  }

  return Buffer.from(arrayBuffer);
}
