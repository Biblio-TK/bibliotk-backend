import { LoginResponseDto } from '../../dto/login-response.dto';

export class MfaActivarResponseDto extends LoginResponseDto {
  /**
   * Códigos de respaldo de un solo uso. Se muestran una única vez.
   * @example ['ABCDE-12345']
   */
  codigosRespaldo!: string[];
}
