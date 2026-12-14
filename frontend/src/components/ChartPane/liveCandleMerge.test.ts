import {
  mergeLiveCandleTick,
  isFootprintOrProfileActive,
  mergeFootprintCandleUpdate,
} from './liveCandleMerge';
import type { Candle } from '../../transport/client';
import type { FootprintBar } from '../../indicators/primitives/FootprintPrimitive';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error('FAIL:', msg);
    failed++;
  } else {
    passed++;
  }
}

function assertEq<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    console.error(`FAIL: ${msg} — got ${String(actual)}, want ${String(expected)}`);
    failed++;
  } else {
    passed++;
  }
}

// 1. Authoritative REST Open update on the active forming tip bar
{
  const arr: Candle[] = [
    { time: 1700000040, open: 25688, high: 25690, low: 25673, close: 25673, volume: 120 },
    { time: 1700000100, open: 25660, high: 25665, low: 25655, close: 25658, volume: 12 },
  ];
  const restTip: Candle = {
    time: 1700000100,
    open: 25673,
    high: 25674,
    low: 25655,
    close: 25658,
    volume: 45,
  };
  const res = mergeLiveCandleTick(arr, restTip, 60);
  assertEq(res.action, 'update', 'tip open reconciliation uses incremental update');
  assertEq(res.candle.open, 25673, 'adopts authoritative REST open on active tip');
  assertEq(res.candle.high, 25674, 'merges high including reconciled open');
  assertEq(res.candle.low, 25655, 'preserves low');
  assertEq(res.candle.volume, 45, 'adopts higher REST cumulative volume');
}

// 2. Finalized previous bar arriving after next minute opened triggers resync
{
  const arr: Candle[] = [
    { time: 1700000040, open: 25688, high: 25690, low: 25665, close: 25666, volume: 100 },
    { time: 1700000100, open: 25666, high: 25668, low: 25650, close: 25652, volume: 8 },
  ];
  const finalizedPrev: Candle = {
    time: 1700000040,
    open: 25688,
    high: 25690,
    low: 25665,
    close: 25673,
    volume: 115,
  };
  const res = mergeLiveCandleTick(arr, finalizedPrev, 60);
  assertEq(res.action, 'resync', 'previous bar close correction requests series resync');
  assertEq(arr[0].close, 25673, 'previous bar close corrected to 25673');
  assertEq(arr[0].volume, 115, 'previous bar volume updated to 115');
  assertEq(res.needsCatchUp, false, 'reconciling finalized bar does not trigger catchUp gap');
}

// 3. Re-emitting identical previous bar is a no-op (no unnecessary setData churn)
{
  const arr: Candle[] = [
    { time: 1700000040, open: 25688, high: 25690, low: 25665, close: 25673, volume: 115 },
    { time: 1700000100, open: 25673, high: 25675, low: 25660, close: 25664, volume: 20 },
  ];
  const duplicatePrev: Candle = {
    time: 1700000040,
    open: 25688,
    high: 25690,
    low: 25665,
    close: 25673,
    volume: 115,
  };
  const res = mergeLiveCandleTick(arr, duplicatePrev, 60);
  assertEq(res.action, 'noop', 'identical previous bar returns noop');
}

// 4. Out-of-order missing bar inserts cleanly in sorted order
{
  const arr: Candle[] = [
    { time: 1700000040, open: 100, high: 105, low: 99, close: 102, volume: 10 },
    { time: 1700000160, open: 103, high: 106, low: 102, close: 104, volume: 5 },
  ];
  const missing: Candle = {
    time: 1700000100,
    open: 102,
    high: 104,
    low: 101,
    close: 103,
    volume: 9,
  };
  const res = mergeLiveCandleTick(arr, missing, 60);
  assertEq(res.action, 'resync', 'missing bar insertion triggers resync');
  assertEq(arr.length, 3, 'array now has 3 bars');
  assert(arr[1].time === 1700000100 && arr[1].close === 103, 'inserted at sorted index 1');
}

// 5. Real multi-bar gap sets needsCatchUp: true
{
  const arr: Candle[] = [
    { time: 1700000040, open: 100, high: 105, low: 99, close: 102, volume: 10 },
  ];
  const gapped: Candle = {
    time: 1700000340,
    open: 110,
    high: 112,
    low: 109,
    close: 111,
    volume: 4,
  };
  const res = mergeLiveCandleTick(arr, gapped, 60);
  assertEq(res.action, 'update', 'new bar after gap updates series');
  assertEq(res.needsCatchUp, true, 'gap > 1.5x duration requests catch-up backfill');
}

// 6. Standard candles/bars mode ignores footprint stream so Open cannot alternate mid-bar
{
  assertEq(
    isFootprintOrProfileActive('candles', { volProfileEnabled: false, volProfileMode: 'footprint' }),
    false,
    'standard candles without volProfile does not process footprint updates'
  );
  assertEq(
    isFootprintOrProfileActive('candles', { volProfileEnabled: true, volProfileMode: 'profile' }),
    true,
    'candles with volProfileEnabled processes footprint bars for profile overlay'
  );
  assertEq(
    isFootprintOrProfileActive('footprint', { volProfileEnabled: false, volProfileMode: 'footprint' }),
    true,
    'footprint chart type processes footprint updates'
  );

  const candles: Candle[] = [
    { time: 1700000100, open: 26700, high: 26704, low: 26694, close: 26696, volume: 40 },
  ];
  const pendingTicks = new Map<number, Candle>();
  const unseededFp: FootprintBar = {
    time: 1700000100,
    open: 26695.5,
    high: 26698,
    low: 26695,
    close: 26697,
    totalVolume: 5,
    delta: -1,
    pocPrice: 26696,
    levels: [],
  };

  // Even when Vol Profile overlay is enabled on a Candles chart, Candles[] & pendingTickCandles stay untouched
  const emitted = mergeFootprintCandleUpdate(candles, pendingTicks, unseededFp, 'candles');
  assertEq(emitted, null, 'non-footprint mode never emits candle override to series');
  assertEq(candles[0].open, 26700, 'authoritative candles[0].open stays 26700');
  assertEq(unseededFp.open, 26700, 'adapted footprint bar adopts authoritative open 26700');
  assertEq(pendingTicks.size, 0, 'pendingTickCandles untouched in non-footprint mode');
}

// 7. Footprint chart mode preserves authoritative Open across liveKline + footprint alternation
{
  const candles: Candle[] = [
    { time: 1700000100, open: 26700, high: 26704, low: 26694, close: 26696, volume: 40 },
  ];
  const pendingTicks = new Map<number, Candle>();
  const unseededFp: FootprintBar = {
    time: 1700000100,
    open: 26695.5,
    high: 26705,
    low: 26693,
    close: 26699,
    totalVolume: 48,
    delta: 4,
    pocPrice: 26699,
    levels: [],
  };
  const emitted = mergeFootprintCandleUpdate(candles, pendingTicks, unseededFp, 'footprint');
  assert(emitted !== null, 'footprint mode emits liveCandle');
  assertEq(emitted?.open, 26700, 'footprint mode preserves authoritative open 26700');
  assertEq(candles[0].open, 26700, 'candles[0].open remains 26700 instead of reverting to 26695.5');
  assertEq(candles[0].high, 26705, 'merges higher high from footprint update');
  assertEq(candles[0].low, 26693, 'merges lower low from footprint update');
}

// 8. Zero/non-positive close tick is ignored cleanly on active positive series
{
  const arr: Candle[] = [
    { time: 1700000040, open: 26700, high: 26705, low: 26698, close: 26702, volume: 10 },
  ];
  const zeroBar: Candle = {
    time: 1700000100,
    open: 0,
    high: 0,
    low: 0,
    close: 0,
    volume: 0,
  };
  const res = mergeLiveCandleTick(arr, zeroBar, 60);
  assertEq(res.action, 'noop', 'zero-price bar close tick is rejected as noop');
  assertEq(arr.length, 1, 'array does not push corrupt zero candle');
}

// 9. 4H (>= 7200s) preserves backend 18:00 NY session open timestamp instead of flooring to UTC multiple
{
  const dec09_1800EST = 1796857200; // 2026-12-09 23:00 UTC = 18:00 EST
  const arr: Candle[] = [
    { time: dec09_1800EST, open: 26000, high: 26050, low: 25990, close: 26030, volume: 100 },
  ];
  const live4h: Candle = {
    time: dec09_1800EST,
    open: 26000,
    high: 26060,
    low: 25990,
    close: 26055,
    volume: 120,
  };
  const res = mergeLiveCandleTick(arr, live4h, 14400);
  assertEq(res.action, 'update', '4h live tick updates existing 18:00 EST candle');
  assertEq(res.candle?.time, dec09_1800EST, '4h candle keeps 18:00 EST (23:00 UTC) timestamp');
  assertEq(arr.length, 1, '4h candle does not duplicate');
}

// 10. 1D (86400s) preserves 18:00 EST (23:00 UTC) session open timestamp without splitting into 00:00 UTC same-day duplicate
{
  const dec09_1800EST = 1796857200; // 2026-12-09 23:00 UTC = 18:00 EST
  const arr: Candle[] = [
    { time: dec09_1800EST, open: 26000, high: 26100, low: 25950, close: 26050, volume: 5000 },
  ];
  const live1d: Candle = {
    time: dec09_1800EST,
    open: 26000,
    high: 26120,
    low: 25950,
    close: 26110,
    volume: 5200,
  };
  const res = mergeLiveCandleTick(arr, live1d, 86400);
  assertEq(res.action, 'update', '1D live tick updates existing 18:00 EST daily candle');
  assertEq(res.candle?.time, dec09_1800EST, '1D candle keeps 18:00 EST (23:00 UTC) timestamp');
  assertEq(arr.length, 1, '1D candle does not create duplicate same-day bar');
}

if (failed > 0) {
  throw new Error(`liveCandleMerge.test.ts: ${failed} failed, ${passed} passed`);
}
console.log(`liveCandleMerge.test.ts: All ${passed} assertions passed.`);
