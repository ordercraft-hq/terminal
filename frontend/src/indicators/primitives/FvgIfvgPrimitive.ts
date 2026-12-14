import type {
  ISeriesPrimitive,
  SeriesAttachedParameter,
  IPrimitivePaneView,
  IPrimitivePaneRenderer,
  Time,
  PrimitivePaneViewZOrder,
  SeriesType,
  ISeriesApi,
  IChartApiBase,
  Logical,
} from 'lightweight-charts';
import type { CanvasRenderingTarget2D } from 'fancy-canvas';
import type { Candle } from '../../transport/client';
import type { FootprintBar } from './FootprintPrimitive';
import { resolveEffectiveStep } from './FootprintImbalanceChartPrimitive';

interface RawFvgEntry {
  middleFwd: number;
  leftFwd: number;
  rightFwd: number;
  isBull: boolean;
  top: number;
  bottom: number;
}

export interface LegImbalanceItem {
  isBuy: boolean;
  price: number;
  time: number;
  barFwd: number;
  ratio: number;
  volume: number;
}

export interface ConfluenceSignalItem {
  id: string;
  isBull: boolean;
  breachTime: number;
  breachPrice: number;
  breachFwd: number;
  barHigh: number;
  barLow: number;
  pivotTime: number;
  pivotPrice: number;
  pivotFwd: number;
  xBarsCount: number;
  buyImbalanceCount: number;
  sellImbalanceCount: number;
  fvgTop: number;
  fvgBottom: number;
  fvgStartTime: number;
  fvgLeftFwd: number;
  legImbalances: LegImbalanceItem[];
  contractSize: number;
}

export interface FvgIfvgOptions {
  visible: boolean;
  symbol: string;
  tickSize: number;
  hasL2Data: boolean;

  // FVG & IFVG Core Settings
  showLastFvgs: number;
  lastFvgInPriceLeg: boolean;
  maxAge: number;
  bosLength: number;
  maxHistoryBars: number;

  // Optional Confluences
  orderflowConfluence: boolean;

  // Footprint Diagonal Imbalance Settings (used when orderflowConfluence = true && hasL2Data)
  ratio1: number;
  ratio2: number;
  ratio3: number;
  minImbalanceVol: number;
  priceStep: number;
  skipZeroValues: boolean;

  // Entry, Risk & Stop Loss Settings
  showLastSignals: number;
  showEntrySignal: boolean;
  riskAmount: number;
  pointValue: number;
  entryLineBars: number;
  entryLineColor: string;
  showStopLossLine: boolean;

  // Zone & Marker Styling
  showFvgZones: boolean;
  bullFvgFillColor: string;
  bearFvgFillColor: string;
  showIfvgZones: boolean;
  ifvgFillColor: string;
  showImbalanceMarkers: boolean;
  fontFamilyName: string;
}

export const DEFAULT_FVG_IFVG_OPTIONS: FvgIfvgOptions = {
  visible: true,
  symbol: 'NQ',
  tickSize: 0.25,
  hasL2Data: false,

  showLastFvgs: 1,
  lastFvgInPriceLeg: true,
  maxAge: 20,
  bosLength: 5,
  maxHistoryBars: 1000,

  orderflowConfluence: false,

  ratio1: 6.0,
  ratio2: 7.0,
  ratio3: 8.0,
  minImbalanceVol: 2,
  priceStep: 0.0,
  skipZeroValues: false,

  showLastSignals: 1,
  showEntrySignal: true,
  riskAmount: 250.0,
  pointValue: 2.0,
  entryLineBars: 4,
  entryLineColor: '#2962FF',
  showStopLossLine: true,

  showFvgZones: true,
  bullFvgFillColor: 'rgba(8, 153, 129, 0.22)',
  bearFvgFillColor: 'rgba(242, 54, 69, 0.22)',
  showIfvgZones: true,
  ifvgFillColor: 'rgba(130, 136, 146, 0.27)',
  showImbalanceMarkers: false,
  fontFamilyName: 'Segoe UI',
};

export interface ActiveFvgItem {
  id: string;
  isBull: boolean;
  top: number;
  bottom: number;
  leftFwd: number;
  middleFwd: number;
  rightFwd: number;
  startTime: number;
  legId: number;
}

export interface FvgIfvgScanResult {
  activeFvgs: ActiveFvgItem[];
  signals: ConfluenceSignalItem[];
  effectiveStep: number;
}

function collectDiagonalImbalances(
  candles: readonly Candle[],
  footprintMap: ReadonlyMap<number, FootprintBar>,
  pivotFwd: number,
  breachFwd: number,
  effectiveStep: number,
  options: FvgIfvgOptions
): { buyImbCount: number; sellImbCount: number; legImbalances: LegImbalanceItem[] } {
  let buyImbCount = 0;
  let sellImbCount = 0;
  const legImbalances: LegImbalanceItem[] = [];
  const minRatio = Math.min(options.ratio1, options.ratio2, options.ratio3);

  for (let b = pivotFwd; b <= breachFwd; b++) {
    const candle = candles[b];
    const fp = footprintMap.get(candle.time);
    if (!fp || fp.levels.length === 0) continue;

    const tickMap = new Map<number, [number, number]>();
    for (let lIdx = 0; lIdx < fp.levels.length; lIdx++) {
      const lvl = fp.levels[lIdx];
      const tickIdx = Math.round(lvl.price / effectiveStep);
      const existing = tickMap.get(tickIdx);
      if (existing) {
        existing[0] += lvl.bidVolume || 0;
        existing[1] += lvl.askVolume || 0;
      } else {
        tickMap.set(tickIdx, [lvl.bidVolume || 0, lvl.askVolume || 0]);
      }
    }

    if (tickMap.size === 0) continue;

    const sortedTicks = Array.from(tickMap.keys()).sort((a, z) => a - z);
    const lowestBarTick = Math.round(candle.low / effectiveStep);
    const highestBarTick = Math.round(candle.high / effectiveStep);

    for (let t = 0; t < sortedTicks.length; t++) {
      const tickIdx = sortedTicks[t];
      const pair = tickMap.get(tickIdx);
      if (!pair) continue;

      const price = Math.round(tickIdx * effectiveStep * 10000) / 10000;
      const bidVol = pair[0];
      const askVol = pair[1];

      // Diagonal Buy Imbalance: Ask[tickIdx] vs Bid[tickIdx - 1]
      if (askVol >= options.minImbalanceVol) {
        const belowPair = tickMap.get(tickIdx - 1);
        const bidBelow = belowPair ? belowPair[0] : 0;
        let isBuyImb = false;
        let buyRatio = 0;

        if (bidBelow > 0) {
          buyRatio = askVol / bidBelow;
          if (buyRatio >= minRatio) isBuyImb = true;
        } else if (!options.skipZeroValues && tickIdx > lowestBarTick) {
          buyRatio = 99.0;
          isBuyImb = true;
        }

        if (isBuyImb) {
          buyImbCount++;
          legImbalances.push({
            isBuy: true,
            price,
            time: candle.time,
            barFwd: b,
            ratio: buyRatio,
            volume: askVol,
          });
        }
      }

      // Diagonal Sell Imbalance: Bid[tickIdx] vs Ask[tickIdx + 1]
      if (bidVol >= options.minImbalanceVol) {
        const abovePair = tickMap.get(tickIdx + 1);
        const askAbove = abovePair ? abovePair[1] : 0;
        let isSellImb = false;
        let sellRatio = 0;

        if (askAbove > 0) {
          sellRatio = bidVol / askAbove;
          if (sellRatio >= minRatio) isSellImb = true;
        } else if (!options.skipZeroValues && tickIdx < highestBarTick) {
          sellRatio = 99.0;
          isSellImb = true;
        }

        if (isSellImb) {
          sellImbCount++;
          legImbalances.push({
            isBuy: false,
            price,
            time: candle.time,
            barFwd: b,
            ratio: sellRatio,
            volume: bidVol,
          });
        }
      }
    }
  }

  return { buyImbCount, sellImbCount, legImbalances };
}

export function scanFvgIfvgSignals(
  candles: readonly Candle[],
  footprintMap: ReadonlyMap<number, FootprintBar>,
  options: FvgIfvgOptions
): FvgIfvgScanResult {
  const totalBars = candles.length;
  const fallbackStep =
    Number.isFinite(options.priceStep) && options.priceStep > 0
      ? options.priceStep
      : Number.isFinite(options.tickSize) && options.tickSize > 0
      ? options.tickSize
      : 0.25;

  if (totalBars < 5) {
    return { activeFvgs: [], signals: [], effectiveStep: fallbackStep };
  }

  const effectiveOf = Boolean(options.orderflowConfluence && options.hasL2Data);
  const effectiveStep = effectiveOf
    ? resolveEffectiveStep(candles, footprintMap, options.priceStep, options.tickSize)
    : fallbackStep;

  const size = totalBars;
  const maxHist = Math.max(50, Math.round(options.maxHistoryBars || 1000));
  const scanStartFwd = Math.max(0, totalBars - maxHist);

  // 1. Detect Raw FVGs across all candles up to & including the live forming bar (size - 1)
  const fvgEntries: RawFvgEntry[] = [];
  for (let fwd = Math.max(2, scanStartFwd); fwd < size; fwd++) {
    const lowI = candles[fwd].low;
    const highIm2 = candles[fwd - 2].high;
    const highI = candles[fwd].high;
    const lowIm2 = candles[fwd - 2].low;

    if (lowI > highIm2) {
      fvgEntries.push({
        middleFwd: fwd - 1,
        leftFwd: fwd - 2,
        rightFwd: fwd,
        isBull: true,
        top: lowI,
        bottom: highIm2,
      });
    } else if (highI < lowIm2) {
      fvgEntries.push({
        middleFwd: fwd - 1,
        leftFwd: fwd - 2,
        rightFwd: fwd,
        isBull: false,
        top: lowIm2,
        bottom: highI,
      });
    }
  }

  if (fvgEntries.length === 0) {
    return { activeFvgs: [], signals: [], effectiveStep };
  }

  const fvgCount = fvgEntries.length;
  const filled = new Uint8Array(fvgCount);

  const findLeftmost = (idx: number): number => {
    if (idx < 0) return -1;
    const dir = fvgEntries[idx].isBull;
    let curLeft = fvgEntries[idx].leftFwd;
    let leftmost = idx;
    while (leftmost > 0) {
      const prev = leftmost - 1;
      if (fvgEntries[prev].isBull !== dir) break;
      const prevRight = fvgEntries[prev].leftFwd + 2;
      if (prevRight >= curLeft) {
        leftmost = prev;
        curLeft = fvgEntries[prev].leftFwd;
      } else {
        break;
      }
    }
    return leftmost;
  };

  // Assign directional price-leg IDs so each uninterrupted directional run of FVGs
  // shares a legId (used when lastFvgInPriceLeg = true).
  const fvgLegIds = new Array<number>(fvgCount);
  let curFvgLegId = 0;
  let lastMergedDir: boolean | null = null;
  for (let i = 0; i < fvgCount; i++) {
    const leftmost = findLeftmost(i);
    if (leftmost === i) {
      if (lastMergedDir !== null && fvgEntries[i].isBull !== lastMergedDir) {
        curFvgLegId++;
      }
      lastMergedDir = fvgEntries[i].isBull;
    }
    fvgLegIds[i] = curFvgLegId;
  }

  const detectedSignals: ConfluenceSignalItem[] = [];
  const rawActiveFvgs: ActiveFvgItem[] = [];
  // 2. Scan FVGs for either real-time IFVG Inversion OR active unmitigated status.
  // Never stretch one giant rectangle across multiple FVGs in a leg: each FVG uses
  // its own tight 3-candle [bottom, top] bounds. When lastFvgInPriceLeg = true,
  // only the first-formed FVG in a contiguous run/leg is tracked.
  for (let iIdx = 0; iIdx < fvgCount; iIdx++) {
    const leftmost = findLeftmost(iIdx);
    if (options.lastFvgInPriceLeg) {
      if (leftmost < 0 || leftmost !== iIdx) continue;
      if (filled[leftmost] === 1) continue;
    }

    const entry = fvgEntries[iIdx];
    const dirLeft = entry.isBull;
    const top = entry.top;
    const bottom = entry.bottom;
    const rightFwd = entry.rightFwd;
    const middleFwd = entry.middleFwd;
    const leftFwd = entry.leftFwd;

    // Check full scan up to live candle (size - 1) to know whether FVG was ever mitigated/inverted
    let fullCloseBreachFwd = -1;
    let ifvgValue = 0;
    for (let futureFwd = middleFwd + 1; futureFwd < size; futureFwd++) {
      const futureClose = candles[futureFwd].close;
      if (dirLeft) {
        if (futureClose < bottom) {
          fullCloseBreachFwd = futureFwd;
          ifvgValue = -1;
          break;
        }
      } else {
        if (futureClose > top) {
          fullCloseBreachFwd = futureFwd;
          ifvgValue = 1;
          break;
        }
      }
    }

    // Unmitigated active FVG: not closed through up to live bar
    if (fullCloseBreachFwd < 0) {
      rawActiveFvgs.push({
        id: 'fvg_' + candles[leftFwd].time + '_' + (dirLeft ? 'BULL' : 'BEAR'),
        isBull: dirLeft,
        top,
        bottom,
        leftFwd,
        middleFwd,
        rightFwd,
        startTime: candles[leftFwd].time,
        legId: fvgLegIds[leftmost],
      });
      continue;
    }

    // Inverted FVG (must happen within maxAge bars if maxAge > 0)
    const maxAllowedFwd = options.maxAge > 0 ? middleFwd + options.maxAge : size - 1;
    if (fullCloseBreachFwd > maxAllowedFwd) {
      continue;
    }

    const breachFwd = fullCloseBreachFwd;
    filled[leftmost >= 0 ? leftmost : iIdx] = 1;
    const isBullSignal = ifvgValue === 1;

    // 3. Pivot Point via argmin / argmax on candle body over [leftFwd .. breachFwd]
    let pivotFwd = breachFwd;
    let pivotPrice = isBullSignal ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;

    for (let b = leftFwd; b <= breachFwd; b++) {
      const cBar = candles[b];
      if (isBullSignal) {
        const bodyLow = Math.min(cBar.open, cBar.close);
        if (bodyLow < pivotPrice) {
          pivotPrice = bodyLow;
          pivotFwd = b;
        }
      } else {
        const bodyHigh = Math.max(cBar.open, cBar.close);
        if (bodyHigh > pivotPrice) {
          pivotPrice = bodyHigh;
          pivotFwd = b;
        }
      }
    }

    // 5. Optional Condition 2: OrderFlow Diagonal Buy + Sell Imbalance (Requires L2)
    let buyImbCount = 0;
    let sellImbCount = 0;
    let legImbalances: LegImbalanceItem[] = [];
    if (effectiveOf) {
      const imb = collectDiagonalImbalances(
        candles,
        footprintMap,
        pivotFwd,
        breachFwd,
        effectiveStep,
        options
      );
      buyImbCount = imb.buyImbCount;
      sellImbCount = imb.sellImbCount;
      legImbalances = imb.legImbalances;
      if (buyImbCount <= 0 || sellImbCount <= 0) continue;
    }

    // 6. Create Entry & SL Signal
    const breachCandle = candles[breachFwd];
    const pivotCandle = candles[pivotFwd];
    const leftCandle = candles[leftFwd];

    const slPrice = pivotPrice;
    let riskPts = Math.abs(breachCandle.close - slPrice);
    if (riskPts <= 0.0001) riskPts = 1.0;

    const riskPerContract = riskPts * options.pointValue;
    let contractSize = 1;
    if (riskPerContract > 0.0001) {
      contractSize = Math.floor(options.riskAmount / riskPerContract);
      if (contractSize < 1) contractSize = 1;
    }

    const sigId = 'fvg_ifvg_sig_' + breachCandle.time + '_' + (isBullSignal ? 'BUY' : 'SELL');
    detectedSignals.push({
      id: sigId,
      isBull: isBullSignal,
      breachTime: breachCandle.time,
      breachPrice: breachCandle.close,
      breachFwd,
      barHigh: breachCandle.high,
      barLow: breachCandle.low,
      pivotTime: pivotCandle.time,
      pivotPrice,
      pivotFwd,
      xBarsCount: breachFwd - pivotFwd + 1,
      buyImbalanceCount: buyImbCount,
      sellImbalanceCount: sellImbCount,
      fvgTop: top,
      fvgBottom: bottom,
      fvgStartTime: leftCandle.time,
      fvgLeftFwd: leftFwd,
      legImbalances,
      contractSize,
    });
  }

  // 3. Apply "Last FVG in Price Leg": if multiple FVGs form in a single price leg,
  // keep the first formed one (uppermost in a bear leg / lowest in a bull leg).
  let filteredActiveFvgs = rawActiveFvgs;
  let filteredSignals = detectedSignals;

  if (options.lastFvgInPriceLeg) {
    if (rawActiveFvgs.length > 1) {
      const dedupFvgs: ActiveFvgItem[] = [];
      for (let i = 0; i < rawActiveFvgs.length; i++) {
        const cur = rawActiveFvgs[i];
        const prev = dedupFvgs.length > 0 ? dedupFvgs[dedupFvgs.length - 1] : null;
        if (prev && prev.isBull === cur.isBull && prev.legId === cur.legId) {
          // Keep the first formed FVG in the leg
          continue;
        }
        dedupFvgs.push(cur);
      }
      filteredActiveFvgs = dedupFvgs;
    }

    if (detectedSignals.length > 1) {
      const dedupSignals: ConfluenceSignalItem[] = [];
      for (let i = 0; i < detectedSignals.length; i++) {
        const cur = detectedSignals[i];
        const prev = dedupSignals.length > 0 ? dedupSignals[dedupSignals.length - 1] : null;
        if (
          prev &&
          prev.isBull === cur.isBull &&
          (cur.pivotFwd === prev.pivotFwd || cur.pivotFwd <= prev.breachFwd)
        ) {
          // Keep the IFVG from the first formed FVG in the leg
          continue;
        }
        dedupSignals.push(cur);
      }
      filteredSignals = dedupSignals;
    }
  }

  return {
    activeFvgs: filteredActiveFvgs,
    signals: filteredSignals,
    effectiveStep,
  };
}

class FvgIfvgZoneRenderer implements IPrimitivePaneRenderer {
  private readonly _primitive: FvgIfvgPrimitive;
  constructor(primitive: FvgIfvgPrimitive) {
    this._primitive = primitive;
  }
  draw(target: CanvasRenderingTarget2D): void {
    this._primitive.renderZones(target);
  }
}

class FvgIfvgZoneView implements IPrimitivePaneView {
  private readonly _renderer: FvgIfvgZoneRenderer;
  constructor(primitive: FvgIfvgPrimitive) {
    this._renderer = new FvgIfvgZoneRenderer(primitive);
  }
  zOrder(): PrimitivePaneViewZOrder {
    return 'bottom';
  }
  renderer(): IPrimitivePaneRenderer | null {
    return this._renderer;
  }
}

class FvgIfvgOverlayRenderer implements IPrimitivePaneRenderer {
  private readonly _primitive: FvgIfvgPrimitive;
  constructor(primitive: FvgIfvgPrimitive) {
    this._primitive = primitive;
  }
  draw(target: CanvasRenderingTarget2D): void {
    this._primitive.renderSignalOverlays(target);
  }
}

class FvgIfvgOverlayView implements IPrimitivePaneView {
  private readonly _renderer: FvgIfvgOverlayRenderer;
  constructor(primitive: FvgIfvgPrimitive) {
    this._renderer = new FvgIfvgOverlayRenderer(primitive);
  }
  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }
  renderer(): IPrimitivePaneRenderer | null {
    return this._renderer;
  }
}

export class FvgIfvgPrimitive implements ISeriesPrimitive<Time> {
  private _options: FvgIfvgOptions;
  private _attachedParam: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _series: ISeriesApi<SeriesType, Time> | null = null;
  private _chart: IChartApiBase<Time> | null = null;

  private readonly _zoneView: FvgIfvgZoneView;
  private readonly _overlayView: FvgIfvgOverlayView;

  private _candles: Candle[] = [];
  private _footprintMap: Map<number, FootprintBar> = new Map();
  private _activeFvgs: ActiveFvgItem[] = [];
  private _signals: ConfluenceSignalItem[] = [];
  private _effectiveStep = 0.25;
  private _barXCache: Float64Array = new Float64Array(1024);

  constructor(options?: Partial<FvgIfvgOptions>) {
    const merged: FvgIfvgOptions = { ...DEFAULT_FVG_IFVG_OPTIONS, ...options };
    merged.orderflowConfluence = Boolean(merged.hasL2Data && merged.orderflowConfluence);
    this._options = merged;
    this._zoneView = new FvgIfvgZoneView(this);
    this._overlayView = new FvgIfvgOverlayView(this);
  }

  public attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this._attachedParam = param;
    this._series = param.series;
    this._chart = param.chart;
    this.requestUpdate();
  }

  public detached(): void {
    this._attachedParam = null;
    this._series = null;
    this._chart = null;
  }

  public destroy(): void {
    this._attachedParam = null;
    this._series = null;
    this._chart = null;
  }

  public paneViews(): readonly IPrimitivePaneView[] {
    if (!this._options.visible) return [];
    return [this._zoneView, this._overlayView];
  }

  public getOptions(): Readonly<FvgIfvgOptions> {
    return this._options;
  }

  public getActiveFvgs(): readonly ActiveFvgItem[] {
    return this._activeFvgs;
  }

  public getVisibleActiveFvgs(): readonly ActiveFvgItem[] {
    if (!this._options.showFvgZones) return [];
    const limit = this._options.showLastFvgs;
    if (limit <= 0) return [];
    if (this._activeFvgs.length > limit) {
      return this._activeFvgs.slice(this._activeFvgs.length - limit);
    }
    return this._activeFvgs;
  }

  public getSignals(): readonly ConfluenceSignalItem[] {
    return this._signals;
  }

  public getVisibleSignals(): readonly ConfluenceSignalItem[] {
    const limit = this._options.showLastSignals;
    if (limit > 0 && this._signals.length > limit) {
      return this._signals.slice(this._signals.length - limit);
    }
    return this._signals;
  }

  public getEffectiveStep(): number {
    return this._effectiveStep;
  }

  public setData(candles: readonly Candle[], footprintMap?: ReadonlyMap<number, FootprintBar>): void {
    this._candles = candles ? [...candles] : [];
    if (footprintMap) {
      this._footprintMap = new Map(footprintMap);
    }
    this.runScanNow();
  }

  public setFootprintBars(bars: readonly FootprintBar[]): void {
    if (!bars || bars.length === 0) return;
    for (let i = 0; i < bars.length; i++) {
      this._footprintMap.set(bars[i].time, bars[i]);
    }
    this.runScanNow();
  }

  public upsertFootprintBar(bar: FootprintBar): void {
    if (!bar) return;
    this._footprintMap.set(bar.time, bar);
    if (this._options.orderflowConfluence && this._options.hasL2Data) {
      this.runScanNow();
    }
  }

  public updateRealtimeCandle(candle: Candle): void {
    if (!candle) return;
    const len = this._candles.length;
    if (len > 0 && this._candles[len - 1].time === candle.time) {
      this._candles[len - 1] = candle;
    } else if (len === 0 || candle.time > this._candles[len - 1].time) {
      this._candles.push(candle);
      if (this._candles.length > 5000) {
        this._candles.splice(0, this._candles.length - 5000);
      }
    }
    // Real-time evaluation on every incoming tick / forming bar update (no bar-end delay)
    this.runScanNow();
  }

  public clearOrderflowData(): void {
    this._candles = [];
    this._footprintMap.clear();
    this._activeFvgs = [];
    this._signals = [];
    this.requestUpdate();
  }

  public updateOptions(nextOpts: Partial<FvgIfvgOptions>): void {
    const prev = this._options;
    const hasL2 =
      nextOpts.hasL2Data !== undefined ? Boolean(nextOpts.hasL2Data) : prev.hasL2Data;
    const rawOrderflow =
      nextOpts.orderflowConfluence !== undefined
        ? Boolean(nextOpts.orderflowConfluence)
        : prev.orderflowConfluence;

    const merged: FvgIfvgOptions = {
      ...prev,
      ...nextOpts,
      hasL2Data: hasL2,
      // Without L2 Data this option automatically defaults to false
      orderflowConfluence: hasL2 ? rawOrderflow : false,
      showLastFvgs: Math.max(
        0,
        Number.isFinite(Number(nextOpts.showLastFvgs))
          ? Math.round(Number(nextOpts.showLastFvgs))
          : prev.showLastFvgs
      ),
      lastFvgInPriceLeg:
        nextOpts.lastFvgInPriceLeg !== undefined
          ? Boolean(nextOpts.lastFvgInPriceLeg)
          : prev.lastFvgInPriceLeg,
      ratio1: Math.max(1.0, Number(nextOpts.ratio1 ?? prev.ratio1) || 6.0),
      ratio2: Math.max(1.0, Number(nextOpts.ratio2 ?? prev.ratio2) || 7.0),
      ratio3: Math.max(1.0, Number(nextOpts.ratio3 ?? prev.ratio3) || 8.0),
      minImbalanceVol: Math.max(
        1,
        Math.round(Number(nextOpts.minImbalanceVol ?? prev.minImbalanceVol) || 2)
      ),
      maxAge: Math.max(1, Math.round(Number(nextOpts.maxAge ?? prev.maxAge) || 20)),
      bosLength: Math.max(2, Math.round(Number(nextOpts.bosLength ?? prev.bosLength) || 5)),
      maxHistoryBars: Math.max(
        50,
        Math.round(Number(nextOpts.maxHistoryBars ?? prev.maxHistoryBars) || 1000)
      ),
      showLastSignals: Math.max(
        0,
        Number.isFinite(Number(nextOpts.showLastSignals))
          ? Math.round(Number(nextOpts.showLastSignals))
          : prev.showLastSignals
      ),
      riskAmount: Math.max(1, Number(nextOpts.riskAmount ?? prev.riskAmount) || 250.0),
      pointValue: Math.max(0.01, Number(nextOpts.pointValue ?? prev.pointValue) || 2.0),
      entryLineBars: Math.max(
        1,
        Math.round(Number(nextOpts.entryLineBars ?? prev.entryLineBars) || 4)
      ),
    };

    const scanParamChanged =
      prev.orderflowConfluence !== merged.orderflowConfluence ||
      prev.hasL2Data !== merged.hasL2Data ||
      prev.lastFvgInPriceLeg !== merged.lastFvgInPriceLeg ||
      prev.ratio1 !== merged.ratio1 ||
      prev.ratio2 !== merged.ratio2 ||
      prev.ratio3 !== merged.ratio3 ||
      prev.minImbalanceVol !== merged.minImbalanceVol ||
      prev.priceStep !== merged.priceStep ||
      prev.skipZeroValues !== merged.skipZeroValues ||
      prev.maxAge !== merged.maxAge ||
      prev.bosLength !== merged.bosLength ||
      prev.maxHistoryBars !== merged.maxHistoryBars ||
      prev.riskAmount !== merged.riskAmount ||
      prev.pointValue !== merged.pointValue;

    this._options = merged;

    if (scanParamChanged) {
      this.runScanNow();
    } else {
      this.requestUpdate();
    }
  }

  private runScanNow(): void {
    const res = scanFvgIfvgSignals(this._candles, this._footprintMap, this._options);
    this._activeFvgs = res.activeFvgs;
    this._signals = res.signals;
    this._effectiveStep = res.effectiveStep;
    this.requestUpdate();
  }

  private requestUpdate(): void {
    try {
      this._attachedParam?.requestUpdate();
    } catch {
      // ignore
    }
  }

  private createCoordinateHelper(width: number): {
    resolveBarX: (idx: number) => number;
    barSpacing: number;
  } | null {
    const chart = this._chart;
    const totalBars = this._candles.length;
    if (!chart || totalBars === 0) return null;

    const timeScale = chart.timeScale();
    if (this._barXCache.length < totalBars) {
      this._barXCache = new Float64Array(Math.max(totalBars, 1024));
    }
    this._barXCache.fill(Number.NaN, 0, totalBars);

    let barSpacing = 24.0;
    let anchorIdx = -1;
    let anchorX = 0;

    const logicalRange =
      typeof timeScale.getVisibleLogicalRange === 'function'
        ? timeScale.getVisibleLogicalRange()
        : null;

    const probe0 = Math.max(0, totalBars - 2);
    const x0 = timeScale.timeToCoordinate(this._candles[probe0].time as Time);
    if (x0 !== null && Number.isFinite(x0)) {
      this._barXCache[probe0] = x0;
      anchorIdx = probe0;
      anchorX = x0;
    }
    if (totalBars >= 2) {
      const x1 = timeScale.timeToCoordinate(this._candles[totalBars - 1].time as Time);
      if (x1 !== null && Number.isFinite(x1)) {
        this._barXCache[totalBars - 1] = x1;
        if (anchorIdx === probe0 && totalBars - 1 !== probe0) {
          const diff = Math.abs(x1 - anchorX);
          if (diff >= 2 && diff <= 300) barSpacing = diff;
        }
        anchorIdx = totalBars - 1;
        anchorX = x1;
      }
    }

    if (anchorIdx === -1 && logicalRange) {
      const midIdx = Math.max(
        0,
        Math.min(totalBars - 1, Math.round((logicalRange.from + logicalRange.to) * 0.5))
      );
      const xMid = timeScale.timeToCoordinate(this._candles[midIdx].time as Time);
      if (xMid !== null && Number.isFinite(xMid)) {
        this._barXCache[midIdx] = xMid;
        anchorIdx = midIdx;
        anchorX = xMid;
      }
      const spanBars = Math.max(1, logicalRange.to - logicalRange.from);
      barSpacing = Math.max(2, Math.min(300, width / spanBars));
    }

    const visLeftIdx = logicalRange ? Math.floor(logicalRange.from) - 2 : 0;

    const resolveBarX = (idx: number): number => {
      const clamped = Math.max(0, Math.min(totalBars - 1, idx));
      const cached = this._barXCache[clamped];
      if (!Number.isNaN(cached)) return cached;

      const coord = timeScale.timeToCoordinate(this._candles[clamped].time as Time);
      if (coord !== null && Number.isFinite(coord)) {
        this._barXCache[clamped] = coord;
        return coord;
      }

      if (typeof timeScale.logicalToCoordinate === 'function') {
        const lc = timeScale.logicalToCoordinate(clamped as Logical);
        if (lc !== null && Number.isFinite(lc)) {
          this._barXCache[clamped] = lc;
          return lc;
        }
      }

      if (anchorIdx !== -1) {
        const est = anchorX + (clamped - anchorIdx) * barSpacing;
        this._barXCache[clamped] = est;
        return est;
      }

      const est = clamped < visLeftIdx ? -16 : width + 16;
      this._barXCache[clamped] = est;
      return est;
    };

    return { resolveBarX, barSpacing };
  }

  public renderZones(target: CanvasRenderingTarget2D): void {
    const series = this._series;
    const o = this._options;
    if (!o.visible || !series || this._candles.length === 0) return;

    const activeFvgsToDraw = this.getVisibleActiveFvgs();
    const signalsToDraw = o.showIfvgZones ? this.getVisibleSignals() : [];
    if (activeFvgsToDraw.length === 0 && signalsToDraw.length === 0) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      const coordHelper = this.createCoordinateHelper(width);
      if (!coordHelper) return;
      const { resolveBarX, barSpacing } = coordHelper;
      const lastBarX = resolveBarX(this._candles.length - 1);
      const activeRightX = Math.max(lastBarX + barSpacing * 4, Math.min(width, lastBarX + 60));

      ctx.save();

      // 1. Draw Active Unmitigated FVGs (translucent Green / Red extending to current bar + margin)
      for (let i = 0; i < activeFvgsToDraw.length; i++) {
        const fvg = activeFvgsToDraw[i];
        const x1 = resolveBarX(fvg.leftFwd);
        const x2 = Math.max(x1 + 20, activeRightX);
        const yTop = series.priceToCoordinate(fvg.top);
        const yBottom = series.priceToCoordinate(fvg.bottom);
        if (
          yTop === null ||
          yBottom === null ||
          !Number.isFinite(yTop) ||
          !Number.isFinite(yBottom)
        ) {
          continue;
        }

        const rx = Math.min(x1, x2);
        const rw = Math.max(4, Math.abs(x2 - x1));
        const ry = Math.min(yTop, yBottom);
        const rh = Math.max(2, Math.abs(yBottom - yTop));

        if (rx + rw < -40 || rx > width + 40 || ry + rh < -40 || ry > height + 40) continue;

        ctx.fillStyle = fvg.isBull ? o.bullFvgFillColor : o.bearFvgFillColor;
        ctx.fillRect(rx, ry, rw, rh);
      }

      // 2. Draw Inverted FVG (IFVG) Zones in grey
      if (signalsToDraw.length > 0) {
        ctx.fillStyle = o.ifvgFillColor;
        for (let i = 0; i < signalsToDraw.length; i++) {
          const sig = signalsToDraw[i];
          const x1 = resolveBarX(sig.fvgLeftFwd);
          const x2 = resolveBarX(sig.breachFwd) + 30;
          const yTop = series.priceToCoordinate(sig.fvgTop);
          const yBottom = series.priceToCoordinate(sig.fvgBottom);
          if (
            yTop === null ||
            yBottom === null ||
            !Number.isFinite(yTop) ||
            !Number.isFinite(yBottom)
          ) {
            continue;
          }

          const rx = Math.min(x1, x2);
          const rw = Math.max(4, Math.abs(x2 - x1));
          const ry = Math.min(yTop, yBottom);
          const rh = Math.max(2, Math.abs(yBottom - yTop));

          if (rx + rw < -40 || rx > width + 40 || ry + rh < -40 || ry > height + 40) continue;

          ctx.fillRect(rx, ry, rw, rh);
        }
      }

      ctx.restore();
    });
  }

  public renderSignalOverlays(target: CanvasRenderingTarget2D): void {
    const series = this._series;
    const o = this._options;
    if (!o.visible || !series || this._candles.length === 0) return;

    const signalsToDraw = this.getVisibleSignals();
    if (signalsToDraw.length === 0) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      const coordHelper = this.createCoordinateHelper(width);
      if (!coordHelper) return;
      const { resolveBarX, barSpacing } = coordHelper;
      const lineForwardPx = barSpacing * Math.max(1, o.entryLineBars);
      const fontFamily = (o.fontFamilyName || '').trim() || 'Segoe UI';

      ctx.save();

      for (let i = 0; i < signalsToDraw.length; i++) {
        const sig = signalsToDraw[i];
        const breachX = resolveBarX(sig.breachFwd);
        const pivotX = resolveBarX(sig.pivotFwd);

        if (
          o.orderflowConfluence &&
          o.hasL2Data &&
          o.showImbalanceMarkers &&
          sig.legImbalances.length > 0
        ) {
          ctx.setLineDash([]);
          ctx.lineWidth = 1.5;
          for (let m = 0; m < sig.legImbalances.length; m++) {
            const imb = sig.legImbalances[m];
            const ix = resolveBarX(imb.barFwd);
            const iy = series.priceToCoordinate(imb.price);
            if (iy === null || !Number.isFinite(iy) || iy < -20 || iy > height + 20) continue;
            ctx.strokeStyle = imb.isBuy
              ? 'rgba(52, 152, 219, 0.78)'
              : 'rgba(230, 126, 34, 0.78)';
            ctx.beginPath();
            ctx.moveTo(ix - 6, iy);
            ctx.lineTo(ix + 6, iy);
            ctx.stroke();
          }
        }

        if (o.showEntrySignal) {
          const endX = breachX + lineForwardPx;
          const entryY = series.priceToCoordinate(sig.breachPrice);

          if (
            entryY !== null &&
            Number.isFinite(entryY) &&
            entryY >= -30 &&
            entryY <= height + 30
          ) {
            ctx.setLineDash([]);
            ctx.strokeStyle = o.entryLineColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(breachX, entryY);
            ctx.lineTo(endX, entryY);
            ctx.stroke();

            const sizeText = sig.isBull ? `+${sig.contractSize}` : `-${sig.contractSize}`;
            ctx.fillStyle = sig.isBull ? 'rgb(208, 212, 220)' : 'rgb(149, 153, 161)';
            ctx.font = `bold 12px ${JSON.stringify(fontFamily)}, sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(sizeText, endX + 6, entryY);
          }

          if (o.showStopLossLine) {
            const slY = series.priceToCoordinate(sig.pivotPrice);
            if (slY !== null && Number.isFinite(slY) && slY >= -30 && slY <= height + 30) {
              const slColor = 'rgb(149, 153, 161)';
              const slStartX = Math.min(pivotX, breachX);
              ctx.strokeStyle = slColor;
              ctx.lineWidth = 1.2;
              ctx.setLineDash([2, 3]);
              ctx.beginPath();
              ctx.moveTo(slStartX, slY);
              ctx.lineTo(endX, slY);
              ctx.stroke();

              ctx.fillStyle = slColor;
              ctx.font = `10px ${JSON.stringify(fontFamily)}, sans-serif`;
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillText('SL', endX + 6, slY);
            }
          }
        }
      }

      ctx.restore();
    });
  }
}
