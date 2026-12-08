import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { DatabaseModule } from '../../database/database.module';
import { StorageModule } from '../storage/storage.module';
import { BooksController } from './books.controller';
import { BooksService } from './books.service';
import { IsbnMetadataProvider } from './providers/isbn-metadata.provider';
import { BooksRepository } from './repositories/books.repository';

@Module({
  imports: [DatabaseModule, AuthModule, StorageModule],
  controllers: [BooksController],
  providers: [BooksService, BooksRepository, IsbnMetadataProvider],
  exports: [BooksService, BooksRepository],
})
export class BooksModule {}
