package datafeed

import (
	"testing"
	"time"
)

func TestResolutionToSeconds(t *testing.T) {
	cases := []struct {
		input    string
		expected int64
	}{
		{"1s", 1},
		{"5s", 5},
		{"15s", 15},
		{"30s", 30},
		{"1m", 60},
		{"3m", 180},
		{"5m", 300},
		{"15m", 900},
		{"30m", 1800},
		{"45m", 2700},
		{"1h", 3600},
		{"2h", 7200},
		{"4h", 14400},
		{"1D", 86400},
		{"1W", 604800},
		{"1M", 2592000},
	}

	for _, tc := range cases {
		actual := ResolutionToSeconds(tc.input)
		if actual != tc.expected {
			t.Errorf("ResolutionToSeconds(%q) = %d; want %d", tc.input, actual, tc.expected)
		}
	}
}

func TestAggregateCandles(t *testing.T) {
	// 3 consecutive 1-minute bars
	bars := []Candle{
		{Time: 180, Open: 100, High: 105, Low: 99, Close: 103, Volume: 10},
		{Time: 240, Open: 103, High: 108, Low: 102, Close: 107, Volume: 15},
		{Time: 300, Open: 107, High: 110, Low: 106, Close: 109, Volume: 20},
	}

	// Aggregate into a 3-minute bar (180 seconds duration)
	// Bucket for Time: 180..359 will be bucket 180
	agg := AggregateCandles(bars, 180)
	if len(agg) != 1 {
		t.Fatalf("Expected 1 aggregated candle, got %d", len(agg))
	}

	c := agg[0]
	if c.Time != 180 {
		t.Errorf("Expected bucket time 180, got %d", c.Time)
	}
	if c.Open != 100 {
		t.Errorf("Expected Open 100, got %f", c.Open)
	}
	if c.High != 110 {
		t.Errorf("Expected High 110, got %f", c.High)
	}
	if c.Low != 99 {
		t.Errorf("Expected Low 99, got %f", c.Low)
	}
	if c.Close != 109 {
		t.Errorf("Expected Close 109, got %f", c.Close)
	}
	if c.Volume != 45 {
		t.Errorf("Expected Volume 45, got %f", c.Volume)
	}
}

func TestLiveAggregator(t *testing.T) {
	agg := NewLiveAggregator("1m")

	// Tick 1
	c1 := agg.UpdateTick(100.0, 65)
	if c1.Time != 60 || c1.Open != 100 || c1.Close != 100 {
		t.Errorf("Unexpected c1: %+v", c1)
	}

	// Tick 2 (higher)
	c2 := agg.UpdateTick(105.0, 75)
	if c2.High != 105 || c2.Close != 105 || c2.Volume != 2 {
		t.Errorf("Unexpected c2: %+v", c2)
	}

	// Tick 3 (lower)
	c3 := agg.UpdateTick(98.0, 85)
	if c3.Low != 98 || c3.Close != 98 || c3.Volume != 3 {
		t.Errorf("Unexpected c3: %+v", c3)
	}
}

func TestSessionBucketTime_CME4H(t *testing.T) {
	// Winter (EST = UTC-5): 18:00 EST = 23:00 UTC, 22:00 EST = 03:00 UTC
	estOpen := time.Date(2026, 12, 9, 23, 0, 0, 0, time.UTC).Unix()
	estInsideFirst := time.Date(2026, 12, 10, 2, 59, 0, 0, time.UTC).Unix()
	estSecond := time.Date(2026, 12, 10, 3, 0, 0, 0, time.UTC).Unix()

	if got := SessionBucketTime(estOpen, "4h", "CME:NQ"); got != estOpen {
		t.Errorf("EST 18:00 open: got %d, want %d", got, estOpen)
	}
	if got := SessionBucketTime(estInsideFirst, "4h", "CME:NQ"); got != estOpen {
		t.Errorf("EST 21:59 inside first 4h bar: got %d, want %d", got, estOpen)
	}
	if got := SessionBucketTime(estSecond, "4h", "CME:NQ"); got != estSecond {
		t.Errorf("EST 22:00 second 4h bar: got %d, want %d", got, estSecond)
	}

	// Summer (EDT = UTC-4): 18:00 EDT = 22:00 UTC, 22:00 EDT = 02:00 UTC
	edtOpen := time.Date(2026, 7, 9, 22, 0, 0, 0, time.UTC).Unix()
	edtInsideFirst := time.Date(2026, 7, 10, 1, 59, 0, 0, time.UTC).Unix()
	edtSecond := time.Date(2026, 7, 10, 2, 0, 0, 0, time.UTC).Unix()

	if got := SessionBucketTime(edtOpen, "4h", "CME:NQ"); got != edtOpen {
		t.Errorf("EDT 18:00 open: got %d, want %d", got, edtOpen)
	}
	if got := SessionBucketTime(edtInsideFirst, "4h", "CME:NQ"); got != edtOpen {
		t.Errorf("EDT 21:59 inside first 4h bar: got %d, want %d", got, edtOpen)
	}
	if got := SessionBucketTime(edtSecond, "4h", "CME:NQ"); got != edtSecond {
		t.Errorf("EDT 22:00 second 4h bar: got %d, want %d", got, edtSecond)
	}

	// Non-CME crypto stays UTC-midnight aligned
	cryptoOpen := time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC).Unix()
	if got := SessionBucketTime(estInsideFirst, "4h", "BINANCE:BTCUSDT"); got != cryptoOpen {
		t.Errorf("Crypto 4h should stay UTC aligned: got %d, want %d", got, cryptoOpen)
	}
}

func TestSessionBucketTime_CMEDailyWeeklyMonthly(t *testing.T) {
	// CME 1D opens 18:00 NY prev evening (Dec 9 23:00 UTC), 1W opens Sunday 18:00 NY (Dec 6 23:00 UTC),
	// 1M opens Nov 30 18:00 NY (Nov 30 23:00 UTC).
	wantDaily := time.Date(2026, 12, 9, 23, 0, 0, 0, time.UTC).Unix()
	wantWeekly := time.Date(2026, 12, 6, 23, 0, 0, 0, time.UTC).Unix()
	wantMonthly := time.Date(2026, 11, 30, 23, 0, 0, 0, time.UTC).Unix()

	samples := []int64{
		time.Date(2026, 12, 9, 23, 5, 0, 0, time.UTC).Unix(),  // 18:05 EST Dec 9 (Dec 10 session open)
		time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC).Unix(),  // 19:00 EST Dec 9 (UTC midnight)
		time.Date(2026, 12, 10, 6, 0, 0, 0, time.UTC).Unix(),  // 01:00 EST Dec 10 (overnight session history)
		time.Date(2026, 12, 10, 20, 30, 0, 0, time.UTC).Unix(), // 15:30 EST Dec 10 (RTH close)
	}

	for _, ts := range samples {
		if got := SessionBucketTime(ts, "1D", "CME:NQ"); got != wantDaily {
			t.Errorf("1D ts=%d: got %d, want %d", ts, got, wantDaily)
		}
		if got := SessionBucketTime(ts, "1W", "CME:NQ"); got != wantWeekly {
			t.Errorf("1W ts=%d: got %d, want %d", ts, got, wantWeekly)
		}
		if got := SessionBucketTime(ts, "1M", "CME:NQ"); got != wantMonthly {
			t.Errorf("1M ts=%d: got %d, want %d", ts, got, wantMonthly)
		}
	}
}
