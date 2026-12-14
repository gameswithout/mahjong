package store

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCheckoutPassesPlayerIPAndReportsProviderCode(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-User-Ip") != "8.8.8.8" {
			t.Errorf("missing player IP")
		}
		w.WriteHeader(422)
		_, _ = w.Write([]byte(`{"errorCode":1234,"errorMessage":"private user data"}`))
	}))
	defer upstream.Close()
	client := XsollaClient{BaseURL: upstream.URL, Config: Config{ProjectID: 1, MerchantID: 1, APIKey: "key", WebhookSecret: "secret"}}
	_, err := client.Checkout(context.Background(), "player", "en", "8.8.8.8")
	if err == nil || !strings.Contains(err.Error(), "code 1234") || strings.Contains(err.Error(), "private") {
		t.Fatalf("error = %v", err)
	}
}

func TestCheckoutIPv4(t *testing.T) {
	for _, tc := range []struct{ forwarded, remote, want string }{
		{"8.8.8.8, 10.0.0.1", "10.0.0.2:123", "8.8.8.8"},
		{"invalid, 10.0.0.1", "1.1.1.1:123", "1.1.1.1"},
		{"2001:db8::1", "10.0.0.1:123", ""},
	} {
		r := httptest.NewRequest("POST", "/", nil)
		r.Header.Set("X-Forwarded-For", tc.forwarded)
		r.RemoteAddr = tc.remote
		if got := checkoutIPv4(r); got != tc.want {
			t.Errorf("got %q, want %q", got, tc.want)
		}
	}
}
