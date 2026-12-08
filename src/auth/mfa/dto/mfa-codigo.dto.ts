import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class MfaActivarDto {
  /**
   * Código TOTP de 6 dígitos generado por la app autenticadora.
   * @example '123456'
   */
  @IsString()
  @Matches(/^\d{6}$/, { message: 'El código debe tener 6 dígitos.' })
  @Transform(trim)
  codigo!: string;
}

export class MfaVerificarDto {
  /**
   * Código TOTP de 6 dígitos. Obligatorio si no se envía `codigoRespaldo`.
   * @example '123456'
   */
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'El código debe tener 6 dígitos.' })
  @Transform(trim)
  codigo?: string;

  /**
   * Código de respaldo de un solo uso.
   * @example 'ABCDE-12345'
   */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Transform(trim)
  codigoRespaldo?: string;
}
