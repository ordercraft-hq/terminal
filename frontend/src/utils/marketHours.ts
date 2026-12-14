export interface MarketStatus {
  isOpen: boolean;
  label: 'Market Open' | 'Market Closed';
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const etFormatter =
  typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
    : null;

function getEasternTimeParts(now: Date): { day: number; totalMin: number } {
  if (etFormatter) {
    const parts = etFormatter.formatToParts(now);
    const weekdayStr = parts.find((p) => p.type === 'weekday')?.value ?? '';
    const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '';
    const minuteStr = parts.find((p) => p.type === 'minute')?.value ?? '';
    const day = WEEKDAY_MAP[weekdayStr];
    const hour = Number(hourStr);
    const minute = Number(minuteStr);
    if (day !== undefined && Number.isFinite(hour) && Number.isFinite(minute)) {
      return { day, totalMin: (hour % 24) * 60 + minute };
    }
  }

  // Fallback to standard EST (UTC-5) if Intl timezone formatting is unavailable.
  const est = new Date(now.getTime() - 5 * 60 * 60 * 1000);
  return {
    day: est.getUTCDay(),
    totalMin: est.getUTCHours() * 60 + est.getUTCMinutes(),
  };
}

function isWithinWeeklyWindow(
  day: number,
  totalMin: number,
  openMinSun: number,
  closeMinFri: number,
  breakStartMin?: number,
  breakEndMin?: number,
): boolean {
  if (day === 6) return false;
  if (day === 0) return totalMin >= openMinSun;
  if (day === 5) return totalMin < closeMinFri;
  if (
    breakStartMin !== undefined &&
    breakEndMin !== undefined &&
    totalMin >= breakStartMin &&
    totalMin < breakEndMin
  ) {
    return false;
  }
  return true;
}

function isAlwaysOpenCrypto(upperSymbol: string): boolean {
  if (
    upperSymbol.startsWith('BINANCE:') ||
    upperSymbol.startsWith('BYBIT:') ||
    upperSymbol.startsWith('COINBASE:') ||
    upperSymbol.endsWith('USDT') ||
    upperSymbol.endsWith('USDC') ||
    upperSymbol.endsWith('FDUSD') ||
    upperSymbol.endsWith('-USD') ||
    upperSymbol.endsWith('/USD') ||
    upperSymbol.endsWith('BTC') ||
    (upperSymbol.endsWith('EUR') && !upperSymbol.includes('_')) ||
    upperSymbol.startsWith('BTC') ||
    upperSymbol.startsWith('ETH') ||
    upperSymbol.startsWith('SOL')
  ) {
    return true;
  }

  // 24/7 CME crypto futures/options (e.g. DATABRIDGE:CME:MBT)
  if (upperSymbol.startsWith('DATABRIDGE:')) {
    const ticker = upperSymbol.split(':').pop() ?? '';
    if (
      ticker.startsWith('BTC') ||
      ticker.startsWith('MBT') ||
      ticker.startsWith('ETH') ||
      ticker.startsWith('MET') ||
      ticker.startsWith('SOL') ||
      ticker.startsWith('XRP')
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Returns whether the market for `symbol` is currently open using DST-aware Eastern Time
 * schedules: 24/7 crypto (including CME crypto futures), 23/5 U.S. equities (Sun 9 PM - Fri 8 PM ET
 * with 8-9 PM ET break), 23/5 futures/indices/metals (Sun 6 PM - Fri 5 PM ET with 5-6 PM ET break),
 * and 24/5 FX (Sun 5 PM - Fri 5 PM ET).
 */
export function getMarketStatus(symbol: string, now: Date = new Date()): MarketStatus {
  const s = symbol.toUpperCase();

  if (isAlwaysOpenCrypto(s)) {
    return { isOpen: true, label: 'Market Open' };
  }

  const { day, totalMin } = getEasternTimeParts(now);

  // U.S. Equities 23/5 (Nasdaq / NYSE Arca): Sun 21:00 ET -> Fri 20:00 ET, daily break 20:00-21:00 ET
  if (s.startsWith('ALPACA:')) {
    const open = isWithinWeeklyWindow(day, totalMin, 21 * 60, 20 * 60, 20 * 60, 21 * 60);
    return { isOpen: open, label: open ? 'Market Open' : 'Market Closed' };
  }

  // CME Futures & Index/Metal/Energy CFDs 23/5: Sun 18:00 ET -> Fri 17:00 ET, daily break 17:00-18:00 ET
  const isFuturesOrIndex =
    s.startsWith('DATABRIDGE:') ||
    s.includes('CME:') ||
    s.includes('SPX') ||
    s.includes('NAS') ||
    s.includes('US30') ||
    s.includes('XAU') ||
    s.includes('XAG') ||
    s.includes('BCO') ||
    s.includes('WTICO');

  if (isFuturesOrIndex) {
    const open = isWithinWeeklyWindow(day, totalMin, 18 * 60, 17 * 60, 17 * 60, 18 * 60);
    return { isOpen: open, label: open ? 'Market Open' : 'Market Closed' };
  }

  // Spot FX / remaining OANDA pairs: Sun 17:00 ET -> Fri 17:00 ET
  const open = isWithinWeeklyWindow(day, totalMin, 17 * 60, 17 * 60);
  return { isOpen: open, label: open ? 'Market Open' : 'Market Closed' };
}
