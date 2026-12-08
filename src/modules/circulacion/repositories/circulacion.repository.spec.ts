import { Test, type TestingModule } from '@nestjs/testing';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { DRIZZLE_DB } from '../../../database/database.provider';
import { CirculacionRepository } from './circulacion.repository';

describe('CirculacionRepository', () => {
  const dialect = new PgDialect();

  it('debe filtrar estado IN (ACTIVO, VENCIDO) en findPrestamosActivos y countPrestamosActivos', async () => {
    const capturedWheres: SQL[] = [];

    const mockDb = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          innerJoin: jest.fn().mockReturnValue({
            innerJoin: jest.fn().mockReturnValue({
              where: jest.fn().mockImplementation((clause: SQL) => {
                capturedWheres.push(clause);
                return {
                  orderBy: jest.fn().mockResolvedValue([]),
                };
              }),
            }),
          }),
          where: jest.fn().mockImplementation((clause: SQL) => {
            capturedWheres.push(clause);
            return Promise.resolve([{ total: 2 }]);
          }),
        }),
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CirculacionRepository,
        { provide: DRIZZLE_DB, useValue: mockDb },
      ],
    }).compile();

    const repo = module.get<CirculacionRepository>(CirculacionRepository);
    const usuarioId = '22222222-2222-4222-8222-222222222222';

    await repo.findPrestamosActivos(usuarioId);
    const total = await repo.countPrestamosActivos(usuarioId);

    expect(total).toBe(2);
    expect(capturedWheres).toHaveLength(2);

    for (const whereClause of capturedWheres) {
      const compiled = dialect.sqlToQuery(whereClause);
      expect(compiled.sql).toContain('in ($2, $3)');
      expect(compiled.params).toEqual([usuarioId, 'ACTIVO', 'VENCIDO']);
    }
  });
});
