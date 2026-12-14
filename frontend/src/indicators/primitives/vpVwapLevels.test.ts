declare const process: { exit: (code: number) => never };

import {
  VpVwapLevelsPrimitive,
  DEFAULT_VP_VWAP_LEVELS_OPTIONS,
  VpLocalTimeResolver,
  computeSessionVpVwap,
  parseSessionRangeMinutes,
  isMinuteInsideSession,
  ingestVpVwapSymbolHistory,
  clearVpVwapHistoryCache,
} from './VpVwapLevelsPrimitive.ts';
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

function approx(a: number, b: number, eps = 1e-4): boolean {
  return Math.abs(a - b) <= eps;
}

class MockCanvasContext {
  public fillRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }> = [];
  public strokeRects: Array<{ x: number; y: number; w: number; h: number; strokeStyle: string }> = [];
  public strokedLines: Array<{ x1: number; y1: number; x2: number; y2: number; strokeStyle: string; dash: number[]; lineWidth: number }> = [];
  public fillTexts: Array<{ text: string; x: number; y: number; fillStyle: string; textAlign: string }> = [];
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
  beginPath(): void {
    this.pathStart = null;
    this.pathEnd = null;
  }
  closePath(): void {}
  setLineDash(dash: number[]): void {
    this.curDash = [...dash];
  }
  moveTo(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.pathStart = { x, y };
  }
  lineTo(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.pathEnd = { x, y };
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
        lineWidth: this.lineWidth,
      });
    }
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
      this.invalidCoords++;
    }
    this.fillRects.push({ x, y, w, h, fillStyle: this.fillStyle });
  }
  strokeRect(x: number, y: number, w: number, h: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
      this.invalidCoords++;
    }
    this.strokeRects.push({ x, y, w, h, strokeStyle: this.strokeStyle });
  }
  fillText(text: string, x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) this.invalidCoords++;
    this.fillTexts.push({ text, x, y, fillStyle: this.fillStyle, textAlign: this.textAlign });
  }
  measureText(text: string): TextMetrics {
    return { width: text.length * 6.0 } as TextMetrics;
  }
}

class MockRenderingTarget {
  public readonly ctx = new MockCanvasContext();
  private readonly width: number;
  private readonly height: number;
  constructor(width = 1200, height = 700) {
    this.width = width;
    this.height = height;
  }
  public asTarget(): CanvasRenderingTarget2D {
    const scope = {
      context: this.ctx as unknown as CanvasRenderingContext2D,
      mediaSize: { width: this.width, height: this.height },
      bitmapSize: { width: this.width, height: this.height },
      horizontalPixelRatio: 1,
      verticalPixelRatio: 1,
    };
    return {
      useMediaCoordinateSpace: (cb: (s: typeof scope) => void) => cb(scope),
      useBitmapCoordinateSpace: (cb: (s: typeof scope) => void) => cb(scope),
    } as unknown as CanvasRenderingTarget2D;
  }
}

function createMockAttachedParam(
  candles: readonly Candle[],
  minPrice = 20850,
  maxPrice = 21250,
  height = 700,
  barSpacing = 6
) {
  let reqCount = 0;
  const timeToIndex = new Map<number, number>();
  candles.forEach((c, i) => timeToIndex.set(c.time, i));

  const series = {
    priceToCoordinate: (price: number): number | null => {
      if (!Number.isFinite(price)) return null;
      return ((maxPrice - price) / (maxPrice - minPrice)) * height;
    },
  } as unknown as ISeriesApi<SeriesType, Time>;

  const chart = {
    timeScale: () => ({
      timeToCoordinate: (t: Time): number | null => {
        const idx = timeToIndex.get(Number(t));
        return idx === undefined ? null : 40 + idx * barSpacing;
      },
      logicalToCoordinate: (l: Logical): number | null => {
        const idx = Number(l);
        return Number.isFinite(idx) ? 40 + idx * barSpacing : null;
      },
      getVisibleLogicalRange: () => ({ from: 0, to: Math.max(10, candles.length) }),
    }),
  } as unknown as IChartApiBase<Time>;

  const param: SeriesAttachedParameter<Time, SeriesType> = {
    chart,
    series,
    horzScaleBehavior: {} as SeriesAttachedParameter<Time, SeriesType>['horzScaleBehavior'],
    requestUpdate: () => {
      reqCount++;
    },
  };

  return { param, getRequestCount: () => reqCount };
}

// Build realistic futures 15m dataset with a CME 17:00-18:00 NY daily break gap!
function makeFutures15mCandles(startUtcIso: string, count: number, basePrice = 21000): Candle[] {
  const resolver = new VpLocalTimeResolver('America/New_York');
  const startSec = Math.floor(Date.parse(startUtcIso) / 1000);
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const t = startSec + i * 900;
    const loc = resolver.resolve(t);
    // Skip CME 17:00-17:59 maintenance break just like real futures feeds
    if (loc.minuteOfDay >= 1020 && loc.minuteOfDay < 1080) continue;

    // Create richer volume in RTH vs ETH and bimodal distribution
    const isRth = loc.minuteOfDay >= 570 && loc.minuteOfDay < 960;
    const wave = Math.sin(out.length * 0.22) * 35 + ((out.length % 5) - 2) * 4;
    const open = basePrice + wave;
    const close = open + (out.length % 2 === 0 ? 5 : -4);
    const high = Math.max(open, close) + 8;
    const low = Math.min(open, close) - 8;
    const vol = (isRth ? 1200 : 350) + (Math.abs(wave) < 12 ? 900 : 80);
    out.push({ time: t, open, high, low, close, volume: vol });
  }
  return out;
}

function make1mCandles(startUtcIso: string, count: number, basePrice = 21020): Candle[] {
  const startSec = Math.floor(Date.parse(startUtcIso) / 1000);
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const t = startSec + i * 60;
    const wave = Math.sin(i * 0.15) * 18;
    const open = basePrice + wave;
    const close = open + (i % 2 === 0 ? 2 : -1.5);
    out.push({
      time: t,
      open,
      high: Math.max(open, close) + 3,
      low: Math.min(open, close) - 3,
      close,
      volume: 220 + (i % 9) * 35,
    });
  }
  return out;
}

function runTests(): void {
  console.log('\n--- Running VpVwapLevelsPrimitive Unit & Canvas Tests ---');

  // 1. Defaults & Session helpers
  assert(DEFAULT_VP_VWAP_LEVELS_OPTIONS.htfResolution === '15m', 'Default HTF resolution is 15m');
  assert(DEFAULT_VP_VWAP_LEVELS_OPTIONS.vpRows === 1000, 'Default Profile Histogram Rows is 1000');
  assert(DEFAULT_VP_VWAP_LEVELS_OPTIONS.showPricesInLabels === false, 'Default showPricesInLabels is false (clean label text only)');
  assert(DEFAULT_VP_VWAP_LEVELS_OPTIONS.vwapSessions === 'today_both', "Default VWAP sessions is today_both (Today's ETH & RTH)");
  assert(DEFAULT_VP_VWAP_LEVELS_OPTIONS.ethSession === '18:00 - 17:00', 'Default ETH session is 18:00 - 17:00 NY');
  assert(DEFAULT_VP_VWAP_LEVELS_OPTIONS.rthSession === '09:30 - 16:00', 'Default RTH session is 09:30 - 16:00 NY');
  const [es, ee] = parseSessionRangeMinutes('18:00 - 17:00', 0, 0);
  assert(es === 1080 && ee === 1020, 'Parses overnight ETH 18:00 - 17:00');
  assert(isMinuteInsideSession(1080, es, ee) && isMinuteInsideSession(571, es, ee), '18:00 and 09:31 are inside ETH');
  assert(!isMinuteInsideSession(1035, es, ee), '17:15 maintenance break is outside ETH');

  // 2. Bimodal L1 Volume Profile + HVN/LVN Detection + VWAP formula
  const t0 = Math.floor(Date.parse('2025-02-04T14:30:00Z') / 1000); // 09:30 NY
  const bimodalBars: Candle[] = [
    // Lower HVN cluster around 21010 - 21020
    { time: t0, open: 21010, high: 21020, low: 21006, close: 21016, volume: 4000 },
    { time: t0 + 900, open: 21014, high: 21022, low: 21008, close: 21018, volume: 4500 },
    { time: t0 + 1800, open: 21012, high: 21021, low: 21009, close: 21015, volume: 4200 },
    // Fast impulsive transition creating LVN around 21035 - 21045
    { time: t0 + 2700, open: 21020, high: 21060, low: 21020, close: 21058, volume: 200 },
    // Upper HVN cluster around 21065 - 21075
    { time: t0 + 3600, open: 21064, high: 21076, low: 21062, close: 21072, volume: 3600 },
    { time: t0 + 4500, open: 21070, high: 21078, low: 21064, close: 21068, volume: 3800 },
    { time: t0 + 5400, open: 21066, high: 21074, low: 21063, close: 21071, volume: 3200 },
  ];
  const vpCalc = computeSessionVpVwap(
    bimodalBars,
    {
      vpRows: 40,
      valueAreaPct: 70,
      vwapSource: 'hlc3',
      nodeSensitivity: 'medium',
      maxNodesPerProfile: 2,
      showHvnZones: true,
      showLvnZones: true,
    },
    0.25
  );
  assert(vpCalc !== null, 'computeSessionVpVwap returns valid result on L1 bars');
  if (vpCalc) {
    assert(vpCalc.val <= vpCalc.poc && vpCalc.poc <= vpCalc.vah, `VAL (${vpCalc.val.toFixed(2)}) <= POC (${vpCalc.poc.toFixed(2)}) <= VAH (${vpCalc.vah.toFixed(2)})`);
    assert(vpCalc.vwap > 21020 && vpCalc.vwap < 21065 && vpCalc.sigma > 15, `VWAP=${vpCalc.vwap.toFixed(2)}, sigma=${vpCalc.sigma.toFixed(2)} computed cleanly`);
    assert(vpCalc.hvnZones.length >= 1, `Detected ${vpCalc.hvnZones.length} HVN zone(s)`);
    assert(vpCalc.lvnZones.length >= 1, `Detected ${vpCalc.lvnZones.length} LVN zone(s) in thin transition pocket`);
    const hvnCoversLower = vpCalc.hvnZones.some((z) => z.low <= 21022 && z.high >= 21008);
    const lvnInMiddle = vpCalc.lvnZones.some((z) => z.mid >= 21025 && z.mid <= 21055);
    assert(hvnCoversLower, 'HVN zone captures heavy volume node');
    assert(lvnInMiddle, 'LVN zone captures low volume middle node');
    const anyOverlap = vpCalc.hvnZones.some((hz) => vpCalc.lvnZones.some((lz) => lz.low < hz.high && lz.high > hz.low));
    assert(!anyOverlap, 'HVN and LVN zones do not overlap');
  }

  // 3. 09:31 NY Edge-Case / Glitch Prevention (1st bar, flat tick, zero-volume opening bar)
  const flatZeroBar: Candle[] = [
    { time: t0, open: 21050, high: 21050, low: 21050, close: 21050, volume: 0 },
  ];
  const flatCalc = computeSessionVpVwap(
    flatZeroBar,
    {
      vpRows: 48,
      valueAreaPct: 70,
      vwapSource: 'hlc3',
      nodeSensitivity: 'medium',
      maxNodesPerProfile: 2,
      showHvnZones: true,
      showLvnZones: true,
    },
    0.25
  );
  assert(
    flatCalc !== null &&
      Number.isFinite(flatCalc.poc) &&
      Number.isFinite(flatCalc.vwap) &&
      approx(flatCalc.sigma, 0) &&
      flatCalc.hvnZones.length === 0 &&
      flatCalc.lvnZones.length === 0,
    'Flat / zero-volume opening bar produces finite VWAP & POC with zero NaN and no glitch HVN/LVN boxes'
  );

  // Full primitive test at 09:31 NY (yesterday's RTH + overnight ETH + just 2 bars of 09:30-09:31 1m RTH)
  clearVpVwapHistoryCache();
  const estHistory15m = makeFutures15mCandles('2025-01-14T23:00:00Z', 135, 21000); // spans Jan 14 18:00 NY -> Jan 16 08:45 NY
  // Filter 15m strictly before 2025-01-16 09:30 NY (14:30Z) and add 1m chart candles ending right at 09:31 NY (14:31Z)!
  const rthOpenSec = Math.floor(Date.parse('2025-01-16T14:30:00Z') / 1000);
  const hist15mBeforeOpen = estHistory15m.filter((c) => c.time < rthOpenSec);
  const live1mAt0931 = make1mCandles('2025-01-16T12:30:00Z', 122, 21020); // ends at 14:31Z = 09:31 NY (09:30 & 09:31 live!)
  // Inject a flat zero-vol bar on 09:30 and normal bar on 09:31 to test 09:31 glitch resilience
  live1mAt0931[live1mAt0931.length - 2] = { time: rthOpenSec, open: 21025, high: 21025, low: 21025, close: 21025, volume: 0 };
  live1mAt0931[live1mAt0931.length - 1] = { time: rthOpenSec + 60, open: 21025, high: 21025.25, low: 21025, close: 21025.25, volume: 150 };

  const prim0931 = new VpVwapLevelsPrimitive({
    ...DEFAULT_VP_VWAP_LEVELS_OPTIONS,
    symbol: 'DATABRIDGE:MNQH25',
    resolution: '1m',
    htfResolution: '15m',
    tickSize: 0.25,
    showBand1: true,
    showBand2: true,
  });
  ingestVpVwapSymbolHistory('DATABRIDGE:MNQH25', hist15mBeforeOpen, '15m');
  prim0931.setData(live1mAt0931);

  const profs0931 = prim0931.getProfiles();
  const prevRthProf = profs0931.find((p) => p.key === 'prevRth');
  const todayEthProf = profs0931.find((p) => p.key === 'todayEth');
  const todayRthProf = profs0931.find((p) => p.key === 'todayRth');

  assert(prevRthProf !== undefined && prevRthProf.barCount >= 20, `09:31 NY has Yesterday RTH profile (${prevRthProf?.barCount} bars)`);
  assert(todayEthProf !== undefined && todayEthProf.barCount >= 40, `09:31 NY has Today ETH profile (${todayEthProf?.barCount} bars)`);
  assert(todayRthProf !== undefined && todayRthProf.barCount === 2, `09:31 NY immediately captures 2 live RTH bars (09:30 & 09:31)`);
  assert(
    todayRthProf !== undefined &&
      todayRthProf.sigma === 0 &&
      todayRthProf.band1Upper === null &&
      todayRthProf.hvnZones.length === 0 &&
      todayRthProf.lvnZones.length === 0,
    '09:31 NY with zero-vol 09:30 bar suppresses duplicate sigma=0 bands & premature HVN/LVN flicker while keeping Today RTH POC & VWAP'
  );

  // Canvas render check at 09:31
  const att0931 = createMockAttachedParam(live1mAt0931, 20920, 21100, 700, 6);
  prim0931.attached(att0931.param);
  const views0931 = prim0931.paneViews();
  assert(views0931.length === 2 && views0931[0].zOrder?.() === 'bottom' && views0931[1].zOrder?.() === 'top', 'Pane views ordered bottom zones then top levels');

  const target0931 = new MockRenderingTarget(1200, 700);
  views0931[0].renderer()?.draw(target0931.asTarget());
  views0931[1].renderer()?.draw(target0931.asTarget());
  assert(target0931.ctx.invalidCoords === 0, 'Canvas render at 09:31 NY emitted zero NaN/Infinity coords');
  assert(target0931.ctx.strokedLines.length >= 8, `Rendered horizontal VP & VWAP levels (${target0931.ctx.strokedLines.length})`);
  assert(target0931.ctx.strokeRects.length === 0, 'HVN/LVN rectangles have zero borders (strokeRects=0)');
  assert(
    target0931.ctx.fillRects.length >= 2 && target0931.ctx.fillRects.length <= 8,
    `Rendered ONLY HVN/LVN dark grey rectangles (${target0931.ctx.fillRects.length}) with zero background boxes behind line labels`
  );
  assert(
    target0931.ctx.fillTexts.some((t) => (t.text.includes('HVN') || t.text.includes('LVN')) && t.textAlign === 'right' && t.x > 600),
    'HVN/LVN rectangle text is aligned on the right'
  );
  assert(
    target0931.ctx.fillTexts.some((t) => t.text === 'yRTH POC') &&
      target0931.ctx.fillTexts.some((t) => t.text === 'tETH VWAP') &&
      target0931.ctx.fillTexts.some((t) => t.text === 'tRTH VWAP'),
    'Line labels render clean text without price values or backgrounds'
  );
  const pocLabel = target0931.ctx.fillTexts.find((t) => t.text === 'yRTH POC');
  const pocLine = pocLabel
    ? target0931.ctx.strokedLines.find((l) => Math.abs(l.y1 - pocLabel.y) <= 2)
    : undefined;
  assert(
    pocLabel !== undefined && pocLine !== undefined && pocLine.x2 <= pocLabel.x - 4,
    'Horizontal line stops cleanly before its label text without cutting through letters'
  );

  // Also test high-precision 1000-row HVN/LVN profile computation directly
  const hiResCalc = computeSessionVpVwap(
    estHistory15m,
    {
      vpRows: 1000,
      valueAreaPct: 70,
      vwapSource: 'hlc3',
      nodeSensitivity: 'medium',
      maxNodesPerProfile: 2,
      showHvnZones: true,
      showLvnZones: true,
    },
    0.25
  );
  assert(
    hiResCalc !== null &&
      hiResCalc.val <= hiResCalc.poc &&
      hiResCalc.poc <= hiResCalc.vah &&
      hiResCalc.hvnZones.length >= 1,
    'High-precision vpRows=1000 profile computes POC/VAL/VAH and structural HVN zones cleanly'
  );

  // 4. CME 17:00-18:00 break boundary split check (Yesterday ETH must NOT merge with Today ETH across skipped break!)
  assert(
    todayEthProf !== undefined && prevRthProf !== undefined && todayEthProf.tradingDayKey !== prevRthProf.tradingDayKey,
    `ETH trading day (${todayEthProf?.tradingDayKey}) cleanly separated from Yesterday RTH day (${prevRthProf?.tradingDayKey}) across CME break`
  );

  // 5. Timeframe switch retention & HTF priority when chart = 1h (> 15m target HTF)
  const candles1h: Candle[] = [];
  for (let i = 0; i < hist15mBeforeOpen.length; i += 4) {
    candles1h.push(hist15mBeforeOpen[i]);
  }
  prim0931.updateOptions({ resolution: '1h', htfResolution: '15m' });
  prim0931.setData(candles1h);
  assert(
    prim0931.getAnalysisCandleCount() >= hist15mBeforeOpen.length,
    `On 1h chart, fixed 15m HTF history (${prim0931.getAnalysisCandleCount()} bars) takes priority over coarse 1h bars`
  );

  // 6. Symbol isolation + Percentage bands mode + untilMitigated toggle
  prim0931.updateOptions({
    symbol: 'ALPACA:SPY',
    resolution: '1m',
    bandsMode: 'percentage',
    bandMult1: 0.5,
    untilMitigated: true,
  });
  prim0931.setData(live1mAt0931);
  assert(
    prim0931.getProfiles().every((p) => p.key !== 'prevRth'),
    'Symbol switch clears MNQ history so ALPACA:SPY only builds from SPY candles'
  );
  const spyProf = prim0931.getProfiles().find((p) => p.key === 'todayEth') ?? prim0931.getProfiles()[0];
  assert(
    spyProf !== undefined &&
      spyProf.band1Upper !== null &&
      approx(spyProf.band1Upper, spyProf.vwap * 1.005, 1e-4) &&
      spyProf.levels.some((l) => l.label.includes('+0.5%')),
    'Percentage bands mode computes VWAP * (1 +/- mult/100) and labels % bands accurately'
  );

  // Realtime 09:32 tick update gives Today RTH sigma > 0 and non-null stdev bands
  prim0931.updateOptions({
    symbol: 'DATABRIDGE:MNQH25',
    bandsMode: 'stdev',
    bandMult1: 1.0,
    extendRight: false,
    untilMitigated: false,
  });
  prim0931.setData(live1mAt0931);
  prim0931.updateRealtimeCandle({
    time: rthOpenSec + 120,
    open: 21026,
    high: 21028,
    low: 21025.5,
    close: 21027.75,
    volume: 320,
  });
  const rthAfterTick = prim0931.getProfiles().find((p) => p.key === 'todayRth');
  assert(
    rthAfterTick !== undefined &&
      rthAfterTick.barCount === 3 &&
      rthAfterTick.sigma > 0 &&
      rthAfterTick.band1Upper !== null &&
      rthAfterTick.band1Upper > rthAfterTick.vwap,
    'Realtime 09:32 bar activates Today RTH stdev bands cleanly once 2+ traded bars exist'
  );

  // 7. VWAP Sessions filter: today_both vs today_rth vs today_eth vs all_active
  const hasVwapLevel = (prefix: string) =>
    prim0931
      .getProfiles()
      .some((p) => p.prefix === prefix && p.levels.some((l) => l.kind === 'VWAP' || l.kind === 'BAND'));

  prim0931.updateOptions({ vwapSessions: 'today_both' });
  assert(!hasVwapLevel('yRTH') && hasVwapLevel('tETH') && hasVwapLevel('tRTH'), "vwapSessions='today_both' shows tETH & tRTH VWAP/bands only");

  prim0931.updateOptions({ vwapSessions: 'today_rth' });
  assert(!hasVwapLevel('yRTH') && !hasVwapLevel('tETH') && hasVwapLevel('tRTH'), "vwapSessions='today_rth' shows Today's RTH VWAP/bands only");

  prim0931.updateOptions({ vwapSessions: 'today_eth' });
  assert(!hasVwapLevel('yRTH') && hasVwapLevel('tETH') && !hasVwapLevel('tRTH'), "vwapSessions='today_eth' shows Today's ETH VWAP/bands only");

  prim0931.updateOptions({ vwapSessions: 'all_active' });
  assert(hasVwapLevel('yRTH') && hasVwapLevel('tETH') && hasVwapLevel('tRTH'), "vwapSessions='all_active' shows VWAP/bands for all active profiles");

  clearVpVwapHistoryCache();

  console.log(`\nSummary: ${passedTests}/${totalTests} passed, ${failedTests} failed.`);
  if (failedTests > 0) {
    console.error('Failures:', failures);
    process.exit(1);
  }
}

runTests();
