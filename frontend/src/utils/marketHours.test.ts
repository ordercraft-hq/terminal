declare const process: { exit: (code: number) => never };

import { getMarketStatus } from './marketHours.ts';

let passed = 0;
let failed = 0;

function assertEqual(actual: boolean, expected: boolean, label: string): void {
  if (actual !== expected) {
    failed++;
    console.error(`FAIL: ${label} (got ${actual}, expected ${expected})`);
  } else {
    passed++;
  }
}

// 1. Crypto & CME 24/7 crypto futures stay open on weekends and daily breaks
const sat = new Date('2026-12-05T14:00:00Z');
assertEqual(getMarketStatus('BINANCE:BTCUSDT', sat).isOpen, true, 'BINANCE:BTCUSDT on Saturday');
assertEqual(getMarketStatus('ALPACA:BTC/USD', sat).isOpen, true, 'ALPACA:BTC/USD on Saturday');
assertEqual(getMarketStatus('DATABRIDGE:CME:MBT', sat).isOpen, true, 'DATABRIDGE:CME:MBT on Saturday');
assertEqual(getMarketStatus('DATABRIDGE:CME:MBT', sat).isOpen, true, 'DATABRIDGE:CME:MBT on Saturday');

// 2. U.S. Equities (ALPACA) follow 23/5 ET schedule across EST and EDT
assertEqual(getMarketStatus('ALPACA:AAPL', new Date('2026-12-07T01:59:00Z')).isOpen, false, 'ALPACA Sun 20:59 EST closed');
assertEqual(getMarketStatus('ALPACA:AAPL', new Date('2026-12-07T02:00:00Z')).isOpen, true, 'ALPACA Sun 21:00 EST open');
assertEqual(getMarketStatus('ALPACA:AAPL', new Date('2026-12-08T01:30:00Z')).isOpen, false, 'ALPACA Mon 20:30 EST break closed');
assertEqual(getMarketStatus('ALPACA:AAPL', new Date('2026-12-08T02:00:00Z')).isOpen, true, 'ALPACA Mon 21:00 EST reopened');
assertEqual(getMarketStatus('ALPACA:AAPL', new Date('2026-12-12T00:59:00Z')).isOpen, true, 'ALPACA Fri 19:59 EST open');
assertEqual(getMarketStatus('ALPACA:AAPL', new Date('2026-12-12T01:00:00Z')).isOpen, false, 'ALPACA Fri 20:00 EST closed');
assertEqual(getMarketStatus('ALPACA:NVDA', new Date('2026-07-08T00:30:00Z')).isOpen, false, 'ALPACA Tue 20:30 EDT break closed');
assertEqual(getMarketStatus('ALPACA:NVDA', new Date('2026-07-07T23:30:00Z')).isOpen, true, 'ALPACA Tue 19:30 EDT open');

// 3. CME Futures & Index CFDs follow 23/5 ET (5-6 PM ET break)
assertEqual(getMarketStatus('DATABRIDGE:CME:NQ', new Date('2026-12-06T22:59:00Z')).isOpen, false, 'CME Sun 17:59 EST closed');
assertEqual(getMarketStatus('DATABRIDGE:CME:NQ', new Date('2026-12-06T23:00:00Z')).isOpen, true, 'CME Sun 18:00 EST open');
assertEqual(getMarketStatus('DATABRIDGE:CME:NQ', new Date('2026-12-07T22:30:00Z')).isOpen, false, 'CME Mon 17:30 EST break closed');
assertEqual(getMarketStatus('OANDA:NAS100_USD', new Date('2026-12-07T22:30:00Z')).isOpen, false, 'CFD Mon 17:30 EST break closed');
assertEqual(getMarketStatus('DATABRIDGE:CME:NQ', new Date('2026-12-07T23:00:00Z')).isOpen, true, 'CME Mon 18:00 EST reopened');

// 4. Spot FX (OANDA) runs Sun 5 PM ET to Fri 5 PM ET without daily halt
assertEqual(getMarketStatus('OANDA:EUR_USD', new Date('2026-12-07T22:30:00Z')).isOpen, true, 'FX Mon 17:30 EST open');
assertEqual(getMarketStatus('OANDA:EUR_USD', new Date('2026-12-11T22:00:00Z')).isOpen, false, 'FX Fri 17:00 EST closed');

console.log(`marketHours.test.ts: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
