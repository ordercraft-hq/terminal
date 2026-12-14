package datafeed

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
)

// ParseRangeTicks parses a range timeframe resolution (e.g. "20R", "40R", "100r").
// Returns the positive tick range size and true if res is a Range resolution.
func ParseRangeTicks(res string) (int, bool) {
	clean := strings.TrimSpace(res)
	if len(clean) < 2 {
		return 0, false
	}
	last := clean[len(clean)-1]
	if last != 'R' && last != 'r' {
		return 0, false
	}
	numStr := strings.TrimSpace(clean[:len(clean)-1])
	n, err := strconv.Atoi(numStr)
	if err != nil || n <= 0 || n > 100000 {
		return 0, false
	}
	return n, true
}

// IsRangeResolution reports whether res specifies a price-range bar (e.g. "20R", "40R").
func IsRangeResolution(res string) bool {
	_, ok := ParseRangeTicks(res)
	return ok
}

// NormalizeRangeResolution returns the canonical uppercase "<N>R" representation if valid.
func NormalizeRangeResolution(res string) (string, bool) {
	n, ok := ParseRangeTicks(res)
	if !ok {
		return "", false
	}
	return fmt.Sprintf("%dR", n), true
}

// rangeMonotonicTime assigns a strictly ascending Unix-second timestamp for sequential range bars.
// Lightweight Charts requires strictly increasing unique timestamps; bursts producing multiple
// range bars within the same second advance by +1s monotonically and resync when wall time passes.
func rangeMonotonicTime(tickSec int64, prevBarTime int64) int64 {
	t := tickSec
	if t <= 0 {
		t = time.Now().Unix()
	}
	if prevBarTime > 0 && t <= prevBarTime {
		t = prevBarTime + 1
	}
	return t
}

// rangeBreakoutThreshold computes rangeSpan and a small floating-point epsilon so exact
// boundary touches (High - Low == rangeTicks * tickSize) stay inside the active bar,
// while the next tick outside closes the bar cleanly.
func rangeBreakoutThreshold(rangeTicks int, tickSize float64) (rangeSpan float64, eps float64) {
	if rangeTicks <= 0 {
		rangeTicks = 1
	}
	if tickSize <= 0 || math.IsNaN(tickSize) || math.IsInf(tickSize, 0) {
		tickSize = 0.01
	}
	rangeSpan = float64(rangeTicks) * tickSize
	eps = tickSize * 1e-4
	return rangeSpan, eps
}

// BuildRangeCandlesFromTicks constructs chronological Range OHLCV candles from trade ticks.
func BuildRangeCandlesFromTicks(ticks []TickData, rangeTicks int, tickSize float64) []Candle {
	if len(ticks) == 0 || rangeTicks <= 0 {
		return nil
	}
	rangeSpan, eps := rangeBreakoutThreshold(rangeTicks, tickSize)

	out := make([]Candle, 0, len(ticks)/rangeTicks+1)
	var cur *Candle
	var prevTime int64

	for _, tk := range ticks {
		if tk.Price <= 0 || math.IsNaN(tk.Price) || math.IsInf(tk.Price, 0) {
			continue
		}
		if cur == nil {
			barTime := rangeMonotonicTime(tk.Time, prevTime)
			prevTime = barTime
			cur = &Candle{
				Time:   barTime,
				Open:   tk.Price,
				High:   tk.Price,
				Low:    tk.Price,
				Close:  tk.Price,
				Volume: tk.Volume,
			}
			continue
		}

		nextHigh := cur.High
		if tk.Price > nextHigh {
			nextHigh = tk.Price
		}
		nextLow := cur.Low
		if tk.Price < nextLow {
			nextLow = tk.Price
		}

		if (nextHigh - nextLow) > rangeSpan+eps {
			out = append(out, *cur)
			barTime := rangeMonotonicTime(tk.Time, cur.Time)
			prevTime = barTime
			cur = &Candle{
				Time:   barTime,
				Open:   tk.Price,
				High:   tk.Price,
				Low:    tk.Price,
				Close:  tk.Price,
				Volume: tk.Volume,
			}
			continue
		}

		cur.High = nextHigh
		cur.Low = nextLow
		cur.Close = tk.Price
		cur.Volume += tk.Volume
	}

	if cur != nil {
		out = append(out, *cur)
	}
	return out
}

// BuildRangeFootprintsFromTicks constructs chronological Range FootprintBars matching
// BuildRangeCandlesFromTicks bar boundaries, timestamps, and OHLCV identically.
func BuildRangeFootprintsFromTicks(ticks []TickData, resolution string, tickSize float64) []FootprintBar {
	if len(ticks) == 0 {
		return nil
	}
	normRes, ok := NormalizeRangeResolution(resolution)
	if !ok {
		return nil
	}
	agg := NewDeltaAggregator(normRes, tickSize)
	bars := make([]FootprintBar, 0, 64)

	for _, tk := range ticks {
		if tk.Price <= 0 || math.IsNaN(tk.Price) || math.IsInf(tk.Price, 0) {
			continue
		}
		_, closedFp := agg.UpdateTickWithFootprint(tk, normRes)
		if closedFp != nil {
			bars = append(bars, *closedFp)
		}
	}
	lastFp := agg.GetFootprintBar(normRes)
	if lastFp.Time > 0 {
		bars = append(bars, lastFp)
	}
	return bars
}
