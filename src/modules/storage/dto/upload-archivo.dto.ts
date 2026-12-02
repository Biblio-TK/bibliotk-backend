import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  Matches,
  MaxLength,
} from 'class-validator';
import { STORAGE_FOLDERS, type StorageFolder } from '../storage.constants';

export class UploadArchivoResponseDto {
  /**
   * URL pública relativa para visualizar o descargar el archivo almacenado.
   * @example '/uploads/usuarios/8e6a6a5e-6a8e-4c92-a3e1-4c2f9f7b1a10.webp'
   */
  url!: string;

  /**
   * Clave única del objeto dentro del bucket S3/MinIO.
   * @example 'usuarios/8e6a6a5e-6a8e-4c92-a3e1-4c2f9f7b1a10.webp'
   */
  key!: string;

  /**
   * Tipo MIME validado del archivo almacenado.
   * @example 'image/webp'
   */
  mimeType!: string;

  /**
   * Tamaño del archivo en bytes.
   * @example 142850
   */
  size!: number;
}

export class UploadArchivoQueryDto {
  /**
   * Carpeta lógica destino dentro del bucket ('usuarios', 'portadas' o 'documentos').
   * @example 'documentos'
   */
  @IsOptional()
  @IsIn(STORAGE_FOLDERS, {
    message: 'La carpeta destino debe ser usuarios, portadas o documentos.',
  })
  carpeta: StorageFolder = 'documentos';
}

export class ObtenerArchivoParamsDto {
  /**
   * Carpeta lógica del objeto almacenado ('usuarios', 'portadas' o 'documentos').
   * @example 'usuarios'
   */
  @IsNotEmpty({ message: 'La carpeta es obligatoria.' })
  @IsIn(STORAGE_FOLDERS, {
    message: 'La carpeta solicitada no es válida.',
  })
  folder!: StorageFolder;

  /**
   * Nombre seguro del archivo con extensión (sin rutas ni secuencias '..').
   * @example '8e6a6a5e-6a8e-4c92-a3e1-4c2f9f7b1a10.webp'
   */
  @IsNotEmpty({ message: 'El nombre del archivo es obligatorio.' })
  @MaxLength(255, {
    message: 'El nombre del archivo no puede exceder 255 caracteres.',
  })
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message: 'El nombre del archivo contiene caracteres no permitidos.',
  })
  filename!: string;
}
