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

export type FpImbalanceSide = 'buy' | 'sell';
export type FpIntersectionMode = 'high_low' | 'close' | 'through' | 'none';
export type FpStartAlignment = 'adaptive' | 'next_bar' | 'wick_center' | 'left_edge';

export interface FootprintImbalanceChartOptions {
  visible: boolean;
  tickSize: number;

  // Imbalance Ratio Settings
  ratio1: number;
  ratio2: number;
  ratio3: number;
  minImbalanceVol: number;
  skipZeroValues: boolean;

  // Stacked Imbalance Zones Settings
  showStacked: boolean;
  minStackCount: number;
  intersectionMode: FpIntersectionMode;
  showMitigated: boolean;
  drawZoneBorders: boolean;
  minBarsLifetime: number;
  expandBars: number;
  startAlignment: FpStartAlignment;

  // Stacked Zone Colors
  stackedSellFill: string;
  stackedSellBorder: string;
  stackedBuyFill: string;
  stackedBuyBorder: string;

  // Single Imbalance Lines Settings
  showSingles: boolean;
  singleSellColor: string;
  singleBuyColor: string;

  // General Calculation Parameters
  priceStep: number;
  maxHistoryBars: number;
}

export const DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS: FootprintImbalanceChartOptions = {
  visible: true,
  tickSize: 0.25,

  ratio1: 6.0,
  ratio2: 7.0,
  ratio3: 8.0,
  minImbalanceVol: 2,
  skipZeroValues: false,

  showStacked: true,
  minStackCount: 2,
  intersectionMode: 'high_low',
  showMitigated: true,
  drawZoneBorders: false,
  minBarsLifetime: 2,
  expandBars: 5,
  startAlignment: 'adaptive',

  stackedSellFill: 'rgba(116, 29, 72, 0.19)',
  stackedSellBorder: 'rgba(183, 33, 106, 0.0)',
  stackedBuyFill: 'rgba(45, 93, 126, 0.19)',
  stackedBuyBorder: 'rgba(62, 163, 204, 0.0)',

  showSingles: false,
  singleSellColor: 'rgba(183, 33, 106, 0.71)',
  singleBuyColor: 'rgba(62, 163, 204, 0.71)',

  priceStep: 0.25,
  maxHistoryBars: 1000,
};

export interface SingleImbalanceLine {
  side: FpImbalanceSide;
  price: number;
  originIdx: number;
  startTime: number;
  isMitigated: boolean;
  mitigatedIdx: number;
  mitigatedTime: number;
  lineColor: string;
  ratio: number;
  volume: number;
  lifetimeBars: number;
}

export interface StackedImbalanceZone {
  side: FpImbalanceSide;
  topPrice: number;
  bottomPrice: number;
  originIdx: number;
  startTime: number;
  hasBrokenAway: boolean;
  isMitigated: boolean;
  mitigatedIdx: number;
  mitigatedTime: number;
  lifetimeBars: number;
  fillColor: string;
  borderColor: string;
  levelCount: number;
  coveredTicks: Set<number>;
}

export function hasNonZeroAlpha(color: string): boolean {
  const c = (color || '').trim().toLowerCase();
  if (!c || c === 'transparent') return false;
  const rgbaMatch = /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/.exec(c);
  if (rgbaMatch) {
    return parseFloat(rgbaMatch[1]) > 0.001;
  }
  const hex8Match = /^#([0-9a-f]{2})[0-9a-f]{6}$/.exec(c);
  if (hex8Match) {
    return parseInt(hex8Match[1], 16) > 0;
  }
  return true;
}

export function resolveEffectiveStep(
  candles: readonly Candle[],
  footprintMap: ReadonlyMap<number, FootprintBar>,
  configuredStep: number,
  fallbackTickSize: number
): number {
  if (Number.isFinite(configuredStep) && configuredStep > 0) {
    return configuredStep;
  }

  let minDiff = Infinity;
  const checkCount = Math.min(15, candles.length);
  for (let i = 0; i < checkCount; i++) {
    const idx = candles.length - 1 - i;
    const fp = footprintMap.get(candles[idx].time);
    if (!fp || fp.levels.length < 2) continue;

    const prices: number[] = new Array<number>(fp.levels.length);
    for (let k = 0; k < fp.levels.length; k++) {
      prices[k] = fp.levels[k].price;
    }
    prices.sort((a, b) => a - b);
    for (let k = 1; k < prices.length; k++) {
      const diff = Math.round((prices[k] - prices[k - 1]) * 10000) / 10000;
      if (diff > 0.0001 && diff < minDiff) {
        minDiff = diff;
      }
    }
  }

  if (Number.isFinite(minDiff) && minDiff > 0.0001) {
    return minDiff;
  }
  return Number.isFinite(fallbackTickSize) && fallbackTickSize > 0 ? fallbackTickSize : 0.25;
}

function findConsecutiveStacks(
  sortedTicks: number[],
  minCount: number,
  step: number,
  fwd: number,
  barTime: number,
  side: FpImbalanceSide,
  opts: FootprintImbalanceChartOptions,
  result: StackedImbalanceZone[]
): void {
  if (sortedTicks.length < minCount) return;

  let runStart = 0;
  while (runStart < sortedTicks.length) {
    let runEnd = runStart;
    while (runEnd + 1 < sortedTicks.length && sortedTicks[runEnd + 1] === sortedTicks[runEnd] + 1) {
      runEnd++;
    }

    const count = runEnd - runStart + 1;
    if (count >= minCount) {
      const bottom = Math.round(sortedTicks[runStart] * step * 10000) / 10000;
      const top = Math.round(sortedTicks[runEnd] * step * 10000) / 10000;

      const covered = new Set<number>();
      for (let t = runStart; t <= runEnd; t++) {
        covered.add(sortedTicks[t]);
      }

      result.push({
        side,
        bottomPrice: bottom,
        topPrice: top,
        originIdx: fwd,
        startTime: barTime,
        hasBrokenAway: false,
        isMitigated: false,
        mitigatedIdx: -1,
        mitigatedTime: 0,
        lifetimeBars: 0,
        fillColor: side === 'sell' ? opts.stackedSellFill : opts.stackedBuyFill,
        borderColor: side === 'sell' ? opts.stackedSellBorder : opts.stackedBuyBorder,
        levelCount: count,
        coveredTicks: covered,
      });
    }

    runStart = runEnd + 1;
  }
}

export function scanFootprintImbalances(
  candles: readonly Candle[],
  footprintMap: ReadonlyMap<number, FootprintBar>,
  opts: FootprintImbalanceChartOptions
): {
  stackedZones: StackedImbalanceZone[];
  singleImbalances: SingleImbalanceLine[];
  effectiveStep: number;
} {
  const size = candles.length;
  if (size < 2) {
    return { stackedZones: [], singleImbalances: [], effectiveStep: opts.tickSize || 0.25 };
  }

  const effectiveStep = resolveEffectiveStep(candles, footprintMap, opts.priceStep, opts.tickSize);
  const scanStart = Math.max(0, size - opts.maxHistoryBars);
  const minRatio = Math.min(opts.ratio1, opts.ratio2, opts.ratio3);

  const detectedSingles: SingleImbalanceLine[] = [];
  const detectedStacked: StackedImbalanceZone[] = [];

  for (let fwd = scanStart; fwd < size; fwd++) {
    const c = candles[fwd];
    const fpBar = footprintMap.get(c.time);
    if (!fpBar || !fpBar.levels || fpBar.levels.length === 0) continue;

    const sellByTick = new Map<number, number>();
    const buyByTick = new Map<number, number>();

    for (let i = 0; i < fpBar.levels.length; i++) {
      const lvl = fpBar.levels[i];
      if (!Number.isFinite(lvl.price)) continue;
      const tickIdx = Math.round(lvl.price / effectiveStep);
      sellByTick.set(tickIdx, (sellByTick.get(tickIdx) ?? 0) + (lvl.bidVolume || 0));
      buyByTick.set(tickIdx, (buyByTick.get(tickIdx) ?? 0) + (lvl.askVolume || 0));
    }

    if (sellByTick.size === 0) continue;

    const barBuyTicks: number[] = [];
    const barSellTicks: number[] = [];

    const lowestBarTick = Math.round(c.low / effectiveStep);
    const highestBarTick = Math.round(c.high / effectiveStep);

    for (const tickIdx of sellByTick.keys()) {
      const price = Math.round(tickIdx * effectiveStep * 10000) / 10000;
      const bidVol = sellByTick.get(tickIdx) ?? 0;
      const askVol = buyByTick.get(tickIdx) ?? 0;

      // Diagonal Buy Imbalance: Ask[tickIdx] vs Bid[tickIdx - 1]
      if (askVol >= opts.minImbalanceVol) {
        const tickBelow = tickIdx - 1;
        const bidBelow = sellByTick.get(tickBelow) ?? 0;

        let isBuyImb = false;
        let buyRatio = 0;

        if (bidBelow > 0) {
          buyRatio = askVol / bidBelow;
          if (buyRatio >= minRatio) isBuyImb = true;
        } else if (!opts.skipZeroValues && tickIdx > lowestBarTick) {
          buyRatio = 99.0;
          isBuyImb = true;
        }

        if (isBuyImb) {
          barBuyTicks.push(tickIdx);
          if (opts.showSingles) {
            detectedSingles.push({
              side: 'buy',
              price,
              originIdx: fwd,
              startTime: c.time,
              isMitigated: false,
              mitigatedIdx: -1,
              mitigatedTime: 0,
              lineColor: opts.singleBuyColor,
              ratio: buyRatio,
              volume: askVol,
              lifetimeBars: size - fwd,
            });
          }
        }
      }

      // Diagonal Sell Imbalance: Bid[tickIdx] vs Ask[tickIdx + 1]
      if (bidVol >= opts.minImbalanceVol) {
        const tickAbove = tickIdx + 1;
        const askAbove = buyByTick.get(tickAbove) ?? 0;

        let isSellImb = false;
        let sellRatio = 0;

        if (askAbove > 0) {
          sellRatio = bidVol / askAbove;
          if (sellRatio >= minRatio) isSellImb = true;
        } else if (!opts.skipZeroValues && tickIdx < highestBarTick) {
          sellRatio = 99.0;
          isSellImb = true;
        }

        if (isSellImb) {
          barSellTicks.push(tickIdx);
          if (opts.showSingles) {
            detectedSingles.push({
              side: 'sell',
              price,
              originIdx: fwd,
              startTime: c.time,
              isMitigated: false,
              mitigatedIdx: -1,
              mitigatedTime: 0,
              lineColor: opts.singleSellColor,
              ratio: sellRatio,
              volume: bidVol,
              lifetimeBars: size - fwd,
            });
          }
        }
      }
    }

    if (opts.showStacked) {
      barBuyTicks.sort((a, b) => a - b);
      findConsecutiveStacks(barBuyTicks, opts.minStackCount, effectiveStep, fwd, c.time, 'buy', opts, detectedStacked);

      barSellTicks.sort((a, b) => a - b);
      findConsecutiveStacks(barSellTicks, opts.minStackCount, effectiveStep, fwd, c.time, 'sell', opts, detectedStacked);
    }
  }

  // Mitigation Engine: Stacked Zones
  for (let s = 0; s < detectedStacked.length; s++) {
    const zone = detectedStacked[s];
    if (opts.intersectionMode === 'none') {
      zone.lifetimeBars = size - zone.originIdx;
      continue;
    }

    let hasBrokenAway = false;
    for (let nextFwd = zone.originIdx + 1; nextFwd < size; nextFwd++) {
      const nextBar = candles[nextFwd];

      if (
        nextFwd === zone.originIdx + 1 &&
        nextBar.low <= zone.topPrice &&
        nextBar.high >= zone.bottomPrice
      ) {
        zone.isMitigated = true;
        zone.mitigatedIdx = nextFwd;
        zone.mitigatedTime = nextBar.time;
        zone.lifetimeBars = 1;
        break;
      }

      if (zone.side === 'buy') {
        if (!hasBrokenAway) {
          if (nextBar.close >= zone.topPrice || nextBar.high > zone.topPrice + effectiveStep * 0.5) {
            hasBrokenAway = true;
          }
        }
        if (hasBrokenAway) {
          let hit = false;
          if (opts.intersectionMode === 'high_low') hit = nextBar.low <= zone.topPrice;
          else if (opts.intersectionMode === 'close') hit = nextBar.close <= zone.topPrice;
          else if (opts.intersectionMode === 'through') hit = nextBar.low <= zone.bottomPrice;

          if (hit) {
            zone.isMitigated = true;
            zone.mitigatedIdx = nextFwd;
            zone.mitigatedTime = nextBar.time;
            zone.lifetimeBars = nextFwd - zone.originIdx;
            break;
          }
        }
      } else {
        if (!hasBrokenAway) {
          if (nextBar.close <= zone.bottomPrice || nextBar.low < zone.bottomPrice - effectiveStep * 0.5) {
            hasBrokenAway = true;
          }
        }
        if (hasBrokenAway) {
          let hit = false;
          if (opts.intersectionMode === 'high_low') hit = nextBar.high >= zone.bottomPrice;
          else if (opts.intersectionMode === 'close') hit = nextBar.close >= zone.bottomPrice;
          else if (opts.intersectionMode === 'through') hit = nextBar.high >= zone.topPrice;

          if (hit) {
            zone.isMitigated = true;
            zone.mitigatedIdx = nextFwd;
            zone.mitigatedTime = nextBar.time;
            zone.lifetimeBars = nextFwd - zone.originIdx;
            break;
          }
        }
      }
    }

    zone.hasBrokenAway = hasBrokenAway;
    if (!zone.isMitigated) {
      zone.lifetimeBars = size - zone.originIdx;
    }
  }

  // Mitigation Engine: Single Imbalances (excluding ticks covered by a stacked zone on the same bar)
  let finalSingles = detectedSingles;
  if (opts.showSingles && detectedSingles.length > 0) {
    const stackedByOrigin = new Map<number, StackedImbalanceZone[]>();
    for (let s = 0; s < detectedStacked.length; s++) {
      const z = detectedStacked[s];
      const arr = stackedByOrigin.get(z.originIdx);
      if (arr) arr.push(z);
      else stackedByOrigin.set(z.originIdx, [z]);
    }

    finalSingles = [];
    for (let i = 0; i < detectedSingles.length; i++) {
      const imb = detectedSingles[i];
      const tick = Math.round(imb.price / effectiveStep);
      const originZones = stackedByOrigin.get(imb.originIdx);
      let inStack = false;
      if (originZones) {
        for (let z = 0; z < originZones.length; z++) {
          if (originZones[z].coveredTicks.has(tick)) {
            inStack = true;
            break;
          }
        }
      }
      if (!inStack) {
        for (let nextFwd = imb.originIdx + 1; nextFwd < size; nextFwd++) {
          const nextBar = candles[nextFwd];
          if (nextBar.low <= imb.price && nextBar.high >= imb.price) {
            imb.isMitigated = true;
            imb.mitigatedIdx = nextFwd;
            imb.mitigatedTime = nextBar.time;
            imb.lifetimeBars = nextFwd - imb.originIdx;
            break;
          }
        }
        finalSingles.push(imb);
      }
    }
  }

  return {
    stackedZones: detectedStacked,
    singleImbalances: finalSingles,
    effectiveStep,
  };
}

class FootprintImbalanceRenderer implements IPrimitivePaneRenderer {
  private readonly _primitive: FootprintImbalanceChartPrimitive;

  constructor(primitive: FootprintImbalanceChartPrimitive) {
    this._primitive = primitive;
  }

  public draw(target: CanvasRenderingTarget2D): void {
    this._primitive.render(target);
  }
}

class FootprintImbalancePaneView implements IPrimitivePaneView {
  private readonly _renderer: FootprintImbalanceRenderer;

  constructor(primitive: FootprintImbalanceChartPrimitive) {
    this._renderer = new FootprintImbalanceRenderer(primitive);
  }

  public zOrder(): PrimitivePaneViewZOrder {
    return 'bottom';
  }

  public renderer(): IPrimitivePaneRenderer {
    return this._renderer;
  }
}

export class FootprintImbalanceChartPrimitive implements ISeriesPrimitive<Time> {
  private _options: FootprintImbalanceChartOptions;
  private _attachedParam: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _series: ISeriesApi<SeriesType, Time> | null = null;
  private _chart: IChartApiBase<Time> | null = null;

  private readonly _paneView: FootprintImbalancePaneView;

  private _candles: Candle[] = [];
  private _footprintMap: Map<number, FootprintBar> = new Map();
  private _stackedZones: StackedImbalanceZone[] = [];
  private _singleImbalances: SingleImbalanceLine[] = [];
  private _effectiveStep = 0.25;
  private _barXCache: Float64Array = new Float64Array(0);
  private _lastTickScanMs = 0;

  constructor(options?: Partial<FootprintImbalanceChartOptions>) {
    this._options = { ...DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS, ...options };
    this._paneView = new FootprintImbalancePaneView(this);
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

  public paneViews(): readonly IPrimitivePaneView[] {
    if (!this._options.visible) return [];
    return [this._paneView];
  }

  public getOptions(): Readonly<FootprintImbalanceChartOptions> {
    return this._options;
  }

  public getStackedZones(): readonly StackedImbalanceZone[] {
    return this._stackedZones;
  }

  public getSingleImbalances(): readonly SingleImbalanceLine[] {
    return this._singleImbalances;
  }

  public getEffectiveStep(): number {
    return this._effectiveStep;
  }

  public setData(candles: readonly Candle[], footprintMap?: ReadonlyMap<number, FootprintBar>): void {
    this._candles = candles ? [...candles] : [];
    if (footprintMap) {
      this._footprintMap = new Map(footprintMap);
    }
    this.recompute();
    this.requestUpdate();
  }

  public setFootprintBars(bars: readonly FootprintBar[]): void {
    if (!bars || bars.length === 0) return;
    for (let i = 0; i < bars.length; i++) {
      this._footprintMap.set(bars[i].time, bars[i]);
    }
    if (this._candles.length > 0) {
      this.recompute();
      this.requestUpdate();
    }
  }

  public upsertFootprintBar(bar: FootprintBar): void {
    if (!bar) return;
    this._footprintMap.set(bar.time, bar);
    if (this._candles.length === 0) return;

    const now = Date.now();
    const lastBarTime = this._candles[this._candles.length - 1].time;
    if (bar.time < lastBarTime || now - this._lastTickScanMs >= 50) {
      this._lastTickScanMs = now;
      this.recompute();
      this.requestUpdate();
    }
  }

  public updateRealtimeCandle(candle: Candle): void {
    if (!candle) return;
    const len = this._candles.length;
    if (len > 0 && this._candles[len - 1].time === candle.time) {
      this._candles[len - 1] = candle;
      const now = Date.now();
      if (now - this._lastTickScanMs >= 50) {
        this._lastTickScanMs = now;
        this.recompute();
        this.requestUpdate();
      }
      return;
    }

    if (len === 0 || candle.time > this._candles[len - 1].time) {
      this._candles.push(candle);
      if (this._candles.length > 5000) {
        this._candles.splice(0, this._candles.length - 5000);
      }
      this.recompute();
      this.requestUpdate();
    }
  }

  public updateOptions(nextOpts: Partial<FootprintImbalanceChartOptions>): void {
    const prev = this._options;
    const clamped: FootprintImbalanceChartOptions = {
      ...prev,
      ...nextOpts,
      tickSize: Number.isFinite(Number(nextOpts.tickSize ?? prev.tickSize)) && Number(nextOpts.tickSize ?? prev.tickSize) > 0
        ? Number(nextOpts.tickSize ?? prev.tickSize)
        : prev.tickSize,
      ratio1: Math.max(1.0, Math.min(100.0, Number(nextOpts.ratio1 ?? prev.ratio1) || 6.0)),
      ratio2: Math.max(1.0, Math.min(100.0, Number(nextOpts.ratio2 ?? prev.ratio2) || 7.0)),
      ratio3: Math.max(1.0, Math.min(100.0, Number(nextOpts.ratio3 ?? prev.ratio3) || 8.0)),
      minImbalanceVol: Math.max(1, Math.min(9999, Math.round(Number(nextOpts.minImbalanceVol ?? prev.minImbalanceVol) || 2))),
      minStackCount: Math.max(2, Math.min(20, Math.round(Number(nextOpts.minStackCount ?? prev.minStackCount) || 2))),
      minBarsLifetime: Math.max(1, Math.min(50, Math.round(Number(nextOpts.minBarsLifetime ?? prev.minBarsLifetime) || 2))),
      expandBars: Math.max(
        0,
        Math.min(
          500,
          Math.round(
            Number.isFinite(Number(nextOpts.expandBars ?? prev.expandBars))
              ? Number(nextOpts.expandBars ?? prev.expandBars)
              : 5
          )
        )
      ),
      priceStep: Math.max(
        0,
        Math.min(
          100,
          Number.isFinite(Number(nextOpts.priceStep ?? prev.priceStep))
            ? Number(nextOpts.priceStep ?? prev.priceStep)
            : 0.25
        )
      ),
      maxHistoryBars: Math.max(50, Math.min(3000, Math.round(Number(nextOpts.maxHistoryBars ?? prev.maxHistoryBars) || 1000))),
    };

    const logicChanged =
      prev.tickSize !== clamped.tickSize ||
      prev.ratio1 !== clamped.ratio1 ||
      prev.ratio2 !== clamped.ratio2 ||
      prev.ratio3 !== clamped.ratio3 ||
      prev.minImbalanceVol !== clamped.minImbalanceVol ||
      prev.skipZeroValues !== clamped.skipZeroValues ||
      prev.showStacked !== clamped.showStacked ||
      prev.minStackCount !== clamped.minStackCount ||
      prev.intersectionMode !== clamped.intersectionMode ||
      prev.showSingles !== clamped.showSingles ||
      prev.priceStep !== clamped.priceStep ||
      prev.maxHistoryBars !== clamped.maxHistoryBars ||
      prev.stackedSellFill !== clamped.stackedSellFill ||
      prev.stackedSellBorder !== clamped.stackedSellBorder ||
      prev.stackedBuyFill !== clamped.stackedBuyFill ||
      prev.stackedBuyBorder !== clamped.stackedBuyBorder ||
      prev.singleSellColor !== clamped.singleSellColor ||
      prev.singleBuyColor !== clamped.singleBuyColor;

    this._options = clamped;
    if (logicChanged && this._candles.length > 0) {
      this.recompute();
    }
    this.requestUpdate();
  }

  public clearOrderflowData(): void {
    this._footprintMap.clear();
    this._stackedZones = [];
    this._singleImbalances = [];
    this.requestUpdate();
  }

  private requestUpdate(): void {
    if (this._attachedParam) {
      this._attachedParam.requestUpdate();
    }
  }

  private recompute(): void {
    const res = scanFootprintImbalances(this._candles, this._footprintMap, this._options);
    this._stackedZones = res.stackedZones;
    this._singleImbalances = res.singleImbalances;
    this._effectiveStep = res.effectiveStep;
  }

  private createCoordinateHelper(width: number): { resolveBarX: (idx: number) => number; barSpacing: number } | null {
    const chart = this._chart;
    const totalBars = this._candles.length;
    if (!chart || totalBars === 0) return null;

    const timeScale = chart.timeScale();
    if (this._barXCache.length < totalBars) {
      this._barXCache = new Float64Array(Math.max(totalBars, 1024));
    }
    this._barXCache.fill(Number.NaN, 0, totalBars);

    let barSpacing = 10.0;
    let anchorIdx = -1;
    let anchorX = 0;

    const logicalRange =
      typeof timeScale.getVisibleLogicalRange === 'function' ? timeScale.getVisibleLogicalRange() : null;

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
          if (diff > 0.5) barSpacing = diff;
        }
        anchorIdx = totalBars - 1;
        anchorX = x1;
      }
    }

    if (anchorIdx === -1 && logicalRange) {
      const midIdx = Math.max(0, Math.min(totalBars - 1, Math.round((logicalRange.from + logicalRange.to) * 0.5)));
      const xMid = timeScale.timeToCoordinate(this._candles[midIdx].time as Time);
      if (xMid !== null && Number.isFinite(xMid)) {
        this._barXCache[midIdx] = xMid;
        anchorIdx = midIdx;
        anchorX = xMid;
      }
      const spanBars = Math.max(1, logicalRange.to - logicalRange.from);
      barSpacing = Math.max(1.5, width / spanBars);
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

  public render(target: CanvasRenderingTarget2D): void {
    const series = this._series;
    if (!this._options.visible || !series || this._candles.length === 0) return;
    if (this._stackedZones.length === 0 && this._singleImbalances.length === 0) return;

    const o = this._options;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      const coordHelper = this.createCoordinateHelper(width);
      if (!coordHelper) return;
      const { resolveBarX, barSpacing } = coordHelper;
      const halfBar = barSpacing * 0.5;
      const halfStep = this._effectiveStep * 0.5;

      const getZoneStartX = (originIdx: number, topPrice: number, bottomPrice: number): number => {
        const xCenter = resolveBarX(originIdx);
        if (o.startAlignment === 'left_edge') return xCenter - halfBar;
        if (o.startAlignment === 'wick_center') return xCenter;
        if (o.startAlignment === 'next_bar') return xCenter + halfBar;

        const bar = this._candles[originIdx];
        if (!bar) return xCenter + halfBar;
        const bodyTop = Math.max(bar.open, bar.close);
        const bodyBottom = Math.min(bar.open, bar.close);
        const isAtBody = bottomPrice <= bodyTop && topPrice >= bodyBottom;
        return isAtBody ? xCenter + halfBar : xCenter;
      };

      const getZoneEndX = (x1: number, isMitigated: boolean, mitigatedIdx: number): number => {
        if (o.expandBars <= 0) {
          const xEnd = isMitigated && mitigatedIdx >= 0 ? resolveBarX(mitigatedIdx) : width;
          return Math.max(x1 + 2, xEnd);
        }

        const targetX = x1 + o.expandBars * barSpacing;
        if (isMitigated && mitigatedIdx >= 0) {
          const mitX = resolveBarX(mitigatedIdx);
          if (mitX > x1) return Math.max(x1 + 2, Math.min(mitX, targetX));
        }
        return Math.max(x1 + 2, targetX);
      };

      ctx.save();

      if (o.showStacked) {
        for (let i = 0; i < this._stackedZones.length; i++) {
          const zone = this._stackedZones[i];
          if (zone.isMitigated && zone.lifetimeBars <= 1) continue;
          if (zone.isMitigated && !o.showMitigated) continue;
          if (zone.isMitigated && zone.lifetimeBars < o.minBarsLifetime) continue;

          const x1 = getZoneStartX(zone.originIdx, zone.topPrice, zone.bottomPrice);
          const x2 = getZoneEndX(x1, zone.isMitigated, zone.mitigatedIdx);
          const yTop = series.priceToCoordinate(zone.topPrice + halfStep);
          const yBottom = series.priceToCoordinate(zone.bottomPrice - halfStep);
          if (yTop === null || yBottom === null || !Number.isFinite(yTop) || !Number.isFinite(yBottom)) continue;

          const rx = Math.min(x1, x2);
          const rw = Math.max(2, Math.abs(x2 - x1));
          const ry = Math.min(yTop, yBottom);
          const rh = Math.max(2, Math.abs(yBottom - yTop));

          if (rx + rw < -20 || rx > width + 20 || ry + rh < -20 || ry > height + 20) continue;

          ctx.fillStyle = zone.fillColor;
          ctx.fillRect(rx, ry, rw, rh);

          if (o.drawZoneBorders && hasNonZeroAlpha(zone.borderColor)) {
            ctx.strokeStyle = zone.borderColor;
            ctx.lineWidth = 1;
            ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(1, rw - 1), Math.max(1, rh - 1));
          }
        }
      }

      if (o.showSingles) {
        ctx.lineWidth = 1;
        for (let i = 0; i < this._singleImbalances.length; i++) {
          const imb = this._singleImbalances[i];
          if (imb.isMitigated && imb.lifetimeBars <= 1) continue;
          if (imb.isMitigated && !o.showMitigated) continue;

          const x1 = getZoneStartX(imb.originIdx, imb.price, imb.price);
          const x2 = getZoneEndX(x1, imb.isMitigated, imb.mitigatedIdx);
          const y = series.priceToCoordinate(imb.price);
          if (y === null || !Number.isFinite(y) || y < -20 || y > height + 20) continue;
          if (Math.max(x1, x2) < -20 || Math.min(x1, x2) > width + 20) continue;

          ctx.strokeStyle = imb.lineColor;
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(Math.max(x1 + 2, x2), y);
          ctx.stroke();
        }
      }

      ctx.restore();
    });
  }
}
