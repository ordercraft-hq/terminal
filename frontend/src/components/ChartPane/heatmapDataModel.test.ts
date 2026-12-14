declare const process: { exit: (code: number) => never };

import {
  HeatmapDataModel,
  aggregateDepthLevels,
  buildHeatmapColorLUT,
  coalesceTradeBubbles,
  computeDepthScaleBounds,
  snapPriceToStep,
  type TradeEvent,
} from './HeatmapDataModel.ts';
import { DEFAULT_HEATMAP_SETTINGS } from '../../store/syncStore.ts';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (cond) {
    passed++;
    console.log(`  PASS: ${msg}`);
  } else {
    failed++;
    console.error(`  FAIL: ${msg}`);
  }
}

console.log('\n--- HeatmapDataModel Tests ---');

// 1. Custom tick aggregation sums sizes cleanly
const grouped = aggregateDepthLevels(
  [
    { price: 26755.25, size: 10 },
    { price: 26755.5, size: 15 },
    { price: 26754.0, size: 22 },
  ],
  [
    { price: 26756.25, size: 8 },
    { price: 26756.5, size: 12 },
  ],
  100,
  1.0
);
const bidAt26755 = grouped.find((l) => l.side === 'bid' && snapPriceToStep(l.price, 1) === 26755);
assert(bidAt26755 !== undefined && bidAt26755.size === 25, 'Custom tick grouping sums nearby bid levels');

// 2. Sweep bubble coalescing merges simultaneous fills before minTradeSize filter
const rawTrades: TradeEvent[] = [
  { timeMs: 1700000000050, price: 26756.25, volume: 8, side: 'buy' },
  { timeMs: 1700000000080, price: 26756.25, volume: 14, side: 'buy' },
  { timeMs: 1700000000090, price: 26755.25, volume: 4, side: 'sell' },
  { timeMs: 1700000000500, price: 26755.0, volume: 30, side: 'sell' },
];
const bubbles = coalesceTradeBubbles(rawTrades, 150, 0.25, 20);
assert(bubbles.length === 2, 'Sweep coalescing merges split fills above minTradeSize and filters small noise');
assert(bubbles[0].side === 'buy' && bubbles[0].volume === 22 && bubbles[0].count === 2, 'Coalesced buy sweep reports summed volume=22');
assert(bubbles[1].side === 'sell' && bubbles[1].volume === 30, 'Second sell print preserved with volume=30');

// 3. Auto percentile scaling ignores giant outlier spike at upperCutoff=90%
const model = new HeatmapDataModel();
const baseMs = 1700000000000;
model.seedHistory(
  [
    {
      symbol: 'DATABRIDGE:ENQZ26',
      time: Math.floor(baseMs / 1000),
      time_ms: baseMs,
      bids: [
        { price: 26755.0, size: 10 },
        { price: 26754.75, size: 20 },
        { price: 26754.5, size: 30 },
        { price: 26754.25, size: 40 },
        { price: 26754.0, size: 50 },
        { price: 26753.75, size: 60 },
        { price: 26753.5, size: 70 },
        { price: 26753.25, size: 80 },
        { price: 26753.0, size: 90 },
        { price: 26752.75, size: 5000 }, // spoof outlier
      ],
      asks: [{ price: 26756.0, size: 45 }],
    },
  ],
  [],
  [],
  3600
);

const cols = model.getColumns({
  columnStepMs: 500,
  domLevelsCount: 250,
  useCustomTickSize: false,
  customTickSize: 1,
});
assert(cols.length === 1, 'Model generates column snapshot from depth');

const autoBounds = computeDepthScaleBounds(cols, {
  scalingMode: 'auto',
  manualMaxDepthSize: 250,
  lowerCutoffPercent: 10,
  upperCutoffPercent: 90,
});
assert(autoBounds.maxObserved === 5000, 'Reports max observed spoof size');
assert(autoBounds.ceilingSize < 500, `Auto upper cut-off clips spoof outlier cleanly (got ${autoBounds.ceilingSize})`);
assert(autoBounds.floorSize >= 10, `Auto lower cut-off filters smallest orders (got ${autoBounds.floorSize})`);

// 4. Color LUT builds 256 valid rgba stops
const lut = buildHeatmapColorLUT(DEFAULT_HEATMAP_SETTINGS);
assert(lut.length === 256, 'Color LUT contains 256 entries');
assert(lut[0] === 'rgba(0,0,0,0)' && lut[255].startsWith('rgba('), 'LUT entry 0 transparent and 255 valid rgba');

// 5. Re-aggregation on columnStepMs change updates columns cleanly
model.addDepth(
  {
    symbol: 'DATABRIDGE:ENQZ26',
    time: Math.floor((baseMs + 500) / 1000),
    time_ms: baseMs + 500,
    bids: [{ price: 26755.0, size: 18 }],
    asks: [{ price: 26756.0, size: 40 }],
  },
  3600
);
assert(model.getColumns({ ...DEFAULT_HEATMAP_SETTINGS, columnStepMs: 500 }).length === 2, '500ms step keeps two separate columns');
assert(model.getColumns({ ...DEFAULT_HEATMAP_SETTINGS, columnStepMs: 1000 }).length === 1, '1000ms step coalesces into one column');

// 6. Trace ordering & historical BBO regression test (no diagonal backwards lines, no flat BBO over history)
const regModel = new HeatmapDataModel();
const t0 = Date.now() - 120_000;
regModel.seedHistory(
  [
    {
      symbol: 'DATABRIDGE:ENQZ26',
      time: Math.floor((t0 + 60_000) / 1000),
      time_ms: t0 + 60_000,
      bids: [{ price: 26633.0, size: 12 }],
      asks: [{ price: 26634.0, size: 14 }],
    },
  ],
  [
    { time: Math.floor(t0 / 1000), time_nano: t0 * 1_000_000, price: 26655.0, volume: 10, side: 'buy' },
    { time: Math.floor((t0 + 30_000) / 1000), time_nano: (t0 + 30_000) * 1_000_000, price: 26645.0, volume: 8, side: 'sell' },
    { time: Math.floor((t0 + 60_500) / 1000), time_nano: (t0 + 60_500) * 1_000_000, price: 26634.0, volume: 15, side: 'buy' },
  ],
  [],
  3600
);

// Out-of-order live tick from clock skew (-400ms behind latest tick) is clamped forward monotonously
regModel.addTick(
  {
    time: Math.floor((t0 + 60_100) / 1000),
    time_nano: (t0 + 60_100) * 1_000_000,
    price: 26634.5,
    volume: 6,
    side: 'buy',
  },
  3600
);

const priceTraces = regModel.getPriceTracePoints();
const bboTraces = regModel.getBboTracePoints();
let monotonicPrice = true;
for (let i = 1; i < priceTraces.length; i++) {
  if (priceTraces[i].timeMs < priceTraces[i - 1].timeMs) {
    monotonicPrice = false;
    break;
  }
}
let monotonicBbo = true;
for (let i = 1; i < bboTraces.length; i++) {
  if (bboTraces[i].timeMs < bboTraces[i - 1].timeMs) {
    monotonicBbo = false;
    break;
  }
}
assert(monotonicPrice && monotonicBbo, 'Price and BBO traces strictly monotonic ascending (never move backward)');
assert(
  priceTraces[0].price === 26655.0 && bboTraces.length === 1 && bboTraces[0].timeMs === t0 + 60_000,
  'Historical ticks separated cleanly from depth BBO trace without flat future lines'
);
assert(
  bboTraces[0].bid === 26633.0 && bboTraces[0].ask === 26634.0,
  'BBO trace preserves exact Bid/Ask depth spread'
);

console.log(`\nHeatmapDataModel tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
