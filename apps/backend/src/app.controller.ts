import {
  Controller,
  Get,
  HttpCode,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

/** How long the health check waits for the database. */
const DB_CHECK_MS = 2000;
/** When this API process started; /api/version reports it. */
const STARTED_AT = new Date().toISOString();

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  getRoot() {
    return {
      service: 'FinVerse API',
      status: 'ok',
      health: '/api/health',
    };
  }

  // Browsers request this automatically when an API URL is opened directly.
  // A no-content response prevents a harmless missing-favicon 404.
  @Get('favicon.ico')
  @HttpCode(204)
  getFavicon(): void {}

  /**
   * Health check (P1 audit, 15 Dec 2026): the backend is healthy only
   * if it can reach its database. A 503 tells Render (through the web
   * app's /api/health) that this instance can't serve real requests,
   * instead of reporting "ok" while every data call fails.
   */
  /**
   * Which commit this API instance runs (Render sets RENDER_GIT_COMMIT).
   * Week 1, 20 Dec 2026: web and API deploy separately, so the web app's
   * /api/version compares the two.
   */
  @Get('api/version')
  getVersion() {
    const commit = process.env.RENDER_GIT_COMMIT;
    return {
      service: 'FinVerse API',
      commit: commit ? commit.slice(0, 7) : 'unknown',
      startedAt: STARTED_AT,
    };
  }

  @Get('api/health')
  async getHealth() {
    const timestamp = new Date().toISOString();
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), DB_CHECK_MS),
        ),
      ]);
    } catch {
      throw new ServiceUnavailableException({
        success: false,
        message: 'FinVerse backend cannot reach its database',
        database: 'unreachable',
        timestamp,
      });
    }
    return {
      success: true,
      message: 'FinVerse backend is running',
      database: 'ok',
      timestamp,
    };
  }
}
