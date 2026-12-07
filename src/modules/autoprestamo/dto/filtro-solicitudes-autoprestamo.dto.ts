import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class FiltroSolicitudesAutoprestamoDto {
  /**
   * Búsqueda general por folio (`AP-...`), matrícula o nombre del lector.
   * @example '20260001'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    return value;
  })
  @IsString()
  @MaxLength(120)
  busqueda?: string;

  /**
   * Filtro directo por folio de solicitud (`AP-...`).
   * @example 'AP-A1B2C3D4'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    return value;
  })
  @IsString()
  @MaxLength(32)
  folio?: string;

  /**
   * Filtro directo por matrícula del lector.
   * @example '20260001'
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    return value;
  })
  @IsString()
  @MaxLength(40)
  matricula?: string;

  /**
   * Limita el listado únicamente a solicitudes creadas el día actual.
   * @example true
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      const lowered = value.trim().toLowerCase();
      if (lowered === 'true') {
        return true;
      }
      if (lowered === 'false') {
        return false;
      }
    }
    return value;
  })
  @IsBoolean({ message: 'soloHoy debe ser un valor booleano.' })
  soloHoy?: boolean;
}
