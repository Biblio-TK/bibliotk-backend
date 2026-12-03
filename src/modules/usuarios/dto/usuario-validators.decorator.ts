import { registerDecorator, type ValidationOptions } from 'class-validator';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;
export const MIN_LIMITE_LIBROS = 0;
export const MAX_LIMITE_LIBROS = 10;
export const MIN_DIAS_PRESTAMO = 1;
export const MAX_DIAS_PRESTAMO = 30;

export const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,72}$/;

export const STRONG_PASSWORD_MESSAGE =
  'La contraseña debe tener entre 8 y 72 caracteres e incluir al menos una mayúscula, una minúscula, un número y un carácter especial.';

export const FUTURE_DATE_MESSAGE =
  'La fecha de expiración de la credencial debe ser posterior a la fecha y hora actuales.';

/**
 * Verifica si el valor cumple con la política de contraseña robusta del sistema.
 */
export function isStrongPassword(value: unknown): value is string {
  return typeof value === 'string' && STRONG_PASSWORD_REGEX.test(value);
}

/**
 * Verifica si una cadena ISO 8601 representa una fecha válida estrictamente posterior al instante actual.
 */
export function isFutureIsoDate(value: unknown): boolean {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return false;
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return false;
  }

  return parsedDate.getTime() > Date.now();
}

/**
 * Decorador de validación que exige una contraseña robusta (mínimo 8 caracteres,
 * 1 mayúscula, 1 minúscula, 1 número y 1 carácter especial).
 */
export function IsStrongUsuarioPassword(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (target: object, propertyKey: string | symbol): void => {
    registerDecorator({
      name: 'isStrongUsuarioPassword',
      target: target.constructor,
      propertyName: String(propertyKey),
      options: {
        message: STRONG_PASSWORD_MESSAGE,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          return isStrongPassword(value);
        },
        defaultMessage(): string {
          return STRONG_PASSWORD_MESSAGE;
        },
      },
    });
  };
}

/**
 * Decorador de validación que exige que una fecha ISO 8601 sea estrictamente posterior al momento actual.
 */
export function IsFutureIsoDate(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (target: object, propertyKey: string | symbol): void => {
    registerDecorator({
      name: 'isFutureIsoDate',
      target: target.constructor,
      propertyName: String(propertyKey),
      options: {
        message: FUTURE_DATE_MESSAGE,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          return isFutureIsoDate(value);
        },
        defaultMessage(): string {
          return FUTURE_DATE_MESSAGE;
        },
      },
    });
  };
}
