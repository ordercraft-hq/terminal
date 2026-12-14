declare const process: { exit: (code: number) => never };

import {
  FootprintImbalanceChartPrimitive,
  DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS,
  hasNonZeroAlpha,
  resolveEffectiveStep,
  scanFootprintImbalances,
  type FootprintImbalanceChartOptions,
} from './FootprintImbalanceChartPrimitive.ts';
import type { FootprintBar } from './FootprintPrimitive.ts';
import type { Candle } from '../../transport/client.ts';
import type {
  IChartApiBase,
  ISeriesApi,
  Logical,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type { CanvasRenderingTarget2D } from 'fancy-canvas';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const failures: string[] = [];

function assert(condition: boolean, message: string): void {
  totalTests++;
  if (!condition) {
    failedTests++;
    failures.push(message);
    console.error(`  ❌ FAIL: ${message}`);
  } else {
    passedTests++;
    console.log(`  ✅ PASS: ${message}`);
  }
}

function approx(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) <= eps;
}

class MockCanvasContext {
  public fillRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }> = [];
  public strokeRects: Array<{ x: number; y: number; w: number; h: number; strokeStyle: string }> = [];
  public strokedLines: Array<{ x1: number; y1: number; x2: number; y2: number; strokeStyle: string }> = [];
  public invalidCoords = 0;
  public fillStyle = '';
  public strokeStyle = '';
  public lineWidth = 1;

  private pathStart: { x: number; y: number } | null = null;
  private pathEnd: { x: number; y: number } | null = null;

  save(): void {}
  restore(): void {}
  beginPath(): void {
    this.pathStart = null;
    this.pathEnd = null;
  }
  moveTo(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.pathStart = { x, y };
  }
  lineTo(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.pathEnd = { x, y };
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    if (![x, y, w, h].every(Number.isFinite)) this.invalidCoords++;
    this.fillRects.push({ x, y, w, h, fillStyle: this.fillStyle });
  }
  strokeRect(x: number, y: number, w: number, h: number): void {
    if (![x, y, w, h].every(Number.isFinite)) this.invalidCoords++;
    this.strokeRects.push({ x, y, w, h, strokeStyle: this.strokeStyle });
  }
  stroke(): void {
    if (this.pathStart && this.pathEnd) {
      this.strokedLines.push({
        x1: this.pathStart.x,
        y1: this.pathStart.y,
        x2: this.pathEnd.x,
        y2: this.pathEnd.y,
        strokeStyle: this.strokeStyle,
      });
    }
  }
}

class MockRenderingTarget {
  public readonly ctx = new MockCanvasContext();
  private readonly width: number;
  private readonly height: number;
  constructor(width = 1000, height = 600) {
    this.width = width;
    this.height = height;
  }
  useMediaCoordinateSpace(
    cb: (scope: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => void
  ): void {
    cb({
      context: this.ctx as unknown as CanvasRenderingContext2D,
      mediaSize: { width: this.width, height: this.height },
    });
  }
}

function createMockAttached(candles: Candle[]): SeriesAttachedParameter<Time, SeriesType> {
  const timeToX = new Map<number, number>();
  candles.forEach((c, idx) => timeToX.set(c.time, 100 + idx * 20));

  const mockSeries = {
    priceToCoordinate: (price: number) => 500 - (price - 20000) * 10,
  } as unknown as ISeriesApi<SeriesType, Time>;

  const mockChart = {
    timeScale: () => ({
      timeToCoordinate: (t: Time) => timeToX.get(Number(t)) ?? null,
      logicalToCoordinate: (l: Logical) => 100 + Number(l) * 20,
      getVisibleLogicalRange: () => ({ from: 0, to: candles.length }),
    }),
  } as unknown as IChartApiBase<Time>;

  return {
    chart: mockChart,
    series: mockSeries,
    requestUpdate: () => {},
  } as unknown as SeriesAttachedParameter<Time, SeriesType>;
}

function makeFpBar(
  time: number,
  open: number,
  high: number,
  low: number,
  close: number,
  levels: Array<{ price: number; bid: number; ask: number }>
): { candle: Candle; fp: FootprintBar } {
  const candle: Candle = { time, open, high, low, close, volume: 100 };
  const fp: FootprintBar = {
    time,
    open,
    high,
    low,
    close,
    levels: levels.map((l) => ({
      price: l.price,
      bidVolume: l.bid,
      askVolume: l.ask,
      delta: l.ask - l.bid,
      isImbalanceBuy: false,
      isImbalanceSell: false,
    })),
    pocPrice: close,
    totalVolume: 100,
    delta: 0,
  };
  return { candle, fp };
}

console.log('\n=== FootprintImbalanceChartPrimitive Tests ===');

// 1. Defaults & Helpers
assert(DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.ratio1 === 6.0, 'Default ratio1 === 6.0');
assert(DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.minImbalanceVol === 2, 'Default minImbalanceVol === 2');
assert(DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.minStackCount === 2, 'Default minStackCount === 2');
assert(DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.intersectionMode === 'high_low', 'Default intersectionMode === high_low');
assert(DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.startAlignment === 'adaptive', 'Default startAlignment === adaptive');
assert(!hasNonZeroAlpha('rgba(183, 33, 106, 0.0)'), 'hasNonZeroAlpha returns false for 0 alpha rgba');
assert(!hasNonZeroAlpha('transparent'), 'hasNonZeroAlpha returns false for transparent');
assert(hasNonZeroAlpha('rgba(116, 29, 72, 0.19)'), 'hasNonZeroAlpha returns true for 0.19 alpha rgba');
assert(hasNonZeroAlpha('#3EA3CC'), 'hasNonZeroAlpha returns true for hex');

// 2. resolveEffectiveStep
{
  const b0 = makeFpBar(1000, 20000, 20001, 20000, 20001, [
    { price: 20000.0, bid: 5, ask: 5 },
    { price: 20000.25, bid: 5, ask: 5 },
    { price: 20000.5, bid: 5, ask: 5 },
  ]);
  const fpMap = new Map<number, FootprintBar>([[1000, b0.fp]]);
  assert(approx(resolveEffectiveStep([b0.candle], fpMap, 0, 0.5), 0.25), 'resolveEffectiveStep infers 0.25 from levels');
  assert(approx(resolveEffectiveStep([b0.candle], fpMap, 1.0, 0.25), 1.0), 'resolveEffectiveStep respects explicit step > 0');
}

// 3. Stacked Buy & Sell + Single exclusion + Breakaway Mitigation
{
  const items = [
    // Bar 0: Stacked Buy at 20000.25, 20000.50 (ask/bidBelow >= 6) + single buy at 20001.00
    makeFpBar(1000, 20000, 20001.25, 20000, 20001, [
      { price: 20000.0, bid: 2, ask: 2 },
      { price: 20000.25, bid: 1, ask: 20 },
      { price: 20000.5, bid: 2, ask: 24 },
      { price: 20000.75, bid: 10, ask: 5 },
      { price: 20001.0, bid: 3, ask: 30 },
    ]),
    // Bar 1: Breaks away above 20000.50 (low 20001.0 > 20000.50)
    makeFpBar(1060, 20001.0, 20002.0, 20001.0, 20001.75, []),
    // Bar 2: Stays above
    makeFpBar(1120, 20001.5, 20002.25, 20001.25, 20002.0, []),
    // Bar 3: Mitigates on high/low (low = 20000.50 <= top 20000.50), closes above (20001.25)
    makeFpBar(1180, 20001.5, 20001.75, 20000.5, 20001.25, []),
    // Bar 4: Closes inside zone (close = 20000.35 <= top 20000.50), low > bottom (20000.30 > 20000.25)
    makeFpBar(1240, 20001.0, 20001.25, 20000.3, 20000.35, []),
    // Bar 5: Goes completely through bottom (low = 20000.0 <= 20000.25)
    makeFpBar(1300, 20000.5, 20000.75, 20000.0, 20000.0, []),
  ];
  const candles = items.map((x) => x.candle);
  const fpMap = new Map<number, FootprintBar>(items.map((x) => [x.candle.time, x.fp]));

  const optsHL: FootprintImbalanceChartOptions = {
    ...DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS,
    showSingles: true,
    intersectionMode: 'high_low',
  };
  const resHL = scanFootprintImbalances(candles, fpMap, optsHL);
  assert(resHL.stackedZones.length === 1, 'Detected 1 stacked buy zone');
  const z = resHL.stackedZones[0];
  assert(z.side === 'buy', 'Stacked zone side is buy');
  assert(approx(z.bottomPrice, 20000.25) && approx(z.topPrice, 20000.5), 'Stacked buy zone prices [20000.25, 20000.50]');
  assert(z.hasBrokenAway === true, 'Zone broke away at bar 1');
  assert(z.isMitigated === true && z.mitigatedIdx === 3, 'high_low mode mitigates at bar 3');
  assert(z.lifetimeBars === 3, 'Zone lifetimeBars === 3');
  assert(resHL.singleImbalances.length === 1 && approx(resHL.singleImbalances[0].price, 20001.0), 'Singles exclude stacked prices & keep 20001.00');

  const resClose = scanFootprintImbalances(candles, fpMap, { ...optsHL, intersectionMode: 'close' });
  assert(resClose.stackedZones[0].mitigatedIdx === 4, 'close mode mitigates at bar 4');

  const resThrough = scanFootprintImbalances(candles, fpMap, { ...optsHL, intersectionMode: 'through' });
  assert(resThrough.stackedZones[0].mitigatedIdx === 5, 'through mode mitigates at bar 5');

  const resNone = scanFootprintImbalances(candles, fpMap, { ...optsHL, intersectionMode: 'none' });
  assert(resNone.stackedZones[0].isMitigated === false, 'none mode does not mitigate');
}

// 4. Stacked Sell + SkipZeroValues behavior
{
  const items = [
    // Zero askAbove on 20000.50 (lowest/middle levels), high askAbove on 20000.25
    makeFpBar(2000, 20001, 20001, 20000, 20000, [
      { price: 20000.25, bid: 20, ask: 2 },
      { price: 20000.5, bid: 18, ask: 0 },
      { price: 20000.75, bid: 2, ask: 0 },
    ]),
    makeFpBar(2060, 19999.5, 19999.75, 19999, 19999.25, []),
  ];
  const candles = items.map((x) => x.candle);
  const fpMap = new Map<number, FootprintBar>(items.map((x) => [x.candle.time, x.fp]));

  const rFalse = scanFootprintImbalances(candles, fpMap, {
    ...DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS,
    skipZeroValues: false,
  });
  assert(rFalse.stackedZones.length === 1 && rFalse.stackedZones[0].side === 'sell', 'Stacked sell detected when skipZeroValues=false');

  const rTrue = scanFootprintImbalances(candles, fpMap, {
    ...DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS,
    skipZeroValues: true,
  });
  assert(rTrue.stackedZones.length === 0, 'No stacked sell when skipZeroValues=true breaks zero run');
}

// 5. Canvas rendering & filters
{
  const items = [
    makeFpBar(1000, 20000, 20001, 20000, 20000.8, [
      { price: 20000.0, bid: 1, ask: 2 },
      { price: 20000.25, bid: 1, ask: 18 },
      { price: 20000.5, bid: 1, ask: 18 },
      { price: 20000.75, bid: 10, ask: 2 },
      { price: 20001.0, bid: 2, ask: 65 },
    ]),
    makeFpBar(1060, 20001.25, 20002.0, 20001.25, 20001.5, []),
    makeFpBar(1120, 20001.5, 20002.0, 20001.2, 20001.8, []),
  ];
  const candles = items.map((x) => x.candle);
  const fpMap = new Map<number, FootprintBar>(items.map((x) => [x.candle.time, x.fp]));

  const prim = new FootprintImbalanceChartPrimitive({
    showSingles: true,
    drawZoneBorders: true,
    stackedBuyBorder: 'rgba(62, 163, 204, 0.8)',
  });
  prim.attached(createMockAttached(candles));
  prim.setData(candles, fpMap);

  const target = new MockRenderingTarget();
  prim.render(target as unknown as CanvasRenderingTarget2D);
  assert(target.ctx.fillRects.length === 1, 'Canvas drew 1 stacked fillRect');
  assert(target.ctx.strokeRects.length === 1, 'Canvas drew 1 border strokeRect when enabled & alpha > 0');
  assert(target.ctx.strokedLines.length === 1, 'Canvas drew 1 single imbalance line');
  assert(target.ctx.invalidCoords === 0, 'Canvas produced zero invalid coordinates');

  prim.updateOptions({ visible: false });
  const hiddenTarget = new MockRenderingTarget();
  prim.render(hiddenTarget as unknown as CanvasRenderingTarget2D);
  assert(hiddenTarget.ctx.fillRects.length === 0 && hiddenTarget.ctx.strokedLines.length === 0, 'Hidden primitive draws nothing');
}

console.log(`\nSummary: ${passedTests}/${totalTests} passed, ${failedTests} failed.`);
if (failedTests > 0) {
  console.error('Failures:', failures);
  process.exit(1);
}
