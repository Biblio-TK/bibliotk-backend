import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class IsbnParamDto {
  /**
   * Código ISBN-10 o ISBN-13 del libro (con o sin guiones separadores).
   * @example '9780132350884'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.replace(/[-\s]/g, '').trim().toUpperCase()
      : value,
  )
  @IsString({ message: 'El ISBN debe ser una cadena de texto.' })
  @IsNotEmpty({ message: 'El parámetro ISBN es obligatorio.' })
  @Matches(/^(?:\d{9}[\dX]|\d{13})$/, {
    message:
      'El ISBN proporcionado debe tener un formato válido de 10 o 13 caracteres (ISBN-10 o ISBN-13).',
  })
  isbn!: string;
}
