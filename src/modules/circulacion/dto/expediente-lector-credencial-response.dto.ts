import { ApiProperty } from '@nestjs/swagger';

/**
 * Datos del titular que se imprimen en la credencial digital del lector.
 */
export class UsuarioCredencialLectorDto {
  @ApiProperty({ example: '7a3b4c5d-6e7f-8a9b-0c1d-2e3f4a5b6c7d' })
  id: string;

  @ApiProperty({ example: 'LIB-USR-994021' })
  matriculaOIdentificador: string;

  @ApiProperty({ example: 'Alejandro' })
  nombre: string;

  @ApiProperty({ example: 'Morales Méndez' })
  apellidos: string;

  @ApiProperty({ example: 'alejandro.morales@universidad.edu.mx' })
  email: string;

  @ApiProperty({ nullable: true, type: String })
  fotografiaUrl: string | null;

  @ApiProperty({ nullable: true, type: String })
  carreraOArea: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Facultad, instituto o área de adscripción del lector.',
  })
  facultadOArea?: string;

  @ApiProperty({ example: 'ACTIVO' })
  estado: string;

  @ApiProperty({ example: 5 })
  limiteLibros: number;

  @ApiProperty({ example: 14 })
  diasPrestamo: number;
}

/**
 * Llave digital (credencial QR) vinculada a la cuenta del lector.
 */
export class CredencialQrLectorDto {
  @ApiProperty({ example: '99998888-7777-6666-5555-444433332222' })
  id: string;

  @ApiProperty({
    example: '9f83ab4e61203487cdef589123456789abcdef0123456789abcdef0123456789',
  })
  qrTokenHash: string;

  @ApiProperty({ example: true })
  estaActiva: boolean;

  @ApiProperty({ example: '2026-10-15T08:00:00.000Z' })
  fechaEmision: string;

  @ApiProperty({ nullable: true, type: String })
  fechaExpiracion: string | null;
}

/**
 * Resumen de un ejemplar actualmente en poder del lector.
 */
export class PrestamoResumenLectorDto {
  @ApiProperty({ example: '8f3b2a1c-...' })
  id: string;

  @ApiProperty({
    example: 'Deep Learning: Adaptive Computation and Machine Learning',
  })
  titulo: string;

  @ApiProperty({ example: 'Ian Goodfellow, Yoshua Bengio' })
  autor: string;

  @ApiProperty({ example: '2026-11-10T14:30:00.000Z' })
  fechaPrestamo: string;

  @ApiProperty({ example: '2026-11-24T23:59:59.000Z' })
  fechaLimite: string;

  @ApiProperty({ example: 4 })
  diasRestantes: number;

  @ApiProperty({
    enum: ['EN_TERMINO', 'POR_VENCER', 'VENCIDO'],
    example: 'EN_TERMINO',
  })
  urgencia: 'EN_TERMINO' | 'POR_VENCER' | 'VENCIDO';
}

/**
 * Indicadores de circulación del lector autenticado.
 */
export class EstadoCirculacionLectorDto {
  @ApiProperty({ example: 2 })
  prestamosActivos: number;

  @ApiProperty({ example: 5 })
  cupoMaximo: number;

  @ApiProperty({ example: 3 })
  espaciosDisponibles: number;

  @ApiProperty({ example: false })
  tieneMultasPendientes: boolean;

  @ApiProperty({ example: 0 })
  montoMultasTotal: number;

  @ApiProperty({ type: [PrestamoResumenLectorDto] })
  ejemplaresEnPosesion: PrestamoResumenLectorDto[];
}

/**
 * Respuesta completa del expediente y credencial del lector autenticado.
 */
export class MiCredencialDigitalResponseDto {
  @ApiProperty({ type: UsuarioCredencialLectorDto })
  usuario: UsuarioCredencialLectorDto;

  @ApiProperty({ type: CredencialQrLectorDto })
  credencialQr: CredencialQrLectorDto;

  @ApiProperty({ type: EstadoCirculacionLectorDto })
  estadoCirculacion: EstadoCirculacionLectorDto;
}
