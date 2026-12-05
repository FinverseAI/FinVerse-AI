import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { UserHolding, WatchlistItem } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MarketService } from './market.service';
import { scorePortfolioHealth } from './portfolio.health';
import {
  validateHolding,
  validateWatchlistItem,
  validateWatchSettings,
} from './market.validation';

/**
 * All portfolio money is computed in integer minor units (paise for INR,
 * cents for USD). Quantities carry up to four decimals, so a value is
 * quantity-units (×10^4) times price-minor-units (×10^2) divided by 10^4,
 * rounded once to the nearest minor unit.
 */
function valuePaise(quantity: number, price: number) {
  const quantityUnits = Math.round(quantity * 10000);
  const priceMinorUnits = Math.round(price * 100);
  return Math.round((quantityUnits * priceMinorUnits) / 10000);
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/** FX rates are cached in memory for this long (item 17). */
export const FX_RATE_TTL_MS = 60 * 60 * 1000;

function holdingResponse(holding: UserHolding) {
  return {
    id: holding.id,
    symbol: holding.symbol,
    name: holding.name,
    sector: holding.sector,
    quantity: Number(holding.quantity),
    buyPrice: Number(holding.buy_price),
    buyDate: holding.buy_date.toISOString().slice(0, 10),
    // Rows saved before the currency column existed have no value.
    currency: holding.currency ?? 'INR',
  };
}

function watchlistResponse(item: WatchlistItem) {
  return {
    id: item.id,
    symbol: item.symbol,
    name: item.name,
    // Named watchlist group (item 50); null = the default list.
    groupName: item.group_name ?? null,
  };
}

@Injectable()
export class PortfolioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly market: MarketService,
  ) {}

  /**
   * FX rates (item 17), cached in memory for FX_RATE_TTL_MS. The
   * cache is per service instance and holds only rates, never
   * holdings — a stale rate is still a real Yahoo rate, just up to an
   * hour old, and the conversion response reports its as-of time.
   * A failed fetch is never cached: the next summary retries Yahoo.
   */
  private fxCache = new Map<string, { rate: number; fetchedAt: number }>();

  /**
   * One currency's price in ₹, from the Yahoo FX quote (e.g.
   * USDINR=X is ₹ per $1). Served from the in-memory cache when
   * fresh; the market quote path underneath adds its own 15-minute
   * DB cache and stale fallback. Returns null when Yahoo cannot
   * supply the rate — callers fall back to per-currency totals and
   * say so, never mixing currencies into one number.
   */
  private async fxRateToInr(currency: string): Promise<number | null> {
    if (currency === 'INR') return 1;
    const cached = this.fxCache.get(currency);
    if (cached && Date.now() - cached.fetchedAt < FX_RATE_TTL_MS) {
      return cached.rate;
    }
    try {
      const quote = await this.market.quote(`${currency}INR=X`);
      // The FX quote must price the currency in ₹ — a quote in any
      // other currency is not a conversion rate.
      if (quote.currency !== 'INR' || !(quote.price > 0)) return null;
      this.fxCache.set(currency, { rate: quote.price, fetchedAt: Date.now() });
      return quote.price;
    } catch {
      return null;
    }
  }

  /**
   * The per-currency totals converted to ₹ (item 17). `available`
   * is false — and `totalsInr` null — when any needed FX rate is
   * unavailable: the caller keeps the per-currency breakdown and
   * labels the totals as unavailable, instead of adding dollars to
   * rupees. With INR-only holdings no FX fetch happens at all.
   */
  private async fxConversion(
    totalsByCurrencyList: {
      currency: string;
      totalValue: number;
      totalInvested: number;
      totalGainLoss: number;
      totalGainLossPercent: number;
      investedPriced: number;
      investedUnpriced: number;
    }[],
  ) {
    const rates: Record<string, number> = {};
    for (const group of totalsByCurrencyList) {
      if (group.currency === 'INR') continue;
      const rate = await this.fxRateToInr(group.currency);
      if (rate === null) return { available: false, rates, totalsInr: null };
      rates[group.currency] = rate;
    }
    const convert = (value: number, currency: string) =>
      value * (rates[currency] ?? 1);
    let totalValue = 0;
    let totalInvested = 0;
    let investedPriced = 0;
    let investedUnpriced = 0;
    for (const group of totalsByCurrencyList) {
      totalValue += convert(group.totalValue, group.currency);
      totalInvested += convert(group.totalInvested, group.currency);
      investedPriced += convert(group.investedPriced, group.currency);
      investedUnpriced += convert(group.investedUnpriced, group.currency);
    }
    const totalGainLoss = totalValue - investedPriced;
    return {
      available: true,
      rates,
      totalsInr: {
        totalValue: round2(totalValue),
        totalInvested: round2(totalInvested),
        totalGainLoss: round2(totalGainLoss),
        totalGainLossPercent:
          investedPriced === 0
            ? 0
            : round2((totalGainLoss / investedPriced) * 100),
        investedPriced: round2(investedPriced),
        investedUnpriced: round2(investedUnpriced),
      },
    };
  }

  async holdings(userId: string) {
    const holdings = await this.prisma.userHolding.findMany({
      where: { user_id: userId },
      orderBy: [{ symbol: 'asc' }, { id: 'asc' }],
    });
    return holdings.map(holdingResponse);
  }

  async addHolding(userId: string, input: unknown) {
    const data = validateHolding(input);
    try {
      return holdingResponse(
        await this.prisma.userHolding.create({
          data: { ...data, user_id: userId },
        }),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'You already track this symbol. Edit the holding to update it.',
        );
      }
      throw error;
    }
  }

  async updateHolding(userId: string, id: string, input: unknown) {
    const data = validateHolding(input);
    try {
      const result = await this.prisma.userHolding.updateMany({
        where: { id, user_id: userId },
        data,
      });
      if (!result.count)
        throw new NotFoundException('This holding no longer exists.');
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'You already track this symbol. Edit the holding to update it.',
        );
      }
      throw error;
    }
    const updated = await this.prisma.userHolding.findFirst({
      where: { id, user_id: userId },
    });
    if (!updated) throw new NotFoundException('This holding no longer exists.');
    return holdingResponse(updated);
  }

  async removeHolding(userId: string, id: string) {
    const result = await this.prisma.userHolding.deleteMany({
      where: { id, user_id: userId },
    });
    if (!result.count)
      throw new NotFoundException('This holding no longer exists.');
    return { deleted: true };
  }

  async watchlist(userId: string) {
    const items = await this.prisma.watchlistItem.findMany({
      where: { user_id: userId },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    return items.map(watchlistResponse);
  }

  async addWatchlistItem(userId: string, input: unknown) {
    const data = validateWatchlistItem(input);
    try {
      return watchlistResponse(
        await this.prisma.watchlistItem.create({
          data: { ...data, user_id: userId },
        }),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This symbol is already on your watchlist.',
        );
      }
      throw error;
    }
  }

  async updateWatchSettings(userId: string, id: string, input: unknown) {
    const data = validateWatchSettings(input);
    const current = await this.prisma.watchlistItem.findFirst({
      where: { id, user_id: userId },
    });
    if (!current)
      throw new NotFoundException('This watchlist item no longer exists.');
    // A changed alert re-arms: the old fired state belongs to the old
    // target, so a new target must be able to fire on its own crossing.
    // A note-only edit keeps the fired state — editing a research note
    // must not re-trigger a notification for an alert that already fired.
    const alertChanged =
      (current.alert_direction ?? null) !== data.alert_direction ||
      Number(current.alert_price ?? null) !== Number(data.alert_price ?? null);
    // A null group means "not sent" — keep the current list instead of
    // silently moving the symbol to the default list on a note-only edit.
    const group_name =
      data.group_name ??
      (current as { group_name?: string | null }).group_name ??
      null;
    // The write itself is conditional on ownership (B30): the row is
    // only updated if it still belongs to the caller at write time,
    // like updateHolding — the read above only decides the re-arm.
    const result = await this.prisma.watchlistItem.updateMany({
      where: { id, user_id: userId },
      data: alertChanged
        ? { ...data, group_name, alert_fired_at: null }
        : { ...data, group_name },
    });
    if (!result.count)
      throw new NotFoundException('This watchlist item no longer exists.');
    return { updated: true };
  }

  async removeWatchlistItem(userId: string, id: string) {
    const result = await this.prisma.watchlistItem.deleteMany({
      where: { id, user_id: userId },
    });
    if (!result.count)
      throw new NotFoundException('This watchlist item no longer exists.');
    return { deleted: true };
  }

  /**
   * The portfolio valued at current prices. Holdings whose price cannot be
   * fetched (provider down and nothing cached) are listed under
   * `unavailable` and excluded from the value — never valued at a stale
   * or invented price. But invested cost is known book data, not a market
   * valuation, so `totals.totalInvested` covers EVERY holding, priced or
   * not (B21): the per-holding `investedValue` column and the totals now
   * reconcile. `totals.investedUnpriced` names the slice that has no
   * current value, and the gain/loss is computed over the priced slice
   * only (`investedPriced`) — a gain/loss over unpriced money would be
   * meaningless. Sector weights come from the holding's stored
   * sector, falling back to the quote's sector, then "Unknown".
   */
  async portfolioSummary(userId: string) {
    const holdings = await this.prisma.userHolding.findMany({
      where: { user_id: userId },
      orderBy: [{ symbol: 'asc' }, { id: 'asc' }],
    });
    if (holdings.length === 0) {
      return {
        holdings: [],
        totals: {
          totalValue: 0,
          totalInvested: 0,
          totalGainLoss: 0,
          totalGainLossPercent: 0,
          investedPriced: 0,
          investedUnpriced: 0,
          // G13: no holdings, so no dividend estimate at all.
          estimatedAnnualDividends: null,
          estimatedDividendYield: null,
        },
        totalsByCurrency: [],
        sectors: [],
        unavailable: [],
        asOf: null,
        stale: false,
        analytics: null,
        // No holdings: nothing to convert, and FX is not "unavailable".
        fxConversion: { available: true, rates: {}, totalsInr: null },
      };
    }
    const { quotes, unavailable } = await this.market.quotes(
      holdings.map((holding) => holding.symbol),
    );
    const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote]));
    const sectorsBySymbol = new Map<string, string>();
    await Promise.all(
      holdings.map(async (holding) => {
        const quote = bySymbol.get(holding.symbol);
        if (
          holding.sector ||
          !quote ||
          quote.currency !== (holding.currency ?? 'INR') ||
          quote.sector
        )
          return;
        const profile = await this.market
          .profile(holding.symbol)
          .catch(() => null);
        const sector = profile?.fundamentals?.sector;
        if (sector) sectorsBySymbol.set(holding.symbol, sector);
      }),
    );
    let totalValuePaise = 0;
    let totalInvestedPaise = 0;
    let totalInvestedPricedPaise = 0;
    let totalInvestedUnpricedPaise = 0;
    let stale = false;
    let asOf = 0;
    // Per-currency totals, in each currency's minor units. `totals`
    // below still aggregates across currencies for backwards
    // compatibility, but it is only meaningful when every priced
    // holding shares one currency — consumers must read
    // totalsByCurrency whenever holdings span currencies. Each entry
    // covers every holding in that currency: `totalInvested` is all
    // invested money, split into `investedPriced` (has a current
    // value) and `investedUnpriced` (listed under `unavailable`).
    const totalsByCurrency = new Map<
      string,
      {
        totalValue: number;
        totalInvested: number;
        investedPriced: number;
        investedUnpriced: number;
      }
    >();
    const currencyGroup = (currency: string) => {
      const group = totalsByCurrency.get(currency) ?? {
        totalValue: 0,
        totalInvested: 0,
        investedPriced: 0,
        investedUnpriced: 0,
      };
      totalsByCurrency.set(currency, group);
      return group;
    };
    const valued = holdings.map((holding) => {
      const quantity = Number(holding.quantity);
      const buyPrice = Number(holding.buy_price);
      const investedPaise = valuePaise(quantity, buyPrice);
      const quote = bySymbol.get(holding.symbol);
      const holdingCurrency = holding.currency ?? 'INR';
      // Holding costs are entered in the holding's currency. A quote in
      // a different currency cannot value them until a conversion is
      // available.
      if (quote && quote.currency !== holdingCurrency)
        unavailable.push(holding.symbol);
      if (!quote || quote.currency !== holdingCurrency) {
        // Unpriced — but the invested money is still real and still
        // counted in the totals (B21).
        totalInvestedPaise += investedPaise;
        totalInvestedUnpricedPaise += investedPaise;
        const group = currencyGroup(holdingCurrency);
        group.totalInvested += investedPaise;
        group.investedUnpriced += investedPaise;
        return {
          ...holdingResponse(holding),
          currentPrice: null,
          currentValue: null,
          investedValue: investedPaise / 100,
          gainLoss: null,
          gainLossPercent: null,
          dayGainLoss: null,
          dividendYield: null as number | null,
          sector: holding.sector ?? 'Unknown',
          fetchedAt: null,
          stale: false,
          priced: false,
        };
      }
      const currentPaise = valuePaise(quantity, quote.price);
      const gainPaise = currentPaise - investedPaise;
      // Day P&L from the quote's previous close (null when Yahoo did
      // not report one — never derived from a guessed close).
      const dayGainPaise =
        quote.previousClose === null
          ? null
          : valuePaise(quantity, quote.price) -
            valuePaise(quantity, quote.previousClose);
      totalValuePaise += currentPaise;
      totalInvestedPaise += investedPaise;
      totalInvestedPricedPaise += investedPaise;
      const group = currencyGroup(holdingCurrency);
      group.totalValue += currentPaise;
      group.totalInvested += investedPaise;
      group.investedPriced += investedPaise;
      if (quote.stale) stale = true;
      const fetchedAt = new Date(quote.fetchedAt).getTime();
      if (fetchedAt > asOf) asOf = fetchedAt;
      return {
        ...holdingResponse(holding),
        currentPrice: quote.price,
        currentValue: currentPaise / 100,
        investedValue: investedPaise / 100,
        gainLoss: gainPaise / 100,
        gainLossPercent:
          investedPaise === 0 ? 0 : round2((gainPaise / investedPaise) * 100),
        // Day P&L in money (null when no previous close was reported).
        dayGainLoss: dayGainPaise === null ? null : dayGainPaise / 100,
        // Dividend yield (fraction, e.g. 0.019 = 1.9%) is attached
        // after valuation below; null until then.
        dividendYield: null as number | null,
        sector:
          holding.sector ??
          quote.sector ??
          sectorsBySymbol.get(holding.symbol) ??
          'Unknown',
        fetchedAt: quote.fetchedAt,
        stale: quote.stale,
        priced: true,
      };
    });
    const sectorPaise = new Map<string, number>();
    for (const holding of valued) {
      if (!holding.priced) continue;
      sectorPaise.set(
        holding.sector,
        (sectorPaise.get(holding.sector) ?? 0) +
          Math.round((holding.currentValue ?? 0) * 100),
      );
    }
    const sectors = [...sectorPaise.entries()]
      .map(([sector, paise]) => ({
        sector,
        value: paise / 100,
        weight:
          totalValuePaise === 0 ? 0 : round2((paise / totalValuePaise) * 100),
      }))
      .sort((a, b) => b.value - a.value);
    // Dividend yield per holding (item 45): Yahoo quoteSummary, fetched
    // in parallel and fail-open — a holding whose profile fails keeps a
    // null yield instead of blocking the summary.
    const pricedHoldings = valued.filter((h) => h.priced);
    const yieldSettled = await Promise.allSettled(
      pricedHoldings.map((h) =>
        this.market.profile(h.symbol).then((p) => ({
          symbol: h.symbol,
          yield: p.fundamentals?.dividendYield ?? null,
        })),
      ),
    );
    const yieldBySymbol = new Map<string, number | null>();
    for (const result of yieldSettled) {
      if (result.status === 'fulfilled')
        yieldBySymbol.set(result.value.symbol, result.value.yield);
    }
    for (const holding of valued) {
      if (yieldBySymbol.has(holding.symbol))
        holding.dividendYield = yieldBySymbol.get(holding.symbol) ?? null;
    }
    // G13 estimated annual dividends (Groww gap audit, Phase 3): Σ
    // over priced holdings of (current value × dividend yield from
    // profile()). Money is in each holding's currency, so the total
    // carries the same single-currency caveat as `totals` — read
    // totalsByCurrency whenever holdings span currencies. Null when
    // no priced holding reports a yield: an estimate built from zero
    // reported yields would be a fabricated zero, not a real ₹0.
    // Yields are fractions (0.012 = 1.2%), so the yield total is a
    // fraction too, rounded to 4 decimals.
    let estimatedDividendsPaise: number | null = null;
    for (const holding of valued) {
      if (!holding.priced || holding.currentValue === null) continue;
      const dividendYield = yieldBySymbol.get(holding.symbol);
      if (dividendYield === undefined || dividendYield === null) continue;
      const currentPaise = Math.round(holding.currentValue * 100);
      const holdingDividendsPaise = Math.round(currentPaise * dividendYield);
      estimatedDividendsPaise =
        (estimatedDividendsPaise ?? 0) + holdingDividendsPaise;
    }
    const estimatedAnnualDividends =
      estimatedDividendsPaise === null
        ? null
        : round2(estimatedDividendsPaise / 100);
    const estimatedDividendYield =
      estimatedDividendsPaise === null || totalValuePaise === 0
        ? null
        : Math.round((estimatedDividendsPaise / totalValuePaise) * 10000) /
          10000;
    const analytics = await this.portfolioAnalytics(valued);
    const totalGainPaise = totalValuePaise - totalInvestedPricedPaise;
    const totalsByCurrencyList = [...totalsByCurrency.entries()]
      .map(([currency, group]) => {
        const gain = group.totalValue - group.investedPriced;
        return {
          currency,
          totalValue: group.totalValue / 100,
          totalInvested: group.totalInvested / 100,
          totalGainLoss: gain / 100,
          totalGainLossPercent:
            group.investedPriced === 0
              ? 0
              : round2((gain / group.investedPriced) * 100),
          investedPriced: group.investedPriced / 100,
          investedUnpriced: group.investedUnpriced / 100,
        };
      })
      .sort((a, b) => a.currency.localeCompare(b.currency));
    return {
      holdings: valued,
      totals: {
        totalValue: totalValuePaise / 100,
        totalInvested: totalInvestedPaise / 100,
        totalGainLoss: totalGainPaise / 100,
        totalGainLossPercent:
          totalInvestedPricedPaise === 0
            ? 0
            : round2((totalGainPaise / totalInvestedPricedPaise) * 100),
        investedPriced: totalInvestedPricedPaise / 100,
        investedUnpriced: totalInvestedUnpricedPaise / 100,
        // G13: estimated annual dividend income + its yield on current
        // value. Labelled estimated on the page — yields are trailing
        // and payouts are not guaranteed.
        estimatedAnnualDividends,
        estimatedDividendYield,
      },
      totalsByCurrency: totalsByCurrencyList,
      sectors,
      unavailable,
      asOf: asOf ? new Date(asOf).toISOString() : null,
      stale,
      analytics,
      // Item 17: the per-currency totals converted to ₹ at Yahoo FX
      // rates. When FX is unavailable `totalsInr` is null and the
      // page keeps the per-currency breakdown with an explicit note.
      fxConversion: await this.fxConversion(totalsByCurrencyList),
    };
  }

  /**
   * The AI Portfolio Health Score (item 15): a deterministic 0–100
   * score from the priced holdings, the 1-year volatility (or the
   * value-weighted beta when no volatility is available), and the
   * user's goals. The formula lives in portfolio.health.ts; this
   * method only gathers its inputs from real data. No priced
   * holdings → no score (null), with the honest empty state.
   */
  async portfolioHealth(userId: string) {
    const holdings = await this.prisma.userHolding.findMany({
      where: { user_id: userId },
      orderBy: [{ symbol: 'asc' }, { id: 'asc' }],
    });
    if (holdings.length === 0) {
      return {
        score: null,
        components: [],
        holdingsCount: 0,
        pricedHoldings: 0,
        goalsCount: 0,
        asOf: null,
        message: 'Add a holding to see your health score.',
      };
    }
    const summary = await this.portfolioSummary(userId);
    const priced = summary.holdings.filter(
      (h) => h.priced && h.currentValue !== null,
    );
    const goals = await this.prisma.userGoal.findMany({
      where: { user_id: userId },
    });
    if (priced.length === 0) {
      return {
        score: null,
        components: [],
        holdingsCount: holdings.length,
        pricedHoldings: 0,
        goalsCount: goals.length,
        asOf: summary.asOf,
        message:
          'No priced holdings yet — the health score needs a holding with a live price.',
      };
    }
    // Value-weighted beta over the priced holdings that report one.
    // Profile fetches are fail-open (a failed profile keeps a null
    // beta) and the scorer falls back to volatility, then neutral.
    const betaSettled = await Promise.allSettled(
      priced.map(async (h) => {
        const profile = await this.market.profile(h.symbol);
        return {
          symbol: h.symbol,
          beta: profile.fundamentals?.beta ?? null,
          value: h.currentValue ?? 0,
        };
      }),
    );
    let betaWeight = 0;
    let betaSum = 0;
    for (const result of betaSettled) {
      if (result.status !== 'fulfilled') continue;
      const { beta, value } = result.value;
      if (beta === null || !Number.isFinite(beta) || value <= 0) continue;
      betaWeight += value;
      betaSum += value * beta;
    }
    const goalTargetTotal =
      goals.length === 0
        ? null
        : goals.reduce((sum, goal) => sum + Number(goal.target_amount), 0);
    const scored = scorePortfolioHealth({
      holdings: priced.map((h) => ({
        sector: h.sector ?? 'Unknown',
        currentValue: h.currentValue ?? 0,
      })),
      volatilityPercent: summary.analytics?.volatilityPercent ?? null,
      weightedBeta: betaWeight > 0 ? betaSum / betaWeight : null,
      goalTargetTotal,
      // ₹ comparison value: the FX-converted total when available,
      // the single-currency total when it is already ₹, else null
      // (the scorer then scores goal alignment neutrally).
      portfolioValueInr:
        summary.fxConversion?.totalsInr?.totalValue ??
        (summary.totalsByCurrency?.length === 1 &&
        summary.totalsByCurrency[0]?.currency === 'INR'
          ? summary.totals.totalValue
          : null),
    });
    return {
      score: scored.score,
      components: scored.components,
      holdingsCount: holdings.length,
      pricedHoldings: priced.length,
      goalsCount: goals.length,
      asOf: summary.asOf,
      message: null,
    };
  }

  /**
   * Performance analytics (item 47): period returns, annualised
   * volatility, max drawdown, best/worst holding and win rate, from 1
   * year of daily closes. Every metric is null when its inputs are
   * missing — a short history yields a null, never a guessed figure.
   */
  private async portfolioAnalytics(
    valued: {
      symbol: string;
      priced: boolean;
      currentValue: number | null;
      gainLoss: number | null;
      gainLossPercent: number | null;
      quantity: number;
    }[],
  ) {
    const priced = valued.filter((h) => h.priced && h.currentValue !== null);
    if (priced.length === 0) return null;
    const gainPercents = priced
      .map((h) => ({ symbol: h.symbol, gainLossPercent: h.gainLossPercent }))
      .filter(
        (h): h is { symbol: string; gainLossPercent: number } =>
          h.gainLossPercent !== null,
      );
    const sorted = [...gainPercents].sort(
      (a, b) => a.gainLossPercent - b.gainLossPercent,
    );
    const winners = priced.filter((h) => (h.gainLoss ?? 0) > 0).length;
    const histories = await Promise.all(
      priced.map(async (h) => {
        try {
          const history = await this.market.history(h.symbol, '1y');
          return { symbol: h.symbol, quantity: h.quantity, bars: history.bars };
        } catch {
          return null;
        }
      }),
    );
    const usable = histories.filter(
      (h): h is NonNullable<typeof h> => h !== null && h.bars.length > 2,
    );
    let periodReturns: {
      return1mo: number | null;
      return3mo: number | null;
      return1y: number | null;
    } = { return1mo: null, return3mo: null, return1y: null };
    let volatility: number | null = null;
    let maxDrawdown: number | null = null;
    if (usable.length > 0) {
      // Portfolio value per trading day: sum of qty × close over the
      // holdings that traded that day.
      const byDate = new Map<string, number>();
      for (const h of usable) {
        for (const bar of h.bars) {
          byDate.set(
            bar.date,
            (byDate.get(bar.date) ?? 0) + h.quantity * bar.close,
          );
        }
      }
      const series = [...byDate.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, value]) => ({ date, value }));
      const valueAtDaysAgo = (days: number) => {
        const last = series[series.length - 1]!;
        const target = new Date(last.date);
        target.setDate(target.getDate() - days);
        const targetKey = target.toISOString().slice(0, 10);
        const point = [...series].reverse().find((s) => s.date <= targetKey);
        if (!point || point.value <= 0) return null;
        return round2(((last.value - point.value) / point.value) * 100);
      };
      periodReturns = {
        return1mo: valueAtDaysAgo(30),
        return3mo: valueAtDaysAgo(90),
        return1y: valueAtDaysAgo(365),
      };
      const logReturns: number[] = [];
      for (let i = 1; i < series.length; i++) {
        const prev = series[i - 1]!.value;
        const cur = series[i]!.value;
        if (prev > 0 && cur > 0) logReturns.push(Math.log(cur / prev));
      }
      if (logReturns.length > 1) {
        const mean =
          logReturns.reduce((sum, v) => sum + v, 0) / logReturns.length;
        const variance =
          logReturns.reduce((sum, v) => sum + (v - mean) ** 2, 0) /
          (logReturns.length - 1);
        volatility = round2(Math.sqrt(variance) * Math.sqrt(252) * 100);
      }
      let peak = 0;
      let worst = 0;
      for (const point of series) {
        if (point.value > peak) peak = point.value;
        if (peak > 0) {
          const drawdown = ((point.value - peak) / peak) * 100;
          if (drawdown < worst) worst = drawdown;
        }
      }
      maxDrawdown = series.length > 1 ? round2(worst) : null;
    }
    return {
      ...periodReturns,
      volatilityPercent: volatility,
      maxDrawdownPercent: maxDrawdown,
      bestHolding: sorted.length ? sorted[sorted.length - 1]!.symbol : null,
      bestHoldingReturnPercent: sorted.length
        ? sorted[sorted.length - 1]!.gainLossPercent
        : null,
      worstHolding: sorted.length ? sorted[0]!.symbol : null,
      worstHoldingReturnPercent: sorted.length
        ? sorted[0]!.gainLossPercent
        : null,
      winRatePercent:
        priced.length === 0 ? null : round2((winners / priced.length) * 100),
      pricedHoldings: priced.length,
    };
  }
}
