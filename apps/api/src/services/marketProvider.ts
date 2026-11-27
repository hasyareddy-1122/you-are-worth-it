export interface MarketQuote {
  symbol: string;
  price: string;
  currency: string;
  provider: string;
  fetchedAt: string;
  isStale?: boolean;
}

export interface FinancialDataProvider {
  readonly name: string;
  isHealthy(): Promise<boolean>;
  getQuote(symbol: string, assetClass: 'EQUITY' | 'MF_NAV' | 'GOLD' | 'FX'): Promise<MarketQuote>;
}

export class MarketDataManager {
  private providers: FinancialDataProvider[];

  constructor(providers: FinancialDataProvider[]) {
    this.providers = providers;
  }

  async fetchWithFallback(
    symbol: string,
    assetClass: 'EQUITY' | 'MF_NAV' | 'GOLD' | 'FX',
    lastKnown?: MarketQuote
  ): Promise<MarketQuote> {
    for (const provider of this.providers) {
      try {
        if (!(await provider.isHealthy())) continue;
        return await provider.getQuote(symbol, assetClass);
      } catch {
        continue;
      }
    }

    if (lastKnown) {
      return { ...lastKnown, isStale: true };
    }

    throw new Error(`No healthy market provider available for ${symbol} (${assetClass})`);
  }
}
