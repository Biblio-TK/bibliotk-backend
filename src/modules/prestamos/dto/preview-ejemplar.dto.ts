import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class PreviewEjemplarQueryDto {
  /**
   * Código de inventario del ejemplar (ej. BTK-2026-CC0001), código ISBN-10/ISBN-13 o UUID del ejemplar físico.
   * @example 'BTK-2026-CC0001'
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({
    message:
      'Debe proporcionar un código de inventario o ISBN para consultar la vista previa.',
  })
  @MaxLength(64)
  codigo!: string;
}
