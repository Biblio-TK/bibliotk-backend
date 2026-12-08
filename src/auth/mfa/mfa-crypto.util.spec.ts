import { randomBytes } from 'node:crypto';
import { decryptSecret, encryptSecret } from './mfa-crypto.util';

describe('mfa-crypto.util', () => {
  const key = randomBytes(32);

  it('cifra y descifra un secreto (round-trip)', () => {
    const encrypted = encryptSecret('JBSWY3DPEHPK3PXP', key);
    expect(encrypted).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(encrypted, key)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('genera cifrados distintos por IV aleatorio', () => {
    expect(encryptSecret('abc', key)).not.toBe(encryptSecret('abc', key));
  });

  it('falla con otra clave o contenido alterado', () => {
    const encrypted = encryptSecret('abc', key);
    expect(() => decryptSecret(encrypted, randomBytes(32))).toThrow();
    const [iv, tag] = encrypted.split('.');
    expect(() => decryptSecret(`${iv}.${tag}.AAAA`, key)).toThrow();
  });
});
