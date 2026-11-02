import type { EstadoCuenta, RolUsuario } from '../../database/schema';

export class UserProfileDto {
  /**
   * Identificador único UUID del usuario.
   * @example '550e8400-e29b-41d4-a716-446655440000'
   */
  id!: string;

  /**
   * Matrícula escolar del alumno o número de nómina/identificador del personal.
   * @example 'ADM-0001'
   */
  matriculaOIdentificador!: string;

  /**
   * Nombre(s) de pila del usuario.
   * @example 'Administrador'
   */
  nombre!: string;

  /**
   * Apellidos paterno y materno del usuario.
   * @example 'General del Sistema'
   */
  apellidos!: string;

  /**
   * Correo electrónico institucional o personal del usuario.
   * @example 'admin@bibliotk.utt.edu.mx'
   */
  email!: string;

  /**
   * Número telefónico de contacto.
   * @example '8711234567'
   */
  telefono!: string | null;

  /**
   * URL o ruta de la fotografía del perfil para la credencial digital.
   * @example 'https://bibliotk.utt.edu.mx/avatars/admin.jpg'
   */
  fotografiaUrl!: string | null;

  /**
   * Carrera del alumno o departamento/área del personal.
   * @example 'Dirección de Tecnologías de la Información'
   */
  carreraOArea!: string | null;

  /**
   * Rol asignado dentro de la plataforma.
   * @example 'ADMIN'
   */
  rol!: RolUsuario;

  /**
   * Estado actual de la cuenta.
   * @example 'ACTIVO'
   */
  estado!: EstadoCuenta;

  /**
   * Límite máximo de ejemplares simultáneos en préstamo.
   * @example 10
   */
  limiteLibros!: number;

  /**
   * Plazo máximo autorizado en días para devolución de préstamos.
   * @example 30
   */
  diasPrestamo!: number;

  /**
   * Fecha y hora del último inicio de sesión exitoso en formato ISO 8601.
   * @example '2026-11-02T18:30:00.000Z'
   */
  ultimoAcceso!: string | null;
}
