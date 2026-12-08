import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ACCIONES_MFA, type AccionMfa } from '../mfa.constants';
import { MfaVerificarDto } from './mfa-codigo.dto';

export class MfaStepUpDto extends MfaVerificarDto {
  /**
   * Acción delicada que se desea autorizar.
   * @example 'MULTA_CONDONAR'
   */
  @IsIn(ACCIONES_MFA)
  accion!: AccionMfa;

  /**
   * Identificador del recurso objetivo (p. ej. UUID de la multa). Si se envía,
   * la prueba solo será válida para ese recurso.
   * @example '6f1c1d9e-2d51-4a0a-8f34-1d8f6c5b7a10'
   */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  recursoId?: string;
}
