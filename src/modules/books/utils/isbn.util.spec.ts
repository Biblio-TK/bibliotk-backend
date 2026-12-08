import {
  getIsbnLookupCandidates,
  isValidIsbn10,
  isValidIsbn13,
  isbn10ToIsbn13,
  isbn13ToIsbn10,
  normalizeIsbn,
} from './isbn.util';

describe('isbn.util', () => {
  describe('normalizeIsbn', () => {
    it('debe eliminar guiones, espacios y convertir a mayúsculas', () => {
      expect(normalizeIsbn(' 978-0-13-235088-4 ')).toBe('9780132350884');
      expect(normalizeIsbn('0-439-42089-x')).toBe('043942089X');
    });
  });

  describe('validación de dígitos verificadores', () => {
    it('debe validar correctamente ISBN-10 válidos (incluyendo X) e inválidos', () => {
      expect(isValidIsbn10('0132350882')).toBe(true);
      expect(isValidIsbn10('0-439-42089-x')).toBe(true);
      expect(isValidIsbn10('0132350883')).toBe(false);
      expect(isValidIsbn10('9780132350884')).toBe(false);
    });

    it('debe validar correctamente ISBN-13 válidos e inválidos', () => {
      expect(isValidIsbn13('9780132350884')).toBe(true);
      expect(isValidIsbn13('978-0-439-42089-1')).toBe(true);
      expect(isValidIsbn13('9780132350885')).toBe(false);
      expect(isValidIsbn13('0132350882')).toBe(false);
    });
  });

  describe('conversión ISBN-10 ↔ ISBN-13', () => {
    it('debe convertir ISBN-10 válido a ISBN-13 (incluyendo dígito X)', () => {
      expect(isbn10ToIsbn13('0132350882')).toBe('9780132350884');
      expect(isbn10ToIsbn13('0-439-42089-x')).toBe('9780439420891');
      expect(isbn10ToIsbn13('0132350889')).toBeNull();
    });

    it('debe convertir ISBN-13 con prefijo 978 a ISBN-10 y retornar null para prefijo 979', () => {
      expect(isbn13ToIsbn10('9780132350884')).toBe('0132350882');
      expect(isbn13ToIsbn10('9780439420891')).toBe('043942089X');
      expect(isbn13ToIsbn10('9791090636071')).toBeNull();
      expect(isbn13ToIsbn10('9780132350880')).toBeNull();
    });
  });

  describe('getIsbnLookupCandidates', () => {
    it('debe devolver el código original y su equivalente convertido sin duplicados', () => {
      expect(getIsbnLookupCandidates('0-13-235088-2')).toEqual([
        '0132350882',
        '9780132350884',
      ]);
      expect(getIsbnLookupCandidates('978-0-13-235088-4')).toEqual([
        '9780132350884',
        '0132350882',
      ]);
    });

    it('debe devolver solo el código normalizado cuando no tiene equivalente convertible', () => {
      expect(getIsbnLookupCandidates('9791090636071')).toEqual([
        '9791090636071',
      ]);
      expect(getIsbnLookupCandidates('9780000000000')).toEqual([
        '9780000000000',
      ]);
      expect(getIsbnLookupCandidates('   ')).toEqual([]);
    });
  });
});
