import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { SlidersHorizontal, ChevronsRight, LogOut } from 'lucide-react';
import { transport, type OrderBookDepth, type TickData } from '../../transport/client';
import { useSyncStore, DEFAULT_HEATMAP_SETTINGS, type HeatmapSettings } from '../../store/syncStore';
import { getTimezoneOffsetSeconds } from '../../utils/timezones';
import { getPriceDecimals } from '../../utils/priceFormatting';
import { getServerTimeMs } from '../../utils/serverTime';
import {
  HeatmapDataModel,
  buildHeatmapColorLUT,
  coalesceTradeBubbles,
  computeDepthScaleBounds,
  type HeatmapColumn,
  type TradeBubble,
} from './HeatmapDataModel';

export interface HeatmapChartViewProps {
  paneId: string;
  symbol: string;
  timezone: string;
  resetSignal: number;
  onContextMenu?: (e: React.MouseEvent) => void;
}

const PRICE_AXIS_W = 86;
const TIME_AXIS_H = 26;
const DOM_LADDER_W = 50;
const FUTURE_EXTENSION_RATIO = 0.16;
const BG_COLOR = '#0b0e14';

function formatClockMsInTz(utcMs: number, offsetSec: number, withMs = true): string {
  const local = new Date(utcMs + offsetSec * 1000);
  const hh = String(local.getUTCHours()).padStart(2, '0');
  const mm = String(local.getUTCMinutes()).padStart(2, '0');
  const ss = String(local.getUTCSeconds()).padStart(2, '0');
  if (!withMs) return `${hh}:${mm}:${ss}`;
  const ms = String(local.getUTCMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function formatPriceComma(price: number, decimals: number): string {
  if (!Number.isFinite(price)) return '—';
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function chooseNiceStep(range: number, targetSteps: number): number {
  if (!Number.isFinite(range) || range <= 0) return 1;
  const rough = range / Math.max(2, targetSteps);
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const frac = rough / pow;
  const mult = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
  return mult * pow;
}

function resolveTimeGridStepMs(spanMs: number, widthPx: number, configuredSec?: number): number {
  const candidates = [
    1000, 2000, 5000, 10000, 15000, 30000,
    60000, 120000, 300000, 600000, 900000, 1800000, 3600000,
  ];
  if (configuredSec && configuredSec > 0) {
    let stepMs = configuredSec * 1000;
    // Prevent overcrowding if zoomed way out (> ~1 separator per 28px)
    const minPxPerStep = 28;
    const maxCols = Math.max(2, Math.floor(widthPx / minPxPerStep));
    while (spanMs / stepMs > maxCols && stepMs < 3600000) {
      stepMs *= 2;
    }
    return stepMs;
  }
  const maxLabels = Math.max(3, Math.floor(widthPx / 95));
  for (let i = 0; i < candidates.length; i++) {
    if (spanMs / candidates[i] <= maxLabels) {
      return candidates[i];
    }
  }
  return 3600000;
}

export const HeatmapChartView: React.FC<HeatmapChartViewProps> = ({
  paneId,
  symbol,
  timezone,
  resetSignal,
  onContextMenu,
}) => {
  const paneSettings = useSyncStore((s) => s.panes[paneId]?.heatmapSettings);
  const globalSettings = useSyncStore((s) => s.heatmapSettings);
  const settings: HeatmapSettings = paneSettings || globalSettings || DEFAULT_HEATMAP_SETTINGS;

  const setActiveRightSidebarTab = useSyncStore((s) => s.setActiveRightSidebarTab);
  const activeRightSidebarTab = useSyncStore((s) => s.activeRightSidebarTab);
  const toggleHeatmapMode = useSyncStore((s) => s.toggleHeatmapMode);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const modelRef = useRef<HeatmapDataModel>(new HeatmapDataModel());

  // Direct DOM HUD refs so pointer/tick motion causes 0 React re-renders
  const hudTimeRef = useRef<HTMLSpanElement | null>(null);
  const hudPriceRef = useRef<HTMLSpanElement | null>(null);
  const hudSizeRef = useRef<HTMLSpanElement | null>(null);
  const hudSpreadRef = useRef<HTMLSpanElement | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [showLiveSnap, setShowLiveSnap] = useState(false);

  const settingsRef = useRef<HeatmapSettings>(settings);
  const timezoneRef = useRef<string>(timezone);
  const symbolRef = useRef<string>(symbol);

  const colorLut = useMemo(
    () =>
      buildHeatmapColorLUT({
        palette: settings.palette,
        customLowColor: settings.customLowColor,
        customMidColor: settings.customMidColor,
        customHighColor: settings.customHighColor,
        contrastPercent: settings.contrastPercent,
        opacityPercent: settings.opacityPercent,
      }),
    [
      settings.palette,
      settings.customLowColor,
      settings.customMidColor,
      settings.customHighColor,
      settings.contrastPercent,
      settings.opacityPercent,
    ]
  );
  const colorLutRef = useRef<string[]>(colorLut);

  // Interactive viewport state stored in ref for 60 FPS pan/zoom without re-render
  const viewRef = useRef<{
    autoScroll: boolean;
    autoPrice: boolean;
    viewEndTimeMs: number;
    timeSpanMs: number;
    minPrice: number;
    maxPrice: number;
    hoverX: number | null;
    hoverY: number | null;
    dragMode: 'none' | 'pan' | 'price_scale' | 'time_scale';
    dragStartX: number;
    dragStartY: number;
    dragStartEndMs: number;
    dragStartSpanMs: number;
    dragStartMinP: number;
    dragStartMaxP: number;
    width: number;
    height: number;
  }>({
    autoScroll: true,
    autoPrice: true,
    viewEndTimeMs: 0,
    timeSpanMs: 300_000,
    minPrice: 0,
    maxPrice: 100,
    hoverX: null,
    hoverY: null,
    dragMode: 'none',
    dragStartX: 0,
    dragStartY: 0,
    dragStartEndMs: 0,
    dragStartSpanMs: 120_000,
    dragStartMinP: 0,
    dragStartMaxP: 100,
    width: 0,
    height: 0,
  });

  const rafPendingRef = useRef<number | null>(null);
  const lastHoveredBubbleRef = useRef<TradeBubble | null>(null);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const st = settingsRef.current;
    const model = modelRef.current;
    const v = viewRef.current;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    const cssW = v.width || canvas.clientWidth;
    const cssH = v.height || canvas.clientHeight;
    if (cssW <= 0 || cssH <= 0) return;

    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Background fill
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, cssW, cssH);

    const domLadderW = st.showCurrentBookHistogram ? DOM_LADDER_W : 0;
    const plotRightX = Math.max(80, cssW - PRICE_AXIS_W);
    const heatRightX = Math.max(60, plotRightX - domLadderW);
    const plotBottomY = Math.max(60, cssH - TIME_AXIS_H);

    // 2. Sync viewport bounds if autoScroll / autoPrice enabled
    const bbo = model.getBboStatus();
    const { maxTimeMs } = model.getTimeBounds(getServerTimeMs());
    const liveEdgeMs = Math.max(maxTimeMs, getServerTimeMs());
    if (v.autoScroll) {
      v.viewEndTimeMs = liveEdgeMs + v.timeSpanMs * FUTURE_EXTENSION_RATIO;
    }
    const viewEndMs = v.viewEndTimeMs;
    const viewStartMs = viewEndMs - v.timeSpanMs;

    if (v.autoPrice) {
      const pBounds = model.getPriceBoundsAroundLive(viewStartMs, viewEndMs);
      v.minPrice = pBounds.minPrice;
      v.maxPrice = pBounds.maxPrice;
    }

    const minP = v.minPrice;
    const maxP = Math.max(v.maxPrice, minP + 1e-6);
    const pSpan = maxP - minP;
    const effTickSize = model.getEffectiveTickSize(st);
    const samplePrice = bbo.lastPrice ?? bbo.bestBid ?? (minP + maxP) / 2;
    const decimals = getPriceDecimals(symbolRef.current, samplePrice);
    const tzOffsetSec = getTimezoneOffsetSeconds(timezoneRef.current);

    const timeToX = (tMs: number) => ((tMs - viewStartMs) / v.timeSpanMs) * heatRightX;
    const xToTime = (x: number) => viewStartMs + (x / heatRightX) * v.timeSpanMs;
    const priceToY = (p: number) => plotBottomY - ((p - minP) / pSpan) * plotBottomY;
    const yToPrice = (y: number) => minP + ((plotBottomY - y) / plotBottomY) * pSpan;

    const pxPerPriceUnit = plotBottomY / pSpan;
    const tickRowH = Math.max(2, effTickSize * pxPerPriceUnit);
    const halfTick = effTickSize * 0.5;

    // 3. Gather columns and visible slice
    const allCols = model.getColumns(st);
    const visibleCols: HeatmapColumn[] = [];
    for (let i = 0; i < allCols.length; i++) {
      const col = allCols[i];
      if (col.endTimeMs < viewStartMs) continue;
      if (col.timeMs > viewEndMs) break;
      visibleCols.push(col);
    }

    const lut = colorLutRef.current;

    // Clip heatmap + trace + bubbles inside heatmap region
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, heatRightX, plotBottomY);
    ctx.clip();

    // 4. Historical Level 2 Heatmap Columns
    if (st.showDomLevels && visibleCols.length > 0) {
      const scaleBounds = computeDepthScaleBounds(visibleCols, st);
      const denom = Math.max(1e-6, scaleBounds.ceilingSize - scaleBounds.floorSize);

      for (let ci = 0; ci < visibleCols.length; ci++) {
        const col = visibleCols[ci];
        const x0 = Math.max(0, timeToX(col.timeMs));
        const nextEndMs = ci + 1 < visibleCols.length ? visibleCols[ci + 1].timeMs : col.endTimeMs;
        const x1 = Math.min(heatRightX, timeToX(nextEndMs));
        const colW = Math.max(1, x1 - x0);
        if (x1 < 0 || x0 > heatRightX) continue;

        const levels = col.levels;
        for (let li = 0; li < levels.length; li++) {
          const lv = levels[li];
          if (lv.price + halfTick < minP || lv.price - halfTick > maxP) continue;
          if (lv.size <= scaleBounds.floorSize) continue;

          const norm = Math.max(0.02, Math.min(1, (lv.size - scaleBounds.floorSize) / denom));
          const lutIdx = Math.max(1, Math.min(255, Math.round(norm * 255)));
          const yTop = priceToY(lv.price + halfTick);

          ctx.fillStyle = lut[lutIdx];
          ctx.fillRect(x0, yTop, colW + 0.65, tickRowH);
        }
      }

      // 5. Extend Current Book Right (Extend DOM levels)
      const latestDepth = model.getLatestDepth();
      if (st.extendDomLevels && latestDepth) {
        const lastCol = visibleCols[visibleCols.length - 1];
        const extStartMs = lastCol ? lastCol.endTimeMs : latestDepth.timeMs;
        const extX = Math.max(0, timeToX(extStartMs));
        if (extX < heatRightX && extStartMs <= viewEndMs) {
          const extW = heatRightX - extX;
          const latestCols =
            visibleCols.length > 0
              ? visibleCols
              : ([{ timeMs: latestDepth.timeMs, endTimeMs: latestDepth.timeMs + st.columnStepMs, bestBid: latestDepth.bestBid, bestAsk: latestDepth.bestAsk, levels: [] }] as HeatmapColumn[]);
          const extBounds = computeDepthScaleBounds(latestCols, st);
          const extDenom = Math.max(1e-6, extBounds.ceilingSize - extBounds.floorSize);

          const drawExtendedSide = (arr: readonly { price: number; size: number }[]) => {
            const limit = Math.min(arr.length, st.domLevelsCount);
            for (let i = 0; i < limit; i++) {
              const lv = arr[i];
              if (lv.price + halfTick < minP || lv.price - halfTick > maxP) continue;
              if (lv.size <= extBounds.floorSize) continue;
              const norm = Math.max(0.02, Math.min(1, (lv.size - extBounds.floorSize) / extDenom));
              const lutIdx = Math.max(1, Math.min(255, Math.round(norm * 255)));
              ctx.fillStyle = lut[lutIdx];
              ctx.fillRect(extX, priceToY(lv.price + halfTick), extW, tickRowH);
            }
          };
          drawExtendedSide(latestDepth.bids);
          drawExtendedSide(latestDepth.asks);
        }
      }
    }

    // 6. Vertical Dashed Time Grid Lines
    const timeGridStepMs = resolveTimeGridStepMs(
      v.timeSpanMs,
      heatRightX,
      st.timeGridStepSec ?? 60
    );
    const firstGridMs = Math.ceil(viewStartMs / timeGridStepMs) * timeGridStepMs;
    const gridTimes: number[] = [];

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    for (let t = firstGridMs; t <= viewEndMs; t += timeGridStepMs) {
      const gx = Math.round(timeToX(t)) + 0.5;
      if (gx >= 0 && gx <= heatRightX) {
        gridTimes.push(t);
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, plotBottomY);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Horizontal subtle price grid lines
    const nicePriceStep = chooseNiceStep(pSpan, Math.max(4, Math.floor(plotBottomY / 42)));
    const firstPriceGrid = Math.ceil(minP / nicePriceStep) * nicePriceStep;
    const gridPrices: number[] = [];
    ctx.strokeStyle = 'rgba(120, 123, 134, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let p = firstPriceGrid; p <= maxP; p += nicePriceStep) {
      const gy = Math.round(priceToY(p)) + 0.5;
      if (gy >= 8 && gy <= plotBottomY - 4) {
        gridPrices.push(p);
        ctx.moveTo(0, gy);
        ctx.lineTo(heatRightX, gy);
      }
    }
    ctx.stroke();

    // 7. Last Price & Best Bid / Best Ask Trace Lines (strictly monotonic forward in X)
    const priceTraces = model.getPriceTracePoints();
    const bboTraces = model.getBboTracePoints();
    const showLast = st.showLastPriceLine !== false;
    const firstBboTimeMs = bboTraces.length > 0 ? bboTraces[0].timeMs : Infinity;

    if (showLast && priceTraces.length > 0 && (!st.showBidAskLines || firstBboTimeMs > viewStartMs)) {
      const endCutMs = st.showBidAskLines ? Math.min(viewEndMs, firstBboTimeMs) : viewEndMs;
      ctx.strokeStyle = st.lastPriceColor || '#38bdf8';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      let started = false;
      let lastY = 0;
      let maxDrawnX = -Infinity;

      for (let i = 0; i < priceTraces.length; i++) {
        const pt = priceTraces[i];
        if (pt.timeMs > endCutMs) break;
        const y = priceToY(pt.price);
        if (pt.timeMs < viewStartMs) {
          lastY = y;
          continue;
        }
        const x = Math.max(maxDrawnX, timeToX(pt.timeMs));
        maxDrawnX = x;
        if (!started) {
          if (lastY !== 0) {
            ctx.moveTo(0, lastY);
            ctx.lineTo(x, lastY);
            ctx.lineTo(x, y);
          } else {
            ctx.moveTo(x, y);
          }
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
        lastY = y;
      }

      if (started) {
        if (st.showBidAskLines && firstBboTimeMs < Infinity && firstBboTimeMs <= viewEndMs) {
          ctx.lineTo(Math.max(maxDrawnX, timeToX(firstBboTimeMs)), lastY);
        } else if (!st.showBidAskLines) {
          ctx.lineTo(heatRightX, lastY);
        }
        ctx.stroke();
      }
    }

    if (st.showBidAskLines && bboTraces.length > 0) {
      const drawBboTrace = (field: 'bid' | 'ask', color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let started = false;
        let lastY = 0;
        let maxDrawnX = -Infinity;

        for (let i = 0; i < bboTraces.length; i++) {
          const pt = bboTraces[i];
          if (pt.timeMs > viewEndMs) break;
          const val = pt[field];
          if (val === null || !Number.isFinite(val)) continue;
          const rawX = timeToX(pt.timeMs);
          const x = Math.max(maxDrawnX, rawX);
          const y = priceToY(val);
          if (pt.timeMs < viewStartMs) {
            lastY = y;
            maxDrawnX = 0;
            continue;
          }
          if (!started) {
            if (lastY !== 0) {
              ctx.moveTo(0, lastY);
              ctx.lineTo(x, lastY);
              ctx.lineTo(x, y);
            } else {
              ctx.moveTo(x, y);
            }
            started = true;
          } else {
            ctx.lineTo(x, lastY);
            ctx.lineTo(x, y);
          }
          maxDrawnX = x;
          lastY = y;
        }
        if (started) {
          ctx.lineTo(Math.max(maxDrawnX, heatRightX), lastY);
          ctx.stroke();
        }
      };

      drawBboTrace('bid', st.bidLineColor || '#29b6f6');
      drawBboTrace('ask', st.askLineColor || '#e91e63');
    }

    // 8. Execution Trade Bubbles
    let hoveredBubble: TradeBubble | null = null;
    if (st.showTrades) {
      const bubbles = coalesceTradeBubbles(
        model.getTrades(),
        Math.min(st.columnStepMs || 250, 200),
        effTickSize,
        st.minTradeSize || 0,
        viewStartMs,
        viewEndMs
      );

      let maxTradeVol = Math.max(1, st.manualMaxTradeSize || 200);
      if (st.maxTradeSizeMode !== 'manual' && bubbles.length > 0) {
        let peak = 1;
        for (let i = 0; i < bubbles.length; i++) {
          if (bubbles[i].volume > peak) peak = bubbles[i].volume;
        }
        maxTradeVol = peak;
      }

      const maxDiameter = Math.max(10, st.maxMarkerSizePx || 68);
      const maxRadius = maxDiameter * 0.5;
      const minRadius = 4;
      const markerAlpha = Math.max(0.08, Math.min(1, (st.markerOpacityPercent ?? 45) / 100));

      let bestDistSq = Infinity;
      const hx = v.hoverX;
      const hy = v.hoverY;

      ctx.save();
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        if (b.price < minP - maxP * 0.05 || b.price > maxP + maxP * 0.05) continue;
        const cx = timeToX(b.timeMs);
        const cy = priceToY(b.price);
        if (cx < -maxRadius || cx > heatRightX + maxRadius) continue;

        const r =
          st.markerSizingMode === 'fixed'
            ? Math.min(maxRadius, 12)
            : minRadius + (maxRadius - minRadius) * Math.sqrt(Math.min(1, b.volume / maxTradeVol));

        const fillHex =
          b.side === 'buy'
            ? st.buyColor || '#3b82f6'
            : b.side === 'sell'
            ? st.sellColor || '#ec4899'
            : st.unknownColor || '#787b86';
        const borderHex =
          b.side === 'buy'
            ? st.buyBorderColor || '#1d4ed8'
            : b.side === 'sell'
            ? st.sellBorderColor || '#9d174d'
            : '#475569';

        ctx.globalAlpha = markerAlpha;
        ctx.fillStyle = fillHex;
        ctx.beginPath();
        if (st.markerShape === 'square') {
          ctx.rect(cx - r, cy - r, r * 2, r * 2);
        } else if (st.markerShape === 'diamond') {
          ctx.moveTo(cx, cy - r * 1.15);
          ctx.lineTo(cx + r * 1.15, cy);
          ctx.lineTo(cx, cy + r * 1.15);
          ctx.lineTo(cx - r * 1.15, cy);
          ctx.closePath();
        } else {
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        }
        ctx.fill();

        ctx.globalAlpha = Math.min(1, markerAlpha + 0.28);
        ctx.strokeStyle = borderHex;
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Check pointer hit for instant top-left S: readout
        if (hx !== null && hy !== null && hx <= heatRightX && hy <= plotBottomY) {
          const dx = hx - cx;
          const dy = hy - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 <= (r + 5) * (r + 5) && d2 < bestDistSq) {
            bestDistSq = d2;
            hoveredBubble = b;
          }
        }
      }

      if (hoveredBubble) {
        const cx = timeToX(hoveredBubble.timeMs);
        const cy = priceToY(hoveredBubble.price);
        const r =
          st.markerSizingMode === 'fixed'
            ? Math.min(maxRadius, 12)
            : minRadius + (maxRadius - minRadius) * Math.sqrt(Math.min(1, hoveredBubble.volume / maxTradeVol));
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(Math.round(hoveredBubble.volume * 100) / 100), cx, cy);
      }
      ctx.restore();
    }
    lastHoveredBubbleRef.current = hoveredBubble;

    // Crosshair Lines inside chart plot
    if (v.hoverX !== null && v.hoverY !== null && v.hoverX <= plotRightX && v.hoverY <= plotBottomY) {
      ctx.strokeStyle = 'rgba(209, 212, 220, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      if (v.hoverX <= heatRightX) {
        ctx.moveTo(Math.round(v.hoverX) + 0.5, 0);
        ctx.lineTo(Math.round(v.hoverX) + 0.5, plotBottomY);
      }
      ctx.moveTo(0, Math.round(v.hoverY) + 0.5);
      ctx.lineTo(plotRightX, Math.round(v.hoverY) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore(); // End plot clip

    // 9. Right-Edge Current Order Book Histogram
    if (st.showCurrentBookHistogram && domLadderW > 0) {
      ctx.fillStyle = '#0e121a';
      ctx.fillRect(heatRightX, 0, domLadderW, plotBottomY);

      ctx.strokeStyle = '#232836';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(heatRightX + 0.5, 0);
      ctx.lineTo(heatRightX + 0.5, plotBottomY);
      ctx.stroke();

      const latestDepth = model.getLatestDepth();
      if (latestDepth) {
        let maxBookSz = 1;
        const visBids: { price: number; size: number }[] = [];
        const visAsks: { price: number; size: number }[] = [];
        for (let i = 0; i < Math.min(latestDepth.bids.length, st.domLevelsCount); i++) {
          const lv = latestDepth.bids[i];
          if (lv.price + halfTick < minP || lv.price - halfTick > maxP) continue;
          visBids.push(lv);
          if (lv.size > maxBookSz) maxBookSz = lv.size;
        }
        for (let i = 0; i < Math.min(latestDepth.asks.length, st.domLevelsCount); i++) {
          const lv = latestDepth.asks[i];
          if (lv.price + halfTick < minP || lv.price - halfTick > maxP) continue;
          visAsks.push(lv);
          if (lv.size > maxBookSz) maxBookSz = lv.size;
        }

        const barH = Math.max(2, tickRowH - 0.5);
        ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        for (let i = 0; i < visBids.length; i++) {
          const lv = visBids[i];
          const w = Math.max(2, (lv.size / maxBookSz) * (domLadderW - 4));
          const yTop = priceToY(lv.price + halfTick);
          ctx.fillStyle = 'rgba(41, 182, 246, 0.35)';
          ctx.fillRect(plotRightX - w, yTop, w, barH);
          if (barH >= 11) {
            ctx.fillStyle = '#bfe9ff';
            ctx.fillText(String(Math.round(lv.size)), plotRightX - 3, yTop + barH / 2);
          }
        }
        for (let i = 0; i < visAsks.length; i++) {
          const lv = visAsks[i];
          const w = Math.max(2, (lv.size / maxBookSz) * (domLadderW - 4));
          const yTop = priceToY(lv.price + halfTick);
          ctx.fillStyle = 'rgba(233, 30, 99, 0.35)';
          ctx.fillRect(plotRightX - w, yTop, w, barH);
          if (barH >= 11) {
            ctx.fillStyle = '#ffc7dc';
            ctx.fillText(String(Math.round(lv.size)), plotRightX - 3, yTop + barH / 2);
          }
        }
      }
    }

    // 10. Right Price Scale Axis
    ctx.fillStyle = '#131722';
    ctx.fillRect(plotRightX, 0, PRICE_AXIS_W, plotBottomY);
    ctx.strokeStyle = '#2a2e39';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotRightX + 0.5, 0);
    ctx.lineTo(plotRightX + 0.5, cssH);
    ctx.stroke();

    ctx.fillStyle = '#787b86';
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < gridPrices.length; i++) {
      const p = gridPrices[i];
      const y = priceToY(p);
      ctx.fillText(formatPriceComma(p, decimals), cssW - 6, y);
    }

    // Live Ask / Bid colored pills on Right Price Axis
    const drawPriceAxisPill = (price: number | null, bg: string, fg: string) => {
      if (price === null || !Number.isFinite(price)) return;
      const y = priceToY(price);
      if (y < 6 || y > plotBottomY - 6) return;
      const boxH = 18;
      ctx.fillStyle = bg;
      ctx.fillRect(plotRightX + 1, y - boxH / 2, PRICE_AXIS_W - 2, boxH);
      ctx.fillStyle = fg;
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPriceComma(price, decimals), cssW - 6, y);
    };

    if (st.showBidAskLines) {
      drawPriceAxisPill(bbo.bestBid, st.bidLineColor || '#29b6f6', '#0b0e14');
      drawPriceAxisPill(bbo.bestAsk, st.askLineColor || '#e91e63', '#ffffff');
    } else if (showLast) {
      drawPriceAxisPill(bbo.lastPrice, st.lastPriceColor || '#38bdf8', '#0b0e14');
    }

    // Crosshair price pill
    if (v.hoverY !== null && v.hoverY >= 0 && v.hoverY <= plotBottomY) {
      const hp = yToPrice(v.hoverY);
      drawPriceAxisPill(hp, '#363a45', '#ffffff');
    }

    // 11. Bottom Time Axis
    ctx.fillStyle = '#131722';
    ctx.fillRect(0, plotBottomY, cssW, TIME_AXIS_H);
    ctx.strokeStyle = '#2a2e39';
    ctx.beginPath();
    ctx.moveTo(0, plotBottomY + 0.5);
    ctx.lineTo(cssW, plotBottomY + 0.5);
    ctx.stroke();

    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const minLabelGapPx = 70;
    let lastLabelX = -Infinity;
    for (let i = 0; i < gridTimes.length; i++) {
      const tMs = gridTimes[i];
      const gx = timeToX(tMs);
      if (gx < 34 || gx > heatRightX - 34) continue;
      if (gx - lastLabelX < minLabelGapPx) continue;
      lastLabelX = gx;

      const labelText =
        timeGridStepMs >= 60_000
          ? formatClockMsInTz(tMs, tzOffsetSec, false).slice(0, 5)
          : formatClockMsInTz(tMs, tzOffsetSec, false);
      ctx.fillStyle = '#787b86';
      ctx.fillText(labelText, gx, plotBottomY + TIME_AXIS_H / 2);

      // Subtle 'M' minute marker tag right above the bottom axis
      if (tMs % 60_000 === 0) {
        ctx.fillStyle = 'rgba(24, 58, 92, 0.85)';
        ctx.fillRect(gx - 6, plotBottomY - 14, 12, 13);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText('M', gx, plotBottomY - 7.5);
      }
    }

    // Crosshair time pill
    if (v.hoverX !== null && v.hoverX >= 0 && v.hoverX <= heatRightX) {
      const htMs = xToTime(v.hoverX);
      const label = formatClockMsInTz(htMs, tzOffsetSec, true);
      const pillW = 82;
      const px = Math.max(pillW / 2, Math.min(heatRightX - pillW / 2, v.hoverX));
      ctx.fillStyle = '#363a45';
      ctx.fillRect(px - pillW / 2, plotBottomY + 2, pillW, TIME_AXIS_H - 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, px, plotBottomY + TIME_AXIS_H / 2);
    }

    // 12. Update Top-Left DOM HUD (T, P, S, Spread) cleanly with zero React re-renders
    if (hudTimeRef.current && hudPriceRef.current && hudSizeRef.current) {
      if (v.hoverX !== null && v.hoverY !== null && v.hoverX <= heatRightX && v.hoverY <= plotBottomY) {
        const hoverMs = xToTime(v.hoverX);
        const hoverPrice = yToPrice(v.hoverY);
        hudTimeRef.current.textContent = formatClockMsInTz(hoverMs, tzOffsetSec, true);
        hudPriceRef.current.textContent = formatPriceComma(hoverPrice, decimals);

        if (hoveredBubble) {
          hudSizeRef.current.textContent = `${Math.round(hoveredBubble.volume * 100) / 100} (${hoveredBubble.side.toUpperCase()})`;
        } else {
          // Lookup nearest column resting size at crosshair price
          let resting = 0;
          const snappedHover =
            effTickSize > 0 ? Math.round(hoverPrice / effTickSize) * effTickSize : hoverPrice;
          for (let ci = visibleCols.length - 1; ci >= 0; ci--) {
            const col = visibleCols[ci];
            if (hoverMs >= col.timeMs && hoverMs <= col.endTimeMs) {
              for (let li = 0; li < col.levels.length; li++) {
                if (Math.abs(col.levels[li].price - snappedHover) <= effTickSize * 0.6) {
                  resting = col.levels[li].size;
                  break;
                }
              }
              break;
            }
          }
          hudSizeRef.current.textContent = resting > 0 ? `${resting} (DOM)` : '0';
        }
      } else {
        hudTimeRef.current.textContent = formatClockMsInTz(liveEdgeMs, tzOffsetSec, false);
        hudPriceRef.current.textContent =
          bbo.lastPrice !== null
            ? formatPriceComma(bbo.lastPrice, decimals)
            : bbo.bestBid !== null
            ? formatPriceComma(bbo.bestBid, decimals)
            : '—';
        hudSizeRef.current.textContent = '0';
      }
    }

    if (hudSpreadRef.current) {
      if (bbo.bestBid !== null && bbo.bestAsk !== null) {
        const spread = Math.max(0, bbo.bestAsk - bbo.bestBid);
        hudSpreadRef.current.textContent = `Bid ${formatPriceComma(bbo.bestBid, decimals)} × Ask ${formatPriceComma(bbo.bestAsk, decimals)} · Spread ${spread.toFixed(decimals)}`;
      } else {
        hudSpreadRef.current.textContent = 'Waiting for L2 depth stream...';
      }
    }

    ctx.restore();
  }, []);

  const scheduleDraw = useCallback(() => {
    if (rafPendingRef.current !== null) return;
    rafPendingRef.current = requestAnimationFrame(() => {
      rafPendingRef.current = null;
      drawCanvas();
    });
  }, [drawCanvas]);

  const resetViewportToLive = useCallback(() => {
    const v = viewRef.current;
    v.autoScroll = true;
    v.autoPrice = true;
    v.timeSpanMs = 300_000;
    setShowLiveSnap(false);
    scheduleDraw();
  }, [scheduleDraw]);

  // Listen to parent resetSignal (Alt+R or context menu Reset View)
  const prevResetSignalRef = useRef(resetSignal);
  useEffect(() => {
    if (resetSignal !== prevResetSignalRef.current) {
      prevResetSignalRef.current = resetSignal;
      resetViewportToLive();
    }
  }, [resetSignal, resetViewportToLive]);

  // Keep refs & canvas synchronized after prop/setting updates cleanly outside render
  useEffect(() => {
    settingsRef.current = settings;
    timezoneRef.current = timezone;
    symbolRef.current = symbol;
    colorLutRef.current = colorLut;
    scheduleDraw();
  }, [settings, timezone, symbol, colorLut, scheduleDraw]);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      viewRef.current.width = rect.width;
      viewRef.current.height = rect.height;
      scheduleDraw();
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [scheduleDraw]);

  // Seed history + subscribe to real-time L2 Depth and Ticks
  useEffect(() => {
    let active = true;
    let isSeeded = false;
    const liveDepthsDuringFetch: OrderBookDepth[] = [];
    const liveTicksDuringFetch: TickData[] = [];
    const ac = new AbortController();
    const model = modelRef.current;
    model.clear();
    viewRef.current.autoScroll = true;
    viewRef.current.autoPrice = true;
    viewRef.current.timeSpanMs = 300_000;

    const windowSec = Math.max(300, settingsRef.current.historyDepthSec || 3600);

    transport
      .fetchHeatmapHistory(symbol, windowSec, 7200, 25000, ac.signal)
      .then((hist) => {
        if (!active) return;
        isSeeded = true;
        const mergedDepths =
          liveDepthsDuringFetch.length > 0
            ? [...hist.depths, ...liveDepthsDuringFetch]
            : hist.depths;
        const mergedTicks =
          liveTicksDuringFetch.length > 0
            ? [...hist.ticks, ...liveTicksDuringFetch]
            : hist.ticks;
        model.seedHistory(
          mergedDepths,
          mergedTicks,
          hist.candles,
          settingsRef.current.historyDepthSec || 3600
        );
        liveDepthsDuringFetch.length = 0;
        liveTicksDuringFetch.length = 0;
        setShowLiveSnap(false);
        setStatusError(null);
        setIsLoading(false);
        scheduleDraw();
      })
      .catch((err: unknown) => {
        if (!active || ac.signal.aborted) return;
        isSeeded = true;
        setStatusError(err instanceof Error ? err.message : 'Failed to load heatmap feed');
        setIsLoading(false);
        scheduleDraw();
      });

    const unsubDepth = transport.subscribeDepth(symbol, (depth) => {
      if (!active) return;
      if (!isSeeded) liveDepthsDuringFetch.push(depth);
      model.addDepth(depth, settingsRef.current.historyDepthSec || 3600);
      setIsLoading(false);
      scheduleDraw();
    });

    const unsubTicks = transport.subscribeTicks(symbol, (tick) => {
      if (!active) return;
      if (!isSeeded) liveTicksDuringFetch.push(tick);
      model.addTick(tick, settingsRef.current.historyDepthSec || 3600);
      scheduleDraw();
    });

    // Gentle 2 FPS heartbeat tick while autoScroll is active so future edge advances smoothly
    const liveTimer = window.setInterval(() => {
      if (active && viewRef.current.autoScroll) {
        scheduleDraw();
      }
    }, 500);

    return () => {
      active = false;
      ac.abort();
      unsubDepth();
      unsubTicks();
      clearInterval(liveTimer);
      if (rafPendingRef.current !== null) {
        cancelAnimationFrame(rafPendingRef.current);
        rafPendingRef.current = null;
      }
    };
  }, [symbol, settings.historyDepthSec, scheduleDraw]);

  // Pointer & Wheel Handlers (Pan, Price Zoom, Time Zoom)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const v = viewRef.current;

    const plotRightX = Math.max(80, rect.width - PRICE_AXIS_W);
    const plotBottomY = Math.max(60, rect.height - TIME_AXIS_H);

    if (x >= plotRightX && y <= plotBottomY) {
      v.dragMode = 'price_scale';
    } else if (y >= plotBottomY && x < plotRightX) {
      v.dragMode = 'time_scale';
    } else {
      v.dragMode = 'pan';
    }

    v.dragStartX = x;
    v.dragStartY = y;
    v.dragStartEndMs = v.viewEndTimeMs;
    v.dragStartSpanMs = v.timeSpanMs;
    v.dragStartMinP = v.minPrice;
    v.dragStartMaxP = v.maxPrice;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const v = viewRef.current;
    v.hoverX = x;
    v.hoverY = y;

    const domLadderW = settingsRef.current.showCurrentBookHistogram ? DOM_LADDER_W : 0;
    const plotRightX = Math.max(80, rect.width - PRICE_AXIS_W);
    const heatRightX = Math.max(60, plotRightX - domLadderW);
    const plotBottomY = Math.max(60, rect.height - TIME_AXIS_H);

    if (v.dragMode === 'pan') {
      const dx = x - v.dragStartX;
      const dy = y - v.dragStartY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        if (Math.abs(dx) > 2) {
          v.autoScroll = false;
          setShowLiveSnap(true);
        }
        if (Math.abs(dy) > 2) {
          v.autoPrice = false;
        }
      }
      const dTimeMs = (dx / Math.max(1, heatRightX)) * v.dragStartSpanMs;
      v.viewEndTimeMs = v.dragStartEndMs - dTimeMs;

      const pSpan = v.dragStartMaxP - v.dragStartMinP;
      const dPrice = (dy / Math.max(1, plotBottomY)) * pSpan;
      v.minPrice = v.dragStartMinP + dPrice;
      v.maxPrice = v.dragStartMaxP + dPrice;
    } else if (v.dragMode === 'price_scale') {
      v.autoPrice = false;
      const dy = y - v.dragStartY;
      const factor = Math.exp(dy * 0.008);
      const midP = (v.dragStartMinP + v.dragStartMaxP) * 0.5;
      const halfSpan = Math.max(1e-5, ((v.dragStartMaxP - v.dragStartMinP) * 0.5) * factor);
      v.minPrice = midP - halfSpan;
      v.maxPrice = midP + halfSpan;
    } else if (v.dragMode === 'time_scale') {
      const dx = x - v.dragStartX;
      const factor = Math.exp(-dx * 0.006);
      const maxHistoryMs = Math.max(300_000, (settingsRef.current.historyDepthSec || 3600) * 1000);
      v.timeSpanMs = Math.max(10_000, Math.min(maxHistoryMs, v.dragStartSpanMs * factor));
    }

    scheduleDraw();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    viewRef.current.dragMode = 'none';
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handlePointerLeave = () => {
    viewRef.current.hoverX = null;
    viewRef.current.hoverY = null;
    scheduleDraw();
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const plotRightX = Math.max(80, rect.width - PRICE_AXIS_W);
    const plotBottomY = Math.max(60, rect.height - TIME_AXIS_H);

    if (x >= plotRightX) {
      viewRef.current.autoPrice = true;
      scheduleDraw();
    } else if (y >= plotBottomY) {
      resetViewportToLive();
    }
  };

  const handleWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const v = viewRef.current;

      const domLadderW = settingsRef.current.showCurrentBookHistogram ? DOM_LADDER_W : 0;
      const plotRightX = Math.max(80, rect.width - PRICE_AXIS_W);
      const heatRightX = Math.max(60, plotRightX - domLadderW);
      const plotBottomY = Math.max(60, rect.height - TIME_AXIS_H);

      const zoomFactor = e.deltaY > 0 ? 1.15 : 1 / 1.15;

      // Wheel over price scale OR Ctrl+Wheel zooms prices vertically around cursor
      if (x >= plotRightX || e.ctrlKey || e.metaKey) {
        v.autoPrice = false;
        const clampedY = Math.max(0, Math.min(plotBottomY, y));
        const ratioFromBottom = 1 - clampedY / Math.max(1, plotBottomY);
        const span = v.maxPrice - v.minPrice;
        const anchorP = v.minPrice + ratioFromBottom * span;
        const nextSpan = Math.max(1e-5, span * zoomFactor);
        v.minPrice = anchorP - ratioFromBottom * nextSpan;
        v.maxPrice = anchorP + (1 - ratioFromBottom) * nextSpan;
        scheduleDraw();
        return;
      }

      // Default wheel zooms time span horizontally
      const maxHistoryMs = Math.max(300_000, (settingsRef.current.historyDepthSec || 3600) * 1000);
      const prevSpan = v.timeSpanMs;
      const nextSpan = Math.max(10_000, Math.min(maxHistoryMs, prevSpan * zoomFactor));

      if (!v.autoScroll) {
        const clampedX = Math.max(0, Math.min(heatRightX, x));
        const ratio = clampedX / Math.max(1, heatRightX);
        const oldStart = v.viewEndTimeMs - prevSpan;
        const anchorT = oldStart + ratio * prevSpan;
        v.viewEndTimeMs = anchorT + (1 - ratio) * nextSpan;
      }
      v.timeSpanMs = nextSpan;
      scheduleDraw();
    },
    [scheduleDraw]
  );

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [handleWheel]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-[#0b0e14] select-none overflow-hidden"
      onContextMenu={onContextMenu}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={handleDoubleClick}
        className="block w-full h-full cursor-crosshair touch-none"
      />

      {/* Top-Left L2 Heatmap Readout & Quick Controls */}
      <div className="absolute top-2 left-3 z-20 flex flex-col gap-1 pointer-events-none">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center space-x-1.5 font-semibold text-white">
            <span>{symbol}</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#00b4d8]/20 text-[#38bdf8] border border-[#00b4d8]/40">
              L2 HEATMAP
            </span>
          </div>

          <div className="flex items-center space-x-3 font-mono text-[11px] text-[#9ca3af] bg-[#131722]/85 border border-[#2a2e39] px-2 py-0.5 rounded">
            <span>
              T: <span ref={hudTimeRef} className="text-[#d1d4dc]">—</span>
            </span>
            <span>
              P: <span ref={hudPriceRef} className="text-[#d1d4dc]">—</span>
            </span>
            <span>
              S: <span ref={hudSizeRef} className="text-[#38bdf8]">0</span>
            </span>
          </div>

          <div className="flex items-center space-x-1 pointer-events-auto">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setActiveRightSidebarTab(activeRightSidebarTab === 'heatmap' ? null : 'heatmap');
              }}
              className="flex items-center space-x-1 px-2 py-0.5 rounded bg-[#131722]/90 hover:bg-[#1e222d] border border-[#2a2e39] hover:border-[#00b4d8] text-[11px] text-[#d1d4dc] transition cursor-pointer"
              title="Open Heatmap Settings Panel"
            >
              <SlidersHorizontal size={11} className="text-[#38bdf8]" />
              <span>Settings</span>
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleHeatmapMode(paneId);
              }}
              className="flex items-center space-x-1 px-2 py-0.5 rounded bg-[#131722]/90 hover:bg-[#2a2e39] border border-[#2a2e39] text-[11px] text-[#9ca3af] hover:text-white transition cursor-pointer"
              title="Return to standard Candle/Footprint view"
            >
              <LogOut size={11} />
              <span>Exit</span>
            </button>
          </div>
        </div>

        <div className="text-[11px] font-mono text-[#787b86]">
          <span ref={hudSpreadRef}>Connecting L2 order book...</span>
        </div>
      </div>

      {/* Snap-to-Live Button when panned into history */}
      {showLiveSnap && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            resetViewportToLive();
          }}
          className="absolute bottom-9 right-[98px] z-20 flex items-center space-x-1 px-2 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] text-[#38bdf8] border border-[#00b4d8]/50 shadow-xl text-[11px] font-medium cursor-pointer transition"
          title="Snap back to live order book (Alt+R)"
        >
          <ChevronsRight size={13} />
          <span>Live</span>
        </button>
      )}

      {/* Loading Indicator */}
      {isLoading && (
        <div className="absolute inset-0 bg-[#0b0e14]/70 flex items-center justify-center z-30 pointer-events-none">
          <div className="flex items-center space-x-2 text-xs text-[#d1d4dc] bg-[#131722] border border-[#2a2e39] px-3 py-2 rounded-lg shadow-xl">
            <div className="w-3.5 h-3.5 border-2 border-[#00b4d8] border-t-transparent rounded-full animate-spin" />
            <span>Loading L2 depth & ticks for {symbol}...</span>
          </div>
        </div>
      )}

      {/* Error Toast */}
      {statusError && (
        <div className="absolute bottom-9 left-3 z-20 bg-[#f23645]/20 border border-[#f23645] text-[#f23645] px-2.5 py-1 rounded text-[11px]">
          {statusError}
        </div>
      )}
    </div>
  );
};
