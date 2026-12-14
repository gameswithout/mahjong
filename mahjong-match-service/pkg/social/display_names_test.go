package social

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDisplayNamePublishUsesAuthenticatedIdentity(t *testing.T) {
	var gotUser, gotName string
	handler := DisplayNameHandler{
		Authenticate: func(*http.Request) (string, error) { return "caller", nil },
		Save:         func(_ context.Context, user, name string) error { gotUser, gotName = user, name; return nil },
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest("POST", "/", strings.NewReader(`{"userId":"victim","displayName":" Train "}`)))
	if w.Code != 204 || gotUser != "caller" || gotName != "Train" {
		t.Fatalf("status %d, user %q, name %q", w.Code, gotUser, gotName)
	}
	for _, body := range []string{`{}`, `{"displayName":"12345678901234567"}`, `{"displayName":"a\nb"}`} {
		w = httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("POST", "/", strings.NewReader(body)))
		if w.Code != 400 {
			t.Fatalf("invalid name status %d", w.Code)
		}
	}
	handler.Authenticate = func(*http.Request) (string, error) { return "", errors.New("bad token") }
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest("POST", "/", strings.NewReader(`{"displayName":"Train"}`)))
	if w.Code != 401 {
		t.Fatalf("unauthenticated status %d", w.Code)
	}
}
