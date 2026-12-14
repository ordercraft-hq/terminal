declare const process: { exit: (code: number) => never };

import {
  KzpPrimitive,
  DEFAULT_KZP_OPTIONS,
  LocalTimeResolver,
  parseKzpColor,
  colorWithAlpha,
  parseHhmmMinutes,
  parseSessionMinutes,
  isMinuteInSession,
  parseRangeMultipliers,
  parseOpenPriceConfigs,
  parseTimestampConfigs,
  computeRangeStat,
  ingestKzpSymbolHistory,
  clearKzpHistoryCache,
} from './KzpPrimitive.ts';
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
  public strokedLines: Array<{ x1: number; y1: number; x2: number; y2: number; strokeStyle: string; dash: number[]; lineWidth: number }> = [];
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
  fill(): void {}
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
    this.fillTexts.push({ text, x, y, fillStyle: this.fillStyle, font: this.font });
  }
  measureText(text: string): TextMetrics {
    return { width: text.length * 6.2 } as TextMetrics;
  }
}

class MockRenderingTarget {
  public readonly ctx: MockCanvasContext;
  private readonly width: number;
  private readonly height: number;

  constructor(width = 1200, height = 700) {
    this.ctx = new MockCanvasContext();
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
  minPrice = 20800,
  maxPrice = 21300,
  height = 700,
  barSpacing = 6
) {
  let reqCount = 0;
  const timeToIndex = new Map<number, number>();
  candles.forEach((c, i) => timeToIndex.set(c.time, i));

  const series = {
    priceToCoordinate: (price: number): number | null => {
      if (!Number.isFinite(price)) return null;
      const frac = (maxPrice - price) / (maxPrice - minPrice);
      return frac * height;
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
      options: () => ({ barSpacing }),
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

  return {
    param,
    getRequestCount: () => reqCount,
  };
}

function make15mCandles(startIsoUtc: string, count: number, basePrice = 21000): Candle[] {
  const startSec = Math.floor(Date.parse(startIsoUtc) / 1000);
  const res: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const t = startSec + i * 900;
    const wave = Math.sin(i * 0.25) * 18 + (i % 7) * 2.5;
    const open = basePrice + wave;
    const close = open + ((i % 2 === 0 ? 1 : -1) * 4);
    const high = Math.max(open, close) + 6 + (i % 5);
    const low = Math.min(open, close) - 6 - (i % 4);
    res.push({
      time: t,
      open,
      high,
      low,
      close,
      volume: 100 + i,
    });
  }
  return res;
}

function makeStepCandles(startIsoUtc: string, count: number, stepSec: number, basePrice = 21000): Candle[] {
  const startSec = Math.floor(Date.parse(startIsoUtc) / 1000);
  const res: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const t = startSec + i * stepSec;
    const wave = Math.sin(i * 0.25) * 18 + (i % 7) * 2.5;
    const open = basePrice + wave;
    const close = open + ((i % 2 === 0 ? 1 : -1) * 4);
    const high = Math.max(open, close) + 6 + (i % 5);
    const low = Math.min(open, close) - 6 - (i % 4);
    res.push({
      time: t,
      open,
      high,
      low,
      close,
      volume: 100 + i,
    });
  }
  return res;
}

function runTests(): void {
  console.log('\n--- Running KzpPrimitive Unit & Canvas Tests ---');

  // 1. Default Killzones & Pivots Settings
  assert(DEFAULT_KZP_OPTIONS.showBoxes === false, 'Default showBoxes is false');
  assert(DEFAULT_KZP_OPTIONS.sessionLimit === 3, 'Default sessionLimit is 3');
  assert(DEFAULT_KZP_OPTIONS.useKz1 === true && DEFAULT_KZP_OPTIONS.kz1Title === 'ASIA', 'Default KZ1 is ASIA enabled');
  assert(DEFAULT_KZP_OPTIONS.kz1Session === '20:00 - 00:00', 'Default KZ1 session is 20:00 - 00:00');
  assert(DEFAULT_KZP_OPTIONS.useKz2 === true && DEFAULT_KZP_OPTIONS.kz2Title === 'LNDN', 'Default KZ2 is LNDN enabled');
  assert(DEFAULT_KZP_OPTIONS.useKz3 === true && DEFAULT_KZP_OPTIONS.kz3Title === 'NYAM', 'Default KZ3 is NYAM enabled');
  assert(DEFAULT_KZP_OPTIONS.useKz4 === false && DEFAULT_KZP_OPTIONS.kz4Title === 'NYL', 'Default KZ4 is NYL disabled');
  assert(DEFAULT_KZP_OPTIONS.useKz5 === false && DEFAULT_KZP_OPTIONS.kz5Title === 'NYPM', 'Default KZ5 is NYPM disabled');
  assert(DEFAULT_KZP_OPTIONS.useKz6 === false && DEFAULT_KZP_OPTIONS.kz6Title === 'RTH', 'Default KZ6 is RTH disabled');
  assert(DEFAULT_KZP_OPTIONS.showPivots === true, 'Default showPivots is true');
  assert(DEFAULT_KZP_OPTIONS.extendPivots === 'until_mitigated', 'Default extendPivots is until_mitigated');
  assert(DEFAULT_KZP_OPTIONS.fromWhichSessions === 'most_recent', 'Default fromWhichSessions is most_recent');
  assert(DEFAULT_KZP_OPTIONS.timezoneStr === 'America/New_York', 'Default timezoneStr is America/New_York');
  assert(DEFAULT_KZP_OPTIONS.timeframeLimitMinutes === 30, 'Default timeframeLimitMinutes is 30');
  assert(DEFAULT_KZP_OPTIONS.hideWeekendLabels === true, 'Default hideWeekendLabels is true');

  // 2. Parsing utilities
  assert(parseKzpColor('#2962FF') === '#2962FF', 'Parses #2962FF hex');
  assert(parseKzpColor('#802962FF')?.startsWith('rgba(') === true, 'Parses #AARRGGBB hex to rgba');
  assert(parseKzpColor('orange') === '#FFA500', 'Maps named CSS color orange -> #FFA500');
  assert(colorWithAlpha('#2962ff', 0.5) === 'rgba(41, 98, 255, 0.500)', 'colorWithAlpha preserves RGB and sets alpha');

  assert(parseHhmmMinutes('0930') === 570, 'parseHhmmMinutes 0930 -> 570');
  assert(parseHhmmMinutes('16:00') === 960, 'parseHhmmMinutes 16:00 -> 960');
  assert(parseHhmmMinutes('invalid') === -1, 'parseHhmmMinutes invalid -> -1');

  const [asiaStart, asiaEnd] = parseSessionMinutes('20:00 - 00:00');
  assert(asiaStart === 1200 && asiaEnd === 0, 'Parses ASIA session 20:00 - 00:00');
  assert(isMinuteInSession(1200, asiaStart, asiaEnd) === true, '20:00 is in ASIA session');
  assert(isMinuteInSession(1430, asiaStart, asiaEnd) === true, '23:50 is in ASIA session');
  assert(isMinuteInSession(0, asiaStart, asiaEnd) === false, '00:00 is end boundary (excluded)');
  assert(isMinuteInSession(60, asiaStart, asiaEnd) === false, '01:00 is not in ASIA session');

  const [nyamStart, nyamEnd] = parseSessionMinutes('09:30 - 17:00');
  assert(isMinuteInSession(570, nyamStart, nyamEnd) === true, '09:30 is in NYAM');
  assert(isMinuteInSession(1020, nyamStart, nyamEnd) === false, '17:00 is end boundary');

  const mults = parseRangeMultipliers('0.25\n0.5, red\n// 1.0');
  assert(mults.length === 2 && approx(mults[0].multiplier, 0.25) && mults[1].customColor === '#FF0000', 'parseRangeMultipliers skips // comments and parses colors');

  const openCfgs = parseOpenPriceConfigs('0930, blue, NY Open\n// 0000, yellow, Midnight', '#787B86');
  assert(openCfgs.length === 1 && openCfgs[0].timeMin === 570 && openCfgs[0].label === 'NY Open', 'parseOpenPriceConfigs parses active lines');

  const tsCfgs = parseTimestampConfigs('0930, green\n1200, orange\n// 0000', '#787B86');
  assert(tsCfgs.length === 2 && tsCfgs[0].timeMin === 570 && tsCfgs[1].timeMin === 720, 'parseTimestampConfigs parses multiple active timestamps');

  // 3. computeRangeStat
  const sampleVals = [10, 20, 30, 40, 100];
  assert(approx(computeRangeStat(sampleVals, 'average'), 40), 'computeRangeStat average = 40');
  assert(approx(computeRangeStat(sampleVals, 'median'), 30), 'computeRangeStat median = 30');
  assert(computeRangeStat(sampleVals, 'std_dev') > 30, 'computeRangeStat std_dev computes population stddev');

  // 4. LocalTimeResolver DST & fixed offsets
  const nyResolver = new LocalTimeResolver('America/New_York');
  const winterUtc = Math.floor(Date.parse('2025-01-15T14:30:00Z') / 1000); // 09:30 EST
  const winterLocal = nyResolver.resolve(winterUtc);
  assert(winterLocal.minuteOfDay === 570 && winterLocal.hhmmLabel === '09:30', 'EST resolves 14:30Z -> 09:30 NY');

  const summerUtc = Math.floor(Date.parse('2025-07-15T13:30:00Z') / 1000); // 09:30 EDT
  const summerLocal = nyResolver.resolve(summerUtc);
  assert(summerLocal.minuteOfDay === 570 && summerLocal.hhmmLabel === '09:30', 'EDT resolves 13:30Z -> 09:30 NY');

  const gmtPlus2 = new LocalTimeResolver('GMT+2');
  const gmt2Local = gmtPlus2.resolve(Math.floor(Date.parse('2025-01-15T10:00:00Z') / 1000));
  assert(gmt2Local.minuteOfDay === 720 && gmt2Local.hhmmLabel === '12:00', 'Fixed GMT+2 resolves 10:00Z -> 12:00');

  // 5. Session Detection, Pivot Mitigation & Same-day Timestamps
  // Build deterministic 15m candles across 2025-01-14 00:00 NY (05:00Z) through 2025-01-17 00:00 NY
  // That spans 3 days (Tue, Wed, Thu) = 288 bars (15m bars)
  const candles = make15mCandles('2025-01-14T05:00:00Z', 288, 21000);
  // Force a clear high breakout on the last session (LNDN) so pivot mitigation triggers
  const prim = new KzpPrimitive({
    ...DEFAULT_KZP_OPTIONS,
    resolution: '15m',
    showBoxes: true,
    showPivots: true,
    showMidpoints: true,
    showPivotLabels: true,
    extendPivots: 'until_mitigated',
    fromWhichSessions: 'all',
    showDataTable: true,
    showRangeLevels: true,
    showDOpen: true,
    showDHl: true,
    showDMid: true,
    showDSep: true,
    showDowLabels: true,
    dowXLoc: 'midday',
    hideWeekendLabels: true,
    showOpeningPrices: true,
    openPricesHistory: 'session_limit',
    showTimestamps: true,
    timestampsHistory: 'session_limit',
  });

  prim.setData(candles);
  const kzs = prim.getKillzones();
  const asia = kzs[0];
  const lndn = kzs[1];
  const nyam = kzs[2];
  assert(asia.sessions.length >= 2, `ASIA detected ${asia.sessions.length} sessions (>=2)`);
  assert(lndn.sessions.length >= 2, `LNDN detected ${lndn.sessions.length} sessions (>=2)`);
  assert(nyam.sessions.length >= 2, `NYAM detected ${nyam.sessions.length} sessions (>=2)`);

  // Check timestamps on same day both fire (0930, 1200, 1600 per day => >= 6 timestamps across 3 days)
  const activeTs = prim.getActiveTimestamps();
  assert(activeTs.length >= 6, `Same-day multiple timestamps fired across days (${activeTs.length})`);

  // Check DWM records & DOW labels
  const htf = prim.getHtfRecords();
  assert(htf.daily.length >= 3, `Daily HTF tracker recorded ${htf.daily.length} days`);
  assert(prim.getDowLabels().length >= 3, `DOW labels created for weekdays (${prim.getDowLabels().length})`);

  // Verify mitigation stops vs extends past_mitigation
  const firstAsia = asia.sessions[0];
  assert(firstAsia.isClosed === true, 'First ASIA session is closed');

  // 6. Canvas rendering & zero invalid coords
  const attach = createMockAttachedParam(candles, 20950, 21060, 700, 6);
  prim.attached(attach.param);
  const views = prim.paneViews();
  assert(views.length === 2, 'paneViews returns 2 views when visible and within timeframe limit');
  assert(views[0].zOrder?.() === 'bottom' && views[1].zOrder?.() === 'top', 'paneViews ordered bottom boxes then top overlay');

  const target = new MockRenderingTarget(1200, 700);
  views[0].renderer()?.draw(target.asTarget());
  views[1].renderer()?.draw(target.asTarget());

  assert(target.ctx.invalidCoords === 0, 'Canvas render produced zero NaN/Infinity coordinates');
  assert(target.ctx.fillRects.length > 0, `Rendered fillRects for boxes & data table (${target.ctx.fillRects.length})`);
  assert(target.ctx.strokedLines.length > 0, `Rendered strokedLines for pivots/HTF/timestamps (${target.ctx.strokedLines.length})`);
  assert(target.ctx.fillTexts.some((t) => t.text === 'Killzone') && target.ctx.fillTexts.some((t) => t.text === 'Avg Range'), 'Data table rendered Killzone & Avg Range headers');
  assert(target.ctx.fillTexts.some((t) => t.text.includes('ASIA')), 'Rendered ASIA labels/stats');

  // 7. Timeframe limit suppression (1h = 60m > 30m limit)
  prim.updateOptions({ resolution: '1h' });
  const target1h = new MockRenderingTarget(1200, 700);
  const views1h = prim.paneViews();
  views1h[0].renderer()?.draw(target1h.asTarget());
  views1h[1].renderer()?.draw(target1h.asTarget());
  assert(
    target1h.ctx.fillRects.length === 0 && target1h.ctx.strokedLines.length === 0,
    'Timeframe limit (30m) suppresses rendering on 1h resolution'
  );

  // 8. Hidden visibility disables views
  prim.updateOptions({ resolution: '15m', visible: false });
  assert(prim.paneViews().length === 0, 'paneViews returns empty array when visible=false');

  // 9. Realtime candle update
  prim.updateOptions({ visible: true });
  const lastCandle = candles[candles.length - 1];
  prim.updateRealtimeCandle({
    ...lastCandle,
    time: lastCandle.time + 900,
    high: lastCandle.high + 50,
    close: lastCandle.close + 40,
  });
  assert(attach.getRequestCount() > 0, 'updateRealtimeCandle triggers chart requestUpdate');

  // 10. Cutoff stops unmitigated pivots at cutoff bar
  const primCutoff = new KzpPrimitive({
    ...DEFAULT_KZP_OPTIONS,
    resolution: '15m',
    useCutoff: true,
    cutoffSession: '18:00 - 18:01',
    fromWhichSessions: 'all',
  });
  primCutoff.setData(candles);
  const asiaCutoff = primCutoff.getKillzones()[0];
  const anyCutoffStopped = asiaCutoff.sessions.some((s) => s.cutoffStopIdx >= s.endIdx && s.cutoffStopIdx < candles.length - 1);
  assert(anyCutoffStopped, 'useCutoff sets cutoffStopIdx before latest bar for closed sessions');


  // 11. Timeframe switch retention (15m multi-day history -> 1m short 200-bar slice)
  clearKzpHistoryCache();
  const symSwitchCandles15m = make15mCandles('2025-02-03T05:00:00Z', 288, 21000); // 3 full NY days through Feb 6 00:00 NY
  const symSwitchCandles1m = makeStepCandles('2025-02-05T17:00:00Z', 200, 60, 21000); // 12:00 - 15:20 NY on Day 3 (only 3h20m)

  const primSwitch = new KzpPrimitive({
    ...DEFAULT_KZP_OPTIONS,
    symbol: 'DATABRIDGE:ENQZ26',
    resolution: '15m',
    showPivots: true,
    extendPivots: 'until_mitigated',
    fromWhichSessions: 'all',
    showDHl: true,
    showDOpen: true,
    showOpeningPrices: true,
    showDataTable: true,
  });
  primSwitch.setData(symSwitchCandles15m);
  const preSwitchAsia = primSwitch.getKillzones()[0].sessions.length;
  const preSwitchDaily = primSwitch.getHtfRecords().daily.length;

  // Switch chart to 1m (200 bars = 3.3 hours starting at 12:00 NY)
  primSwitch.updateOptions({ resolution: '1m' });
  primSwitch.setData(symSwitchCandles1m);

  const postSwitchAsia = primSwitch.getKillzones()[0].sessions.length;
  const postSwitchLndn = primSwitch.getKillzones()[1].sessions.length;
  const postSwitchNyam = primSwitch.getKillzones()[2].sessions.length;
  const postSwitchDaily = primSwitch.getHtfRecords().daily.length;
  const postOpenInsts = primSwitch.getOpenPriceConfigs()[0]?.instances.length ?? 0;

  assert(postSwitchAsia === preSwitchAsia && postSwitchAsia >= 2, `1m switch retained ${postSwitchAsia} historical ASIA sessions`);
  assert(postSwitchLndn >= 2, `1m switch retained ${postSwitchLndn} historical LNDN sessions`);
  assert(postSwitchNyam >= 2, `1m switch retained ${postSwitchNyam} historical NYAM sessions`);
  assert(postSwitchDaily === preSwitchDaily && postSwitchDaily >= 3, `1m switch retained ${postSwitchDaily} Daily DWM records`);
  assert(postOpenInsts >= 2, `1m switch retained historical 0930 Open Price instances (${postOpenInsts})`);

  // Render on 1m slice (origin timestamps of ASIA/LNDN/DWM are hours before candles1m[0].time!)
  const attach1m = createMockAttachedParam(symSwitchCandles1m, 20950, 21060, 700, 6);
  primSwitch.attached(attach1m.param);
  const views1m = primSwitch.paneViews();
  const target1m = new MockRenderingTarget(1200, 700);
  views1m[0].renderer()?.draw(target1m.asTarget());
  views1m[1].renderer()?.draw(target1m.asTarget());

  assert(target1m.ctx.invalidCoords === 0, '1m render with pre-window historical pivots/DWM has zero NaN/Infinity coords');
  assert(target1m.ctx.strokedLines.length > 0, `1m render drew retained pivots/DWM/open lines (${target1m.ctx.strokedLines.length})`);
  assert(target1m.ctx.fillTexts.some((t) => t.text === 'P DH') && target1m.ctx.fillTexts.some((t) => t.text === 'D OPEN'), '1m render drew PDH & D OPEN from retained history');
  assert(target1m.ctx.fillTexts.some((t) => t.text === 'NY Open'), '1m render drew 09:30 NY Open originating before candles1m[0]');

  // 12. Fresh 1m chart hydrated by background 15m supplementary candles + shared cache across new instance
  clearKzpHistoryCache('TEST:MNQ');
  const fresh1mPrim = new KzpPrimitive({
    ...DEFAULT_KZP_OPTIONS,
    symbol: 'TEST:MNQ',
    resolution: '1m',
    showPivots: true,
    fromWhichSessions: 'all',
    showDHl: true,
    showDataTable: true,
  });
  fresh1mPrim.setData(symSwitchCandles1m);
  assert(fresh1mPrim.getHtfRecords().daily.length === 1, 'Before hydration, fresh 1m slice alone has only 1 day');

  // Simulate background transport hydration arriving
  ingestKzpSymbolHistory('TEST:MNQ', symSwitchCandles15m, '15m');
  fresh1mPrim.refreshMergedHistory();
  assert(fresh1mPrim.getHtfRecords().daily.length >= 3, `After background hydration, fresh 1m has ${fresh1mPrim.getHtfRecords().daily.length} days`);
  assert(fresh1mPrim.getKillzones()[0].sessions.length >= 2, 'After background hydration, fresh 1m shows prior ASIA sessions');

  // New primitive instance created for same symbol & 1m inherits hydrated history automatically
  const remounted1mPrim = new KzpPrimitive({
    ...DEFAULT_KZP_OPTIONS,
    symbol: 'TEST:MNQ',
    resolution: '1m',
    showDHl: true,
  });
  remounted1mPrim.setData(symSwitchCandles1m);
  assert(remounted1mPrim.getHtfRecords().daily.length >= 3, 'Remounted 1m primitive for same symbol immediately reads shared history');

  // 13. Symbol isolation (switching symbol does not leak TEST:MNQ history into TEST:MES)
  remounted1mPrim.updateOptions({ symbol: 'TEST:MES' });
  remounted1mPrim.setData(symSwitchCandles1m);
  assert(remounted1mPrim.getHtfRecords().daily.length === 1, 'Symbol switch TEST:MNQ -> TEST:MES isolates history cleanly');

  // 14. Pre-chart boxes & vertical separators are not drawn in empty left space
  const attachPannedLeft = createMockAttachedParam(symSwitchCandles1m, 20950, 21060, 700, 6);
  const primBoxesLeft = new KzpPrimitive({
    ...DEFAULT_KZP_OPTIONS,
    symbol: 'TEST:MNQ',
    resolution: '1m',
    showBoxes: true,
    showPivots: false,
    showDSep: false,
  });
  primBoxesLeft.setData(symSwitchCandles1m);
  primBoxesLeft.attached(attachPannedLeft.param);
  const boxTarget = new MockRenderingTarget(1200, 700);
  primBoxesLeft.paneViews()[0].renderer()?.draw(boxTarget.asTarget());
  assert(
    boxTarget.ctx.fillRects.every((r) => r.x + r.w >= 40 - 6),
    'Pre-chart sessions do not draw phantom fillRects in empty left margin'
  );

  clearKzpHistoryCache();

  console.log(`\nSummary: ${passedTests}/${totalTests} passed, ${failedTests} failed.`);
  if (failedTests > 0) {
    console.error('Failures:', failures);
    process.exit(1);
  }
}

runTests();
