import { ServiceUnavailableException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DRIZZLE_DB } from './database/database.provider';

describe('AppController', () => {
  let appController: AppController;
  let executeMock: jest.Mock;

  beforeEach(async () => {
    executeMock = jest.fn();

    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: DRIZZLE_DB,
          useValue: {
            execute: executeMock,
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('health', () => {
    it('debe retornar 200 OK con status ok y database up cuando SELECT 1 tiene éxito', async () => {
      executeMock.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

      const result = await appController.checkHealth();

      expect(executeMock).toHaveBeenCalledTimes(1);
      expect(result.status).toBe('ok');
      expect(result.database).toBe('up');
      expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    });

    it('debe lanzar ServiceUnavailableException (503) cuando falla la consulta a PostgreSQL', async () => {
      executeMock.mockRejectedValueOnce(new Error('Connection refused'));

      await expect(appController.checkHealth()).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });
});
