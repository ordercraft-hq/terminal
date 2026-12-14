import type {
  IChartApiBase,
  ISeriesApi,
  SeriesType,
  Time,
  IPriceLine,
  SeriesMarker,
  HistogramData,
  AutoscaleInfoProvider,
  AutoscaleInfo,
} from 'lightweight-charts';
import {
  LineSeries,
  HistogramSeries,
  CandlestickSeries,
  LineType,
  LineStyle,
} from 'lightweight-charts';
import { BandFillPrimitive, type BandPoint } from './primitives/BandFillPrimitive';
import { sanitizeOrderedCandles } from '../components/ChartPane/liveCandleMerge';
import { computeCvdOhlcBars, type CvdIntraBarDeltaExtrema } from './primitives/cvdBars';
import { FootprintPrimitive, type FootprintBar } from './primitives/FootprintPrimitive';
import {
  KzpPrimitive,
  DEFAULT_KZP_OPTIONS,
  ingestKzpSymbolHistory,
  type KzpOptions,
  type KzpLineStyle,
  type KzpPivotLabelPos,
  type KzpExtendPivots,
  type KzpFromSessions,
  type KzpCorner,
  type KzpTableSize,
  type KzpRangeMeasurement,
  type KzpHistoryScope,
  type KzpDowYLoc,
  type KzpDowXLoc,
  type KzpLabelSize,
} from './primitives/KzpPrimitive';
import {
  FootprintImbalanceChartPrimitive,
  DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS,
  type FootprintImbalanceChartOptions,
  type FpIntersectionMode,
  type FpStartAlignment,
} from './primitives/FootprintImbalanceChartPrimitive';
import {
  FvgIfvgPrimitive,
  DEFAULT_FVG_IFVG_OPTIONS,
  type FvgIfvgOptions,
} from './primitives/FvgIfvgPrimitive';
import { isChartTypeSupported } from '../utils/chartTypeSupport';
import {
  BigTradesPrimitive,
  DEFAULT_BIG_TRADES_OPTIONS,
  normalizeOutlineChoice,
  type BigTradesOptions,
} from './primitives/BigTradesPrimitive';
import {
  VpVwapLevelsPrimitive,
  DEFAULT_VP_VWAP_LEVELS_OPTIONS,
  ingestVpVwapSymbolHistory,
  type VpVwapLevelsOptions,
  type VpLineStyle,
  type VpVwapSource,
  type VpBandsCalcMode,
  type VpNodeSensitivity,
  type VpLabelPosition,
  type VpLabelSize,
  type VpHtfResolution,
  type VpVwapSessionsScope,
} from './primitives/VpVwapLevelsPrimitive';
import {
  DiscontinuousLinePaneView,
  type DiscontinuousLineSeriesApi,
  isDiscontinuousPlot,
} from './primitives/DiscontinuousLinePaneView';
import type {
  IndicatorInstance,
  IndicatorPlotDataPoint,
  IndicatorPlotStyle,
  IndicatorBandStyle,
} from './types';
import {
  INDICATOR_REGISTRY,
  isKzpIndicator,
  isCvdIndicator,
  isFootprintImbalanceChartIndicator,
  isFvgIfvgIndicator,
  isBigTradesIndicator,
  isVpVwapLevelsIndicator,
} from './registry';
export {
  isKzpIndicator,
  isCvdIndicator,
  isFootprintImbalanceChartIndicator,
  isFvgIfvgIndicator,
  isBigTradesIndicator,
  isVpVwapLevelsIndicator,
};
import { normalizeIndicatorId } from './migration';
import {
  transport,
  type Candle,
  type IndicatorEvalResponsePayload,
  type IndicatorStreamUpdate,
  type TickData,
} from '../transport/client';
import type { ChartVisualSettings } from '../store/syncStore';

const MAX_CACHED_CANDLES = 5000;
const KZP_HYDRATE_TTL_MS = 5 * 60 * 1000;

interface KzpHydrationEntry {
  last15mAt: number;
  last1hAt: number;
  inflight15m?: Promise<void>;
  inflight1h?: Promise<void>;
}

const KZP_HYDRATION_STATE = new Map<string, KzpHydrationEntry>();

interface VpHydrationEntry {
  lastFetchedAtByRes: Record<string, number>;
  inflightByRes: Record<string, Promise<void> | undefined>;
}

const VP_HYDRATION_STATE = new Map<string, VpHydrationEntry>();

function isIndicatorVisibleOnTimeframe(ind: IndicatorInstance, timeframe: string): boolean {
  const vis = ind.visibility;
  if (!vis) return true;
  const rawTf = (timeframe || '').trim();
  const tf = rawTf.toLowerCase();
  if (tf.endsWith('t')) return vis.ticks !== false;
  if (tf.endsWith('s')) return vis.seconds !== false;
  if (tf.endsWith('h')) return vis.hours !== false;
  if (tf.endsWith('d')) return vis.days !== false;
  if (tf.endsWith('w') || rawTf === '1M' || rawTf === 'M' || tf.includes('mo')) return vis.weeks !== false;
  if (tf.endsWith('m') || (!isNaN(Number(tf)) && Number(tf) > 0)) return vis.minutes !== false;
  return true;
}

function stableSerialize(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',')}}`;
}

export function isVolumeIndicatorType(type: string): boolean {
  return type === 'volume' || type === 'wickra.volume';
}

export const LEGACY_INDICATOR_MIGRATION_MAP: Record<string, string> = {
  volume: 'wickra.volume',
  sma: 'wickra.sma',
  ema: 'wickra.ema',
  wma: 'wickra.wma',
  hma: 'wickra.hma',
  vwap: 'wickra.vwap',
  bollinger_bands: 'wickra.bollinger_bands',
  keltner_channels: 'wickra.keltner_channels',
  supertrend: 'wickra.supertrend',
  parabolic_sar: 'wickra.parabolic_sar',
  rsi: 'wickra.rsi',
  macd: 'wickra.macd',
  stochastic: 'wickra.stochastic',
  stoch_rsi: 'wickra.stoch_rsi',
  atr: 'wickra.atr',
  cci: 'wickra.cci',
  williams_r: 'wickra.williams_r',
  adx: 'wickra.adx',
  obv: 'wickra.obv',
  adl: 'wickra.adl',
  anchored_vwap: 'wickra.anchored_vwap',
  avwap: 'wickra.anchored_vwap',
};

export function getIndicatorLineStyle(style?: 'solid' | 'dashed' | 'dotted'): LineStyle {
  if (style === 'dashed') return LineStyle.Dashed;
  if (style === 'dotted') return LineStyle.Dotted;
  return LineStyle.Solid;
}

export interface ManagedIndicatorEntry {
  instanceId: string;
  indicatorId: string;
  paneIndex: number;
  series: Map<string, ISeriesApi<SeriesType, Time>>;
  bands: Map<string, BandFillPrimitive>;
  bandAttachedSeries?: Map<string, ISeriesApi<SeriesType, Time>>;
  footprints: Map<string, FootprintPrimitive>;
  heatmapCandlesSig?: string;
  optionsCandlesSig?: string;
  kzp: Map<string, KzpPrimitive>;
  kzpCandlesSig?: string;
  cvdIntraBarExtrema?: Map<number, CvdIntraBarDeltaExtrema>;
  cvdCandlesSig?: string;
  footprintImbalance: Map<string, FootprintImbalanceChartPrimitive>;
  fpImbCandlesSig?: string;
  fvgIfvg: Map<string, FvgIfvgPrimitive>;
  fvgIfvgCandlesSig?: string;
  bigTrades: Map<string, BigTradesPrimitive>;
  bigTradesCandlesSig?: string;
  vpVwapLevels: Map<string, VpVwapLevelsPrimitive>;
  vpVwapCandlesSig?: string;
  priceLines: IPriceLine[];
  latestValues: Record<string, number | null>;
  cachedPlots: Record<string, IndicatorPlotDataPoint[]>;
  markers: Map<string, SeriesMarker<Time>[]>;
  autoscaleProviders: Map<string, AutoscaleInfoProvider>;
  latestIndicator?: IndicatorInstance;
  levelsSignature?: string;
  priceLinesHost?: ISeriesApi<SeriesType, Time>;
  appliedStyleSignatures?: Record<string, string>;
}

export interface EvalIndicatorInstancePayload {
  instanceId: string;
  indicatorId: string;
  inputs: Record<string, unknown>;
}

export type EvalResultPayload = IndicatorEvalResponsePayload['results'][number];
export type { IndicatorEvalResponsePayload };

export interface IndicatorBroadcastMessagePayload {
  type: string;
  symbol: string;
  resolution: string;
  time: number;
  plots: Record<string, Record<string, number>>;
}

export interface UniversalIndicatorConnectorOptions {
  onLatestValuesChange?: (values: Record<string, Record<string, number | null>>) => void;
  onPanesAdjusted?: () => void;
}

export class UniversalIndicatorConnector {
  private chart: IChartApiBase<Time>;
  private paneId: string;
  private symbol: string;
  private resolution: string;
  private options: UniversalIndicatorConnectorOptions;

  private managed: Map<string, ManagedIndicatorEntry> = new Map();
  private currentIndicators: IndicatorInstance[] = [];
  private lastCandles: Candle[] = [];
  private mainPaneIndex: number = 0;

  // Multiplexed WebSocket real-time streaming state & eval dirty tracking
  private streamUnsubscribe: (() => void) | null = null;
  private activeStreamSubKey = '';
  private streamRafId: number | null = null;
  private pendingStreamUpdates: Map<number, Record<string, Record<string, number>>> = new Map();
  private lastEvalKeyMap: Map<string, string> = new Map();
  private lastEvalCandlesSig = '';
  private isDestroyed = false;
  private evalEpoch = 0;
  private hudUpdateTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingHudUpdate = false;
  private footprintMap: Map<number, FootprintBar> = new Map();
  private historicalTicks: TickData[] = [];
  private pricePrecision = 2;
  private tickSize = 0.25;

  constructor(
    chart: IChartApiBase<Time>,
    paneId: string,
    symbol: string,
    resolution: string,
    options: UniversalIndicatorConnectorOptions = {}
  ) {
    this.chart = chart;
    this.paneId = paneId;
    this.symbol = symbol;
    this.resolution = resolution;
    this.options = options;
  }

  public updateContext(symbol: string, resolution: string): void {
    const symbolChanged = this.symbol !== symbol;
    const resChanged = this.resolution !== resolution;
    this.symbol = symbol;
    this.resolution = resolution;

    if (symbolChanged || resChanged) {
      this.cancelPendingStreamBatch();
      if (this.streamUnsubscribe) {
        try {
          this.streamUnsubscribe();
        } catch {}
        this.streamUnsubscribe = null;
      }
      this.activeStreamSubKey = '';
      this.lastEvalCandlesSig = '';
      this.clearOrderflowData();
      if (symbolChanged) {
        for (const entry of this.managed.values()) {
          const hasL2 = isChartTypeSupported(this.symbol, 'footprint').supported;
          for (const fvg of entry.fvgIfvg.values()) {
            fvg.updateOptions({ symbol: this.symbol, tickSize: this.tickSize, hasL2Data: hasL2 });
          }
        }
      }
      for (const entry of this.managed.values()) {
        for (const kzp of entry.kzp.values()) {
          kzp.updateOptions({ symbol: this.symbol, resolution: this.resolution });
        }
        for (const vp of entry.vpVwapLevels.values()) {
          vp.updateOptions({ symbol: this.symbol, resolution: this.resolution, tickSize: this.tickSize });
        }
      }
    }
  }

  public setTickSize(tickSize: number): void {
    const clean = Number.isFinite(tickSize) && tickSize > 0 ? tickSize : 0.25;
    if (this.tickSize === clean) return;
    this.tickSize = clean;
    for (const entry of this.managed.values()) {
      for (const fpImb of entry.footprintImbalance.values()) {
        fpImb.updateOptions({ tickSize: clean });
      }
      for (const fvg of entry.fvgIfvg.values()) {
        fvg.updateOptions({ tickSize: clean });
      }
      for (const bt of entry.bigTrades.values()) {
        bt.updateOptions({ tickSize: clean });
      }
      for (const vp of entry.vpVwapLevels.values()) {
        vp.updateOptions({ tickSize: clean });
      }
    }
  }


  public hasKzp(): boolean {
    return this.currentIndicators.some((i) => isKzpIndicator(i.type));
  }


  public hasFootprintImbalance(): boolean {
    return this.currentIndicators.some((i) => isFootprintImbalanceChartIndicator(i.type));
  }


  public hasFvgIfvg(): boolean {
    return this.currentIndicators.some((i) => isFvgIfvgIndicator(i.type));
  }

  public hasFvgIfvgOrderflow(): boolean {
    if (!isChartTypeSupported(this.symbol, 'footprint').supported) return false;
    return this.currentIndicators.some(
      (i) => isFvgIfvgIndicator(i.type) && i.inputs?.orderflowConfluence === true
    );
  }

  public hasBigTrades(): boolean {
    return this.currentIndicators.some((i) => isBigTradesIndicator(i.type));
  }

  public hasVpVwapLevels(): boolean {
    return this.currentIndicators.some((i) => isVpVwapLevelsIndicator(i.type));
  }

  public setHistoricalTicks(ticks: readonly TickData[]): void {
    this.historicalTicks = ticks ? ticks.slice() : [];
    for (const entry of this.managed.values()) {
      for (const bt of entry.bigTrades.values()) {
        bt.setHistoricalTicks(this.historicalTicks);
      }
    }
  }

  public processRealtimeTick(tick: TickData): void {
    for (const entry of this.managed.values()) {
      for (const bt of entry.bigTrades.values()) {
        bt.processRealtimeTick(tick);
      }
    }
  }

  public setPricePrecision(precision: number): void {
    const clean = Number.isFinite(precision) ? Math.max(0, Math.min(8, Math.round(precision))) : 2;
    if (this.pricePrecision === clean) return;
    this.pricePrecision = clean;
  }




  private syncCvdSeriesData(entry: ManagedIndicatorEntry, candles: readonly Candle[]): void {
    if (!candles || candles.length === 0) return;
    if (!entry.cvdIntraBarExtrema) {
      entry.cvdIntraBarExtrema = new Map();
    }
    const cvdBars = computeCvdOhlcBars(candles, this.footprintMap, entry.cvdIntraBarExtrema);
    if (cvdBars.length === 0) return;
    const lastClose = cvdBars[cvdBars.length - 1].close;
    for (const [plotId, seriesApi] of entry.series.entries()) {
      try {
        seriesApi.setData(cvdBars);
      } catch {}
      entry.latestValues[plotId] = lastClose;
      entry.cachedPlots[plotId] = cvdBars.map((b) => ({
        time: Number(b.time),
        value: b.close,
      }));
    }
  }

  public setFootprintBars(bars: readonly FootprintBar[]): void {
    if (!bars || bars.length === 0) return;
    for (let i = 0; i < bars.length; i++) {
      this.footprintMap.set(bars[i].time, bars[i]);
    }
    for (const entry of this.managed.values()) {
      for (const fpImb of entry.footprintImbalance.values()) {
        fpImb.setFootprintBars(bars);
      }
      for (const fvg of entry.fvgIfvg.values()) {
        fvg.setFootprintBars(bars);
      }
      if (isCvdIndicator(entry.indicatorId) && this.lastCandles.length > 0) {
        this.syncCvdSeriesData(entry, this.lastCandles);
      }
    }
  }

  public upsertFootprintBar(bar: FootprintBar): void {
    this.footprintMap.set(bar.time, bar);
    for (const entry of this.managed.values()) {
      for (const fpImb of entry.footprintImbalance.values()) {
        fpImb.upsertFootprintBar(bar);
      }
      for (const fvg of entry.fvgIfvg.values()) {
        fvg.upsertFootprintBar(bar);
      }
      if (isCvdIndicator(entry.indicatorId) && this.lastCandles.length > 0) {
        this.syncCvdSeriesData(entry, this.lastCandles);
      }
    }
  }


  public clearOrderflowData(): void {
    this.footprintMap.clear();
    this.historicalTicks = [];
    for (const entry of this.managed.values()) {
      for (const fpImb of entry.footprintImbalance.values()) {
        fpImb.clearOrderflowData();
      }
      for (const fvg of entry.fvgIfvg.values()) {
        fvg.clearOrderflowData();
      }
      for (const bt of entry.bigTrades.values()) {
        bt.clearTicks();
      }
    }
  }

  public getPaneId(): string {
    return this.paneId;
  }

  public getLastCandles(): Candle[] {
    return this.lastCandles;
  }

  public getManagedEntries(): Map<string, ManagedIndicatorEntry> {
    return this.managed;
  }

  public setMainPaneIndex(idx: number): void {
    this.mainPaneIndex = idx;
  }

  public swapIndicatorPanes(idxA: number, idxB: number): void {
    if (this.mainPaneIndex === idxA) {
      this.mainPaneIndex = idxB;
    } else if (this.mainPaneIndex === idxB) {
      this.mainPaneIndex = idxA;
    }
    for (const entry of this.managed.values()) {
      if (entry.paneIndex === idxA) {
        entry.paneIndex = idxB;
      } else if (entry.paneIndex === idxB) {
        entry.paneIndex = idxA;
      }
    }
    try {
      if (idxA !== this.mainPaneIndex) {
        (this.chart as any).priceScale?.('right', idxA)?.applyOptions?.({
          autoScale: true,
          scaleMargins: { top: 0.1, bottom: 0.1 },
        });
      }
      if (idxB !== this.mainPaneIndex) {
        (this.chart as any).priceScale?.('right', idxB)?.applyOptions?.({
          autoScale: true,
          scaleMargins: { top: 0.1, bottom: 0.1 },
        });
      }
    } catch {}
  }

  public updateChartSettings(settings: ChartVisualSettings): void {
    for (const entry of this.managed.values()) {
      for (const pl of entry.priceLines) {
        try {
          pl.applyOptions({
            axisLabelTextColor: settings.scalesTextColor || '#d1d4dc',
          });
        } catch {}
      }
    }
  }

  /**
   * Fast HUD inspection: binary search the cached plot points for a given timestamp.
   */
  public getValuesAtTime(time: Time | number): Record<string, Record<string, number | null>> {
    const numericTime = typeof time === 'number' ? time : Number(time);
    const result: Record<string, Record<string, number | null>> = {};
    for (const [id, entry] of this.managed.entries()) {
      result[id] = {};
      for (const [plotId, pts] of Object.entries(entry.cachedPlots)) {
        if (!pts || pts.length === 0) {
          result[id][plotId] = null;
          continue;
        }
        let low = 0;
        let high = pts.length - 1;
        let foundVal: number | null = null;
        while (low <= high) {
          const mid = (low + high) >> 1;
          const pt = pts[mid];
          if (pt.time === numericTime) {
            foundVal = pt.value;
            break;
          } else if (pt.time < numericTime) {
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }
        result[id][plotId] = foundVal;
      }
    }
    return result;
  }

  public getLatestValues(): Record<string, Record<string, number | null>> {
    const result: Record<string, Record<string, number | null>> = {};
    for (const [id, entry] of this.managed.entries()) {
      result[id] = { ...entry.latestValues };
    }
    return result;
  }

  /**
   * Synchronizes indicator definitions, subpanes, series, and triggers off-thread calculation
   * only when indicator type/inputs or underlying candles change.
   */
  public async syncIndicators(
    indicators: IndicatorInstance[],
    candles: Candle[],
    paneOrder: string[],
    chartSettings: ChartVisualSettings,
    customStretchFactors: Record<string, number> = {},
    containerElement?: HTMLElement | null
  ): Promise<void> {
    if (this.isDestroyed || !this.chart) return;

    this.currentIndicators = [...indicators];
    const cleanCandles = sanitizeOrderedCandles(candles);
    candles = cleanCandles;
    this.lastCandles =
      cleanCandles.length > MAX_CACHED_CANDLES ? cleanCandles.slice(-MAX_CACHED_CANDLES) : [...cleanCandles];

    // 1. Remove deleted indicators
    const currentIds = new Set(indicators.map((ind) => ind.id));
    let anyDeleted = false;
    for (const [id, entry] of Array.from(this.managed.entries())) {
      if (!currentIds.has(id)) {
        anyDeleted = true;
        this.cleanupEntry(entry);
        this.managed.delete(id);
        this.lastEvalKeyMap.delete(id);
      }
    }
    if (anyDeleted) {
      this.evalEpoch++;
    }

    // 2. Adjust chart subpanes layout (remove empty panes, add missing panes)
    const currentSubpaneIds = new Set(
      indicators.filter((i) => i.category === 'subpane').map((i) => i.id)
    );
    let nextOrder = paneOrder.filter(
      (id) => id === 'main' || currentSubpaneIds.has(id)
    );
    if (!nextOrder.includes('main')) {
      nextOrder = ['main', ...nextOrder];
    }
    for (const ind of indicators) {
      if (ind.category === 'subpane' && !nextOrder.includes(ind.id)) {
        nextOrder.push(ind.id);
      }
    }

    const requiredPanes = nextOrder.length;
    let panesChanged = false;
    try {
      const existingPanes = this.chart.panes();
      for (let i = existingPanes.length - 1; i >= 0; i--) {
        if (this.chart.panes().length > requiredPanes && existingPanes[i].getSeries().length === 0) {
          this.chart.removePane(i);
          panesChanged = true;
        }
      }
      while (this.chart.panes().length < requiredPanes) {
        this.chart.addPane();
        panesChanged = true;
      }
    } catch (err) {
      console.warn('[UniversalIndicatorConnector] Pane setup error:', err);
    }

    const mainVIdx = nextOrder.indexOf('main') !== -1 ? nextOrder.indexOf('main') : 0;
    this.mainPaneIndex = mainVIdx;

    const paneAssignment = new Map<string, number>();
    for (const ind of indicators) {
      if (ind.category === 'overlay') {
        paneAssignment.set(ind.id, mainVIdx);
      } else {
        const vIdx = nextOrder.indexOf(ind.id);
        paneAssignment.set(ind.id, vIdx !== -1 ? vIdx : 1);
      }
    }

    // 3. Allocate/reconcile series structure for each active indicator (using moveToPane when pane changed)
    for (const ind of indicators) {
      const targetPane = paneAssignment.get(ind.id) ?? mainVIdx;
      let entry = this.managed.get(ind.id);
      let paneChanged = false;

      if (entry && entry.indicatorId !== ind.type) {
        this.cleanupEntry(entry);
        entry = undefined;
      }

      if (!entry) {
        entry = {
          instanceId: ind.id,
          indicatorId: ind.type,
          paneIndex: targetPane,
          series: new Map(),
          bands: new Map(),
          bandAttachedSeries: new Map(),
          footprints: new Map(),
          kzp: new Map(),
          footprintImbalance: new Map(),
          fvgIfvg: new Map(),
          bigTrades: new Map(),
          vpVwapLevels: new Map(),
          priceLines: [],
          latestValues: {},
          cachedPlots: {},
          markers: new Map(),
          autoscaleProviders: new Map(),
          latestIndicator: ind,
          appliedStyleSignatures: {},
        };
        this.managed.set(ind.id, entry);
      } else {
        entry.latestIndicator = ind;
        if (entry.paneIndex !== targetPane) {
          paneChanged = true;
          for (const s of entry.series.values()) {
            try {
              if (typeof s.moveToPane === 'function') {
                s.moveToPane(targetPane);
              }
            } catch {}
          }
          entry.paneIndex = targetPane;
        }
      }

      this.ensureIndicatorSeries(ind, entry, targetPane, mainVIdx, chartSettings, paneChanged);
      this.syncLevels(ind, entry, chartSettings);
      this.syncBands(ind, entry);
    }

    // Remove any remaining excess panes after series have been moved to target panes
    try {
      while (this.chart.panes().length > requiredPanes && this.chart.panes().length > 1) {
        this.chart.removePane(this.chart.panes().length - 1);
        panesChanged = true;
      }

      this.chart.panes().forEach((_, pIdx) => {
        this.chart.priceScale('right', pIdx).applyOptions({
          textColor: chartSettings.scalesTextColor || '#787b86',
          borderColor: chartSettings.scalesLineColor || '#2a2e39',
          ...(pIdx !== mainVIdx
            ? {
                autoScale: true,
                scaleMargins: { top: 0.1, bottom: 0.1 },
              }
            : {}),
        });
      });

      if (panesChanged) {
        const curPanes = this.chart.panes();
        if (curPanes.length > 1) {
          curPanes[0].setStretchFactor(customStretchFactors['main'] ?? 75);
          const subCount = curPanes.length - 1;
          for (let p = 1; p < curPanes.length; p++) {
            const indId = nextOrder[p];
            const saved = indId ? customStretchFactors[indId] : undefined;
            curPanes[p].setStretchFactor(saved ?? Math.round(25 / subCount));
          }
          if (containerElement) {
            this.chart.applyOptions({
              width: containerElement.clientWidth,
              height: containerElement.clientHeight,
            });
          }
        }
        this.options.onPanesAdjusted?.();
      }
    } catch (err) {
      console.warn('[UniversalIndicatorConnector] Pane finalization error:', err);
    }

    // 4. Evaluate off-thread only for indicators whose type/inputs or candles changed;
    // style/visibility/band/level-only edits are applied strictly client-side.
    await this.evaluateOffThread(candles);

    // 5. Connect/resubscribe shared multiplexed WebSocket streaming stream
    this.resubscribeStream();
  }

  private getOrCreateAutoscaleProvider(
    entry: ManagedIndicatorEntry,
    plotId: string
  ): AutoscaleInfoProvider {
    const existing = entry.autoscaleProviders.get(plotId);
    if (existing) return existing;

    const provider: AutoscaleInfoProvider = (
      original: () => AutoscaleInfo | null
    ): AutoscaleInfo | null => {
      const res = original();
      let min = res?.priceRange ? res.priceRange.minValue : Infinity;
      let max = res?.priceRange ? res.priceRange.maxValue : -Infinity;

      // 1. Expand range to include indicator reference levels (e.g. RSI 70/30, Stoch 80/20)
      const levels = entry.latestIndicator?.levels;
      if (levels && levels.length > 0) {
        for (const lvl of levels) {
          if (lvl.visible !== false && typeof lvl.value === 'number' && Number.isFinite(lvl.value)) {
            if (lvl.value < min) min = lvl.value;
            if (lvl.value > max) max = lvl.value;
          }
        }
      }

      // 2. Expand range to guarantee indicator last value is always centered and in view
      const latestVal = entry.latestValues[plotId];
      if (typeof latestVal === 'number' && Number.isFinite(latestVal)) {
        if (latestVal < min) min = latestVal;
        if (latestVal > max) max = latestVal;
      }

      // 3. Fallback if no valid points, levels, or latest values exist yet
      if (min === Infinity || max === -Infinity) {
        if (res && res.priceRange) return res;
        return null;
      }

      // 4. Handle flat/degenerate zero-height ranges (e.g. constant line or single point)
      if (min === max) {
        const pad = min !== 0 ? Math.abs(min) * 0.05 : 1;
        min -= pad;
        max += pad;
      }

      return {
        priceRange: { minValue: min, maxValue: max },
        margins: res?.margins,
      };
    };

    entry.autoscaleProviders.set(plotId, provider);
    return provider;
  }



  private mapVpVwapLevelsOptions(
    ind: IndicatorInstance,
    visible: boolean
  ): Partial<VpVwapLevelsOptions> {
    const inp = ind.inputs || {};
    const strVal = (k: string, def: string) =>
      typeof inp[k] === 'string' && String(inp[k]).trim() !== '' ? String(inp[k]) : def;
    const numVal = (k: string, def: number) => {
      const n = Number(inp[k]);
      return inp[k] !== undefined && inp[k] !== null && inp[k] !== '' && Number.isFinite(n) ? n : def;
    };
    const boolVal = (k: string, def: boolean) =>
      typeof inp[k] === 'boolean' ? Boolean(inp[k]) : def;

    return {
      visible,
      symbol: this.symbol,
      resolution: this.resolution,
      tickSize: this.tickSize,

      htfResolution: strVal('htfResolution', DEFAULT_VP_VWAP_LEVELS_OPTIONS.htfResolution) as VpHtfResolution,
      timezoneStr: strVal('timezoneStr', DEFAULT_VP_VWAP_LEVELS_OPTIONS.timezoneStr),
      ethSession: strVal('ethSession', DEFAULT_VP_VWAP_LEVELS_OPTIONS.ethSession),
      rthSession: strVal('rthSession', DEFAULT_VP_VWAP_LEVELS_OPTIONS.rthSession),

      showTodayEth: boolVal('showTodayEth', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showTodayEth),
      showTodayRth: boolVal('showTodayRth', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showTodayRth),
      showPrevRth: boolVal('showPrevRth', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showPrevRth),
      showPrevEth: boolVal('showPrevEth', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showPrevEth),

      todayEthColor: strVal('todayEthColor', DEFAULT_VP_VWAP_LEVELS_OPTIONS.todayEthColor),
      todayRthColor: strVal('todayRthColor', DEFAULT_VP_VWAP_LEVELS_OPTIONS.todayRthColor),
      prevRthColor: strVal('prevRthColor', DEFAULT_VP_VWAP_LEVELS_OPTIONS.prevRthColor),
      prevEthColor: strVal('prevEthColor', DEFAULT_VP_VWAP_LEVELS_OPTIONS.prevEthColor),

      vpRows: numVal('vpRows', DEFAULT_VP_VWAP_LEVELS_OPTIONS.vpRows),
      valueAreaPct: numVal('valueAreaPct', DEFAULT_VP_VWAP_LEVELS_OPTIONS.valueAreaPct),
      showPoc: boolVal('showPoc', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showPoc),
      showValVah: boolVal('showValVah', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showValVah),
      vpLineStyle: strVal('vpLineStyle', DEFAULT_VP_VWAP_LEVELS_OPTIONS.vpLineStyle) as VpLineStyle,
      vpLineWidth: numVal('vpLineWidth', DEFAULT_VP_VWAP_LEVELS_OPTIONS.vpLineWidth),

      showVwap: boolVal('showVwap', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showVwap),
      vwapSessions: strVal('vwapSessions', DEFAULT_VP_VWAP_LEVELS_OPTIONS.vwapSessions) as VpVwapSessionsScope,
      vwapSource: strVal('vwapSource', DEFAULT_VP_VWAP_LEVELS_OPTIONS.vwapSource) as VpVwapSource,
      bandsMode: strVal('bandsMode', DEFAULT_VP_VWAP_LEVELS_OPTIONS.bandsMode) as VpBandsCalcMode,
      showBand1: boolVal('showBand1', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showBand1),
      bandMult1: numVal('bandMult1', DEFAULT_VP_VWAP_LEVELS_OPTIONS.bandMult1),
      showBand2: boolVal('showBand2', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showBand2),
      bandMult2: numVal('bandMult2', DEFAULT_VP_VWAP_LEVELS_OPTIONS.bandMult2),
      showBand3: boolVal('showBand3', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showBand3),
      bandMult3: numVal('bandMult3', DEFAULT_VP_VWAP_LEVELS_OPTIONS.bandMult3),
      vwapLineStyle: strVal('vwapLineStyle', DEFAULT_VP_VWAP_LEVELS_OPTIONS.vwapLineStyle) as VpLineStyle,
      vwapLineWidth: numVal('vwapLineWidth', DEFAULT_VP_VWAP_LEVELS_OPTIONS.vwapLineWidth),
      bandsLineStyle: strVal('bandsLineStyle', DEFAULT_VP_VWAP_LEVELS_OPTIONS.bandsLineStyle) as VpLineStyle,
      bandsLineWidth: numVal('bandsLineWidth', DEFAULT_VP_VWAP_LEVELS_OPTIONS.bandsLineWidth),

      showHvnZones: boolVal('showHvnZones', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showHvnZones),
      showLvnZones: boolVal('showLvnZones', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showLvnZones),
      nodeSensitivity: strVal('nodeSensitivity', DEFAULT_VP_VWAP_LEVELS_OPTIONS.nodeSensitivity) as VpNodeSensitivity,
      maxNodesPerProfile: numVal('maxNodesPerProfile', DEFAULT_VP_VWAP_LEVELS_OPTIONS.maxNodesPerProfile),
      hvnFillColor: strVal('hvnFillColor', DEFAULT_VP_VWAP_LEVELS_OPTIONS.hvnFillColor),
      lvnFillColor: strVal('lvnFillColor', DEFAULT_VP_VWAP_LEVELS_OPTIONS.lvnFillColor),

      extendRight: boolVal('extendRight', DEFAULT_VP_VWAP_LEVELS_OPTIONS.extendRight),
      untilMitigated: boolVal('untilMitigated', DEFAULT_VP_VWAP_LEVELS_OPTIONS.untilMitigated),
      showLabels: boolVal('showLabels', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showLabels),
      showPricesInLabels: boolVal('showPricesInLabels', DEFAULT_VP_VWAP_LEVELS_OPTIONS.showPricesInLabels),
      labelPosition: strVal('labelPosition', DEFAULT_VP_VWAP_LEVELS_OPTIONS.labelPosition) as VpLabelPosition,
      labelSize: strVal('labelSize', DEFAULT_VP_VWAP_LEVELS_OPTIONS.labelSize) as VpLabelSize,
    };
  }

  private mapKzpOptions(
    ind: IndicatorInstance,
    visible: boolean
  ): Partial<KzpOptions> {
    const inp = ind.inputs || {};
    const strVal = (k: string, def: string) =>
      typeof inp[k] === 'string' && String(inp[k]).trim() !== '' ? String(inp[k]) : def;
    const rawStrVal = (k: string, def: string) =>
      typeof inp[k] === 'string' ? String(inp[k]) : def;
    const numVal = (k: string, def: number) => {
      const n = Number(inp[k]);
      return inp[k] !== undefined && inp[k] !== null && inp[k] !== '' && Number.isFinite(n) ? n : def;
    };
    const boolVal = (k: string, def: boolean) =>
      typeof inp[k] === 'boolean' ? Boolean(inp[k]) : def;

    return {
      visible,
      symbol: this.symbol,
      resolution: this.resolution,

      showBoxes: boolVal('showBoxes', DEFAULT_KZP_OPTIONS.showBoxes),
      sessionLimit: numVal('sessionLimit', DEFAULT_KZP_OPTIONS.sessionLimit),
      useKz1: boolVal('useKz1', DEFAULT_KZP_OPTIONS.useKz1),
      kz1Color: strVal('kz1Color', DEFAULT_KZP_OPTIONS.kz1Color),
      kz1Title: strVal('kz1Title', DEFAULT_KZP_OPTIONS.kz1Title),
      kz1Session: strVal('kz1Session', DEFAULT_KZP_OPTIONS.kz1Session),
      useKz2: boolVal('useKz2', DEFAULT_KZP_OPTIONS.useKz2),
      kz2Color: strVal('kz2Color', DEFAULT_KZP_OPTIONS.kz2Color),
      kz2Title: strVal('kz2Title', DEFAULT_KZP_OPTIONS.kz2Title),
      kz2Session: strVal('kz2Session', DEFAULT_KZP_OPTIONS.kz2Session),
      useKz3: boolVal('useKz3', DEFAULT_KZP_OPTIONS.useKz3),
      kz3Color: strVal('kz3Color', DEFAULT_KZP_OPTIONS.kz3Color),
      kz3Title: strVal('kz3Title', DEFAULT_KZP_OPTIONS.kz3Title),
      kz3Session: strVal('kz3Session', DEFAULT_KZP_OPTIONS.kz3Session),
      useKz4: boolVal('useKz4', DEFAULT_KZP_OPTIONS.useKz4),
      kz4Color: strVal('kz4Color', DEFAULT_KZP_OPTIONS.kz4Color),
      kz4Title: strVal('kz4Title', DEFAULT_KZP_OPTIONS.kz4Title),
      kz4Session: strVal('kz4Session', DEFAULT_KZP_OPTIONS.kz4Session),
      useKz5: boolVal('useKz5', DEFAULT_KZP_OPTIONS.useKz5),
      kz5Color: strVal('kz5Color', DEFAULT_KZP_OPTIONS.kz5Color),
      kz5Title: strVal('kz5Title', DEFAULT_KZP_OPTIONS.kz5Title),
      kz5Session: strVal('kz5Session', DEFAULT_KZP_OPTIONS.kz5Session),
      useKz6: boolVal('useKz6', DEFAULT_KZP_OPTIONS.useKz6),
      kz6Color: strVal('kz6Color', DEFAULT_KZP_OPTIONS.kz6Color),
      kz6Title: strVal('kz6Title', DEFAULT_KZP_OPTIONS.kz6Title),
      kz6Session: strVal('kz6Session', DEFAULT_KZP_OPTIONS.kz6Session),

      showPivots: boolVal('showPivots', DEFAULT_KZP_OPTIONS.showPivots),
      pivotStyle: strVal('pivotStyle', DEFAULT_KZP_OPTIONS.pivotStyle) as KzpLineStyle,
      pivotLineWidth: numVal('pivotLineWidth', DEFAULT_KZP_OPTIONS.pivotLineWidth),
      showMidpoints: boolVal('showMidpoints', DEFAULT_KZP_OPTIONS.showMidpoints),
      midpointStyle: strVal('midpointStyle', DEFAULT_KZP_OPTIONS.midpointStyle) as KzpLineStyle,
      midpointLineWidth: numVal('midpointLineWidth', DEFAULT_KZP_OPTIONS.midpointLineWidth),
      showPivotLabels: boolVal('showPivotLabels', DEFAULT_KZP_OPTIONS.showPivotLabels),
      pivotLabelPosition: strVal('pivotLabelPosition', DEFAULT_KZP_OPTIONS.pivotLabelPosition) as KzpPivotLabelPos,
      alertBrokenPivots: boolVal('alertBrokenPivots', DEFAULT_KZP_OPTIONS.alertBrokenPivots),
      extendPivots: strVal('extendPivots', DEFAULT_KZP_OPTIONS.extendPivots) as KzpExtendPivots,
      fromWhichSessions: strVal('fromWhichSessions', DEFAULT_KZP_OPTIONS.fromWhichSessions) as KzpFromSessions,

      showDataTable: boolVal('showDataTable', DEFAULT_KZP_OPTIONS.showDataTable),
      dataTablePosition: strVal('dataTablePosition', DEFAULT_KZP_OPTIONS.dataTablePosition) as KzpCorner,
      dataTableSize: strVal('dataTableSize', DEFAULT_KZP_OPTIONS.dataTableSize) as KzpTableSize,
      showPivotStats: boolVal('showPivotStats', DEFAULT_KZP_OPTIONS.showPivotStats),
      showRangeLevelStats: boolVal('showRangeLevelStats', DEFAULT_KZP_OPTIONS.showRangeLevelStats),
      showDwmStats: boolVal('showDwmStats', DEFAULT_KZP_OPTIONS.showDwmStats),
      dataLookback: numVal('dataLookback', DEFAULT_KZP_OPTIONS.dataLookback),
      rangeMeasurement: strVal('rangeMeasurement', DEFAULT_KZP_OPTIONS.rangeMeasurement) as KzpRangeMeasurement,
      showRangeLevels: boolVal('showRangeLevels', DEFAULT_KZP_OPTIONS.showRangeLevels),
      rangeLevelsInput: rawStrVal('rangeLevelsInput', DEFAULT_KZP_OPTIONS.rangeLevelsInput),
      rangeLevelStyle: strVal('rangeLevelStyle', DEFAULT_KZP_OPTIONS.rangeLevelStyle) as KzpLineStyle,
      rangeLevelWidth: numVal('rangeLevelWidth', DEFAULT_KZP_OPTIONS.rangeLevelWidth),

      dwmHistory: strVal('dwmHistory', DEFAULT_KZP_OPTIONS.dwmHistory) as KzpHistoryScope,
      alertHlBreak: boolVal('alertHlBreak', DEFAULT_KZP_OPTIONS.alertHlBreak),
      showDOpen: boolVal('showDOpen', DEFAULT_KZP_OPTIONS.showDOpen),
      showDHl: boolVal('showDHl', DEFAULT_KZP_OPTIONS.showDHl),
      showDMid: boolVal('showDMid', DEFAULT_KZP_OPTIONS.showDMid),
      showDSep: boolVal('showDSep', DEFAULT_KZP_OPTIONS.showDSep),
      dColor: strVal('dColor', DEFAULT_KZP_OPTIONS.dColor),
      showWOpen: boolVal('showWOpen', DEFAULT_KZP_OPTIONS.showWOpen),
      showWHl: boolVal('showWHl', DEFAULT_KZP_OPTIONS.showWHl),
      showWMid: boolVal('showWMid', DEFAULT_KZP_OPTIONS.showWMid),
      showWSep: boolVal('showWSep', DEFAULT_KZP_OPTIONS.showWSep),
      wColor: strVal('wColor', DEFAULT_KZP_OPTIONS.wColor),
      showMOpen: boolVal('showMOpen', DEFAULT_KZP_OPTIONS.showMOpen),
      showMHl: boolVal('showMHl', DEFAULT_KZP_OPTIONS.showMHl),
      showMMid: boolVal('showMMid', DEFAULT_KZP_OPTIONS.showMMid),
      showMSep: boolVal('showMSep', DEFAULT_KZP_OPTIONS.showMSep),
      mColor: strVal('mColor', DEFAULT_KZP_OPTIONS.mColor),
      htfStyle: strVal('htfStyle', DEFAULT_KZP_OPTIONS.htfStyle) as KzpLineStyle,
      htfWidth: numVal('htfWidth', DEFAULT_KZP_OPTIONS.htfWidth),
      showDowLabels: boolVal('showDowLabels', DEFAULT_KZP_OPTIONS.showDowLabels),
      dowYLoc: strVal('dowYLoc', DEFAULT_KZP_OPTIONS.dowYLoc) as KzpDowYLoc,
      dowXLoc: strVal('dowXLoc', DEFAULT_KZP_OPTIONS.dowXLoc) as KzpDowXLoc,
      hideWeekendLabels: boolVal('hideWeekendLabels', DEFAULT_KZP_OPTIONS.hideWeekendLabels),

      showOpeningPrices: boolVal('showOpeningPrices', DEFAULT_KZP_OPTIONS.showOpeningPrices),
      openPricesHistory: strVal('openPricesHistory', DEFAULT_KZP_OPTIONS.openPricesHistory) as KzpHistoryScope,
      openPricesInput: rawStrVal('openPricesInput', DEFAULT_KZP_OPTIONS.openPricesInput),
      openPricesStyle: strVal('openPricesStyle', DEFAULT_KZP_OPTIONS.openPricesStyle) as KzpLineStyle,
      openPricesWidth: numVal('openPricesWidth', DEFAULT_KZP_OPTIONS.openPricesWidth),
      defOpenPriceColor: strVal('defOpenPriceColor', DEFAULT_KZP_OPTIONS.defOpenPriceColor),

      showTimestamps: boolVal('showTimestamps', DEFAULT_KZP_OPTIONS.showTimestamps),
      timestampsHistory: strVal('timestampsHistory', DEFAULT_KZP_OPTIONS.timestampsHistory) as KzpHistoryScope,
      timestampsInput: rawStrVal('timestampsInput', DEFAULT_KZP_OPTIONS.timestampsInput),
      timestampsStyle: strVal('timestampsStyle', DEFAULT_KZP_OPTIONS.timestampsStyle) as KzpLineStyle,
      timestampsWidth: numVal('timestampsWidth', DEFAULT_KZP_OPTIONS.timestampsWidth),
      defTimestampColor: strVal('defTimestampColor', DEFAULT_KZP_OPTIONS.defTimestampColor),

      useCutoff: boolVal('useCutoff', DEFAULT_KZP_OPTIONS.useCutoff),
      cutoffSession: strVal('cutoffSession', DEFAULT_KZP_OPTIONS.cutoffSession),
      timezoneStr: strVal('timezoneStr', DEFAULT_KZP_OPTIONS.timezoneStr),
      labelSize: strVal('labelSize', DEFAULT_KZP_OPTIONS.labelSize) as KzpLabelSize,
      timeframeLimitMinutes: numVal('timeframeLimitMinutes', DEFAULT_KZP_OPTIONS.timeframeLimitMinutes),
    };
  }


  private mapFootprintImbalanceChartOptions(
    ind: IndicatorInstance,
    visible: boolean
  ): Partial<FootprintImbalanceChartOptions> {
    const inp = ind.inputs || {};
    const strVal = (k: string, def: string) =>
      typeof inp[k] === 'string' && String(inp[k]).trim() !== '' ? String(inp[k]) : def;
    const numVal = (k: string, def: number) => {
      const n = Number(inp[k]);
      return inp[k] !== undefined && inp[k] !== null && inp[k] !== '' && Number.isFinite(n) ? n : def;
    };
    const boolVal = (k: string, def: boolean) =>
      typeof inp[k] === 'boolean' ? Boolean(inp[k]) : def;

    return {
      visible,
      tickSize: this.tickSize,
      ratio1: numVal('ratio1', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.ratio1),
      ratio2: numVal('ratio2', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.ratio2),
      ratio3: numVal('ratio3', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.ratio3),
      minImbalanceVol: numVal('minImbalanceVol', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.minImbalanceVol),
      skipZeroValues: boolVal('skipZeroValues', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.skipZeroValues),
      showStacked: boolVal('showStacked', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.showStacked),
      minStackCount: numVal('minStackCount', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.minStackCount),
      intersectionMode: strVal(
        'intersectionMode',
        DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.intersectionMode
      ) as FpIntersectionMode,
      showMitigated: boolVal('showMitigated', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.showMitigated),
      drawZoneBorders: boolVal('drawZoneBorders', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.drawZoneBorders),
      minBarsLifetime: numVal('minBarsLifetime', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.minBarsLifetime),
      expandBars: numVal('expandBars', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.expandBars),
      startAlignment: strVal(
        'startAlignment',
        DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.startAlignment
      ) as FpStartAlignment,
      stackedSellFill: strVal('stackedSellFill', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.stackedSellFill),
      stackedSellBorder: strVal('stackedSellBorder', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.stackedSellBorder),
      stackedBuyFill: strVal('stackedBuyFill', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.stackedBuyFill),
      stackedBuyBorder: strVal('stackedBuyBorder', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.stackedBuyBorder),
      showSingles: boolVal('showSingles', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.showSingles),
      singleSellColor: strVal('singleSellColor', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.singleSellColor),
      singleBuyColor: strVal('singleBuyColor', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.singleBuyColor),
      priceStep: numVal('priceStep', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.priceStep),
      maxHistoryBars: numVal('maxHistoryBars', DEFAULT_FOOTPRINT_IMBALANCE_CHART_OPTIONS.maxHistoryBars),
    };
  }


  private mapFvgIfvgOptions(
    ind: IndicatorInstance,
    visible: boolean
  ): Partial<FvgIfvgOptions> {
    const inp = ind.inputs || {};
    const strVal = (k: string, def: string) =>
      typeof inp[k] === 'string' && String(inp[k]).trim() !== '' ? String(inp[k]) : def;
    const numVal = (k: string, def: number) => {
      const n = Number(inp[k]);
      return inp[k] !== undefined && inp[k] !== null && inp[k] !== '' && Number.isFinite(n) ? n : def;
    };
    const boolVal = (k: string, def: boolean) =>
      typeof inp[k] === 'boolean' ? Boolean(inp[k]) : def;

    const hasL2Data = isChartTypeSupported(this.symbol, 'footprint').supported;
    const rawOf = boolVal('orderflowConfluence', DEFAULT_FVG_IFVG_OPTIONS.orderflowConfluence);

    return {
      visible,
      symbol: this.symbol,
      tickSize: this.tickSize,
      hasL2Data,
      showLastFvgs: numVal('showLastFvgs', DEFAULT_FVG_IFVG_OPTIONS.showLastFvgs),
      lastFvgInPriceLeg:
        typeof inp['lastFvgInPriceLeg'] === 'boolean'
          ? Boolean(inp['lastFvgInPriceLeg'])
          : boolVal('lastIfvgInPriceLeg', DEFAULT_FVG_IFVG_OPTIONS.lastFvgInPriceLeg),
      orderflowConfluence: hasL2Data ? rawOf : false,
      ratio1: numVal('ratio1', DEFAULT_FVG_IFVG_OPTIONS.ratio1),
      ratio2: numVal('ratio2', DEFAULT_FVG_IFVG_OPTIONS.ratio2),
      ratio3: numVal('ratio3', DEFAULT_FVG_IFVG_OPTIONS.ratio3),
      minImbalanceVol: numVal('minImbalanceVol', DEFAULT_FVG_IFVG_OPTIONS.minImbalanceVol),
      priceStep: numVal('priceStep', DEFAULT_FVG_IFVG_OPTIONS.priceStep),
      skipZeroValues: boolVal('skipZeroValues', DEFAULT_FVG_IFVG_OPTIONS.skipZeroValues),
      maxAge: numVal('maxAge', DEFAULT_FVG_IFVG_OPTIONS.maxAge),
      bosLength: numVal('bosLength', DEFAULT_FVG_IFVG_OPTIONS.bosLength),
      maxHistoryBars: numVal('maxHistoryBars', DEFAULT_FVG_IFVG_OPTIONS.maxHistoryBars),
      showLastSignals: numVal('showLastSignals', DEFAULT_FVG_IFVG_OPTIONS.showLastSignals),
      showEntrySignal: boolVal('showEntrySignal', DEFAULT_FVG_IFVG_OPTIONS.showEntrySignal),
      riskAmount: numVal('riskAmount', DEFAULT_FVG_IFVG_OPTIONS.riskAmount),
      pointValue: numVal('pointValue', DEFAULT_FVG_IFVG_OPTIONS.pointValue),
      entryLineBars: numVal('entryLineBars', DEFAULT_FVG_IFVG_OPTIONS.entryLineBars),
      entryLineColor: strVal('entryLineColor', DEFAULT_FVG_IFVG_OPTIONS.entryLineColor),
      showStopLossLine: boolVal('showStopLossLine', DEFAULT_FVG_IFVG_OPTIONS.showStopLossLine),
      showFvgZones: boolVal('showFvgZones', DEFAULT_FVG_IFVG_OPTIONS.showFvgZones),
      bullFvgFillColor: strVal('bullFvgFillColor', DEFAULT_FVG_IFVG_OPTIONS.bullFvgFillColor),
      bearFvgFillColor: strVal('bearFvgFillColor', DEFAULT_FVG_IFVG_OPTIONS.bearFvgFillColor),
      showIfvgZones: boolVal('showIfvgZones', DEFAULT_FVG_IFVG_OPTIONS.showIfvgZones),
      ifvgFillColor: strVal('ifvgFillColor', DEFAULT_FVG_IFVG_OPTIONS.ifvgFillColor),
      showImbalanceMarkers: boolVal(
        'showImbalanceMarkers',
        DEFAULT_FVG_IFVG_OPTIONS.showImbalanceMarkers
      ),
      fontFamilyName: strVal('fontFamilyName', DEFAULT_FVG_IFVG_OPTIONS.fontFamilyName),
    };
  }

  private mapBigTradesOptions(
    ind: IndicatorInstance,
    visible: boolean
  ): Partial<BigTradesOptions> {
    const inp = ind.inputs || {};
    const strVal = (k: string, def: string) =>
      typeof inp[k] === 'string' && String(inp[k]).trim() !== '' ? String(inp[k]) : def;
    const numVal = (k: string, def: number) => {
      const n = Number(inp[k]);
      return inp[k] !== undefined && inp[k] !== null && inp[k] !== '' && Number.isFinite(n) ? n : def;
    };
    const boolVal = (k: string, def: boolean) =>
      typeof inp[k] === 'boolean' ? Boolean(inp[k]) : def;

    return {
      visible,
      tickSize: this.tickSize,
      aggregatePeriodEnabled: boolVal('aggregatePeriodEnabled', DEFAULT_BIG_TRADES_OPTIONS.aggregatePeriodEnabled),
      aggregatePeriodMs: numVal('aggregatePeriodMs', DEFAULT_BIG_TRADES_OPTIONS.aggregatePeriodMs),
      aggregateByOrder: boolVal('aggregateByOrder', DEFAULT_BIG_TRADES_OPTIONS.aggregateByOrder),
      outlineChoice: normalizeOutlineChoice(inp['outlineChoice'] ?? DEFAULT_BIG_TRADES_OPTIONS.outlineChoice),
      maxCircleSize: numVal('maxCircleSize', DEFAULT_BIG_TRADES_OPTIONS.maxCircleSize),
      minCircleSizeEnabled: boolVal('minCircleSizeEnabled', DEFAULT_BIG_TRADES_OPTIONS.minCircleSizeEnabled),
      minCircleSize: numVal('minCircleSize', DEFAULT_BIG_TRADES_OPTIONS.minCircleSize),
      maxSizeLimitEnabled: boolVal('maxSizeLimitEnabled', DEFAULT_BIG_TRADES_OPTIONS.maxSizeLimitEnabled),
      maxSizeLimit: numVal('maxSizeLimit', DEFAULT_BIG_TRADES_OPTIONS.maxSizeLimit),
      maxDaysEnabled: boolVal('maxDaysEnabled', DEFAULT_BIG_TRADES_OPTIONS.maxDaysEnabled),
      maxDays: numVal('maxDays', DEFAULT_BIG_TRADES_OPTIONS.maxDays),
      minTradeSize: numVal('minTradeSize', DEFAULT_BIG_TRADES_OPTIONS.minTradeSize),
      askTextColor: strVal('askTextColor', DEFAULT_BIG_TRADES_OPTIONS.askTextColor),
      askFillColor: strVal('askFillColor', DEFAULT_BIG_TRADES_OPTIONS.askFillColor),
      askFontFamily: strVal('askFontFamily', DEFAULT_BIG_TRADES_OPTIONS.askFontFamily),
      askFontSize: numVal('askFontSize', DEFAULT_BIG_TRADES_OPTIONS.askFontSize),
      bidTextColor: strVal('bidTextColor', DEFAULT_BIG_TRADES_OPTIONS.bidTextColor),
      bidFillColor: strVal('bidFillColor', DEFAULT_BIG_TRADES_OPTIONS.bidFillColor),
      bidFontFamily: strVal('bidFontFamily', DEFAULT_BIG_TRADES_OPTIONS.bidFontFamily),
      bidFontSize: numVal('bidFontSize', DEFAULT_BIG_TRADES_OPTIONS.bidFontSize),
      opacityPercent: numVal('opacityPercent', DEFAULT_BIG_TRADES_OPTIONS.opacityPercent),
    };
  }

  private ensureIndicatorSeries(
    ind: IndicatorInstance,
    entry: ManagedIndicatorEntry,
    targetPane: number,
    mainVIdx: number,
    chartSettings: ChartVisualSettings,
    paneChanged = false
  ): void {
    const isVolumeIndicator = isVolumeIndicatorType(ind.type);
    const priceScaleId =
      targetPane === mainVIdx ? (isVolumeIndicator ? 'overlay_volume' : 'right') : 'right';

    const def = INDICATOR_REGISTRY[ind.type] || INDICATOR_REGISTRY[normalizeIndicatorId(ind.type)];
    const effectiveStyles: Record<string, IndicatorPlotStyle> = {
      ...(def?.defaultStyles || {}),
      ...(ind.styles || {}),
    };

    const tfVisible = isIndicatorVisibleOnTimeframe(ind, this.resolution);



    if (isVpVwapLevelsIndicator(ind.type)) {
      const plotId = 'vp_vwap';
      const style = effectiveStyles[plotId];
      const isVisible = ind.visible && tfVisible && (style ? style.visible !== false : true);
      let hostSeries = entry.series.get(plotId);
      if (!hostSeries) {
        try {
          hostSeries = this.chart.addSeries(
            LineSeries,
            {
              color: 'rgba(0, 0, 0, 0)',
              lineWidth: 1,
              lineVisible: false,
              pointMarkersVisible: false,
              crosshairMarkerVisible: false,
              priceScaleId: 'right',
              visible: true,
              lastValueVisible: false,
              priceLineVisible: false,
              autoscaleInfoProvider: () => null,
            },
            mainVIdx
          );
          entry.series.set(plotId, hostSeries);
          if (this.lastCandles.length > 0) {
            hostSeries.setData(
              this.lastCandles.map((c) => ({ time: c.time as Time, value: c.close }))
            );
          }
        } catch (err) {
          console.warn('[UniversalIndicatorConnector] Failed to create VP VWAP host series:', err);
        }
      }

      if (hostSeries) {
        let vpPrim = entry.vpVwapLevels.get(plotId);
        const vpOpts = this.mapVpVwapLevelsOptions(ind, isVisible);
        if (!vpPrim) {
          vpPrim = new VpVwapLevelsPrimitive(vpOpts);
          try {
            hostSeries.attachPrimitive(vpPrim);
            entry.vpVwapLevels.set(plotId, vpPrim);
            if (this.lastCandles.length > 0) {
              vpPrim.setData(this.lastCandles);
            }
          } catch (err) {
            console.warn('[UniversalIndicatorConnector] Failed to attach VpVwapLevelsPrimitive:', err);
          }
        } else {
          vpPrim.updateOptions(vpOpts);
        }
        if (this.lastCandles.length > 0) {
          void this.ensureVpVwapHistoryHydrated();
        }
      }
      return;
    }

    if (isKzpIndicator(ind.type)) {
      const plotId = 'kzp';
      const style = effectiveStyles[plotId];
      const isVisible = ind.visible && tfVisible && (style ? style.visible !== false : true);
      let hostSeries = entry.series.get(plotId);
      if (!hostSeries) {
        try {
          hostSeries = this.chart.addSeries(
            LineSeries,
            {
              color: 'rgba(0, 0, 0, 0)',
              lineWidth: 1,
              lineVisible: false,
              pointMarkersVisible: false,
              crosshairMarkerVisible: false,
              priceScaleId: 'right',
              visible: true,
              lastValueVisible: false,
              priceLineVisible: false,
              autoscaleInfoProvider: () => null,
            },
            mainVIdx
          );
          entry.series.set(plotId, hostSeries);
          if (this.lastCandles.length > 0) {
            hostSeries.setData(
              this.lastCandles.map((c) => ({ time: c.time as Time, value: c.close }))
            );
          }
        } catch (err) {
          console.warn(`[UniversalIndicatorConnector] Failed to create KZP host series:`, err);
        }
      }

      if (hostSeries) {
        let kzpPrim = entry.kzp.get(plotId);
        const kzpOpts = this.mapKzpOptions(ind, isVisible);
        if (!kzpPrim) {
          kzpPrim = new KzpPrimitive(kzpOpts);
          try {
            hostSeries.attachPrimitive(kzpPrim);
            entry.kzp.set(plotId, kzpPrim);
            if (this.lastCandles.length > 0) {
              kzpPrim.setData(this.lastCandles);
            }
          } catch (err) {
            console.warn('[UniversalIndicatorConnector] Failed to attach KzpPrimitive:', err);
          }
        } else {
          kzpPrim.updateOptions(kzpOpts);
        }
        if (this.lastCandles.length > 0) {
          void this.ensureKzpHistoryHydrated();
        }
      }
      return;
    }


    if (isFootprintImbalanceChartIndicator(ind.type)) {
      const plotId = 'fp_imb';
      const style = effectiveStyles[plotId];
      const isVisible = ind.visible && tfVisible && (style ? style.visible !== false : true);
      let hostSeries = entry.series.get(plotId);
      if (!hostSeries) {
        try {
          hostSeries = this.chart.addSeries(
            LineSeries,
            {
              color: 'rgba(0, 0, 0, 0)',
              lineWidth: 1,
              lineVisible: false,
              pointMarkersVisible: false,
              crosshairMarkerVisible: false,
              priceScaleId: 'right',
              visible: true,
              lastValueVisible: false,
              priceLineVisible: false,
              autoscaleInfoProvider: () => null,
            },
            mainVIdx
          );
          entry.series.set(plotId, hostSeries);
          if (this.lastCandles.length > 0) {
            hostSeries.setData(
              this.lastCandles.map((c) => ({ time: c.time as Time, value: c.close }))
            );
          }
        } catch (err) {
          console.warn('[UniversalIndicatorConnector] Failed to create FootprintImbalanceChart host series:', err);
        }
      }

      if (hostSeries) {
        let fpImbPrim = entry.footprintImbalance.get(plotId);
        const fpImbOpts = this.mapFootprintImbalanceChartOptions(ind, isVisible);
        if (!fpImbPrim) {
          fpImbPrim = new FootprintImbalanceChartPrimitive(fpImbOpts);
          try {
            hostSeries.attachPrimitive(fpImbPrim);
            entry.footprintImbalance.set(plotId, fpImbPrim);
            if (this.lastCandles.length > 0) {
              fpImbPrim.setData(this.lastCandles, this.footprintMap);
            }
          } catch (err) {
            console.warn('[UniversalIndicatorConnector] Failed to attach FootprintImbalanceChartPrimitive:', err);
          }
        } else {
          fpImbPrim.updateOptions(fpImbOpts);
        }
      }
      return;
    }


    if (isFvgIfvgIndicator(ind.type)) {
      const plotId = 'fvg_ifvg';
      const style = effectiveStyles[plotId];
      const isVisible = ind.visible && tfVisible && (style ? style.visible !== false : true);
      let hostSeries = entry.series.get(plotId);
      if (!hostSeries) {
        try {
          hostSeries = this.chart.addSeries(
            LineSeries,
            {
              color: 'rgba(0, 0, 0, 0)',
              lineWidth: 1,
              lineVisible: false,
              pointMarkersVisible: false,
              crosshairMarkerVisible: false,
              priceScaleId: 'right',
              visible: true,
              lastValueVisible: false,
              priceLineVisible: false,
              autoscaleInfoProvider: () => null,
            },
            mainVIdx
          );
          entry.series.set(plotId, hostSeries);
          if (this.lastCandles.length > 0) {
            hostSeries.setData(
              this.lastCandles.map((c) => ({ time: c.time as Time, value: c.close }))
            );
          }
        } catch (err) {
          console.warn('[UniversalIndicatorConnector] Failed to create FVG&IFVG host series:', err);
        }
      }

      if (hostSeries) {
        let fvgPrim = entry.fvgIfvg.get(plotId);
        const fvgOpts = this.mapFvgIfvgOptions(ind, isVisible);
        if (!fvgPrim) {
          fvgPrim = new FvgIfvgPrimitive(fvgOpts);
          try {
            hostSeries.attachPrimitive(fvgPrim);
            entry.fvgIfvg.set(plotId, fvgPrim);
            if (this.lastCandles.length > 0) {
              fvgPrim.setData(this.lastCandles, this.footprintMap);
            }
          } catch (err) {
            console.warn('[UniversalIndicatorConnector] Failed to attach FvgIfvgPrimitive:', err);
          }
        } else {
          fvgPrim.updateOptions(fvgOpts);
        }
      }
      return;
    }

    if (isBigTradesIndicator(ind.type)) {
      const plotId = 'big_trades';
      const style = effectiveStyles[plotId];
      const isVisible = ind.visible && tfVisible && (style ? style.visible !== false : true);
      let hostSeries = entry.series.get(plotId);
      if (!hostSeries) {
        try {
          hostSeries = this.chart.addSeries(
            LineSeries,
            {
              color: 'rgba(0, 0, 0, 0)',
              lineWidth: 1,
              lineVisible: false,
              pointMarkersVisible: false,
              crosshairMarkerVisible: false,
              priceScaleId: 'right',
              visible: true,
              lastValueVisible: false,
              priceLineVisible: false,
              autoscaleInfoProvider: () => null,
            },
            mainVIdx
          );
          entry.series.set(plotId, hostSeries);
          if (this.lastCandles.length > 0) {
            hostSeries.setData(
              this.lastCandles.map((c) => ({ time: c.time as Time, value: c.close }))
            );
          }
        } catch (err) {
          console.warn('[UniversalIndicatorConnector] Failed to create BigTrades host series:', err);
        }
      }

      if (hostSeries) {
        let btPrim = entry.bigTrades.get(plotId);
        const btOpts = this.mapBigTradesOptions(ind, isVisible);
        if (!btPrim) {
          btPrim = new BigTradesPrimitive(btOpts);
          try {
            hostSeries.attachPrimitive(btPrim);
            entry.bigTrades.set(plotId, btPrim);
            if (this.lastCandles.length > 0) {
              btPrim.setData(this.lastCandles);
            }
            if (this.historicalTicks.length > 0) {
              btPrim.setHistoricalTicks(this.historicalTicks);
            }
          } catch (err) {
            console.warn('[UniversalIndicatorConnector] Failed to attach BigTradesPrimitive:', err);
          }
        } else {
          btPrim.updateOptions(btOpts);
        }
      }
      return;
    }

    for (const [plotId, style] of Object.entries(effectiveStyles)) {
      const isVisible = ind.visible && tfVisible && (style ? style.visible !== false : true);
      const plotDirective = def?.plots?.find((p) => p.id === plotId);
      const isCandlestick =
        isCvdIndicator(ind.type) ||
        style?.plotType === 'candlestick' ||
        plotDirective?.type === 'candlestick';
      const isHistogram = !isCandlestick && style?.plotType === 'histogram';
      const showPriceScale =
        (ind.showLabelsOnPriceScale !== false) &&
        (style?.lastValueVisible !== false) &&
        (chartSettings.indicatorsPriceScaleMode !== 'Hidden');

      const isPlotOverlay = plotDirective ? plotDirective.overlay !== false : (style?.overlay !== false);

      let plotPriceScaleId = priceScaleId;
      if (targetPane === mainVIdx && !isVolumeIndicator && !isPlotOverlay) {
        plotPriceScaleId = `overlay_${ind.id}_${plotId}`;
      }

      const autoscaleInfoProvider: AutoscaleInfoProvider | undefined =
        targetPane !== mainVIdx ? this.getOrCreateAutoscaleProvider(entry, plotId) : undefined;

      let seriesApi = entry.series.get(plotId);
      if (!seriesApi) {
        try {
          if (isCandlestick) {
            const upColor = style?.colorUp || '#089981';
            const downColor = style?.colorDown || '#f23645';
            seriesApi = this.chart.addSeries(
              CandlestickSeries,
              {
                upColor,
                downColor,
                wickUpColor: upColor,
                wickDownColor: downColor,
                borderVisible: false,
                priceScaleId: plotPriceScaleId,
                visible: isVisible,
                lastValueVisible: showPriceScale,
                priceLineVisible: Boolean(style?.priceLineVisible),
                autoscaleInfoProvider,
              },
              targetPane
            );
          } else if (isHistogram) {
            seriesApi = this.chart.addSeries(
              HistogramSeries,
              {
                color: style?.color || '#089981',
                priceFormat: isVolumeIndicator ? { type: 'volume' } : undefined,
                priceScaleId: plotPriceScaleId,
                visible: isVisible,
                lastValueVisible: showPriceScale,
                priceLineVisible: false,
                autoscaleInfoProvider,
              },
              targetPane
            );
            if (targetPane === mainVIdx) {
              if (isVolumeIndicator) {
                seriesApi.priceScale().applyOptions({
                  scaleMargins: { top: 0.8, bottom: 0 },
                });
              } else if (!isPlotOverlay) {
                seriesApi.priceScale().applyOptions({
                  scaleMargins: { top: 0.75, bottom: 0.02 },
                });
              }
            }
          } else if (isDiscontinuousPlot(ind.type, plotId)) {
            // =========================================================================
            // DISCONTINUOUS MULTI-STATE SERIES (Supertrend, Tillson T3, Trailing Stops)
            // =========================================================================
            const defaultRegimeColor = plotId === 'down' ? '#F23645' : '#089981';
            const customPaneView = new DiscontinuousLinePaneView({
              color: style?.color || defaultRegimeColor,
              lineWidth: (style?.lineWidth || 2) as 1 | 2 | 3 | 4,
              lineStyle: getIndicatorLineStyle(style?.lineStyle),
              lineType: style?.plotType === 'stepline' ? LineType.WithSteps : LineType.Simple,
              pointMarkersVisible: style?.plotType === 'circles' || style?.plotType === 'cross',
              pointMarkersRadius: 3,
            });

            seriesApi = this.chart.addCustomSeries(
              customPaneView,
              {
                color: style?.color || defaultRegimeColor,
                priceScaleId: plotPriceScaleId,
                priceFormat: isVolumeIndicator ? { type: 'volume' } : undefined,
                visible: isVisible,
                lastValueVisible: showPriceScale,
                priceLineVisible: Boolean(style?.priceLineVisible),
                autoscaleInfoProvider,
              },
              targetPane
            ) as unknown as ISeriesApi<SeriesType, Time>;
            if (targetPane === mainVIdx) {
              if (isVolumeIndicator) {
                seriesApi.priceScale().applyOptions({
                  scaleMargins: { top: 0.8, bottom: 0 },
                });
              } else if (!isPlotOverlay) {
                seriesApi.priceScale().applyOptions({
                  scaleMargins: { top: 0.75, bottom: 0.02 },
                });
              }
            }
          } else {
            seriesApi = this.chart.addSeries(
              LineSeries,
              {
                color: style?.color || '#2962ff',
                lineWidth: (style?.lineWidth || 2) as 1 | 2 | 3 | 4,
                lineStyle: getIndicatorLineStyle(style?.lineStyle),
                lineType: style?.plotType === 'stepline' ? LineType.WithSteps : LineType.Simple,
                pointMarkersVisible: style?.plotType === 'circles' || style?.plotType === 'cross',
                pointMarkersRadius: 3,
                crosshairMarkerVisible: false,
                priceScaleId: plotPriceScaleId,
                priceFormat: isVolumeIndicator ? { type: 'volume' } : undefined,
                visible: isVisible,
                lastValueVisible: showPriceScale,
                priceLineVisible: Boolean(style?.priceLineVisible),
                autoscaleInfoProvider,
              },
              targetPane
            );
            if (targetPane === mainVIdx) {
              if (isVolumeIndicator) {
                seriesApi.priceScale().applyOptions({
                  scaleMargins: { top: 0.8, bottom: 0 },
                });
              } else if (!isPlotOverlay) {
                seriesApi.priceScale().applyOptions({
                  scaleMargins: { top: 0.75, bottom: 0.02 },
                });
              }
            }
          }

          if (targetPane !== mainVIdx) {
            seriesApi.priceScale().applyOptions({
              textColor: chartSettings.scalesTextColor || '#787b86',
              borderColor: chartSettings.scalesLineColor || '#2a2e39',
              autoScale: true,
              scaleMargins: { top: 0.1, bottom: 0.1 },
            });
          } else {
            seriesApi.priceScale().applyOptions({
              textColor: chartSettings.scalesTextColor || '#787b86',
              borderColor: chartSettings.scalesLineColor || '#2a2e39',
            });
          }

          entry.series.set(plotId, seriesApi);
        } catch (err) {
          console.warn(`[UniversalIndicatorConnector] Failed to create series for ${ind.id}:${plotId}:`, err);
        }
      } else {
        try {
          if (targetPane !== mainVIdx) {
            seriesApi.priceScale().applyOptions({
              autoScale: true,
              scaleMargins: { top: 0.1, bottom: 0.1 },
            });
          } else if (!isPlotOverlay) {
            seriesApi.priceScale().applyOptions({
              scaleMargins: { top: 0.75, bottom: 0.02 },
            });
          }
          const paneAutoscalePatch = paneChanged ? { autoscaleInfoProvider } : {};
          if (isCandlestick) {
            const upColor = style?.colorUp || '#089981';
            const downColor = style?.colorDown || '#f23645';
            seriesApi.applyOptions({
              upColor,
              downColor,
              wickUpColor: upColor,
              wickDownColor: downColor,
              borderVisible: false,
              visible: isVisible,
              lastValueVisible: showPriceScale,
              priceLineVisible: Boolean(style?.priceLineVisible),
              ...paneAutoscalePatch,
            });
          } else if (isHistogram) {
            seriesApi.applyOptions({
              color: style?.color || '#089981',
              visible: isVisible,
              lastValueVisible: showPriceScale,
              priceLineVisible: false,
              ...paneAutoscalePatch,
            });
          } else if (isDiscontinuousPlot(ind.type, plotId)) {
            const defaultRegimeColor = plotId === 'down' ? '#F23645' : '#089981';
            (seriesApi as unknown as DiscontinuousLineSeriesApi).applyOptions({
              color: style?.color || defaultRegimeColor,
              lineWidth: (style?.lineWidth || 2) as 1 | 2 | 3 | 4,
              lineStyle: getIndicatorLineStyle(style?.lineStyle),
              lineType: style?.plotType === 'stepline' ? LineType.WithSteps : LineType.Simple,
              pointMarkersVisible: style?.plotType === 'circles' || style?.plotType === 'cross',
              visible: isVisible,
              lastValueVisible: showPriceScale,
              priceLineVisible: Boolean(style?.priceLineVisible),
              ...paneAutoscalePatch,
            });
          } else {
            seriesApi.applyOptions({
              color: style?.color || '#2962ff',
              lineWidth: (style?.lineWidth || 2) as 1 | 2 | 3 | 4,
              lineStyle: getIndicatorLineStyle(style?.lineStyle),
              lineType: style?.plotType === 'stepline' ? LineType.WithSteps : LineType.Simple,
              pointMarkersVisible: style?.plotType === 'circles' || style?.plotType === 'cross',
              crosshairMarkerVisible: false,
              visible: isVisible,
              lastValueVisible: showPriceScale,
              priceLineVisible: Boolean(style?.priceLineVisible),
              ...paneAutoscalePatch,
            });
          }
        } catch {}
      }
    }
  }

  private syncLevels(
    ind: IndicatorInstance,
    entry: ManagedIndicatorEntry,
    _chartSettings: ChartVisualSettings
  ): void {
    const firstSeries = Array.from(entry.series.values())[0];
    const nextLevelsSig = stableSerialize(ind.levels || []);

    if (entry.levelsSignature === nextLevelsSig && entry.priceLinesHost === firstSeries) {
      return;
    }

    if (entry.priceLines.length > 0) {
      const host = entry.priceLinesHost || firstSeries;
      if (host) {
        for (const pl of entry.priceLines) {
          try {
            host.removePriceLine(pl);
          } catch {}
        }
      }
      entry.priceLines = [];
    }

    entry.levelsSignature = nextLevelsSig;
    entry.priceLinesHost = firstSeries;

    if (!ind.levels || ind.levels.length === 0 || !firstSeries) {
      return;
    }

    for (const lvl of ind.levels) {
      if (lvl.visible !== false) {
        try {
          const rawLabel = (lvl.label || '').trim();
          const isOverbought = /overbought|upper/i.test(rawLabel) || lvl.value === 70 || lvl.value === 80;
          const isOversold = /oversold|lower/i.test(rawLabel) || lvl.value === 30 || lvl.value === 20;
          const isMidline = /midline|middle|zero/i.test(rawLabel) || lvl.value === 50;

          let effectiveColor = lvl.color;
          if (!effectiveColor || effectiveColor === '#787B86' || effectiveColor === '#787b86' || effectiveColor === '#434651') {
            if (isOverbought) effectiveColor = '#F23645';
            else if (isOversold) effectiveColor = '#089981';
            else if (isMidline) effectiveColor = '#787B86';
          }

          // Strip redundant trailing numbers like "(70)" so title badge cleanly reads "Overbought"
          const cleanTitle = (rawLabel || `${lvl.value}`).replace(/\s*\(\s*[-+]?\d*\.?\d+\s*\)\s*$/, '');

          const pl = firstSeries.createPriceLine({
            price: lvl.value,
            color: effectiveColor,
            lineWidth: (lvl.lineWidth || 1) as 1 | 2 | 3 | 4,
            lineStyle: getIndicatorLineStyle(lvl.lineStyle),
            axisLabelVisible: true,
            title: cleanTitle,
            axisLabelColor: effectiveColor,
            axisLabelTextColor: '#FFFFFF',
          });
          entry.priceLines.push(pl);
        } catch {}
      }
    }
  }

  private syncBands(ind: IndicatorInstance, entry: ManagedIndicatorEntry): void {
    const def = INDICATOR_REGISTRY[ind.type] || INDICATOR_REGISTRY[normalizeIndicatorId(ind.type)];
    const effectiveBands =
      ind.bands && ind.bands.length > 0
        ? ind.bands
        : (def?.defaultBands || []);

    if (!entry.bandAttachedSeries) {
      entry.bandAttachedSeries = new Map();
    }

    if (effectiveBands.length === 0) {
      for (const [id, bandPrim] of entry.bands.entries()) {
        const attached = entry.bandAttachedSeries.get(id) || Array.from(entry.series.values())[0];
        if (attached) {
          try {
            attached.detachPrimitive(bandPrim);
          } catch {}
        }
      }
      entry.bands.clear();
      entry.bandAttachedSeries.clear();
      return;
    }

    const firstSeries = Array.from(entry.series.values())[0];
    if (!firstSeries) return;

    // Helper to pick the best visible host series for this band
    const findTargetSeries = (band: IndicatorBandStyle) => {
      const upperSeries = entry.series.get(band.upperPlotId);
      const lowerSeries = entry.series.get(band.lowerPlotId);
      const upperVisible = ind.styles[band.upperPlotId]?.visible !== false;
      const lowerVisible = ind.styles[band.lowerPlotId]?.visible !== false;

      if (upperSeries && upperVisible) return upperSeries;
      if (lowerSeries && lowerVisible) return lowerSeries;

      for (const [pId, s] of entry.series.entries()) {
        if (ind.styles[pId]?.visible !== false) {
          return s;
        }
      }
      return upperSeries || lowerSeries || firstSeries;
    };

    const currentBandIds = new Set(effectiveBands.map((b) => b.id));
    for (const [id, bandPrim] of entry.bands.entries()) {
      if (!currentBandIds.has(id)) {
        const attached = entry.bandAttachedSeries.get(id) || firstSeries;
        if (attached) {
          try {
            attached.detachPrimitive(bandPrim);
          } catch {}
        }
        entry.bands.delete(id);
        entry.bandAttachedSeries.delete(id);
      }
    }

    for (const band of effectiveBands) {
      const targetSeries = findTargetSeries(band);
      if (!targetSeries) continue;

      let bandPrim = entry.bands.get(band.id);
      const currentAttached = entry.bandAttachedSeries.get(band.id);

      if (!bandPrim) {
        bandPrim = new BandFillPrimitive(band.fillColor);
        bandPrim.setVisible(band.visible !== false);
        try {
          targetSeries.attachPrimitive(bandPrim);
          entry.bands.set(band.id, bandPrim);
          entry.bandAttachedSeries.set(band.id, targetSeries);
        } catch (err) {
          console.warn('[UniversalIndicatorConnector] Failed to attach BandFillPrimitive:', err);
        }
      } else {
        bandPrim.setFillColor(band.fillColor);
        bandPrim.setVisible(band.visible !== false);
        if (currentAttached && currentAttached !== targetSeries) {
          try {
            currentAttached.detachPrimitive(bandPrim);
            targetSeries.attachPrimitive(bandPrim);
            entry.bandAttachedSeries.set(band.id, targetSeries);
          } catch (err) {
            console.warn('[UniversalIndicatorConnector] Failed to reattach BandFillPrimitive:', err);
          }
        }
      }
    }
  }

  private applyPlotSeriesData(
    ind: IndicatorInstance,
    entry: ManagedIndicatorEntry,
    plotId: string,
    points: IndicatorPlotDataPoint[],
    candleMap: Map<number, Candle>
  ): void {
    const seriesApi = entry.series.get(plotId);
    if (!seriesApi) return;

    // Filter finite numeric timestamps & values and ensure strictly ascending unique time
    const validPoints: IndicatorPlotDataPoint[] = [];
    let ptsInOrder = true;
    let prevPtTime = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt || !Number.isFinite(pt.time) || pt.time <= 0 || !Number.isFinite(pt.value)) continue;
      if (pt.time <= prevPtTime) ptsInOrder = false;
      prevPtTime = pt.time;
      validPoints.push(pt);
    }
    if (!ptsInOrder && validPoints.length > 1) {
      validPoints.sort((a, b) => a.time - b.time);
      let writeIdx = 0;
      for (let i = 0; i < validPoints.length; i++) {
        if (writeIdx > 0 && validPoints[writeIdx - 1].time === validPoints[i].time) {
          validPoints[writeIdx - 1] = validPoints[i];
        } else {
          validPoints[writeIdx++] = validPoints[i];
        }
      }
      validPoints.length = writeIdx;
    }
    points = validPoints;

    const style = ind.styles[plotId];
    const isHistogram = style?.plotType === 'histogram';
    const isDiscontinuous = isDiscontinuousPlot(ind.type, plotId);
    const defaultRegimeColor = plotId === 'down' ? '#F23645' : '#089981';

    try {
      if (isHistogram) {
        const colorUp = style?.colorUp || style?.color || '#089981';
        const colorDown = style?.colorDown || '#f23645';
        const histData: HistogramData<Time>[] = points.map((pt) => {
          const candle = candleMap.get(pt.time);
          const isUp = candle ? candle.close >= candle.open : pt.value >= 0;
          return {
            time: pt.time as Time,
            value: pt.value,
            color: pt.color || (isUp ? colorUp : colorDown),
          };
        });
        seriesApi.setData(histData);
      } else if (isDiscontinuous) {
        seriesApi.setData(
          points.map((pt) => ({
            time: pt.time as Time,
            value: pt.value,
            color: pt.color || style?.color || defaultRegimeColor,
          }))
        );
      } else {
        seriesApi.setData(
          points.map((pt) => ({
            time: pt.time as Time,
            value: pt.value,
            ...(pt.color ? { color: pt.color } : {}),
          }))
        );
      }

      if (entry.paneIndex !== this.mainPaneIndex) {
        this.chart.priceScale('right', entry.paneIndex).applyOptions({
          autoScale: true,
          scaleMargins: { top: 0.1, bottom: 0.1 },
        });
      }
    } catch (err) {
      console.warn(`[UniversalIndicatorConnector] Failed to setData on ${ind.id}:${plotId}`, err);
    }

    if (!entry.appliedStyleSignatures) entry.appliedStyleSignatures = {};
    entry.appliedStyleSignatures[plotId] = `${style?.color || ''}|${style?.colorUp || ''}|${style?.colorDown || ''}|${style?.plotType || ''}`;
  }

  private refreshBandsFromCache(ind: IndicatorInstance, entry: ManagedIndicatorEntry): void {
    const def = INDICATOR_REGISTRY[ind.type] || INDICATOR_REGISTRY[normalizeIndicatorId(ind.type)];
    const effectiveBands =
      ind.bands && ind.bands.length > 0
        ? ind.bands
        : (def?.defaultBands || []);

    if (effectiveBands.length === 0) return;

    for (const band of effectiveBands) {
      const bandPrim = entry.bands.get(band.id);
      if (!bandPrim) continue;

      const upperPts = entry.cachedPlots[band.upperPlotId] || [];
      const lowerPts = entry.cachedPlots[band.lowerPlotId] || [];

      const lowerMap = new Map<number, number>();
      for (let i = 0; i < lowerPts.length; i++) {
        lowerMap.set(lowerPts[i].time, lowerPts[i].value);
      }

      const bandPoints: BandPoint[] = [];
      for (let i = 0; i < upperPts.length; i++) {
        const t = upperPts[i].time;
        const lowVal = lowerMap.get(t);
        if (lowVal !== undefined) {
          bandPoints.push({
            time: t,
            upper: upperPts[i].value,
            lower: lowVal,
          });
        }
      }

      bandPrim.updateData(bandPoints, band.fillColor, band.visible !== false);
    }
  }

  /**
   * Evaluates indicators strictly off the main thread:
   * 1. Volume is mapped directly from candle volume (no math).
   * 2. Technical indicators are evaluated via POST /api/indicators/eval in Go ONLY when
   *    candles changed or an indicator's type/inputs changed.
   */
  private async evaluateOffThread(candles: Candle[]): Promise<void> {
    if (candles.length === 0 || this.currentIndicators.length === 0) return;
    const currentEpoch = ++this.evalEpoch;

    const firstTime = candles[0]?.time ?? 0;
    const lastCandle = candles[candles.length - 1];
    const candlesSig = `${this.symbol}|${this.resolution}|${candles.length}|${firstTime}|${lastCandle?.time ?? 0}|${lastCandle?.close ?? 0}|${lastCandle?.volume ?? 0}`;
    const candlesChanged = this.lastEvalCandlesSig !== candlesSig;
    this.lastEvalCandlesSig = candlesSig;

    let candleMap: Map<number, Candle> | null = null;
    const getCandleMap = (): Map<number, Candle> => {
      if (!candleMap) {
        candleMap = new Map<number, Candle>();
        for (let i = 0; i < candles.length; i++) {
          candleMap.set(candles[i].time, candles[i]);
        }
      }
      return candleMap;
    };

    // 1. Process volume indicator directly from OHLCV candles (only when candles or volume colors changed)
    for (const ind of this.currentIndicators) {
      if (isVolumeIndicatorType(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (!entry) continue;

        const volStyle = ind.styles['vol'];
        const volStyleSig = `${volStyle?.colorUp || ''}|${volStyle?.colorDown || ''}|${volStyle?.color || ''}`;
        const volStyleChanged = entry.appliedStyleSignatures?.['vol'] !== volStyleSig;
        if (!candlesChanged && !volStyleChanged && entry.cachedPlots['vol']?.length) {
          continue;
        }

        const volSeries = entry.series.get('vol');
        if (volSeries) {
          const colorUp = volStyle?.colorUp || volStyle?.color || '#089981';
          const colorDown = volStyle?.colorDown || '#f23645';
          const histData: HistogramData<Time>[] = candles.map((c) => ({
            time: c.time as Time,
            value: c.volume,
            color: c.close >= c.open ? colorUp : colorDown,
          }));
          try {
            volSeries.setData(histData);
            if (entry.paneIndex !== this.mainPaneIndex) {
              this.chart.priceScale('right', entry.paneIndex).applyOptions({
                autoScale: true,
                scaleMargins: { top: 0.1, bottom: 0.1 },
              });
            }
          } catch {}

          entry.cachedPlots['vol'] = candles.map((c) => ({
            time: c.time,
            value: c.volume,
            color: c.close >= c.open ? colorUp : colorDown,
          }));
          entry.latestValues['vol'] = lastCandle ? lastCandle.volume : null;
          if (!entry.appliedStyleSignatures) entry.appliedStyleSignatures = {};
          entry.appliedStyleSignatures['vol'] = volStyleSig;
        }
      }
    }

    // 2. Partition non-volume indicators into dirty (needs Go eval) vs style/visibility-only (client-side only)
    const dirtyOffThreadIndicators: EvalIndicatorInstancePayload[] = [];
    const dirtyEvalKeys = new Map<string, string>();

    for (const ind of this.currentIndicators) {
      if (isVpVwapLevelsIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (entry && (candlesChanged || entry.vpVwapCandlesSig !== candlesSig)) {
          entry.vpVwapCandlesSig = candlesSig;
          const hostSeries = entry.series.get('vp_vwap');
          if (hostSeries) {
            try {
              hostSeries.setData(candles.map((c) => ({ time: c.time as Time, value: c.close })));
            } catch {}
          }
          const vpPrim = entry.vpVwapLevels.get('vp_vwap');
          if (vpPrim) {
            vpPrim.setData(candles);
            void this.ensureVpVwapHistoryHydrated();
          }
        }
        continue;
      }
      if (isKzpIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (entry && (candlesChanged || entry.kzpCandlesSig !== candlesSig)) {
          entry.kzpCandlesSig = candlesSig;
          const hostSeries = entry.series.get('kzp');
          if (hostSeries) {
            try {
              hostSeries.setData(candles.map((c) => ({ time: c.time as Time, value: c.close })));
            } catch {}
          }
          const kzpPrim = entry.kzp.get('kzp');
          if (kzpPrim) {
            kzpPrim.setData(candles);
            void this.ensureKzpHistoryHydrated();
          }
        }
        continue;
      }
      if (isFootprintImbalanceChartIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (entry && (candlesChanged || entry.fpImbCandlesSig !== candlesSig)) {
          entry.fpImbCandlesSig = candlesSig;
          const hostSeries = entry.series.get('fp_imb');
          if (hostSeries) {
            try {
              hostSeries.setData(candles.map((c) => ({ time: c.time as Time, value: c.close })));
            } catch {}
          }
          const fpImbPrim = entry.footprintImbalance.get('fp_imb');
          if (fpImbPrim) {
            fpImbPrim.setData(candles, this.footprintMap);
          }
        }
        continue;
      }
      if (isFvgIfvgIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (entry && (candlesChanged || entry.fvgIfvgCandlesSig !== candlesSig)) {
          entry.fvgIfvgCandlesSig = candlesSig;
          const hostSeries = entry.series.get('fvg_ifvg');
          if (hostSeries) {
            try {
              hostSeries.setData(candles.map((c) => ({ time: c.time as Time, value: c.close })));
            } catch {}
          }
          const fvgPrim = entry.fvgIfvg.get('fvg_ifvg');
          if (fvgPrim) {
            fvgPrim.setData(candles, this.footprintMap);
          }
        }
        continue;
      }
      if (isCvdIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (entry) {
          this.syncCvdSeriesData(entry, this.lastCandles);
        }
        continue;
      }
      if (isBigTradesIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (entry && (candlesChanged || entry.bigTradesCandlesSig !== candlesSig)) {
          entry.bigTradesCandlesSig = candlesSig;
          const hostSeries = entry.series.get('big_trades');
          if (hostSeries) {
            try {
              hostSeries.setData(candles.map((c) => ({ time: c.time as Time, value: c.close })));
            } catch {}
          }
          const btPrim = entry.bigTrades.get('big_trades');
          if (btPrim) {
            btPrim.setData(candles);
          }
        }
        continue;
      }
      if (isCvdIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (entry && (candlesChanged || entry.cvdCandlesSig !== candlesSig)) {
          entry.cvdCandlesSig = candlesSig;
          this.syncCvdSeriesData(entry, candles);
        }
        continue;
      }
      if (isVolumeIndicatorType(ind.type)) continue;

      const entry = this.managed.get(ind.id);
      const evalKey = `${ind.type}|${stableSerialize(ind.inputs || {})}`;
      const hasCachedPlots = entry ? Object.keys(entry.cachedPlots).length > 0 : false;
      const needsEval = candlesChanged || this.lastEvalKeyMap.get(ind.id) !== evalKey || !hasCachedPlots;

      if (needsEval) {
        dirtyOffThreadIndicators.push({
          instanceId: ind.id,
          indicatorId: LEGACY_INDICATOR_MIGRATION_MAP[ind.type] || ind.type,
          inputs: (ind.inputs || {}) as Record<string, unknown>,
        });
        dirtyEvalKeys.set(ind.id, evalKey);
      } else if (entry) {
        // Apply any style-driven data coloring updates (e.g. histogram colorUp/colorDown or discontinuous color)
        for (const [plotId, pts] of Object.entries(entry.cachedPlots)) {
          const style = ind.styles[plotId];
          const nextSig = `${style?.color || ''}|${style?.colorUp || ''}|${style?.colorDown || ''}|${style?.plotType || ''}`;
          const prevSig = entry.appliedStyleSignatures?.[plotId];
          if (
            prevSig !== nextSig &&
            (style?.plotType === 'histogram' || isDiscontinuousPlot(ind.type, plotId))
          ) {
            this.applyPlotSeriesData(ind, entry, plotId, pts, getCandleMap());
          } else if (entry.appliedStyleSignatures) {
            entry.appliedStyleSignatures[plotId] = nextSig;
          }
        }
        this.refreshBandsFromCache(ind, entry);
      }
    }

    if (dirtyOffThreadIndicators.length === 0) {
      this.options.onLatestValuesChange?.(this.getLatestValues());
      return;
    }

    try {
      const evalData = await transport.evaluateIndicators({
        symbol: this.symbol,
        resolution: this.resolution,
        candles: candles.map((c) => ({
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume,
        })),
        indicators: dirtyOffThreadIndicators,
      });

      if (this.evalEpoch !== currentEpoch || this.isDestroyed) {
        return;
      }

      for (const [id, key] of dirtyEvalKeys.entries()) {
        this.lastEvalKeyMap.set(id, key);
      }

      if (evalData && Array.isArray(evalData.results)) {
        this.ingestEvalResults(evalData.results, getCandleMap());
      }
    } catch (err) {
      if (this.evalEpoch !== currentEpoch || this.isDestroyed) {
        return;
      }
      console.warn('[UniversalIndicatorConnector] Evaluation request error:', err);
    }
  }

  private ingestEvalResults(
    results: EvalResultPayload[],
    candleMap: Map<number, Candle>
  ): void {
    for (const res of results) {
      const entry = this.managed.get(res.instanceId);
      const ind = this.currentIndicators.find((i) => i.id === res.instanceId);
      if (!entry || !ind) continue;

      for (const [plotId, points] of Object.entries(res.plots)) {
        entry.cachedPlots[plotId] = points;
        this.applyPlotSeriesData(ind, entry, plotId, points, candleMap);

        const lastPt = points[points.length - 1];
        const lastCandle = this.lastCandles[this.lastCandles.length - 1];
        const isDiscontinuous = isDiscontinuousPlot(ind.type, plotId);
        const isActiveOnLatestBar = Boolean(lastPt && lastCandle && lastPt.time === lastCandle.time);

        // Discontinuous regime plots (up/down) show null in HUD if not active on latest candle
        entry.latestValues[plotId] = (!isDiscontinuous || isActiveOnLatestBar) && lastPt
          ? lastPt.value
          : null;
      }

      this.refreshBandsFromCache(ind, entry);
    }

    this.options.onLatestValuesChange?.(this.getLatestValues());
  }

  /**
   * Real-time unthrottled live tick ingestion for indicators.
   * Runs in O(1) time without blocking the UI thread.
   */
  public updateRealtimeCandle(candle: Candle): void {
    if (this.isDestroyed) return;

    if (this.lastCandles.length > 0) {
      const last = this.lastCandles[this.lastCandles.length - 1];
      if (last.time === candle.time) {
        this.lastCandles[this.lastCandles.length - 1] = candle;
      } else if (candle.time > last.time) {
        this.lastCandles.push(candle);
        if (this.lastCandles.length > MAX_CACHED_CANDLES) {
          this.lastCandles.splice(0, this.lastCandles.length - MAX_CACHED_CANDLES);
        }
      }
    }

    for (const ind of this.currentIndicators) {
      if (isVpVwapLevelsIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (!entry) continue;
        const hostSeries = entry.series.get('vp_vwap');
        if (hostSeries) {
          try {
            hostSeries.update({ time: candle.time as Time, value: candle.close });
          } catch {}
        }
        const vpPrim = entry.vpVwapLevels.get('vp_vwap');
        if (vpPrim) {
          vpPrim.updateRealtimeCandle(candle);
        }
        continue;
      }
      if (isKzpIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (!entry) continue;
        const hostSeries = entry.series.get('kzp');
        if (hostSeries) {
          try {
            hostSeries.update({ time: candle.time as Time, value: candle.close });
          } catch {}
        }
        const kzpPrim = entry.kzp.get('kzp');
        if (kzpPrim) {
          kzpPrim.updateRealtimeCandle(candle);
        }
        continue;
      }
      if (isFootprintImbalanceChartIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (!entry) continue;
        const hostSeries = entry.series.get('fp_imb');
        if (hostSeries) {
          try {
            hostSeries.update({ time: candle.time as Time, value: candle.close });
          } catch {}
        }
        const fpImbPrim = entry.footprintImbalance.get('fp_imb');
        if (fpImbPrim) {
          fpImbPrim.updateRealtimeCandle(candle);
        }
        continue;
      }
      if (isFvgIfvgIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (!entry) continue;
        const hostSeries = entry.series.get('fvg_ifvg');
        if (hostSeries) {
          try {
            hostSeries.update({ time: candle.time as Time, value: candle.close });
          } catch {}
        }
        const fvgPrim = entry.fvgIfvg.get('fvg_ifvg');
        if (fvgPrim) {
          fvgPrim.updateRealtimeCandle(candle);
        }
        continue;
      }
      if (isCvdIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (entry) {
          this.syncCvdSeriesData(entry, this.lastCandles);
        }
        continue;
      }
      if (isBigTradesIndicator(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (!entry) continue;
        const hostSeries = entry.series.get('big_trades');
        if (hostSeries) {
          try {
            hostSeries.update({ time: candle.time as Time, value: candle.close });
          } catch {}
        }
        const btPrim = entry.bigTrades.get('big_trades');
        if (btPrim) {
          btPrim.updateRealtimeCandle(candle);
        }
        continue;
      }
      if (isVolumeIndicatorType(ind.type)) {
        const entry = this.managed.get(ind.id);
        if (!entry) continue;

        const volStyle = ind.styles['vol'];
        const volSeries = entry.series.get('vol');
        if (volSeries) {
          const colorUp = volStyle?.colorUp || volStyle?.color || '#089981';
          const colorDown = volStyle?.colorDown || '#f23645';
          const isUp = candle.close >= candle.open;
          try {
            volSeries.update({
              time: candle.time as Time,
              value: candle.volume,
              color: isUp ? colorUp : colorDown,
            });
          } catch {}

          entry.latestValues['vol'] = candle.volume;

          const cached = entry.cachedPlots['vol'] || [];
          if (cached.length > 0 && cached[cached.length - 1].time === candle.time) {
            cached[cached.length - 1].value = candle.volume;
            cached[cached.length - 1].color = isUp ? colorUp : colorDown;
          } else {
            cached.push({
              time: candle.time,
              value: candle.volume,
              color: isUp ? colorUp : colorDown,
            });
            if (cached.length > MAX_CACHED_CANDLES) {
              cached.splice(0, cached.length - MAX_CACHED_CANDLES);
            }
          }
          entry.cachedPlots['vol'] = cached;
        }
      }
    }
  }

  /**
   * Attach or update footprint orderflow primitive data on a chart.
   */
  public updateFootprintData(instanceId: string, bars: FootprintBar[]): void {
    const entry = this.managed.get(instanceId);
    if (!entry) return;

    let fpPrim = entry.footprints.get('footprint');
    const firstSeries = Array.from(entry.series.values())[0];
    if (!firstSeries) return;

    if (!fpPrim) {
      fpPrim = new FootprintPrimitive({}, bars);
      try {
        firstSeries.attachPrimitive(fpPrim);
        entry.footprints.set('footprint', fpPrim);
      } catch (err) {
        console.warn('[UniversalIndicatorConnector] Failed to attach FootprintPrimitive:', err);
      }
    } else {
      fpPrim.updateData(bars);
    }
  }

  /**
   * Set signal markers on an indicator series.
   */
  public setMarkers(instanceId: string, plotId: string, markers: SeriesMarker<Time>[]): void {
    const entry = this.managed.get(instanceId);
    if (!entry) return;

    const s = entry.series.get(plotId);
    if (s && 'setMarkers' in s && typeof (s as { setMarkers?: unknown }).setMarkers === 'function') {
      try {
        (s as { setMarkers: (m: SeriesMarker<Time>[]) => void }).setMarkers(markers);
        entry.markers.set(plotId, markers);
      } catch {}
    }
  }

  // ==========================================
  // REAL-TIME MULTIPLEXED WEBSOCKET STREAMING (/ws/indicators)
  // ==========================================

  private cancelPendingStreamBatch(): void {
    if (this.streamRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.streamRafId);
    }
    this.streamRafId = null;
    this.pendingStreamUpdates.clear();
  }

  private resubscribeStream(): void {
    if (this.isDestroyed) return;

    const indicatorsToSub = this.currentIndicators
      .filter(
        (i) =>
          !isVolumeIndicatorType(i.type) &&
          !isKzpIndicator(i.type) &&
          !isCvdIndicator(i.type) &&
          !isFootprintImbalanceChartIndicator(i.type) &&
          !isFvgIfvgIndicator(i.type) &&
          !isBigTradesIndicator(i.type) &&
          !isVpVwapLevelsIndicator(i.type)
      )
      .map((i) => ({
        instanceId: i.id,
        indicatorId: LEGACY_INDICATOR_MIGRATION_MAP[i.type] || i.type,
        inputs: (i.inputs || {}) as Record<string, unknown>,
      }));

    if (indicatorsToSub.length === 0) {
      if (this.streamUnsubscribe) {
        try {
          this.streamUnsubscribe();
        } catch {}
        this.streamUnsubscribe = null;
      }
      this.activeStreamSubKey = '';
      return;
    }

    const nextKey = `${this.symbol}|${this.resolution}|${stableSerialize(indicatorsToSub)}`;
    if (nextKey === this.activeStreamSubKey && this.streamUnsubscribe) {
      return;
    }

    const prevUnsub = this.streamUnsubscribe;
    this.activeStreamSubKey = nextKey;
    this.streamUnsubscribe = transport.subscribeIndicatorStream({
      symbol: this.symbol,
      resolution: this.resolution,
      indicators: indicatorsToSub,
      candles: this.lastCandles.slice(-2000).map((c) => ({
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      })),
      onUpdate: (update: IndicatorStreamUpdate) => {
        if (this.isDestroyed || update.symbol !== this.symbol || update.resolution !== this.resolution) {
          return;
        }
        this.enqueueStreamingIndicatorUpdate(update.time, update.plots);
      },
    });

    if (prevUnsub) {
      try {
        prevUnsub();
      } catch {}
    }
  }

  private enqueueStreamingIndicatorUpdate(
    time: number,
    plots: Record<string, Record<string, number>>
  ): void {
    if (this.isDestroyed) return;

    let timeBucket = this.pendingStreamUpdates.get(time);
    if (!timeBucket) {
      timeBucket = {};
      this.pendingStreamUpdates.set(time, timeBucket);
    }
    for (const [instanceId, plotMap] of Object.entries(plots)) {
      const existing = timeBucket[instanceId];
      if (!existing) {
        timeBucket[instanceId] = { ...plotMap };
      } else {
        Object.assign(existing, plotMap);
      }
    }

    if (typeof requestAnimationFrame === 'function') {
      if (this.streamRafId === null) {
        this.streamRafId = requestAnimationFrame(() => {
          this.streamRafId = null;
          this.flushStreamingIndicatorUpdates();
        });
      }
    } else {
      this.flushStreamingIndicatorUpdates();
    }
  }

  private flushStreamingIndicatorUpdates(): void {
    if (this.isDestroyed || this.pendingStreamUpdates.size === 0) return;

    const times = Array.from(this.pendingStreamUpdates.keys()).sort((a, b) => a - b);
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      const plots = this.pendingStreamUpdates.get(t);
      if (plots) {
        this.handleStreamingIndicatorUpdate(t, plots);
      }
    }
    this.pendingStreamUpdates.clear();
  }

  private findCachedCandleAtTime(time: number): Candle | undefined {
    const candles = this.lastCandles;
    for (let i = candles.length - 1; i >= 0; i--) {
      if (candles[i].time === time) return candles[i];
      if (candles[i].time < time) break;
    }
    return undefined;
  }

  private handleStreamingIndicatorUpdate(
    time: number,
    plots: Record<string, Record<string, number>>
  ): void {
    if (this.isDestroyed) return;

    const candle = this.findCachedCandleAtTime(time);
    let hasUpdates = false;

    for (const [instanceId, plotMap] of Object.entries(plots)) {
      const entry = this.managed.get(instanceId);
      if (!entry) continue;

      const ind = this.currentIndicators.find((i) => i.id === instanceId);

      for (const [plotId, val] of Object.entries(plotMap)) {
        const s = entry.series.get(plotId);
        const style = ind?.styles[plotId];
        const isHistogram = style?.plotType === 'histogram';
        const isDiscontinuous = ind ? isDiscontinuousPlot(ind.type, plotId) : false;

        if (s) {
          if (val === null || val === undefined || !Number.isFinite(val)) {
            if (isDiscontinuous) {
              try {
                (s as unknown as { update: (d: { time: Time }) => void }).update({ time: time as Time });
              } catch {}
              entry.latestValues[plotId] = null;
              hasUpdates = true;
            }
            continue;
          }

          try {
            let ptColor: string | undefined;
            if (isHistogram) {
              const colorUp = style?.colorUp || style?.color || '#089981';
              const colorDown = style?.colorDown || '#f23645';
              const isUp = candle ? candle.close >= candle.open : val >= 0;
              ptColor = isUp ? colorUp : colorDown;
              s.update({ time: time as Time, value: val, color: ptColor });
            } else if (isDiscontinuous) {
              const defaultRegimeColor = plotId === 'down' ? '#F23645' : '#089981';
              ptColor = style?.color || defaultRegimeColor;
              (s as unknown as DiscontinuousLineSeriesApi).update({
                time: time as Time,
                value: val,
                color: ptColor,
                customValues: { regime: plotId },
              });
            } else {
              s.update({ time: time as Time, value: val });
            }

            entry.latestValues[plotId] = val;
            hasUpdates = true;

            const cached = entry.cachedPlots[plotId] || [];
            if (cached.length > 0 && cached[cached.length - 1].time === time) {
              cached[cached.length - 1].value = val;
              if (ptColor) cached[cached.length - 1].color = ptColor;
            } else {
              cached.push({
                time,
                value: val,
                ...(ptColor ? { color: ptColor } : {}),
              });
              if (cached.length > MAX_CACHED_CANDLES) {
                cached.splice(0, cached.length - MAX_CACHED_CANDLES);
              }
            }
            entry.cachedPlots[plotId] = cached;
          } catch {}
        }
      }

      // Mutual exclusivity for live trend HUD: clear opposite regime
      if ('up' in plotMap && !('down' in plotMap)) {
        entry.latestValues['down'] = null;
      } else if ('down' in plotMap && !('up' in plotMap)) {
        entry.latestValues['up'] = null;
      }

      // Update shaded bands (e.g. VWAP std dev bands, Bollinger Bands) in real time
      const def = ind
        ? INDICATOR_REGISTRY[ind.type] || INDICATOR_REGISTRY[normalizeIndicatorId(ind.type)]
        : undefined;
      const effectiveBands =
        ind?.bands && ind.bands.length > 0
          ? ind.bands
          : (def?.defaultBands || []);

      if (effectiveBands.length > 0) {
        for (const band of effectiveBands) {
          const bandPrim = entry.bands.get(band.id);
          if (!bandPrim) continue;
          const upVal = plotMap[band.upperPlotId];
          const lowVal = plotMap[band.lowerPlotId];
          if (upVal !== undefined && lowVal !== undefined) {
            bandPrim.updatePoint({
              time,
              upper: upVal,
              lower: lowVal,
            });
          }
        }
      }
    }

    if (hasUpdates) {
      this.scheduleLatestValuesCallback();
    }
  }

  private scheduleLatestValuesCallback(): void {
    if (this.isDestroyed || !this.options.onLatestValuesChange) return;

    if (this.hudUpdateTimer !== null) {
      this.pendingHudUpdate = true;
      return;
    }

    this.options.onLatestValuesChange(this.getLatestValues());
    this.hudUpdateTimer = setTimeout(() => {
      this.hudUpdateTimer = null;
      if (this.pendingHudUpdate && !this.isDestroyed) {
        this.pendingHudUpdate = false;
        this.scheduleLatestValuesCallback();
      }
    }, 50);
    const hudTimerObj = this.hudUpdateTimer as unknown;
    if (hudTimerObj && typeof (hudTimerObj as { unref?: () => void }).unref === 'function') {
      (hudTimerObj as { unref: () => void }).unref();
    }
  }

  private cleanupEntry(entry: ManagedIndicatorEntry): void {
    const firstSeries = Array.from(entry.series.values())[0];
    for (const [id, band] of entry.bands.entries()) {
      const attached = entry.bandAttachedSeries?.get(id) || firstSeries;
      if (attached) {
        try {
          attached.detachPrimitive(band);
        } catch {}
      }
    }
    if (firstSeries) {
      for (const fp of entry.footprints.values()) {
        try {
          firstSeries.detachPrimitive(fp);
        } catch {}
      }
      for (const kzp of entry.kzp.values()) {
        try {
          firstSeries.detachPrimitive(kzp);
        } catch {}
      }
      for (const fpImb of entry.footprintImbalance.values()) {
        try {
          firstSeries.detachPrimitive(fpImb);
        } catch {}
      }
      for (const fvg of entry.fvgIfvg.values()) {
        try {
          firstSeries.detachPrimitive(fvg);
        } catch {}
        try {
          fvg.destroy();
        } catch {}
      }
      for (const bt of entry.bigTrades.values()) {
        try {
          firstSeries.detachPrimitive(bt);
        } catch {}
      }
      for (const vp of entry.vpVwapLevels.values()) {
        try {
          firstSeries.detachPrimitive(vp);
        } catch {}
      }
      for (const pl of entry.priceLines) {
        try {
          firstSeries.removePriceLine(pl);
        } catch {}
      }
    }
    for (const s of entry.series.values()) {
      try {
        this.chart.removeSeries(s);
      } catch {}
    }
    entry.series.clear();
    entry.bands.clear();
    entry.bandAttachedSeries?.clear();
    entry.footprints.clear();
    entry.kzp.clear();
    entry.footprintImbalance.clear();
    for (const fvg of entry.fvgIfvg.values()) {
      try {
        fvg.destroy();
      } catch {}
    }
    entry.fvgIfvg.clear();
    entry.bigTrades.clear();
    entry.vpVwapLevels.clear();
    entry.priceLines = [];
    entry.autoscaleProviders.clear();
  }

  private refreshKzpPrimitivesForSymbol(targetSymbol: string): void {
    if (this.isDestroyed || this.symbol !== targetSymbol) return;
    for (const entry of this.managed.values()) {
      for (const kzp of entry.kzp.values()) {
        if ((kzp.getOptions().symbol || '').trim() === targetSymbol) {
          kzp.refreshMergedHistory();
        }
      }
    }
  }

  private async ensureKzpHistoryHydrated(): Promise<void> {
    if (this.isDestroyed || !this.symbol || this.lastCandles.length === 0 || !this.hasKzp()) {
      return;
    }

    let refKzp: KzpPrimitive | null = null;
    for (const entry of this.managed.values()) {
      for (const kzp of entry.kzp.values()) {
        refKzp = kzp;
        break;
      }
      if (refKzp) break;
    }
    if (!refKzp) return;

    const opts = refKzp.getOptions();
    const cov = refKzp.getHistoryCoverage();
    const reqSymbol = this.symbol;

    let state = KZP_HYDRATION_STATE.get(reqSymbol);
    if (!state) {
      state = { last15mAt: 0, last1hAt: 0 };
      KZP_HYDRATION_STATE.set(reqSymbol, state);
    }

    const now = Date.now();
    const has15mGap =
      cov.chartFirstTime > 0 &&
      (cov.latest15mTime <= 0 || cov.chartFirstTime - cov.latest15mTime > 1800);

    const need15m =
      ((!cov.hasCoarse15m && cov.spanDays < 6) || has15mGap) &&
      now - state.last15mAt > KZP_HYDRATE_TTL_MS;

    const needsExtended =
      opts.showDataTable ||
      opts.showRangeLevels ||
      opts.showDOpen ||
      opts.showDHl ||
      opts.showDMid ||
      opts.showDSep ||
      opts.showWOpen ||
      opts.showWHl ||
      opts.showWMid ||
      opts.showWSep ||
      opts.showMOpen ||
      opts.showMHl ||
      opts.showMMid ||
      opts.showMSep ||
      opts.sessionLimit > 8;

    const has1hGap =
      cov.chartFirstTime > 0 &&
      (cov.latest1hTime <= 0 || cov.chartFirstTime - cov.latest1hTime > 7200);

    const need1h =
      needsExtended &&
      ((!cov.hasCoarse1h && cov.spanDays < 28) || has1hGap) &&
      now - state.last1hAt > KZP_HYDRATE_TTL_MS;

    const tasks: Promise<void>[] = [];

    if (need15m) {
      if (!state.inflight15m) {
        state.last15mAt = now;
        state.inflight15m = transport
          .fetchCandles(reqSymbol, '15m', undefined, undefined, 1000)
          .then((candles) => {
            if (candles && candles.length > 0) {
              ingestKzpSymbolHistory(reqSymbol, candles, '15m');
              this.refreshKzpPrimitivesForSymbol(reqSymbol);
            }
          })
          .catch(() => {})
          .finally(() => {
            const st = KZP_HYDRATION_STATE.get(reqSymbol);
            if (st) st.inflight15m = undefined;
          });
      }
      tasks.push(state.inflight15m);
    }

    if (need1h) {
      if (!state.inflight1h) {
        state.last1hAt = now;
        state.inflight1h = transport
          .fetchCandles(reqSymbol, '1h', undefined, undefined, 1000)
          .then((candles) => {
            if (candles && candles.length > 0) {
              ingestKzpSymbolHistory(reqSymbol, candles, '1h');
              this.refreshKzpPrimitivesForSymbol(reqSymbol);
            }
          })
          .catch(() => {})
          .finally(() => {
            const st = KZP_HYDRATION_STATE.get(reqSymbol);
            if (st) st.inflight1h = undefined;
          });
      }
      tasks.push(state.inflight1h);
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  private refreshVpVwapPrimitivesForSymbol(targetSymbol: string): void {
    if (this.isDestroyed || this.symbol !== targetSymbol) return;
    for (const entry of this.managed.values()) {
      for (const vp of entry.vpVwapLevels.values()) {
        if ((vp.getOptions().symbol || '').trim() === targetSymbol) {
          vp.refreshMergedHistory();
        }
      }
    }
  }

  private async ensureVpVwapHistoryHydrated(): Promise<void> {
    if (this.isDestroyed || !this.symbol || this.lastCandles.length === 0 || !this.hasVpVwapLevels()) {
      return;
    }

    let refVp: VpVwapLevelsPrimitive | null = null;
    for (const entry of this.managed.values()) {
      for (const vp of entry.vpVwapLevels.values()) {
        refVp = vp;
        break;
      }
      if (refVp) break;
    }
    if (!refVp) return;

    const opts = refVp.getOptions();
    if (opts.htfResolution === 'chart') return;
    const htfRes = opts.htfResolution || '15m';
    const cov = refVp.getHistoryCoverage();
    const reqSymbol = this.symbol;

    let state = VP_HYDRATION_STATE.get(reqSymbol);
    if (!state) {
      state = { lastFetchedAtByRes: {}, inflightByRes: {} };
      VP_HYDRATION_STATE.set(reqSymbol, state);
    }

    const now = Date.now();
    const lastAt = state.lastFetchedAtByRes[htfRes] ?? 0;
    const hasGap =
      cov.chartFirstTime > 0 &&
      (cov.latestHtfTime <= 0 || cov.chartFirstTime - cov.latestHtfTime > Math.max(1800, cov.targetStepSec * 2));

    const needsFetch = ((!cov.hasTargetHtf && cov.spanDays < 4) || hasGap) && now - lastAt > KZP_HYDRATE_TTL_MS;
    if (!needsFetch) return;

    let inflight = state.inflightByRes[htfRes];
    if (!inflight) {
      state.lastFetchedAtByRes[htfRes] = now;
      inflight = transport
        .fetchCandles(reqSymbol, htfRes, undefined, undefined, 1000)
        .then((candles) => {
          if (candles && candles.length > 0) {
            ingestVpVwapSymbolHistory(reqSymbol, candles, htfRes);
            this.refreshVpVwapPrimitivesForSymbol(reqSymbol);
          }
        })
        .catch(() => {})
        .finally(() => {
          const st = VP_HYDRATION_STATE.get(reqSymbol);
          if (st) st.inflightByRes[htfRes] = undefined;
        });
      state.inflightByRes[htfRes] = inflight;
    }
    await inflight;
  }

  public destroy(): void {
    this.isDestroyed = true;
    this.evalEpoch++;
    this.cancelPendingStreamBatch();
    if (this.hudUpdateTimer) {
      clearTimeout(this.hudUpdateTimer);
      this.hudUpdateTimer = null;
    }
    this.pendingHudUpdate = false;
    if (this.streamUnsubscribe) {
      try {
        this.streamUnsubscribe();
      } catch {}
      this.streamUnsubscribe = null;
    }
    this.activeStreamSubKey = '';
    this.lastEvalKeyMap.clear();
    for (const entry of this.managed.values()) {
      this.cleanupEntry(entry);
    }
    this.managed.clear();
  }
}
