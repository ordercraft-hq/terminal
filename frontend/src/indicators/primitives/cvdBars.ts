import type { CandlestickData, Time } from 'lightweight-charts';
import type { Candle } from '../../transport/client';
import type { FootprintBar } from './FootprintPrimitive';

export interface CvdOhlcBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface CvdIntraBarDeltaExtrema {
  minDelta: number;
  maxDelta: number;
}

/**
 * Computes signed volume delta for a single candle bar using footprint ask/bid
 * volume when available, falling back to proportional OHLC candle body delta.
 */
export function computeBarDeltaForCvd(
  c: Candle,
  footprintMap?: ReadonlyMap<number, FootprintBar>
): number {
  const fpBar = footprintMap?.get(c.time);
  if (fpBar) {
    if (Number.isFinite(fpBar.delta)) {
      return fpBar.delta;
    }
    let sum = 0;
    for (let i = 0; i < fpBar.levels.length; i++) {
      sum += (fpBar.levels[i].askVolume || 0) - (fpBar.levels[i].bidVolume || 0);
    }
    return sum;
  }

  const vol = Number.isFinite(c.volume) && (c.volume ?? 0) > 0 ? (c.volume ?? 0) : 0;
  if (vol === 0) return 0;

  const range = c.high - c.low;
  if (range > 0 && Number.isFinite(range)) {
    const ratio = Math.max(-1, Math.min(1, (c.close - c.open) / range));
    return vol * ratio;
  }
  if (c.close > c.open) return vol;
  if (c.close < c.open) return -vol;
  return 0;
}

/**
 * Builds cumulative volume delta (CVD) OHLC bars from ordered candles and optional footprint bars.
 * Tracks intra-bar excursions *relative to each bar's open* (`minDelta`/`maxDelta`) so prepending
 * older historical candles shifts `open`/`close` cleanly without stretching prior bars' wicks.
 */
export function computeCvdOhlcBars(
  candles: readonly Candle[],
  footprintMap?: ReadonlyMap<number, FootprintBar>,
  intraBarExtrema?: Map<number, CvdIntraBarDeltaExtrema>
): CandlestickData<Time>[] {
  if (!candles || candles.length === 0) return [];

  const out: CandlestickData<Time>[] = new Array(candles.length);
  let running = 0;
  const lastIdx = candles.length - 1;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const open = running;
    const delta = computeBarDeltaForCvd(c, footprintMap);
    const close = open + delta;
    running = close;

    let minDelta = Math.min(0, delta);
    let maxDelta = Math.max(0, delta);

    const prev = intraBarExtrema?.get(c.time);
    if (prev) {
      if (prev.maxDelta > maxDelta) maxDelta = prev.maxDelta;
      if (prev.minDelta < minDelta) minDelta = prev.minDelta;
    }

    // Only record/expand intra-bar extrema for the live forming bar (or update an existing entry)
    if (intraBarExtrema && (i === lastIdx || prev)) {
      intraBarExtrema.set(c.time, { minDelta, maxDelta });
    }

    out[i] = {
      time: c.time as Time,
      open,
      high: open + maxDelta,
      low: open + minDelta,
      close,
    };
  }

  return out;
}
