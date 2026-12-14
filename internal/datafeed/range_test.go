package datafeed

import (
	"context"
	"math"
	"strings"
	"testing"
)

func TestParseRangeTicks(t *testing.T) {
	cases := []struct {
		in      string
		ticks   int
		isRange bool
	}{
		{"20R", 20, true},
		{"40R", 40, true},
		{"40r", 40, true},
		{" 100R ", 100, true},
		{"0R", 0, false},
		{"-10R", 0, false},
		{"15s", 0, false},
		{"1m", 0, false},
		{"R", 0, false},
	}

	for _, tc := range cases {
		ticks, ok := ParseRangeTicks(tc.in)
		if ok != tc.isRange || ticks != tc.ticks {
			t.Fatalf("ParseRangeTicks(%q) = (%d, %v); want (%d, %v)", tc.in, ticks, ok, tc.ticks, tc.isRange)
		}
	}
}

func TestBuildRangeCandlesAndFootprints_ExactRangeAndMonotonicTimes(t *testing.T) {
	// NQ contract: tickSize = 0.25, 20R => rangeSpan = 5.00 points, 40R => rangeSpan = 10.00 points
	// Simulate ticks occurring within the SAME second (1700000000), then a quiet jump (+10s later).
	ticks := []TickData{
		{Time: 1700000000, Price: 20000.00, Volume: 2, Side: TickSideBuy},
		{Time: 1700000000, Price: 20002.50, Volume: 3, Side: TickSideBuy},
		{Time: 1700000000, Price: 20005.00, Volume: 4, Side: TickSideBuy}, // H-L = 5.00 == 20*0.25 -> stays in bar 0
		{Time: 1700000000, Price: 20005.25, Volume: 5, Side: TickSideBuy}, // H-L = 5.25 > 5.00 -> opens bar 1 at 1700000001
		{Time: 1700000000, Price: 20000.25, Volume: 6, Side: TickSideSell},
		{Time: 1700000000, Price: 20000.00, Volume: 1, Side: TickSideSell}, // 20005.25 - 20000.00 = 5.25 > 5.00 -> opens bar 2 at 1700000002
		{Time: 1700000010, Price: 20001.00, Volume: 4, Side: TickSideBuy},  // 10s later -> fits in bar 2 (range 1.00)
	}

	candles20R := BuildRangeCandlesFromTicks(ticks, 20, 0.25)
	if len(candles20R) != 3 {
		t.Fatalf("expected 3 20R bars, got %d: %+v", len(candles20R), candles20R)
	}

	if candles20R[0].Open != 20000.00 || candles20R[0].High != 20005.00 || candles20R[0].Low != 20000.00 || candles20R[0].Close != 20005.00 || candles20R[0].Volume != 9 {
		t.Fatalf("unexpected bar 0: %+v", candles20R[0])
	}
	if candles20R[1].Time != 1700000001 || candles20R[1].Open != 20005.25 || candles20R[1].Low != 20000.25 || candles20R[1].Volume != 11 {
		t.Fatalf("unexpected bar 1: %+v", candles20R[1])
	}
	if candles20R[2].Time != 1700000002 || candles20R[2].Open != 20000.00 || candles20R[2].High != 20001.00 || candles20R[2].Close != 20001.00 || candles20R[2].Volume != 5 {
		t.Fatalf("unexpected bar 2: %+v", candles20R[2])
	}

	// Verify 40R (10.00 points): all those ticks fit within a single 40R bar (20005.25 - 20000.00 = 5.25 <= 10.00)
	candles40R := BuildRangeCandlesFromTicks(ticks, 40, 0.25)
	if len(candles40R) != 1 {
		t.Fatalf("expected 1 40R bar, got %d: %+v", len(candles40R), candles40R)
	}
	if math.Abs(candles40R[0].High-candles40R[0].Low-5.25) > 1e-6 {
		t.Fatalf("unexpected 40R range: %+v", candles40R[0])
	}

	// Verify Footprint matches Candles 1-for-1 on 20R
	fps20R := BuildRangeFootprintsFromTicks(ticks, "20R", 0.25)
	if len(fps20R) != len(candles20R) {
		t.Fatalf("footprint count %d != candle count %d", len(fps20R), len(candles20R))
	}
	for i := range candles20R {
		if fps20R[i].Time != candles20R[i].Time || fps20R[i].Candle.Volume != candles20R[i].Volume {
			t.Fatalf("mismatch at bar %d: fp=%+v candle=%+v", i, fps20R[i].Candle, candles20R[i])
		}
	}
}

type mockL1Provider struct{}

func (m *mockL1Provider) Name() string                  { return "MOCKL1" }
func (m *mockL1Provider) SupportedResolutions() []string { return []string{"1m", "5m"} }
func (m *mockL1Provider) GetHistory(ctx context.Context, symbol, resolution string, from, to int64, count int) ([]Candle, error) {
	return nil, nil
}
func (m *mockL1Provider) Search(ctx context.Context, query string) ([]SymbolInfo, error) {
	return nil, nil
}
func (m *mockL1Provider) Subscribe(ctx context.Context, symbol, resolution string, onCandle func(c Candle)) error {
	return nil
}
func (m *mockL1Provider) Unsubscribe(symbol, resolution string) error { return nil }

type mockL2Provider struct {
	mockL1Provider
	gotResolution string
}

func (m *mockL2Provider) Name() string             { return "MOCKL2" }
func (m *mockL2Provider) GetDataTier() DataTier    { return DataTierL2 }
func (m *mockL2Provider) GetHistory(ctx context.Context, symbol, resolution string, from, to int64, count int) ([]Candle, error) {
	m.gotResolution = resolution
	return []Candle{{Time: 1700000000, Open: 100, High: 110, Low: 100, Close: 110, Volume: 10}}, nil
}
func (m *mockL2Provider) SubscribeTicks(ctx context.Context, symbol string, onTick func(t TickData)) error {
	return nil
}
func (m *mockL2Provider) UnsubscribeTicks(symbol string) error { return nil }
func (m *mockL2Provider) SubscribeDepth(ctx context.Context, symbol string, onDepth func(d OrderBookDepth)) error {
	return nil
}
func (m *mockL2Provider) UnsubscribeDepth(symbol string) error { return nil }
func (m *mockL2Provider) GetFootprintHistory(ctx context.Context, symbol, resolution string, from, to int64, count int) ([]FootprintBar, error) {
	return nil, nil
}
func (m *mockL2Provider) SubscribeFootprint(ctx context.Context, symbol, resolution string, onFootprint func(f FootprintBar)) error {
	return nil
}
func (m *mockL2Provider) UnsubscribeFootprint(symbol, resolution string) error { return nil }

func TestCoordinatorRangeRequiresL2Provider(t *testing.T) {
	coord := NewCoordinator()
	coord.RegisterProvider(&mockL1Provider{})
	l2 := &mockL2Provider{}
	coord.RegisterProvider(l2)

	if _, err := coord.GetCandles(context.Background(), "MOCKL1:TEST", "40R", 0, 0, 100); err == nil || !strings.Contains(strings.ToLower(err.Error()), "level 2") {
		t.Fatalf("expected Level 2 error for L1 provider on 40R, got %v", err)
	}

	bars, err := coord.GetCandles(context.Background(), "MOCKL2:TEST", "40R", 0, 0, 100)
	if err != nil {
		t.Fatalf("expected L2 provider to serve 40R directly, got err: %v", err)
	}
	if len(bars) != 1 || l2.gotResolution != "40R" {
		t.Fatalf("unexpected L2 result: bars=%+v resolution=%q", bars, l2.gotResolution)
	}
}
