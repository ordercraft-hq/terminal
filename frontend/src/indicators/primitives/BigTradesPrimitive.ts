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
import type { Candle, TickData } from '../../transport/client';

export type BigTradesOutline = 'circle' | 'square' | 'diamond' | 'none';

export interface BigTradesOptions {
  visible: boolean;
  tickSize: number;

  // General Settings (Big Trades Overlay)
  aggregatePeriodEnabled: boolean;
  aggregatePeriodMs: number;
  aggregateByOrder: boolean;
  outlineChoice: BigTradesOutline;
  maxCircleSize: number;
  minCircleSizeEnabled: boolean;
  minCircleSize: number;
  maxSizeLimitEnabled: boolean;
  maxSizeLimit: number;
  maxDaysEnabled: boolean;
  maxDays: number;
  minTradeSize: number;

  // @Ask Trades Styling
  askTextColor: string;
  askFillColor: string;
  askFontFamily: string;
  askFontSize: number; // points (pt), 8pt default

  // @Bid Trades Styling
  bidTextColor: string;
  bidFillColor: string;
  bidFontFamily: string;
  bidFontSize: number; // points (pt), 8pt default

  // Opacity
  opacityPercent: number;
}

export const DEFAULT_BIG_TRADES_OPTIONS: BigTradesOptions = {
  visible: true,
  tickSize: 0.25,

  aggregatePeriodEnabled: true,
  aggregatePeriodMs: 10,
  aggregateByOrder: false,
  outlineChoice: 'circle',
  maxCircleSize: 20,
  minCircleSizeEnabled: true,
  minCircleSize: 15,
  maxSizeLimitEnabled: false,
  maxSizeLimit: 6,
  maxDaysEnabled: true,
  maxDays: 10,
  minTradeSize: 25.0,

  askTextColor: '#FFFFFF',
  askFillColor: '#4CAF50',
  askFontFamily: 'Inter',
  askFontSize: 8,

  bidTextColor: '#FFFFFF',
  bidFillColor: '#8238A6',
  bidFontFamily: 'Inter',
  bidFontSize: 8,

  opacityPercent: 100,
};

export interface RawTickRecord {
  timeMs: number;
  price: number;
  size: number;
  isAsk: boolean;
  orderId: string;
}

export interface BigTradePrint {
  timeMs: number;
  timeSec: number;
  price: number;
  size: number;
  isAsk: boolean;
  barIdx: number;
}

export interface PendingCluster {
  startTimeMs: number;
  lastTimeMs: number;
  price: number;
  size: number;
  isAsk: boolean;
  orderId: string;
  emittedTrade: BigTradePrint | null;
}

const MAX_STORED_RAW_TICKS = 1000000;
const MS_PER_DAY = 86_400_000;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function normalizeOutlineChoice(val: unknown): BigTradesOutline {
  if (typeof val === 'number') {
    if (val === 1) return 'square';
    if (val === 2) return 'diamond';
    if (val === 3) return 'none';
    return 'circle';
  }
  const s = String(val ?? 'circle').trim().toLowerCase();
  if (s === 'square' || s === '1') return 'square';
  if (s === 'diamond' || s === '2') return 'diamond';
  if (s === 'none' || s === '3') return 'none';
  return 'circle';
}

export function normalizeBigTradesOptions(opts: Partial<BigTradesOptions>, base: BigTradesOptions = DEFAULT_BIG_TRADES_OPTIONS): BigTradesOptions {
  const aggMsRaw = Number(opts.aggregatePeriodMs ?? base.aggregatePeriodMs);
  const maxCircRaw = Number(opts.maxCircleSize ?? base.maxCircleSize);
  const minCircRaw = Number(opts.minCircleSize ?? base.minCircleSize);
  const maxSizeRaw = Number(opts.maxSizeLimit ?? base.maxSizeLimit);
  const maxDaysRaw = Number(opts.maxDays ?? base.maxDays);
  const minTradeRaw = Number(opts.minTradeSize ?? base.minTradeSize);
  const askPtRaw = Number(opts.askFontSize ?? base.askFontSize);
  const bidPtRaw = Number(opts.bidFontSize ?? base.bidFontSize);
  const opacityRaw = Number(opts.opacityPercent ?? base.opacityPercent);
  const tsRaw = Number(opts.tickSize ?? base.tickSize);

  return {
    visible: opts.visible !== undefined ? Boolean(opts.visible) : base.visible,
    tickSize: Number.isFinite(tsRaw) && tsRaw > 0 ? tsRaw : base.tickSize,
    aggregatePeriodEnabled: opts.aggregatePeriodEnabled !== undefined ? Boolean(opts.aggregatePeriodEnabled) : base.aggregatePeriodEnabled,
    aggregatePeriodMs: Number.isFinite(aggMsRaw) ? clamp(Math.round(aggMsRaw), 1, 60000) : base.aggregatePeriodMs,
    aggregateByOrder: opts.aggregateByOrder !== undefined ? Boolean(opts.aggregateByOrder) : base.aggregateByOrder,
    outlineChoice: opts.outlineChoice !== undefined ? normalizeOutlineChoice(opts.outlineChoice) : base.outlineChoice,
    maxCircleSize: Number.isFinite(maxCircRaw) ? clamp(Math.round(maxCircRaw), 4, 150) : base.maxCircleSize,
    minCircleSizeEnabled: opts.minCircleSizeEnabled !== undefined ? Boolean(opts.minCircleSizeEnabled) : base.minCircleSizeEnabled,
    minCircleSize: Number.isFinite(minCircRaw) ? clamp(Math.round(minCircRaw), 4, 150) : base.minCircleSize,
    maxSizeLimitEnabled: opts.maxSizeLimitEnabled !== undefined ? Boolean(opts.maxSizeLimitEnabled) : base.maxSizeLimitEnabled,
    maxSizeLimit: Number.isFinite(maxSizeRaw) ? clamp(Math.round(maxSizeRaw), 1, 1000000) : base.maxSizeLimit,
    maxDaysEnabled: opts.maxDaysEnabled !== undefined ? Boolean(opts.maxDaysEnabled) : base.maxDaysEnabled,
    maxDays: Number.isFinite(maxDaysRaw) ? clamp(Math.round(maxDaysRaw), 1, 365) : base.maxDays,
    minTradeSize: Number.isFinite(minTradeRaw) ? clamp(minTradeRaw, 1.0, 1000000.0) : base.minTradeSize,
    askTextColor: (opts.askTextColor || base.askTextColor).trim() || '#FFFFFF',
    askFillColor: (opts.askFillColor || base.askFillColor).trim() || '#4CAF50',
    askFontFamily: (opts.askFontFamily ?? base.askFontFamily).trim() || 'Inter',
    askFontSize: Number.isFinite(askPtRaw) ? clamp(Math.round(askPtRaw), 6, 36) : base.askFontSize,
    bidTextColor: (opts.bidTextColor || base.bidTextColor).trim() || '#FFFFFF',
    bidFillColor: (opts.bidFillColor || base.bidFillColor).trim() || '#8238A6',
    bidFontFamily: (opts.bidFontFamily ?? base.bidFontFamily).trim() || 'Inter',
    bidFontSize: Number.isFinite(bidPtRaw) ? clamp(Math.round(bidPtRaw), 6, 36) : base.bidFontSize,
    opacityPercent: Number.isFinite(opacityRaw) ? clamp(Math.round(opacityRaw), 5, 100) : base.opacityPercent,
  };
}

export function extractTickTimeMs(tick: Pick<TickData, 'time' | 'time_nano'>): number {
  if (typeof tick.time_nano === 'number' && Number.isFinite(tick.time_nano) && tick.time_nano > 0) {
    return Math.floor(tick.time_nano / 1_000_000);
  }
  return Math.floor(tick.time * 1000);
}

export function resolveTickIsAsk(
  side: string | undefined,
  price: number,
  prevPrice: number,
  prevIsAsk: boolean
): boolean {
  const s = (side || '').trim().toLowerCase();
  if (s === 'buy' || s === 'ask' || s === 'b') return true;
  if (s === 'sell' || s === 'bid' || s === 's') return false;
  if (prevPrice > 0) {
    if (price > prevPrice) return true;
    if (price < prevPrice) return false;
  }
  return prevIsAsk;
}

export function normalizeTickRecords(ticks: readonly TickData[]): RawTickRecord[] {
  if (!ticks || ticks.length === 0) return [];
  const raw: Array<{ idx: number; timeMs: number; tick: TickData }> = new Array(ticks.length);
  for (let i = 0; i < ticks.length; i++) {
    raw[i] = { idx: i, timeMs: extractTickTimeMs(ticks[i]), tick: ticks[i] };
  }
  raw.sort((a, b) => (a.timeMs !== b.timeMs ? a.timeMs - b.timeMs : a.idx - b.idx));

  const out: RawTickRecord[] = [];
  let prevPrice = 0;
  let prevIsAsk = true;
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i].tick;
    if (!Number.isFinite(t.price) || !Number.isFinite(t.volume) || t.volume <= 0) continue;
    const isAsk = resolveTickIsAsk(t.side, t.price, prevPrice, prevIsAsk);
    prevPrice = t.price;
    prevIsAsk = isAsk;
    out.push({
      timeMs: raw[i].timeMs,
      price: t.price,
      size: t.volume,
      isAsk,
      orderId: t.order_id ? String(t.order_id) : '',
    });
  }
  return out;
}

export function passesSizeFilter(size: number, opts: Pick<BigTradesOptions, 'minTradeSize' | 'maxSizeLimitEnabled' | 'maxSizeLimit'>): boolean {
  if (size < opts.minTradeSize) return false;
  if (opts.maxSizeLimitEnabled && size > opts.maxSizeLimit) return false;
  return true;
}

export function canAggregateTicks(
  cluster: PendingCluster,
  tick: RawTickRecord,
  priceTol: number,
  aggWindowMs: number,
  opts: Pick<BigTradesOptions, 'aggregateByOrder' | 'aggregatePeriodEnabled'>
): boolean {
  if (cluster.isAsk !== tick.isAsk) return false;

  if (
    opts.aggregateByOrder &&
    cluster.orderId.length > 0 &&
    tick.orderId.length > 0 &&
    cluster.orderId === tick.orderId
  ) {
    return true;
  }

  if (!opts.aggregatePeriodEnabled) return false;

  if (Math.abs(tick.price - cluster.price) > priceTol) return false;

  const dt = tick.timeMs - cluster.startTimeMs;
  return dt >= 0 && dt <= aggWindowMs;
}

export function findBarIndexByTime(candles: readonly Candle[], timeSec: number): number {
  const totalBars = candles.length;
  if (totalBars === 0) return -1;

  const oldestTime = Number(candles[0].time);
  if (timeSec < oldestTime) return -1;

  const newestIdx = totalBars - 1;
  const newestTime = Number(candles[newestIdx].time);
  if (timeSec >= newestTime) return newestIdx;

  // Candles are sorted oldest (0) to newest (totalBars - 1)
  let lo = 0;
  let hi = newestIdx;
  let ans = 0;

  while (lo <= hi) {
    const mid = lo + ((hi - lo) >> 1);
    const midTime = Number(candles[mid].time);
    if (midTime <= timeSec) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return ans;
}

export function formatTradeSize(size: number): string {
  if (size >= 10000.0) {
    return `${Number((size / 1000.0).toFixed(1))}K`;
  }
  if (Math.abs(size - Math.round(size)) < 0.001) {
    return `${Math.round(size)}`;
  }
  return `${Number(size.toFixed(2))}`;
}

export function computeTradeDiameter(
  size: number,
  opts: Pick<BigTradesOptions, 'maxCircleSize' | 'minCircleSizeEnabled' | 'minCircleSize' | 'maxSizeLimitEnabled' | 'maxSizeLimit' | 'minTradeSize'>,
  observedMaxTradeSize: number
): number {
  const maxDiam = Math.max(4, opts.maxCircleSize);
  const minDiam = opts.minCircleSizeEnabled
    ? clamp(opts.minCircleSize, 4, maxDiam)
    : Math.max(4, maxDiam * 0.25);

  const maxRefSize =
    opts.maxSizeLimitEnabled && opts.maxSizeLimit > opts.minTradeSize
      ? opts.maxSizeLimit
      : Math.max(opts.minTradeSize * 2.0, observedMaxTradeSize);

  const norm =
    maxRefSize > opts.minTradeSize
      ? clamp((size - opts.minTradeSize) / (maxRefSize - opts.minTradeSize), 0.0, 1.0)
      : 1.0;

  return minDiam + norm * (maxDiam - minDiam);
}

export interface BigTradesBuildResult {
  displayTrades: BigTradePrint[];
  observedMaxTradeSize: number;
  pendingCluster: PendingCluster | null;
}

export function rebuildBigTrades(
  rawHistoricalTicks: readonly RawTickRecord[],
  liveTicks: readonly RawTickRecord[],
  lastHistTickTimeMs: number,
  candles: readonly Candle[],
  opts: BigTradesOptions,
  nowMs: number = Date.now()
): BigTradesBuildResult {
  const displayTrades: BigTradePrint[] = [];
  let observedMaxTradeSize = opts.minTradeSize;
  const priceTol = (opts.tickSize > 0 ? opts.tickSize : 0.0001) * 0.25;
  const aggWindowMs = opts.aggregatePeriodMs;
  const minAllowedMs = opts.maxDaysEnabled ? nowMs - opts.maxDays * MS_PER_DAY : Number.NEGATIVE_INFINITY;

  let pending: PendingCluster | null = null;

  const makePrint = (timeMs: number, price: number, size: number, isAsk: boolean): BigTradePrint => {
    const timeSec = Math.floor(timeMs / 1000);
    return {
      timeMs,
      timeSec,
      price,
      size,
      isAsk,
      barIdx: candles.length > 0 ? findBarIndexByTime(candles, timeSec) : -1,
    };
  };

  const flushPending = (): void => {
    if (!pending) return;
    if (passesSizeFilter(pending.size, opts)) {
      const bt = makePrint(pending.startTimeMs, pending.price, pending.size, pending.isAsk);
      displayTrades.push(bt);
      if (bt.size > observedMaxTradeSize) {
        observedMaxTradeSize = bt.size;
      }
    }
    pending = null;
  };

  const consumeTick = (t: RawTickRecord): void => {
    if (t.timeMs < minAllowedMs) return;

    if (pending && canAggregateTicks(pending, t, priceTol, aggWindowMs, opts)) {
      pending.size += t.size;
      pending.lastTimeMs = t.timeMs;
      return;
    }

    flushPending();

    if (opts.aggregatePeriodEnabled || (opts.aggregateByOrder && t.orderId.length > 0)) {
      pending = {
        startTimeMs: t.timeMs,
        lastTimeMs: t.timeMs,
        price: t.price,
        size: t.size,
        isAsk: t.isAsk,
        orderId: t.orderId,
        emittedTrade: null,
      };
    } else if (passesSizeFilter(t.size, opts)) {
      const bt = makePrint(t.timeMs, t.price, t.size, t.isAsk);
      displayTrades.push(bt);
      if (bt.size > observedMaxTradeSize) {
        observedMaxTradeSize = bt.size;
      }
    }
  };

  for (let i = 0; i < rawHistoricalTicks.length; i++) {
    consumeTick(rawHistoricalTicks[i]);
  }
  for (let i = 0; i < liveTicks.length; i++) {
    if (liveTicks[i].timeMs > lastHistTickTimeMs) {
      consumeTick(liveTicks[i]);
    }
  }

  let livePendingCluster: PendingCluster | null = null;
  if (pending !== null) {
    const tail: PendingCluster = pending;
    if (passesSizeFilter(tail.size, opts)) {
      const bt = makePrint(tail.startTimeMs, tail.price, tail.size, tail.isAsk);
      displayTrades.push(bt);
      tail.emittedTrade = bt;
      if (bt.size > observedMaxTradeSize) {
        observedMaxTradeSize = bt.size;
      }
    }
    livePendingCluster = tail;
  }

  return {
    displayTrades,
    observedMaxTradeSize,
    pendingCluster: livePendingCluster,
  };
}

class BigTradesPaneRenderer implements IPrimitivePaneRenderer {
  private _chart: IChartApiBase<Time> | null = null;
  private _series: ISeriesApi<SeriesType, Time> | null = null;
  private _candles: readonly Candle[] = [];
  private _trades: readonly BigTradePrint[] = [];
  private _observedMaxTradeSize: number = DEFAULT_BIG_TRADES_OPTIONS.minTradeSize;
  private _options: BigTradesOptions = DEFAULT_BIG_TRADES_OPTIONS;
  private _barXCache: Float64Array = new Float64Array(1024);

  public update(
    chart: IChartApiBase<Time> | null,
    series: ISeriesApi<SeriesType, Time> | null,
    candles: readonly Candle[],
    trades: readonly BigTradePrint[],
    observedMaxTradeSize: number,
    options: BigTradesOptions
  ): void {
    this._chart = chart;
    this._series = series;
    this._candles = candles;
    this._trades = trades;
    this._observedMaxTradeSize = observedMaxTradeSize;
    this._options = options;
  }

  public draw(target: CanvasRenderingTarget2D): void {
    const chart = this._chart;
    const series = this._series;
    const o = this._options;
    if (!o.visible || !chart || !series || this._candles.length === 0 || this._trades.length === 0) {
      return;
    }

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      const totalBars = this._candles.length;
      const timeScale = chart.timeScale();
      const logicalRange =
        typeof timeScale.getVisibleLogicalRange === 'function' ? timeScale.getVisibleLogicalRange() : null;

      if (this._barXCache.length < totalBars) {
        this._barXCache = new Float64Array(Math.max(totalBars, 1024));
      }
      this._barXCache.fill(Number.NaN, 0, totalBars);

      let barSpacing = 10.0;
      let anchorIdx = -1;
      let anchorX = 0;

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
        const midIdx = clamp(Math.round((logicalRange.from + logicalRange.to) * 0.5), 0, totalBars - 1);
        const xMid = timeScale.timeToCoordinate(this._candles[midIdx].time as Time);
        if (xMid !== null && Number.isFinite(xMid)) {
          this._barXCache[midIdx] = xMid;
          anchorIdx = midIdx;
          anchorX = xMid;
        }
        const spanBars = Math.max(1, logicalRange.to - logicalRange.from);
        barSpacing = Math.max(1.5, width / spanBars);
      }

      const visLeftIdx = logicalRange ? Math.floor(logicalRange.from) - 3 : 0;
      const visRightIdx = logicalRange ? Math.ceil(logicalRange.to) + 3 : totalBars - 1;

      const resolveBarX = (idx: number): number => {
        const clamped = clamp(idx, 0, totalBars - 1);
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

        const est = clamped < visLeftIdx ? -32 : width + 32;
        this._barXCache[clamped] = est;
        return est;
      };

      const maxDiam = Math.max(4, o.maxCircleSize);
      const alpha = Math.max(10 / 255, Math.min(1, Math.round(o.opacityPercent * 2.55) / 255));
      const askFontPx = Math.round(((o.askFontSize * 96) / 72) * 10) / 10;
      const bidFontPx = Math.round(((o.bidFontSize * 96) / 72) * 10) / 10;
      const askFontStr = `${askFontPx}px "${o.askFontFamily}", Arial, sans-serif`;
      const bidFontStr = `${bidFontPx}px "${o.bidFontFamily}", Arial, sans-serif`;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let lastFont = '';
      let lastFillStyle = '';

      for (let i = 0; i < this._trades.length; i++) {
        const tr = this._trades[i];
        const barIdx = tr.barIdx;
        if (barIdx < 0 || barIdx >= totalBars) continue;
        if (barIdx < visLeftIdx || barIdx > visRightIdx) continue;

        const cx = resolveBarX(barIdx);
        if (!Number.isFinite(cx) || cx < -maxDiam || cx > width + maxDiam) continue;

        const cy = series.priceToCoordinate(tr.price);
        if (cy === null || !Number.isFinite(cy) || cy < -maxDiam || cy > height + maxDiam) continue;

        const diameter = computeTradeDiameter(tr.size, o, this._observedMaxTradeSize);
        const radius = diameter * 0.5;

        const fillColor = tr.isAsk ? o.askFillColor : o.bidFillColor;
        const textColor = tr.isAsk ? o.askTextColor : o.bidTextColor;
        const fontStr = tr.isAsk ? askFontStr : bidFontStr;

        if (o.outlineChoice !== 'none') {
          if (fillColor !== lastFillStyle) {
            ctx.fillStyle = fillColor;
            lastFillStyle = fillColor;
          }
          if (o.outlineChoice === 'circle') {
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.fill();
          } else if (o.outlineChoice === 'square') {
            ctx.fillRect(cx - radius, cy - radius, diameter, diameter);
          } else if (o.outlineChoice === 'diamond') {
            ctx.beginPath();
            ctx.moveTo(cx, cy - radius);
            ctx.lineTo(cx + radius, cy);
            ctx.lineTo(cx, cy + radius);
            ctx.lineTo(cx - radius, cy);
            ctx.closePath();
            ctx.fill();
          }
        }

        if (fontStr !== lastFont) {
          ctx.font = fontStr;
          lastFont = fontStr;
        }
        if (textColor !== lastFillStyle) {
          ctx.fillStyle = textColor;
          lastFillStyle = textColor;
        }
        ctx.fillText(formatTradeSize(tr.size), cx, cy);
      }

      ctx.restore();
    });
  }
}

class BigTradesPaneView implements IPrimitivePaneView {
  private _renderer: BigTradesPaneRenderer = new BigTradesPaneRenderer();

  public update(
    chart: IChartApiBase<Time> | null,
    series: ISeriesApi<SeriesType, Time> | null,
    candles: readonly Candle[],
    trades: readonly BigTradePrint[],
    observedMaxTradeSize: number,
    options: BigTradesOptions
  ): void {
    this._renderer.update(chart, series, candles, trades, observedMaxTradeSize, options);
  }

  public zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }

  public renderer(): IPrimitivePaneRenderer {
    return this._renderer;
  }
}

export class BigTradesPrimitive implements ISeriesPrimitive<Time> {
  private _attachedParams: SeriesAttachedParameter<Time> | null = null;
  private _paneView: BigTradesPaneView = new BigTradesPaneView();
  private _options: BigTradesOptions;

  private _candles: Candle[] = [];
  private _rawHistoricalTicks: RawTickRecord[] = [];
  private _liveTicks: RawTickRecord[] = [];
  private _displayTrades: BigTradePrint[] = [];
  private _livePendingCluster: PendingCluster | null = null;
  private _observedMaxTradeSize: number;
  private _lastHistTickTimeMs: number = Number.NEGATIVE_INFINITY;
  private _lastLivePrice = 0;
  private _lastLiveIsAsk = true;

  constructor(options: Partial<BigTradesOptions> = {}) {
    this._options = normalizeBigTradesOptions(options, DEFAULT_BIG_TRADES_OPTIONS);
    this._observedMaxTradeSize = this._options.minTradeSize;
  }

  public attached(param: SeriesAttachedParameter<Time>): void {
    this._attachedParams = param;
    this.updateViews();
  }

  public detached(): void {
    this._attachedParams = null;
  }

  public paneViews(): readonly IPrimitivePaneView[] {
    return [this._paneView];
  }

  public updateAllViews(): void {
    this.updateViews();
  }

  public getOptions(): BigTradesOptions {
    return this._options;
  }

  public getDisplayTrades(): readonly BigTradePrint[] {
    return this._displayTrades;
  }

  public getObservedMaxTradeSize(): number {
    return this._observedMaxTradeSize;
  }

  public updateOptions(next: Partial<BigTradesOptions>): void {
    const prev = this._options;
    const merged = normalizeBigTradesOptions(next, prev);
    const needRebuild =
      prev.tickSize !== merged.tickSize ||
      prev.aggregatePeriodEnabled !== merged.aggregatePeriodEnabled ||
      prev.aggregatePeriodMs !== merged.aggregatePeriodMs ||
      prev.aggregateByOrder !== merged.aggregateByOrder ||
      prev.maxSizeLimitEnabled !== merged.maxSizeLimitEnabled ||
      prev.maxSizeLimit !== merged.maxSizeLimit ||
      prev.maxDaysEnabled !== merged.maxDaysEnabled ||
      prev.maxDays !== merged.maxDays ||
      prev.minTradeSize !== merged.minTradeSize;

    this._options = merged;

    if (needRebuild) {
      this.rebuildFromCache();
    } else {
      this.updateViews();
    }
    this.requestRedraw();
  }

  public clearTicks(): void {
    this._rawHistoricalTicks = [];
    this._liveTicks = [];
    this._displayTrades = [];
    this._livePendingCluster = null;
    this._observedMaxTradeSize = this._options.minTradeSize;
    this._lastHistTickTimeMs = Number.NEGATIVE_INFINITY;
    this._lastLivePrice = 0;
    this._lastLiveIsAsk = true;
    this.updateViews();
    this.requestRedraw();
  }

  public setData(candles: readonly Candle[]): void {
    this._candles = candles.slice();
    this.reResolveBarIndices();
    this.updateViews();
    this.requestRedraw();
  }

  public updateRealtimeCandle(candle: Candle): void {
    const len = this._candles.length;
    if (len === 0) {
      this._candles.push(candle);
      this.reResolveBarIndices();
      this.updateViews();
      this.requestRedraw();
      return;
    }

    const lastTime = Number(this._candles[len - 1].time);
    const inTime = Number(candle.time);
    if (inTime === lastTime) {
      this._candles[len - 1] = candle;
      this.updateViews();
      this.requestRedraw();
      return;
    }

    if (inTime > lastTime) {
      this._candles.push(candle);
      // Update any recent tail prints whose barIdx should shift onto the newly opened bar
      const newIdx = this._candles.length - 1;
      for (let i = this._displayTrades.length - 1; i >= 0; i--) {
        const tr = this._displayTrades[i];
        if (tr.timeSec >= inTime) {
          tr.barIdx = newIdx;
        } else {
          break;
        }
      }
      this.updateViews();
      this.requestRedraw();
    }
  }

  public setHistoricalTicks(ticks: readonly TickData[], nowMs?: number): void {
    const normalized = normalizeTickRecords(ticks);
    if (normalized.length > MAX_STORED_RAW_TICKS) {
      this._rawHistoricalTicks = normalized.slice(normalized.length - MAX_STORED_RAW_TICKS);
    } else {
      this._rawHistoricalTicks = normalized;
    }
    this._lastHistTickTimeMs =
      this._rawHistoricalTicks.length > 0
        ? this._rawHistoricalTicks[this._rawHistoricalTicks.length - 1].timeMs
        : Number.NEGATIVE_INFINITY;

    if (this._rawHistoricalTicks.length > 0 && this._lastLivePrice <= 0) {
      const last = this._rawHistoricalTicks[this._rawHistoricalTicks.length - 1];
      this._lastLivePrice = last.price;
      this._lastLiveIsAsk = last.isAsk;
    }

    this.rebuildFromCache(nowMs);
    this.updateViews();
    this.requestRedraw();
  }

  public processRealtimeTick(tick: TickData, nowMs?: number): boolean {
    if (!Number.isFinite(tick.price) || !Number.isFinite(tick.volume) || tick.volume <= 0) {
      return false;
    }
    const timeMs = extractTickTimeMs(tick);
    const isAsk = resolveTickIsAsk(tick.side, tick.price, this._lastLivePrice, this._lastLiveIsAsk);
    this._lastLivePrice = tick.price;
    this._lastLiveIsAsk = isAsk;

    const record: RawTickRecord = {
      timeMs,
      price: tick.price,
      size: tick.volume,
      isAsk,
      orderId: tick.order_id ? String(tick.order_id) : '',
    };

    if (this._liveTicks.length >= MAX_STORED_RAW_TICKS) {
      this._liveTicks.splice(0, Math.floor(MAX_STORED_RAW_TICKS * 0.2));
    }
    this._liveTicks.push(record);

    const o = this._options;
    const minAllowedMs = o.maxDaysEnabled ? (nowMs ?? Date.now()) - o.maxDays * MS_PER_DAY : Number.NEGATIVE_INFINITY;
    if (record.timeMs < minAllowedMs) {
      return false;
    }

    const priceTol = (o.tickSize > 0 ? o.tickSize : 0.0001) * 0.25;
    const aggWindowMs = o.aggregatePeriodMs;
    const pending = this._livePendingCluster;

    const createPrint = (pTimeMs: number, price: number, size: number, pIsAsk: boolean): BigTradePrint => {
      const timeSec = Math.floor(pTimeMs / 1000);
      return {
        timeMs: pTimeMs,
        timeSec,
        price,
        size,
        isAsk: pIsAsk,
        barIdx: this._candles.length > 0 ? findBarIndexByTime(this._candles, timeSec) : -1,
      };
    };

    if (pending && canAggregateTicks(pending, record, priceTol, aggWindowMs, o)) {
      pending.size += record.size;
      pending.lastTimeMs = record.timeMs;

      if (passesSizeFilter(pending.size, o)) {
        if (!pending.emittedTrade) {
          const bt = createPrint(pending.startTimeMs, pending.price, pending.size, pending.isAsk);
          this._displayTrades.push(bt);
          pending.emittedTrade = bt;
        } else {
          pending.emittedTrade.size = pending.size;
        }
        if (pending.size > this._observedMaxTradeSize) {
          this._observedMaxTradeSize = pending.size;
        }
        this.updateViews();
        this.requestRedraw();
        return true;
      }

      if (pending.emittedTrade) {
        const idx = this._displayTrades.indexOf(pending.emittedTrade);
        const removedSize = pending.emittedTrade.size;
        if (idx !== -1) {
          this._displayTrades.splice(idx, 1);
        }
        pending.emittedTrade = null;
        if (removedSize >= this._observedMaxTradeSize) {
          let nextMax = o.minTradeSize;
          for (let i = 0; i < this._displayTrades.length; i++) {
            if (this._displayTrades[i].size > nextMax) {
              nextMax = this._displayTrades[i].size;
            }
          }
          this._observedMaxTradeSize = nextMax;
        }
        this.updateViews();
        this.requestRedraw();
        return true;
      }

      return false;
    }

    if (o.aggregatePeriodEnabled || (o.aggregateByOrder && record.orderId.length > 0)) {
      const nextCluster: PendingCluster = {
        startTimeMs: record.timeMs,
        lastTimeMs: record.timeMs,
        price: record.price,
        size: record.size,
        isAsk: record.isAsk,
        orderId: record.orderId,
        emittedTrade: null,
      };
      this._livePendingCluster = nextCluster;

      if (passesSizeFilter(record.size, o)) {
        const bt = createPrint(record.timeMs, record.price, record.size, record.isAsk);
        this._displayTrades.push(bt);
        nextCluster.emittedTrade = bt;
        if (bt.size > this._observedMaxTradeSize) {
          this._observedMaxTradeSize = bt.size;
        }
        this.updateViews();
        this.requestRedraw();
        return true;
      }
      return false;
    }

    this._livePendingCluster = null;
    if (passesSizeFilter(record.size, o)) {
      const bt = createPrint(record.timeMs, record.price, record.size, record.isAsk);
      this._displayTrades.push(bt);
      if (bt.size > this._observedMaxTradeSize) {
        this._observedMaxTradeSize = bt.size;
      }
      this.updateViews();
      this.requestRedraw();
      return true;
    }

    return false;
  }

  private rebuildFromCache(nowMs?: number): void {
    const res = rebuildBigTrades(
      this._rawHistoricalTicks,
      this._liveTicks,
      this._lastHistTickTimeMs,
      this._candles,
      this._options,
      nowMs
    );
    this._displayTrades = res.displayTrades;
    this._observedMaxTradeSize = res.observedMaxTradeSize;
    this._livePendingCluster = res.pendingCluster;
  }

  private reResolveBarIndices(): void {
    if (this._candles.length === 0) {
      for (let i = 0; i < this._displayTrades.length; i++) {
        this._displayTrades[i].barIdx = -1;
      }
      return;
    }
    for (let i = 0; i < this._displayTrades.length; i++) {
      const tr = this._displayTrades[i];
      tr.barIdx = findBarIndexByTime(this._candles, tr.timeSec);
    }
  }

  private updateViews(): void {
    this._paneView.update(
      this._attachedParams?.chart ?? null,
      this._attachedParams?.series ?? null,
      this._candles,
      this._displayTrades,
      this._observedMaxTradeSize,
      this._options
    );
  }

  private requestRedraw(): void {
    try {
      this._attachedParams?.requestUpdate();
    } catch {
      // Ignore if detached
    }
  }
}
