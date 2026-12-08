import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  CATALOGO_PREGUNTAS_SEGURIDAD,
  PREGUNTA_RESPUESTA_MAX,
  PREGUNTA_RESPUESTA_MIN,
} from '../pregunta-seguridad.constants';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const trimNfc = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.normalize('NFC').trim() : value;

export class PreguntaSeguridadEstadoDto {
  /**
   * `true` si el usuario ya tiene una pregunta de seguridad guardada.
   * @example true
   */
  configurada!: boolean;

  /**
   * Pregunta configurada; `null` si aún no hay ninguna. La respuesta nunca se
   * devuelve.
   * @example '¿Cómo se llamaba tu primera mascota?'
   */
  pregunta!: string | null;

  /**
   * Preguntas permitidas para configurar.
   * @example ['¿Cómo se llamaba tu primera mascota?', '¿Cuál fue el primer libro que leíste por gusto?']
   */
  catalogo!: string[];
}

export class ConfigurarPreguntaSeguridadDto {
  /**
   * Pregunta elegida; debe ser una del catálogo.
   * @example '¿Cómo se llamaba tu primera mascota?'
   */
  @IsString()
  @Transform(trimNfc)
  @IsIn([...CATALOGO_PREGUNTAS_SEGURIDAD], {
    message: 'La pregunta debe ser una de las opciones del catálogo.',
  })
  pregunta!: string;

  /**
   * Respuesta secreta. Se guarda solo como hash, sin distinguir mayúsculas,
   * acentos ni espacios extremos.
   * @example 'Firulais'
   */
  @IsString()
  @Transform(trim)
  @MinLength(PREGUNTA_RESPUESTA_MIN, {
    message: `La respuesta debe tener al menos ${PREGUNTA_RESPUESTA_MIN} caracteres.`,
  })
  @MaxLength(PREGUNTA_RESPUESTA_MAX, {
    message: `La respuesta no puede exceder ${PREGUNTA_RESPUESTA_MAX} caracteres.`,
  })
  respuesta!: string;

  /**
   * Contraseña actual del usuario, para confirmar que es el titular.
   * @example 'BiblioTk#2026'
   */
  @IsString()
  @IsNotEmpty({ message: 'La contraseña actual es obligatoria.' })
  @MaxLength(128)
  passwordActual!: string;
}

export class ObtenerPreguntaRecuperacionDto {
  /**
   * Correo electrónico o matrícula/identificador de la cuenta a recuperar.
   * @example '20260001'
   */
  @IsString()
  @IsNotEmpty({ message: 'El correo o la matrícula es obligatorio.' })
  @MaxLength(150)
  @Transform(trim)
  identifier!: string;
}

export class PreguntaRecuperacionResponseDto {
  /**
   * Pregunta que se debe responder. Para identificadores sin pregunta se
   * devuelve una pregunta señuelo indistinguible de una real.
   * @example '¿Cómo se llamaba tu primera mascota?'
   */
  pregunta!: string;
}

export class VerificarPreguntaRecuperacionDto extends ObtenerPreguntaRecuperacionDto {
  /**
   * Respuesta a la pregunta de seguridad.
   * @example 'firulais'
   */
  @IsString()
  @Transform(trim)
  @IsNotEmpty({ message: 'La respuesta es obligatoria.' })
  @MaxLength(PREGUNTA_RESPUESTA_MAX)
  respuesta!: string;

  /**
   * Código TOTP de 6 dígitos. Obligatorio (o `codigoRespaldo`) para personal
   * con MFA habilitado.
   * @example '123456'
   */
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'El código debe tener 6 dígitos.' })
  @Transform(trim)
  codigo?: string;

  /**
   * Código de respaldo MFA de un solo uso, como alternativa al TOTP.
   * @example 'ABCDE-12345'
   */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Transform(trim)
  codigoRespaldo?: string;
}

export class TokenRecuperacionResponseDto {
  /**
   * Token de un solo uso para `POST /auth/password/restablecer`.
   * @example '9b2c1a0f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b'
   */
  token!: string;

  /**
   * Segundos de vigencia del token.
   * @example 600
   */
  expiresIn!: number;
}
