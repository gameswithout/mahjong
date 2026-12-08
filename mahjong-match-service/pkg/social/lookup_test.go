package social

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func handler() *LookupHandler {
	return &LookupHandler{
		Authenticate: func(*http.Request) (string, error) { return "self", nil },
		IsGuest:      func(context.Context, string) (bool, error) { return false, nil },
		Lookup: func(context.Context, string) (Friend, error) {
			return Friend{UserID: "friend", DisplayName: "Player"}, nil
		},
	}
}
func run(h *LookupHandler, body string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", "/friends/find", strings.NewReader(body)))
	return w
}
func TestLookupBoundary(t *testing.T) {
	tests := []struct {
		name  string
		alter func(*LookupHandler)
		body  string
		code  int
	}{
		{"unauthenticated", func(h *LookupHandler) {
			h.Authenticate = func(*http.Request) (string, error) { return "", errors.New("invalid") }
		}, `{"email":"friend@example.com"}`, 401},
		{"guest", func(h *LookupHandler) { h.IsGuest = func(context.Context, string) (bool, error) { return true, nil } }, `{"email":"friend@example.com"}`, 403},
		{"invalid", func(*LookupHandler) {}, `{"email":"friend"}`, 400},
		{"display-name", func(*LookupHandler) {}, `{"email":"Friend <friend@example.com>"}`, 400},
		{"missing", func(h *LookupHandler) {
			h.Lookup = func(context.Context, string) (Friend, error) { return Friend{}, ErrNotFound }
		}, `{"email":"friend@example.com"}`, 404},
		{"upstream", func(h *LookupHandler) {
			h.Lookup = func(context.Context, string) (Friend, error) { return Friend{}, errors.New("secret detail") }
		}, `{"email":"friend@example.com"}`, 503},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := handler()
			tt.alter(h)
			w := run(h, tt.body)
			if w.Code != tt.code {
				t.Fatalf("got %d: %s", w.Code, w.Body.String())
			}
			if strings.Contains(w.Body.String(), "secret detail") {
				t.Fatal("leaked upstream error")
			}
		})
	}
}
func TestExactEmailAndRateLimit(t *testing.T) {
	h := handler()
	h.Lookup = func(_ context.Context, email string) (Friend, error) {
		if email != "friend@example.com" {
			t.Fatalf("unexpected query %q", email)
		}
		return Friend{UserID: "friend", DisplayName: "Player"}, nil
	}
	for i := 0; i < 5; i++ {
		w := run(h, `{"email":"Friend@Example.com"}`)
		if w.Code != 200 || strings.Contains(w.Body.String(), "@") {
			t.Fatalf("unexpected response %d %s", w.Code, w.Body.String())
		}
	}
	if w := run(h, `{"email":"friend@example.com"}`); w.Code != 429 {
		t.Fatalf("not rate limited: %d", w.Code)
	}
}
