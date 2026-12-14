package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ordercraft-hq/terminal/internal/datafeed"
	"github.com/ordercraft-hq/terminal/internal/datafeed/providers"
	"github.com/ordercraft-hq/terminal/internal/indicators/wickra"
)

type mockDepthProvider struct {
	dummyProvider
	depthSubscribed       atomic.Bool
	depthUnsubscribed     atomic.Bool
	footprintSubscribed   atomic.Bool
	footprintUnsubscribed atomic.Bool
	mu                    sync.Mutex
	onDepth               func(d datafeed.OrderBookDepth)
	snapshot              datafeed.OrderBookDepth
}

func (m *mockDepthProvider) Name() string {
	return "DATABRIDGE"
}

func (m *mockDepthProvider) GetDataTier() datafeed.DataTier {
	return datafeed.DataTierL2
}

func (m *mockDepthProvider) SubscribeTicks(ctx context.Context, symbol string, onTick func(t datafeed.TickData)) error {
	return nil
}

func (m *mockDepthProvider) UnsubscribeTicks(symbol string) error {
	return nil
}

func (m *mockDepthProvider) GetFootprintHistory(ctx context.Context, symbol, resolution string, from, to int64, count int) ([]datafeed.FootprintBar, error) {
	return nil, nil
}

func (m *mockDepthProvider) GetDepth(ctx context.Context, symbol string, levels int) (datafeed.OrderBookDepth, error) {
	return m.snapshot, nil
}

func (m *mockDepthProvider) SubscribeFootprint(ctx context.Context, symbol, resolution string, onFp func(fp datafeed.FootprintBar)) error {
	m.footprintSubscribed.Store(true)
	return nil
}

func (m *mockDepthProvider) UnsubscribeFootprint(symbol, resolution string) error {
	m.footprintUnsubscribed.Store(true)
	return nil
}

func (m *mockDepthProvider) SubscribeDepth(ctx context.Context, symbol string, onDepth func(d datafeed.OrderBookDepth)) error {
	m.depthSubscribed.Store(true)
	m.mu.Lock()
	m.onDepth = onDepth
	m.mu.Unlock()
	return nil
}

func (m *mockDepthProvider) UnsubscribeDepth(symbol string) error {
	m.depthUnsubscribed.Store(true)
	return nil
}

type failingWasmEngine struct {
	*MockIndicatorEngine
	evalCalled atomic.Bool
}

func (f *failingWasmEngine) Evaluate(ctx context.Context, candles []wickra.CandleData, configs []wickra.EvalIndicatorInstance) ([]wickra.EvalResult, error) {
	f.evalCalled.Store(true)
	return f.MockIndicatorEngine.Evaluate(ctx, candles, configs)
}

func TestDataBridgeProviderGetDepthAndServerEndpoint(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/depth" {
			http.NotFound(w, r)
			return
		}
		if r.URL.Query().Get("symbol") != "ENQZ26" {
			t.Errorf("unexpected symbol query: %q", r.URL.Query().Get("symbol"))
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"symbol": "ENQZ26",
			"time":   1732700000,
			"bids":   [][]float64{{26630.0, 42}},
			"asks":   [][]float64{{26635.0, 31}},
		})
	}))
	defer ts.Close()

	t.Setenv("BRIDGE_HTTP_URL", ts.URL)
	dbp := providers.NewDataBridgeProvider()
	depth, err := dbp.GetDepth(context.Background(), "ENQZ26", 10)
	if err != nil {
		t.Fatalf("DataBridgeProvider.GetDepth error: %v", err)
	}
	if len(depth.Bids) != 1 || depth.Bids[0].Price != 26630.0 || depth.Bids[0].Size != 42 {
		t.Fatalf("unexpected bids: %+v", depth.Bids)
	}
	if len(depth.Asks) != 1 || depth.Asks[0].Price != 26635.0 || depth.Asks[0].Size != 31 {
		t.Fatalf("unexpected asks: %+v", depth.Asks)
	}

	coord := datafeed.NewCoordinator()
	coord.RegisterProvider(dbp)
	srv := &Server{coordinator: coord}

	req := httptest.NewRequest(http.MethodGet, "/api/datafeed/depth?symbol=DATABRIDGE:ENQZ26&levels=15", nil)
	rec := httptest.NewRecorder()
	srv.handleGetDepth(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected HTTP 200, got %d (%s)", rec.Code, rec.Body.String())
	}
	var body struct {
		Symbol string                   `json:"symbol"`
		Time   int64                    `json:"time"`
		Bids   []datafeed.OrderBookLevel `json:"bids"`
		Asks   []datafeed.OrderBookLevel `json:"asks"`
		Status string                   `json:"s"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal error: %v", err)
	}
	if body.Status != "ok" || body.Symbol != "DATABRIDGE:ENQZ26" || len(body.Bids) != 1 || len(body.Asks) != 1 {
		t.Fatalf("unexpected handleGetDepth JSON response: %+v", body)
	}
}

func TestStreamHubDepthSubscriptionAndBroadcast(t *testing.T) {
	coord := datafeed.NewCoordinator()
	mp := &mockDepthProvider{
		snapshot: datafeed.OrderBookDepth{
			Symbol: "ENQZ26",
			Time:   1732700100,
			Bids:   []datafeed.OrderBookLevel{{Price: 26625.0, Size: 55}},
			Asks:   []datafeed.OrderBookLevel{{Price: 26640.0, Size: 66}},
		},
	}
	coord.RegisterProvider(mp)

	hub := NewStreamHub(coord)
	defer hub.Close()

	client := &HubClient{
		hub:       hub,
		subs:      make(map[string]bool),
		depthSubs: make(map[string]bool),
		send:      make(chan []byte, 16),
		done:      make(chan struct{}),
	}

	hub.mu.Lock()
	hub.clients[client] = true
	hub.mu.Unlock()

	hub.subscribeDepth(client, "DATABRIDGE:ENQZ26")

	deadline := time.Now().Add(500 * time.Millisecond)
	for !mp.depthSubscribed.Load() && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if !mp.depthSubscribed.Load() {
		t.Fatalf("expected mockDepthProvider.SubscribeDepth to be called")
	}

	select {
	case msg := <-client.send:
		var env map[string]interface{}
		if err := json.Unmarshal(msg, &env); err != nil {
			t.Fatalf("unmarshal snapshot msg failed: %v", err)
		}
		if env["type"] != "depth" || env["symbol"] != "DATABRIDGE:ENQZ26" {
			t.Fatalf("unexpected snapshot envelope: %+v", env)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("timed out waiting for initial depth snapshot on HubClient")
	}

	mp.mu.Lock()
	cb := mp.onDepth
	mp.mu.Unlock()
	if cb == nil {
		t.Fatalf("expected onDepth callback to be registered")
	}
	cb(datafeed.OrderBookDepth{
		Symbol: "ENQZ26",
		Time:   1732700105,
		Bids:   []datafeed.OrderBookLevel{{Price: 26620.0, Size: 120}},
		Asks:   []datafeed.OrderBookLevel{{Price: 26645.0, Size: 90}},
	})

	select {
	case msg := <-client.send:
		var env map[string]interface{}
		if err := json.Unmarshal(msg, &env); err != nil {
			t.Fatalf("unmarshal broadcast msg failed: %v", err)
		}
		if env["type"] != "depth" {
			t.Fatalf("expected type=depth, got %v", env["type"])
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatalf("timed out waiting for BroadcastDepth message")
	}

	hub.unsubscribeDepth(client, "DATABRIDGE:ENQZ26")
	time.Sleep(50 * time.Millisecond)
	if !mp.depthUnsubscribed.Load() {
		t.Fatalf("expected mockDepthProvider.UnsubscribeDepth when last subscriber leaves")
	}
}

func TestUnifiedEngineBypassesClientPrimitives(t *testing.T) {
	wasmSpy := &failingWasmEngine{MockIndicatorEngine: NewMockIndicatorEngine()}
	eng := NewUnifiedIndicatorEngine(wasmSpy, nil, nil)

	candles := []wickra.CandleData{
		{Time: 1732700000, Open: 26600, High: 26620, Low: 26590, Close: 26615, Volume: 100},
		{Time: 1732700060, Open: 26615, High: 26640, Low: 26610, Close: 26630, Volume: 120},
	}

	results, err := eng.Evaluate(context.Background(), candles, []wickra.EvalIndicatorInstance{
		{
			InstanceID:  "kzp-1",
			IndicatorID: "wickra.kzp",
			Inputs:      map[string]interface{}{"sessionLimit": 3},
		},
		{
			InstanceID:  "fp-imb-1",
			IndicatorID: "wickra.footprint_imbalance_chart",
			Inputs:      map[string]interface{}{"minStackCount": 2},
		},
		{
			InstanceID:  "fvg-ifvg-1",
			IndicatorID: "wickra.fvg_ifvg",
			Inputs:      map[string]interface{}{"showLastFvgs": 1, "gexConfluence": true, "orderflowConfluence": false},
		},
		{
			InstanceID:  "big-trades-1",
			IndicatorID: "wickra.big_trades",
			Inputs:      map[string]interface{}{"minTradeSize": 25},
		},
	})
	if err != nil {
		t.Fatalf("Evaluate bypassed client-primitive indicators returned error: %v", err)
	}
	if wasmSpy.evalCalled.Load() {
		t.Fatalf("expected client-side primitive indicators to bypass WASM Evaluate")
	}
	if len(results) != 4 || results[0].InstanceID != "kzp-1" || len(results[0].Plots) != 0 ||
		results[1].InstanceID != "fp-imb-1" || len(results[1].Plots) != 0 ||
		results[2].InstanceID != "fvg-ifvg-1" || len(results[2].Plots) != 0 ||
		results[3].InstanceID != "big-trades-1" || len(results[3].Plots) != 0 {
		t.Fatalf("unexpected bypassed EvalResult: %+v", results)
	}

	// Verify built-in wickra catalog exposes client-primitive indicators
	cat := wickra.DefaultCatalog()
	if _, ok := cat.GetByID("wickra.kzp"); !ok {
		t.Fatalf("expected wickra.kzp in wickra.DefaultCatalog()")
	}
	if _, ok := cat.GetByID("wickra.footprint_imbalance_chart"); !ok {
		t.Fatalf("expected wickra.footprint_imbalance_chart in wickra.DefaultCatalog()")
	}
	if _, ok := cat.GetByID("wickra.fvg_ifvg"); !ok {
		t.Fatalf("expected wickra.fvg_ifvg in wickra.DefaultCatalog()")
	}
	if _, ok := cat.GetByID("wickra.big_trades"); !ok {
		t.Fatalf("expected wickra.big_trades in wickra.DefaultCatalog()")
	}
}


func TestStreamHubTickBroadcastAndBuffer(t *testing.T) {
	coord := datafeed.NewCoordinator()
	hub := NewStreamHub(coord)
	defer hub.Close()

	client := &HubClient{
		hub:       hub,
		tickSubs:  make(map[string]bool),
		send:      make(chan []byte, 16),
		done:      make(chan struct{}),
	}

	hub.mu.Lock()
	hub.clients[client] = true
	hub.mu.Unlock()

	sym := "DATABRIDGE:ENQZ26"
	hub.subscribeTicks(client, sym)

	hub.BroadcastTick(sym, datafeed.TickData{
		Time:     1732700000,
		TimeNano: 1732700000123000000,
		Price:    26815.5,
		Volume:   30,
		Side:     datafeed.TickSideBuy,
	})

	select {
	case raw := <-client.send:
		var msg map[string]interface{}
		if err := json.Unmarshal(raw, &msg); err != nil {
			t.Fatalf("failed to unmarshal tick broadcast: %v", err)
		}
		if msg["type"] != "tick" || msg["symbol"] != sym {
			t.Fatalf("unexpected tick broadcast payload: %+v", msg)
		}
	default:
		t.Fatalf("expected tick broadcast message on subscribed client")
	}

	buf := hub.GetBufferedTicks(sym, 0, 0, 100)
	if len(buf) != 1 || buf[0].Volume != 30 || buf[0].Side != datafeed.TickSideBuy {
		t.Fatalf("unexpected buffered ticks: %+v", buf)
	}

	hub.unsubscribeTicks(client, sym)
	hub.BroadcastTick(sym, datafeed.TickData{
		Time:     1732700001,
		TimeNano: 1732700001000000000,
		Price:    26816.0,
		Volume:   40,
		Side:     datafeed.TickSideSell,
	})
	select {
	case raw := <-client.send:
		t.Fatalf("expected no tick broadcast after unsubscribe, got %s", string(raw))
	default:
	}
}

func TestStreamHubDepthBufferAndHeatmapEndpoint(t *testing.T) {
	coord := datafeed.NewCoordinator()
	mp := &mockDepthProvider{
		snapshot: datafeed.OrderBookDepth{
			Symbol: "DATABRIDGE:ENQZ26",
			Time:   time.Now().Unix(),
			Bids:   []datafeed.OrderBookLevel{{Price: 26810.0, Size: 55}},
			Asks:   []datafeed.OrderBookLevel{{Price: 26810.25, Size: 38}},
		},
	}
	coord.RegisterProvider(mp)

	hub := NewStreamHub(coord)
	defer hub.Close()
	srv := &Server{
		coordinator: coord,
		streamHub:   hub,
	}

	sym := "DATABRIDGE:ENQZ26"
	nowMs := time.Now().UnixMilli()

	// Broadcast two depth frames spaced > minDepthBufferStepMs apart
	hub.BroadcastDepth(sym, datafeed.OrderBookDepth{
		Symbol: sym,
		Time:   (nowMs - 1000) / 1000,
		TimeMs: nowMs - 1000,
		Bids:   []datafeed.OrderBookLevel{{Price: 26810.0, Size: 50}},
		Asks:   []datafeed.OrderBookLevel{{Price: 26810.25, Size: 30}},
	})
	hub.BroadcastDepth(sym, datafeed.OrderBookDepth{
		Symbol: sym,
		Time:   nowMs / 1000,
		TimeMs: nowMs,
		Bids:   []datafeed.OrderBookLevel{{Price: 26810.0, Size: 65}},
		Asks:   []datafeed.OrderBookLevel{{Price: 26810.25, Size: 42}},
	})

	bufferedDepth := hub.GetBufferedDepth(sym, 0, 0, 100)
	if len(bufferedDepth) != 2 {
		t.Fatalf("expected 2 buffered depth frames, got %d", len(bufferedDepth))
	}

	// Broadcast a tick so /api/datafeed/heatmap returns ticks too
	hub.BroadcastTick(sym, datafeed.TickData{
		Time:     nowMs / 1000,
		TimeNano: nowMs * 1_000_000,
		Price:    26810.25,
		Volume:   25,
		Side:     datafeed.TickSideBuy,
	})

	req := httptest.NewRequest(http.MethodGet, "/api/datafeed/heatmap?symbol=DATABRIDGE:ENQZ26&window=3600", nil)
	w := httptest.NewRecorder()
	srv.handleGetHeatmapHistory(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected HTTP 200, got %d: %s", w.Code, w.Body.String())
	}

	var resp struct {
		S            string              `json:"s"`
		Symbol       string              `json:"symbol"`
		ServerTimeMs int64               `json:"server_time_ms"`
		Depths       []HeatmapDepthFrame `json:"depths"`
		Ticks        []datafeed.TickData `json:"ticks"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("failed to parse heatmap JSON: %v", err)
	}
	if resp.S != "ok" || resp.Symbol != sym {
		t.Fatalf("unexpected heatmap metadata: %+v", resp)
	}
	if len(resp.Depths) != 2 || len(resp.Ticks) != 1 {
		t.Fatalf("expected 2 depths and 1 tick, got %d depths, %d ticks", len(resp.Depths), len(resp.Ticks))
	}
}

func TestStreamHubFootprintOptInIsolation(t *testing.T) {
	coord := datafeed.NewCoordinator()
	mp := &mockDepthProvider{}
	coord.RegisterProvider(mp)

	hub := NewStreamHub(coord)
	defer hub.Close()

	candleClient := &HubClient{
		hub:           hub,
		subs:          make(map[string]bool),
		footprintSubs: make(map[string]bool),
		send:          make(chan []byte, 16),
		done:          make(chan struct{}),
	}
	fpClient := &HubClient{
		hub:           hub,
		subs:          make(map[string]bool),
		footprintSubs: make(map[string]bool),
		send:          make(chan []byte, 16),
		done:          make(chan struct{}),
	}

	hub.mu.Lock()
	hub.clients[candleClient] = true
	hub.clients[fpClient] = true
	hub.mu.Unlock()

	sym := "DATABRIDGE:ENQZ26"
	hub.subscribe(candleClient, sym, "5m")
	time.Sleep(40 * time.Millisecond)
	if mp.footprintSubscribed.Load() {
		t.Fatal("expected plain candle subscribe NOT to start SubscribeFootprint on provider")
	}

	fpBar := datafeed.FootprintBar{
		Time:       1732700100,
		Resolution: "5m",
		Candle:     datafeed.Candle{Time: 1732700100, Open: 26600, High: 26610, Low: 26595, Close: 26605, Volume: 50},
	}
	hub.BroadcastFootprint(sym, "5m", fpBar)
	select {
	case msg := <-candleClient.send:
		t.Fatalf("expected candle-only client not to receive footprint broadcast, got %s", string(msg))
	default:
	}

	hub.subscribeFootprint(fpClient, sym, "5m")
	deadline := time.Now().Add(500 * time.Millisecond)
	for time.Now().Before(deadline) && !mp.footprintSubscribed.Load() {
		time.Sleep(10 * time.Millisecond)
	}
	if !mp.footprintSubscribed.Load() {
		t.Fatal("expected subscribeFootprint to invoke provider.SubscribeFootprint")
	}

	hub.BroadcastFootprint(sym, "5m", fpBar)
	select {
	case raw := <-fpClient.send:
		var env map[string]interface{}
		if err := json.Unmarshal(raw, &env); err != nil {
			t.Fatalf("failed to unmarshal footprint payload: %v", err)
		}
		if env["type"] != "footprint" {
			t.Fatalf("expected type=footprint, got %v", env["type"])
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("timed out waiting for footprint broadcast on footprint-subscribed client")
	}

	select {
	case msg := <-candleClient.send:
		t.Fatalf("expected candle-only client still not to receive footprint broadcast, got %s", string(msg))
	default:
	}

	hub.unsubscribeFootprint(fpClient, sym, "5m")
	deadline = time.Now().Add(500 * time.Millisecond)
	for time.Now().Before(deadline) && !mp.footprintUnsubscribed.Load() {
		time.Sleep(10 * time.Millisecond)
	}
	if !mp.footprintUnsubscribed.Load() {
		t.Fatal("expected unsubscribeFootprint to invoke provider.UnsubscribeFootprint")
	}

	// Verify Broadcast ignores zero-price bars and heals missing Open from Close cleanly
	hub.Broadcast(sym, "5m", datafeed.Candle{Time: 1732700400, Open: 0, High: 0, Low: 0, Close: 0})
	select {
	case msg := <-candleClient.send:
		t.Fatalf("expected Broadcast to drop zero-Close bar, got %s", string(msg))
	default:
	}

	hub.Broadcast(sym, "5m", datafeed.Candle{Time: 1732700400, Open: 0, High: 0, Low: 0, Close: 26715.0})
	select {
	case raw := <-candleClient.send:
		var env struct {
			Candle datafeed.Candle `json:"candle"`
		}
		if err := json.Unmarshal(raw, &env); err != nil {
			t.Fatalf("unmarshal normalized candle failed: %v", err)
		}
		if env.Candle.Open != 26715.0 || env.Candle.Low != 26715.0 || env.Candle.High != 26715.0 {
			t.Fatalf("expected zero Open/High/Low normalized to Close 26715, got %+v", env.Candle)
		}
	case <-time.After(200 * time.Millisecond):
		t.Fatal("timed out waiting for normalized Broadcast candle")
	}
}
