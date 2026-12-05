import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { MarketService } from './market.service';
import { PortfolioService } from './portfolio.service';

@Controller('api')
@UseGuards(SessionGuard)
export class MarketController {
  constructor(
    private readonly market: MarketService,
    private readonly portfolio: PortfolioService,
  ) {}

  @Get('market/overview')
  @Header('Cache-Control', 'private, no-store')
  overview(@Req() request: AuthenticatedRequest) {
    return this.market.overview(request.userId);
  }

  @Get('market/calendar')
  @Header('Cache-Control', 'private, no-store')
  calendar() {
    return this.market.calendar();
  }

  @Get('market/status')
  @Header('Cache-Control', 'private, no-store')
  marketStatus() {
    return this.market.status();
  }

  @Get('market/regime')
  @Header('Cache-Control', 'private, no-store')
  marketRegime() {
    return this.market.regime();
  }

  @Get('market/mood')
  @Header('Cache-Control', 'private, no-store')
  marketMood() {
    return this.market.mood();
  }

  @Post('market/screen')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  screen(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.market.screen(request.userId, body);
  }

  @Get('market/peers/:symbol')
  @Header('Cache-Control', 'private, no-store')
  peers(@Param('symbol') symbol: string) {
    return this.market.peers(symbol);
  }

  @Post('market/alerts/evaluate')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  evaluateAlerts(@Req() request: AuthenticatedRequest) {
    return this.market.evaluateAlerts(request.userId);
  }

  @Get('market/alerts')
  @Header('Cache-Control', 'private, no-store')
  firedAlerts(@Req() request: AuthenticatedRequest) {
    return this.market.firedAlerts(request.userId);
  }

  @Delete('market/alerts/:id')
  @Header('Cache-Control', 'private, no-store')
  dismissAlert(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.market.dismissAlert(request.userId, id);
  }

  @Get('market/search')
  @Header('Cache-Control', 'private, no-store')
  search(@Query('q') query: string) {
    return this.market.search(query);
  }

  @Get('market/quote/:symbol')
  @Header('Cache-Control', 'private, no-store')
  quote(@Param('symbol') symbol: string) {
    return this.market.quote(symbol);
  }

  @Get('market/history/:symbol')
  @Header('Cache-Control', 'private, no-store')
  history(@Param('symbol') symbol: string, @Query('range') range: string) {
    return this.market.history(symbol, range);
  }

  @Get('market/profile/:symbol')
  @Header('Cache-Control', 'private, no-store')
  profile(@Param('symbol') symbol: string) {
    return this.market.profile(symbol);
  }

  @Get('market/financials/:symbol')
  @Header('Cache-Control', 'private, no-store')
  financials(@Param('symbol') symbol: string) {
    return this.market.financials(symbol);
  }

  @Get('market/valuation/:symbol')
  @Header('Cache-Control', 'private, no-store')
  valuation(@Param('symbol') symbol: string) {
    return this.market.valuation(symbol);
  }

  @Get('market/movers')
  @Header('Cache-Control', 'private, no-store')
  movers() {
    return this.market.movers();
  }

  @Get('market/sector/:slug')
  @Header('Cache-Control', 'private, no-store')
  sector(@Param('slug') slug: string) {
    return this.market.sector(slug);
  }

  @Get('market/news')
  @Header('Cache-Control', 'private, no-store')
  newsHub() {
    return this.market.newsHub();
  }

  @Get('holdings')
  @Header('Cache-Control', 'private, no-store')
  holdings(@Req() request: AuthenticatedRequest) {
    return this.portfolio.holdings(request.userId);
  }

  @Post('holdings')
  @Header('Cache-Control', 'private, no-store')
  addHolding(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.portfolio.addHolding(request.userId, body);
  }

  @Put('holdings/:id')
  @Header('Cache-Control', 'private, no-store')
  updateHolding(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.portfolio.updateHolding(request.userId, id, body);
  }

  @Delete('holdings/:id')
  @Header('Cache-Control', 'private, no-store')
  removeHolding(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.portfolio.removeHolding(request.userId, id);
  }

  @Get('watchlist')
  @Header('Cache-Control', 'private, no-store')
  watchlist(@Req() request: AuthenticatedRequest) {
    return this.portfolio.watchlist(request.userId);
  }

  @Post('watchlist')
  @Header('Cache-Control', 'private, no-store')
  addWatchlistItem(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.portfolio.addWatchlistItem(request.userId, body);
  }

  @Delete('watchlist/:id')
  @Header('Cache-Control', 'private, no-store')
  removeWatchlistItem(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.portfolio.removeWatchlistItem(request.userId, id);
  }

  @Put('watchlist/:id')
  updateWatchSettings(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.portfolio.updateWatchSettings(request.userId, id, body);
  }

  @Get('portfolio/summary')
  @Header('Cache-Control', 'private, no-store')
  portfolioSummary(@Req() request: AuthenticatedRequest) {
    return this.portfolio.portfolioSummary(request.userId);
  }

  @Get('portfolio/health')
  @Header('Cache-Control', 'private, no-store')
  portfolioHealth(@Req() request: AuthenticatedRequest) {
    return this.portfolio.portfolioHealth(request.userId);
  }
}
