declare const process: { exit: (code: number) => never };

interface SentFrame {
  url: string;
  data: string;
}

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];
  static sentFrames: SentFrame[] = [];

  readonly url: string;
  readyState = MockWebSocket.CONNECTING;
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  closedCount = 0;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string): void {
    MockWebSocket.sentFrames.push({ url: this.url, data });
  }

  close(_code?: number, _reason?: string): void {
    this.closedCount++;
    this.readyState = MockWebSocket.CLOSED;
  }

  simulateOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.({} as Event);
  }

  simulateMessage(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  simulateError(): void {
    this.onerror?.({} as Event);
  }
}

Object.defineProperty(globalThis, 'WebSocket', {
  value: MockWebSocket,
  configurable: true,
});

import {
  TransportClient,
  computeReconnectDelayMs,
  type Candle,
  type IndicatorStreamUpdate,
  type TickData,
} from './client.ts';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string): void {
  totalTests++;
  if (!condition) {
    failedTests++;
    console.error(`  ❌ FAIL: ${message}`);
  } else {
    passedTests++;
    console.log(`  ✅ PASS: ${message}`);
  }
}

async function runTests(): Promise<void> {
  console.log('\n--- 1. EXPONENTIAL BACKOFF + JITTER ---');
  {
    const d0 = computeReconnectDelayMs(0);
    const d3 = computeReconnectDelayMs(3);
    const d10 = computeReconnectDelayMs(10);
    assert(d0 >= 800 && d0 <= 1200, `Attempt 0 delay within 1s +/- 20% (${d0}ms)`);
    assert(d3 >= 6400 && d3 <= 9600, `Attempt 3 delay within 8s +/- 20% (${d3}ms)`);
    assert(d10 <= 30000, `Attempt 10 delay capped at 30s (${d10}ms)`);
  }

  console.log('\n--- 2. /ws COALESCING, IDLE CLOSE & ERROR RECOVERY ---');
  {
    MockWebSocket.instances = [];
    MockWebSocket.sentFrames = [];
    const client = new TransportClient();

    const received: Candle[] = [];
    const unsub = client.subscribeLiveKline('BINANCE:BTCUSDT', '1m', (c) => {
      received.push(c);
    });

    assert(MockWebSocket.instances.length === 1, 'Creates 1 WebSocket for /ws');
    const ws = MockWebSocket.instances[0];

    // Simulate error while connecting -> should reset connecting flag cleanly
    ws.simulateError();
    ws.simulateOpen();

    // Burst of 3 ticks on time=1000 and 1 tick on time=1060 in same microtask
    ws.simulateMessage({
      type: 'candle',
      symbol: 'BINANCE:BTCUSDT',
      resolution: '1m',
      candle: { time: 1000, open: 100, high: 101, low: 99, close: 100.5, volume: 10 },
    });
    ws.simulateMessage({
      type: 'candle',
      symbol: 'BINANCE:BTCUSDT',
      resolution: '1m',
      candle: { time: 1000, open: 100, high: 102, low: 99, close: 101.5, volume: 12 },
    });
    ws.simulateMessage({
      type: 'candle',
      symbol: 'BINANCE:BTCUSDT',
      resolution: '1m',
      candle: { time: 1060, open: 101.5, high: 103, low: 101, close: 102.5, volume: 4 },
    });

    await new Promise((r) => setTimeout(r, 10));

    assert(received.length === 2, `Coalesced 2 ticks at t=1000 and kept t=1060 (got ${received.length})`);
    assert(received[0]?.close === 101.5, 'Latest tick for t=1000 delivered');
    assert(received[1]?.time === 1060, 'New bar t=1060 preserved');

    unsub();
    assert(ws.closedCount === 1, 'Closes /ws cleanly when all subscribers unsubscribe');
  }

  console.log('\n--- 3. SHARED MULTIPLEXED /ws/indicators ---');
  {
    MockWebSocket.instances = [];
    MockWebSocket.sentFrames = [];
    const client = new TransportClient();

    const updatesA: IndicatorStreamUpdate[] = [];
    const updatesB: IndicatorStreamUpdate[] = [];

    const unsubA = client.subscribeIndicatorStream({
      symbol: 'BINANCE:BTCUSDT',
      resolution: '15m',
      indicators: [{ instanceId: 'ind_a', indicatorId: 'sma', inputs: { period: 20 } }],
      onUpdate: (u) => updatesA.push(u),
    });

    const unsubB = client.subscribeIndicatorStream({
      symbol: 'BINANCE:BTCUSDT',
      resolution: '15m',
      indicators: [{ instanceId: 'ind_b', indicatorId: 'ema', inputs: { period: 50 } }],
      onUpdate: (u) => updatesB.push(u),
    });

    assert(
      MockWebSocket.instances.length === 1,
      `Multiplexes two indicator panes over 1 /ws/indicators socket (got ${MockWebSocket.instances.length})`
    );
    const indWs = MockWebSocket.instances[0];
    indWs.simulateOpen();

    indWs.simulateMessage({
      type: 'indicator_update',
      symbol: 'BINANCE:BTCUSDT',
      resolution: '15m',
      time: 1000,
      plots: {
        ind_a: { sma: 50100 },
        ind_b: { ema: 49900 },
      },
    });

    assert(updatesA.length === 1 && updatesA[0].plots.ind_a?.sma === 50100, 'Pane A receives ind_a');
    assert(!updatesA[0].plots.ind_b, 'Pane A does not receive ind_b');
    assert(updatesB.length === 1 && updatesB[0].plots.ind_b?.ema === 49900, 'Pane B receives ind_b');

    unsubA();
    assert(indWs.closedCount === 0, 'Socket remains open while Pane B is subscribed');
    const unsubFrames = MockWebSocket.sentFrames.filter((f) => f.data.includes('indicator_unsubscribe'));
    assert(
      unsubFrames.length === 1 && unsubFrames[0].data.includes('ind_a'),
      'Sends targeted indicator_unsubscribe for ind_a'
    );

    unsubB();
    assert(indWs.closedCount === 1, 'Closes /ws/indicators socket when last subscriber unsubscribes');
  }

  console.log('\n--- 4. /ws RAW TRADE TICK STREAMING (NON-COALESCING) ---');
  {
    MockWebSocket.instances = [];
    MockWebSocket.sentFrames = [];
    const client = new TransportClient();

    const receivedTicks: TickData[] = [];
    const unsub = client.subscribeTicks('BINANCE:BTCUSDT', (tick) => {
      receivedTicks.push(tick);
    });

    assert(MockWebSocket.instances.length === 1, 'Creates 1 WebSocket for /ws tick subscription');
    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();

    const subFrames = MockWebSocket.sentFrames.filter((f) => f.data.includes('subscribe_ticks'));
    assert(
      subFrames.length === 1 && subFrames[0].data.includes('BINANCE:BTCUSDT'),
      'Sends subscribe_ticks frame on open'
    );

    ws.simulateMessage({
      type: 'tick',
      symbol: 'BINANCE:BTCUSDT',
      tick: { time: 1700000000, time_nano: 1700000000100000000, price: 50000, volume: 12, side: 'buy', order_id: 'o1' },
    });
    ws.simulateMessage({
      type: 'tick',
      symbol: 'BINANCE:BTCUSDT',
      tick: { time: 1700000000, time_nano: 1700000000102000000, price: 50000, volume: 18, side: 'buy', order_id: 'o2' },
    });
    ws.simulateMessage({
      type: 'tick',
      symbol: 'BINANCE:BTCUSDT',
      tick: { time: 1700000000, time_nano: 1700000000102000000, price: 49999.5, volume: 30, side: 'sell', order_id: 'o3' },
    });

    await new Promise((r) => setTimeout(r, 10));

    assert(receivedTicks.length === 3, `Preserves all 3 raw ticks without coalescing (got ${receivedTicks.length})`);
    assert(receivedTicks[0]?.volume === 12 && receivedTicks[1]?.volume === 18 && receivedTicks[2]?.side === 'sell', 'Preserves order and payload fields of buffered ticks');

    unsub();
    const unsubFrames = MockWebSocket.sentFrames.filter((f) => f.data.includes('unsubscribe_ticks'));
    assert(
      unsubFrames.length === 1 && unsubFrames[0].data.includes('BINANCE:BTCUSDT'),
      'Sends unsubscribe_ticks frame on unsubscribe'
    );
    assert(ws.closedCount === 1, 'Closes /ws cleanly when last tick subscriber unsubscribes');
  }

  console.log('\n--- 5. /ws OPT-IN FOOTPRINT & RAW NON-COALESCING DEPTH STREAMING ---');
  {
    MockWebSocket.instances = [];
    MockWebSocket.sentFrames = [];
    const client = new TransportClient();

    const fpReceived: unknown[] = [];
    const depthReceived: number[] = [];
    const unsubFp = client.subscribeFootprint('DATABRIDGE:ENQZ26', '5m', (fp) => {
      fpReceived.push(fp);
    });
    const unsubDepth = client.subscribeDepth('DATABRIDGE:ENQZ26', (d) => {
      depthReceived.push(d.time_ms ?? d.time);
    });

    const ws = MockWebSocket.instances[0];
    ws.simulateOpen();

    const subFpFrames = MockWebSocket.sentFrames.filter((f) => f.data.includes('"subscribe_footprint"'));
    const subCandleFrames = MockWebSocket.sentFrames.filter((f) => f.data.includes('"subscribe"'));
    assert(subFpFrames.length === 1 && subFpFrames[0].data.includes('DATABRIDGE:ENQZ26'), 'Sends explicit subscribe_footprint action');
    assert(subCandleFrames.length === 0, 'Does not conflate subscribeFootprint with plain candle subscribe');

    ws.simulateMessage({
      type: 'depth',
      symbol: 'DATABRIDGE:ENQZ26',
      depth: { symbol: 'DATABRIDGE:ENQZ26', time: 1700000001, time_ms: 1700000001100, bids: [{ price: 26600, size: 5 }], asks: [] },
    });
    ws.simulateMessage({
      type: 'depth',
      symbol: 'DATABRIDGE:ENQZ26',
      depth: { symbol: 'DATABRIDGE:ENQZ26', time: 1700000001, time_ms: 1700000001250, bids: [{ price: 26600.25, size: 7 }], asks: [] },
    });
    ws.simulateMessage({
      type: 'footprint',
      symbol: 'DATABRIDGE:ENQZ26',
      resolution: '5m',
      footprint: { time: 1700000000, open: 26600, high: 26601, low: 26599, close: 26600.5, total_volume: 12, levels: [] },
    });

    assert(depthReceived.length === 2 && depthReceived[0] === 1700000001100 && depthReceived[1] === 1700000001250, `Delivers all raw L2 depth snapshots immediately without dropping intermediate frames (got ${depthReceived.length})`);

    await new Promise((r) => setTimeout(r, 10));
    assert(fpReceived.length === 1, 'Delivers footprint update when subscribeFootprint is active');

    unsubFp();
    const unsubFpFrames = MockWebSocket.sentFrames.filter((f) => f.data.includes('"unsubscribe_footprint"'));
    assert(unsubFpFrames.length === 1, 'Sends explicit unsubscribe_footprint action');

    unsubDepth();
    assert(ws.closedCount === 1, 'Closes /ws cleanly when footprint and depth unsubscribe');
  }
  console.log('\n========================================');
  console.log(`TOTAL TESTS: ${totalTests}`);
  console.log(`PASSED: ${passedTests}`);
  console.log(`FAILED: ${failedTests}`);
  console.log('========================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

void runTests();
