import { Test, TestingModule } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { AppController } from './app.controller';
import { PrismaService } from './prisma/prisma.service';

describe('AppController', () => {
  let appController: AppController;
  const queryRaw = jest.fn();

  beforeEach(async () => {
    queryRaw.mockReset().mockResolvedValue([{ '?column?': 1 }]);
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        { provide: PrismaService, useValue: { $queryRaw: queryRaw } },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('returns the service status', () => {
      expect(appController.getRoot()).toEqual({
        service: 'FinVerse API',
        status: 'ok',
        health: '/api/health',
      });
    });
  });

  describe('health', () => {
    it('reports healthy with an ISO timestamp when the database answers', async () => {
      const result = await appController.getHealth();
      expect(result.success).toBe(true);
      expect(result.database).toBe('ok');
      expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
    });

    it('returns 503 when the database is unreachable', async () => {
      queryRaw.mockRejectedValue(new Error('connection refused'));
      await expect(appController.getHealth()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });

  describe('favicon', () => {
    it('returns no content (the 204 status comes from the @HttpCode decorator)', () => {
      expect(appController.getFavicon()).toBeUndefined();
    });
  });
});
