import { registerDecorator, type ValidationOptions } from 'class-validator';

export const MAX_COSTO_ESTIMADO_LIBRO = 50000;

const PATRON_COSTO_ESTIMADO = /^\d+(?:\.\d{1,2})?$/;

/**
 * Transforma y normaliza `costoEstimado` a string decimal con 2 decimales
 * únicamente cuando es un monto válido en el rango `[0, 50000]` con hasta 2 decimales.
 * Cualquier otro valor se preserva sin redondear para que `class-validator` lo rechace con 400.
 */
export function transformarCostoEstimado({
  value,
}: {
  value: unknown;
}): unknown {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return null;
    }
    if (PATRON_COSTO_ESTIMADO.test(trimmed)) {
      const numero = Number(trimmed);
      if (
        Number.isFinite(numero) &&
        numero >= 0 &&
        numero <= MAX_COSTO_ESTIMADO_LIBRO
      ) {
        return numero.toFixed(2);
      }
    }
    return trimmed;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return value;
    }
    const bruto = String(value);
    if (
      PATRON_COSTO_ESTIMADO.test(bruto) &&
      value >= 0 &&
      value <= MAX_COSTO_ESTIMADO_LIBRO
    ) {
      return value.toFixed(2);
    }
    return bruto;
  }
  return value;
}

/**
 * Verifica que un costo estimado normalizado sea numérico no negativo con máximo 2 decimales
 * y no exceda `$50,000.00` MXN.
 */
export function IsCostoEstimadoValido(validationOptions?: ValidationOptions) {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'isCostoEstimadoValido',
      target: target.constructor,
      propertyName,
      options: {
        message:
          'El costo estimado debe estar entre $0.00 y $50,000.00 MXN con un máximo de 2 decimales.',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string' || !PATRON_COSTO_ESTIMADO.test(value)) {
            return false;
          }
          const numero = Number(value);
          return (
            Number.isFinite(numero) &&
            numero >= 0 &&
            numero <= MAX_COSTO_ESTIMADO_LIBRO
          );
        },
      },
    });
  };
}
