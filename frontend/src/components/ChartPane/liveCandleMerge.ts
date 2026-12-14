import type { Candle } from '../../transport/client';
import type { FootprintBar } from '../../indicators/primitives/FootprintPrimitive';
import type { ChartType, OrderflowSettings } from '../../store/syncStore';

export function isFootprintOrProfileActive(
  chartType: ChartType,
  orderflowSettings?: Pick<OrderflowSettings, 'volProfileEnabled' | 'volProfileMode'> | null
): boolean {
  if (chartType === 'footprint') {
    return true;
  }
  if (!orderflowSettings) {
    return false;
  }
  return Boolean(
    orderflowSettings.volProfileEnabled ||
      orderflowSettings.volProfileMode === 'profile' ||
      orderflowSettings.volProfileMode === 'both' ||
      orderflowSettings.volProfileMode === 'noCandle'
  );
}

/**
 * Merges an incoming live footprint bar against existing authoritative candle state.
 * Preserves any existing authoritative `open` at `adapted.time`, and only emits a
 * series candle update when `chartType === 'footprint'` so `subscribeLiveKline` remains
 * the single source of truth for standard L1 chart types.
 */
export function mergeFootprintCandleUpdate(
  arr: Candle[],
  pendingTickCandles: Map<number, Candle>,
  adapted: FootprintBar,
  chartType: ChartType
): Candle | null {
  const barTime = adapted.time;
  const lastIdx = arr.length - 1;
  let existingSameBar: Candle | undefined = pendingTickCandles.get(barTime);
  if (!existingSameBar && lastIdx >= 0) {
    if (arr[lastIdx].time === barTime) {
      existingSameBar = arr[lastIdx];
    } else {
      for (let i = lastIdx - 1; i >= 0; i--) {
        if (arr[i].time === barTime) {
          existingSameBar = arr[i];
          break;
        }
        if ((arr[i].time as number) < barTime) {
          break;
        }
      }
    }
  }

  if (existingSameBar) {
    const mergedOpen = existingSameBar.open > 0 ? existingSameBar.open : adapted.open;
    const mergedHigh = Math.max(existingSameBar.high, adapted.high);
    const mergedLow =
      existingSameBar.low > 0
        ? adapted.low > 0
          ? Math.min(existingSameBar.low, adapted.low)
          : existingSameBar.low
        : adapted.low;
    const mergedVolume = Math.max(existingSameBar.volume || 0, adapted.totalVolume || 0);

    adapted.open = mergedOpen;
    adapted.high = mergedHigh;
    adapted.low = mergedLow;
    adapted.totalVolume = mergedVolume;
  }

  if (chartType !== 'footprint') {
    return null;
  }

  const liveCandle: Candle = {
    time: adapted.time,
    open: adapted.open,
    high: adapted.high,
    low: adapted.low,
    close: adapted.close,
    volume: adapted.totalVolume,
  };

  if (lastIdx >= 0 && arr[lastIdx].time === barTime) {
    arr[lastIdx] = liveCandle;
  } else if (lastIdx >= 0 && barTime > (arr[lastIdx].time as number)) {
    arr.push(liveCandle);
  }
  pendingTickCandles.set(barTime, liveCandle);

  return liveCandle;
}

export interface LiveCandleMergeResult {
  action: 'update' | 'resync' | 'noop';
  candle: Candle;
  needsCatchUp: boolean;
}

/**
 * Filters non-finite OHLC/timestamps and guarantees strictly ascending unique
 * timestamps so Lightweight Charts PlotList binary search never breaks.
 */
export function sanitizeOrderedCandles(raw: readonly Candle[]): Candle[] {
  if (!raw || raw.length === 0) return [];
  const valid: Candle[] = [];
  let inOrder = true;
  let prevTime = -Infinity;

  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (!c) continue;
    const t =
      typeof c.time === 'number' ? c.time : Math.floor(new Date(c.time).getTime() / 1000);
    if (
      !Number.isFinite(t) ||
      t <= 0 ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close)
    ) {
      continue;
    }
    const norm: Candle = t === c.time ? c : { ...c, time: t };
    if (t <= prevTime) {
      inOrder = false;
    }
    prevTime = t;
    valid.push(norm);
  }

  if (inOrder || valid.length <= 1) {
    return valid;
  }

  valid.sort((a, b) => a.time - b.time);
  const deduped: Candle[] = [];
  for (let i = 0; i < valid.length; i++) {
    const c = valid[i];
    if (deduped.length > 0 && deduped[deduped.length - 1].time === c.time) {
      deduped[deduped.length - 1] = c;
    } else {
      deduped.push(c);
    }
  }
  return deduped;
}

/**
 * Merges an incoming live or REST-reconciled candle update into the sorted
 * chart candle array in place and reports whether Lightweight Charts can use an
 * incremental `series.update()` (`update`) or needs a series `setData()` sync
 * (`resync`) because an earlier closed/finalized bar was updated or inserted.
 */
export function mergeLiveCandleTick(
  arr: Candle[],
  liveCandle: Candle,
  timeframeDurationSec: number
): LiveCandleMergeResult {
  const isRangeMode = timeframeDurationSec <= 0;
  const dur = Math.max(1, timeframeDurationSec);
  const rawTime =
    typeof liveCandle.time === 'number'
      ? liveCandle.time
      : Math.floor(new Date(liveCandle.time).getTime() / 1000);
  // Preserve backend session-aligned timestamps for >= 2h (2h, 4h, 1D, 1W, 1M) so CME 18:00 NY
  // and daily/weekly/monthly session open times are never shifted back to 00:00 UTC.
  const bucketTime = !isRangeMode && dur > 1 && dur < 7200 ? Math.floor(rawTime / dur) * dur : rawTime;

  if (
    !Number.isFinite(bucketTime) ||
    bucketTime <= 0 ||
    !Number.isFinite(liveCandle.open) ||
    !Number.isFinite(liveCandle.high) ||
    !Number.isFinite(liveCandle.low) ||
    !Number.isFinite(liveCandle.close) ||
    (arr.length > 0 && arr[arr.length - 1].close > 0 && liveCandle.close <= 0)
  ) {
    return { action: 'noop', candle: liveCandle, needsCatchUp: false };
  }

  if (arr.length === 0) {
    const initialized: Candle = {
      ...liveCandle,
      time: bucketTime,
    };
    arr.push(initialized);
    return { action: 'update', candle: initialized, needsCatchUp: false };
  }

  const lastBar = arr[arr.length - 1];

  if (bucketTime < lastBar.time) {
    // Scan backwards since reconciled previous bars are almost always at arr.length - 2.
    let idx = -1;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i].time === bucketTime) {
        idx = i;
        break;
      }
      if (arr[i].time < bucketTime) {
        break;
      }
    }

    if (idx !== -1) {
      const existing = arr[idx];
      const nextOpen = liveCandle.open > 0 ? liveCandle.open : existing.open;
      const nextHigh = Math.max(existing.high, liveCandle.high, nextOpen, liveCandle.close);
      const lowCandidates = [existing.low, liveCandle.low, nextOpen, liveCandle.close].filter(
        (v) => v > 0
      );
      const nextLow = lowCandidates.length > 0 ? Math.min(...lowCandidates) : liveCandle.low;
      const nextClose = liveCandle.close;
      const nextVolume = Math.max(existing.volume || 0, liveCandle.volume ?? 0);

      const ohlcChanged =
        nextOpen !== existing.open ||
        nextHigh !== existing.high ||
        nextLow !== existing.low ||
        nextClose !== existing.close;

      const updated: Candle = {
        time: bucketTime,
        open: nextOpen,
        high: nextHigh,
        low: nextLow,
        close: nextClose,
        volume: nextVolume,
      };
      arr[idx] = updated;

      return {
        action: ohlcChanged ? 'resync' : 'noop',
        candle: updated,
        needsCatchUp: false,
      };
    }

    // Missing historical/previous bar received out of order: insert in ascending order.
    const inserted: Candle = {
      ...liveCandle,
      time: bucketTime,
      volume: liveCandle.volume ?? 0,
    };
    let insertAt = arr.length;
    while (insertAt > 0 && arr[insertAt - 1].time > bucketTime) {
      insertAt--;
    }
    arr.splice(insertAt, 0, inserted);
    return { action: 'resync', candle: inserted, needsCatchUp: false };
  }

  if (lastBar.time === bucketTime) {
    const liveVol = liveCandle.volume ?? 0;
    const newVolume = Math.max(lastBar.volume || 0, liveVol);
    // Adopt authoritative Open updates when provider REST reconciliation corrects
    // a stream tick's initial price, and repair zero open values cleanly.
    const nextOpen =
      liveCandle.open > 0 ? liveCandle.open : lastBar.open > 0 ? lastBar.open : liveCandle.close;
    const lowCandidates = [lastBar.low, liveCandle.low, nextOpen, liveCandle.close].filter(
      (v) => v > 0
    );
    const aggregatedCandle: Candle = {
      time: bucketTime,
      open: nextOpen,
      high: Math.max(lastBar.high, liveCandle.high, nextOpen, liveCandle.close),
      low: lowCandidates.length > 0 ? Math.min(...lowCandidates) : liveCandle.low,
      close: liveCandle.close,
      volume: newVolume,
    };
    arr[arr.length - 1] = aggregatedCandle;
    return { action: 'update', candle: aggregatedCandle, needsCatchUp: false };
  }

  // New bar opened (`bucketTime > lastBar.time`).
  const isGap = !isRangeMode && bucketTime - lastBar.time > dur * 1.5;
  const openPrice = liveCandle.open > 0 ? liveCandle.open : liveCandle.close;
  const nextLow =
    liveCandle.low > 0
      ? Math.min(liveCandle.low, openPrice, liveCandle.close)
      : Math.min(openPrice, liveCandle.close);
  const aggregatedCandle: Candle = {
    time: bucketTime,
    open: openPrice,
    high: Math.max(liveCandle.high, openPrice, liveCandle.close),
    low: nextLow,
    close: liveCandle.close,
    volume: liveCandle.volume ?? 0,
  };
  arr.push(aggregatedCandle);
  return { action: 'update', candle: aggregatedCandle, needsCatchUp: isGap };
}
