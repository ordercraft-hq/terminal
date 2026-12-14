import type { Candle, OrderBookDepth, OrderBookLevel, TickData } from '../../transport/client';
import type { HeatmapPalettePreset, HeatmapSettings } from '../../store/syncStore';

export interface QuantizedDepthLevel {
  price: number;
  size: number;
  side: 'bid' | 'ask';
}

export interface DepthSnapshotEntry {
  timeMs: number;
  bestBid: number | null;
  bestAsk: number | null;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
}

export interface HeatmapColumn {
  timeMs: number;
  endTimeMs: number;
  bestBid: number | null;
  bestAsk: number | null;
  levels: QuantizedDepthLevel[];
}

export interface TradeEvent {
  timeMs: number;
  price: number;
  volume: number;
  side: 'buy' | 'sell' | 'unknown';
}

export interface TradeBubble {
  timeMs: number;
  price: number;
  volume: number;
  side: 'buy' | 'sell' | 'unknown';
  count: number;
}

export interface PriceTracePoint {
  timeMs: number;
  price: number;
}

export interface BboSnapshotPoint {
  timeMs: number;
  bid: number | null;
  ask: number | null;
}

export interface BboTracePoint {
  timeMs: number;
  bid: number | null;
  ask: number | null;
  lastPrice: number | null;
}

export interface DepthScaleBounds {
  floorSize: number;
  ceilingSize: number;
  maxObserved: number;
}

const MAX_RAW_DEPTH_SNAPSHOTS = 14400;
const MAX_RAW_TRADES = 45000;
const MIN_DEPTH_STORAGE_STEP_MS = 100;

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  return [29, 79, 145];
}

function getPaletteStops(
  preset: HeatmapPalettePreset,
  customLow: string,
  customMid: string,
  customHigh: string
): Array<[number, number, number]> {
  switch (preset) {
    case 'thermal':
      return [
        [7, 11, 26],
        [20, 62, 148],
        [22, 163, 175],
        [245, 158, 11],
        [254, 240, 138],
      ];
    case 'viridis':
      return [
        [24, 15, 61],
        [44, 113, 142],
        [32, 164, 134],
        [143, 215, 68],
        [253, 231, 37],
      ];
    case 'grayscale':
      return [
        [16, 20, 30],
        [59, 66, 84],
        [148, 163, 184],
        [241, 245, 249],
      ];
    case 'custom':
      return [parseHexRgb(customLow), parseHexRgb(customMid), parseHexRgb(customHigh)];
    case 'obsidian':
    default:
      // Dark navy -> slate blue -> deep plum -> crimson highlight
      return [
        [10, 15, 28],
        [20, 42, 74],
        [52, 28, 66],
        [128, 28, 72],
        [224, 56, 108],
      ];
  }
}

/**
 * Builds a 256-entry CSS rgba() color lookup table for instant Canvas heatmap fills.
 * Contrast > 100 boosts faint resting orders via gamma < 1; contrast < 100 suppresses low noise.
 */
export function buildHeatmapColorLUT(settings: Pick<
  HeatmapSettings,
  'palette' | 'customLowColor' | 'customMidColor' | 'customHighColor' | 'contrastPercent' | 'opacityPercent'
>): string[] {
  const stops = getPaletteStops(
    settings.palette,
    settings.customLowColor,
    settings.customMidColor,
    settings.customHighColor
  );
  const contrast = Math.max(10, Math.min(200, settings.contrastPercent || 75));
  // At 100%, gamma ~ 0.9; higher contrast drops gamma to emphasize medium liquidity
  const gamma = Math.max(0.35, Math.min(2.6, 100 / contrast));
  const baseOpacity = Math.max(0.05, Math.min(1, (settings.opacityPercent ?? 90) / 100));

  const lut: string[] = new Array(256);
  lut[0] = 'rgba(0,0,0,0)';

  const numSegs = stops.length - 1;
  for (let i = 1; i < 256; i++) {
    const linear = i / 255;
    const adjusted = Math.pow(linear, gamma);
    const scaled = Math.max(0, Math.min(numSegs, adjusted * numSegs));
    const idx = Math.min(numSegs - 1, Math.floor(scaled));
    const frac = scaled - idx;
    const c0 = stops[idx];
    const c1 = stops[idx + 1];
    const r = Math.round(c0[0] + (c1[0] - c0[0]) * frac);
    const g = Math.round(c0[1] + (c1[1] - c0[1]) * frac);
    const b = Math.round(c0[2] + (c1[2] - c0[2]) * frac);
    // Keep low/normal liquidity subtle so price trace & trade bubbles remain crisp
    const alpha = Math.max(0.04, Math.min(1, baseOpacity * (0.10 + 0.90 * Math.pow(linear, 1.35))));
    lut[i] = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  }
  return lut;
}

export function snapPriceToStep(
  price: number,
  step: number,
  mode: 'round' | 'floor' | 'ceil' = 'round'
): number {
  if (!Number.isFinite(price) || !Number.isFinite(step) || step <= 0) return price;
  const ratio = price / step;
  const snapped =
    mode === 'floor'
      ? Math.floor(ratio + 1e-9) * step
      : mode === 'ceil'
      ? Math.ceil(ratio - 1e-9) * step
      : Math.round(ratio) * step;
  const inv = 1 / step;
  if (inv >= 1 && Math.abs(inv - Math.round(inv)) < 1e-6) {
    return Math.round(snapped * inv) / Math.round(inv);
  }
  const factor = 1e8;
  return Math.round(snapped * factor) / factor;
}

export function normalizeDepthTimeMs(depth: OrderBookDepth, fallbackMs = Date.now()): number {
  if (depth.time_ms && depth.time_ms > 0) return depth.time_ms;
  if (depth.time && depth.time > 0) return depth.time * 1000;
  return fallbackMs;
}

export function normalizeTickTimeMs(tick: TickData): number {
  if (tick.time_nano && tick.time_nano > 0) {
    return Math.floor(tick.time_nano / 1_000_000);
  }
  if (tick.time && tick.time > 0) {
    return tick.time > 1e11 ? tick.time : tick.time * 1000;
  }
  return Date.now();
}

export function normalizeTickSide(side: string | undefined): 'buy' | 'sell' | 'unknown' {
  const s = (side || '').toLowerCase();
  if (s === 'buy' || s === 'bid' || s === 'ask_lift') return 'buy';
  if (s === 'sell' || s === 'ask' || s === 'bid_hit') return 'sell';
  return 'unknown';
}

/**
 * Combines bid & ask orderbook levels, optionally grouping by a custom tick step,
 * and caps each side to `domLevelsCount` closest levels around best Bid/Ask.
 */
export function aggregateDepthLevels(
  bids: readonly OrderBookLevel[],
  asks: readonly OrderBookLevel[],
  domLevelsCount: number,
  groupStep: number | null
): QuantizedDepthLevel[] {
  const cap = Math.max(10, Math.min(1000, Math.round(domLevelsCount || 250)));
  const out: QuantizedDepthLevel[] = [];

  if (groupStep && groupStep > 0) {
    const bidMap = new Map<number, number>();
    for (let i = 0; i < bids.length; i++) {
      const lv = bids[i];
      if (!lv || lv.size <= 0 || !Number.isFinite(lv.price)) continue;
      const p = snapPriceToStep(lv.price, groupStep, 'floor');
      bidMap.set(p, (bidMap.get(p) || 0) + lv.size);
    }
    const sortedBidPrices = Array.from(bidMap.keys()).sort((a, b) => b - a);
    const bidLen = Math.min(cap, sortedBidPrices.length);
    for (let i = 0; i < bidLen; i++) {
      const p = sortedBidPrices[i];
      out.push({ price: p, size: bidMap.get(p)!, side: 'bid' });
    }

    const askMap = new Map<number, number>();
    for (let i = 0; i < asks.length; i++) {
      const lv = asks[i];
      if (!lv || lv.size <= 0 || !Number.isFinite(lv.price)) continue;
      const p = snapPriceToStep(lv.price, groupStep, 'ceil');
      askMap.set(p, (askMap.get(p) || 0) + lv.size);
    }
    const sortedAskPrices = Array.from(askMap.keys()).sort((a, b) => a - b);
    const askLen = Math.min(cap, sortedAskPrices.length);
    for (let i = 0; i < askLen; i++) {
      const p = sortedAskPrices[i];
      out.push({ price: p, size: askMap.get(p)!, side: 'ask' });
    }
    return out;
  }

  // Ungrouped: sort descending bids / ascending asks and keep top N levels closest to BBO
  const cleanBids = bids.filter((lv) => lv && lv.size > 0 && Number.isFinite(lv.price));
  if (cleanBids.length > 1 && cleanBids[0].price < cleanBids[1].price) {
    cleanBids.sort((a, b) => b.price - a.price);
  }
  const bidLen = Math.min(cap, cleanBids.length);
  for (let i = 0; i < bidLen; i++) {
    out.push({ price: cleanBids[i].price, size: cleanBids[i].size, side: 'bid' });
  }

  const cleanAsks = asks.filter((lv) => lv && lv.size > 0 && Number.isFinite(lv.price));
  if (cleanAsks.length > 1 && cleanAsks[0].price > cleanAsks[1].price) {
    cleanAsks.sort((a, b) => a.price - b.price);
  }
  const askLen = Math.min(cap, cleanAsks.length);
  for (let i = 0; i < askLen; i++) {
    out.push({ price: cleanAsks[i].price, size: cleanAsks[i].size, side: 'ask' });
  }

  return out;
}

/**
 * Computes floor & ceiling liquidity bounds using percentile cut-offs in Auto mode,
 * or fixed contract thresholds in Manual mode.
 */
export function computeDepthScaleBounds(
  columns: readonly HeatmapColumn[],
  settings: Pick<
    HeatmapSettings,
    'scalingMode' | 'manualMaxDepthSize' | 'lowerCutoffPercent' | 'upperCutoffPercent'
  >
): DepthScaleBounds {
  const lowPct = Math.max(0, Math.min(95, settings.lowerCutoffPercent ?? 2)) / 100;
  const highPct = Math.max(lowPct + 0.05, Math.min(1, (settings.upperCutoffPercent ?? 92) / 100));

  if (settings.scalingMode === 'manual') {
    const manualMax = Math.max(1, settings.manualMaxDepthSize || 200);
    return {
      floorSize: manualMax * lowPct,
      ceilingSize: Math.max(manualMax * lowPct + 1e-6, manualMax * highPct),
      maxObserved: manualMax,
    };
  }

  // Sample resting level sizes cleanly across visible columns
  const sizes: number[] = [];
  const colStride = Math.max(1, Math.floor(columns.length / 180));
  for (let i = 0; i < columns.length; i += colStride) {
    const lvls = columns[i].levels;
    for (let j = 0; j < lvls.length; j++) {
      if (lvls[j].size > 0) sizes.push(lvls[j].size);
    }
  }

  if (sizes.length === 0) {
    return { floorSize: 0, ceilingSize: 100, maxObserved: 100 };
  }

  sizes.sort((a, b) => a - b);
  const maxObserved = sizes[sizes.length - 1];
  const lowIdx = Math.min(sizes.length - 1, Math.floor(lowPct * (sizes.length - 1)));
  const highIdx = Math.min(sizes.length - 1, Math.floor(highPct * (sizes.length - 1)));
  const floorSize = lowPct <= 0 ? 0 : sizes[lowIdx];
  const ceilingSize = Math.max(floorSize + 1e-6, sizes[highIdx]);

  return { floorSize, ceilingSize, maxObserved };
}

/**
 * Coalesces multi-fill sweep executions occurring in the same short window & price/side
 * into crisp volume bubbles, then applies the minimum trade size filter.
 */
export function coalesceTradeBubbles(
  trades: readonly TradeEvent[],
  windowMs: number,
  priceStep: number,
  minTradeSize: number,
  fromMs?: number,
  toMs?: number
): TradeBubble[] {
  if (trades.length === 0) return [];
  const stepMs = Math.max(50, Math.min(500, Math.round(windowMs || 150)));
  const out: TradeBubble[] = [];

  // Map key = bucketMs::side::snappedPrice
  const activeBuckets = new Map<string, TradeBubble>();
  let lastFlushBucket = -1;

  const flushBucket = () => {
    for (const b of activeBuckets.values()) {
      if (b.volume >= minTradeSize) {
        out.push(b);
      }
    }
    activeBuckets.clear();
  };

  for (let i = 0; i < trades.length; i++) {
    const tk = trades[i];
    if (fromMs !== undefined && tk.timeMs < fromMs) continue;
    if (toMs !== undefined && tk.timeMs > toMs) break;
    if (tk.volume <= 0 || !Number.isFinite(tk.price)) continue;

    const bucketMs = Math.floor(tk.timeMs / stepMs) * stepMs;
    if (lastFlushBucket !== -1 && bucketMs !== lastFlushBucket) {
      flushBucket();
    }
    lastFlushBucket = bucketMs;

    const snappedP = priceStep > 0 ? snapPriceToStep(tk.price, priceStep) : tk.price;
    const key = `${tk.side}:${snappedP}`;
    const existing = activeBuckets.get(key);
    if (existing) {
      const nextVol = existing.volume + tk.volume;
      existing.price = (existing.price * existing.volume + tk.price * tk.volume) / nextVol;
      existing.volume = nextVol;
      existing.count += 1;
      existing.timeMs = tk.timeMs;
    } else {
      activeBuckets.set(key, {
        timeMs: tk.timeMs,
        price: tk.price,
        volume: tk.volume,
        side: tk.side,
        count: 1,
      });
    }
  }
  flushBucket();
  return out;
}

export class HeatmapDataModel {
  private depthSnapshots: DepthSnapshotEntry[] = [];
  private trades: TradeEvent[] = [];
  private priceTracePoints: PriceTracePoint[] = [];
  private bboTracePoints: BboSnapshotPoint[] = [];
  private inferredTickSize = 0.25;
  private bestBid: number | null = null;
  private bestAsk: number | null = null;
  private lastPrice: number | null = null;
  private cachedColumnsStepMs = -1;
  private cachedDomLevels = -1;
  private cachedGroupStep: number | null = -1;
  private cachedColumns: HeatmapColumn[] = [];
  private dirty = true;

  public clear(): void {
    this.depthSnapshots = [];
    this.trades = [];
    this.priceTracePoints = [];
    this.bboTracePoints = [];
    this.bestBid = null;
    this.bestAsk = null;
    this.lastPrice = null;
    this.cachedColumns = [];
    this.dirty = true;
  }

  public seedHistory(
    depths: readonly OrderBookDepth[],
    ticks: readonly TickData[],
    fallbackCandles: readonly Candle[],
    historyDepthSec: number
  ): void {
    this.clear();
    const cutoffMs = Date.now() - Math.max(300, historyDepthSec) * 1000;

    if (ticks.length > 0) {
      const sortedTicks = [...ticks].sort((a, b) => normalizeTickTimeMs(a) - normalizeTickTimeMs(b));
      for (let i = 0; i < sortedTicks.length; i++) {
        this.ingestTickInternal(sortedTicks[i], cutoffMs, false);
      }
    } else if (fallbackCandles.length > 0) {
      for (let i = 0; i < fallbackCandles.length; i++) {
        const c = fallbackCandles[i];
        const tMs = c.time > 1e11 ? c.time : c.time * 1000;
        if (tMs >= cutoffMs && Number.isFinite(c.close)) {
          this.appendPricePoint(tMs, c.close);
          this.lastPrice = c.close;
        }
      }
    }

    const sortedDepths = [...depths].sort((a, b) => normalizeDepthTimeMs(a) - normalizeDepthTimeMs(b));
    for (let i = 0; i < sortedDepths.length; i++) {
      this.ingestDepthInternal(sortedDepths[i], cutoffMs, false);
    }

    this.recomputeInferredTickSize();
    this.dirty = true;
  }

  private appendPricePoint(timeMs: number, price: number): void {
    const n = this.priceTracePoints.length;
    if (n === 0 || timeMs > this.priceTracePoints[n - 1].timeMs) {
      this.priceTracePoints.push({ timeMs, price });
    } else {
      // Equal timestamps overwrite latest price at same ms so line never zigzags backwards
      this.priceTracePoints[n - 1].price = price;
    }
    if (this.priceTracePoints.length > MAX_RAW_TRADES) {
      this.priceTracePoints.splice(0, this.priceTracePoints.length - MAX_RAW_TRADES);
    }
  }

  private appendBboPoint(timeMs: number, bid: number | null, ask: number | null): void {
    const n = this.bboTracePoints.length;
    if (n === 0 || timeMs > this.bboTracePoints[n - 1].timeMs) {
      this.bboTracePoints.push({ timeMs, bid, ask });
    } else {
      const tail = this.bboTracePoints[n - 1];
      if (bid !== null) tail.bid = bid;
      if (ask !== null) tail.ask = ask;
    }
    if (this.bboTracePoints.length > MAX_RAW_DEPTH_SNAPSHOTS) {
      this.bboTracePoints.splice(0, this.bboTracePoints.length - MAX_RAW_DEPTH_SNAPSHOTS);
    }
  }

  public addDepth(depth: OrderBookDepth, historyDepthSec: number): void {
    const cutoffMs = Date.now() - Math.max(300, historyDepthSec) * 1000;
    this.ingestDepthInternal(depth, cutoffMs, true);
    if (this.depthSnapshots.length <= 3) {
      this.recomputeInferredTickSize();
    }
    this.dirty = true;
  }

  public addTick(tick: TickData, historyDepthSec: number): void {
    const cutoffMs = Date.now() - Math.max(300, historyDepthSec) * 1000;
    this.ingestTickInternal(tick, cutoffMs, true);
    this.dirty = true;
  }

  private ingestDepthInternal(depth: OrderBookDepth, cutoffMs: number, isLive: boolean): void {
    let timeMs = normalizeDepthTimeMs(depth);
    if (isLive && this.bboTracePoints.length > 0) {
      const lastBboMs = this.bboTracePoints[this.bboTracePoints.length - 1].timeMs;
      if (timeMs < lastBboMs) {
        timeMs = lastBboMs;
      }
    }
    const bids = Array.isArray(depth.bids) ? depth.bids.filter((b) => b && b.size > 0 && Number.isFinite(b.price)) : [];
    const asks = Array.isArray(depth.asks) ? depth.asks.filter((a) => a && a.size > 0 && Number.isFinite(a.price)) : [];
    if (bids.length > 1 && bids[0].price < bids[1].price) bids.sort((a, b) => b.price - a.price);
    if (asks.length > 1 && asks[0].price > asks[1].price) asks.sort((a, b) => a.price - b.price);

    const bestBid = bids.length > 0 ? bids[0].price : this.bestBid;
    const bestAsk = asks.length > 0 ? asks[0].price : this.bestAsk;
    if (bestBid !== null) this.bestBid = bestBid;
    if (bestAsk !== null) this.bestAsk = bestAsk;
    if (this.lastPrice === null && bestBid !== null && bestAsk !== null) {
      this.lastPrice = (bestBid + bestAsk) / 2;
    }

    const bucketMs = Math.floor(timeMs / MIN_DEPTH_STORAGE_STEP_MS) * MIN_DEPTH_STORAGE_STEP_MS;
    const entry: DepthSnapshotEntry = {
      timeMs: bucketMs,
      bestBid,
      bestAsk,
      bids,
      asks,
    };

    const n = this.depthSnapshots.length;
    if (n > 0 && this.depthSnapshots[n - 1].timeMs >= bucketMs) {
      this.depthSnapshots[n - 1] = entry;
    } else {
      this.depthSnapshots.push(entry);
      if (this.depthSnapshots.length > MAX_RAW_DEPTH_SNAPSHOTS) {
        this.depthSnapshots.splice(0, this.depthSnapshots.length - MAX_RAW_DEPTH_SNAPSHOTS);
      }
    }

    // Prune older snapshots cleanly when array is sizeable
    if (this.depthSnapshots.length > 50 && this.depthSnapshots[0].timeMs < cutoffMs) {
      let cutIdx = 0;
      while (cutIdx < this.depthSnapshots.length - 1 && this.depthSnapshots[cutIdx].timeMs < cutoffMs) {
        cutIdx++;
      }
      if (cutIdx > 0) {
        this.depthSnapshots.splice(0, cutIdx);
      }
    }

    this.appendBboPoint(timeMs, bestBid, bestAsk);
    if (this.bboTracePoints.length > 100 && this.bboTracePoints[0].timeMs < cutoffMs) {
      let cutIdx = 0;
      while (cutIdx < this.bboTracePoints.length - 1 && this.bboTracePoints[cutIdx].timeMs < cutoffMs) {
        cutIdx++;
      }
      if (cutIdx > 0) this.bboTracePoints.splice(0, cutIdx);
    }
  }

  private ingestTickInternal(tick: TickData, cutoffMs: number, isLive: boolean): void {
    if (!Number.isFinite(tick.price) || tick.price <= 0) return;
    let timeMs = normalizeTickTimeMs(tick);
    if (isLive && this.priceTracePoints.length > 0) {
      const lastTraceMs = this.priceTracePoints[this.priceTracePoints.length - 1].timeMs;
      if (timeMs < lastTraceMs && lastTraceMs - timeMs <= 5000) {
        // Clamp minor live clock skew / missing quote timestamp dips monotonically forward
        timeMs = lastTraceMs;
      }
    }
    const side = normalizeTickSide(tick.side);
    const volume = Math.max(0, Number(tick.volume) || 0);
    this.lastPrice = tick.price;

    const ev: TradeEvent = {
      timeMs,
      price: tick.price,
      volume,
      side,
    };
    const n = this.trades.length;
    if (n === 0 || timeMs >= this.trades[n - 1].timeMs) {
      this.trades.push(ev);
    } else {
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.trades[mid].timeMs <= timeMs) lo = mid + 1;
        else hi = mid;
      }
      this.trades.splice(lo, 0, ev);
    }

    if (this.trades.length > MAX_RAW_TRADES) {
      this.trades.splice(0, this.trades.length - MAX_RAW_TRADES);
    }
    if (this.trades.length > 100 && this.trades[0].timeMs < cutoffMs) {
      let cutIdx = 0;
      while (cutIdx < this.trades.length - 1 && this.trades[cutIdx].timeMs < cutoffMs) {
        cutIdx++;
      }
      if (cutIdx > 0) this.trades.splice(0, cutIdx);
    }

    if (isLive && this.priceTracePoints.length > 0 && timeMs < this.priceTracePoints[this.priceTracePoints.length - 1].timeMs) {
      // Out-of-order late arrival >5s old: insert cleanly into priceTracePoints
      let lo = 0;
      let hi = this.priceTracePoints.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.priceTracePoints[mid].timeMs <= timeMs) lo = mid + 1;
        else hi = mid;
      }
      this.priceTracePoints.splice(lo, 0, { timeMs, price: tick.price });
    } else {
      this.appendPricePoint(timeMs, tick.price);
    }
    if (this.priceTracePoints.length > 100 && this.priceTracePoints[0].timeMs < cutoffMs) {
      let cutIdx = 0;
      while (cutIdx < this.priceTracePoints.length - 1 && this.priceTracePoints[cutIdx].timeMs < cutoffMs) {
        cutIdx++;
      }
      if (cutIdx > 0) this.priceTracePoints.splice(0, cutIdx);
    }
  }

  private recomputeInferredTickSize(): void {
    let minDiff = Infinity;
    const snap = this.depthSnapshots[this.depthSnapshots.length - 1];
    if (snap) {
      for (let i = 1; i < Math.min(snap.bids.length, 30); i++) {
        const d = Math.abs(snap.bids[i - 1].price - snap.bids[i].price);
        if (d > 1e-8 && d < minDiff) minDiff = d;
      }
      for (let i = 1; i < Math.min(snap.asks.length, 30); i++) {
        const d = Math.abs(snap.asks[i].price - snap.asks[i - 1].price);
        if (d > 1e-8 && d < minDiff) minDiff = d;
      }
    }
    if (!Number.isFinite(minDiff) || minDiff === Infinity) {
      for (let i = 1; i < Math.min(this.trades.length, 100); i++) {
        const d = Math.abs(this.trades[i].price - this.trades[i - 1].price);
        if (d > 1e-8 && d < minDiff) minDiff = d;
      }
    }
    if (Number.isFinite(minDiff) && minDiff > 0) {
      this.inferredTickSize = Number(minDiff.toPrecision(6));
    }
  }

  public getEffectiveTickSize(settings: Pick<HeatmapSettings, 'useCustomTickSize' | 'customTickSize'>): number {
    if (settings.useCustomTickSize && settings.customTickSize > 0) {
      return settings.customTickSize;
    }
    return this.inferredTickSize;
  }

  public getColumns(
    settings: Pick<HeatmapSettings, 'columnStepMs' | 'domLevelsCount' | 'useCustomTickSize' | 'customTickSize'>
  ): HeatmapColumn[] {
    const stepMs = Math.max(100, settings.columnStepMs || 500);
    const domCount = Math.max(20, Math.min(1000, settings.domLevelsCount || 250));
    const groupStep = settings.useCustomTickSize && settings.customTickSize > 0 ? settings.customTickSize : null;

    if (
      !this.dirty &&
      this.cachedColumnsStepMs === stepMs &&
      this.cachedDomLevels === domCount &&
      this.cachedGroupStep === groupStep
    ) {
      return this.cachedColumns;
    }

    const cols: HeatmapColumn[] = [];
    for (let i = 0; i < this.depthSnapshots.length; i++) {
      const snap = this.depthSnapshots[i];
      const bucketMs = Math.floor(snap.timeMs / stepMs) * stepMs;
      const levels = aggregateDepthLevels(snap.bids, snap.asks, domCount, groupStep);
      const prev = cols[cols.length - 1];
      if (prev && prev.timeMs === bucketMs) {
        prev.bestBid = snap.bestBid;
        prev.bestAsk = snap.bestAsk;
        prev.levels = levels;
      } else {
        if (prev) {
          prev.endTimeMs = bucketMs;
        }
        cols.push({
          timeMs: bucketMs,
          endTimeMs: bucketMs + stepMs,
          bestBid: snap.bestBid,
          bestAsk: snap.bestAsk,
          levels,
        });
      }
    }

    this.cachedColumns = cols;
    this.cachedColumnsStepMs = stepMs;
    this.cachedDomLevels = domCount;
    this.cachedGroupStep = groupStep;
    this.dirty = false;
    return cols;
  }

  public getLatestDepth(): DepthSnapshotEntry | null {
    return this.depthSnapshots.length > 0
      ? this.depthSnapshots[this.depthSnapshots.length - 1]
      : null;
  }

  public getTrades(): readonly TradeEvent[] {
    return this.trades;
  }

  public getPriceTracePoints(): readonly PriceTracePoint[] {
    return this.priceTracePoints;
  }

  public getBboTracePoints(): readonly BboSnapshotPoint[] {
    return this.bboTracePoints;
  }

  public getBboStatus(): { bestBid: number | null; bestAsk: number | null; lastPrice: number | null } {
    return {
      bestBid: this.bestBid,
      bestAsk: this.bestAsk,
      lastPrice: this.lastPrice,
    };
  }

  public getTimeBounds(nowMs = Date.now()): { minTimeMs: number; maxTimeMs: number } {
    let minT = Infinity;
    let maxT = -Infinity;
    if (this.depthSnapshots.length > 0) {
      minT = Math.min(minT, this.depthSnapshots[0].timeMs);
      maxT = Math.max(maxT, this.depthSnapshots[this.depthSnapshots.length - 1].timeMs);
    }
    if (this.trades.length > 0) {
      minT = Math.min(minT, this.trades[0].timeMs);
      maxT = Math.max(maxT, this.trades[this.trades.length - 1].timeMs);
    }
    if (this.priceTracePoints.length > 0) {
      minT = Math.min(minT, this.priceTracePoints[0].timeMs);
      maxT = Math.max(maxT, this.priceTracePoints[this.priceTracePoints.length - 1].timeMs);
    }
    if (this.bboTracePoints.length > 0) {
      minT = Math.min(minT, this.bboTracePoints[0].timeMs);
      maxT = Math.max(maxT, this.bboTracePoints[this.bboTracePoints.length - 1].timeMs);
    }
    if (!Number.isFinite(minT) || !Number.isFinite(maxT)) {
      return { minTimeMs: nowMs - 60_000, maxTimeMs: nowMs };
    }
    return { minTimeMs: minT, maxTimeMs: Math.max(maxT, minT + 5000) };
  }

  public getPriceBoundsAroundLive(
    minTimeMs?: number,
    maxTimeMs?: number
  ): { minPrice: number; maxPrice: number } {
    let low = Infinity;
    let high = -Infinity;

    for (let i = 0; i < this.priceTracePoints.length; i++) {
      const pt = this.priceTracePoints[i];
      if (minTimeMs !== undefined && pt.timeMs < minTimeMs) continue;
      if (maxTimeMs !== undefined && pt.timeMs > maxTimeMs) break;
      if (Number.isFinite(pt.price)) {
        if (pt.price < low) low = pt.price;
        if (pt.price > high) high = pt.price;
      }
    }

    for (let i = 0; i < this.bboTracePoints.length; i++) {
      const pt = this.bboTracePoints[i];
      if (minTimeMs !== undefined && pt.timeMs < minTimeMs) continue;
      if (maxTimeMs !== undefined && pt.timeMs > maxTimeMs) break;
      if (pt.bid !== null && Number.isFinite(pt.bid)) {
        if (pt.bid < low) low = pt.bid;
        if (pt.bid > high) high = pt.bid;
      }
      if (pt.ask !== null && Number.isFinite(pt.ask)) {
        if (pt.ask < low) low = pt.ask;
        if (pt.ask > high) high = pt.ask;
      }
    }

    // Include inner depth around current BBO when trace has narrow or zero range
    const latest = this.getLatestDepth();
    if (latest) {
      const levelsCount = Math.min(20, latest.bids.length);
      for (let i = 0; i < levelsCount; i++) {
        const p = latest.bids[i].price;
        if (p < low) low = p;
        if (p > high) high = p;
      }
      const askCount = Math.min(20, latest.asks.length);
      for (let i = 0; i < askCount; i++) {
        const p = latest.asks[i].price;
        if (p < low) low = p;
        if (p > high) high = p;
      }
    }

    if (!Number.isFinite(low) || !Number.isFinite(high)) {
      return { minPrice: 0, maxPrice: 100 };
    }

    const span = Math.max(high - low, this.inferredTickSize * 20, Math.abs(high) * 0.0005);
    const pad = span * 0.18;
    return {
      minPrice: low - pad,
      maxPrice: high + pad,
    };
  }
}
