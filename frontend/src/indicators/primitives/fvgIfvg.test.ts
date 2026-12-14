declare const process: { exit: (code: number) => never };

import {
  FvgIfvgPrimitive,
  DEFAULT_FVG_IFVG_OPTIONS,
  scanFvgIfvgSignals,
} from './FvgIfvgPrimitive.ts';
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
  public strokedLines: Array<{ x1: number; y1: number; x2: number; y2: number; strokeStyle: string; dash: number[] }> = [];
  public fillTexts: Array<{ text: string; x: number; y: number; fillStyle: string; font: string }> = [];
  public invalidCoords = 0;
  public fillStyle = '';
  public strokeStyle = '';
  public lineWidth = 1;
  public font = '';
  public textAlign: CanvasTextAlign = 'left';
  public textBaseline: CanvasTextBaseline = 'alphabetic';

  private curDash: number[] = [];
  private pathStart: { x: number; y: number } | null = null;
  private pathEnd: { x: number; y: number } | null = null;

  save(): void {}
  restore(): void {}
  setLineDash(dash: number[]): void {
    this.curDash = [...dash];
  }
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
  fillText(text: string, x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.fillTexts.push({ text, x, y, fillStyle: this.fillStyle, font: this.font });
  }
  stroke(): void {
    if (this.pathStart && this.pathEnd) {
      this.strokedLines.push({
        x1: this.pathStart.x,
        y1: this.pathStart.y,
        x2: this.pathEnd.x,
        y2: this.pathEnd.y,
        strokeStyle: this.strokeStyle,
        dash: [...this.curDash],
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
  candles.forEach((c, idx) => timeToX.set(c.time, 80 + idx * 24));

  const mockSeries = {
    priceToCoordinate: (price: number) => 500 - (price - 20000) * 5,
  } as unknown as ISeriesApi<SeriesType, Time>;

  const mockChart = {
    timeScale: () => ({
      timeToCoordinate: (t: Time) => timeToX.get(Number(t)) ?? null,
      logicalToCoordinate: (l: Logical) => 80 + Number(l) * 24,
      getVisibleLogicalRange: () => ({ from: 0, to: candles.length }),
    }),
  } as unknown as IChartApiBase<Time>;

  return {
    chart: mockChart,
    series: mockSeries,
    requestUpdate: () => {},
  } as unknown as SeriesAttachedParameter<Time, SeriesType>;
}

function makeCandle(idx: number, open: number, high: number, low: number, close: number): Candle {
  return {
    time: 1700000000 + idx * 60,
    open,
    high,
    low,
    close,
    volume: 100,
  };
}

function makeFootprintBar(
  time: number,
  levels: Array<{ price: number; bidVol: number; askVol: number }>
): FootprintBar {
  const high = levels.reduce((m, l) => Math.max(m, l.price), -Infinity);
  const low = levels.reduce((m, l) => Math.min(m, l.price), Infinity);
  return {
    time,
    open: low,
    high,
    low,
    close: high,
    levels: levels.map((l) => ({
      price: l.price,
      bidVolume: l.bidVol,
      askVolume: l.askVol,
      delta: l.askVol - l.bidVol,
      isPOC: false,
    })),
    pocPrice: low,
    delta: levels.reduce((acc, l) => acc + (l.askVol - l.bidVol), 0),
    totalVolume: levels.reduce((acc, l) => acc + l.askVol + l.bidVol, 0),
  };
}

console.log('=== FVG&IFVG Indicator Test Suite ===');

// Test 1: Default options
console.log('\n[1] Default options');
assert(DEFAULT_FVG_IFVG_OPTIONS.showLastFvgs === 1, 'showLastFvgs defaults to 1');
assert(DEFAULT_FVG_IFVG_OPTIONS.lastFvgInPriceLeg === true, 'lastFvgInPriceLeg defaults to true');
assert(DEFAULT_FVG_IFVG_OPTIONS.orderflowConfluence === false, 'orderflowConfluence defaults to false');
assert(DEFAULT_FVG_IFVG_OPTIONS.showLastSignals === 1, 'showLastSignals defaults to 1');
assert(approx(DEFAULT_FVG_IFVG_OPTIONS.riskAmount, 250), 'riskAmount defaults to 250');
assert(approx(DEFAULT_FVG_IFVG_OPTIONS.pointValue, 2), 'pointValue defaults to 2');

// Test 2: OrderFlow Confluence gated by L2 availability
console.log('\n[2] L2 Data gating for OrderFlow Confluence');
{
  const primNoL2 = new FvgIfvgPrimitive({
    hasL2Data: false,
    orderflowConfluence: true,
  });
  assert(
    primNoL2.getOptions().orderflowConfluence === false,
    'orderflowConfluence forced to false when hasL2Data is false'
  );
  primNoL2.updateOptions({ orderflowConfluence: true });
  assert(
    primNoL2.getOptions().orderflowConfluence === false,
    'updateOptions keeps orderflowConfluence false without L2 data'
  );
  primNoL2.updateOptions({ hasL2Data: true, orderflowConfluence: true });
  assert(
    primNoL2.getOptions().orderflowConfluence === true,
    'orderflowConfluence enabled once hasL2Data is true'
  );
}

// Test 3: Active unmitigated FVGs + Last IFVG in Price Leg + showLastFvgs
console.log('\n[3] Active FVGs & Last FVG in Price Leg filter');
{
  // Two strictly non-overlapping bearish FVGs in the same bearish price leg, neither mitigated
  const candles: Candle[] = [
    makeCandle(0, 20050, 20052, 20045, 20046), // left #1: low = 20045
    makeCandle(1, 20046, 20046, 20036, 20037), // middle #1: low = 20036
    makeCandle(2, 20037, 20038, 20034, 20035), // right #1: high=20038 < 20045 -> Bear FVG #1 [20038, 20045]
    makeCandle(3, 20035, 20040, 20032, 20033), // left #2: high=20040 >= bar1.low(20036), low=20032
    makeCandle(4, 20033, 20036, 20022, 20024), // middle #2: high=20036 >= bar2.low(20034)
    makeCandle(5, 20024, 20026, 20018, 20020), // right #2: high=20026 < bar3.low(20032) -> Bear FVG #2 [20026, 20032]
  ];

  const scanKeepAll = scanFvgIfvgSignals(candles, new Map(), {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    lastFvgInPriceLeg: false,
  });
  assert(scanKeepAll.activeFvgs.length === 2, `lastFvgInPriceLeg=false keeps all active FVGs (got ${scanKeepAll.activeFvgs.length})`);

  const scanLastInLeg = scanFvgIfvgSignals(candles, new Map(), {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    lastFvgInPriceLeg: true,
  });
  assert(scanLastInLeg.activeFvgs.length === 1, `lastFvgInPriceLeg=true collapses same-leg active FVGs to last (got ${scanLastInLeg.activeFvgs.length})`);
  assert(approx(scanLastInLeg.activeFvgs[0].bottom, 20038), 'collapsed active FVG is the first formed (upper) FVG in the leg');

  // Test showLastFvgs slicing on Primitive
  const prim = new FvgIfvgPrimitive({
    lastFvgInPriceLeg: false,
    showLastFvgs: 1,
  });
  prim.setData(candles);
  assert(prim.getActiveFvgs().length === 2, 'primitive stores 2 active FVGs');
  assert(prim.getVisibleActiveFvgs().length === 1, 'showLastFvgs=1 returns only last 1 active FVG');
  prim.updateOptions({ showLastFvgs: 2 });
  assert(prim.getVisibleActiveFvgs().length === 2, 'showLastFvgs=2 returns both active FVGs');
  prim.updateOptions({ showLastFvgs: 0 });
  assert(prim.getVisibleActiveFvgs().length === 0, 'showLastFvgs=0 hides active FVGs');

  // Also verify lastFvgInPriceLeg collapses overlapping same-leg IFVG signals
  const ifvgLegCandles: Candle[] = [
    makeCandle(0, 20050, 20052, 20044, 20045), // low 20044
    makeCandle(1, 20045, 20045, 20036, 20037),
    makeCandle(2, 20037, 20038, 20034, 20035), // Bear FVG #1 [20038, 20044]
    makeCandle(3, 20035, 20040, 20028, 20029), // low 20028
    makeCandle(4, 20029, 20036, 20018, 20019),
    makeCandle(5, 20019, 20022, 20010, 20012), // Bear FVG #2 [20022, 20028]
    makeCandle(6, 20012, 20019, 20004, 20006), // swing pivot bodyLow = 20006 (high >= bar4.low 20018 so no 3rd gap)
    makeCandle(7, 20006, 20030, 20006, 20029), // Bullish IFVG breach #2 (> 20028)
    makeCandle(8, 20029, 20048, 20028, 20046), // Bullish IFVG breach #1 (> 20044) sharing/overlapping leg
  ];
  const sigAll = scanFvgIfvgSignals(ifvgLegCandles, new Map(), {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    lastFvgInPriceLeg: false,
  });
  const sigLeg = scanFvgIfvgSignals(ifvgLegCandles, new Map(), {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    lastFvgInPriceLeg: true,
  });
  assert(sigAll.signals.length === 2, `lastFvgInPriceLeg=false keeps both same-leg IFVGs (got ${sigAll.signals.length})`);
  assert(sigLeg.signals.length === 1, `lastFvgInPriceLeg=true keeps only first-formed FVG IFVG in leg (got ${sigLeg.signals.length})`);
  assert(approx(sigLeg.signals[0].fvgTop, 20044), `leg IFVG uses upper (first-formed) FVG top 20044 (got ${sigLeg.signals[0].fvgTop})`);

  // Contiguous 2-bar drop forming overlapping Bear FVG #1 [26925, 26946] & Bear FVG #2 [26898, 26925]
  const dropCandles: Candle[] = [
    makeCandle(0, 26950, 26952, 26946, 26947), // low = 26946
    makeCandle(1, 26947, 26948, 26925, 26925), // low = 26925
    makeCandle(2, 26925, 26925, 26895, 26898), // high=26925 < 26946 -> Bear FVG #1 [26925, 26946]
    makeCandle(3, 26898, 26898, 26885, 26890), // high=26898 < 26925 -> Bear FVG #2 [26898, 26925]
    makeCandle(4, 26890, 26932, 26888, 26930), // closes > 26925 (breaches lower FVG #2) but below 26946 (upper FVG #1 stays intact)
  ];
  const dropFirstOnly = scanFvgIfvgSignals(dropCandles, new Map(), {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    lastFvgInPriceLeg: true,
  });
  assert(dropFirstOnly.activeFvgs.length === 1, `2-bar bear drop with lastFvgInPriceLeg=true keeps 1 active upper FVG (got ${dropFirstOnly.activeFvgs.length})`);
  assert(
    approx(dropFirstOnly.activeFvgs[0].top, 26946) && approx(dropFirstOnly.activeFvgs[0].bottom, 26925),
    `active FVG spans only upper FVG [26925, 26946], NOT mega-box [26898, 26946] (got [${dropFirstOnly.activeFvgs[0].bottom}, ${dropFirstOnly.activeFvgs[0].top}])`
  );
  assert(
    dropFirstOnly.signals.length === 0,
    'breaching lower FVG #2 alone does not trigger IFVG while upper FVG #1 holds'
  );

  const dropAll = scanFvgIfvgSignals(dropCandles, new Map(), {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    lastFvgInPriceLeg: false,
  });
  assert(
    dropAll.activeFvgs.length === 1 && dropAll.signals.length === 1 &&
    approx(dropAll.activeFvgs[0].bottom, 26925) && approx(dropAll.signals[0].fvgBottom, 26898),
    'lastFvgInPriceLeg=false treats upper [26925,26946] and lower [26898,26925] individually without mega-box stretch'
  );
}

// Test 4: Optional OrderFlow Confluence + Sizing & SL
console.log('\n[4] IFVG signals with optional OrderFlow confluence + Entry/Risk/SL');
{
  const candles: Candle[] = [
    makeCandle(0, 20030, 20032, 20024, 20025), // bar 0: low = 20024
    makeCandle(1, 20025, 20026, 20012, 20013), // bar 1: middle
    makeCandle(2, 20013, 20018, 20006, 20008), // bar 2: high = 20018 < 20024 -> Bear FVG [20018, 20024]
    makeCandle(3, 20008, 20010, 20002, 20006), // bar 3: body low min(20008, 20006) = 20006
    makeCandle(4, 20006, 20030, 20005, 20026), // bar 4: close = 20026 > 20024 -> Bullish IFVG breach!
  ];

  const noOf = scanFvgIfvgSignals(candles, new Map(), {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    orderflowConfluence: false,
  });
  assert(noOf.signals.length === 1, 'orderflowConfluence=false triggers IFVG without footprint data');
  assert(noOf.signals[0].isBull === true, 'signal is Bullish IFVG');
  // risk = |20026 - 20006| = 20 pts; 20 * $2 = $40/contract; $250 / $40 = 6 contracts
  assert(noOf.signals[0].contractSize === 6, `contractSize = 6 (got ${noOf.signals[0].contractSize})`);
  assert(approx(noOf.signals[0].pivotPrice, 20006), `SL pivotPrice = 20006 (got ${noOf.signals[0].pivotPrice})`);

  const withOfMissing = scanFvgIfvgSignals(candles, new Map(), {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    hasL2Data: true,
    orderflowConfluence: true,
    priceStep: 0.25,
  });
  assert(withOfMissing.signals.length === 0, 'orderflowConfluence=true + hasL2Data=true blocks signal without footprint imbalances');

  // Bar 3 sell imbalance (bid 24 vs ask 2 above) and bar 4 buy imbalance (ask 28 vs bid 2 below)
  const fpMap = new Map<number, FootprintBar>();
  fpMap.set(
    candles[3].time,
    makeFootprintBar(candles[3].time, [
      { price: 20006.0, bidVol: 24, askVol: 3 },
      { price: 20006.25, bidVol: 4, askVol: 2 },
    ])
  );
  fpMap.set(
    candles[4].time,
    makeFootprintBar(candles[4].time, [
      { price: 20010.0, bidVol: 2, askVol: 5 },
      { price: 20010.25, bidVol: 3, askVol: 28 },
    ])
  );
  const withOfPresent = scanFvgIfvgSignals(candles, fpMap, {
    ...DEFAULT_FVG_IFVG_OPTIONS,
    hasL2Data: true,
    orderflowConfluence: true,
    priceStep: 0.25,
  });
  assert(withOfPresent.signals.length === 1, 'orderflowConfluence=true + hasL2Data=true fires with Buy + Sell diagonal imbalances');
  assert(withOfPresent.signals[0].buyImbalanceCount >= 1 && withOfPresent.signals[0].sellImbalanceCount >= 1, 'dual buy + sell imbalance counts recorded');
}

// Test 5: Real-time intrabar candle updates trigger immediate transition from Active FVG -> IFVG
console.log('\n[5] Real-time intrabar evaluation (no bar-end delay)');
{
  const initialCandles: Candle[] = [
    makeCandle(0, 20030, 20032, 20024, 20025),
    makeCandle(1, 20025, 20026, 20012, 20013),
    makeCandle(2, 20013, 20018, 20006, 20008), // Bear FVG [20018, 20024]
    makeCandle(3, 20008, 20010, 20002, 20006),
    makeCandle(4, 20006, 20020, 20005, 20019), // forming live candle still BELOW top=20024
  ];

  const prim = new FvgIfvgPrimitive({
    orderflowConfluence: false,
  });
  prim.setData(initialCandles);

  assert(prim.getActiveFvgs().length === 1, 'before intrabar breach: 1 active Bear FVG');
  assert(prim.getSignals().length === 0, 'before intrabar breach: 0 IFVG signals');

  // Same timestamp as bar 4 (intrabar tick update!), close crosses 20024 -> 20027
  prim.updateRealtimeCandle(makeCandle(4, 20006, 20028, 20005, 20027));
  assert(prim.getActiveFvgs().length === 0, 'on intrabar close > top: active FVG immediately cleared');
  assert(prim.getSignals().length === 1, 'on intrabar close > top: Bullish IFVG fires immediately in real time');
  assert(prim.getSignals()[0].breachPrice === 20027, 'signal uses live intrabar close price');

  // Simulate intrabar pullback back below top before bar closes (still same bar 4)
  prim.updateRealtimeCandle(makeCandle(4, 20006, 20028, 20005, 20020));
  assert(prim.getSignals().length === 0, 'real-time state stays true to live bar close when price pulls back intrabar');
  assert(prim.getActiveFvgs().length === 1, 'active FVG restored if live close pulls back inside gap before close');
}

// Test 6: Canvas rendering (Active FVG + IFVG + Entry + SL + zero NaN)
console.log('\n[6] Canvas rendering');
{
  const candles: Candle[] = [
    // First FVG stays unmitigated (Bearish FVG #1 [20070, 20078])
    makeCandle(0, 20085, 20088, 20078, 20080),
    makeCandle(1, 20080, 20081, 20072, 20073),
    makeCandle(2, 20073, 20070, 20060, 20062),
    // Connecting transition bar prevents bars 1-2-3 / 2-3-4 from merging with lower FVG
    makeCandle(3, 20062, 20075, 20024, 20030),
    // Lower structure creates Bear FVG [20018, 20024] that inverts to Bull IFVG
    makeCandle(4, 20030, 20062, 20024, 20025),
    makeCandle(5, 20025, 20026, 20012, 20013),
    makeCandle(6, 20013, 20018, 20006, 20008),
    makeCandle(7, 20008, 20010, 20002, 20006),
    makeCandle(8, 20006, 20030, 20005, 20026),
  ];

  const prim = new FvgIfvgPrimitive({
    orderflowConfluence: false,
    lastFvgInPriceLeg: false,
    showLastFvgs: 1,
    showLastSignals: 1,
  });
  prim.attached(createMockAttached(candles));
  prim.setData(candles);

  const zTarget = new MockRenderingTarget(1200, 600);
  prim.renderZones(zTarget as unknown as CanvasRenderingTarget2D);
  assert(zTarget.ctx.invalidCoords === 0, 'zone renderer produces zero invalid coords');
  assert(zTarget.ctx.fillRects.length === 2, `renders 1 active FVG rect + 1 IFVG grey rect (got ${zTarget.ctx.fillRects.length})`);
  assert(
    zTarget.ctx.fillRects[0].fillStyle === DEFAULT_FVG_IFVG_OPTIONS.bearFvgFillColor,
    'active Bear FVG drawn with bear fill color'
  );
  assert(
    zTarget.ctx.fillRects[1].fillStyle === DEFAULT_FVG_IFVG_OPTIONS.ifvgFillColor,
    'inverted FVG drawn with grey ifvgFillColor'
  );

  const oTarget = new MockRenderingTarget(1200, 600);
  prim.renderSignalOverlays(oTarget as unknown as CanvasRenderingTarget2D);
  assert(oTarget.ctx.invalidCoords === 0, 'overlay renderer produces zero invalid coords');
  assert(oTarget.ctx.strokedLines.length >= 2, 'renders Entry/SL lines');
  assert(oTarget.ctx.fillTexts.some((t) => t.text.startsWith('+')), 'renders +contracts size text');
  assert(oTarget.ctx.fillTexts.some((t) => t.text === 'SL'), 'renders SL label text');
}

console.log(`\nSummary: ${passedTests}/${totalTests} passed, ${failedTests} failed.`);
if (failedTests > 0) {
  console.error('Failures:', failures);
  process.exit(1);
}
