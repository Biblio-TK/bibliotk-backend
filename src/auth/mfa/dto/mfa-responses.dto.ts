export class MfaSetupResponseDto {
  /**
   * URI `otpauth://` para generar el código QR en el cliente.
   * @example 'otpauth://totp/Biblio-TK:admin%40bibliotk.utt.edu.mx?secret=ABC&issuer=Biblio-TK'
   */
  otpauthUri!: string;

  /**
   * Secreto en base32 para captura manual en la app autenticadora.
   * @example 'JBSWY3DPEHPK3PXP'
   */
  secretoBase32!: string;
}

export class MfaCodigosRespaldoResponseDto {
  /**
   * Códigos de respaldo de un solo uso. Se muestran una única vez.
   * @example ['ABCDE-12345']
   */
  codigosRespaldo!: string[];
}

export class MfaStepUpResponseDto {
  /**
   * Prueba efímera de un solo uso; enviar en el encabezado `X-MFA-Proof`.
   * @example 'eyJhbGciOiJIUzI1NiIs...'
   */
  mfaProof!: string;

  /**
   * Vigencia de la prueba en segundos.
   * @example 300
   */
  expiresIn!: number;
}

export class MfaEstadoResponseDto {
  /**
   * `true` si el usuario ya completó el enrolamiento y activó MFA.
   * @example true
   */
  habilitado!: boolean;

  /**
   * `true` si el MFA es obligatorio actualmente para el usuario según su rol y `MFA_ENFORCED` o si ya está habilitado.
   * @example true
   */
  obligatorio!: boolean;

  /**
   * `true` si el rol del usuario admite MFA (`ADMIN` o `BIBLIOTECARIO`).
   * @example true
   */
  aplicaARol!: boolean;

  /**
   * Fecha de activación en formato ISO 8601, o `null` si no está habilitado.
   * @example '2026-12-03T17:00:00.000Z'
   */
  fechaActivacion!: string | null;

  /**
   * Cantidad de códigos de respaldo aún sin utilizar.
   * @example 10
   */
  codigosRespaldoRestantes!: number;
}
