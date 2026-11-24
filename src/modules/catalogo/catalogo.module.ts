import { Module } from '@nestjs/common';
import { CatalogoController } from './catalogo.controller';
import { CatalogoService } from './catalogo.service';
import { CatalogoRepository } from './repositories/catalogo.repository';

@Module({
  controllers: [CatalogoController],
  providers: [CatalogoRepository, CatalogoService],
  exports: [CatalogoService, CatalogoRepository],
})
export class CatalogoModule {}
