import { Injectable } from '@nestjs/common';
import type {
  EstadoCirculacionLectorDto,
  PrestamoResumenLectorDto,
} from './dto/expediente-lector-credencial-response.dto';
import {
  CirculacionRepository,
  type PrestamoLectorRecord,
} from './repositories/circulacion.repository';

const MILISEGUNDOS_POR_DIA = 86_400_000;

@Injectable()
export class CirculacionService {
  constructor(private readonly circulacionRepository: CirculacionRepository) {}

  async obtenerMisPrestamos(
    usuarioId: string,
  ): Promise<PrestamoResumenLectorDto[]> {
    const prestamos =
      await this.circulacionRepository.findPrestamosActivos(usuarioId);
    return prestamos.map((prestamo) => this.toPrestamoResumen(prestamo));
  }

  async obtenerEstadoCirculacion(
    usuarioId: string,
    cupoMaximo?: number,
  ): Promise<EstadoCirculacionLectorDto> {
    const limite =
      cupoMaximo ??
      (await this.circulacionRepository.findLimiteLibros(usuarioId));

    const [prestamos, montoMultasTotal] = await Promise.all([
      this.circulacionRepository.findPrestamosActivos(usuarioId),
      this.circulacionRepository.sumMultasPendientes(usuarioId),
    ]);

    return {
      prestamosActivos: prestamos.length,
      cupoMaximo: limite,
      espaciosDisponibles: Math.max(0, limite - prestamos.length),
      tieneMultasPendientes: montoMultasTotal > 0,
      montoMultasTotal,
      ejemplaresEnPosesion: prestamos.map((prestamo) =>
        this.toPrestamoResumen(prestamo),
      ),
    };
  }

  private toPrestamoResumen(
    prestamo: PrestamoLectorRecord,
  ): PrestamoResumenLectorDto {
    const diasRestantes = Math.ceil(
      (prestamo.fechaLimite.getTime() - Date.now()) / MILISEGUNDOS_POR_DIA,
    );

    return {
      id: prestamo.id,
      titulo: prestamo.titulo,
      autor: prestamo.autor,
      fechaPrestamo: prestamo.fechaPrestamo.toISOString(),
      fechaLimite: prestamo.fechaLimite.toISOString(),
      diasRestantes,
      urgencia:
        diasRestantes < 0
          ? 'VENCIDO'
          : diasRestantes <= 2
            ? 'POR_VENCER'
            : 'EN_TERMINO',
    };
  }
}
