package server

import (
	"compress/gzip"
	"context"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/ordercraft-hq/terminal/internal/calendar"
	"github.com/ordercraft-hq/terminal/internal/datafeed"
	"github.com/ordercraft-hq/terminal/internal/datafeed/providers"
	"github.com/ordercraft-hq/terminal/internal/indicators/scripting"
	"github.com/ordercraft-hq/terminal/internal/indicators/wickra"
	"github.com/ordercraft-hq/terminal/internal/news"
	"github.com/ordercraft-hq/terminal/internal/screener"
	"github.com/ordercraft-hq/terminal/internal/storage"
	"github.com/ordercraft-hq/terminal/internal/watchlist"
)

type Server struct {
	storage           *storage.Storage
	coordinator       *datafeed.Coordinator
	streamHub         *StreamHub
	calendarSvc       *calendar.Service
	newsSvc           *news.Service
	screenerSvc       *screener.Service
	watchlistSvc      *watchlist.Service
	binanceProv       *providers.BinanceProvider
	bybitProv         *providers.BybitProvider
	coinbaseProv      *providers.CoinbaseProvider
	alpacaProv        *providers.AlpacaProvider
	oandaProv         *providers.OandaProvider
	bridgeProv        *providers.DataBridgeProvider
	provMu            sync.RWMutex
	disabledProviders map[string]bool
	indicatorEngine   IndicatorEngine
	scriptingEngine   *scripting.Engine
	mux               *http.ServeMux
	server            *http.Server
	authToken         string
	bindHost          string
	version           string
}

type providerConfigRecord struct {
	Provider    string `json:"provider"`
	AccountID   string `json:"accountId,omitempty"`
	APIKey      string `json:"apiKey,omitempty"`
	APISecret   string `json:"apiSecret,omitempty"`
	EndpointURL string `json:"endpointUrl,omitempty"`
	Disabled    bool   `json:"disabled,omitempty"`
}

func loadProviderRecord(ctx context.Context, st *storage.Storage, provID string) (providerConfigRecord, bool) {
	if st == nil {
		return providerConfigRecord{}, false
	}
	raw, err := st.GetAPIKey(ctx, provID)
	if err != nil || raw == "" {
		return providerConfigRecord{}, false
	}
	var rec providerConfigRecord
	if json.Unmarshal([]byte(raw), &rec) != nil {
		return providerConfigRecord{}, false
	}
	return rec, true
}

func saveProviderRecord(ctx context.Context, st *storage.Storage, rec providerConfigRecord) error {
	if st == nil {
		return nil
	}
	b, err := json.Marshal(rec)
	if err != nil {
		return err
	}
	return st.SaveAPIKey(ctx, rec.Provider, string(b))
}

func NewServer(s *storage.Storage) *Server {
	coord := datafeed.NewCoordinator()
	binanceProv := providers.NewBinanceProvider()
	bybitProv := providers.NewBybitProvider()
	coinbaseProv := providers.NewCoinbaseProvider()
	alpacaProv := providers.NewAlpacaProvider()
	oandaProv := providers.NewOandaProvider()
	bridgeProv := providers.NewDataBridgeProvider()
	disabledProviders := make(map[string]bool)

	registerBuiltIn := func(id string) {
		switch id {
		case "BINANCE":
			coord.RegisterProvider(binanceProv)
		case "BYBIT":
			coord.RegisterProvider(bybitProv)
		case "COINBASE":
			coord.RegisterProvider(coinbaseProv)
			coord.RegisterAlias("COINBASEPRO", "COINBASE")
			coord.RegisterAlias("GDAX", "COINBASE")
		case "DATABRIDGE":
			coord.RegisterProvider(bridgeProv)
			coord.RegisterAlias("BRIDGE", bridgeProv.Name())
			coord.RegisterAlias("L2FEED", bridgeProv.Name())
		}
	}

	for _, id := range []string{"BINANCE", "BYBIT", "COINBASE", "DATABRIDGE"} {
		rec, ok := loadProviderRecord(context.Background(), s, id)
		if ok && rec.Disabled {
			disabledProviders[id] = true
			if id == "DATABRIDGE" {
				bridgeProv.SetEnabled(false)
			}
			continue
		}
		registerBuiltIn(id)
		if ok {
			switch id {
			case "DATABRIDGE":
				if err := bridgeProv.SetConfig(rec.AccountID, rec.APIKey, rec.APISecret, rec.EndpointURL); err != nil {
					log.Printf("[Server] Failed to restore DataBridge config: %v\n", err)
				}
			case "BINANCE":
				if rec.APISecret != "" {
					binanceProv.SetEnvironment(rec.APISecret)
				}
				if rec.EndpointURL != "" {
					binanceProv.SetBaseURL(rec.EndpointURL)
				}
			case "BYBIT":
				if rec.EndpointURL != "" {
					bybitProv.SetBaseURL(rec.EndpointURL)
				}
			case "COINBASE":
				if rec.EndpointURL != "" {
					coinbaseProv.SetBaseURL(rec.EndpointURL)
				}
			}
		}
	}

	coord.RegisterProvider(alpacaProv)
	coord.RegisterAlias("ALPACA", alpacaProv.Name())
	coord.RegisterProvider(oandaProv)

	// Restore any credentials saved in database
	if rec, ok := loadProviderRecord(context.Background(), s, "ALPACA"); ok && rec.APIKey != "" {
		alpacaProv.SetCredentials(rec.APIKey, rec.APISecret)
	}
	if rec, ok := loadProviderRecord(context.Background(), s, "OANDA"); ok && rec.APIKey != "" {
		oandaProv.SetCredentials(rec.AccountID, rec.APIKey, rec.APISecret)
	}

	hub := NewStreamHub(coord)

	wlSvc := watchlist.NewService()
	srv := &Server{
		storage:           s,
		coordinator:       coord,
		streamHub:         hub,
		calendarSvc:       calendar.NewService(),
		newsSvc:           news.NewService(),
		watchlistSvc:      wlSvc,
		screenerSvc:       screener.NewService(),
		binanceProv:       binanceProv,
		bybitProv:         bybitProv,
		coinbaseProv:      coinbaseProv,
		alpacaProv:        alpacaProv,
		oandaProv:         oandaProv,
		bridgeProv:        bridgeProv,
		disabledProviders: disabledProviders,
		mux:               http.NewServeMux(),
	}

	var wEng *wickra.Engine
	if eng, err := wickra.NewEngine(context.Background()); err == nil {
		wEng = eng
	}
	srv.scriptingEngine = scripting.NewEngine(wEng)

	unifiedEngine := NewUnifiedIndicatorEngine(wEng, srv.scriptingEngine, s)
	srv.indicatorEngine = unifiedEngine
	srv.streamHub.SetIndicatorEngine(unifiedEngine)

	srv.routes()
	return srv
}

// SetScriptingEngine attaches an OrderScript engine to the server.
func (s *Server) SetScriptingEngine(engine *scripting.Engine) {
	s.scriptingEngine = engine
	if u, ok := s.indicatorEngine.(*UnifiedIndicatorEngine); ok {
		u.SetScriptingEngine(engine)
	}
}

// SetStaticFS mounts an embedded or disk filesystem as the root SPA handler with fallback to index.html.
func (s *Server) SetStaticFS(staticFS fs.FS) {
	if staticFS == nil {
		return
	}
	fileServer := http.FileServer(http.FS(staticFS))
	s.mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		// Never intercept API, WS, or docs endpoints
		if strings.HasPrefix(r.URL.Path, "/api/") || r.URL.Path == "/ws" || r.URL.Path == "/ws/indicators" || strings.HasPrefix(r.URL.Path, "/docs/") {
			return
		}

		cleanPath := strings.TrimPrefix(r.URL.Path, "/")
		if cleanPath == "" {
			cleanPath = "index.html"
		}

		// Try opening the exact asset
		f, err := staticFS.Open(cleanPath)
		if err == nil {
			f.Close()
			fileServer.ServeHTTP(w, r)
			return
		}

		// SPA Fallback: serve index.html for client-side routing
		indexF, err := staticFS.Open("index.html")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer indexF.Close()

		stat, _ := indexF.Stat()
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if stat != nil {
			if rSeeker, ok := indexF.(io.ReadSeeker); ok {
				http.ServeContent(w, r, "index.html", stat.ModTime(), rSeeker)
				return
			}
		}
		data, _ := io.ReadAll(indexF)
		w.Write(data)
	})
}

var gzipWriterPool = sync.Pool{
	New: func() any {
		w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
		return w
	},
}

func acceptsGzip(r *http.Request) bool {
	ae := r.Header.Get("Accept-Encoding")
	if ae == "" {
		return false
	}
	for _, part := range strings.Split(ae, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		name, params, hasParams := strings.Cut(part, ";")
		if !strings.EqualFold(strings.TrimSpace(name), "gzip") {
			continue
		}
		if hasParams {
			qZero := false
			for _, p := range strings.Split(params, ";") {
				k, v, ok := strings.Cut(strings.TrimSpace(p), "=")
				if ok && strings.EqualFold(strings.TrimSpace(k), "q") {
					qVal, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
					if err == nil && qVal <= 0 {
						qZero = true
					}
				}
			}
			if qZero {
				continue
			}
		}
		return true
	}
	return false
}

func isWebSocketOrStreamingRequest(r *http.Request) bool {
	if strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		return true
	}
	if strings.Contains(strings.ToLower(r.Header.Get("Connection")), "upgrade") {
		return true
	}
	if strings.Contains(strings.ToLower(r.Header.Get("Accept")), "text/event-stream") {
		return true
	}
	return r.URL.Path == "/ws" || r.URL.Path == "/ws/indicators"
}

func addVaryHeader(h http.Header, value string) {
	for _, existing := range h.Values("Vary") {
		for _, tok := range strings.Split(existing, ",") {
			if strings.EqualFold(strings.TrimSpace(tok), value) {
				return
			}
		}
	}
	h.Add("Vary", value)
}

type gzipResponseWriter struct {
	http.ResponseWriter
	gz          *gzip.Writer
	wroteHeader bool
	bypass      bool
	isHead      bool
}

func (g *gzipResponseWriter) initCompression(statusCode int) {
	if g.wroteHeader {
		return
	}
	g.wroteHeader = true

	ct := strings.ToLower(g.ResponseWriter.Header().Get("Content-Type"))
	if g.isHead ||
		statusCode == http.StatusNoContent ||
		statusCode == http.StatusNotModified ||
		(statusCode >= 100 && statusCode < 200) ||
		g.ResponseWriter.Header().Get("Content-Encoding") != "" ||
		strings.Contains(ct, "text/event-stream") {
		g.bypass = true
		return
	}

	g.ResponseWriter.Header().Del("Content-Length")
	g.ResponseWriter.Header().Set("Content-Encoding", "gzip")
	addVaryHeader(g.ResponseWriter.Header(), "Accept-Encoding")

	gz := gzipWriterPool.Get().(*gzip.Writer)
	gz.Reset(g.ResponseWriter)
	g.gz = gz
}

func (g *gzipResponseWriter) WriteHeader(statusCode int) {
	if g.wroteHeader {
		return
	}
	g.initCompression(statusCode)
	g.ResponseWriter.WriteHeader(statusCode)
}

func (g *gzipResponseWriter) Write(b []byte) (int, error) {
	if !g.wroteHeader {
		g.WriteHeader(http.StatusOK)
	}
	if g.bypass || g.gz == nil {
		return g.ResponseWriter.Write(b)
	}
	return g.gz.Write(b)
}

func (g *gzipResponseWriter) Flush() {
	if !g.wroteHeader {
		g.WriteHeader(http.StatusOK)
	}
	if g.gz != nil {
		_ = g.gz.Flush()
	}
	if f, ok := g.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (g *gzipResponseWriter) Unwrap() http.ResponseWriter {
	return g.ResponseWriter
}

func (g *gzipResponseWriter) Close() {
	if g.gz != nil {
		_ = g.gz.Close()
		g.gz.Reset(io.Discard)
		gzipWriterPool.Put(g.gz)
		g.gz = nil
	}
}

// gzipMiddleware compresses HTTP responses with gzip when accepted, skipping WebSockets and SSE streams.
func gzipMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, alreadyWrapped := w.(*gzipResponseWriter); alreadyWrapped {
			next.ServeHTTP(w, r)
			return
		}
		if !acceptsGzip(r) || isWebSocketOrStreamingRequest(r) {
			next.ServeHTTP(w, r)
			return
		}
		grw := &gzipResponseWriter{
			ResponseWriter: w,
			isHead:         r.Method == http.MethodHead,
		}
		defer grw.Close()
		next.ServeHTTP(grw, r)
	})
}

func (s *Server) routes() {
	handleAPI := func(pattern string, fn http.HandlerFunc) {
		s.mux.Handle(pattern, gzipMiddleware(fn))
	}

	// Datafeed REST endpoints
	handleAPI("/api/datafeed/candles", s.handleGetCandles)
	handleAPI("/api/datafeed/symbols", s.handleSearchSymbols)
	handleAPI("/api/datafeed/footprint", s.handleGetFootprint)
	handleAPI("/api/datafeed/depth", s.handleGetDepth)
	handleAPI("/api/datafeed/ticks", s.handleGetTicks)
	handleAPI("/api/datafeed/heatmap", s.handleGetHeatmapHistory)

	// Unified real-time WebSocket stream relay (never gzip-wrapped)
	s.mux.HandleFunc("/ws", s.streamHub.ServeHTTP)
	s.mux.HandleFunc("/ws/indicators", s.streamHub.ServeHTTP)

	// Indicator Engine REST endpoints
	handleAPI("/api/indicators/catalog", s.handleIndicatorsCatalog)
	handleAPI("/api/indicators/eval", s.handleIndicatorsEval)
	handleAPI("/api/indicators/script/eval", s.handleIndicatorScriptEval)
	handleAPI("/api/indicators/user", s.handleUserIndicators)
	handleAPI("/api/indicators/user/", s.handleUserIndicators)

	// Watchlist batch quotes and search
	handleAPI("/api/watchlist/quotes", s.handleWatchlistQuotes)
	handleAPI("/api/watchlist/search", s.handleWatchlistSearch)

	// Economic Calendar endpoints
	handleAPI("/api/calendar", s.handleCalendar)

	// Financial News endpoints
	handleAPI("/api/news", s.handleNews)

	// Market Movers / Screener endpoints
	handleAPI("/api/movers", s.handleMovers)

	// Data Providers & Health Status endpoints
	handleAPI("/api/providers/status", s.handleProvidersStatus)
	handleAPI("/api/providers/configure", s.handleProviderConfigure)
	s.mux.Handle("/docs/", http.StripPrefix("/docs/", http.FileServer(http.Dir("./docs"))))

	// Layout endpoints
	handleAPI("/api/layout/", s.handleLayouts)

	// Drawing endpoints
	handleAPI("/api/drawings", s.handleDrawings)

	// Drawing Templates endpoints
	handleAPI("/api/templates/drawings", s.handleDrawingTemplates)

	// Chart Templates endpoints
	handleAPI("/api/templates/charts", s.handleChartTemplates)

	// Orderflow Imbalance Presets endpoints (SQLite persistent)
	handleAPI("/api/orderflow/imbalances", s.handleImbalanceRules)

	// Version check
	handleAPI("/api/version", func(w http.ResponseWriter, r *http.Request) {
		if !enableCORS(w, r) {
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{
			"version": s.Version(),
		})
	})

	// Health check
	handleAPI("/api/health", func(w http.ResponseWriter, r *http.Request) {
		if !enableCORS(w, r) {
			return
		}
		w.Header().Set("Content-Type", "application/json")
		resp := map[string]interface{}{
			"status":       "ok",
			"app":          "ORDERCRAFT",
			"version":      s.Version(),
			"auth_enabled": s.authToken != "",
			"loopback":     IsLoopbackHost(s.bindHost),
		}
		_ = json.NewEncoder(w).Encode(resp)
	})

	// Server time synchronization endpoint (for client clock skew compensation)
	handleAPI("/api/time", func(w http.ResponseWriter, r *http.Request) {
		if !enableCORS(w, r) {
			return
		}
		w.Header().Set("Content-Type", "application/json")
		now := time.Now()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"server_time":    now.Unix(),
			"server_time_ms": now.UnixMilli(),
		})
	})
}

func (s *Server) handleGetCandles(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	q := r.URL.Query()
	fullSymbol := q.Get("symbol")
	if fullSymbol == "" {
		fullSymbol = "BINANCE:BTCUSDT"
	}
	resolution := q.Get("resolution")
	if resolution == "" {
		resolution = "15m"
	}

	from, _ := strconv.ParseInt(q.Get("from"), 10, 64)
	to, _ := strconv.ParseInt(q.Get("to"), 10, 64)
	count, _ := strconv.Atoi(q.Get("count"))
	if count <= 0 {
		count = 200
	}

	candles, err := s.coordinator.GetCandles(r.Context(), fullSymbol, resolution, from, to, count)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":"%s"}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"candles": candles,
		"s":       "ok",
		"symbol":  fullSymbol,
	})
}

func (s *Server) handleSearchSymbols(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	query := r.URL.Query().Get("query")
	results, err := s.coordinator.SearchSymbols(r.Context(), query)
	if err != nil || results == nil {
		results = []datafeed.SymbolInfo{}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(results)
}

func (s *Server) handleGetFootprint(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	q := r.URL.Query()
	fullSymbol := q.Get("symbol")
	if fullSymbol == "" {
		fullSymbol = "DATABRIDGE:ENQZ26"
	}
	resolution := q.Get("resolution")
	if resolution == "" {
		resolution = "1m"
	}

	from, _ := strconv.ParseInt(q.Get("from"), 10, 64)
	to, _ := strconv.ParseInt(q.Get("to"), 10, 64)
	count, _ := strconv.Atoi(q.Get("count"))
	if count <= 0 {
		count = 200
	}

	bars, err := s.coordinator.GetFootprint(r.Context(), fullSymbol, resolution, from, to, count)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":"%s"}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"bars":   bars,
		"s":      "ok",
		"symbol": fullSymbol,
	})
}

func (s *Server) handleGetDepth(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	q := r.URL.Query()
	fullSymbol := strings.TrimSpace(q.Get("symbol"))
	if fullSymbol == "" {
		fullSymbol = "DATABRIDGE:ENQZ26"
	}
	levels, _ := strconv.Atoi(q.Get("levels"))
	if levels <= 0 {
		levels = 20
	}
	if levels > 100 {
		levels = 100
	}

	depth, err := s.coordinator.GetDepth(r.Context(), fullSymbol, levels)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"symbol": fullSymbol,
		"time":   depth.Time,
		"bids":   depth.Bids,
		"asks":   depth.Asks,
		"s":      "ok",
	})
}

func (s *Server) loadMergedTicks(ctx context.Context, fullSymbol string, from, to int64, count int) ([]datafeed.TickData, error) {
	ticks, err := s.coordinator.GetTicks(ctx, fullSymbol, from, to, count)
	buffered := s.streamHub.GetBufferedTicks(fullSymbol, from, to, count)
	if err != nil {
		if len(buffered) > 0 {
			return buffered, nil
		}
		return nil, err
	}
	if len(buffered) > 0 {
		if len(ticks) == 0 {
			ticks = buffered
		} else {
			lastHist := ticks[len(ticks)-1]
			lastKey := lastHist.TimeNano
			if lastKey <= 0 {
				lastKey = lastHist.Time * 1_000_000_000
			}
			for _, bt := range buffered {
				btKey := bt.TimeNano
				if btKey <= 0 {
					btKey = bt.Time * 1_000_000_000
				}
				if btKey > lastKey {
					ticks = append(ticks, bt)
				}
			}
			if count > 0 && len(ticks) > count {
				ticks = ticks[len(ticks)-count:]
			}
		}
	}
	if ticks == nil {
		ticks = []datafeed.TickData{}
	}
	return ticks, nil
}

func (s *Server) handleGetTicks(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	q := r.URL.Query()
	fullSymbol := strings.TrimSpace(q.Get("symbol"))
	if fullSymbol == "" {
		fullSymbol = "BINANCE:BTCUSDT"
	}

	from, _ := strconv.ParseInt(q.Get("from"), 10, 64)
	to, _ := strconv.ParseInt(q.Get("to"), 10, 64)
	count, _ := strconv.Atoi(q.Get("count"))
	if count <= 0 {
		count = 5000
	}
	if count > 500000 {
		count = 500000
	}

	ticks, err := s.loadMergedTicks(r.Context(), fullSymbol, from, to, count)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"ticks":  ticks,
		"s":      "ok",
		"symbol": fullSymbol,
	})
}

func (s *Server) handleGetHeatmapHistory(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	q := r.URL.Query()
	fullSymbol := strings.TrimSpace(q.Get("symbol"))
	if fullSymbol == "" {
		fullSymbol = "DATABRIDGE:ENQZ26"
	}
	windowSec, _ := strconv.ParseInt(q.Get("window"), 10, 64)
	if windowSec <= 0 {
		windowSec = 3600
	}
	if windowSec > 28800 {
		windowSec = 28800
	}
	depthLimit, _ := strconv.Atoi(q.Get("depthLimit"))
	if depthLimit <= 0 || depthLimit > 7200 {
		depthLimit = 7200
	}
	tickLimit, _ := strconv.Atoi(q.Get("tickLimit"))
	if tickLimit <= 0 || tickLimit > 50000 {
		tickLimit = 25000
	}

	nowMs := time.Now().UnixMilli()
	nowSec := nowMs / 1000
	fromSec := nowSec - windowSec
	fromMs := nowMs - windowSec*1000

	depths := s.streamHub.GetBufferedDepth(fullSymbol, fromMs, 0, depthLimit)
	if len(depths) == 0 {
		snapCtx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		snap, snapErr := s.coordinator.GetDepth(snapCtx, fullSymbol, 200)
		cancel()
		if snapErr == nil && (len(snap.Bids) > 0 || len(snap.Asks) > 0) {
			tMs := snap.TimeMs
			if tMs <= 0 {
				if snap.Time > 0 {
					tMs = snap.Time * 1000
				} else {
					tMs = nowMs
				}
			}
			tSec := snap.Time
			if tSec <= 0 {
				tSec = tMs / 1000
			}
			depths = []HeatmapDepthFrame{{
				Symbol: fullSymbol,
				Time:   tSec,
				TimeMs: tMs,
				Bids:   snap.Bids,
				Asks:   snap.Asks,
			}}
		} else {
			depths = []HeatmapDepthFrame{}
		}
	}

	ticks, err := s.loadMergedTicks(r.Context(), fullSymbol, fromSec, nowSec, tickLimit)
	if err != nil {
		ticks = []datafeed.TickData{}
	}

	// Provide lightweight 1m/1s candle context when no execution ticks are buffered yet so BBO/price trace isn't blank.
	var candles []datafeed.Candle
	if len(ticks) == 0 {
		histCtx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		res := "1m"
		cList, histErr := s.coordinator.GetCandles(histCtx, fullSymbol, res, fromSec, nowSec, 120)
		cancel()
		if histErr == nil && len(cList) > 0 {
			candles = cList
		}
	}
	if candles == nil {
		candles = []datafeed.Candle{}
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"s":              "ok",
		"symbol":         fullSymbol,
		"server_time_ms": nowMs,
		"depths":         depths,
		"ticks":          ticks,
		"candles":        candles,
	})
}

func (s *Server) handleLayouts(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	// Path parsing: /api/layout/ or /api/layout/{id}
	path := strings.TrimPrefix(r.URL.Path, "/api/layout")
	path = strings.Trim(path, "/")

	ctx := r.Context()

	switch r.Method {
	case http.MethodGet:
		if path == "" {
			// Get all layouts
			layouts, err := s.storage.GetLayouts(ctx)
			if err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			if layouts == nil {
				layouts = []storage.Layout{}
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(layouts)
			return
		}

		// Get single layout by ID
		layout, err := s.storage.GetLayout(ctx, path)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if layout == nil {
			http.Error(w, `{"error":"not found"}`, http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"id":          layout.ID,
			"name":        layout.Name,
			"symbol":      layout.Symbol,
			"resolution":  layout.Resolution,
			"content":     layout.Content,
			"timestamp":   layout.Timestamp,
			"is_favorite": layout.IsFavorite,
		})

	case http.MethodPost:
		// Save layout (limit 10 MB payload)
		r.Body = http.MaxBytesReader(w, r.Body, 10<<20)
		var req struct {
			Layout storage.Layout `json:"layout"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json body", http.StatusBadRequest)
			return
		}
		if req.Layout.ID == "" {
			req.Layout.ID = fmt.Sprintf("layout_%d", time.Now().UnixMilli())
		}
		if err := s.storage.SaveLayout(ctx, &req.Layout); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"id": req.Layout.ID, "status": "saved"})

	case http.MethodPatch:
		if path == "" {
			http.Error(w, "missing layout id", http.StatusBadRequest)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		var req struct {
			Name       *string `json:"name"`
			IsFavorite *bool   `json:"is_favorite"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid json body", http.StatusBadRequest)
			return
		}
		if err := s.storage.UpdateLayoutMeta(ctx, path, req.Name, req.IsFavorite); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "updated"})

	case http.MethodDelete:
		if path == "" {
			http.Error(w, "missing layout id", http.StatusBadRequest)
			return
		}
		if err := s.storage.DeleteLayout(ctx, path); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)

	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleDrawings(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	ctx := r.Context()

	switch r.Method {
	case http.MethodGet:
		layoutID := r.URL.Query().Get("layout_id")
		symbol := r.URL.Query().Get("symbol")
		drawings, err := s.storage.GetDrawings(ctx, layoutID, symbol)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if drawings == nil {
			drawings = []storage.Drawing{}
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(drawings)

	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, 10<<20)
		var d storage.Drawing
		if err := json.NewDecoder(r.Body).Decode(&d); err != nil {
			http.Error(w, "invalid json", http.StatusBadRequest)
			return
		}
		if d.ID == "" {
			d.ID = fmt.Sprintf("draw_%d", time.Now().UnixMilli())
		}
		if err := s.storage.SaveDrawing(ctx, &d); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(d)

	case http.MethodDelete:
		id := r.URL.Query().Get("id")
		if id != "" {
			if err := s.storage.DeleteDrawing(ctx, id); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}

		layoutID := r.URL.Query().Get("layout_id")
		symbol := r.URL.Query().Get("symbol")
		if err := s.storage.ClearDrawings(ctx, layoutID, symbol); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)

	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleDrawingTemplates(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	ctx := r.Context()

	switch r.Method {
	case http.MethodGet:
		toolType := r.URL.Query().Get("tool_type")
		templates, err := s.storage.GetDrawingTemplates(ctx, toolType)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if templates == nil {
			templates = []storage.DrawingTemplate{}
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(templates)

	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
		var t storage.DrawingTemplate
		if err := json.NewDecoder(r.Body).Decode(&t); err != nil {
			http.Error(w, "invalid json body", http.StatusBadRequest)
			return
		}
		if t.ID == "" {
			t.ID = fmt.Sprintf("tmpl_%d", time.Now().UnixMilli())
		}
		if t.Name == "" {
			http.Error(w, "template name cannot be empty", http.StatusBadRequest)
			return
		}
		if err := s.storage.SaveDrawingTemplate(ctx, &t); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(t)

	case http.MethodDelete:
		id := r.URL.Query().Get("id")
		if id == "" {
			http.Error(w, "missing template id", http.StatusBadRequest)
			return
		}
		if err := s.storage.DeleteDrawingTemplate(ctx, id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)

	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleChartTemplates(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	ctx := r.Context()

	switch r.Method {
	case http.MethodGet:
		templates, err := s.storage.GetChartTemplates(ctx)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if templates == nil {
			templates = []storage.ChartTemplate{}
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(templates)

	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
		var t storage.ChartTemplate
		if err := json.NewDecoder(r.Body).Decode(&t); err != nil {
			http.Error(w, "invalid json body", http.StatusBadRequest)
			return
		}
		if t.ID == "" {
			t.ID = fmt.Sprintf("chart_tmpl_%d", time.Now().UnixMilli())
		}
		if t.Name == "" {
			http.Error(w, "template name cannot be empty", http.StatusBadRequest)
			return
		}
		if err := s.storage.SaveChartTemplate(ctx, &t); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(t)

	case http.MethodDelete:
		id := r.URL.Query().Get("id")
		if id == "" {
			http.Error(w, "missing template id", http.StatusBadRequest)
			return
		}
		if err := s.storage.DeleteChartTemplate(ctx, id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)

	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleImbalanceRules(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	ctx := r.Context()

	switch r.Method {
	case http.MethodGet:
		rules, err := s.storage.GetImbalanceRules(ctx)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if rules == nil {
			rules = []storage.ImbalanceRule{}
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(rules)

	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
		var rule storage.ImbalanceRule
		if err := json.NewDecoder(r.Body).Decode(&rule); err != nil {
			http.Error(w, "invalid json body", http.StatusBadRequest)
			return
		}
		if rule.ID == "" {
			rule.ID = fmt.Sprintf("imb_%d", time.Now().UnixMilli())
		}
		if err := s.storage.SaveImbalanceRule(ctx, &rule); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(rule)

	case http.MethodDelete:
		id := r.URL.Query().Get("id")
		if id == "" {
			http.Error(w, "missing rule id", http.StatusBadRequest)
			return
		}
		if err := s.storage.DeleteImbalanceRule(ctx, id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)

	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleWatchlistQuotes(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	symbolsParam := r.URL.Query().Get("symbols")
	if symbolsParam == "" {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{"quotes": []interface{}{}, "s": "ok"})
		return
	}

	rawSymbols := strings.Split(symbolsParam, ",")
	quotes, err := s.watchlistSvc.GetQuotes(r.Context(), rawSymbols)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":"%s"}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"quotes": quotes,
		"count":  len(quotes),
		"s":      "ok",
	})
}

func (s *Server) handleWatchlistSearch(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	q := r.URL.Query().Get("q")
	items, err := s.watchlistSvc.Search(r.Context(), q)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":"%s"}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"results": items,
		"count":   len(items),
		"s":       "ok",
	})
}

func (s *Server) handleCalendar(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	impact := r.URL.Query().Get("impact")
	country := r.URL.Query().Get("country")
	refresh := r.URL.Query().Get("refresh") == "true" || r.URL.Query().Get("force") == "true"

	events, err := s.calendarSvc.GetEventsWithOpts(r.Context(), impact, country, refresh)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":"%s"}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"events": events,
		"count":  len(events),
		"s":      "ok",
	})
}

func (s *Server) handleNews(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	q := r.URL.Query().Get("q")
	if q == "" {
		symbol := r.URL.Query().Get("symbol")
		if symbol != "" {
			// Strip prefix like BINANCE: or OANDA:
			clean := symbol
			if idx := strings.Index(clean, ":"); idx != -1 {
				clean = clean[idx+1:]
			}
			clean = strings.ReplaceAll(clean, "_USD", "")
			clean = strings.ReplaceAll(clean, "USDT", "")
			q = clean + " stock market"
		}
	}

	refresh := r.URL.Query().Get("refresh") == "true" || r.URL.Query().Get("force") == "true"
	articles, err := s.newsSvc.GetNewsWithOpts(r.Context(), q, refresh)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":"%s"}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"articles": articles,
		"query":    q,
		"count":    len(articles),
		"s":        "ok",
	})
}

func (s *Server) handleMovers(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	category := r.URL.Query().Get("category")
	refresh := r.URL.Query().Get("refresh") == "true" || r.URL.Query().Get("force") == "true"

	movers, err := s.screenerSvc.GetMoversWithOpts(r.Context(), category, refresh)
	if err != nil {
		http.Error(w, fmt.Sprintf(`{"error":"%s"}`, err.Error()), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"category":   movers.Category,
		"categories": screener.YFinanceCategories,
		"gainers":    movers.Gainers,
		"losers":     movers.Losers,
		"volume":     movers.Volume,
		"s":          "ok",
	})
}

func (s *Server) handleProvidersStatus(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	var provList []map[string]interface{}
	var availList []map[string]interface{}

	if s.coordinator != nil {
		for _, p := range s.coordinator.Providers() {
			id := strings.ToUpper(p.Name())
			intervals := p.SupportedResolutions()
			tier := "L1"
			if l2p, ok := p.(datafeed.L2DataProvider); ok && l2p.GetDataTier() == datafeed.DataTierL2 {
				tier = "L2"
			}
			rec, _ := loadProviderRecord(r.Context(), s.storage, id)
			info := map[string]interface{}{
				"id":                 id,
				"name":               p.Name(),
				"status":             "connected",
				"supportedIntervals": intervals,
				"dataTier":           tier,
				"editable":           true,
				"deletable":          true,
			}
			switch id {
			case "DATABRIDGE":
				info["name"] = "DataBridge (Level 2 Orderflow Bridge)"
				info["type"] = "l2_bridge"
				info["latencyMs"] = 1
				info["dataTier"] = "L2"
				info["docUrl"] = "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-guide.md"
				acc, tok, env, baseURL, configured := "", "", "live", "", false
				if s.bridgeProv != nil {
					acc, tok, env, baseURL, configured = s.bridgeProv.RawConfig()
				}
				if rec.AccountID != "" {
					acc = rec.AccountID
				}
				if rec.EndpointURL != "" {
					baseURL = rec.EndpointURL
				}
				if rec.APIKey != "" {
					tok = rec.APIKey
					configured = true
				}
				if rec.APISecret == "delayed" || env == "delayed" {
					env = "delayed"
				} else {
					env = "live"
				}
				info["accountId"] = acc
				info["endpointUrl"] = baseURL
				info["maskedApiKey"] = maskKeyString(tok)
				info["hasKey"] = configured
				info["hasSecret"] = env != ""
				info["savedSecret"] = env
				provList = append(provList, info)
			case "BINANCE":
				info["name"] = "Binance Public Spot & Futures"
				info["type"] = "crypto"
				info["latencyMs"] = 35
				info["docUrl"] = "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-guide.md"
				env := "global"
				if s.binanceProv != nil && s.binanceProv.IsUS() {
					env = "us"
				}
				baseURL := ""
				if s.binanceProv != nil {
					baseURL = s.binanceProv.BaseURL()
				}
				if rec.EndpointURL != "" {
					baseURL = rec.EndpointURL
				}
				info["accountId"] = rec.AccountID
				info["endpointUrl"] = baseURL
				info["maskedApiKey"] = maskKeyString(rec.APIKey)
				info["hasKey"] = rec.APIKey != ""
				info["hasSecret"] = env != ""
				info["savedSecret"] = env
				provList = append(provList, info)
			case "BYBIT":
				info["name"] = "Bybit v5 Public & Derivatives"
				info["type"] = "crypto"
				info["latencyMs"] = 42
				info["docUrl"] = "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-guide.md"
				baseURL := ""
				if s.bybitProv != nil {
					baseURL = s.bybitProv.BaseURL()
				}
				if rec.EndpointURL != "" {
					baseURL = rec.EndpointURL
				}
				env := rec.APISecret
				if env == "" {
					env = "live"
				}
				info["accountId"] = rec.AccountID
				info["endpointUrl"] = baseURL
				info["maskedApiKey"] = maskKeyString(rec.APIKey)
				info["hasKey"] = rec.APIKey != ""
				info["hasSecret"] = env != ""
				info["savedSecret"] = env
				provList = append(provList, info)
			case "COINBASE":
				info["name"] = "Coinbase Advanced (Spot & Perpetuals)"
				info["type"] = "crypto"
				info["latencyMs"] = 48
				info["docUrl"] = "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-guide.md"
				baseURL := ""
				if s.coinbaseProv != nil {
					baseURL = s.coinbaseProv.BaseURL()
				}
				if rec.EndpointURL != "" {
					baseURL = rec.EndpointURL
				}
				env := rec.APISecret
				if env == "" {
					env = "live"
				}
				info["accountId"] = rec.AccountID
				info["endpointUrl"] = baseURL
				info["maskedApiKey"] = maskKeyString(rec.APIKey)
				info["hasKey"] = rec.APIKey != ""
				info["hasSecret"] = env != ""
				info["savedSecret"] = env
				provList = append(provList, info)
			case "ALPACA":
				info["name"] = "Alpaca Markets (US Equities & Crypto)"
				info["type"] = "stock"
				info["latencyMs"] = 45
				info["docUrl"] = "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-setup/Alpaca.md"

				var accountID, maskedKey string
				var hasSecret, hasKey bool
				if s.storage != nil {
					if raw, err := s.storage.GetAPIKey(r.Context(), "ALPACA"); err == nil && raw != "" {
						var creds struct {
							AccountID string `json:"accountId"`
							APIKey    string `json:"apiKey"`
							APISecret string `json:"apiSecret"`
						}
						if json.Unmarshal([]byte(raw), &creds) == nil {
							accountID = creds.AccountID
							if creds.APIKey != "" {
								maskedKey = maskKeyString(creds.APIKey)
								hasKey = true
							}
							if creds.APISecret != "" {
								hasSecret = true
							}
						}
					}
				}
				if !hasKey && s.alpacaProv != nil && s.alpacaProv.IsConfigured() {
					key, sec := s.alpacaProv.RawCredentials()
					maskedKey = maskKeyString(key)
					hasKey = key != ""
					hasSecret = sec != ""
				}

				if s.alpacaProv != nil && s.alpacaProv.IsConfigured() {
					info["accountId"] = accountID
					info["maskedApiKey"] = maskedKey
					info["hasKey"] = hasKey
					info["hasSecret"] = hasSecret
					provList = append(provList, info)
				} else {
					availList = append(availList, map[string]interface{}{
						"id":           "ALPACA",
						"name":         "Alpaca Markets (US Equities & Crypto)",
						"category":     "Stocks & Multi-Asset",
						"authType":     "API Key + Secret",
						"status":       "available",
						"dataTier":     "L1",
						"docUrl":       "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-setup/Alpaca.md",
						"accountId":    accountID,
						"maskedApiKey": maskedKey,
						"hasKey":       hasKey,
						"hasSecret":    hasSecret,
					})
				}
			case "OANDA":
				info["name"] = "OANDA v20 Rest & Stream"
				info["type"] = "forex_cfd"
				info["latencyMs"] = 58
				info["docUrl"] = "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-setup/Oanda.md"

				var accountID, maskedKey, savedSecret string
				var hasSecret, hasKey bool
				if s.storage != nil {
					if raw, err := s.storage.GetAPIKey(r.Context(), "OANDA"); err == nil && raw != "" {
						var creds struct {
							AccountID string `json:"accountId"`
							APIKey    string `json:"apiKey"`
							APISecret string `json:"apiSecret"`
						}
						if json.Unmarshal([]byte(raw), &creds) == nil {
							accountID = creds.AccountID
							savedSecret = creds.APISecret
							if creds.APIKey != "" {
								maskedKey = maskKeyString(creds.APIKey)
								hasKey = true
							}
							if creds.APISecret != "" {
								hasSecret = true
							}
						}
					}
				}
				if !hasKey && s.oandaProv != nil && s.oandaProv.IsConfigured() {
					acc, tok, env := s.oandaProv.RawCredentials()
					accountID = acc
					maskedKey = maskKeyString(tok)
					savedSecret = env
					hasKey = tok != ""
					hasSecret = env != ""
				}

				// Ensure environment string is strictly "live" or "practice", never echoing raw tokens
				if savedSecret != "live" {
					savedSecret = "practice"
				}

				if s.oandaProv != nil && s.oandaProv.IsConfigured() {
					info["accountId"] = accountID
					info["maskedApiKey"] = maskedKey
					info["hasKey"] = hasKey
					info["hasSecret"] = hasSecret
					info["savedSecret"] = savedSecret
					provList = append(provList, info)
				} else {
					availList = append(availList, map[string]interface{}{
						"id":           "OANDA",
						"name":         "OANDA v20 Rest & Stream",
						"category":     "Forex & CFD",
						"authType":     "Personal Access Token",
						"status":       "available",
						"dataTier":     "L1",
						"docUrl":       "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-setup/Oanda.md",
						"accountId":    accountID,
						"maskedApiKey": maskedKey,
						"hasKey":       hasKey,
						"hasSecret":    hasSecret,
						"savedSecret":  savedSecret,
					})
				}
			default:
				info["type"] = "custom"
				info["latencyMs"] = 10
				provList = append(provList, info)
			}
		}
	}

	twelveDoc := "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-setup/TwelveData.md"
	ibkrDoc := "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-setup/InteractiveBrokers.md"

	twelveItem := map[string]interface{}{
		"id":       "TWELVEDATA",
		"name":     "Twelve Data",
		"category": "Multi-Asset Global",
		"authType": "API Key",
		"status":   "coming_soon",
		"docUrl":   twelveDoc,
	}
	ibkrItem := map[string]interface{}{
		"id":       "IBKR",
		"name":     "Interactive Brokers (TWS)",
		"category": "Global Brokerage",
		"authType": "Gateway",
		"status":   "coming_soon",
		"docUrl":   ibkrDoc,
	}

	if s.storage != nil {
		if raw, err := s.storage.GetAPIKey(r.Context(), "TWELVEDATA"); err == nil && raw != "" {
			var creds struct {
				AccountID string `json:"accountId"`
				APIKey    string `json:"apiKey"`
				APISecret string `json:"apiSecret"`
			}
			if json.Unmarshal([]byte(raw), &creds) == nil {
				twelveItem["accountId"] = creds.AccountID
				if creds.APIKey != "" {
					twelveItem["maskedApiKey"] = maskKeyString(creds.APIKey)
					twelveItem["hasKey"] = true
				}
				twelveItem["hasSecret"] = creds.APISecret != ""
			}
		}
		if raw, err := s.storage.GetAPIKey(r.Context(), "IBKR"); err == nil && raw != "" {
			var creds struct {
				AccountID string `json:"accountId"`
				APIKey    string `json:"apiKey"`
				APISecret string `json:"apiSecret"`
			}
			if json.Unmarshal([]byte(raw), &creds) == nil {
				ibkrItem["accountId"] = creds.AccountID
				if creds.APIKey != "" {
					ibkrItem["maskedApiKey"] = maskKeyString(creds.APIKey)
					ibkrItem["hasKey"] = true
				}
				ibkrItem["hasSecret"] = creds.APISecret != ""
			}
		}
	}

	// Include disabled built-in providers back in Supported Integrations so users can re-enable or configure them
	builtInMeta := []struct {
		id       string
		name     string
		category string
		authType string
		dataTier string
		defEnv   string
		defURL   string
	}{
		{"DATABRIDGE", "DataBridge (Level 2 Orderflow Bridge)", "Futures & L2 Bridge", "Endpoint URL / Optional Token", "L2", "live", "http://127.0.0.1:8088"},
		{"BINANCE", "Binance Public Spot & Futures", "Crypto Exchange", "Public Stream / Optional Key", "L1", "global", "https://api.binance.com"},
		{"BYBIT", "Bybit v5 Public & Derivatives", "Crypto Derivatives", "Public Stream / Optional Key", "L1", "live", "https://api.bybit.com"},
		{"COINBASE", "Coinbase Advanced (Spot & Perpetuals)", "Crypto Exchange", "Public Stream / Optional Key", "L1", "live", "https://api.exchange.coinbase.com"},
	}
	s.provMu.RLock()
	for _, meta := range builtInMeta {
		if !s.disabledProviders[meta.id] {
			continue
		}
		rec, _ := loadProviderRecord(r.Context(), s.storage, meta.id)
		endpoint := rec.EndpointURL
		if endpoint == "" {
			endpoint = meta.defURL
		}
		env := rec.APISecret
		if env == "" {
			env = meta.defEnv
		}
		availList = append(availList, map[string]interface{}{
			"id":           meta.id,
			"name":         meta.name,
			"category":     meta.category,
			"authType":     meta.authType,
			"status":       "available",
			"dataTier":     meta.dataTier,
			"docUrl":       "https://github.com/ordercraft-hq/terminal/blob/main/docs/provider-guide.md",
			"accountId":    rec.AccountID,
			"endpointUrl":  endpoint,
			"maskedApiKey": maskKeyString(rec.APIKey),
			"hasKey":       rec.APIKey != "",
			"hasSecret":    env != "",
			"savedSecret":  env,
		})
	}
	s.provMu.RUnlock()

	availList = append(availList, twelveItem, ibkrItem)

	// Sort providers for deterministic UI ordering: DATABRIDGE, BINANCE, BYBIT, COINBASE, ALPACA, OANDA, etc.
	sort.Slice(provList, func(i, j int) bool {
		order := map[string]int{"DATABRIDGE": 0, "BINANCE": 1, "BYBIT": 2, "COINBASE": 3, "ALPACA": 4, "OANDA": 5}
		idI := provList[i]["id"].(string)
		idJ := provList[j]["id"].(string)
		oI, okI := order[idI]
		if !okI {
			oI = 99
		}
		oJ, okJ := order[idJ]
		if !okJ {
			oJ = 99
		}
		if oI != oJ {
			return oI < oJ
		}
		return idI < idJ
	})

	resp := map[string]interface{}{
		"count":                 len(provList),
		"providers":             provList,
		"availableIntegrations": availList,
		"s":                     "ok",
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

func maskKeyString(s string) string {
	s = strings.TrimSpace(s)
	n := len(s)
	if n == 0 {
		return ""
	}
	if n <= 6 {
		return strings.Repeat("•", n)
	}
	if n <= 10 {
		return s[:2] + strings.Repeat("•", n-4) + s[n-2:]
	}
	return s[:4] + "••••••••" + s[n-4:]
}

type ProviderConfigureRequest struct {
	Provider    string `json:"provider"`
	AccountID   string `json:"accountId"`
	APIKey      string `json:"apiKey"`
	APISecret   string `json:"apiSecret"`
	EndpointURL string `json:"endpointUrl,omitempty"`
}

func validateProviderEndpointURL(raw string) (string, error) {
	clean := strings.TrimRight(strings.TrimSpace(raw), "/")
	if clean == "" {
		return "", nil
	}
	u, err := url.Parse(clean)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return "", fmt.Errorf("invalid endpointUrl: expected http:// or https:// URL")
	}
	return clean, nil
}

func (s *Server) registerBuiltInProvider(provID string) {
	if s.coordinator == nil {
		return
	}
	switch provID {
	case "DATABRIDGE":
		if s.bridgeProv != nil {
			s.coordinator.RegisterProvider(s.bridgeProv)
			s.coordinator.RegisterAlias("BRIDGE", s.bridgeProv.Name())
			s.coordinator.RegisterAlias("L2FEED", s.bridgeProv.Name())
			s.bridgeProv.SetEnabled(true)
		}
	case "BINANCE":
		if s.binanceProv != nil {
			s.coordinator.RegisterProvider(s.binanceProv)
		}
	case "BYBIT":
		if s.bybitProv != nil {
			s.coordinator.RegisterProvider(s.bybitProv)
		}
	case "COINBASE":
		if s.coinbaseProv != nil {
			s.coordinator.RegisterProvider(s.coinbaseProv)
			s.coordinator.RegisterAlias("COINBASEPRO", "COINBASE")
			s.coordinator.RegisterAlias("GDAX", "COINBASE")
		}
	}
}

func (s *Server) handleProviderConfigure(w http.ResponseWriter, r *http.Request) {
	if !enableCORS(w, r) {
		return
	}

	w.Header().Set("Content-Type", "application/json")

	if r.Method == http.MethodPost {
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		var req ProviderConfigureRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, `{"error":"invalid json"}`, http.StatusBadRequest)
			return
		}

		provID := strings.ToUpper(strings.TrimSpace(req.Provider))

		// Check for existing stored credentials so unedited/masked fields are preserved
		existing, _ := loadProviderRecord(r.Context(), s.storage, provID)

		// Also check in-memory providers as fallback for existing credentials
		if provID == "ALPACA" && s.alpacaProv != nil {
			k, sec := s.alpacaProv.RawCredentials()
			if existing.APIKey == "" {
				existing.APIKey = k
			}
			if existing.APISecret == "" {
				existing.APISecret = sec
			}
		} else if provID == "OANDA" && s.oandaProv != nil {
			acc, tok, env := s.oandaProv.RawCredentials()
			if existing.AccountID == "" {
				existing.AccountID = acc
			}
			if existing.APIKey == "" {
				existing.APIKey = tok
			}
			if existing.APISecret == "" {
				existing.APISecret = env
			}
		} else if provID == "DATABRIDGE" && s.bridgeProv != nil {
			acc, tok, env, baseURL, _ := s.bridgeProv.RawConfig()
			if existing.AccountID == "" {
				existing.AccountID = acc
			}
			if existing.APIKey == "" {
				existing.APIKey = tok
			}
			if existing.APISecret == "" {
				existing.APISecret = env
			}
			if existing.EndpointURL == "" {
				existing.EndpointURL = baseURL
			}
		}

		accountID := strings.TrimSpace(req.AccountID)
		if accountID == "" && existing.AccountID != "" && (provID == "OANDA" || provID == "ALPACA") {
			accountID = existing.AccountID
		}

		apiKey := strings.TrimSpace(req.APIKey)
		// If apiKey contains masked bullets "•" (or blank when already set on OANDA/ALPACA), preserve existing real key
		if strings.Contains(apiKey, "•") && existing.APIKey != "" {
			apiKey = existing.APIKey
		} else if apiKey == "" && existing.APIKey != "" && (provID == "ALPACA" || provID == "OANDA") {
			apiKey = existing.APIKey
		}

		apiSecret := strings.TrimSpace(req.APISecret)
		// If apiSecret contains masked bullets "•" (or blank), preserve existing real secret
		if (apiSecret == "" || strings.Contains(apiSecret, "•")) && existing.APISecret != "" {
			apiSecret = existing.APISecret
		}

		endpointURL, err := validateProviderEndpointURL(req.EndpointURL)
		if err != nil {
			http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusBadRequest)
			return
		}
		if endpointURL == "" {
			endpointURL = existing.EndpointURL
		}

		saved := providerConfigRecord{
			Provider:    provID,
			AccountID:   accountID,
			APIKey:      apiKey,
			APISecret:   apiSecret,
			EndpointURL: endpointURL,
			Disabled:    false,
		}

		switch provID {
		case "ALPACA":
			if s.alpacaProv != nil {
				s.alpacaProv.SetCredentials(apiKey, apiSecret)
			}
			if err := saveProviderRecord(r.Context(), s.storage, saved); err != nil {
				log.Printf("[Server] Failed to persist ALPACA credentials: %v\n", err)
			}
		case "OANDA":
			envLower := strings.ToLower(strings.TrimSpace(apiSecret))
			if envLower == "" {
				envLower = "practice"
			}
			if envLower != "practice" && envLower != "live" {
				http.Error(w, `{"error":"invalid OANDA environment: expected 'practice' or 'live'"}`, http.StatusBadRequest)
				return
			}
			saved.APISecret = envLower
			if s.oandaProv != nil {
				s.oandaProv.SetCredentials(accountID, apiKey, envLower)
			}
			if err := saveProviderRecord(r.Context(), s.storage, saved); err != nil {
				log.Printf("[Server] Failed to persist OANDA credentials: %v\n", err)
			}
		case "DATABRIDGE":
			if s.bridgeProv != nil {
				if err := s.bridgeProv.SetConfig(accountID, apiKey, apiSecret, endpointURL); err != nil {
					http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusBadRequest)
					return
				}
				_, _, normalizedEnv, normalizedURL, _ := s.bridgeProv.RawConfig()
				saved.APISecret = normalizedEnv
				saved.EndpointURL = normalizedURL
			}
			s.provMu.Lock()
			delete(s.disabledProviders, provID)
			s.provMu.Unlock()
			s.registerBuiltInProvider(provID)
			if err := saveProviderRecord(r.Context(), s.storage, saved); err != nil {
				log.Printf("[Server] Failed to persist DataBridge config: %v\n", err)
			}
		case "BINANCE":
			envLower := strings.ToLower(strings.TrimSpace(apiSecret))
			if envLower != "us" {
				envLower = "global"
			}
			saved.APISecret = envLower
			if s.binanceProv != nil {
				s.binanceProv.SetEnvironment(envLower)
				if endpointURL != "" {
					s.binanceProv.SetBaseURL(endpointURL)
				}
				saved.EndpointURL = s.binanceProv.BaseURL()
			}
			s.provMu.Lock()
			delete(s.disabledProviders, provID)
			s.provMu.Unlock()
			s.registerBuiltInProvider(provID)
			if err := saveProviderRecord(r.Context(), s.storage, saved); err != nil {
				log.Printf("[Server] Failed to persist BINANCE config: %v\n", err)
			}
		case "BYBIT", "COINBASE":
			envLower := strings.ToLower(strings.TrimSpace(apiSecret))
			if envLower == "" {
				envLower = "live"
			}
			saved.APISecret = envLower
			if provID == "BYBIT" && s.bybitProv != nil {
				if endpointURL != "" {
					s.bybitProv.SetBaseURL(endpointURL)
				}
				saved.EndpointURL = s.bybitProv.BaseURL()
			} else if provID == "COINBASE" && s.coinbaseProv != nil {
				if endpointURL != "" {
					s.coinbaseProv.SetBaseURL(endpointURL)
				}
				saved.EndpointURL = s.coinbaseProv.BaseURL()
			}
			s.provMu.Lock()
			delete(s.disabledProviders, provID)
			s.provMu.Unlock()
			s.registerBuiltInProvider(provID)
			if err := saveProviderRecord(r.Context(), s.storage, saved); err != nil {
				log.Printf("[Server] Failed to persist %s config: %v\n", provID, err)
			}
		case "TWELVEDATA", "IBKR":
			http.Error(w, fmt.Sprintf(`{"error":"%s feed adapter is in development for an upcoming release"}`, provID), http.StatusBadRequest)
			return
		default:
			http.Error(w, `{"error":"unsupported provider"}`, http.StatusBadRequest)
			return
		}

		json.NewEncoder(w).Encode(map[string]interface{}{
			"s":        "ok",
			"provider": provID,
			"status":   "configured",
		})
		return
	}

	if r.Method == http.MethodDelete {
		provID := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("provider")))
		if provID == "" {
			http.Error(w, `{"error":"provider query parameter is required"}`, http.StatusBadRequest)
			return
		}
		switch provID {
		case "ALPACA":
			if s.alpacaProv != nil {
				s.alpacaProv.SetCredentials("", "")
			}
			if s.storage != nil {
				_ = s.storage.DeleteAPIKey(r.Context(), provID)
			}
		case "OANDA":
			if s.oandaProv != nil {
				s.oandaProv.SetCredentials("", "", "")
			}
			if s.storage != nil {
				_ = s.storage.DeleteAPIKey(r.Context(), provID)
			}
		case "DATABRIDGE", "BINANCE", "BYBIT", "COINBASE":
			if provID == "DATABRIDGE" && s.bridgeProv != nil {
				s.bridgeProv.SetEnabled(false)
			}
			if s.coordinator != nil {
				s.coordinator.UnregisterProvider(provID)
			}
			s.provMu.Lock()
			s.disabledProviders[provID] = true
			s.provMu.Unlock()
			existing, _ := loadProviderRecord(r.Context(), s.storage, provID)
			existing.Provider = provID
			existing.APIKey = ""
			existing.Disabled = true
			_ = saveProviderRecord(r.Context(), s.storage, existing)
		default:
			http.Error(w, `{"error":"unsupported provider"}`, http.StatusBadRequest)
			return
		}
		json.NewEncoder(w).Encode(map[string]interface{}{
			"s":        "ok",
			"provider": provID,
			"status":   "disconnected",
		})
		return
	}

	http.Error(w, `{"error":"method not allowed"}`, http.StatusMethodNotAllowed)
}

func isAllowedOrigin(origin string) bool {
	if origin == "" {
		return true // Same-origin or non-browser client
	}
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	hostname := strings.ToLower(u.Hostname())
	return hostname == "localhost" || hostname == "127.0.0.1" || hostname == "::1" || hostname == "[::1]"
}

func enableCORS(w http.ResponseWriter, r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin != "" {
		if isAllowedOrigin(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		} else {
			// External origin attempting cross-origin access to localhost workstation
			if r.Method == http.MethodOptions {
				http.Error(w, `{"error":"forbidden origin"}`, http.StatusForbidden)
				return false
			}
			// Block unsafe cross-origin state changes to protect against localhost CSRF
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				http.Error(w, `{"error":"forbidden cross-origin mutation"}`, http.StatusForbidden)
				return false
			}
			// For cross-origin GET requests from untrusted origins, do NOT set Access-Control-Allow-Origin
			// so the browser's Same-Origin Policy will block the script from reading response data.
		}
	} else {
		// Same-origin or direct API client
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
	}

	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return false
	}
	return true
}

func IsLoopbackHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "" {
		return true
	}
	return h == "127.0.0.1" || h == "localhost" || h == "::1" || h == "[::1]" || strings.HasPrefix(h, "127.")
}

func (s *Server) SetAuthToken(token string) {
	s.authToken = strings.TrimSpace(token)
	if s.streamHub != nil {
		s.streamHub.SetAuthToken(s.authToken)
	}
}

func (s *Server) SetBindHost(host string) {
	s.bindHost = strings.TrimSpace(host)
}

func (s *Server) SetVersion(v string) {
	s.version = strings.TrimSpace(v)
}

func (s *Server) Version() string {
	if s.version != "" {
		return s.version
	}
	return "v0.4.0"
}

func isAllowedHost(hostHeader string) bool {
	raw := strings.TrimSpace(hostHeader)
	if raw == "" {
		return false
	}
	host := raw
	if h, _, err := net.SplitHostPort(raw); err == nil {
		host = h
	} else if strings.HasPrefix(raw, "[") && strings.HasSuffix(raw, "]") {
		host = raw[1 : len(raw)-1]
	}
	h := strings.ToLower(host)
	return h == "localhost" || h == "127.0.0.1" || h == "::1" || strings.HasPrefix(h, "127.")
}

func (s *Server) ValidateAuth(r *http.Request) bool {
	if s.authToken == "" {
		return true // No authentication required in local loopback mode
	}
	expected := []byte(s.authToken)
	// Check query param (needed for WebSockets and simple curls)
	if token := r.URL.Query().Get("token"); subtle.ConstantTimeCompare([]byte(token), expected) == 1 {
		return true
	}
	// Check Authorization header
	auth := r.Header.Get("Authorization")
	if auth != "" {
		if strings.HasPrefix(auth, "Bearer ") {
			auth = strings.TrimPrefix(auth, "Bearer ")
		}
		if subtle.ConstantTimeCompare([]byte(auth), expected) == 1 {
			return true
		}
	}
	return false
}

// Handler returns the HTTP handler wrapped with optional token authentication, loopback Host verification, and gzip compression middleware.
func (s *Server) Handler() http.Handler {
	return gzipMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.authToken == "" && s.bindHost != "" && IsLoopbackHost(s.bindHost) {
			if !isAllowedHost(r.Host) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusForbidden)
				w.Write([]byte(`{"error":"forbidden host"}`))
				return
			}
		}
		if s.authToken != "" {
			// Health check, docs, and non-API static assets are public
			isPublic := r.URL.Path == "/api/health" || strings.HasPrefix(r.URL.Path, "/docs/") || !strings.HasPrefix(r.URL.Path, "/api/")
			if !isPublic && !s.ValidateAuth(r) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusUnauthorized)
				w.Write([]byte(`{"error":"unauthorized: invalid or missing authentication token"}`))
				return
			}
		}
		s.mux.ServeHTTP(w, r)
	}))
}

func (s *Server) Start(addr string) error {
	s.server = &http.Server{
		Addr:              addr,
		Handler:           s.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20, // 1 MB
	}
	log.Printf("[ORDERCRAFT] Server listening on %s\n", addr)
	return s.server.ListenAndServe()
}

func (s *Server) Serve(listener net.Listener) error {
	s.server = &http.Server{
		Handler:           s.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20, // 1 MB
	}
	log.Printf("[ORDERCRAFT] Server listening on %s\n", listener.Addr().String())
	return s.server.Serve(listener)
}

func (s *Server) Shutdown(ctx context.Context) error {
	if s.bridgeProv != nil {
		_ = s.bridgeProv.Close()
	}
	if s.streamHub != nil {
		s.streamHub.Close()
	}
	if s.server != nil {
		return s.server.Shutdown(ctx)
	}
	return nil
}
