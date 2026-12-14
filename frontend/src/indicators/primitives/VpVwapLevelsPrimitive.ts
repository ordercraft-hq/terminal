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

export type VpLineStyle = 'solid' | 'dashed' | 'dotted';
export type VpVwapSource = 'hlc3' | 'close' | 'open' | 'high' | 'low' | 'hl2' | 'ohlc4';
export type VpBandsCalcMode = 'stdev' | 'percentage';
export type VpNodeSensitivity = 'low' | 'medium' | 'high';
export type VpLabelPosition = 'right' | 'left';
export type VpLabelSize = 'tiny' | 'small' | 'normal';
export type VpHtfResolution = '15m' | '5m' | '1m' | '30m' | '1h' | 'chart';
export type VpVwapSessionsScope =
  | 'today_both'
  | 'today_eth'
  | 'today_rth'
  | 'all_active'
  | 'all_rth'
  | 'all_eth';

export interface VpVwapLevelsOptions {
  visible: boolean;
  symbol?: string;
  resolution: string;
  tickSize?: number;

  // HTF History Source
  htfResolution: VpHtfResolution;
  timezoneStr: string;
  ethSession: string;
  rthSession: string;

  // Active Profiles
  showTodayEth: boolean;
  showTodayRth: boolean;
  showPrevRth: boolean;
  showPrevEth: boolean;

  // Profile Colors
  todayEthColor: string;
  todayRthColor: string;
  prevRthColor: string;
  prevEthColor: string;

  // Volume Profile (VAL / VAH / POC)
  vpRows: number;
  valueAreaPct: number;
  showPoc: boolean;
  showValVah: boolean;
  vpLineStyle: VpLineStyle;
  vpLineWidth: number;

  // VWAP & Customizable Std Dev Bands (Horizontal Lines)
  showVwap: boolean;
  vwapSessions: VpVwapSessionsScope;
  vwapSource: VpVwapSource;
  bandsMode: VpBandsCalcMode;
  showBand1: boolean;
  bandMult1: number;
  showBand2: boolean;
  bandMult2: number;
  showBand3: boolean;
  bandMult3: number;
  vwapLineStyle: VpLineStyle;
  vwapLineWidth: number;
  bandsLineStyle: VpLineStyle;
  bandsLineWidth: number;

  // HVN / LVN Rectangle Zones
  showHvnZones: boolean;
  showLvnZones: boolean;
  nodeSensitivity: VpNodeSensitivity;
  maxNodesPerProfile: number;
  hvnFillColor: string;
  lvnFillColor: string;

  // Extension & Labels
  extendRight: boolean;
  untilMitigated: boolean;
  showLabels: boolean;
  showPricesInLabels: boolean;
  labelPosition: VpLabelPosition;
  labelSize: VpLabelSize;
}

export const DEFAULT_VP_VWAP_LEVELS_OPTIONS: VpVwapLevelsOptions = {
  visible: true,
  symbol: '',
  resolution: '5m',
  tickSize: 0.25,

  htfResolution: '15m',
  timezoneStr: 'America/New_York',
  ethSession: '18:00 - 17:00',
  rthSession: '09:30 - 16:00',

  showTodayEth: true,
  showTodayRth: true,
  showPrevRth: true,
  showPrevEth: false,

  todayEthColor: '#26A69A',
  todayRthColor: '#2962FF',
  prevRthColor: '#AB47BC',
  prevEthColor: '#FF9800',

  vpRows: 1000,
  valueAreaPct: 70,
  showPoc: true,
  showValVah: true,
  vpLineStyle: 'solid',
  vpLineWidth: 1,

  showVwap: true,
  vwapSessions: 'today_both',
  vwapSource: 'hlc3',
  bandsMode: 'stdev',
  showBand1: true,
  bandMult1: 1.0,
  showBand2: false,
  bandMult2: 2.0,
  showBand3: false,
  bandMult3: 3.0,
  vwapLineStyle: 'dashed',
  vwapLineWidth: 2,
  bandsLineStyle: 'dotted',
  bandsLineWidth: 1,

  showHvnZones: true,
  showLvnZones: true,
  nodeSensitivity: 'medium',
  maxNodesPerProfile: 2,
  hvnFillColor: 'rgba(110, 118, 129, 0.22)',
  lvnFillColor: 'rgba(68, 76, 86, 0.16)',

  extendRight: true,
  untilMitigated: false,
  showLabels: true,
  showPricesInLabels: false,
  labelPosition: 'right',
  labelSize: 'small',
};

export interface VpNodeZone {
  kind: 'HVN' | 'LVN';
  low: number;
  high: number;
  mid: number;
  peakVolume: number;
  mitigatedTime: number;
}

export interface VpHorizontalLevel {
  id: string;
  label: string;
  price: number;
  kind: 'POC' | 'VAH' | 'VAL' | 'VWAP' | 'BAND';
  color: string;
  lineStyle: VpLineStyle;
  lineWidth: number;
  startTime: number;
  endTime: number;
  mitigatedTime: number;
}

export interface SessionVpVwapResult {
  key: 'todayEth' | 'todayRth' | 'prevRth' | 'prevEth';
  prefix: string;
  tradingDayKey: string;
  isLive: boolean;
  startTime: number;
  endTime: number;
  barCount: number;
  poc: number;
  vah: number;
  val: number;
  vwap: number;
  sigma: number;
  band1Upper: number | null;
  band1Lower: number | null;
  band2Upper: number | null;
  band2Lower: number | null;
  band3Upper: number | null;
  band3Lower: number | null;
  hvnZones: VpNodeZone[];
  lvnZones: VpNodeZone[];
  levels: VpHorizontalLevel[];
}

export interface VpVwapCoverage {
  earliestTime: number;
  latestTime: number;
  chartFirstTime: number;
  spanDays: number;
  barCount: number;
  targetStepSec: number;
  hasTargetHtf: boolean;
  latestHtfTime: number;
}

interface LocalDateResolved {
  dateKey: string;
  nextDateKey: string;
  minuteOfDay: number;
}

interface SessionWindow {
  startTime: number;
  endTime: number;
  tradingDayKey: string;
  bars: Candle[];
  isClosed: boolean;
}

interface HtfLayer {
  stepSec: number;
  candles: Candle[];
  updatedAt: number;
}

// ============================================================================
// Color & Style Helpers
// ============================================================================

export function normalizeColor(raw: string, fallback = '#2962FF'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('#')) {
    const h = trimmed.slice(1);
    if (h.length === 3 && /^[0-9a-fA-F]{3}$/.test(h)) {
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toUpperCase();
    }
    if (h.length === 6 && /^[0-9a-fA-F]{6}$/.test(h)) {
      return `#${h.toUpperCase()}`;
    }
    if (h.length === 8 && /^[0-9a-fA-F]{8}$/.test(h)) {
      const a = parseInt(h.slice(0, 2), 16) / 255;
      const r = parseInt(h.slice(2, 4), 16);
      const g = parseInt(h.slice(4, 6), 16);
      const b = parseInt(h.slice(6, 8), 16);
      return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
    }
  }
  if (/^rgba?\(/i.test(trimmed)) return trimmed;
  return fallback;
}

export function applyColorAlpha(cssColor: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  const c = (cssColor || '').trim();
  if (c.startsWith('#')) {
    let h = c.slice(1);
    if (h.length === 3) h = `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    if (h.length === 6) {
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
      }
    }
  }
  const rgbaMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c);
  if (rgbaMatch) {
    return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, ${a.toFixed(3)})`;
  }
  return `rgba(41, 98, 255, ${a.toFixed(3)})`;
}

function getLineDash(style: VpLineStyle): number[] {
  if (style === 'dotted') return [2, 3];
  if (style === 'dashed') return [6, 4];
  return [];
}

// ============================================================================
// Session & Timezone Helpers
// ============================================================================

export function parseSessionRangeMinutes(sessionStr: string, defStart: number, defEnd: number): [number, number] {
  if (!sessionStr || typeof sessionStr !== 'string') return [defStart, defEnd];
  const parts = sessionStr.split('-');
  if (parts.length !== 2) return [defStart, defEnd];

  const parsePart = (raw: string): number => {
    const clean = raw.trim().replace(':', '');
    if (!/^\d{3,4}$/.test(clean)) return -1;
    const padded = clean.padStart(4, '0');
    const hh = parseInt(padded.slice(0, 2), 10);
    const mm = parseInt(padded.slice(2, 4), 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return -1;
    return hh * 60 + mm;
  };

  const sMin = parsePart(parts[0]);
  const eMin = parsePart(parts[1]);
  if (sMin < 0 || eMin < 0) return [defStart, defEnd];
  return [sMin, eMin];
}

export function isMinuteInsideSession(curMin: number, startMin: number, endMin: number): boolean {
  if (startMin < 0 || endMin < 0) return false;
  if (startMin === endMin) return true;
  const effEnd = endMin === 0 ? 1440 : endMin;
  if (startMin < effEnd) {
    return curMin >= startMin && curMin < effEnd;
  }
  return curMin >= startMin || curMin < effEnd;
}

export class VpLocalTimeResolver {
  private readonly _fixedOffsetSec: number | null;
  private readonly _formatter: Intl.DateTimeFormat | null;
  private readonly _bucketOffsetCache = new Map<number, number>();

  constructor(timezoneStr: string) {
    const raw = (timezoneStr || '').trim();
    if (!raw || /^(us\/eastern|eastern standard time)$/i.test(raw)) {
      this._fixedOffsetSec = null;
      this._formatter = VpLocalTimeResolver.buildFormatter('America/New_York');
      return;
    }

    const offsetMatch = /^(?:GMT|UTC)\s*([+-]?\d+(?::\d{1,2})?)?$/i.exec(raw);
    if (offsetMatch) {
      const arg = offsetMatch[1];
      if (!arg) {
        this._fixedOffsetSec = 0;
        this._formatter = null;
        return;
      }
      const parts = arg.split(':');
      const hours = parseInt(parts[0], 10);
      const mins = parts.length > 1 ? parseInt(parts[1], 10) : 0;
      const sign = hours < 0 || arg.startsWith('-') ? -1 : 1;
      const absSec = Math.abs(hours) * 3600 + (Number.isFinite(mins) ? mins * 60 : 0);
      this._fixedOffsetSec = sign * absSec;
      this._formatter = null;
      return;
    }

    this._formatter = VpLocalTimeResolver.buildFormatter(raw);
    this._fixedOffsetSec = this._formatter ? null : 0;
  }

  private static buildFormatter(zone: string): Intl.DateTimeFormat | null {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
    } catch {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/New_York',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hourCycle: 'h23',
        });
      } catch {
        return null;
      }
    }
  }

  private getOffsetSeconds(utcSec: number): number {
    if (this._fixedOffsetSec !== null) return this._fixedOffsetSec;
    if (!this._formatter) return 0;

    const bucket = Math.floor(utcSec / 1800);
    const cached = this._bucketOffsetCache.get(bucket);
    if (cached !== undefined) return cached;

    let offsetSec = 0;
    try {
      const parts = this._formatter.formatToParts(new Date(utcSec * 1000));
      let y = 1970;
      let m = 1;
      let d = 1;
      let hh = 0;
      let mm = 0;
      let ss = 0;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (p.type === 'year') y = parseInt(p.value, 10);
        else if (p.type === 'month') m = parseInt(p.value, 10);
        else if (p.type === 'day') d = parseInt(p.value, 10);
        else if (p.type === 'hour') hh = parseInt(p.value, 10) % 24;
        else if (p.type === 'minute') mm = parseInt(p.value, 10);
        else if (p.type === 'second') ss = parseInt(p.value, 10);
      }
      const localSec = Math.floor(Date.UTC(y, m - 1, d, hh, mm, ss) / 1000);
      offsetSec = Math.round(localSec - utcSec);
    } catch {
      offsetSec = 0;
    }

    if (this._bucketOffsetCache.size > 8192) {
      this._bucketOffsetCache.clear();
    }
    this._bucketOffsetCache.set(bucket, offsetSec);
    return offsetSec;
  }

  public resolve(utcSec: number): LocalDateResolved {
    const offsetSec = this.getOffsetSeconds(utcSec);
    const localMs = (utcSec + offsetSec) * 1000;
    const d = new Date(localMs);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const hh = d.getUTCHours();
    const mm = d.getUTCMinutes();

    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const nextDt = new Date(Date.UTC(year, month - 1, day + 1));
    const nYear = nextDt.getUTCFullYear();
    const nMonth = nextDt.getUTCMonth() + 1;
    const nDay = nextDt.getUTCDate();
    const nextDateKey = `${nYear}-${String(nMonth).padStart(2, '0')}-${String(nDay).padStart(2, '0')}`;

    return {
      dateKey,
      nextDateKey,
      minuteOfDay: hh * 60 + mm,
    };
  }
}

export function resolutionToStepSeconds(res: string, candles?: readonly Candle[]): number {
  const tf = (res || '').trim();
  const lo = tf.toLowerCase();
  if (tf && lo !== 'chart') {
    if (/^\d+$/.test(lo)) return Math.max(60, parseInt(lo, 10) * 60);
    const secM = /^(\d+)s$/.exec(lo);
    if (secM) return Math.max(1, parseInt(secM[1], 10));
    const minM = /^(\d+)m$/.exec(lo);
    if (minM) return Math.max(60, parseInt(minM[1], 10) * 60);
    const hrM = /^(\d+)h$/.exec(lo);
    if (hrM) return Math.max(3600, parseInt(hrM[1], 10) * 3600);
    if (lo.endsWith('d')) return 86400;
    if (lo.endsWith('w')) return 604800;
    if (tf === '1M' || tf === 'M' || lo.includes('mo')) return 2592000;
  }

  if (candles && candles.length >= 2) {
    let minDiff = Infinity;
    const lim = Math.min(candles.length, 64);
    for (let i = 1; i < lim; i++) {
      const d = candles[i].time - candles[i - 1].time;
      if (d > 0 && d < minDiff) minDiff = d;
    }
    if (Number.isFinite(minDiff) && minDiff > 0) {
      if (minDiff >= 82800 && minDiff <= 90000) return 86400;
      return Math.round(minDiff);
    }
  }
  return 900;
}

// ============================================================================
// Pure L1 Volume Profile, HVN/LVN & VWAP Calculation
// ============================================================================

export function extractBarSourcePrice(bar: Candle, source: VpVwapSource): number {
  switch (source) {
    case 'open':
      return bar.open;
    case 'high':
      return bar.high;
    case 'low':
      return bar.low;
    case 'close':
      return bar.close;
    case 'hl2':
      return (bar.high + bar.low) * 0.5;
    case 'ohlc4':
      return (bar.open + bar.high + bar.low + bar.close) * 0.25;
    case 'hlc3':
    default:
      return (bar.high + bar.low + bar.close) / 3;
  }
}

export interface ComputedVpNodesAndVwap {
  poc: number;
  vah: number;
  val: number;
  vwap: number;
  sigma: number;
  hvnZones: VpNodeZone[];
  lvnZones: VpNodeZone[];
}

function shouldShowVwapForSession(
  key: 'todayEth' | 'todayRth' | 'prevRth' | 'prevEth',
  scope: VpVwapSessionsScope | undefined
): boolean {
  const mode: VpVwapSessionsScope = scope || 'today_both';
  if (mode === 'all_active') return true;
  if (mode === 'today_both') return key === 'todayEth' || key === 'todayRth';
  if (mode === 'today_eth') return key === 'todayEth';
  if (mode === 'today_rth') return key === 'todayRth';
  if (mode === 'all_rth') return key === 'todayRth' || key === 'prevRth';
  if (mode === 'all_eth') return key === 'todayEth' || key === 'prevEth';
  return true;
}

export function computeSessionVpVwap(
  bars: readonly Candle[],
  opts: Pick<
    VpVwapLevelsOptions,
    'vpRows' | 'valueAreaPct' | 'vwapSource' | 'nodeSensitivity' | 'maxNodesPerProfile' | 'showHvnZones' | 'showLvnZones'
  >,
  tickSize: number
): ComputedVpNodesAndVwap | null {
  if (!bars || bars.length === 0) return null;

  const cleanTick = Number.isFinite(tickSize) && tickSize > 0 ? tickSize : 0.25;
  let minPrice = Infinity;
  let maxPrice = -Infinity;
  let cumVol = 0;
  let cumPV = 0;
  let cumP2V = 0;
  let lastValidPrice = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!b || !Number.isFinite(b.high) || !Number.isFinite(b.low) || !Number.isFinite(b.close)) continue;
    const lo = Math.min(b.low, b.high);
    const hi = Math.max(b.low, b.high);
    if (lo < minPrice) minPrice = lo;
    if (hi > maxPrice) maxPrice = hi;

    const srcPrice = extractBarSourcePrice(b, opts.vwapSource);
    const p = Number.isFinite(srcPrice) ? srcPrice : b.close;
    lastValidPrice = p;

    const vol = typeof b.volume === 'number' && Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 0;
    if (vol > 0) {
      cumVol += vol;
      cumPV += p * vol;
      cumP2V += p * p * vol;
    }
  }

  if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice)) return null;

  let vwap = lastValidPrice;
  let sigma = 0;
  if (cumVol > 0) {
    vwap = cumPV / cumVol;
    const variance = Math.max(0, cumP2V / cumVol - vwap * vwap);
    sigma = variance > 1e-12 ? Math.sqrt(variance) : 0;
  }

  const rawSpan = Math.max(0, maxPrice - minPrice);
  const targetRows = Math.max(8, Math.min(2000, Math.round(opts.vpRows || 1000)));

  // Guard single-bar or flat-price sessions (e.g. 09:31 1m into RTH) so bins never go below 1 tick
  if (rawSpan < cleanTick) {
    const center = Number.isFinite(vwap) ? vwap : (minPrice + maxPrice) * 0.5;
    const halfTick = cleanTick * 0.5;
    return {
      poc: center,
      vah: Math.max(maxPrice, center + halfTick),
      val: Math.min(minPrice, center - halfTick),
      vwap: center,
      sigma,
      hvnZones: [],
      lvnZones: [],
    };
  }

  const rowCount = Math.max(2, Math.min(targetRows, Math.max(2, Math.round(rawSpan / cleanTick))));
  const priceStep = rawSpan / rowCount;
  const binVol = new Float64Array(rowCount);
  let totalProfileVol = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!b || !Number.isFinite(b.high) || !Number.isFinite(b.low)) continue;
    const lo = Math.min(b.low, b.high);
    const hi = Math.max(b.low, b.high);
    const vol = typeof b.volume === 'number' && Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 1;

    if (hi - lo <= 1e-9) {
      const idx = Math.max(0, Math.min(rowCount - 1, Math.floor((lo - minPrice) / priceStep)));
      binVol[idx] += vol;
      totalProfileVol += vol;
      continue;
    }

    const span = hi - lo;
    const kStart = Math.max(0, Math.floor((lo - minPrice) / priceStep));
    const kEnd = Math.min(rowCount - 1, Math.floor((hi - minPrice) / priceStep));
    for (let k = kStart; k <= kEnd; k++) {
      const bLow = minPrice + k * priceStep;
      const bHigh = minPrice + (k + 1) * priceStep;
      const overlap = Math.max(0, Math.min(hi, bHigh) - Math.max(lo, bLow));
      if (overlap > 0) {
        const add = vol * (overlap / span);
        binVol[k] += add;
        totalProfileVol += add;
      }
    }
  }

  if (totalProfileVol <= 0) {
    const mid = (minPrice + maxPrice) * 0.5;
    return {
      poc: mid,
      vah: maxPrice,
      val: minPrice,
      vwap: Number.isFinite(vwap) ? vwap : mid,
      sigma,
      hvnZones: [],
      lvnZones: [],
    };
  }

  // POC (tie-break closest to midpoint)
  const centerIdx = (rowCount - 1) * 0.5;
  let pocIdx = 0;
  let maxBinVol = -1;
  for (let k = 0; k < rowCount; k++) {
    if (
      binVol[k] > maxBinVol + 1e-12 ||
      (Math.abs(binVol[k] - maxBinVol) <= 1e-12 && Math.abs(k - centerIdx) < Math.abs(pocIdx - centerIdx))
    ) {
      maxBinVol = binVol[k];
      pocIdx = k;
    }
  }

  const poc = minPrice + (pocIdx + 0.5) * priceStep;

  // Value Area expansion around POC
  const targetVaVol = totalProfileVol * (Math.max(10, Math.min(95, opts.valueAreaPct || 70)) / 100);
  let vaLowIdx = pocIdx;
  let vaHighIdx = pocIdx;
  let vaVol = binVol[pocIdx];

  while (vaVol < targetVaVol && (vaLowIdx > 0 || vaHighIdx < rowCount - 1)) {
    const upVol = vaHighIdx + 1 < rowCount ? binVol[vaHighIdx + 1] : -1;
    const dnVol = vaLowIdx - 1 >= 0 ? binVol[vaLowIdx - 1] : -1;
    if (upVol < 0 && dnVol < 0) break;

    // Two-row lookahead standard expansion when available
    if (upVol >= dnVol) {
      vaHighIdx++;
      vaVol += Math.max(0, upVol);
    } else {
      vaLowIdx--;
      vaVol += Math.max(0, dnVol);
    }
  }

  const vah = minPrice + (vaHighIdx + 1) * priceStep;
  const val = minPrice + vaLowIdx * priceStep;

  const hvnZones: VpNodeZone[] = [];
  const lvnZones: VpNodeZone[] = [];

  // HVN / LVN Detection (guarded when barCount or active bins are too sparse e.g. at 09:31)
  let nonZeroBins = 0;
  for (let k = 0; k < rowCount; k++) {
    if (binVol[k] > 1e-9) nonZeroBins++;
  }

  const canDetectNodes =
    (opts.showHvnZones || opts.showLvnZones) &&
    bars.length >= 4 &&
    rowCount >= 8 &&
    nonZeroBins >= 6 &&
    rawSpan >= cleanTick * 5;

  if (canDetectNodes) {
    // Resolution-aware symmetric triangular smoothing (3-tap for coarse grids, scaled for 1000-row grids)
    const smooth = new Float64Array(rowCount);
    const smoothRadius = Math.max(1, Math.min(12, Math.round(rowCount / 90)));
    for (let k = 0; k < rowCount; k++) {
      let wSum = 0;
      let vSum = 0;
      for (let d = -smoothRadius; d <= smoothRadius; d++) {
        const idx = k + d < 0 ? 0 : k + d >= rowCount ? rowCount - 1 : k + d;
        const w = smoothRadius + 1 - Math.abs(d);
        wSum += w;
        vSum += binVol[idx] * w;
      }
      smooth[k] = wSum > 0 ? vSum / wSum : binVol[k];
    }

    let sSum = 0;
    let sCount = 0;
    for (let k = 0; k < rowCount; k++) {
      if (smooth[k] > 1e-9) {
        sSum += smooth[k];
        sCount++;
      }
    }
    const meanSmooth = sCount > 0 ? sSum / sCount : 0;
    let sq = 0;
    for (let k = 0; k < rowCount; k++) {
      if (smooth[k] > 1e-9) {
        const d = smooth[k] - meanSmooth;
        sq += d * d;
      }
    }
    const stdSmooth = sCount > 1 ? Math.sqrt(sq / sCount) : 0;

    const peakSigmaK = opts.nodeSensitivity === 'high' ? 0.2 : opts.nodeSensitivity === 'low' ? 0.85 : 0.45;
    const valleyRatio = opts.nodeSensitivity === 'high' ? 0.72 : opts.nodeSensitivity === 'low' ? 0.42 : 0.58;
    const maxNodes = Math.max(1, Math.min(5, Math.round(opts.maxNodesPerProfile || 2)));

    if (opts.showHvnZones && meanSmooth > 0) {
      const hvnThresh = meanSmooth + peakSigmaK * stdSmooth;
      const peakCandidates: Array<{ idx: number; val: number }> = [];
      for (let k = 1; k < rowCount - 1; k++) {
        if (smooth[k] >= hvnThresh && smooth[k] >= smooth[k - 1] && smooth[k] > smooth[k + 1]) {
          peakCandidates.push({ idx: k, val: smooth[k] });
        }
      }
      // Fallback: include POC peak if endpoints or plateau prevented strict interior local peak
      if (peakCandidates.length === 0 && smooth[pocIdx] >= hvnThresh) {
        peakCandidates.push({ idx: pocIdx, val: smooth[pocIdx] });
      }
      peakCandidates.sort((a, b) => b.val - a.val);

      const used = new Uint8Array(rowCount);
      const maxHalfSpan = Math.max(4, Math.round(rowCount / 16));
      for (let c = 0; c < peakCandidates.length && hvnZones.length < maxNodes; c++) {
        const pk = peakCandidates[c];
        if (used[pk.idx]) continue;
        const floor = pk.val * 0.72;
        let loIdx = pk.idx;
        let hiIdx = pk.idx;
        while (loIdx > 0 && !used[loIdx - 1] && smooth[loIdx - 1] >= floor && loIdx > pk.idx - maxHalfSpan) {
          loIdx--;
        }
        while (hiIdx + 1 < rowCount && !used[hiIdx + 1] && smooth[hiIdx + 1] >= floor && hiIdx < pk.idx + maxHalfSpan) {
          hiIdx++;
        }
        for (let u = loIdx; u <= hiIdx; u++) used[u] = 1;
        const zLow = minPrice + loIdx * priceStep;
        const zHigh = minPrice + (hiIdx + 1) * priceStep;
        hvnZones.push({
          kind: 'HVN',
          low: zLow,
          high: zHigh,
          mid: (zLow + zHigh) * 0.5,
          peakVolume: pk.val,
          mitigatedTime: -1,
        });
      }
    }

    if (opts.showLvnZones && meanSmooth > 0) {
      const lvnThresh = meanSmooth * valleyRatio;
      const prefixMax = new Float64Array(rowCount);
      const suffixMax = new Float64Array(rowCount);
      prefixMax[0] = smooth[0];
      for (let k = 1; k < rowCount; k++) prefixMax[k] = Math.max(prefixMax[k - 1], smooth[k]);
      suffixMax[rowCount - 1] = smooth[rowCount - 1];
      for (let k = rowCount - 2; k >= 0; k--) suffixMax[k] = Math.max(suffixMax[k + 1], smooth[k]);

      const valleyCandidates: Array<{ loIdx: number; hiIdx: number; minVol: number; depthScore: number }> = [];
      let k = 1;
      while (k < rowCount - 1) {
        if (smooth[k] <= lvnThresh) {
          const runLo = k;
          let minVol = smooth[k];
          while (k + 1 < rowCount - 1 && smooth[k + 1] <= lvnThresh) {
            k++;
            if (smooth[k] < minVol) minVol = smooth[k];
          }
          const runHi = k;
          const flankBelow = prefixMax[runLo - 1];
          const flankAbove = suffixMax[runHi + 1];
          if (flankBelow >= meanSmooth * 0.65 && flankAbove >= meanSmooth * 0.65) {
            const depthScore = Math.min(flankBelow, flankAbove) - minVol;
            valleyCandidates.push({ loIdx: runLo, hiIdx: runHi, minVol, depthScore });
          }
        }
        k++;
      }

      valleyCandidates.sort((a, b) => b.depthScore - a.depthScore);

      const used = new Uint8Array(rowCount);
      for (let c = 0; c < valleyCandidates.length && lvnZones.length < maxNodes; c++) {
        const vl = valleyCandidates[c];
        let anyUsed = false;
        for (let u = vl.loIdx; u <= vl.hiIdx; u++) {
          if (used[u]) {
            anyUsed = true;
            break;
          }
        }
        if (anyUsed) continue;
        const zLow = minPrice + vl.loIdx * priceStep;
        const zHigh = minPrice + (vl.hiIdx + 1) * priceStep;
        const overlapsHvn = hvnZones.some((hz) => zLow < hz.high && zHigh > hz.low);
        if (overlapsHvn) continue;
        for (let u = vl.loIdx; u <= vl.hiIdx; u++) used[u] = 1;
        lvnZones.push({
          kind: 'LVN',
          low: zLow,
          high: zHigh,
          mid: (zLow + zHigh) * 0.5,
          peakVolume: vl.minVol,
          mitigatedTime: -1,
        });
      }
    }
  }

  return {
    poc,
    vah,
    val,
    vwap,
    sigma,
    hvnZones,
    lvnZones,
  };
}

// ============================================================================
// Multi-Timeframe History Store (Per-Symbol Isolation + LocalStorage)
// ============================================================================

const VP_STORAGE_PREFIX = 'wickra:vpvwap_hist:v1:';
const VP_STORAGE_INDEX_KEY = 'wickra:vpvwap_hist:v1:__index';
const VP_MAX_STORED_SYMBOLS = 6;
const VP_MAX_ANALYSIS_CANDLES = 4500;
const SHARED_VP_HISTORY = new Map<string, Map<number, HtfLayer>>();
const LOADED_VP_STORAGE_SYMBOLS = new Set<string>();

function mergeSortedCandles(existing: readonly Candle[], incoming: readonly Candle[], maxBars: number): Candle[] {
  if (incoming.length === 0) return existing.length > maxBars ? existing.slice(existing.length - maxBars) : [...existing];
  const byTime = new Map<number, Candle>();
  for (let i = 0; i < existing.length; i++) {
    const c = existing[i];
    if (c && Number.isFinite(c.time) && Number.isFinite(c.close)) byTime.set(c.time, c);
  }
  for (let i = 0; i < incoming.length; i++) {
    const c = incoming[i];
    if (c && Number.isFinite(c.time) && Number.isFinite(c.close)) byTime.set(c.time, c);
  }
  const merged = Array.from(byTime.values());
  merged.sort((a, b) => a.time - b.time);
  return merged.length > maxBars ? merged.slice(merged.length - maxBars) : merged;
}

function getStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function hydrateSymbolStorage(symbol: string, map: Map<number, HtfLayer>): void {
  if (!symbol || LOADED_VP_STORAGE_SYMBOLS.has(symbol)) return;
  LOADED_VP_STORAGE_SYMBOLS.add(symbol);
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    const raw = storage.getItem(`${VP_STORAGE_PREFIX}${symbol}`);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Array<{ stepSec?: number; rows?: number[][] }>;
    if (!Array.isArray(parsed)) return;
    const now = Date.now();
    for (let i = 0; i < parsed.length; i++) {
      const entry = parsed[i];
      const stepSec = Number(entry?.stepSec);
      const rows = entry?.rows;
      if (!Number.isFinite(stepSec) || stepSec <= 0 || !Array.isArray(rows) || rows.length === 0) continue;
      const candles: Candle[] = [];
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        if (!Array.isArray(row) || row.length < 6) continue;
        const [time, open, high, low, close, volume] = row;
        if (
          Number.isFinite(time) &&
          Number.isFinite(open) &&
          Number.isFinite(high) &&
          Number.isFinite(low) &&
          Number.isFinite(close) &&
          Number.isFinite(volume)
        ) {
          candles.push({ time, open, high, low, close, volume });
        }
      }
      if (candles.length > 0) {
        const cap = stepSec <= 900 ? 1500 : 1000;
        const existing = map.get(stepSec);
        const merged = mergeSortedCandles(existing ? existing.candles : [], candles, cap);
        map.set(stepSec, { stepSec, candles: merged, updatedAt: now });
      }
    }
  } catch {}
}

function persistSymbolStorage(symbol: string, map: Map<number, HtfLayer>): void {
  if (!symbol) return;
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    const payload: Array<{ stepSec: number; rows: number[][] }> = [];
    for (const layer of map.values()) {
      if (layer.candles.length === 0) continue;
      const keepMax = layer.stepSec <= 300 ? 600 : 1000;
      const slice = layer.candles.length > keepMax ? layer.candles.slice(layer.candles.length - keepMax) : layer.candles;
      const rows = slice.map((c) => [c.time, c.open, c.high, c.low, c.close, c.volume ?? 0]);
      payload.push({ stepSec: layer.stepSec, rows });
    }
    if (payload.length === 0) return;

    let idxList: string[] = [];
    try {
      const rawIdx = storage.getItem(VP_STORAGE_INDEX_KEY);
      if (rawIdx) {
        const parsed = JSON.parse(rawIdx);
        if (Array.isArray(parsed)) idxList = parsed.filter((s): s is string => typeof s === 'string');
      }
    } catch {}
    idxList = idxList.filter((s) => s !== symbol);
    idxList.push(symbol);
    while (idxList.length > VP_MAX_STORED_SYMBOLS) {
      const oldest = idxList.shift();
      if (oldest) {
        try {
          storage.removeItem(`${VP_STORAGE_PREFIX}${oldest}`);
        } catch {}
      }
    }
    storage.setItem(VP_STORAGE_INDEX_KEY, JSON.stringify(idxList));
    storage.setItem(`${VP_STORAGE_PREFIX}${symbol}`, JSON.stringify(payload));
  } catch {}
}

function getSharedVpLayerMap(symbol: string): Map<number, HtfLayer> {
  let map = SHARED_VP_HISTORY.get(symbol);
  if (!map) {
    map = new Map<number, HtfLayer>();
    SHARED_VP_HISTORY.set(symbol, map);
  }
  hydrateSymbolStorage(symbol, map);
  return map;
}

function recordLayerCandles(layerMap: Map<number, HtfLayer>, candles: readonly Candle[], stepSec: number, maxBars = 2500): boolean {
  if (!candles || candles.length === 0) return false;
  const cleanStep = Math.max(1, Math.round(stepSec));
  const existing = layerMap.get(cleanStep);
  const merged = mergeSortedCandles(existing ? existing.candles : [], candles, maxBars);
  if (merged.length === 0) return false;
  const changed =
    !existing ||
    existing.candles.length !== merged.length ||
    existing.candles[0]?.time !== merged[0]?.time ||
    existing.candles[existing.candles.length - 1]?.time !== merged[merged.length - 1]?.time ||
    existing.candles[existing.candles.length - 1]?.close !== merged[merged.length - 1]?.close ||
    existing.candles[existing.candles.length - 1]?.volume !== merged[merged.length - 1]?.volume;
  layerMap.set(cleanStep, { stepSec: cleanStep, candles: merged, updatedAt: Date.now() });
  return changed;
}

export function ingestVpVwapSymbolHistory(symbol: string, candles: readonly Candle[], resolutionHint?: string): void {
  const sym = (symbol || '').trim();
  if (!sym || !candles || candles.length === 0) return;
  const map = getSharedVpLayerMap(sym);
  const stepSec = resolutionToStepSeconds(resolutionHint || '', candles);
  const maxBars = stepSec <= 300 ? 5000 : 2500;
  if (recordLayerCandles(map, candles, stepSec, maxBars)) {
    persistSymbolStorage(sym, map);
  }
}

export function clearVpVwapHistoryCache(symbol?: string): void {
  const storage = getStorageSafe();
  if (symbol) {
    const sym = symbol.trim();
    SHARED_VP_HISTORY.delete(sym);
    LOADED_VP_STORAGE_SYMBOLS.delete(sym);
    if (storage) {
      try {
        storage.removeItem(`${VP_STORAGE_PREFIX}${sym}`);
      } catch {}
    }
    return;
  }
  SHARED_VP_HISTORY.clear();
  LOADED_VP_STORAGE_SYMBOLS.clear();
  if (storage) {
    try {
      const rawIdx = storage.getItem(VP_STORAGE_INDEX_KEY);
      if (rawIdx) {
        const parsed = JSON.parse(rawIdx);
        if (Array.isArray(parsed)) {
          for (const sym of parsed) {
            if (typeof sym === 'string') storage.removeItem(`${VP_STORAGE_PREFIX}${sym}`);
          }
        }
      }
      storage.removeItem(VP_STORAGE_INDEX_KEY);
    } catch {}
  }
}

function buildEffectiveAnalysisCandles(
  chartCandles: readonly Candle[],
  chartStepSec: number,
  targetHtf: VpHtfResolution,
  layerMap: ReadonlyMap<number, HtfLayer>
): Candle[] {
  if (chartCandles.length === 0 && layerMap.size === 0) return [];
  const targetStepSec = targetHtf === 'chart' ? chartStepSec : resolutionToStepSeconds(targetHtf, chartCandles);

  const collected: Candle[] = [];
  const seenTimes = new Set<number>();
  const covered: Array<[number, number]> = [];

  const isCovered = (bStart: number, bEnd: number): boolean => {
    for (let i = 0; i < covered.length; i++) {
      const [s, e] = covered[i];
      if (bStart >= s && bEnd <= e) return true;
      if (bStart >= s && bStart < e && bEnd > e && bEnd - e < (bEnd - bStart) * 0.5) return true;
      if (bStart < s && bEnd > s && s - bStart < (bEnd - bStart) * 0.5) return true;
    }
    return false;
  };

  const addLayer = (layerCandles: readonly Candle[], stepSec: number) => {
    if (!layerCandles || layerCandles.length === 0) return;
    let addedMin = Infinity;
    let addedMaxEnd = -Infinity;
    for (let i = 0; i < layerCandles.length; i++) {
      const c = layerCandles[i];
      if (!c || !Number.isFinite(c.time)) continue;
      const bStart = c.time;
      const bEnd = bStart + stepSec;
      if (seenTimes.has(bStart) || isCovered(bStart, bEnd)) continue;
      seenTimes.add(bStart);
      collected.push(c);
      if (bStart < addedMin) addedMin = bStart;
      if (bEnd > addedMaxEnd) addedMaxEnd = bEnd;
    }
    const minT = Math.min(layerCandles[0].time, addedMin);
    const maxEnd = Math.max(layerCandles[layerCandles.length - 1].time + stepSec, addedMaxEnd);
    covered.push([minT, maxEnd]);
  };

  const targetLayer = layerMap.get(targetStepSec);

  // If chart resolution is coarser than target HTF (e.g. chart = 1h, targetHtf = 15m),
  // prefer the finer targetHtf layer first, then use chartCandles only for uncovered live tail/gaps.
  if (chartStepSec > targetStepSec && targetLayer && targetLayer.candles.length > 0) {
    addLayer(targetLayer.candles, targetLayer.stepSec);
    addLayer(chartCandles, chartStepSec);
  } else {
    // Chart resolution <= target HTF (e.g. chart = 1m/5m/15m, targetHtf = 15m):
    // Live chartCandles take priority on the recent window (no 09:31 lag!), then targetHtf fills prior days!
    addLayer(chartCandles, chartStepSec);
    if (targetLayer && targetLayer.candles.length > 0) {
      addLayer(targetLayer.candles, targetLayer.stepSec);
    }
  }

  // Fill any remaining historical gaps with other available intraday layers (strictly < 12h)
  const remainingLayers = Array.from(layerMap.values())
    .filter((l) => l.stepSec !== targetStepSec && l.stepSec < 43200)
    .sort((a, b) => Math.abs(a.stepSec - targetStepSec) - Math.abs(b.stepSec - targetStepSec));

  for (let i = 0; i < remainingLayers.length; i++) {
    addLayer(remainingLayers[i].candles, remainingLayers[i].stepSec);
  }

  collected.sort((a, b) => a.time - b.time);
  return collected.length > VP_MAX_ANALYSIS_CANDLES ? collected.slice(collected.length - VP_MAX_ANALYSIS_CANDLES) : collected;
}

// ============================================================================
// Canvas Pane Views & Renderers
// ============================================================================

class VpZonesRenderer implements IPrimitivePaneRenderer {
  private readonly owner: VpVwapLevelsPrimitive;
  constructor(owner: VpVwapLevelsPrimitive) {
    this.owner = owner;
  }
  draw(target: CanvasRenderingTarget2D): void {
    this.owner.renderZones(target);
  }
}

class VpZonesView implements IPrimitivePaneView {
  private readonly _renderer: VpZonesRenderer;
  constructor(owner: VpVwapLevelsPrimitive) {
    this._renderer = new VpZonesRenderer(owner);
  }
  zOrder(): PrimitivePaneViewZOrder {
    return 'bottom';
  }
  renderer(): IPrimitivePaneRenderer {
    return this._renderer;
  }
}

class VpLevelsRenderer implements IPrimitivePaneRenderer {
  private readonly owner: VpVwapLevelsPrimitive;
  constructor(owner: VpVwapLevelsPrimitive) {
    this.owner = owner;
  }
  draw(target: CanvasRenderingTarget2D): void {
    this.owner.renderLevels(target);
  }
}

class VpLevelsView implements IPrimitivePaneView {
  private readonly _renderer: VpLevelsRenderer;
  constructor(owner: VpVwapLevelsPrimitive) {
    this._renderer = new VpLevelsRenderer(owner);
  }
  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }
  renderer(): IPrimitivePaneRenderer {
    return this._renderer;
  }
}

// ============================================================================
// Main Primitive Class
// ============================================================================

export class VpVwapLevelsPrimitive implements ISeriesPrimitive<Time> {
  private _options: VpVwapLevelsOptions;
  private _attachedParam: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _series: ISeriesApi<SeriesType, Time> | null = null;
  private _chart: IChartApiBase<Time> | null = null;

  private readonly _zonesView: VpZonesView;
  private readonly _levelsView: VpLevelsView;

  private _chartCandles: Candle[] = [];
  private _analysisCandles: Candle[] = [];
  private _localLayersBySymbol: Map<string, Map<number, HtfLayer>> = new Map();
  private _tzResolver: VpLocalTimeResolver;
  private _ethStartMin = 1080;
  private _ethEndMin = 1020;
  private _rthStartMin = 570;
  private _rthEndMin = 960;
  private _profiles: SessionVpVwapResult[] = [];
  private _barXCache: Float64Array = new Float64Array(0);
  private _lastPersistAt = 0;

  constructor(options?: Partial<VpVwapLevelsOptions>) {
    this._options = { ...DEFAULT_VP_VWAP_LEVELS_OPTIONS, ...options };
    this._tzResolver = new VpLocalTimeResolver(this._options.timezoneStr);
    this._zonesView = new VpZonesView(this);
    this._levelsView = new VpLevelsView(this);
    this.parseSessions();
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
    return [this._zonesView, this._levelsView];
  }

  public getOptions(): Readonly<VpVwapLevelsOptions> {
    return this._options;
  }

  public getProfiles(): readonly SessionVpVwapResult[] {
    return this._profiles;
  }

  public getAnalysisCandleCount(): number {
    return this._analysisCandles.length;
  }

  private getActiveLayerMap(): Map<number, HtfLayer> {
    const sym = (this._options.symbol || '').trim();
    if (sym) {
      return getSharedVpLayerMap(sym);
    }
    let local = this._localLayersBySymbol.get('__LOCAL__');
    if (!local) {
      local = new Map<number, HtfLayer>();
      this._localLayersBySymbol.set('__LOCAL__', local);
    }
    return local;
  }

  private parseSessions(): void {
    const [es, ee] = parseSessionRangeMinutes(this._options.ethSession, 1080, 1020);
    const [rs, re] = parseSessionRangeMinutes(this._options.rthSession, 570, 960);
    this._ethStartMin = es;
    this._ethEndMin = ee;
    this._rthStartMin = rs;
    this._rthEndMin = re;
  }

  private rebuildAnalysisCandles(chartStepSec?: number): void {
    const step = chartStepSec ?? resolutionToStepSeconds(this._options.resolution, this._chartCandles);
    const layerMap = this.getActiveLayerMap();
    this._analysisCandles = buildEffectiveAnalysisCandles(this._chartCandles, step, this._options.htfResolution, layerMap);
  }

  public getHistoryCoverage(): VpVwapCoverage {
    const candles = this._analysisCandles;
    const chartCandles = this._chartCandles;
    const earliestTime = candles.length > 0 ? candles[0].time : 0;
    const latestTime = candles.length > 0 ? candles[candles.length - 1].time : 0;
    const chartFirstTime = chartCandles.length > 0 ? chartCandles[0].time : 0;
    const spanDays = earliestTime > 0 && latestTime > earliestTime ? (latestTime - earliestTime) / 86400 : 0;
    const targetStepSec =
      this._options.htfResolution === 'chart'
        ? resolutionToStepSeconds(this._options.resolution, chartCandles)
        : resolutionToStepSeconds(this._options.htfResolution, chartCandles);
    const layerMap = this.getActiveLayerMap();
    const targetLayer = layerMap.get(targetStepSec);
    const latestHtfTime =
      targetLayer && targetLayer.candles.length > 0 ? targetLayer.candles[targetLayer.candles.length - 1].time : 0;

    return {
      earliestTime,
      latestTime,
      chartFirstTime,
      spanDays,
      barCount: candles.length,
      targetStepSec,
      hasTargetHtf: Boolean(targetLayer && targetLayer.candles.length >= 120),
      latestHtfTime,
    };
  }

  public refreshMergedHistory(): void {
    this.rebuildAnalysisCandles();
    this.recalculate();
    this.requestUpdate();
  }

  public mergeSupplementaryCandles(candles: readonly Candle[], resolutionHint?: string): void {
    if (!candles || candles.length === 0) return;
    const stepSec = resolutionToStepSeconds(resolutionHint || '', candles);
    const layerMap = this.getActiveLayerMap();
    const maxBars = stepSec <= 300 ? 5000 : 2500;
    const changed = recordLayerCandles(layerMap, candles, stepSec, maxBars);
    const sym = (this._options.symbol || '').trim();
    if (changed && sym) {
      persistSymbolStorage(sym, layerMap);
    }
    this.rebuildAnalysisCandles();
    this.recalculate();
    this.requestUpdate();
  }

  public setData(candles: readonly Candle[]): void {
    this._chartCandles = candles ? [...candles] : [];
    if (this._chartCandles.length > 0) {
      const stepSec = resolutionToStepSeconds(this._options.resolution, this._chartCandles);
      const layerMap = this.getActiveLayerMap();
      const changed = recordLayerCandles(layerMap, this._chartCandles, stepSec, 5000);
      const sym = (this._options.symbol || '').trim();
      if (changed && sym) {
        persistSymbolStorage(sym, layerMap);
        this._lastPersistAt = Date.now();
      }
      this.rebuildAnalysisCandles(stepSec);
    } else {
      this._analysisCandles = [];
    }
    this.recalculate();
    this.requestUpdate();
  }

  public updateRealtimeCandle(candle: Candle): void {
    if (!candle) return;
    const clen = this._chartCandles.length;
    if (clen > 0 && this._chartCandles[clen - 1].time === candle.time) {
      this._chartCandles[clen - 1] = candle;
    } else if (clen === 0 || candle.time > this._chartCandles[clen - 1].time) {
      this._chartCandles.push(candle);
      if (this._chartCandles.length > 5000) {
        this._chartCandles.splice(0, this._chartCandles.length - 5000);
      }
    }

    const stepSec = resolutionToStepSeconds(this._options.resolution, this._chartCandles);
    const layerMap = this.getActiveLayerMap();
    const existingLayer = layerMap.get(stepSec);
    if (existingLayer) {
      const lc = existingLayer.candles;
      if (lc.length > 0 && lc[lc.length - 1].time === candle.time) {
        lc[lc.length - 1] = candle;
      } else if (lc.length === 0 || candle.time > lc[lc.length - 1].time) {
        lc.push(candle);
        if (lc.length > 5000) lc.splice(0, lc.length - 5000);
      }
      existingLayer.updatedAt = Date.now();
    } else {
      recordLayerCandles(layerMap, [candle], stepSec, 5000);
    }

    const alen = this._analysisCandles.length;
    if (alen > 0 && this._analysisCandles[alen - 1].time === candle.time) {
      this._analysisCandles[alen - 1] = candle;
    } else if (alen === 0 || candle.time > this._analysisCandles[alen - 1].time) {
      this._analysisCandles.push(candle);
      if (this._analysisCandles.length > VP_MAX_ANALYSIS_CANDLES) {
        this._analysisCandles.splice(0, this._analysisCandles.length - VP_MAX_ANALYSIS_CANDLES);
      }
    }

    const sym = (this._options.symbol || '').trim();
    if (sym && Date.now() - this._lastPersistAt > 30000) {
      persistSymbolStorage(sym, layerMap);
      this._lastPersistAt = Date.now();
    }

    this.recalculate();
    this.requestUpdate();
  }

  public updateOptions(nextOpts: Partial<VpVwapLevelsOptions>): void {
    const prev = this._options;
    const merged: VpVwapLevelsOptions = {
      ...prev,
      ...nextOpts,
      vpRows: Math.max(8, Math.min(200, Math.round(Number(nextOpts.vpRows ?? prev.vpRows) || 48))),
      valueAreaPct: Math.max(10, Math.min(95, Number(nextOpts.valueAreaPct ?? prev.valueAreaPct) || 70)),
      vpLineWidth: Math.max(1, Math.min(4, Math.round(Number(nextOpts.vpLineWidth ?? prev.vpLineWidth) || 1))),
      vwapLineWidth: Math.max(1, Math.min(4, Math.round(Number(nextOpts.vwapLineWidth ?? prev.vwapLineWidth) || 2))),
      bandsLineWidth: Math.max(1, Math.min(4, Math.round(Number(nextOpts.bandsLineWidth ?? prev.bandsLineWidth) || 1))),
      bandMult1: Math.max(0.1, Math.min(10, Number(nextOpts.bandMult1 ?? prev.bandMult1) || 1.0)),
      bandMult2: Math.max(0.1, Math.min(10, Number(nextOpts.bandMult2 ?? prev.bandMult2) || 2.0)),
      bandMult3: Math.max(0.1, Math.min(10, Number(nextOpts.bandMult3 ?? prev.bandMult3) || 3.0)),
      maxNodesPerProfile: Math.max(1, Math.min(5, Math.round(Number(nextOpts.maxNodesPerProfile ?? prev.maxNodesPerProfile) || 2))),
    };

    const tzChanged = prev.timezoneStr !== merged.timezoneStr;
    const symChanged = (prev.symbol || '').trim() !== (merged.symbol || '').trim();
    const htfChanged = prev.htfResolution !== merged.htfResolution;
    this._options = merged;

    if (tzChanged) {
      this._tzResolver = new VpLocalTimeResolver(merged.timezoneStr);
    }
    this.parseSessions();

    if (symChanged) {
      this._chartCandles = [];
      this.rebuildAnalysisCandles();
    } else if (htfChanged) {
      this.rebuildAnalysisCandles();
    }

    this.recalculate();
    this.requestUpdate();
  }

  private requestUpdate(): void {
    try {
      this._attachedParam?.requestUpdate();
    } catch {}
  }

  private computeEthTradingDayKey(local: LocalDateResolved): string {
    // Overnight sessions like 18:00 - 17:00 assign 18:00..23:59 to the NEXT calendar trading day
    if (this._ethStartMin > this._ethEndMin && local.minuteOfDay >= this._ethStartMin) {
      return local.nextDateKey;
    }
    return local.dateKey;
  }

  private computeRthTradingDayKey(local: LocalDateResolved): string {
    if (this._rthStartMin > this._rthEndMin && local.minuteOfDay >= this._rthStartMin) {
      return local.nextDateKey;
    }
    return local.dateKey;
  }

  private recalculate(): void {
    const o = this._options;
    const candles = this._analysisCandles;
    this._profiles = [];
    if (candles.length === 0) return;

    const ethSessions: SessionWindow[] = [];
    const rthSessions: SessionWindow[] = [];

    let curEth: SessionWindow | null = null;
    let curRth: SessionWindow | null = null;
    let latestEthDayKey = '';

    for (let i = 0; i < candles.length; i++) {
      const bar = candles[i];
      if (!bar || !Number.isFinite(bar.time)) continue;

      const local = this._tzResolver.resolve(bar.time);
      const curMin = local.minuteOfDay;
      const ethDayKey = this.computeEthTradingDayKey(local);
      const rthDayKey = this.computeRthTradingDayKey(local);
      latestEthDayKey = ethDayKey;

      const inEth = isMinuteInsideSession(curMin, this._ethStartMin, this._ethEndMin);
      if (inEth) {
        if (!curEth || curEth.isClosed || curEth.tradingDayKey !== ethDayKey) {
          if (curEth) curEth.isClosed = true;
          curEth = {
            startTime: bar.time,
            endTime: bar.time,
            tradingDayKey: ethDayKey,
            bars: [bar],
            isClosed: false,
          };
          ethSessions.push(curEth);
        } else {
          curEth.endTime = bar.time;
          curEth.bars.push(bar);
        }
      } else if (curEth && !curEth.isClosed) {
        curEth.isClosed = true;
      }

      const inRth = isMinuteInsideSession(curMin, this._rthStartMin, this._rthEndMin);
      if (inRth) {
        if (!curRth || curRth.isClosed || curRth.tradingDayKey !== rthDayKey) {
          if (curRth) curRth.isClosed = true;
          curRth = {
            startTime: bar.time,
            endTime: bar.time,
            tradingDayKey: rthDayKey,
            bars: [bar],
            isClosed: false,
          };
          rthSessions.push(curRth);
        } else {
          curRth.endTime = bar.time;
          curRth.bars.push(bar);
        }
      } else if (curRth && !curRth.isClosed) {
        curRth.isClosed = true;
      }
    }

    // Resolve Today ETH, Prev ETH, Today RTH, Prev RTH
    const lastEth = ethSessions.length > 0 ? ethSessions[ethSessions.length - 1] : null;
    const prevEth = ethSessions.length >= 2 ? ethSessions[ethSessions.length - 2] : null;

    let todayRth: SessionWindow | null = null;
    let prevRth: SessionWindow | null = null;
    if (rthSessions.length > 0) {
      const lastRth = rthSessions[rthSessions.length - 1];
      if (lastRth.tradingDayKey === latestEthDayKey) {
        todayRth = lastRth;
        prevRth = rthSessions.length >= 2 ? rthSessions[rthSessions.length - 2] : null;
      } else {
        todayRth = null;
        prevRth = lastRth;
      }
    }

    const latestBarTime = candles[candles.length - 1].time;
    const tickSize = o.tickSize && Number.isFinite(o.tickSize) && o.tickSize > 0 ? o.tickSize : 0.25;

    const specs: Array<{
      key: SessionVpVwapResult['key'];
      enabled: boolean;
      win: SessionWindow | null;
      prefix: string;
      color: string;
      isLive: boolean;
    }> = [
      {
        key: 'prevRth',
        enabled: o.showPrevRth,
        win: prevRth,
        prefix: 'yRTH',
        color: normalizeColor(o.prevRthColor, '#AB47BC'),
        isLive: false,
      },
      {
        key: 'prevEth',
        enabled: o.showPrevEth,
        win: prevEth,
        prefix: 'yETH',
        color: normalizeColor(o.prevEthColor, '#FF9800'),
        isLive: false,
      },
      {
        key: 'todayEth',
        enabled: o.showTodayEth,
        win: lastEth,
        prefix: 'tETH',
        color: normalizeColor(o.todayEthColor, '#26A69A'),
        isLive: Boolean(lastEth && !lastEth.isClosed),
      },
      {
        key: 'todayRth',
        enabled: o.showTodayRth,
        win: todayRth,
        prefix: 'tRTH',
        color: normalizeColor(o.todayRthColor, '#2962FF'),
        isLive: Boolean(todayRth && !todayRth.isClosed),
      },
    ];

    // Binary search helper for post-session mitigation checks
    const findFirstBarAfter = (t: number): number => {
      let lo = 0;
      let hi = candles.length - 1;
      let ans = candles.length;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (candles[mid].time > t) {
          ans = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      return ans;
    };

    const findMitigatedTime = (price: number, afterTime: number): number => {
      if (!o.untilMitigated) return -1;
      const startIdx = findFirstBarAfter(afterTime);
      for (let i = startIdx; i < candles.length; i++) {
        const b = candles[i];
        if (b.low <= price && b.high >= price) {
          return b.time;
        }
      }
      return -1;
    };

    const findZoneMitigatedTime = (low: number, high: number, afterTime: number): number => {
      if (!o.untilMitigated) return -1;
      const startIdx = findFirstBarAfter(afterTime);
      for (let i = startIdx; i < candles.length; i++) {
        const b = candles[i];
        if (b.low <= high && b.high >= low) {
          return b.time;
        }
      }
      return -1;
    };

    for (let s = 0; s < specs.length; s++) {
      const sp = specs[s];
      if (!sp.enabled || !sp.win || sp.win.bars.length === 0) continue;

      const calc = computeSessionVpVwap(sp.win.bars, o, tickSize);
      if (!calc) continue;

      const isClosedSession = !sp.isLive;
      const levels: VpHorizontalLevel[] = [];

      const bandVal = (mult: number, sign: 1 | -1): number | null => {
        if (o.bandsMode === 'percentage') {
          return calc.vwap * (1 + sign * (mult / 100));
        }
        if (calc.sigma <= 1e-9) return null;
        return calc.vwap + sign * mult * calc.sigma;
      };

      const b1u = o.showBand1 ? bandVal(o.bandMult1, 1) : null;
      const b1l = o.showBand1 ? bandVal(o.bandMult1, -1) : null;
      const b2u = o.showBand2 ? bandVal(o.bandMult2, 1) : null;
      const b2l = o.showBand2 ? bandVal(o.bandMult2, -1) : null;
      const b3u = o.showBand3 ? bandVal(o.bandMult3, 1) : null;
      const b3l = o.showBand3 ? bandVal(o.bandMult3, -1) : null;

      const pushLevel = (
        idSuffix: string,
        label: string,
        price: number | null,
        kind: VpHorizontalLevel['kind'],
        lineStyle: VpLineStyle,
        lineWidth: number
      ) => {
        if (price === null || !Number.isFinite(price)) return;
        const mitigatedTime = isClosedSession ? findMitigatedTime(price, sp.win!.endTime) : -1;
        const naturalEnd = isClosedSession && !o.extendRight ? sp.win!.endTime : latestBarTime;
        levels.push({
          id: `${sp.key}_${idSuffix}`,
          label: `${sp.prefix} ${label}`,
          price,
          kind,
          color: sp.color,
          lineStyle,
          lineWidth,
          startTime: sp.win!.startTime,
          endTime: mitigatedTime >= 0 ? mitigatedTime : naturalEnd,
          mitigatedTime,
        });
      };

      const collapseVaIntoPoc = Math.abs(calc.vah - calc.val) < tickSize * 0.5;
      if (o.showPoc) {
        pushLevel('poc', 'POC', calc.poc, 'POC', o.vpLineStyle, Math.max(1, o.vpLineWidth));
      }
      if (o.showValVah && (!collapseVaIntoPoc || !o.showPoc)) {
        pushLevel('vah', 'VAH', calc.vah, 'VAH', o.vpLineStyle, o.vpLineWidth);
        pushLevel('val', 'VAL', calc.val, 'VAL', o.vpLineStyle, o.vpLineWidth);
      }

      const vwapAllowedForSession = shouldShowVwapForSession(sp.key, o.vwapSessions);
      if (vwapAllowedForSession) {
        if (o.showVwap) {
          pushLevel('vwap', 'VWAP', calc.vwap, 'VWAP', o.vwapLineStyle, o.vwapLineWidth);
        }
        const bandUnit = o.bandsMode === 'percentage' ? '%' : 'σ';
        if (o.showBand1) {
          pushLevel('b1u', `+${o.bandMult1}${bandUnit}`, b1u, 'BAND', o.bandsLineStyle, o.bandsLineWidth);
          pushLevel('b1l', `-${o.bandMult1}${bandUnit}`, b1l, 'BAND', o.bandsLineStyle, o.bandsLineWidth);
        }
        if (o.showBand2) {
          pushLevel('b2u', `+${o.bandMult2}${bandUnit}`, b2u, 'BAND', o.bandsLineStyle, o.bandsLineWidth);
          pushLevel('b2l', `-${o.bandMult2}${bandUnit}`, b2l, 'BAND', o.bandsLineStyle, o.bandsLineWidth);
        }
        if (o.showBand3) {
          pushLevel('b3u', `+${o.bandMult3}${bandUnit}`, b3u, 'BAND', o.bandsLineStyle, o.bandsLineWidth);
          pushLevel('b3l', `-${o.bandMult3}${bandUnit}`, b3l, 'BAND', o.bandsLineStyle, o.bandsLineWidth);
        }
      }

      if (isClosedSession && o.untilMitigated) {
        for (let z = 0; z < calc.hvnZones.length; z++) {
          calc.hvnZones[z].mitigatedTime = findZoneMitigatedTime(calc.hvnZones[z].low, calc.hvnZones[z].high, sp.win.endTime);
        }
        for (let z = 0; z < calc.lvnZones.length; z++) {
          calc.lvnZones[z].mitigatedTime = findZoneMitigatedTime(calc.lvnZones[z].low, calc.lvnZones[z].high, sp.win.endTime);
        }
      }

      this._profiles.push({
        key: sp.key,
        prefix: sp.prefix,
        tradingDayKey: sp.win.tradingDayKey,
        isLive: sp.isLive,
        startTime: sp.win.startTime,
        endTime: sp.win.endTime,
        barCount: sp.win.bars.length,
        poc: calc.poc,
        vah: calc.vah,
        val: calc.val,
        vwap: calc.vwap,
        sigma: calc.sigma,
        band1Upper: b1u,
        band1Lower: b1l,
        band2Upper: b2u,
        band2Lower: b2l,
        band3Upper: b3u,
        band3Lower: b3l,
        hvnZones: calc.hvnZones,
        lvnZones: calc.lvnZones,
        levels,
      });
    }
  }

  private createCoordinateHelper(width: number): {
    resolveTimeX: (timeSec: number) => number;
    barSpacing: number;
    firstChartTime: number;
    lastChartTime: number;
    lastBarX: number;
  } | null {
    const chart = this._chart;
    const chartCandles = this._chartCandles;
    const totalBars = chartCandles.length;
    if (!chart || totalBars === 0) return null;

    const timeScale = chart.timeScale();
    if (this._barXCache.length < totalBars) {
      this._barXCache = new Float64Array(Math.max(totalBars, 1024));
    }
    this._barXCache.fill(Number.NaN, 0, totalBars);

    let barSpacing = 8.0;
    let anchorIdx = -1;
    let anchorX = 0;

    const logicalRange =
      typeof timeScale.getVisibleLogicalRange === 'function' ? timeScale.getVisibleLogicalRange() : null;

    const probe0 = Math.max(0, totalBars - 2);
    const x0 = timeScale.timeToCoordinate(chartCandles[probe0].time as Time);
    if (x0 !== null && Number.isFinite(x0)) {
      this._barXCache[probe0] = x0;
      anchorIdx = probe0;
      anchorX = x0;
    }
    if (totalBars >= 2) {
      const x1 = timeScale.timeToCoordinate(chartCandles[totalBars - 1].time as Time);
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
      const xMid = timeScale.timeToCoordinate(chartCandles[midIdx].time as Time);
      if (xMid !== null && Number.isFinite(xMid)) {
        this._barXCache[midIdx] = xMid;
        anchorIdx = midIdx;
        anchorX = xMid;
      }
      const spanBars = Math.max(1, logicalRange.to - logicalRange.from);
      barSpacing = Math.max(1.5, width / spanBars);
    }

    const visLeftIdx = logicalRange ? Math.floor(logicalRange.from) - 2 : 0;

    const resolveChartIdxX = (idx: number): number => {
      const clamped = Math.max(0, Math.min(totalBars - 1, idx));
      const cached = this._barXCache[clamped];
      if (!Number.isNaN(cached)) return cached;

      const coord = timeScale.timeToCoordinate(chartCandles[clamped].time as Time);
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

    const firstChartTime = chartCandles[0].time;
    const lastChartTime = chartCandles[totalBars - 1].time;
    const chartStepSec = resolutionToStepSeconds(this._options.resolution, chartCandles);

    const resolveTimeX = (timeSec: number): number => {
      if (timeSec <= firstChartTime) {
        const xFirst = resolveChartIdxX(0);
        if (timeSec === firstChartTime) return xFirst;
        const barsBefore = (firstChartTime - timeSec) / chartStepSec;
        return Math.max(-(width + 2000), xFirst - barsBefore * barSpacing);
      }
      if (timeSec >= lastChartTime) {
        const xLast = resolveChartIdxX(totalBars - 1);
        if (timeSec === lastChartTime) return xLast;
        const barsAfter = (timeSec - lastChartTime) / chartStepSec;
        return Math.min(width + 2000, xLast + barsAfter * barSpacing);
      }

      let lo = 0;
      let hi = totalBars - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const mt = chartCandles[mid].time;
        if (mt === timeSec) return resolveChartIdxX(mid);
        if (mt < timeSec) lo = mid + 1;
        else hi = mid - 1;
      }

      const leftIdx = Math.max(0, Math.min(totalBars - 2, hi));
      const t0 = chartCandles[leftIdx].time;
      const t1 = chartCandles[leftIdx + 1].time;
      const xLo = resolveChartIdxX(leftIdx);
      const xHi = resolveChartIdxX(leftIdx + 1);
      const frac = t1 > t0 ? (timeSec - t0) / (t1 - t0) : 0;
      return xLo + frac * (xHi - xLo);
    };

    const lastBarX = resolveChartIdxX(totalBars - 1);
    return { resolveTimeX, barSpacing, firstChartTime, lastChartTime, lastBarX };
  }

  private resolveLabelFontPx(): number {
    switch (this._options.labelSize) {
      case 'tiny':
        return 10;
      case 'normal':
        return 12.5;
      case 'small':
      default:
        return 11;
    }
  }

  private formatPrice(price: number): string {
    const raw = this._options.tickSize;
    const tick = raw && Number.isFinite(raw) && raw > 0 ? raw : 0.25;
    let decimals = 2;
    if (tick > 0 && tick < 1) {
      const s = tick.toString().toLowerCase();
      const expIdx = s.indexOf('e-');
      if (expIdx >= 0) {
        decimals = Math.max(2, Math.min(6, parseInt(s.slice(expIdx + 2), 10) || 2));
      } else {
        const dot = s.indexOf('.');
        if (dot >= 0) {
          decimals = Math.max(2, Math.min(6, s.length - dot - 1));
        }
      }
    }
    return price.toFixed(decimals);
  }

  private resolveSpanX(
    startTime: number,
    endTime: number,
    mitigatedTime: number,
    helper: { resolveTimeX: (t: number) => number; barSpacing: number; lastBarX: number },
    width: number
  ): { x1: number; x2: number } {
    const o = this._options;
    const rawX1 = helper.resolveTimeX(startTime);
    const x1 = Math.max(-16, rawX1);
    let x2: number;
    if (mitigatedTime >= 0) {
      x2 = helper.resolveTimeX(mitigatedTime);
    } else if (o.extendRight) {
      x2 = Math.max(helper.lastBarX + helper.barSpacing * 4, width - 2);
    } else {
      x2 = Math.max(x1 + helper.barSpacing, helper.resolveTimeX(endTime));
    }
    return { x1, x2: Math.min(width + 32, Math.max(x1 + 2, x2)) };
  }

  public renderZones(target: CanvasRenderingTarget2D): void {
    const series = this._series;
    const o = this._options;
    if (!o.visible || (!o.showHvnZones && !o.showLvnZones) || !series || this._chartCandles.length === 0 || this._profiles.length === 0) {
      return;
    }

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      const helper = this.createCoordinateHelper(width);
      if (!helper) return;
      const labelPx = this.resolveLabelFontPx();

      const hvnFill = normalizeColor(o.hvnFillColor, 'rgba(110, 118, 129, 0.22)');
      const lvnFill = normalizeColor(o.lvnFillColor, 'rgba(68, 76, 86, 0.16)');
      const hvnTextColor = applyColorAlpha('#C9D1D9', 0.72);
      const lvnTextColor = applyColorAlpha('#9BA3B0', 0.65);

      ctx.save();
      ctx.font = `${Math.max(9, labelPx - 1)}px "Segoe UI", Arial, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';

      for (let p = 0; p < this._profiles.length; p++) {
        const prof = this._profiles[p];
        const drawZoneList = (zones: readonly VpNodeZone[], fill: string, labelColor: string) => {
          for (let z = 0; z < zones.length; z++) {
            const zone = zones[z];
            if (zone.mitigatedTime >= 0 && zone.mitigatedTime < helper.firstChartTime) continue;
            const yTop = series.priceToCoordinate(zone.high);
            const yBot = series.priceToCoordinate(zone.low);
            if (yTop === null || yBot === null || !Number.isFinite(yTop) || !Number.isFinite(yBot)) continue;

            const top = Math.min(yTop, yBot);
            const bottom = Math.max(yTop, yBot);
            const rh = Math.max(3, bottom - top);
            if (top + rh < -20 || top > height + 20) continue;

            const { x1, x2 } = this.resolveSpanX(prof.startTime, prof.endTime, zone.mitigatedTime, helper, width);
            const rw = Math.max(4, x2 - x1);
            if (x1 + rw < -10 || x1 > width + 10) continue;

            ctx.fillStyle = fill;
            ctx.fillRect(x1, top, rw, rh);

            if (o.showLabels && rh >= 11) {
              const tag = `${prof.prefix} ${zone.kind}`;
              ctx.fillStyle = labelColor;
              const tx = Math.max(x1 + 24, Math.min(width - 6, x1 + rw - 6));
              ctx.fillText(tag, tx, top + rh * 0.5);
            }
          }
        };

        if (o.showHvnZones) drawZoneList(prof.hvnZones, hvnFill, hvnTextColor);
        if (o.showLvnZones) drawZoneList(prof.lvnZones, lvnFill, lvnTextColor);
      }

      ctx.restore();
    });
  }

  public renderLevels(target: CanvasRenderingTarget2D): void {
    const series = this._series;
    const o = this._options;
    if (!o.visible || !series || this._chartCandles.length === 0 || this._profiles.length === 0) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      const helper = this.createCoordinateHelper(width);
      if (!helper) return;
      const labelPx = this.resolveLabelFontPx();

      ctx.save();
      ctx.font = `${labelPx}px "Segoe UI", Arial, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      interface RenderLevelItem {
        lvl: VpHorizontalLevel;
        x1: number;
        x2: number;
        y: number;
        sy: number;
        labelText: string;
        tw: number;
        lx: number;
        drawY: number;
        showLabel: boolean;
      }

      const items: RenderLevelItem[] = [];

      for (let p = 0; p < this._profiles.length; p++) {
        const prof = this._profiles[p];
        for (let l = 0; l < prof.levels.length; l++) {
          const lvl = prof.levels[l];
          if (lvl.mitigatedTime >= 0 && lvl.mitigatedTime < helper.firstChartTime) continue;
          const y = series.priceToCoordinate(lvl.price);
          if (y === null || !Number.isFinite(y) || y < -20 || y > height + 20) continue;

          const { x1, x2 } = this.resolveSpanX(lvl.startTime, lvl.endTime, lvl.mitigatedTime, helper, width);
          if (x2 < -10 || x1 > width + 10) continue;

          const labelText = o.showLabels
            ? o.showPricesInLabels
              ? `${lvl.label} (${this.formatPrice(lvl.price)})`
              : lvl.label
            : '';
          const tw =
            o.showLabels && labelText
              ? typeof ctx.measureText === 'function'
                ? ctx.measureText(labelText).width
                : labelText.length * (labelPx * 0.56)
              : 0;
          let lx = 0;
          if (o.showLabels) {
            lx = o.labelPosition === 'left' ? Math.max(4, x1 + 4) : Math.min(width - tw - 6, x2 - tw - 6);
            lx = Math.max(4, Math.min(width - tw - 4, lx));
          }

          items.push({
            lvl,
            x1,
            x2,
            y,
            sy: Math.round(y) + 0.5,
            labelText,
            tw,
            lx,
            drawY: y,
            showLabel: false,
          });
        }
      }

      const drawnLabels: RenderLevelItem[] = [];
      if (o.showLabels && items.length > 0) {
        const sortedForLabels = [...items].sort((a, b) => a.y - b.y);
        const minGap = labelPx + 3;
        let lastDrawnY = -Infinity;
        for (let i = 0; i < sortedForLabels.length; i++) {
          const item = sortedForLabels[i];
          const drawY = Math.abs(item.y - lastDrawnY) < minGap ? lastDrawnY + minGap : item.y;
          if (drawY > height - 6) continue;
          lastDrawnY = drawY;
          item.drawY = drawY;
          item.showLabel = true;
          drawnLabels.push(item);
        }
      }

      // 1. Draw lines, trimming right before (or starting right after) any label on the same Y band
      const labelBandHalf = labelPx * 0.65;
      const labelGap = 6;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let lineX1 = item.x1;
        let lineX2 = item.x2;

        if (o.showLabels && drawnLabels.length > 0) {
          for (let j = 0; j < drawnLabels.length; j++) {
            const lbl = drawnLabels[j];
            if (Math.abs(lbl.drawY - item.sy) > labelBandHalf) continue;
            if (o.labelPosition === 'left') {
              const afterLbl = lbl.lx + lbl.tw + labelGap;
              if (afterLbl >= lineX1 - 4 && afterLbl < lineX2 - 4) {
                lineX1 = Math.max(lineX1, afterLbl);
              }
            } else {
              const beforeLbl = lbl.lx - labelGap;
              if (beforeLbl > lineX1 + 4 && lbl.lx <= lineX2 + 4) {
                lineX2 = Math.min(lineX2, beforeLbl);
              }
            }
          }
        }

        if (lineX2 > lineX1 + 1) {
          ctx.strokeStyle = item.lvl.color;
          ctx.lineWidth = item.lvl.lineWidth;
          if (typeof ctx.setLineDash === 'function') ctx.setLineDash(getLineDash(item.lvl.lineStyle));
          ctx.beginPath();
          if (typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function') {
            ctx.moveTo(lineX1, item.sy);
            ctx.lineTo(lineX2, item.sy);
            ctx.stroke();
          }
        }
      }

      // 2. Draw crisp label text in the clear space right past/before the line
      if (o.showLabels && drawnLabels.length > 0) {
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
        for (let i = 0; i < drawnLabels.length; i++) {
          const item = drawnLabels[i];
          ctx.fillStyle = item.lvl.color;
          ctx.fillText(item.labelText, item.lx, item.drawY);
        }
      }

      ctx.restore();
    });
  }
}
