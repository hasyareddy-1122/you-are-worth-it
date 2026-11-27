import YahooFinance from 'yahoo-finance2';
import { FinancialDataProvider, MarketDataManager, MarketQuote } from './marketProvider';

const TROY_OUNCE_TO_GRAMS = 31.1034768;
const yf = new YahooFinance();

interface MfApiResponse {
  data?: Array<{ nav?: string; date?: string }>;
}

interface QuoteShape {
  regularMarketPrice?: unknown;
}

export class YahooEquityAndGoldProvider implements FinancialDataProvider {
  readonly name = 'YAHOO_FINANCE';

  async isHealthy(): Promise<boolean> {
    try {
      const q = (await yf.quote('USDINR=X')) as QuoteShape | null;
      return typeof q?.regularMarketPrice === 'number' && q.regularMarketPrice > 0;
    } catch {
      return false;
    }
  }

  private async fetchTickerPrice(symbol: string): Promise<number | null> {
    const candidates =
      !symbol.includes('.') && !symbol.includes('=') && /^[A-Z0-9-]+$/.test(symbol)
        ? [`${symbol}.NS`, `${symbol}.BO`, symbol]
        : [symbol];

    for (const ticker of candidates) {
      try {
        const quote = (await yf.quote(ticker)) as QuoteShape | null;
        if (typeof quote?.regularMarketPrice === 'number' && quote.regularMarketPrice > 0) {
          return quote.regularMarketPrice;
        }
      } catch {
        continue;
      }
    }
    return null;
  }

  async getQuote(
    symbol: string,
    assetClass: 'EQUITY' | 'MF_NAV' | 'GOLD' | 'FX'
  ): Promise<MarketQuote> {
    const fetchedAt = new Date().toISOString();

    if (assetClass === 'GOLD') {
      if (symbol.endsWith('.NS') || symbol.endsWith('.BO') || symbol === 'GOLDBEES') {
        const price = await this.fetchTickerPrice(symbol);
        if (price !== null) {
          return { symbol, price: price.toFixed(4), currency: 'INR', provider: this.name, fetchedAt };
        }
      }

      const [goldOzUsd, usdInr] = await Promise.all([
        this.fetchTickerPrice('GC=F'),
        this.fetchTickerPrice('USDINR=X'),
      ]);

      if (goldOzUsd && usdInr) {
        const inrPerGram = (goldOzUsd * usdInr) / TROY_OUNCE_TO_GRAMS;
        return {
          symbol,
          price: inrPerGram.toFixed(4),
          currency: 'INR',
          provider: this.name,
          fetchedAt,
        };
      }
      throw new Error(`Unable to compute INR gold quote for ${symbol}`);
    }

    const price = await this.fetchTickerPrice(symbol);
    if (price === null) {
      throw new Error(`No quote returned for ${symbol}`);
    }

    return {
      symbol,
      price: price.toFixed(4),
      currency:
        assetClass === 'FX' || symbol.endsWith('.NS') || symbol.endsWith('.BO') ? 'INR' : 'USD',
      provider: this.name,
      fetchedAt,
    };
  }
}

export class MfApiNavProvider implements FinancialDataProvider {
  readonly name = 'MFAPI_AMFI';

  async isHealthy(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const res = await fetch('https://api.mfapi.in/mf/118834', { signal: controller.signal });
      clearTimeout(timeout);
      return res.ok;
    } catch {
      return false;
    }
  }

  async getQuote(
    symbol: string,
    assetClass: 'EQUITY' | 'MF_NAV' | 'GOLD' | 'FX'
  ): Promise<MarketQuote> {
    if (assetClass !== 'MF_NAV') {
      throw new Error(`MfApiNavProvider only supports MF_NAV, got ${assetClass}`);
    }

    const schemeCode = symbol.trim();
    if (!/^\d+$/.test(schemeCode)) {
      throw new Error(`AMFI scheme code must be numeric, got "${symbol}"`);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`https://api.mfapi.in/mf/${encodeURIComponent(schemeCode)}`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`MFAPI HTTP ${res.status} for scheme ${schemeCode}`);
    }

    const payload = (await res.json()) as MfApiResponse;
    const latestNav = Number(payload.data?.[0]?.nav);
    if (!Number.isFinite(latestNav) || latestNav <= 0) {
      throw new Error(`Invalid NAV for scheme ${schemeCode}`);
    }

    return {
      symbol,
      price: latestNav.toFixed(4),
      currency: 'INR',
      provider: this.name,
      fetchedAt: new Date().toISOString(),
    };
  }
}

export function createLiveMarketManager(): MarketDataManager {
  return new MarketDataManager([
    new MfApiNavProvider(),
    new YahooEquityAndGoldProvider(),
  ]);
}