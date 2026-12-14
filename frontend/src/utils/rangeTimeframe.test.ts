import {
  isRangeTimeframe,
  parseRangeTimeframe,
  isTimeframeSupported,
  getFallbackTimeframe,
  getTimeframeSortOrder,
  timeframeToSeconds,
  computeRangeRemainingTicks,
  formatRangeBarCountdown,
} from './timeframeSupport';
import { mergeLiveCandleTick } from '../components/ChartPane/liveCandleMerge';
import { parseInterval } from '../components/Modals/ChangeIntervalModal';

let passed = 0;
function check(cond: unknown, msg: string) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
  console.log(`  PASS: ${msg}`);
  passed++;
}

console.log('--- 1. Range Timeframe Parsing & L2-Only Gating ---');
check(isRangeTimeframe('40R') === true, '40R detected as Range timeframe');
check(isRangeTimeframe('20r') === true, '20r detected as Range timeframe');
check(parseRangeTimeframe('40R') === 40, '40R parses to 40 ticks');
check(isRangeTimeframe('15m') === false, '15m is not Range timeframe');
check(timeframeToSeconds('40R') === 0, '40R timeframeToSeconds returns 0 (price-based)');

check(isTimeframeSupported('DATABRIDGE:ENQZ26', '20R').supported === true, 'DATABRIDGE supports 20R');

const binanceRes = isTimeframeSupported('BINANCE:BTCUSDT', '40R');
check(binanceRes.supported === false, 'BINANCE does NOT support 40R (L2-only)');
check(typeof binanceRes.reason === 'string' && binanceRes.reason.includes('Level 2'), 'BINANCE rejection explains Level 2 requirement');
check(isTimeframeSupported('BYBIT:BTCUSDT', '20R').supported === false, 'BYBIT does NOT support 20R');
check(isTimeframeSupported('OANDA:EUR_USD', '20R').supported === false, 'OANDA does NOT support 20R');
check(getFallbackTimeframe('BINANCE:BTCUSDT', '40R') === '15m', 'Switching from 40R to L1 symbol falls back to 15m');

const sorted = ['1D', '40R', '1m', '10R', '1s', '20R'].sort(
  (a, b) => getTimeframeSortOrder(a) - getTimeframeSortOrder(b)
);
check(sorted.join(',') === '1s,1m,1D,10R,20R,40R', `Sort order places time frames then 10R,20R,40R (got ${sorted.join(',')})`);

console.log('\n--- 2. ChangeIntervalModal Syntax Parsing ---');
const p1 = parseInterval('40r');
check(p1.isValid && p1.timeframe === '40R', 'parseInterval("40r") -> 40R');
const p2 = parseInterval('20 range');
check(p2.isValid && p2.timeframe === '20R', 'parseInterval("20 range") -> 20R');
const p3 = parseInterval('0R');
check(!p3.isValid, 'parseInterval("0R") rejected');

console.log('\n--- 3. Live Range Bar Merge (No 60s Bucketing / No False Gaps) ---');
const arr = [
  { time: 1700000000, open: 20000, high: 20010, low: 20000, close: 20010, volume: 10 },
];
const sameTip = mergeLiveCandleTick(
  arr,
  { time: 1700000000, open: 20000, high: 20010, low: 19999.75, close: 20002, volume: 12 },
  0
);
check(sameTip.action === 'update' && arr.length === 1 && arr[0].volume === 12, 'Same range bar timestamp updates tip cleanly');

const nextSubSecondBar = mergeLiveCandleTick(
  arr,
  { time: 1700000001, open: 20010.25, high: 20012, low: 20010.25, close: 20012, volume: 3 },
  0
);
check(
  nextSubSecondBar.action === 'update' &&
    arr.length === 2 &&
    arr[1].time === 1700000001 &&
    !nextSubSecondBar.needsCatchUp,
  'Sub-second bumped timestamp appends as second bar without 60s quantization'
);

const quietNightBar = mergeLiveCandleTick(
  arr,
  { time: 1700003600, open: 20012, high: 20015, low: 20012, close: 20015, volume: 2 },
  0
);
check(
  quietNightBar.action === 'update' && arr.length === 3 && quietNightBar.needsCatchUp === false,
  'Long quiet gap between Range bars does not trigger false live_gap catch-up'
);

console.log('\n--- 4. Range Bar Countdown Math ---');
check(
  formatRangeBarCountdown({ high: 20000, low: 20000, close: 20000 }, 40, 0.25) === '40T',
  'Fresh 40R bar shows 40T remaining'
);
check(
  formatRangeBarCountdown({ high: 20005, low: 20000, close: 20005 }, 40, 0.25) === '20T',
  'Half-filled 40R bar at high shows 20T remaining'
);
check(
  formatRangeBarCountdown({ high: 20005, low: 20000, close: 20002 }, 40, 0.25) === '28T',
  'Retraced close inside 40R bar shows closer boundary distance (28T down vs 32T up)'
);
check(
  formatRangeBarCountdown({ high: 20010, low: 20000, close: 20010 }, 40, 0.25) === '0T',
  'Full 40R bar at upper extreme shows 0T remaining'
);
check(
  computeRangeRemainingTicks({ high: 20000, low: 20000, close: 20000 }, 20, 0) === null,
  'Invalid tickSize returns null safely'
);

console.log(`\nPASSED: ${passed}, FAILED: 0`);
