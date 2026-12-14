import { computeCvdOhlcBars, type CvdIntraBarDeltaExtrema } from './cvdBars.ts';
import type { Candle } from '../../transport/client';
import type { FootprintBar } from './FootprintPrimitive';

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`FAIL: ${msg}`);
  }
}

const candles: Candle[] = [
  { time: 1000, open: 100, high: 105, low: 99, close: 104, volume: 100 },
  { time: 1060, open: 104, high: 106, low: 101, close: 102, volume: 80 },
  { time: 1120, open: 102, high: 108, low: 102, close: 107, volume: 120 },
];

const fpMap = new Map<number, FootprintBar>([
  [1000, { time: 1000, open: 100, high: 105, low: 99, close: 104, totalVolume: 100, delta: 40, levels: [] }],
  [1060, { time: 1060, open: 104, high: 106, low: 101, close: 102, totalVolume: 80, delta: -65, levels: [] }],
  [1120, { time: 1120, open: 102, high: 108, low: 102, close: 107, totalVolume: 120, delta: 90, levels: [] }],
]);

const extrema = new Map<number, CvdIntraBarDeltaExtrema>();
const bars = computeCvdOhlcBars(candles, fpMap, extrema);

assert(bars.length === 3, `Expected 3 CVD OHLC bars, got ${bars.length}`);
assert(bars[0].open === 0 && bars[0].close === 40 && bars[0].high === 40 && bars[0].low === 0, 'Bar 0 OHLC');
assert(bars[1].open === 40 && bars[1].close === -25 && bars[1].high === 40 && bars[1].low === -25, 'Bar 1 OHLC');
assert(bars[2].open === -25 && bars[2].close === 65 && bars[2].high === 65 && bars[2].low === -25, 'Bar 2 OHLC');

// Simulate live intra-bar pullback on bar 2 (delta drops to -10 => close -35, while maxDelta stays +90 => high 65)
fpMap.set(1120, { time: 1120, open: 102, high: 108, low: 102, close: 102, totalVolume: 140, delta: -10, levels: [] });
const barsPullback = computeCvdOhlcBars(candles, fpMap, extrema);
assert(barsPullback[2].close === -35 && barsPullback[2].high === 65 && barsPullback[2].low === -35, 'Live pullback preserves intra-bar high=65 and updates low=-35');

// Prepending older historical candles shifts cumulative open cleanly WITHOUT stretching bar 0/1/2 down to 0
const olderCandles: Candle[] = [
  { time: 940, open: 95, high: 101, low: 94, close: 100, volume: 500 },
  ...candles,
];
fpMap.set(940, { time: 940, open: 95, high: 101, low: 94, close: 100, totalVolume: 500, delta: 300, levels: [] });
const prependedBars = computeCvdOhlcBars(olderCandles, fpMap, extrema);
assert(prependedBars.length === 4, 'Prepended candles produce 4 CVD bars');
assert(prependedBars[1].open === 300 && prependedBars[1].low === 300 && prependedBars[1].high === 340, 'Prepending history does NOT stretch bar 1000 low down to 0');
assert(prependedBars[3].open === 275 && prependedBars[3].high === 365 && prependedBars[3].low === 265, 'Bar 1120 relative extrema shift cleanly with cumulative open=275');

// Fallback without footprint uses proportional OHLC volume delta
const fallbackBars = computeCvdOhlcBars(candles);
assert(fallbackBars.length === 3, 'Fallback computes 3 bars');
assert(fallbackBars[0].open === 0 && fallbackBars[0].close > 0, 'Bullish candle produces positive fallback delta');

console.log('cvdBars.test.ts: All assertions passed.');
