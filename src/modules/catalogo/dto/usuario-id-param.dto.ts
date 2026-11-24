import { IsUUID } from 'class-validator';

export class UsuarioIdParamDto {
  /**
   * ID único del lector para consultar sus recomendaciones.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  @IsUUID()
  usuarioId!: string;
}
