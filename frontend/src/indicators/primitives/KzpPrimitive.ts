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

export type KzpLineStyle = 'solid' | 'dotted' | 'dashed';
export type KzpPivotLabelPos = 'right' | 'left';
export type KzpExtendPivots = 'until_mitigated' | 'past_mitigation';
export type KzpFromSessions = 'most_recent' | 'all';
export type KzpCorner = 'top_right' | 'top_left' | 'bottom_right' | 'bottom_left';
export type KzpTableSize = 'tiny' | 'small' | 'normal';
export type KzpRangeMeasurement = 'average' | 'median' | 'std_dev';
export type KzpHistoryScope = 'most_recent' | 'session_limit' | 'unlimited';
export type KzpDowYLoc = 'bottom' | 'top';
export type KzpDowXLoc = 'midnight' | 'midday';
export type KzpLabelSize = 'tiny' | 'small' | 'normal' | 'large';

export interface KzpOptions {
  visible: boolean;
  symbol?: string;
  resolution: string;

  // Killzones
  showBoxes: boolean;
  sessionLimit: number;
  useKz1: boolean;
  kz1Color: string;
  kz1Title: string;
  kz1Session: string;
  useKz2: boolean;
  kz2Color: string;
  kz2Title: string;
  kz2Session: string;
  useKz3: boolean;
  kz3Color: string;
  kz3Title: string;
  kz3Session: string;
  useKz4: boolean;
  kz4Color: string;
  kz4Title: string;
  kz4Session: string;
  useKz5: boolean;
  kz5Color: string;
  kz5Title: string;
  kz5Session: string;
  useKz6: boolean;
  kz6Color: string;
  kz6Title: string;
  kz6Session: string;

  // Pivots
  showPivots: boolean;
  pivotStyle: KzpLineStyle;
  pivotLineWidth: number;
  showMidpoints: boolean;
  midpointStyle: KzpLineStyle;
  midpointLineWidth: number;
  showPivotLabels: boolean;
  pivotLabelPosition: KzpPivotLabelPos;
  alertBrokenPivots: boolean;
  extendPivots: KzpExtendPivots;
  fromWhichSessions: KzpFromSessions;

  // Range Data & Levels
  showDataTable: boolean;
  dataTablePosition: KzpCorner;
  dataTableSize: KzpTableSize;
  showPivotStats: boolean;
  showRangeLevelStats: boolean;
  showDwmStats: boolean;
  dataLookback: number;
  rangeMeasurement: KzpRangeMeasurement;
  showRangeLevels: boolean;
  rangeLevelsInput: string;
  rangeLevelStyle: KzpLineStyle;
  rangeLevelWidth: number;

  // Day - Week - Month
  dwmHistory: KzpHistoryScope;
  alertHlBreak: boolean;
  showDOpen: boolean;
  showDHl: boolean;
  showDMid: boolean;
  showDSep: boolean;
  dColor: string;
  showWOpen: boolean;
  showWHl: boolean;
  showWMid: boolean;
  showWSep: boolean;
  wColor: string;
  showMOpen: boolean;
  showMHl: boolean;
  showMMid: boolean;
  showMSep: boolean;
  mColor: string;
  htfStyle: KzpLineStyle;
  htfWidth: number;
  showDowLabels: boolean;
  dowYLoc: KzpDowYLoc;
  dowXLoc: KzpDowXLoc;
  hideWeekendLabels: boolean;

  // Opening Prices
  showOpeningPrices: boolean;
  openPricesHistory: KzpHistoryScope;
  openPricesInput: string;
  openPricesStyle: KzpLineStyle;
  openPricesWidth: number;
  defOpenPriceColor: string;

  // Timestamps
  showTimestamps: boolean;
  timestampsHistory: KzpHistoryScope;
  timestampsInput: string;
  timestampsStyle: KzpLineStyle;
  timestampsWidth: number;
  defTimestampColor: string;

  // Global
  useCutoff: boolean;
  cutoffSession: string;
  timezoneStr: string;
  labelSize: KzpLabelSize;
  timeframeLimitMinutes: number;
}

export const DEFAULT_KZP_OPTIONS: KzpOptions = {
  visible: true,
  symbol: '',
  resolution: '5m',

  showBoxes: false,
  sessionLimit: 3,
  useKz1: true,
  kz1Color: '#2962FF',
  kz1Title: 'ASIA',
  kz1Session: '20:00 - 00:00',
  useKz2: true,
  kz2Color: '#B71C1C',
  kz2Title: 'LNDN',
  kz2Session: '02:00 - 05:00',
  useKz3: true,
  kz3Color: '#00897B',
  kz3Title: 'NYAM',
  kz3Session: '09:30 - 17:00',
  useKz4: false,
  kz4Color: '#FB8C00',
  kz4Title: 'NYL',
  kz4Session: '12:00 - 13:00',
  useKz5: false,
  kz5Color: '#AB47BC',
  kz5Title: 'NYPM',
  kz5Session: '13:30 - 16:00',
  useKz6: false,
  kz6Color: '#424242',
  kz6Title: 'RTH',
  kz6Session: '09:30 - 16:00',

  showPivots: true,
  pivotStyle: 'solid',
  pivotLineWidth: 1,
  showMidpoints: false,
  midpointStyle: 'dotted',
  midpointLineWidth: 1,
  showPivotLabels: true,
  pivotLabelPosition: 'right',
  alertBrokenPivots: true,
  extendPivots: 'until_mitigated',
  fromWhichSessions: 'most_recent',

  showDataTable: false,
  dataTablePosition: 'top_right',
  dataTableSize: 'small',
  showPivotStats: true,
  showRangeLevelStats: true,
  showDwmStats: true,
  dataLookback: 20,
  rangeMeasurement: 'average',
  showRangeLevels: false,
  rangeLevelsInput: '0.25\n0.5\n1.0\n// 1.5\n// 2.0',
  rangeLevelStyle: 'dotted',
  rangeLevelWidth: 1,

  dwmHistory: 'session_limit',
  alertHlBreak: false,
  showDOpen: false,
  showDHl: false,
  showDMid: false,
  showDSep: false,
  dColor: '#2962FF',
  showWOpen: false,
  showWHl: false,
  showWMid: false,
  showWSep: false,
  wColor: '#089981',
  showMOpen: false,
  showMHl: false,
  showMMid: false,
  showMSep: false,
  mColor: '#F23645',
  htfStyle: 'dotted',
  htfWidth: 1,
  showDowLabels: false,
  dowYLoc: 'bottom',
  dowXLoc: 'midnight',
  hideWeekendLabels: true,

  showOpeningPrices: false,
  openPricesHistory: 'most_recent',
  openPricesInput: '0930, blue, NY Open\n1200, orange, Midday\n1600, #ff0000, Close\n// 0000, yellow, Midnight',
  openPricesStyle: 'dashed',
  openPricesWidth: 1,
  defOpenPriceColor: '#787B86',

  showTimestamps: false,
  timestampsHistory: 'most_recent',
  timestampsInput: '0930, green\n1200, orange\n1600, red\n// 0000, yellow',
  timestampsStyle: 'dotted',
  timestampsWidth: 1,
  defTimestampColor: '#787B86',

  useCutoff: false,
  cutoffSession: '18:00 - 18:01',
  timezoneStr: 'America/New_York',
  labelSize: 'tiny',
  timeframeLimitMinutes: 30,
};

export interface SessionInstance {
  startIdx: number;
  endIdx: number;
  startTime: number;
  endTime: number;
  high: number;
  low: number;
  open: number;
  close: number;
  highIdx: number;
  lowIdx: number;
  highTime: number;
  lowTime: number;
  isClosed: boolean;
  hiMitigated: boolean;
  hiMitigatedIdx: number;
  hiMitigatedTime: number;
  loMitigated: boolean;
  loMitigatedIdx: number;
  loMitigatedTime: number;
  midMitigated: boolean;
  midMitigatedIdx: number;
  midMitigatedTime: number;
  cutoffStopIdx: number;
  cutoffStopTime: number;
}

export interface KillzoneRuntime {
  index: number;
  title: string;
  baseColor: string;
  enabled: boolean;
  sessionStr: string;
  startMin: number;
  endMin: number;
  lastWasInside: boolean;
  sessions: SessionInstance[];
  rangeStore: number[];
  hiHits: number;
  hiTotal: number;
  loHits: number;
  loTotal: number;
}

export interface LevelMultiplier {
  multiplier: number;
  customColor: string | null;
}

export interface OpenPriceInstance {
  startIdx: number;
  endIdx: number;
  startTime: number;
  endTime: number;
  price: number;
  label: string;
  color: string;
  stopped: boolean;
}

export interface OpenPriceConfig {
  timeMin: number;
  color: string;
  label: string;
  lastDateKey: string;
  instances: OpenPriceInstance[];
}

export interface TimestampRule {
  timeMin: number;
  color: string;
  lastDateKey: string;
}

export interface TimestampInstance {
  barIdx: number;
  time: number;
  color: string;
}

export interface HtfBarRecord {
  startIdx: number;
  endIdx: number;
  startTime: number;
  endTime: number;
  periodKey: string;
  open: number;
  high: number;
  low: number;
  close: number;
  prevHigh: number;
  prevLow: number;
  prevMid: number;
  hasPrev: boolean;
  prevHiBroken: boolean;
  prevLoBroken: boolean;
}

export interface HtfStatsTracker {
  records: HtfBarRecord[];
  rangeStore: number[];
  hiHits: number;
  hiTotal: number;
  loHits: number;
  loTotal: number;
}

export interface DowLabelRecord {
  barIdx: number;
  time: number;
  dayName: string;
}

export interface KzpHistoryCoverage {
  earliestTime: number;
  latestTime: number;
  chartFirstTime: number;
  latest15mTime: number;
  latest1hTime: number;
  spanDays: number;
  barCount: number;
  hasCoarse15m: boolean;
  hasCoarse1h: boolean;
}

interface KzpHistoryLayer {
  stepSec: number;
  candles: Candle[];
  updatedAt: number;
}

export interface LocalBarTime {
  dateKey: string;
  isoWeekKey: string;
  monthKey: string;
  dayOfWeek: number;
  dayName: string;
  minuteOfDay: number;
  hhmmLabel: string;
}

const NAMED_COLORS: Record<string, string> = {
  blue: '#0000FF',
  red: '#FF0000',
  green: '#32CD32',
  lime: '#00FF00',
  teal: '#008080',
  orange: '#FFA500',
  purple: '#800080',
  fuchsia: '#FF00FF',
  maroon: '#800000',
  yellow: '#FFFF00',
  white: '#FFFFFF',
  black: '#000000',
  gray: '#808080',
  grey: '#808080',
  silver: '#C0C0C0',
  aqua: '#00FFFF',
  navy: '#000080',
  olive: '#808000',
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function parseKzpColor(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('#')) {
    const h = trimmed.slice(1);
    if (h.length === 3 && /^[0-9a-fA-F]{3}$/.test(h)) {
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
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
    return null;
  }

  if (/^rgba?\(/i.test(trimmed)) {
    return trimmed;
  }

  const mapped = NAMED_COLORS[trimmed.toLowerCase()];
  return mapped || null;
}

export function colorWithAlpha(cssColor: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  const c = (cssColor || '').trim();
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${a.toFixed(3)})`;
  }
  const hex = c.startsWith('#') ? c.slice(1) : '';
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
    }
  }
  return `rgba(41, 98, 255, ${a.toFixed(3)})`;
}

export function parseHhmmMinutes(token: string): number {
  let clean = (token || '').trim().replace(/:/g, '').replace(/\s+/g, '');
  if (clean.length === 3) clean = `0${clean}`;
  if (clean.length !== 4 || !/^\d{4}$/.test(clean)) return -1;
  const hh = parseInt(clean.slice(0, 2), 10);
  const mm = parseInt(clean.slice(2, 4), 10);
  if (hh < 0 || hh > 24 || mm < 0 || mm > 59 || (hh === 24 && mm > 0)) return -1;
  return hh * 60 + mm;
}

export function parseSessionMinutes(sessionStr: string): [number, number] {
  if (!sessionStr || typeof sessionStr !== 'string') return [-1, -1];
  const clean = sessionStr.replace(/\s+/g, '').replace(/:/g, '');
  const parts = clean.split('-');
  if (parts.length !== 2) return [-1, -1];
  return [parseHhmmMinutes(parts[0]), parseHhmmMinutes(parts[1])];
}

export function isMinuteInSession(curMin: number, startMin: number, endMin: number): boolean {
  if (startMin < 0 || endMin < 0) return false;
  const effEnd = endMin === 0 ? 1440 : endMin;
  if (startMin < effEnd) {
    return curMin >= startMin && curMin < effEnd;
  }
  return curMin >= startMin || curMin < effEnd;
}

export function parseRangeMultipliers(input: string): LevelMultiplier[] {
  const out: LevelMultiplier[] = [];
  if (!input || typeof input !== 'string') return out;
  const lines = input.split(/[\r\n;]+/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('//')) continue;
    const parts = line.split(',');
    const mult = Number(parts[0].trim());
    if (Number.isFinite(mult) && mult > 0) {
      const customColor = parts.length > 1 ? parseKzpColor(parts[1]) : null;
      out.push({ multiplier: mult, customColor });
    }
  }
  return out;
}

export function parseOpenPriceConfigs(input: string, defColor: string): OpenPriceConfig[] {
  const out: OpenPriceConfig[] = [];
  if (!input || typeof input !== 'string') return out;
  const lines = input.split(/[\r\n;]+/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('//')) continue;
    const parts = line.split(',');
    const tMin = parseHhmmMinutes(parts[0]);
    if (tMin >= 0) {
      const col = (parts.length > 1 ? parseKzpColor(parts[1]) : null) || defColor;
      const lbl = parts.length > 2 ? parts.slice(2).join(',').trim() : '';
      out.push({ timeMin: tMin, color: col, label: lbl, lastDateKey: '', instances: [] });
    }
  }
  return out;
}

export function parseTimestampConfigs(input: string, defColor: string): TimestampRule[] {
  const out: TimestampRule[] = [];
  if (!input || typeof input !== 'string') return out;
  const lines = input.split(/[\r\n;]+/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('//')) continue;
    const parts = line.split(',');
    const tMin = parseHhmmMinutes(parts[0]);
    if (tMin >= 0) {
      const col = (parts.length > 1 ? parseKzpColor(parts[1]) : null) || defColor;
      out.push({ timeMin: tMin, color: col, lastDateKey: '' });
    }
  }
  return out;
}

export function computeRangeStat(values: readonly number[], mode: KzpRangeMeasurement): number {
  const n = values.length;
  if (n === 0) return 0;
  if (mode === 'median') {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(n / 2);
    return n % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;
  if (mode === 'std_dev') {
    let sq = 0;
    for (let i = 0; i < n; i++) {
      const d = values[i] - mean;
      sq += d * d;
    }
    return Math.sqrt(sq / n);
  }
  return mean;
}

function computeIsoWeekKey(year: number, month: number, day: number): string {
  const dt = new Date(Date.UTC(year, month - 1, day));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export class LocalTimeResolver {
  private readonly _fixedOffsetSec: number | null;
  private readonly _formatter: Intl.DateTimeFormat | null;
  private readonly _bucketOffsetCache = new Map<number, number>();

  constructor(timezoneStr: string) {
    const raw = (timezoneStr || '').trim();
    if (!raw || /^(us\/eastern|eastern standard time)$/i.test(raw)) {
      this._fixedOffsetSec = null;
      this._formatter = LocalTimeResolver.buildFormatter('America/New_York');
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

    this._formatter = LocalTimeResolver.buildFormatter(raw);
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

  public getOffsetSeconds(utcSec: number): number {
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

  public resolve(utcSec: number): LocalBarTime {
    const offsetSec = this.getOffsetSeconds(utcSec);
    const localMs = (utcSec + offsetSec) * 1000;
    const d = new Date(localMs);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const hh = d.getUTCHours();
    const mm = d.getUTCMinutes();
    const dayOfWeek = d.getUTCDay();

    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const isoWeekKey = computeIsoWeekKey(year, month, day);
    const hhStr = String(hh).padStart(2, '0');
    const mmStr = String(mm).padStart(2, '0');

    return {
      dateKey,
      isoWeekKey,
      monthKey,
      dayOfWeek,
      dayName: DAY_NAMES[dayOfWeek] || '',
      minuteOfDay: hh * 60 + mm,
      hhmmLabel: `${hhStr}:${mmStr}`,
    };
  }
}

export function resolutionToMinutes(resolution: string, candles: readonly Candle[]): number {
  const tf = (resolution || '').trim();
  if (tf) {
    const lo = tf.toLowerCase();
    if (/^\d+$/.test(lo)) return Math.max(1, parseInt(lo, 10));
    const secM = /^(\d+)s$/.exec(lo);
    if (secM) return Math.max(1 / 60, parseInt(secM[1], 10) / 60);
    const minM = /^(\d+)m$/.exec(lo);
    if (minM) return Math.max(1, parseInt(minM[1], 10));
    const hrM = /^(\d+)h$/.exec(lo);
    if (hrM) return Math.max(60, parseInt(hrM[1], 10) * 60);
    if (lo.endsWith('d')) return 1440;
    if (lo.endsWith('w')) return 10080;
    if (tf === '1M' || tf === 'M' || lo.includes('mo')) return 43200;
  }

  if (candles.length >= 2) {
    let minDiff = Infinity;
    const limit = Math.min(candles.length, 25);
    for (let i = 1; i < limit; i++) {
      const diff = candles[i].time - candles[i - 1].time;
      if (diff > 0 && diff < minDiff) minDiff = diff;
    }
    if (Number.isFinite(minDiff)) {
      return minDiff / 60;
    }
  }
  return 5;
}

function getLineDashPattern(style: KzpLineStyle): number[] {
  if (style === 'dotted') return [2, 3];
  if (style === 'dashed') return [6, 4];
  return [];
}


const KZP_STORAGE_PREFIX = 'wickra:kzp_hist:v1:';
const KZP_STORAGE_INDEX_KEY = 'wickra:kzp_hist:v1:__index';
const KZP_MAX_STORED_SYMBOLS = 6;
const KZP_MAX_ANALYSIS_CANDLES = 6000;
const SHARED_SYMBOL_HISTORY = new Map<string, Map<number, KzpHistoryLayer>>();
const LOADED_STORAGE_SYMBOLS = new Set<string>();

export function inferCandlesStepSeconds(candles: readonly Candle[], fallbackResolution?: string): number {
  if (candles.length >= 2) {
    let minDiff = Infinity;
    const limit = Math.min(candles.length, 64);
    for (let i = 1; i < limit; i++) {
      const diff = candles[i].time - candles[i - 1].time;
      if (diff > 0 && diff < minDiff) minDiff = diff;
    }
    if (Number.isFinite(minDiff) && minDiff > 0) {
      if (minDiff >= 82800 && minDiff <= 90000) return 86400;
      return Math.round(minDiff);
    }
  }
  const mins = resolutionToMinutes(fallbackResolution || '', candles);
  return Math.max(1, Math.round(mins * 60));
}

function mergeSortedLayerCandles(
  existing: readonly Candle[],
  incoming: readonly Candle[],
  maxBars: number
): Candle[] {
  if (incoming.length === 0) return existing.length > maxBars ? existing.slice(existing.length - maxBars) : [...existing];
  if (existing.length === 0) {
    const clean = incoming.filter((c) => c && Number.isFinite(c.time) && Number.isFinite(c.close));
    clean.sort((a, b) => a.time - b.time);
    const dedup: Candle[] = [];
    let lastT = -Infinity;
    for (let i = 0; i < clean.length; i++) {
      const c = clean[i];
      if (c.time > lastT) {
        dedup.push(c);
        lastT = c.time;
      } else if (c.time === lastT && dedup.length > 0) {
        dedup[dedup.length - 1] = c;
      }
    }
    return dedup.length > maxBars ? dedup.slice(dedup.length - maxBars) : dedup;
  }

  const byTime = new Map<number, Candle>();
  for (let i = 0; i < existing.length; i++) {
    const c = existing[i];
    if (c && Number.isFinite(c.time) && Number.isFinite(c.close)) {
      byTime.set(c.time, c);
    }
  }
  for (let i = 0; i < incoming.length; i++) {
    const c = incoming[i];
    if (c && Number.isFinite(c.time) && Number.isFinite(c.close)) {
      byTime.set(c.time, c);
    }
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

function hydrateSymbolFromStorage(symbol: string, targetMap: Map<number, KzpHistoryLayer>): void {
  if (!symbol || LOADED_STORAGE_SYMBOLS.has(symbol)) return;
  LOADED_STORAGE_SYMBOLS.add(symbol);
  const storage = getStorageSafe();
  if (!storage) return;

  try {
    const raw = storage.getItem(`${KZP_STORAGE_PREFIX}${symbol}`);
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
        if (!Array.isArray(row) || row.length < 5) continue;
        const [time, open, high, low, close, volume] = row;
        if (
          Number.isFinite(time) &&
          Number.isFinite(open) &&
          Number.isFinite(high) &&
          Number.isFinite(low) &&
          Number.isFinite(close)
        ) {
          candles.push({
            time,
            open,
            high,
            low,
            close,
            volume: Number.isFinite(volume) ? volume : 0,
          });
        }
      }
      if (candles.length > 0) {
        const existing = targetMap.get(stepSec);
        const cap = stepSec <= 900 ? 1500 : 1000;
        const merged = existing ? mergeSortedLayerCandles(existing.candles, candles, cap) : mergeSortedLayerCandles([], candles, cap);
        targetMap.set(stepSec, { stepSec, candles: merged, updatedAt: now });
      }
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
}

function persistSymbolToStorage(symbol: string, layerMap: Map<number, KzpHistoryLayer>): void {
  if (!symbol) return;
  const storage = getStorageSafe();
  if (!storage) return;

  try {
    const payload: Array<{ stepSec: number; rows: number[][] }> = [];
    for (const layer of layerMap.values()) {
      if (layer.candles.length === 0) continue;
      const keepMax = layer.stepSec <= 300 ? 600 : 1000;
      const slice = layer.candles.length > keepMax ? layer.candles.slice(layer.candles.length - keepMax) : layer.candles;
      const rows = slice.map((c) => [c.time, c.open, c.high, c.low, c.close]);
      payload.push({ stepSec: layer.stepSec, rows });
    }
    if (payload.length === 0) return;

    let idxList: string[] = [];
    try {
      const rawIdx = storage.getItem(KZP_STORAGE_INDEX_KEY);
      if (rawIdx) {
        const parsed = JSON.parse(rawIdx);
        if (Array.isArray(parsed)) idxList = parsed.filter((s): s is string => typeof s === 'string');
      }
    } catch {}

    idxList = idxList.filter((s) => s !== symbol);
    idxList.push(symbol);
    while (idxList.length > KZP_MAX_STORED_SYMBOLS) {
      const oldestSym = idxList.shift();
      if (oldestSym) {
        try {
          storage.removeItem(`${KZP_STORAGE_PREFIX}${oldestSym}`);
        } catch {}
      }
    }
    storage.setItem(KZP_STORAGE_INDEX_KEY, JSON.stringify(idxList));
    storage.setItem(`${KZP_STORAGE_PREFIX}${symbol}`, JSON.stringify(payload));
  } catch {
    // Ignore quota errors cleanly
  }
}

function getSharedSymbolLayerMap(symbol: string): Map<number, KzpHistoryLayer> {
  let map = SHARED_SYMBOL_HISTORY.get(symbol);
  if (!map) {
    map = new Map<number, KzpHistoryLayer>();
    SHARED_SYMBOL_HISTORY.set(symbol, map);
  }
  hydrateSymbolFromStorage(symbol, map);
  return map;
}

function recordCandlesIntoLayerMap(
  layerMap: Map<number, KzpHistoryLayer>,
  candles: readonly Candle[],
  stepSec: number,
  maxBars = 2500
): boolean {
  if (!candles || candles.length === 0) return false;
  const cleanStep = Math.max(1, Math.round(stepSec));
  const existing = layerMap.get(cleanStep);
  const merged = mergeSortedLayerCandles(existing ? existing.candles : [], candles, maxBars);
  if (merged.length === 0) return false;
  const changed =
    !existing ||
    existing.candles.length !== merged.length ||
    existing.candles[0]?.time !== merged[0]?.time ||
    existing.candles[existing.candles.length - 1]?.time !== merged[merged.length - 1]?.time ||
    existing.candles[existing.candles.length - 1]?.close !== merged[merged.length - 1]?.close;
  layerMap.set(cleanStep, {
    stepSec: cleanStep,
    candles: merged,
    updatedAt: Date.now(),
  });
  return changed;
}

export function ingestKzpSymbolHistory(symbol: string, candles: readonly Candle[], resolutionHint?: string): void {
  const sym = (symbol || '').trim();
  if (!sym || !candles || candles.length === 0) return;
  const layerMap = getSharedSymbolLayerMap(sym);
  const stepSec = inferCandlesStepSeconds(candles, resolutionHint);
  const maxBars = stepSec <= 300 ? 5000 : 2500;
  if (recordCandlesIntoLayerMap(layerMap, candles, stepSec, maxBars)) {
    persistSymbolToStorage(sym, layerMap);
  }
}

export function clearKzpHistoryCache(symbol?: string): void {
  const storage = getStorageSafe();
  if (symbol) {
    const sym = symbol.trim();
    SHARED_SYMBOL_HISTORY.delete(sym);
    LOADED_STORAGE_SYMBOLS.delete(sym);
    if (storage) {
      try {
        storage.removeItem(`${KZP_STORAGE_PREFIX}${sym}`);
      } catch {}
    }
    return;
  }
  SHARED_SYMBOL_HISTORY.clear();
  LOADED_STORAGE_SYMBOLS.clear();
  if (storage) {
    try {
      const rawIdx = storage.getItem(KZP_STORAGE_INDEX_KEY);
      if (rawIdx) {
        const parsed = JSON.parse(rawIdx);
        if (Array.isArray(parsed)) {
          for (const sym of parsed) {
            if (typeof sym === 'string') storage.removeItem(`${KZP_STORAGE_PREFIX}${sym}`);
          }
        }
      }
      storage.removeItem(KZP_STORAGE_INDEX_KEY);
    } catch {}
  }
}

function buildMergedAnalysisCandles(
  chartCandles: readonly Candle[],
  chartStepSec: number,
  layerMap: ReadonlyMap<number, KzpHistoryLayer>
): Candle[] {
  if (layerMap.size === 0) {
    return [...chartCandles];
  }

  const covered: Array<[number, number]> = [];
  const collected: Candle[] = [];
  const seenTimes = new Set<number>();

  const isBucketCovered = (bStart: number, bEnd: number): boolean => {
    for (let i = 0; i < covered.length; i++) {
      const [s, e] = covered[i];
      if (bStart >= s && bEnd <= e) return true;
      if (bStart >= s && bStart < e && bEnd > e && bEnd - e < (bEnd - bStart) * 0.5) {
        return true;
      }
    }
    return false;
  };

  if (chartCandles.length > 0) {
    for (let i = 0; i < chartCandles.length; i++) {
      const c = chartCandles[i];
      if (!c || !Number.isFinite(c.time)) continue;
      if (!seenTimes.has(c.time)) {
        seenTimes.add(c.time);
        collected.push(c);
      }
    }
    covered.push([chartCandles[0].time, chartCandles[chartCandles.length - 1].time + chartStepSec]);
  }

  const isIntradayChart = chartStepSec < 43200;
  const sortedLayers = Array.from(layerMap.values()).sort((a, b) => a.stepSec - b.stepSec);

  for (let l = 0; l < sortedLayers.length; l++) {
    const layer = sortedLayers[l];
    if (layer.candles.length === 0) continue;
    if (isIntradayChart && layer.stepSec >= 43200) continue;

    let addedMin = Infinity;
    let addedMaxEnd = -Infinity;
    for (let i = 0; i < layer.candles.length; i++) {
      const b = layer.candles[i];
      const bStart = b.time;
      const bEnd = bStart + layer.stepSec;
      if (seenTimes.has(bStart) || isBucketCovered(bStart, bEnd)) continue;
      seenTimes.add(bStart);
      collected.push(b);
      if (bStart < addedMin) addedMin = bStart;
      if (bEnd > addedMaxEnd) addedMaxEnd = bEnd;
    }

    const layerMin = layer.candles[0].time;
    const layerMaxEnd = layer.candles[layer.candles.length - 1].time + layer.stepSec;
    covered.push([Math.min(layerMin, addedMin), Math.max(layerMaxEnd, addedMaxEnd)]);
  }

  collected.sort((a, b) => a.time - b.time);
  if (collected.length > KZP_MAX_ANALYSIS_CANDLES) {
    return collected.slice(collected.length - KZP_MAX_ANALYSIS_CANDLES);
  }
  return collected;
}

class KzpBoxesRenderer implements IPrimitivePaneRenderer {
  private readonly owner: KzpPrimitive;
  constructor(owner: KzpPrimitive) {
    this.owner = owner;
  }
  draw(target: CanvasRenderingTarget2D): void {
    this.owner.renderBoxes(target);
  }
}

class KzpBoxesView implements IPrimitivePaneView {
  private readonly _renderer: KzpBoxesRenderer;
  constructor(owner: KzpPrimitive) {
    this._renderer = new KzpBoxesRenderer(owner);
  }
  zOrder(): PrimitivePaneViewZOrder {
    return 'bottom';
  }
  renderer(): IPrimitivePaneRenderer {
    return this._renderer;
  }
}

class KzpOverlayRenderer implements IPrimitivePaneRenderer {
  private readonly owner: KzpPrimitive;
  constructor(owner: KzpPrimitive) {
    this.owner = owner;
  }
  draw(target: CanvasRenderingTarget2D): void {
    this.owner.renderOverlay(target);
  }
}

class KzpOverlayView implements IPrimitivePaneView {
  private readonly _renderer: KzpOverlayRenderer;
  constructor(owner: KzpPrimitive) {
    this._renderer = new KzpOverlayRenderer(owner);
  }
  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }
  renderer(): IPrimitivePaneRenderer {
    return this._renderer;
  }
}

export class KzpPrimitive implements ISeriesPrimitive<Time> {
  private _options: KzpOptions;
  private _attachedParam: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _series: ISeriesApi<SeriesType, Time> | null = null;
  private _chart: IChartApiBase<Time> | null = null;

  private readonly _boxesView: KzpBoxesView;
  private readonly _overlayView: KzpOverlayView;

  private _chartCandles: Candle[] = [];
  private _candles: Candle[] = [];
  private _localLayersBySymbol: Map<string, Map<number, KzpHistoryLayer>> = new Map();
  private _lastPersistAt = 0;
  private _tzResolver: LocalTimeResolver;
  private _kzConfigs: KillzoneRuntime[] = [];
  private _parsedLevelMults: LevelMultiplier[] = [];
  private _parsedOpenConfigs: OpenPriceConfig[] = [];
  private _parsedTimestampRules: TimestampRule[] = [];
  private _activeTimestamps: TimestampInstance[] = [];

  private _dailyTracker: HtfStatsTracker = { records: [], rangeStore: [], hiHits: 0, hiTotal: 0, loHits: 0, loTotal: 0 };
  private _weeklyTracker: HtfStatsTracker = { records: [], rangeStore: [], hiHits: 0, hiTotal: 0, loHits: 0, loTotal: 0 };
  private _monthlyTracker: HtfStatsTracker = { records: [], rangeStore: [], hiHits: 0, hiTotal: 0, loHits: 0, loTotal: 0 };
  private _dowLabels: DowLabelRecord[] = [];
  private _cutoffStartMin = -1;
  private _cutoffEndMin = -1;
  private _barXCache: Float64Array = new Float64Array(0);

  constructor(options?: Partial<KzpOptions>) {
    this._options = { ...DEFAULT_KZP_OPTIONS, ...options };
    this._tzResolver = new LocalTimeResolver(this._options.timezoneStr);
    this._boxesView = new KzpBoxesView(this);
    this._overlayView = new KzpOverlayView(this);
    this.parseConfigurations();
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
    return [this._boxesView, this._overlayView];
  }

  public getOptions(): Readonly<KzpOptions> {
    return this._options;
  }

  public getKillzones(): readonly KillzoneRuntime[] {
    return this._kzConfigs;
  }

  public getHtfRecords(): {
    daily: readonly HtfBarRecord[];
    weekly: readonly HtfBarRecord[];
    monthly: readonly HtfBarRecord[];
  } {
    return {
      daily: this._dailyTracker.records,
      weekly: this._weeklyTracker.records,
      monthly: this._monthlyTracker.records,
    };
  }

  public getOpenPriceConfigs(): readonly OpenPriceConfig[] {
    return this._parsedOpenConfigs;
  }

  public getActiveTimestamps(): readonly TimestampInstance[] {
    return this._activeTimestamps;
  }

  public getDowLabels(): readonly DowLabelRecord[] {
    return this._dowLabels;
  }

  private getActiveLayerMap(): Map<number, KzpHistoryLayer> {
    const sym = (this._options.symbol || '').trim();
    if (sym) {
      return getSharedSymbolLayerMap(sym);
    }
    let local = this._localLayersBySymbol.get('__LOCAL__');
    if (!local) {
      local = new Map<number, KzpHistoryLayer>();
      this._localLayersBySymbol.set('__LOCAL__', local);
    }
    return local;
  }

  private rebuildAnalysisCandles(chartStepSec?: number): void {
    const step = chartStepSec ?? inferCandlesStepSeconds(this._chartCandles, this._options.resolution);
    const layerMap = this.getActiveLayerMap();
    this._candles = buildMergedAnalysisCandles(this._chartCandles, step, layerMap);
  }

  public refreshMergedHistory(): void {
    this.rebuildAnalysisCandles();
    this.recalculate();
    this.requestUpdate();
  }

  public mergeSupplementaryCandles(candles: readonly Candle[], resolutionHint?: string): void {
    if (!candles || candles.length === 0) return;
    const stepSec = inferCandlesStepSeconds(candles, resolutionHint);
    const layerMap = this.getActiveLayerMap();
    const maxBars = stepSec <= 300 ? 5000 : 2500;
    const changed = recordCandlesIntoLayerMap(layerMap, candles, stepSec, maxBars);
    const sym = (this._options.symbol || '').trim();
    if (changed && sym) {
      persistSymbolToStorage(sym, layerMap);
    }
    this.rebuildAnalysisCandles();
    this.recalculate();
    this.requestUpdate();
  }

  public getHistoryCoverage(): KzpHistoryCoverage {
    const candles = this._candles;
    const layerMap = this.getActiveLayerMap();
    const earliestTime = candles.length > 0 ? candles[0].time : 0;
    const latestTime = candles.length > 0 ? candles[candles.length - 1].time : 0;
    const chartFirstTime = this._chartCandles.length > 0 ? this._chartCandles[0].time : 0;
    const spanDays = earliestTime > 0 && latestTime > earliestTime ? (latestTime - earliestTime) / 86400 : 0;
    const l15 = layerMap.get(900);
    const l1h = layerMap.get(3600);
    const latest15mTime = l15 && l15.candles.length > 0 ? l15.candles[l15.candles.length - 1].time : 0;
    const latest1hTime = l1h && l1h.candles.length > 0 ? l1h.candles[l1h.candles.length - 1].time : 0;
    return {
      earliestTime,
      latestTime,
      chartFirstTime,
      latest15mTime,
      latest1hTime,
      spanDays,
      barCount: candles.length,
      hasCoarse15m: Boolean(l15 && l15.candles.length >= 250),
      hasCoarse1h: Boolean(l1h && l1h.candles.length >= 250),
    };
  }

  public setData(candles: readonly Candle[]): void {
    this._chartCandles = candles ? [...candles] : [];
    if (this._chartCandles.length > 0) {
      const stepSec = inferCandlesStepSeconds(this._chartCandles, this._options.resolution);
      const layerMap = this.getActiveLayerMap();
      const changed = recordCandlesIntoLayerMap(layerMap, this._chartCandles, stepSec, 5000);
      const sym = (this._options.symbol || '').trim();
      if (changed && sym) {
        persistSymbolToStorage(sym, layerMap);
        this._lastPersistAt = Date.now();
      }
      this.rebuildAnalysisCandles(stepSec);
    } else {
      this._candles = [];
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

    const stepSec = inferCandlesStepSeconds(this._chartCandles, this._options.resolution);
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
      recordCandlesIntoLayerMap(layerMap, [candle], stepSec, 5000);
    }

    const alen = this._candles.length;
    if (alen > 0 && this._candles[alen - 1].time === candle.time) {
      this._candles[alen - 1] = candle;
    } else if (alen === 0 || candle.time > this._candles[alen - 1].time) {
      this._candles.push(candle);
      if (this._candles.length > KZP_MAX_ANALYSIS_CANDLES) {
        this._candles.splice(0, this._candles.length - KZP_MAX_ANALYSIS_CANDLES);
      }
    }

    const sym = (this._options.symbol || '').trim();
    if (sym && Date.now() - this._lastPersistAt > 30000) {
      persistSymbolToStorage(sym, layerMap);
      this._lastPersistAt = Date.now();
    }

    this.recalculate();
    this.requestUpdate();
  }

  public updateOptions(nextOpts: Partial<KzpOptions>): void {
    const prev = this._options;
    const merged: KzpOptions = {
      ...prev,
      ...nextOpts,
      sessionLimit: Math.max(1, Math.min(50, Math.round(Number(nextOpts.sessionLimit ?? prev.sessionLimit) || 3))),
      pivotLineWidth: Math.max(1, Math.min(5, Math.round(Number(nextOpts.pivotLineWidth ?? prev.pivotLineWidth) || 1))),
      midpointLineWidth: Math.max(1, Math.min(5, Math.round(Number(nextOpts.midpointLineWidth ?? prev.midpointLineWidth) || 1))),
      dataLookback: Math.max(1, Math.min(200, Math.round(Number(nextOpts.dataLookback ?? prev.dataLookback) || 20))),
      rangeLevelWidth: Math.max(1, Math.min(5, Math.round(Number(nextOpts.rangeLevelWidth ?? prev.rangeLevelWidth) || 1))),
      htfWidth: Math.max(1, Math.min(5, Math.round(Number(nextOpts.htfWidth ?? prev.htfWidth) || 1))),
      openPricesWidth: Math.max(1, Math.min(5, Math.round(Number(nextOpts.openPricesWidth ?? prev.openPricesWidth) || 1))),
      timestampsWidth: Math.max(1, Math.min(5, Math.round(Number(nextOpts.timestampsWidth ?? prev.timestampsWidth) || 1))),
      timeframeLimitMinutes: Math.max(
        1,
        Math.min(1440, Math.round(Number(nextOpts.timeframeLimitMinutes ?? prev.timeframeLimitMinutes) || 30))
      ),
    };

    const tzChanged = prev.timezoneStr !== merged.timezoneStr;
    const symChanged = (prev.symbol || '').trim() !== (merged.symbol || '').trim();
    this._options = merged;
    if (tzChanged) {
      this._tzResolver = new LocalTimeResolver(merged.timezoneStr);
    }

    if (symChanged) {
      this._chartCandles = [];
      this.rebuildAnalysisCandles();
    }

    this.parseConfigurations();
    this.recalculate();
    this.requestUpdate();
  }

  private requestUpdate(): void {
    try {
      this._attachedParam?.requestUpdate();
    } catch {}
  }

  private createKzConfig(index: number, title: string, color: string, enabled: boolean, sessionStr: string): KillzoneRuntime {
    const [startMin, endMin] = parseSessionMinutes(sessionStr);
    return {
      index,
      title: title || `KZ${index}`,
      baseColor: parseKzpColor(color) || color || '#2962FF',
      enabled,
      sessionStr,
      startMin,
      endMin,
      lastWasInside: false,
      sessions: [],
      rangeStore: [],
      hiHits: 0,
      hiTotal: 0,
      loHits: 0,
      loTotal: 0,
    };
  }

  private parseConfigurations(): void {
    const o = this._options;
    this._kzConfigs = [
      this.createKzConfig(1, o.kz1Title, o.kz1Color, o.useKz1, o.kz1Session),
      this.createKzConfig(2, o.kz2Title, o.kz2Color, o.useKz2, o.kz2Session),
      this.createKzConfig(3, o.kz3Title, o.kz3Color, o.useKz3, o.kz3Session),
      this.createKzConfig(4, o.kz4Title, o.kz4Color, o.useKz4, o.kz4Session),
      this.createKzConfig(5, o.kz5Title, o.kz5Color, o.useKz5, o.kz5Session),
      this.createKzConfig(6, o.kz6Title, o.kz6Color, o.useKz6, o.kz6Session),
    ];
    const [cStart, cEnd] = parseSessionMinutes(o.cutoffSession);
    this._cutoffStartMin = cStart;
    this._cutoffEndMin = cEnd;
    this._parsedLevelMults = parseRangeMultipliers(o.rangeLevelsInput);
    this._parsedOpenConfigs = parseOpenPriceConfigs(o.openPricesInput, o.defOpenPriceColor);
    this._parsedTimestampRules = parseTimestampConfigs(o.timestampsInput, o.defTimestampColor);
  }

  private recalculate(): void {
    const o = this._options;
    const candles = this._candles;

    for (let i = 0; i < this._kzConfigs.length; i++) {
      const kz = this._kzConfigs[i];
      kz.sessions.length = 0;
      kz.rangeStore.length = 0;
      kz.lastWasInside = false;
      kz.hiHits = 0;
      kz.hiTotal = 0;
      kz.loHits = 0;
      kz.loTotal = 0;
    }

    for (let i = 0; i < this._parsedOpenConfigs.length; i++) {
      this._parsedOpenConfigs[i].instances.length = 0;
      this._parsedOpenConfigs[i].lastDateKey = '';
    }
    for (let i = 0; i < this._parsedTimestampRules.length; i++) {
      this._parsedTimestampRules[i].lastDateKey = '';
    }

    this._activeTimestamps.length = 0;
    this._dailyTracker = { records: [], rangeStore: [], hiHits: 0, hiTotal: 0, loHits: 0, loTotal: 0 };
    this._weeklyTracker = { records: [], rangeStore: [], hiHits: 0, hiTotal: 0, loHits: 0, loTotal: 0 };
    this._monthlyTracker = { records: [], rangeStore: [], hiHits: 0, hiTotal: 0, loHits: 0, loTotal: 0 };
    this._dowLabels.length = 0;

    if (candles.length === 0) return;

    let curDaily: HtfBarRecord | null = null;
    let curWeekly: HtfBarRecord | null = null;
    let curMonthly: HtfBarRecord | null = null;
    let lastDowDateKey = '';
    let lastDowMiddayIdx = -1;
    let lastDowMiddayTime = -1;
    let lastDowMiddayAdded = false;
    let lastDowIsWeekend = false;
    let lastDowDayName = '';

    for (let fwd = 0; fwd < candles.length; fwd++) {
      const bar = candles[fwd];
      if (!bar) continue;

      const local = this._tzResolver.resolve(bar.time);
      const curMin = local.minuteOfDay;
      const isCutoff =
        o.useCutoff &&
        this._cutoffStartMin >= 0 &&
        this._cutoffEndMin >= 0 &&
        isMinuteInSession(curMin, this._cutoffStartMin, this._cutoffEndMin);

      // 1. Killzone Processing
      for (let k = 0; k < this._kzConfigs.length; k++) {
        const kz = this._kzConfigs[k];
        if (!kz.enabled || kz.startMin < 0 || kz.endMin < 0) continue;

        const isInside = isMinuteInSession(curMin, kz.startMin, kz.endMin);
        const isStart = isInside && !kz.lastWasInside;
        const isEnd = !isInside && kz.lastWasInside;

        if (isStart) {
          kz.sessions.push({
            startIdx: fwd,
            endIdx: fwd,
            startTime: bar.time,
            endTime: bar.time,
            high: bar.high,
            low: bar.low,
            open: bar.open,
            close: bar.close,
            highIdx: fwd,
            lowIdx: fwd,
            highTime: bar.time,
            lowTime: bar.time,
            isClosed: false,
            hiMitigated: false,
            hiMitigatedIdx: -1,
            hiMitigatedTime: -1,
            loMitigated: false,
            loMitigatedIdx: -1,
            loMitigatedTime: -1,
            midMitigated: false,
            midMitigatedIdx: -1,
            midMitigatedTime: -1,
            cutoffStopIdx: -1,
            cutoffStopTime: -1,
          });
          kz.hiTotal++;
          kz.loTotal++;
        } else if (isInside && kz.sessions.length > 0) {
          const s = kz.sessions[kz.sessions.length - 1];
          s.endIdx = fwd;
          s.endTime = bar.time;
          s.close = bar.close;
          if (bar.high > s.high) {
            s.high = bar.high;
            s.highIdx = fwd;
            s.highTime = bar.time;
          }
          if (bar.low < s.low) {
            s.low = bar.low;
            s.lowIdx = fwd;
            s.lowTime = bar.time;
          }
        }

        if (isEnd && kz.sessions.length > 0) {
          const s = kz.sessions[kz.sessions.length - 1];
          s.isClosed = true;
          kz.rangeStore.push(Math.max(0, s.high - s.low));
          if (kz.rangeStore.length > o.dataLookback) {
            kz.rangeStore.shift();
          }
        }

        // Check mitigations on closed sessions
        for (let sIdx = 0; sIdx < kz.sessions.length; sIdx++) {
          const s = kz.sessions[sIdx];
          if (!s.isClosed) continue;
          if (s.hiMitigated && s.loMitigated && s.midMitigated && (!o.useCutoff || s.cutoffStopIdx >= 0)) {
            continue;
          }

          if (isCutoff && s.cutoffStopIdx < 0) {
            s.cutoffStopIdx = fwd;
            s.cutoffStopTime = bar.time;
          }

          if (!s.hiMitigated && bar.high > s.high) {
            s.hiMitigated = true;
            s.hiMitigatedIdx = fwd;
            s.hiMitigatedTime = bar.time;
            kz.hiHits++;
          }

          if (!s.loMitigated && bar.low < s.low) {
            s.loMitigated = true;
            s.loMitigatedIdx = fwd;
            s.loMitigatedTime = bar.time;
            kz.loHits++;
          }

          if (!s.midMitigated) {
            const mid = (s.high + s.low) * 0.5;
            if (bar.low <= mid && bar.high >= mid) {
              s.midMitigated = true;
              s.midMitigatedIdx = fwd;
              s.midMitigatedTime = bar.time;
            }
          }
        }

        kz.lastWasInside = isInside;
      }

      // 2. DWM Tracking (Daily / Weekly / Monthly)
      if (!curDaily || local.dateKey !== curDaily.periodKey) {
        if (curDaily) {
          this._dailyTracker.rangeStore.push(Math.max(0, curDaily.high - curDaily.low));
          if (this._dailyTracker.rangeStore.length > o.dataLookback) {
            this._dailyTracker.rangeStore.shift();
          }
        }
        const newD: HtfBarRecord = {
          startIdx: fwd,
          endIdx: fwd,
          startTime: bar.time,
          endTime: bar.time,
          periodKey: local.dateKey,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          prevHigh: curDaily ? curDaily.high : 0,
          prevLow: curDaily ? curDaily.low : 0,
          prevMid: curDaily ? (curDaily.high + curDaily.low) * 0.5 : 0,
          hasPrev: curDaily !== null,
          prevHiBroken: false,
          prevLoBroken: false,
        };
        if (newD.hasPrev) {
          this._dailyTracker.hiTotal++;
          this._dailyTracker.loTotal++;
        }
        this._dailyTracker.records.push(newD);
        curDaily = newD;

        if (o.showDowLabels) {
          if (o.dowXLoc === 'midday' && lastDowDateKey && !lastDowMiddayAdded && lastDowMiddayIdx >= 0) {
            if (!o.hideWeekendLabels || !lastDowIsWeekend) {
              this._dowLabels.push({ barIdx: lastDowMiddayIdx, time: lastDowMiddayTime, dayName: lastDowDayName });
            }
          }
          const isWeekend = local.dayOfWeek === 0 || local.dayOfWeek === 6;
          lastDowDateKey = local.dateKey;
          lastDowIsWeekend = isWeekend;
          lastDowDayName = local.dayName;
          lastDowMiddayIdx = fwd;
          lastDowMiddayTime = bar.time;
          lastDowMiddayAdded = false;

          if (o.dowXLoc === 'midnight') {
            if (!o.hideWeekendLabels || !isWeekend) {
              this._dowLabels.push({ barIdx: fwd, time: bar.time, dayName: local.dayName });
            }
            lastDowMiddayAdded = true;
          }
        }
      } else {
        curDaily.endIdx = fwd;
        curDaily.endTime = bar.time;
        curDaily.close = bar.close;
        if (bar.high > curDaily.high) curDaily.high = bar.high;
        if (bar.low < curDaily.low) curDaily.low = bar.low;
      }

      if (curDaily.hasPrev) {
        if (!curDaily.prevHiBroken && bar.high > curDaily.prevHigh) {
          curDaily.prevHiBroken = true;
          this._dailyTracker.hiHits++;
        }
        if (!curDaily.prevLoBroken && bar.low < curDaily.prevLow) {
          curDaily.prevLoBroken = true;
          this._dailyTracker.loHits++;
        }
      }

      if (o.showDowLabels && o.dowXLoc === 'midday' && !lastDowMiddayAdded && local.dateKey === lastDowDateKey) {
        lastDowMiddayIdx = fwd;
        lastDowMiddayTime = bar.time;
        if (curMin >= 720) {
          if (!o.hideWeekendLabels || !lastDowIsWeekend) {
            this._dowLabels.push({ barIdx: fwd, time: bar.time, dayName: lastDowDayName });
          }
          lastDowMiddayAdded = true;
        }
      }

      // Weekly
      if (!curWeekly || local.isoWeekKey !== curWeekly.periodKey) {
        if (curWeekly) {
          this._weeklyTracker.rangeStore.push(Math.max(0, curWeekly.high - curWeekly.low));
          if (this._weeklyTracker.rangeStore.length > o.dataLookback) {
            this._weeklyTracker.rangeStore.shift();
          }
        }
        const newW: HtfBarRecord = {
          startIdx: fwd,
          endIdx: fwd,
          startTime: bar.time,
          endTime: bar.time,
          periodKey: local.isoWeekKey,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          prevHigh: curWeekly ? curWeekly.high : 0,
          prevLow: curWeekly ? curWeekly.low : 0,
          prevMid: curWeekly ? (curWeekly.high + curWeekly.low) * 0.5 : 0,
          hasPrev: curWeekly !== null,
          prevHiBroken: false,
          prevLoBroken: false,
        };
        if (newW.hasPrev) {
          this._weeklyTracker.hiTotal++;
          this._weeklyTracker.loTotal++;
        }
        this._weeklyTracker.records.push(newW);
        curWeekly = newW;
      } else {
        curWeekly.endIdx = fwd;
        curWeekly.endTime = bar.time;
        curWeekly.close = bar.close;
        if (bar.high > curWeekly.high) curWeekly.high = bar.high;
        if (bar.low < curWeekly.low) curWeekly.low = bar.low;
      }

      if (curWeekly.hasPrev) {
        if (!curWeekly.prevHiBroken && bar.high > curWeekly.prevHigh) {
          curWeekly.prevHiBroken = true;
          this._weeklyTracker.hiHits++;
        }
        if (!curWeekly.prevLoBroken && bar.low < curWeekly.prevLow) {
          curWeekly.prevLoBroken = true;
          this._weeklyTracker.loHits++;
        }
      }

      // Monthly
      if (!curMonthly || local.monthKey !== curMonthly.periodKey) {
        if (curMonthly) {
          this._monthlyTracker.rangeStore.push(Math.max(0, curMonthly.high - curMonthly.low));
          if (this._monthlyTracker.rangeStore.length > o.dataLookback) {
            this._monthlyTracker.rangeStore.shift();
          }
        }
        const newM: HtfBarRecord = {
          startIdx: fwd,
          endIdx: fwd,
          startTime: bar.time,
          endTime: bar.time,
          periodKey: local.monthKey,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          prevHigh: curMonthly ? curMonthly.high : 0,
          prevLow: curMonthly ? curMonthly.low : 0,
          prevMid: curMonthly ? (curMonthly.high + curMonthly.low) * 0.5 : 0,
          hasPrev: curMonthly !== null,
          prevHiBroken: false,
          prevLoBroken: false,
        };
        if (newM.hasPrev) {
          this._monthlyTracker.hiTotal++;
          this._monthlyTracker.loTotal++;
        }
        this._monthlyTracker.records.push(newM);
        curMonthly = newM;
      } else {
        curMonthly.endIdx = fwd;
        curMonthly.endTime = bar.time;
        curMonthly.close = bar.close;
        if (bar.high > curMonthly.high) curMonthly.high = bar.high;
        if (bar.low < curMonthly.low) curMonthly.low = bar.low;
      }

      if (curMonthly.hasPrev) {
        if (!curMonthly.prevHiBroken && bar.high > curMonthly.prevHigh) {
          curMonthly.prevHiBroken = true;
          this._monthlyTracker.hiHits++;
        }
        if (!curMonthly.prevLoBroken && bar.low < curMonthly.prevLow) {
          curMonthly.prevLoBroken = true;
          this._monthlyTracker.loHits++;
        }
      }

      // 3. Opening Prices
      if (o.showOpeningPrices) {
        for (let p = 0; p < this._parsedOpenConfigs.length; p++) {
          const op = this._parsedOpenConfigs[p];
          if (curMin === op.timeMin && local.dateKey !== op.lastDateKey) {
            op.lastDateKey = local.dateKey;
            op.instances.push({
              startIdx: fwd,
              endIdx: fwd,
              startTime: bar.time,
              endTime: bar.time,
              price: bar.open,
              label: op.label || `${local.hhmmLabel} Open`,
              color: op.color,
              stopped: false,
            });
          } else if (op.instances.length > 0) {
            const lastInst = op.instances[op.instances.length - 1];
            if (!lastInst.stopped) {
              lastInst.endIdx = fwd;
              lastInst.endTime = bar.time;
              if (isCutoff) {
                lastInst.stopped = true;
              }
            }
          }
        }
      }

      // 4. Timestamps
      if (o.showTimestamps) {
        for (let t = 0; t < this._parsedTimestampRules.length; t++) {
          const ts = this._parsedTimestampRules[t];
          if (curMin === ts.timeMin && local.dateKey !== ts.lastDateKey) {
            ts.lastDateKey = local.dateKey;
            this._activeTimestamps.push({
              barIdx: fwd,
              time: bar.time,
              color: ts.color,
            });
          }
        }
      }
    }

    if (o.showDowLabels && o.dowXLoc === 'midday' && lastDowDateKey && !lastDowMiddayAdded && lastDowMiddayIdx >= 0) {
      if (!o.hideWeekendLabels || !lastDowIsWeekend) {
        this._dowLabels.push({ barIdx: lastDowMiddayIdx, time: lastDowMiddayTime, dayName: lastDowDayName });
      }
    }
  }

  private isWithinTimeframeLimit(): boolean {
    const mins = resolutionToMinutes(this._options.resolution, this._chartCandles.length > 0 ? this._chartCandles : this._candles);
    return mins <= this._options.timeframeLimitMinutes;
  }

  private createCoordinateHelper(width: number): {
    resolveTimeX: (timeSec: number) => number;
    barSpacing: number;
    firstChartTime: number;
    lastChartTime: number;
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
    const chartStepSec = inferCandlesStepSeconds(chartCandles, this._options.resolution);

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

    return { resolveTimeX, barSpacing, firstChartTime, lastChartTime };
  }

  private resolveLabelFontPx(): number {
    switch (this._options.labelSize) {
      case 'small':
        return 11.5;
      case 'normal':
        return 13.5;
      case 'large':
        return 15.5;
      default:
        return 10;
    }
  }

  public renderBoxes(target: CanvasRenderingTarget2D): void {
    const series = this._series;
    if (!this._options.visible || !this._options.showBoxes || !series || this._chartCandles.length === 0 || this._candles.length === 0) {
      return;
    }
    if (!this.isWithinTimeframeLimit()) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      const coordHelper = this.createCoordinateHelper(width);
      if (!coordHelper) return;
      const { resolveTimeX, barSpacing, firstChartTime } = coordHelper;
      const halfBar = barSpacing * 0.5;

      ctx.save();
      for (let k = 0; k < this._kzConfigs.length; k++) {
        const kz = this._kzConfigs[k];
        if (!kz.enabled || kz.sessions.length === 0) continue;

        const maxSessions = Math.min(this._options.sessionLimit, kz.sessions.length);
        const startIndex = kz.sessions.length - maxSessions;
        const fillCol = colorWithAlpha(kz.baseColor, 35 / 255);
        const strokeCol = colorWithAlpha(kz.baseColor, 90 / 255);

        ctx.fillStyle = fillCol;
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 1;

        for (let sIdx = startIndex; sIdx < kz.sessions.length; sIdx++) {
          const s = kz.sessions[sIdx];
          if (s.endTime < firstChartTime) continue;
          const bx1 = resolveTimeX(s.startTime);
          const bx2 = resolveTimeX(s.endTime);
          const by1 = series.priceToCoordinate(s.high);
          const by2 = series.priceToCoordinate(s.low);
          if (by1 === null || by2 === null || !Number.isFinite(by1) || !Number.isFinite(by2)) continue;

          const left = Math.min(bx1, bx2) - halfBar;
          const right = Math.max(bx1, bx2) + halfBar;
          const top = Math.min(by1, by2);
          const bottom = Math.max(by1, by2);
          const rw = Math.max(2, right - left);
          const rh = Math.max(2, bottom - top);

          if (left + rw < -20 || left > width + 20 || top + rh < -20 || top > height + 20) continue;

          ctx.fillRect(left, top, rw, rh);
          ctx.strokeRect(left + 0.5, top + 0.5, Math.max(1, rw - 1), Math.max(1, rh - 1));
        }
      }
      ctx.restore();
    });
  }

  public renderOverlay(target: CanvasRenderingTarget2D): void {
    const series = this._series;
    if (!this._options.visible || !series || this._chartCandles.length === 0 || this._candles.length === 0) return;
    if (!this.isWithinTimeframeLimit()) return;

    const o = this._options;
    const latestTime = this._candles[this._candles.length - 1].time;
    const labelPx = this.resolveLabelFontPx();

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;
      if (width <= 0 || height <= 0) return;

      const coordHelper = this.createCoordinateHelper(width);
      if (!coordHelper) return;
      const { resolveTimeX, barSpacing, firstChartTime } = coordHelper;

      const drawSeg = (x1: number, y1: number, x2: number, y2: number, color: string, lineWidth: number, dash: number[]) => {
        if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
        const lo = Math.min(x1, x2);
        const hi = Math.max(x1, x2);
        if (hi < -20 || lo > width + 20) return;
        const cx1 = Math.max(-32, lo);
        const cx2 = Math.min(width + 32, hi);
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash(dash);
        ctx.beginPath();
        if (typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function') {
          ctx.moveTo(cx1, Math.round(y1) + 0.5);
          ctx.lineTo(cx2, Math.round(y2) + 0.5);
          ctx.stroke();
        }
      };

      const drawVert = (x: number, color: string, lineWidth: number, dash: number[]) => {
        if (!Number.isFinite(x) || x < -10 || x > width + 10) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash(dash);
        ctx.beginPath();
        if (typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function') {
          const vx = Math.round(x) + 0.5;
          ctx.moveTo(vx, 0);
          ctx.lineTo(vx, height);
          ctx.stroke();
        }
      };

      ctx.save();
      ctx.font = `${labelPx}px "Segoe UI", Arial, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      const pivotDash = getLineDashPattern(o.pivotStyle);
      const midDash = getLineDashPattern(o.midpointStyle);
      const rangeDash = getLineDashPattern(o.rangeLevelStyle);
      const htfDash = getLineDashPattern(o.htfStyle);
      const openDash = getLineDashPattern(o.openPricesStyle);
      const tsDash = getLineDashPattern(o.timestampsStyle);

      // 1. Killzone Pivots, Midpoints & Range Levels
      for (let k = 0; k < this._kzConfigs.length; k++) {
        const kz = this._kzConfigs[k];
        if (!kz.enabled || kz.sessions.length === 0) continue;

        const maxSessions = Math.min(o.sessionLimit, kz.sessions.length);
        const startIndex = kz.sessions.length - maxSessions;

        for (let sIdx = startIndex; sIdx < kz.sessions.length; sIdx++) {
          const s = kz.sessions[sIdx];
          const isMostRecent = sIdx === kz.sessions.length - 1;

          if (o.showPivots) {
            const canExtend = o.fromWhichSessions === 'all' || isMostRecent;

            // High Pivot
            let hiEndTime = s.endTime;
            if (canExtend) {
              if (o.extendPivots === 'until_mitigated') {
                hiEndTime = s.hiMitigated ? s.hiMitigatedTime : s.cutoffStopTime >= 0 ? s.cutoffStopTime : latestTime;
              } else {
                hiEndTime = s.cutoffStopTime >= 0 ? s.cutoffStopTime : latestTime;
              }
            }

            if (hiEndTime >= firstChartTime) {
              const hy = series.priceToCoordinate(s.high);
              if (hy !== null && Number.isFinite(hy) && hy >= -20 && hy <= height + 20) {
                const px1 = resolveTimeX(s.highTime);
                const px2 = resolveTimeX(hiEndTime);
                const minX = Math.min(px1, px2);
                const maxX = Math.max(Math.max(px1, px2), minX + barSpacing);

                drawSeg(minX, hy, maxX, hy, kz.baseColor, o.pivotLineWidth, pivotDash);

                if (o.showPivotLabels) {
                  const lbl = `${kz.title} High`;
                  const tw = typeof ctx.measureText === 'function' ? ctx.measureText(lbl).width : lbl.length * (labelPx * 0.55);
                  const lx = o.pivotLabelPosition === 'right' ? maxX + 4 : minX - tw - 4;
                  ctx.fillStyle = kz.baseColor;
                  ctx.fillText(lbl, lx, hy);
                }
              }
            }

            // Low Pivot
            let loEndTime = s.endTime;
            if (canExtend) {
              if (o.extendPivots === 'until_mitigated') {
                loEndTime = s.loMitigated ? s.loMitigatedTime : s.cutoffStopTime >= 0 ? s.cutoffStopTime : latestTime;
              } else {
                loEndTime = s.cutoffStopTime >= 0 ? s.cutoffStopTime : latestTime;
              }
            }

            if (loEndTime >= firstChartTime) {
              const ly = series.priceToCoordinate(s.low);
              if (ly !== null && Number.isFinite(ly) && ly >= -20 && ly <= height + 20) {
                const px1 = resolveTimeX(s.lowTime);
                const px2 = resolveTimeX(loEndTime);
                const minX = Math.min(px1, px2);
                const maxX = Math.max(Math.max(px1, px2), minX + barSpacing);

                drawSeg(minX, ly, maxX, ly, kz.baseColor, o.pivotLineWidth, pivotDash);

                if (o.showPivotLabels) {
                  const lbl = `${kz.title} Low`;
                  const tw = typeof ctx.measureText === 'function' ? ctx.measureText(lbl).width : lbl.length * (labelPx * 0.55);
                  const lx = o.pivotLabelPosition === 'right' ? maxX + 4 : minX - tw - 4;
                  ctx.fillStyle = kz.baseColor;
                  ctx.fillText(lbl, lx, ly);
                }
              }
            }

            // Midpoint Line
            if (o.showMidpoints) {
              const midEndTime = canExtend
                ? s.midMitigated
                  ? s.midMitigatedTime
                  : s.cutoffStopTime >= 0
                    ? s.cutoffStopTime
                    : latestTime
                : s.endTime;
              if (midEndTime >= firstChartTime) {
                const midPrice = (s.high + s.low) * 0.5;
                const my = series.priceToCoordinate(midPrice);
                if (my !== null && Number.isFinite(my) && my >= -20 && my <= height + 20) {
                  const mx1 = resolveTimeX(s.startTime);
                  const mx2 = resolveTimeX(midEndTime);
                  drawSeg(mx1, my, mx2, my, kz.baseColor, o.midpointLineWidth, midDash);
                }
              }
            }
          }

          // Range Levels
          if (o.showRangeLevels && s.endTime >= firstChartTime && this._parsedLevelMults.length > 0 && kz.rangeStore.length > 0) {
            const rangeVal = computeRangeStat(kz.rangeStore, o.rangeMeasurement);
            if (rangeVal > 0) {
              const rx1 = resolveTimeX(s.startTime);
              const rx2 = resolveTimeX(s.endTime);
              for (let m = 0; m < this._parsedLevelMults.length; m++) {
                const lm = this._parsedLevelMults[m];
                const lvlCol = lm.customColor || kz.baseColor;
                const uy = series.priceToCoordinate(s.open + lm.multiplier * rangeVal);
                const dy = series.priceToCoordinate(s.open - lm.multiplier * rangeVal);
                if (uy !== null && Number.isFinite(uy)) {
                  drawSeg(rx1, uy, rx2, uy, lvlCol, o.rangeLevelWidth, rangeDash);
                }
                if (dy !== null && Number.isFinite(dy)) {
                  drawSeg(rx1, dy, rx2, dy, lvlCol, o.rangeLevelWidth, rangeDash);
                }
              }
            }
          }
        }
      }

      // 2. Day - Week - Month Levels
      const renderHtf = (
        records: readonly HtfBarRecord[],
        showOpen: boolean,
        showHl: boolean,
        showMid: boolean,
        showSep: boolean,
        color: string,
        code: string,
        pCode: string
      ) => {
        if (records.length === 0 || (!showOpen && !showHl && !showMid && !showSep)) return;
        const cleanCol = parseKzpColor(color) || color;
        const count =
          o.dwmHistory === 'most_recent'
            ? 1
            : o.dwmHistory === 'session_limit'
              ? Math.min(o.sessionLimit, records.length)
              : records.length;
        const startIdx = records.length - count;

        for (let i = startIdx; i < records.length; i++) {
          const rec = records[i];
          if (rec.endTime < firstChartTime) continue;
          const x1 = resolveTimeX(rec.startTime);
          const x2 = Math.max(x1 + barSpacing, resolveTimeX(rec.endTime));

          if (showSep && rec.startTime >= firstChartTime) {
            drawVert(x1, cleanCol, o.htfWidth, htfDash);
          }

          if (showOpen) {
            const oy = series.priceToCoordinate(rec.open);
            if (oy !== null && Number.isFinite(oy) && oy >= -20 && oy <= height + 20) {
              drawSeg(x1, oy, x2, oy, cleanCol, o.htfWidth, htfDash);
              ctx.fillStyle = cleanCol;
              ctx.fillText(`${code} OPEN`, x2 + 4, oy);
            }
          }

          if (showHl && rec.hasPrev) {
            const phy = series.priceToCoordinate(rec.prevHigh);
            if (phy !== null && Number.isFinite(phy) && phy >= -20 && phy <= height + 20) {
              drawSeg(x1, phy, x2, phy, cleanCol, o.htfWidth, htfDash);
              ctx.fillStyle = cleanCol;
              ctx.fillText(`${pCode}H`, x2 + 4, phy);
            }

            const ply = series.priceToCoordinate(rec.prevLow);
            if (ply !== null && Number.isFinite(ply) && ply >= -20 && ply <= height + 20) {
              drawSeg(x1, ply, x2, ply, cleanCol, o.htfWidth, htfDash);
              ctx.fillStyle = cleanCol;
              ctx.fillText(`${pCode}L`, x2 + 4, ply);
            }

            if (showMid) {
              const pmy = series.priceToCoordinate(rec.prevMid);
              if (pmy !== null && Number.isFinite(pmy) && pmy >= -20 && pmy <= height + 20) {
                drawSeg(x1, pmy, x2, pmy, cleanCol, o.htfWidth, htfDash);
                ctx.fillStyle = cleanCol;
                ctx.fillText(`${pCode}M`, x2 + 4, pmy);
              }
            }
          }
        }
      };

      renderHtf(this._dailyTracker.records, o.showDOpen, o.showDHl, o.showDMid, o.showDSep, o.dColor, 'D', 'P D');
      renderHtf(this._weeklyTracker.records, o.showWOpen, o.showWHl, o.showWMid, o.showWSep, o.wColor, 'W', 'P W');
      renderHtf(this._monthlyTracker.records, o.showMOpen, o.showMHl, o.showMMid, o.showMSep, o.mColor, 'M', 'P M');

      // Day of Week Labels
      if (o.showDowLabels && this._dowLabels.length > 0) {
        ctx.fillStyle = 'rgba(170, 170, 170, 0.9)';
        const dy = o.dowYLoc === 'top' ? 12 : height - labelPx - 6;
        for (let i = 0; i < this._dowLabels.length; i++) {
          const dl = this._dowLabels[i];
          if (dl.time < firstChartTime) continue;
          const dx = resolveTimeX(dl.time);
          if (dx >= -40 && dx <= width + 40) {
            ctx.fillText(dl.dayName, dx, dy);
          }
        }
      }

      // 3. Opening Prices
      if (o.showOpeningPrices) {
        for (let c = 0; c < this._parsedOpenConfigs.length; c++) {
          const op = this._parsedOpenConfigs[c];
          if (op.instances.length === 0) continue;
          const count =
            o.openPricesHistory === 'most_recent'
              ? 1
              : o.openPricesHistory === 'session_limit'
                ? Math.min(o.sessionLimit, op.instances.length)
                : op.instances.length;
          const startIdx = op.instances.length - count;

          for (let i = startIdx; i < op.instances.length; i++) {
            const inst = op.instances[i];
            if (inst.endTime < firstChartTime) continue;
            const y = series.priceToCoordinate(inst.price);
            if (y === null || !Number.isFinite(y) || y < -20 || y > height + 20) continue;
            const x1 = resolveTimeX(inst.startTime);
            const x2 = Math.max(x1 + barSpacing, resolveTimeX(inst.endTime));
            drawSeg(x1, y, x2, y, inst.color, o.openPricesWidth, openDash);
            ctx.fillStyle = inst.color;
            ctx.fillText(inst.label, x2 + 4, y);
          }
        }
      }

      // 4. Timestamps
      if (o.showTimestamps && this._activeTimestamps.length > 0) {
        const count =
          o.timestampsHistory === 'most_recent'
            ? 1
            : o.timestampsHistory === 'session_limit'
              ? Math.min(o.sessionLimit, this._activeTimestamps.length)
              : this._activeTimestamps.length;
        const startIdx = this._activeTimestamps.length - count;
        for (let i = startIdx; i < this._activeTimestamps.length; i++) {
          const ts = this._activeTimestamps[i];
          if (ts.time < firstChartTime) continue;
          const tx = resolveTimeX(ts.time);
          drawVert(tx, ts.color, o.timestampsWidth, tsDash);
        }
      }

      // 5. Reset dash before drawing HUD table
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
      if (o.showDataTable) {
        this.renderDataTable(ctx, width, height);
      }

      ctx.restore();
    });
  }

  private renderDataTable(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const o = this._options;
    const activeKzs = this._kzConfigs.filter((k) => k.enabled && k.sessions.length > 0);

    interface TableRow {
      label: string;
      color: string;
      rangeText: string;
      avgRangeText: string;
      hiBreakText: string;
      loBreakText: string;
    }

    const rows: TableRow[] = [];
    for (let i = 0; i < activeKzs.length; i++) {
      const kz = activeKzs[i];
      const lastSess = kz.sessions[kz.sessions.length - 1];
      const curRange = Math.max(0, lastSess.high - lastSess.low);
      const statRange = computeRangeStat(kz.rangeStore, o.rangeMeasurement);
      const hiPct = kz.hiTotal > 0 ? `${Math.round((kz.hiHits * 100) / kz.hiTotal)}%` : '0%';
      const loPct = kz.loTotal > 0 ? `${Math.round((kz.loHits * 100) / kz.loTotal)}%` : '0%';
      rows.push({
        label: kz.title,
        color: kz.baseColor,
        rangeText: curRange.toFixed(2),
        avgRangeText: statRange.toFixed(2),
        hiBreakText: hiPct,
        loBreakText: loPct,
      });
    }

    if (o.showDwmStats) {
      const dwmEntries: Array<{ name: string; color: string; tracker: HtfStatsTracker }> = [
        { name: 'Daily', color: parseKzpColor(o.dColor) || o.dColor, tracker: this._dailyTracker },
        { name: 'Weekly', color: parseKzpColor(o.wColor) || o.wColor, tracker: this._weeklyTracker },
        { name: 'Monthly', color: parseKzpColor(o.mColor) || o.mColor, tracker: this._monthlyTracker },
      ];
      for (let i = 0; i < dwmEntries.length; i++) {
        const entry = dwmEntries[i];
        if (entry.tracker.records.length === 0) continue;
        const lastRec = entry.tracker.records[entry.tracker.records.length - 1];
        const curRange = Math.max(0, lastRec.high - lastRec.low);
        const statRange = computeRangeStat(entry.tracker.rangeStore, o.rangeMeasurement);
        const hiPct =
          entry.tracker.hiTotal > 0
            ? `${Math.round((entry.tracker.hiHits * 100) / entry.tracker.hiTotal)}%`
            : '0%';
        const loPct =
          entry.tracker.loTotal > 0
            ? `${Math.round((entry.tracker.loHits * 100) / entry.tracker.loTotal)}%`
            : '0%';
        rows.push({
          label: entry.name,
          color: entry.color,
          rangeText: curRange.toFixed(2),
          avgRangeText: statRange.toFixed(2),
          hiBreakText: hiPct,
          loBreakText: loPct,
        });
      }
    }

    if (rows.length === 0) return;

    const fontPx = o.dataTableSize === 'tiny' ? 10 : o.dataTableSize === 'normal' ? 13 : 11;
    const rowHeight = fontPx + 8;

    const statLabel =
      o.rangeMeasurement === 'median' ? 'Med Range' : o.rangeMeasurement === 'std_dev' ? 'SD Range' : 'Avg Range';

    const headers: string[] = ['Killzone'];
    const colWidths: number[] = [72];
    if (o.showRangeLevelStats) {
      headers.push('Range', statLabel);
      colWidths.push(64, 70);
    }
    if (o.showPivotStats) {
      headers.push('High Break', 'Low Break');
      colWidths.push(74, 74);
    }

    let totalWidth = 12;
    for (let i = 0; i < colWidths.length; i++) totalWidth += colWidths[i];
    const totalHeight = (rows.length + 1) * rowHeight + 10;

    const startX =
      o.dataTablePosition === 'top_right' || o.dataTablePosition === 'bottom_right'
        ? width - totalWidth - 14
        : 14;
    const startY =
      o.dataTablePosition === 'top_right' || o.dataTablePosition === 'top_left'
        ? 14
        : height - totalHeight - 14;

    ctx.fillStyle = 'rgba(15, 18, 24, 0.84)';
    ctx.fillRect(startX, startY, totalWidth, totalHeight);
    ctx.strokeStyle = 'rgba(120, 120, 130, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(startX + 0.5, startY + 0.5, totalWidth - 1, totalHeight - 1);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // Header row
    let curY = startY + 5 + rowHeight * 0.5;
    let curX = startX + 6;
    ctx.font = `bold ${fontPx}px "Segoe UI", Arial, sans-serif`;
    ctx.fillStyle = 'rgba(224, 228, 236, 0.92)';
    for (let c = 0; c < headers.length; c++) {
      ctx.fillText(headers[c], curX, curY);
      curX += colWidths[c];
    }

    // Data rows
    ctx.font = `${fontPx}px "Segoe UI", Arial, sans-serif`;
    for (let r = 0; r < rows.length; r++) {
      curY += rowHeight;
      const row = rows[r];
      curX = startX + 6;

      ctx.fillStyle = row.color;
      ctx.fillText(row.label, curX, curY);
      curX += colWidths[0];

      ctx.fillStyle = 'rgba(204, 208, 218, 0.90)';
      if (o.showRangeLevelStats) {
        ctx.fillText(row.rangeText, curX, curY);
        curX += colWidths[1];
        ctx.fillText(row.avgRangeText, curX, curY);
        curX += colWidths[2];
      }
      if (o.showPivotStats) {
        ctx.fillText(row.hiBreakText, curX, curY);
        curX += colWidths[o.showRangeLevelStats ? 3 : 1];
        ctx.fillText(row.loBreakText, curX, curY);
      }
    }
  }
}
