import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/jwt-payload.interface';
import { extraerMetadatosForenses } from '../auditoria/utils/contexto-auditoria.util';
import { CrearPrestamoDto } from './dto/crear-prestamo.dto';
import { FiltroPrestamosDto } from './dto/filtro-prestamos.dto';
import {
  KpisCirculacionDto,
  PaginatedPrestamosResponseDto,
  PanelLectorPrestamosDto,
  PrestamoDetalladoDto,
  PreviewEjemplarPrestamoDto,
  ResultadoDevolucionDto,
} from './dto/prestamos-response.dto';
import { PreviewEjemplarQueryDto } from './dto/preview-ejemplar.dto';
import {
  PrestamoIdParamDto,
  RegistrarDevolucionDto,
  RegistrarDevolucionPorEjemplarDto,
} from './dto/registrar-devolucion.dto';
import { PrestamosService } from './prestamos.service';

const ROLES_PERSONAL_BIBLIOTECA = ['ADMIN', 'BIBLIOTECARIO'] as const;
const ROLES_TODOS_AUTENTICADOS = ['ADMIN', 'BIBLIOTECARIO', 'LECTOR'] as const;

@ApiTags('Prestamos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('prestamos')
export class PrestamosController {
  constructor(private readonly prestamosService: PrestamosService) {}

  /**
   * Registra una nueva salida de material (préstamo) vinculando al lector con el ejemplar físico (RF-08).
   */
  @Post()
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    operationId: 'registrarPrestamo',
    summary: 'Registrar salida de material (préstamo)',
    description:
      'Registra un préstamo activo exclusivo para personal de biblioteca (ADMIN o BIBLIOTECARIO) vinculando el token QR, matrícula o UUID del lector con el código de inventario, ISBN o UUID del ejemplar físico. Los lectores deben generar una solicitud en POST /autoprestamo/solicitudes.',
  })
  @ApiCreatedResponse({
    description: 'Préstamo registrado exitosamente.',
    type: PrestamoDetalladoDto,
  })
  @ApiBadRequestResponse({
    description: 'Datos de entrada inválidos.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiForbiddenResponse({
    description:
      'Sin permisos (exclusivo de personal de biblioteca), cuenta no activa, credencial QR inválida/expirada, o lector con multas/vencidos pendientes.',
  })
  @ApiNotFoundResponse({
    description: 'Lector o ejemplar no encontrado.',
  })
  @ApiConflictResponse({
    description:
      'El ejemplar no está disponible, el lector alcanzó su límite de préstamos o la transacción offline ya fue sincronizada.',
  })
  async registrarPrestamo(
    @Body() dto: CrearPrestamoDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<PrestamoDetalladoDto> {
    return this.prestamosService.registrarPrestamo(
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Obtiene el panel de control del lector autenticado con sus préstamos activos e historial de lectura (RF-10).
   */
  @Get('mis-prestamos')
  @Roles(...ROLES_TODOS_AUTENTICADOS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerMisPrestamos',
    summary: 'Obtener préstamos activos e historial del lector autenticado',
    description:
      'Devuelve el resumen de cupo, préstamos en curso (con días restantes y renovaciones disponibles) y el historial de lecturas devueltas.',
  })
  @ApiOkResponse({
    description: 'Panel de préstamos e historial del lector.',
    type: PanelLectorPrestamosDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  async obtenerMisPrestamos(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PanelLectorPrestamosDto> {
    return this.prestamosService.obtenerPanelLector(actor.id);
  }

  /**
   * Obtiene los indicadores clave de rendimiento (KPIs) de circulación para el mostrador administrativo.
   */
  @Get('kpis')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerKpisCirculacion',
    summary: 'Obtener KPIs operativos de préstamos y devoluciones',
    description:
      'Devuelve el conteo en tiempo real de préstamos activos, por vencer hoy, vencidos, salidas del día y devoluciones del día.',
  })
  @ApiOkResponse({
    description: 'Métricas operativas de circulación.',
    type: KpisCirculacionDto,
  })
  @ApiForbiddenResponse({
    description: 'Sin privilegios para consultar métricas administrativas.',
  })
  async obtenerKpis(): Promise<KpisCirculacionDto> {
    return this.prestamosService.obtenerKpis();
  }

  /**
   * Consulta el listado paginado de préstamos y devoluciones con filtros operativos.
   */
  @Get()
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'listarPrestamos',
    summary: 'Listar préstamos y devoluciones paginados',
    description:
      'Permite al personal de biblioteca filtrar los préstamos por estado, lector, vencimientos o término de búsqueda (matrícula, nombre, código de inventario, título o ISBN).',
  })
  @ApiOkResponse({
    description: 'Listado paginado de préstamos.',
    type: PaginatedPrestamosResponseDto,
  })
  @ApiForbiddenResponse({
    description:
      'Sin privilegios para consultar el listado general de préstamos.',
  })
  async listarPrestamos(
    @Query() filtro: FiltroPrestamosDto,
  ): Promise<PaginatedPrestamosResponseDto> {
    return this.prestamosService.listarPrestamos(filtro);
  }

  /**
   * Previsualiza la ficha pública y disponibilidad de un ejemplar por código de inventario o ISBN para autopréstamo.
   */
  @Get('preview-ejemplar')
  @Roles(...ROLES_TODOS_AUTENTICADOS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'previsualizarEjemplarPrestamo',
    summary: 'Previsualizar ejemplar por código o ISBN para autopréstamo',
    description:
      'Consulta la ficha pública de un libro y verifica la disponibilidad de un ejemplar a partir de su código de inventario (BTK-...) o ISBN antes de confirmar el autopréstamo, sin exponer datos administrativos.',
  })
  @ApiOkResponse({
    description: 'Vista previa pública del ejemplar disponible para préstamo.',
    type: PreviewEjemplarPrestamoDto,
  })
  @ApiBadRequestResponse({
    description:
      'El parámetro codigo es obligatorio o tiene un formato inválido.',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión no válida o expirada.',
  })
  @ApiNotFoundResponse({
    description:
      'No se encontró ningún ejemplar o libro con el código o ISBN proporcionado.',
  })
  @ApiConflictResponse({
    description:
      'El ejemplar o título existe pero no cuenta con copias disponibles para préstamo a domicilio (PRESTADO, SOLO_SALA, EN_REPARACION, EXTRAVIADO o BAJA).',
  })
  async previsualizarEjemplar(
    @Query() query: PreviewEjemplarQueryDto,
  ): Promise<PreviewEjemplarPrestamoDto> {
    return this.prestamosService.previsualizarEjemplar(query.codigo);
  }

  /**
   * Obtiene el detalle completo de un préstamo específico por su ID.
   */
  @Get(':id')
  @Roles(...ROLES_TODOS_AUTENTICADOS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'obtenerPrestamoPorId',
    summary: 'Obtener detalle de un préstamo por ID',
    description:
      'Devuelve la información detallada del préstamo, lector y ejemplar para visualización o generación de comprobante digital.',
  })
  @ApiOkResponse({
    description: 'Detalle del préstamo.',
    type: PrestamoDetalladoDto,
  })
  @ApiForbiddenResponse({
    description: 'Sin permisos para consultar un préstamo de otro usuario.',
  })
  @ApiNotFoundResponse({
    description: 'Préstamo no encontrado.',
  })
  async obtenerPrestamoPorId(
    @Param() params: PrestamoIdParamDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PrestamoDetalladoDto> {
    return this.prestamosService.obtenerPrestamoPorId(params.id, actor);
  }

  /**
   * Registra la devolución manual escaneando el código de inventario, UUID del ejemplar o ISBN.
   */
  @Post('devolver-por-ejemplar')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'registrarDevolucionPorEjemplar',
    summary: 'Registrar devolución escaneando ejemplar o ISBN',
    description:
      'Localiza el préstamo activo o vencido a partir del código de inventario, UUID del ejemplar físico o ISBN y procesa la devolución con inspección física y cálculo de multas.',
  })
  @ApiOkResponse({
    description: 'Devolución registrada exitosamente.',
    type: ResultadoDevolucionDto,
  })
  @ApiBadRequestResponse({
    description:
      'Datos inválidos o falta la nota obligatoria al reportar daños físicos.',
  })
  @ApiForbiddenResponse({
    description:
      'Solo el personal de biblioteca puede procesar devoluciones manuales.',
  })
  @ApiNotFoundResponse({
    description:
      'No existe un préstamo activo o vencido para el ejemplar o ISBN proporcionado.',
  })
  @ApiConflictResponse({
    description:
      'Existen múltiples préstamos vigentes para el ISBN proporcionado; escanee el código de inventario específico.',
  })
  async registrarDevolucionPorEjemplar(
    @Body() dto: RegistrarDevolucionPorEjemplarDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<ResultadoDevolucionDto> {
    return this.prestamosService.registrarDevolucionPorEjemplar(
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Registra la devolución manual de un préstamo tras la inspección física del ejemplar por el bibliotecario.
   */
  @Post(':id/devolver')
  @Roles(...ROLES_PERSONAL_BIBLIOTECA)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'registrarDevolucionPorId',
    summary: 'Registrar devolución manual con inspección física',
    description:
      'Procesa la devolución manual de un ejemplar en mostrador, actualiza su disponibilidad física (DISPONIBLE o EN_REPARACION) y genera automáticamente las multas por retraso o daño si corresponden.',
  })
  @ApiOkResponse({
    description: 'Devolución manual registrada exitosamente.',
    type: ResultadoDevolucionDto,
  })
  @ApiBadRequestResponse({
    description:
      'Datos inválidos o falta la nota obligatoria al reportar daños físicos.',
  })
  @ApiForbiddenResponse({
    description:
      'Solo el personal de biblioteca puede procesar devoluciones manuales.',
  })
  @ApiNotFoundResponse({
    description: 'Préstamo no encontrado.',
  })
  @ApiConflictResponse({
    description: 'El préstamo ya fue devuelto anteriormente.',
  })
  async registrarDevolucionPorId(
    @Param() params: PrestamoIdParamDto,
    @Body() dto: RegistrarDevolucionDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<ResultadoDevolucionDto> {
    return this.prestamosService.registrarDevolucionPorId(
      params.id,
      dto,
      actor,
      extraerMetadatosForenses(req),
    );
  }

  /**
   * Renueva el plazo de entrega de un préstamo activo si cuenta con renovaciones disponibles.
   */
  @Patch(':id/renovar')
  @Roles(...ROLES_TODOS_AUTENTICADOS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'renovarPrestamo',
    summary: 'Renovar plazo de un préstamo activo',
    description:
      'Extiende la fecha límite de entrega de un préstamo activo sumando los días autorizados del lector, únicamente dentro de los últimos 3 días previos al vencimiento (estatus POR_VENCER), sin multas pendientes y respetando el límite de renovaciones (1 por defecto).',
  })
  @ApiOkResponse({
    description: 'Préstamo renovado exitosamente.',
    type: PrestamoDetalladoDto,
  })
  @ApiForbiddenResponse({
    description:
      'Sin permisos para renovar este préstamo o el lector presenta multas pendientes.',
  })
  @ApiNotFoundResponse({
    description: 'Préstamo no encontrado.',
  })
  @ApiConflictResponse({
    description:
      'El préstamo no está activo, ya venció, aún está fuera de la ventana de 3 días previos al vencimiento o alcanzó el límite máximo de renovaciones.',
  })
  async renovarPrestamo(
    @Param() params: PrestamoIdParamDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req?: Request,
  ): Promise<PrestamoDetalladoDto> {
    return this.prestamosService.renovarPrestamo(
      params.id,
      actor,
      extraerMetadatosForenses(req),
    );
  }
}
