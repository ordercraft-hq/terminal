package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/ordercraft-hq/terminal/internal/storage"
)

func TestProvidersStatusAPI(t *testing.T) {
	tmpDB := "test_api_providers.db"
	defer os.Remove(tmpDB)

	st, err := storage.NewStorage(tmpDB)
	if err != nil {
		t.Fatalf("Failed to init storage: %v", err)
	}
	defer st.Close()

	srv := NewServer(st)

	req := httptest.NewRequest(http.MethodGet, "/api/providers/status", nil)
	w := httptest.NewRecorder()
	srv.mux.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200, got %d", w.Code)
	}

	var resp struct {
		Count                 int                      `json:"count"`
		Providers             []map[string]interface{} `json:"providers"`
		AvailableIntegrations []map[string]interface{} `json:"availableIntegrations"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("Failed to decode response: %v", err)
	}

	// 1. In unconfigured default state, only free crypto providers (3) are connected
	if resp.Count < 3 {
		t.Fatalf("Expected at least 3 default free providers, got %d: %+v", resp.Count, resp.Providers)
	}

	foundBybit := false
	foundCoinbase := false
	for _, p := range resp.Providers {
		if p["id"] == "BYBIT" {
			foundBybit = true
			if p["name"] != "Bybit v5 Public & Derivatives" {
				t.Errorf("Unexpected Bybit name: %v", p["name"])
			}
			intervals, ok := p["supportedIntervals"].([]interface{})
			if !ok || len(intervals) < 10 {
				t.Errorf("Unexpected Bybit intervals: %v", intervals)
			}
		}
		if p["id"] == "COINBASE" {
			foundCoinbase = true
			if p["name"] != "Coinbase Advanced (Spot & Perpetuals)" {
				t.Errorf("Unexpected Coinbase name: %v", p["name"])
			}
			intervals, ok := p["supportedIntervals"].([]interface{})
			if !ok || len(intervals) < 6 {
				t.Errorf("Unexpected Coinbase intervals: %v", intervals)
			}
		}
	}

	if !foundBybit {
		t.Errorf("BYBIT not found in providers status: %+v", resp.Providers)
	}
	if !foundCoinbase {
		t.Errorf("COINBASE not found in providers status: %+v", resp.Providers)
	}

	// 2. Unconfigured Alpaca and OANDA must be in availableIntegrations
	foundAlpacaAvail := false
	foundOandaAvail := false
	for _, integ := range resp.AvailableIntegrations {
		if integ["id"] == "ALPACA" {
			foundAlpacaAvail = true
		}
		if integ["id"] == "OANDA" {
			foundOandaAvail = true
		}
	}
	if !foundAlpacaAvail {
		t.Errorf("ALPACA should be in availableIntegrations when unconfigured: %+v", resp.AvailableIntegrations)
	}
	if !foundOandaAvail {
		t.Errorf("OANDA should be in availableIntegrations when unconfigured: %+v", resp.AvailableIntegrations)
	}

	// 3. Test configuring Alpaca via POST /api/providers/configure
	cfgPayload := `{"provider":"ALPACA","apiKey":"test_key","apiSecret":"test_secret"}`
	cfgReq := httptest.NewRequest(http.MethodPost, "/api/providers/configure", strings.NewReader(cfgPayload))
	cfgW := httptest.NewRecorder()
	srv.mux.ServeHTTP(cfgW, cfgReq)
	if cfgW.Code != http.StatusOK {
		t.Fatalf("Expected 200 from configure endpoint, got %d", cfgW.Code)
	}

	// 4. Verify Alpaca is now in Providers
	req2 := httptest.NewRequest(http.MethodGet, "/api/providers/status", nil)
	w2 := httptest.NewRecorder()
	srv.mux.ServeHTTP(w2, req2)
	var resp2 struct {
		Count     int                      `json:"count"`
		Providers []map[string]interface{} `json:"providers"`
	}
	_ = json.Unmarshal(w2.Body.Bytes(), &resp2)
	foundAlpacaConnected := false
	for _, p := range resp2.Providers {
		if p["id"] == "ALPACA" {
			foundAlpacaConnected = true
			if p["name"] != "Alpaca Markets (US Equities & Crypto)" {
				t.Errorf("Unexpected Alpaca name: %v", p["name"])
			}
		}
	}
	if !foundAlpacaConnected {
		t.Errorf("ALPACA should be in connected providers after configuring: %+v", resp2.Providers)
	}
}

func TestProviderEditAndDeleteLifecycle(t *testing.T) {
	tmpDB := "test_provider_edit_delete.db"
	defer os.Remove(tmpDB)

	st, err := storage.NewStorage(tmpDB)
	if err != nil {
		t.Fatalf("Failed to init storage: %v", err)
	}
	defer st.Close()

	srv := NewServer(st)
	defer srv.bridgeProv.Close()

	// 1. Verify DATABRIDGE and BINANCE start connected and expose editable/deletable flags
	req := httptest.NewRequest(http.MethodGet, "/api/providers/status", nil)
	w := httptest.NewRecorder()
	srv.mux.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200, got %d", w.Code)
	}

	var status1 struct {
		Providers []map[string]interface{} `json:"providers"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &status1); err != nil {
		t.Fatalf("Failed to decode status: %v", err)
	}
	foundBridge := false
	for _, p := range status1.Providers {
		if p["editable"] != true || p["deletable"] != true {
			t.Errorf("Provider %v should have editable=true and deletable=true", p["id"])
		}
		if p["id"] == "DATABRIDGE" {
			foundBridge = true
			if p["dataTier"] != "L2" {
				t.Errorf("Expected DATABRIDGE dataTier=L2, got %v", p["dataTier"])
			}
		}
	}
	if !foundBridge {
		t.Fatalf("Expected DATABRIDGE in default connected providers")
	}

	// 2. Edit DATABRIDGE configuration (endpoint URL, accountId, token, delayed env)
	editBody := `{"provider":"DATABRIDGE","accountId":"acct-l2-1","apiKey":"secret_bridge_token_9999","apiSecret":"delayed","endpointUrl":"http://127.0.0.1:9099"}`
	editReq := httptest.NewRequest(http.MethodPost, "/api/providers/configure", strings.NewReader(editBody))
	editW := httptest.NewRecorder()
	srv.mux.ServeHTTP(editW, editReq)
	if editW.Code != http.StatusOK {
		t.Fatalf("Expected 200 editing DATABRIDGE, got %d (%s)", editW.Code, editW.Body.String())
	}

	// Verify masked key, endpointUrl, and environment reflected cleanly
	wCheck := httptest.NewRecorder()
	srv.mux.ServeHTTP(wCheck, httptest.NewRequest(http.MethodGet, "/api/providers/status", nil))
	var status2 struct {
		Providers []map[string]interface{} `json:"providers"`
	}
	_ = json.Unmarshal(wCheck.Body.Bytes(), &status2)
	var masked string
	for _, p := range status2.Providers {
		if p["id"] == "DATABRIDGE" {
			if p["endpointUrl"] != "http://127.0.0.1:9099" {
				t.Errorf("Expected updated endpointUrl, got %v", p["endpointUrl"])
			}
			if p["savedSecret"] != "delayed" {
				t.Errorf("Expected savedSecret=delayed, got %v", p["savedSecret"])
			}
			if p["accountId"] != "acct-l2-1" {
				t.Errorf("Expected accountId=acct-l2-1, got %v", p["accountId"])
			}
			masked, _ = p["maskedApiKey"].(string)
			if !strings.Contains(masked, "•") || strings.Contains(masked, "secret_bridge_token") {
				t.Errorf("Expected safely masked token, got %q", masked)
			}
		}
	}

	// 3. Re-saving with the masked token should preserve the real secret in storage
	maskedBody := `{"provider":"DATABRIDGE","accountId":"acct-l2-2","apiKey":"` + masked + `","apiSecret":"live","endpointUrl":"http://127.0.0.1:9099"}`
	maskedW := httptest.NewRecorder()
	srv.mux.ServeHTTP(maskedW, httptest.NewRequest(http.MethodPost, "/api/providers/configure", strings.NewReader(maskedBody)))
	if maskedW.Code != http.StatusOK {
		t.Fatalf("Expected 200 saving with masked token, got %d", maskedW.Code)
	}
	_, actualKey, actualEnv, _, _ := srv.bridgeProv.RawConfig()
	if actualKey != "secret_bridge_token_9999" || actualEnv != "live" {
		t.Errorf("Expected preserved real token and env=live, got key=%q env=%q", actualKey, actualEnv)
	}

	// 4. Reject invalid endpoint URL safely
	badReq := httptest.NewRequest(http.MethodPost, "/api/providers/configure", strings.NewReader(`{"provider":"DATABRIDGE","endpointUrl":"ftp://invalid-host"}`))
	badW := httptest.NewRecorder()
	srv.mux.ServeHTTP(badW, badReq)
	if badW.Code != http.StatusBadRequest {
		t.Fatalf("Expected 400 for invalid endpointUrl scheme, got %d", badW.Code)
	}

	// 5. Delete / disconnect DATABRIDGE and BINANCE, confirm persisted across NewServer reload
	delBridgeW := httptest.NewRecorder()
	srv.mux.ServeHTTP(delBridgeW, httptest.NewRequest(http.MethodDelete, "/api/providers/configure?provider=DATABRIDGE", nil))
	if delBridgeW.Code != http.StatusOK {
		t.Fatalf("Expected 200 deleting DATABRIDGE, got %d", delBridgeW.Code)
	}
	delBinanceW := httptest.NewRecorder()
	srv.mux.ServeHTTP(delBinanceW, httptest.NewRequest(http.MethodDelete, "/api/providers/configure?provider=BINANCE", nil))
	if delBinanceW.Code != http.StatusOK {
		t.Fatalf("Expected 200 deleting BINANCE, got %d", delBinanceW.Code)
	}

	if _, ok := srv.coordinator.GetProvider("DATABRIDGE"); ok {
		t.Errorf("Expected DATABRIDGE unregistered from coordinator after delete")
	}
	if _, ok := srv.coordinator.GetProvider("BINANCE"); ok {
		t.Errorf("Expected BINANCE unregistered from coordinator after delete")
	}

	// Reload new server against same SQLite DB and verify disabled providers stay in availableIntegrations
	srvReload := NewServer(st)
	defer srvReload.bridgeProv.Close()

	wReload := httptest.NewRecorder()
	srvReload.mux.ServeHTTP(wReload, httptest.NewRequest(http.MethodGet, "/api/providers/status", nil))
	var reloadResp struct {
		Providers             []map[string]interface{} `json:"providers"`
		AvailableIntegrations []map[string]interface{} `json:"availableIntegrations"`
	}
	_ = json.Unmarshal(wReload.Body.Bytes(), &reloadResp)

	for _, p := range reloadResp.Providers {
		if p["id"] == "DATABRIDGE" || p["id"] == "BINANCE" {
			t.Errorf("Deleted provider %v should not return in connected providers after reload", p["id"])
		}
	}
	seenAvail := map[string]bool{}
	for _, integ := range reloadResp.AvailableIntegrations {
		if id, ok := integ["id"].(string); ok {
			seenAvail[id] = true
		}
	}
	if !seenAvail["DATABRIDGE"] || !seenAvail["BINANCE"] {
		t.Errorf("Expected DATABRIDGE & BINANCE in availableIntegrations after delete, got %+v", reloadResp.AvailableIntegrations)
	}

	// 6. Re-enable DATABRIDGE cleanly via POST
	reenableW := httptest.NewRecorder()
	srvReload.mux.ServeHTTP(reenableW, httptest.NewRequest(http.MethodPost, "/api/providers/configure", strings.NewReader(`{"provider":"DATABRIDGE","endpointUrl":"http://127.0.0.1:8088"}`)))
	if reenableW.Code != http.StatusOK {
		t.Fatalf("Expected 200 re-enabling DATABRIDGE, got %d", reenableW.Code)
	}
	if _, ok := srvReload.coordinator.GetProvider("DATABRIDGE"); !ok {
		t.Errorf("Expected DATABRIDGE re-registered in coordinator after re-enable")
	}
}
