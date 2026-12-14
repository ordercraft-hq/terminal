declare const process: { exit: (code: number) => never };

import {
  BigTradesPrimitive,
  DEFAULT_BIG_TRADES_OPTIONS,
  computeTradeDiameter,
  findBarIndexByTime,
  formatTradeSize,
  normalizeTickRecords,
  passesSizeFilter,
  rebuildBigTrades,
  type BigTradesOptions,
} from './BigTradesPrimitive.ts';
import type { Candle, TickData } from '../../transport/client.ts';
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

function assert(cond: boolean, msg: string): void {
  totalTests++;
  if (cond) {
    passedTests++;
    console.log(`  ✅ PASS: ${msg}`);
  } else {
    failedTests++;
    failures.push(msg);
    console.error(`  ❌ FAIL: ${msg}`);
  }
}

class MockCanvasContext {
  fillStyle: string = '';
  font: string = '';
  globalAlpha: number = 1;
  textAlign: string = 'left';
  textBaseline: string = 'alphabetic';

  arcs: Array<{ x: number; y: number; r: number }> = [];
  fillRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  polygons: Array<Array<{ x: number; y: number }>> = [];
  texts: Array<{ text: string; x: number; y: number; fillStyle: string; font: string; alpha: number }> = [];
  invalidCoords = 0;
  private currentPath: Array<{ x: number; y: number }> = [];

  save(): void {}
  restore(): void {}
  beginPath(): void {
    this.currentPath = [];
  }
  closePath(): void {}
  moveTo(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.currentPath.push({ x, y });
  }
  lineTo(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.currentPath.push({ x, y });
  }
  arc(x: number, y: number, r: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r)) this.invalidCoords++;
    this.arcs.push({ x, y, r });
  }
  fill(): void {
    if (this.currentPath.length >= 3) {
      this.polygons.push(this.currentPath.slice());
      this.currentPath = [];
    }
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    if (![x, y, w, h].every(Number.isFinite)) this.invalidCoords++;
    this.fillRects.push({ x, y, w, h });
  }
  fillText(text: string, x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.texts.push({ text, x, y, fillStyle: this.fillStyle, font: this.font, alpha: this.globalAlpha });
  }
}

class MockRenderingTarget {
  ctx = new MockCanvasContext();
  useMediaCoordinateSpace(cb: (scope: { context: MockCanvasContext; mediaSize: { width: number; height: number } }) => void): void {
    cb({ context: this.ctx, mediaSize: { width: 1200, height: 600 } });
  }
}

function createMockAttached(candles: readonly Candle[]): SeriesAttachedParameter<Time> {
  const timeToX = new Map<number, number>();
  for (let i = 0; i < candles.length; i++) {
    timeToX.set(candles[i].time, 100 + i * 20);
  }
  const chart = {
    timeScale: () => ({
      getVisibleLogicalRange: () => ({ from: -2 as Logical, to: (candles.length + 2) as Logical }),
      timeToCoordinate: (t: Time) => timeToX.get(Number(t)) ?? null,
      logicalToCoordinate: (l: Logical) => 100 + Number(l) * 20,
    }),
  } as unknown as IChartApiBase<Time>;
  const series = {
    priceToCoordinate: (p: number) => 500 - (p - 20000) * 4,
  } as unknown as ISeriesApi<SeriesType, Time>;
  return {
    chart,
    series,
    requestUpdate: () => {},
    horzScaleBehavior: {} as never,
  };
}

console.log('\n=== BigTradesPrimitive Tests ===');

// 1. Default BigTrades Settings
{
  const d = DEFAULT_BIG_TRADES_OPTIONS;
  assert(d.aggregatePeriodEnabled === true, 'Default aggregatePeriodEnabled === true');
  assert(d.aggregatePeriodMs === 10, 'Default aggregatePeriodMs === 10');
  assert(d.aggregateByOrder === false, 'Default aggregateByOrder === false');
  assert(d.outlineChoice === 'circle', 'Default outlineChoice === circle');
  assert(d.maxCircleSize === 20, 'Default maxCircleSize === 20');
  assert(d.minCircleSizeEnabled === true, 'Default minCircleSizeEnabled === true');
  assert(d.minCircleSize === 15, 'Default minCircleSize === 15');
  assert(d.maxSizeLimitEnabled === false, 'Default maxSizeLimitEnabled === false');
  assert(d.maxSizeLimit === 6, 'Default maxSizeLimit === 6');
  assert(d.maxDaysEnabled === true, 'Default maxDaysEnabled === true');
  assert(d.maxDays === 10, 'Default maxDays === 10');
  assert(d.minTradeSize === 25.0, 'Default minTradeSize === 25.0');
  assert(d.askTextColor === '#FFFFFF', 'Default askTextColor === #FFFFFF');
  assert(d.askFillColor === '#4CAF50', 'Default askFillColor === #4CAF50');
  assert(d.askFontFamily === 'Inter' && d.askFontSize === 8, 'Default ask font is Inter 8pt');
  assert(d.bidTextColor === '#FFFFFF', 'Default bidTextColor === #FFFFFF');
  assert(d.bidFillColor === '#8238A6', 'Default bidFillColor === #8238A6');
  assert(d.bidFontFamily === 'Inter' && d.bidFontSize === 8, 'Default bid font is Inter 8pt');
  assert(d.opacityPercent === 100, 'Default opacityPercent === 100');
}

// 2. Formatting & Sizing helpers
{
  assert(formatTradeSize(25) === '25', 'Formats 25 as "25"');
  assert(formatTradeSize(12.345) === '12.35', 'Formats 12.345 as "12.35"');
  assert(formatTradeSize(10000) === '10K', 'Formats 10000 as "10K"');
  assert(formatTradeSize(12550) === '12.6K', 'Formats 12550 as "12.6K"');

  const dMin = computeTradeDiameter(25, DEFAULT_BIG_TRADES_OPTIONS, 100);
  const dMax = computeTradeDiameter(100, DEFAULT_BIG_TRADES_OPTIONS, 100);
  const dMid = computeTradeDiameter(62.5, DEFAULT_BIG_TRADES_OPTIONS, 100);
  assert(Math.abs(dMin - 15) < 0.01, 'Min trade size maps to minCircleSize (15px)');
  assert(Math.abs(dMax - 20) < 0.01, 'Max observed size maps to maxCircleSize (20px)');
  assert(Math.abs(dMid - 17.5) < 0.01, 'Midpoint size interpolates to 17.5px');

  const noMinOpts: BigTradesOptions = { ...DEFAULT_BIG_TRADES_OPTIONS, minCircleSizeEnabled: false, maxCircleSize: 40 };
  const dNoMin = computeTradeDiameter(25, noMinOpts, 100);
  assert(Math.abs(dNoMin - 10) < 0.01, 'Disabled minCircleSize uses 0.25 * maxCircleSize (10px)');
}

// 3. Millisecond Aggregation & Order-ID Aggregation
{
  const baseSec = 1732700000;
  const baseNs = baseSec * 1_000_000_000;
  const candles: Candle[] = [
    { time: baseSec, open: 20010, high: 20015, low: 20005, close: 20012, volume: 200 },
    { time: baseSec + 60, open: 20012, high: 20020, low: 20010, close: 20018, volume: 150 },
  ];

  const ticks: TickData[] = [
    // Two ask prints 8ms apart at same price -> should merge (15 + 15 = 30 >= 25)
    { time: baseSec, time_nano: baseNs + 0, price: 20010.0, volume: 15, side: 'buy', order_id: 'O1' },
    { time: baseSec, time_nano: baseNs + 8_000_000, price: 20010.0, volume: 15, side: 'buy', order_id: 'O2' },
    // 15ms from cluster start (exceeds 10ms) -> new cluster (12 + 12 = 24 < 25 -> filtered out)
    { time: baseSec, time_nano: baseNs + 15_000_000, price: 20010.0, volume: 12, side: 'buy', order_id: 'O3' },
    { time: baseSec, time_nano: baseNs + 19_000_000, price: 20010.0, volume: 12, side: 'buy', order_id: 'O4' },
    // Different orderId across 50ms when aggregateByOrder=true
    { time: baseSec + 60, time_nano: (baseSec + 60) * 1_000_000_000, price: 20014.0, volume: 10, side: 'sell', order_id: 'ORD99' },
    { time: baseSec + 60, time_nano: (baseSec + 60) * 1_000_000_000 + 50_000_000, price: 20013.5, volume: 20, side: 'sell', order_id: 'ORD99' },
  ];

  const raw = normalizeTickRecords(ticks);
  const resTimeOnly = rebuildBigTrades(raw, [], Number.NEGATIVE_INFINITY, candles, DEFAULT_BIG_TRADES_OPTIONS, (baseSec + 120) * 1000);
  assert(resTimeOnly.displayTrades.length === 1, 'Time-only aggregation merges 8ms print (30) and excludes split 24 and cross-price ORD99');
  assert(resTimeOnly.displayTrades[0].size === 30 && resTimeOnly.displayTrades[0].isAsk === true, 'Merged ask size equals 30');

  const resByOrder = rebuildBigTrades(
    raw,
    [],
    Number.NEGATIVE_INFINITY,
    candles,
    { ...DEFAULT_BIG_TRADES_OPTIONS, aggregateByOrder: true },
    (baseSec + 120) * 1000
  );
  assert(resByOrder.displayTrades.length === 2, 'Order-ID aggregation also merges ORD99 (10 + 20 = 30)');
  assert(resByOrder.displayTrades[1].isAsk === false && resByOrder.displayTrades[1].barIdx === 1, 'ORD99 bid print maps to bar index 1');
}

// 4. MaxSizeLimit incremental removal & MaxDays cutoff
{
  const nowSec = 1732700000;
  const candles: Candle[] = [
    { time: nowSec - 12 * 86400, open: 20000, high: 20005, low: 19995, close: 20002, volume: 100 },
    { time: nowSec, open: 20010, high: 20015, low: 20005, close: 20012, volume: 100 },
  ];

  const prim = new BigTradesPrimitive({
    minTradeSize: 20,
    maxSizeLimitEnabled: true,
    maxSizeLimit: 40,
    maxDaysEnabled: true,
    maxDays: 10,
    aggregatePeriodEnabled: true,
    aggregatePeriodMs: 10,
  });
  prim.setData(candles);

  // Older than 10 days -> ignored
  prim.setHistoricalTicks([{ time: nowSec - 12 * 86400, time_nano: (nowSec - 12 * 86400) * 1e9, price: 20001, volume: 30, side: 'buy' }], nowSec * 1000);
  assert(prim.getDisplayTrades().length === 0, 'MaxDays filter excludes 12-day-old ticks');

  // Live tick 1: 25 (passes [20, 40]) -> emitted
  prim.processRealtimeTick({ time: nowSec, time_nano: nowSec * 1e9 + 1_000_000, price: 20012, volume: 25, side: 'buy' }, nowSec * 1000);
  assert(prim.getDisplayTrades().length === 1 && prim.getDisplayTrades()[0].size === 25, 'Live tick 25 emitted immediately');

  // Live tick 2: +10 within 10ms -> size 35 (still passes [20, 40])
  prim.processRealtimeTick({ time: nowSec, time_nano: nowSec * 1e9 + 4_000_000, price: 20012, volume: 10, side: 'buy' }, nowSec * 1000);
  assert(prim.getDisplayTrades().length === 1 && prim.getDisplayTrades()[0].size === 35, 'Aggregated cluster updates emitted print size to 35');

  // Live tick 3: +10 within 10ms -> size 45 (> maxSizeLimit 40) -> removed!
  prim.processRealtimeTick({ time: nowSec, time_nano: nowSec * 1e9 + 7_000_000, price: 20012, volume: 10, side: 'buy' }, nowSec * 1000);
  assert(prim.getDisplayTrades().length === 0, 'Exceeding maxSizeLimit removes previously emitted live cluster');
  assert(passesSizeFilter(35, prim.getOptions()) && !passesSizeFilter(45, prim.getOptions()), 'passesSizeFilter enforces bounds accurately');
}

// 5. Canvas rendering across Circle / Square / Diamond / None + Opacity + Hidden
{
  const baseSec = 1732700000;
  const candles: Candle[] = [
    { time: baseSec, open: 20000, high: 20020, low: 19995, close: 20015, volume: 500 },
  ];
  assert(findBarIndexByTime(candles, baseSec + 10) === 0, 'findBarIndexByTime maps intra-bar timestamp to bar 0');
  assert(findBarIndexByTime(candles, baseSec - 10) === -1, 'findBarIndexByTime returns -1 before first candle');

  const prim = new BigTradesPrimitive({
    minTradeSize: 25,
    outlineChoice: 'circle',
    opacityPercent: 50,
  });
  prim.attached(createMockAttached(candles));
  prim.setData(candles);
  prim.setHistoricalTicks([
    { time: baseSec, time_nano: baseSec * 1e9, price: 20010, volume: 50, side: 'buy' },
    { time: baseSec, time_nano: baseSec * 1e9 + 20_000_000, price: 20005, volume: 30, side: 'sell' },
  ], (baseSec + 10) * 1000);

  const renderer = prim.paneViews()[0].renderer();

  const tCircle = new MockRenderingTarget();
  renderer?.draw(tCircle as unknown as CanvasRenderingTarget2D);
  assert(tCircle.ctx.arcs.length === 2, 'Circle outline draws 2 arcs');
  assert(tCircle.ctx.texts.length === 2 && tCircle.ctx.texts[0].text === '50' && tCircle.ctx.texts[1].text === '30', 'Draws formatted labels 50 and 30');
  assert(tCircle.ctx.texts[0].alpha < 0.55 && tCircle.ctx.texts[0].alpha > 0.45, 'Opacity 50% scales canvas globalAlpha');
  assert(tCircle.ctx.invalidCoords === 0, 'Zero NaN/Infinite coordinates');

  prim.updateOptions({ outlineChoice: 'square' });
  const tSquare = new MockRenderingTarget();
  prim.paneViews()[0].renderer()?.draw(tSquare as unknown as CanvasRenderingTarget2D);
  assert(tSquare.ctx.fillRects.length === 2, 'Square outline draws 2 fillRects');

  prim.updateOptions({ outlineChoice: 'diamond' });
  const tDiamond = new MockRenderingTarget();
  prim.paneViews()[0].renderer()?.draw(tDiamond as unknown as CanvasRenderingTarget2D);
  assert(tDiamond.ctx.polygons.length === 2 && tDiamond.ctx.polygons[0].length === 4, 'Diamond outline draws 2 4-point polygons');

  prim.updateOptions({ outlineChoice: 'none' });
  const tNone = new MockRenderingTarget();
  prim.paneViews()[0].renderer()?.draw(tNone as unknown as CanvasRenderingTarget2D);
  assert(tNone.ctx.arcs.length === 0 && tNone.ctx.fillRects.length === 0 && tNone.ctx.texts.length === 2, 'None outline skips shape and draws text labels only');

  prim.updateOptions({ visible: false });
  const tHidden = new MockRenderingTarget();
  prim.paneViews()[0].renderer()?.draw(tHidden as unknown as CanvasRenderingTarget2D);
  assert(tHidden.ctx.texts.length === 0 && tHidden.ctx.arcs.length === 0, 'Hidden primitive draws nothing');
}

console.log(`\nSummary: ${passedTests}/${totalTests} passed, ${failedTests} failed.`);
if (failedTests > 0) {
  console.error('Failures:', failures);
  process.exit(1);
}
