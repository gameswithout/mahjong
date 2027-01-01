package main

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func TestAGSAPIBaseURL(t *testing.T) {
	for _, tc := range []struct{ input, want string }{
		{"http://936895-314916.ext.gamingservices.xsolla.com", "https://936895-314916.gamingservices.xsolla.com"},
		{"https://936895-314916.ext.gamingservices.xsolla.com", "https://936895-314916.gamingservices.xsolla.com"},
		{"https://936895-314916.gamingservices.xsolla.com", "https://936895-314916.gamingservices.xsolla.com"},
		{"http://localhost:8000", "http://localhost:8000"},
		{"https://other.example.com", "https://other.example.com"},
		{"https://a.b.ext.gamingservices.xsolla.com", "https://a.b.ext.gamingservices.xsolla.com"},
	} {
		t.Run(tc.input, func(t *testing.T) {
			if got := agsAPIBaseURL(tc.input); got != tc.want {
				t.Fatalf("got %q, want %q", got, tc.want)
			}
		})
	}
}

func (fn roundTripFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return fn(request)
}

func TestAGSSessionProxy_ForwardsOnlyPublicSessionRequests(t *testing.T) {
	var gotPath string
	var gotAuthorization string
	var gotBody string
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		gotPath = r.URL.RequestURI()
		gotAuthorization = r.Header.Get("Authorization")
		body, _ := io.ReadAll(r.Body)
		gotBody = string(body)
		return &http.Response{
			StatusCode: http.StatusCreated,
			Header:     http.Header{"Content-Type": []string{"application/json"}},
			Body:       io.NopCloser(strings.NewReader(`{"gameSessionId":"session-1"}`)),
		}, nil
	})}

	proxy := newAGSSessionProxy("/ext-app", "https://ags.example.test", client)
	request := httptest.NewRequest(
		http.MethodPost,
		"/ext-app/ags/session/v1/public/namespaces/ns/gamesession?test=true",
		strings.NewReader(`{"attributes":{}}`),
	)
	request.Header.Set("Authorization", "Bearer player-token")
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	proxy.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusCreated {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusCreated)
	}
	if gotPath != "/session/v1/public/namespaces/ns/gamesession?test=true" {
		t.Fatalf("upstream path = %q", gotPath)
	}
	if gotAuthorization != "Bearer player-token" {
		t.Fatalf("Authorization = %q", gotAuthorization)
	}
	if gotBody != `{"attributes":{}}` {
		t.Fatalf("body = %q", gotBody)
	}
	if got := recorder.Header().Get("Content-Type"); got != "application/json" {
		t.Fatalf("Content-Type = %q", got)
	}
	if !proxy.matches("/ext-app/ags/session/v1/public/namespaces/ns/gamesession") {
		t.Fatal("public Session route did not match")
	}
	if proxy.matches("/ext-app/ags/iam/v3/oauth/token") {
		t.Fatal("non-Session route matched the Session relay")
	}
	if proxy.matches("/ext-app/ags/session/v1/admin/namespaces/ns/gamesession") {
		t.Fatal("admin Session route matched the public Session relay")
	}
}

func TestAGSSessionProxy_RejectsUnsupportedMethods(t *testing.T) {
	proxy := newAGSSessionProxy("/ext-app", "https://example.test", http.DefaultClient)
	request := httptest.NewRequest(
		http.MethodPatch,
		"/ext-app/ags/session/v1/public/namespaces/ns/gamesession",
		nil,
	)
	recorder := httptest.NewRecorder()
	proxy.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusMethodNotAllowed)
	}
}

func TestPostgresDSN_EncodesCredentialsAndTLSOptions(t *testing.T) {
	dsn := postgresDSN(
		"database.internal:5432",
		"mahjong-user",
		"p@ss:/?# word",
		"mahjong_match",
		"/certs/aurora root.pem",
	)
	parsed, err := url.Parse(dsn)
	if err != nil {
		t.Fatalf("url.Parse() error = %v", err)
	}
	if got := parsed.User.Username(); got != "mahjong-user" {
		t.Fatalf("username = %q", got)
	}
	if got, _ := parsed.User.Password(); got != "p@ss:/?# word" {
		t.Fatalf("password did not round trip")
	}
	if parsed.Host != "database.internal:5432" || parsed.Path != "/mahjong_match" {
		t.Fatalf("address = %s%s", parsed.Host, parsed.Path)
	}
	if parsed.Query().Get("sslmode") != "verify-full" ||
		parsed.Query().Get("sslrootcert") != "/certs/aurora root.pem" {
		t.Fatalf("TLS query = %v", parsed.Query())
	}
}

func TestPostgresDSN_LocalConnectionDoesNotForceTLS(t *testing.T) {
	dsn := postgresDSN(
		"127.0.0.1:5432",
		"postgres",
		"postgres",
		"mahjong_match",
		"",
	)
	parsed, err := url.Parse(dsn)
	if err != nil {
		t.Fatalf("url.Parse() error = %v", err)
	}
	if parsed.Query().Has("sslmode") || parsed.Query().Has("sslrootcert") {
		t.Fatalf("local TLS query = %v, want empty", parsed.Query())
	}
}

func TestCorsMiddleware_AnswersPreflightWithoutReachingTheHandler(t *testing.T) {
	called := false
	handler := corsMiddleware(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { called = true }))

	request := httptest.NewRequest(http.MethodOptions, "/v1/namespaces/ns/sessions/s/matches/m/join", nil)
	request.Header.Set("Origin", "https://gameswithout.github.io")
	request.Header.Set("Access-Control-Request-Method", "POST")
	request.Header.Set("Access-Control-Request-Headers", "authorization,content-type")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	if called {
		t.Fatal("preflight request reached the wrapped handler")
	}
	if recorder.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusNoContent)
	}
	if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != "*" {
		t.Fatalf("Access-Control-Allow-Origin = %q", got)
	}
	if got := recorder.Header().Get("Access-Control-Allow-Headers"); got != "Authorization, Content-Type, If-None-Match" {
		t.Fatalf("Access-Control-Allow-Headers = %q", got)
	}
	if got := recorder.Header().Get("Access-Control-Allow-Methods"); got != "GET, POST, PUT, DELETE, OPTIONS" {
		t.Fatalf("Access-Control-Allow-Methods = %q", got)
	}
}

// Conditional GET is a browser feature, and a browser cannot use it unless
// both halves of the CORS contract are in place: permission to send
// If-None-Match, and permission to read the ETag back. Missing either one
// makes the whole feature silently do nothing, and only in a browser — which
// is exactly how it shipped and got past a curl check.
func TestCorsMiddleware_LetsBrowsersUseConditionalGet(t *testing.T) {
	handler := corsMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("ETag", `W/"abc"`)
		w.WriteHeader(http.StatusOK)
	}))

	preflight := httptest.NewRequest(http.MethodOptions, "/v1/namespaces/ns/sessions/s/matches/m", nil)
	preflight.Header.Set("Origin", "https://gameswithout.github.io")
	preflight.Header.Set("Access-Control-Request-Method", "GET")
	preflight.Header.Set("Access-Control-Request-Headers", "authorization,if-none-match")
	preflightRecorder := httptest.NewRecorder()
	handler.ServeHTTP(preflightRecorder, preflight)

	allowed := preflightRecorder.Header().Get("Access-Control-Allow-Headers")
	if !strings.Contains(strings.ToLower(allowed), "if-none-match") {
		t.Errorf("Access-Control-Allow-Headers = %q, want it to permit If-None-Match", allowed)
	}

	request := httptest.NewRequest(http.MethodGet, "/v1/namespaces/ns/sessions/s/matches/m", nil)
	request.Header.Set("Origin", "https://gameswithout.github.io")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	exposed := recorder.Header().Get("Access-Control-Expose-Headers")
	if !strings.Contains(strings.ToLower(exposed), "etag") {
		t.Errorf("Access-Control-Expose-Headers = %q, want it to expose ETag", exposed)
	}
}

func TestCorsMiddleware_AddsOriginHeaderToRealRequests(t *testing.T) {
	handler := corsMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	request := httptest.NewRequest(http.MethodPost, "/v1/namespaces/ns/sessions/s/matches/m/join", nil)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != "*" {
		t.Fatalf("Access-Control-Allow-Origin = %q", got)
	}
}

func TestAGSProxyMatchmakingTicketRoutes(t *testing.T) {
	proxy := newAGSSessionProxy("/ext-app", "https://ags.example.test", &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path != "/match2/v1/namespaces/ns/match-tickets/ticket" || r.Header.Get("Authorization") != "Bearer player" {
			t.Fatalf("unexpected forwarded request")
		}
		return &http.Response{StatusCode: 204, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(""))}, nil
	})})
	for _, path := range []string{"/ext-app/ags/match2/v1/namespaces/ns/match-tickets", "/ext-app/ags/match2/v1/namespaces/ns/match-tickets/ticket"} {
		if !proxy.matches(path) {
			t.Fatalf("ticket route rejected: %s", path)
		}
	}
	for _, path := range []string{"/ext-app/ags/match2/v1/admin/namespaces/ns/match-pools", "/ext-app/ags/match2/v1/namespaces/ns/match-pools", "/ext-app/ags/match2/v1/namespaces/ns/match-tickets/ticket/admin"} {
		if proxy.matches(path) {
			t.Fatalf("unexpected route allowed: %s", path)
		}
	}
	r := httptest.NewRequest(http.MethodDelete, "/ext-app/ags/match2/v1/namespaces/ns/match-tickets/ticket", nil)
	r.Header.Set("Authorization", "Bearer player")
	w := httptest.NewRecorder()
	proxy.ServeHTTP(w, r)
	if w.Code != 204 {
		t.Fatalf("status=%d", w.Code)
	}
}

func TestSocialProxyAllowlist(t *testing.T) {
	p := newAGSSessionProxy("/ext-app", "https://api.test", http.DefaultClient)
	for _, path := range []string{"friends/namespaces/ns/me", "friends/namespaces/ns/me/incoming", "friends/namespaces/ns/me/request/accept", "lobby/v1/public/presence/namespaces/ns/users/presence", "friends/find"} {
		if !p.matches("/ext-app/ags/" + path) {
			t.Errorf("rejected %s", path)
		}
	}
	for _, path := range []string{"friends/namespaces/ns/users/other", "friends/namespaces/ns/me/admin", "iam/v3/admin/namespaces/ns/users", "friends/namespaces/ns/me/request/extra/path"} {
		if p.matches("/ext-app/ags/" + path) {
			t.Errorf("accepted %s", path)
		}
	}
}

func TestFriendNamesOnlyEnrichSuccessfulOwnGraphReads(t *testing.T) {
	for _, status := range []int{200, 401, 403} {
		t.Run(fmt.Sprint(status), func(t *testing.T) {
			proxy := newAGSSessionProxy("/app", "https://ags.test", &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: status, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(`{"friendIDs":["friend"]}`))}, nil
			})})
			proxy.namespace = "ns"
			called := false
			proxy.friendNames = func(_ context.Context, ids []string) (map[string]string, error) {
				called = true
				if len(ids) != 1 || ids[0] != "friend" {
					t.Fatalf("lookup IDs = %v", ids)
				}
				return map[string]string{"friend": "Train"}, nil
			}
			w := httptest.NewRecorder()
			proxy.ServeHTTP(w, httptest.NewRequest("GET", "/app/ags/friends/namespaces/ns/me?userIds=victim", nil))
			if called != (status == 200) {
				t.Fatalf("lookup invoked for %d: %v", status, called)
			}
			if status == 200 && !strings.Contains(w.Body.String(), `"friend":"Train"`) {
				t.Fatal(w.Body.String())
			}
		})
	}
}

func TestAGSProxy_CloudSaveRoutes(t *testing.T) {
	proxy := newAGSSessionProxy("/ext-app", "https://ags.example.test", &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path != "/cloudsave/v1/namespaces/ns/users/player/records/mahjong-player-settings" || r.Method != http.MethodPut {
			t.Fatalf("unexpected upstream request: %s %s", r.Method, r.URL.Path)
		}
		if r.Header.Get("Authorization") != "Bearer player-token" {
			t.Fatal("caller token missing")
		}
		body, _ := io.ReadAll(r.Body)
		if string(body) != `{"showTutorial":false,"__META":{"is_public":false}}` {
			t.Fatalf("body = %s", body)
		}
		return &http.Response{StatusCode: 204, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(""))}, nil
	})})
	proxy.namespace = "ns"
	for _, tc := range []struct {
		path string
		want bool
	}{
		{"cloudsave/v1/namespaces/ns/users/player/records/mahjong-player-settings", true},
		{"cloudsave/v1/namespaces/ns/users/player/records/mahjong-feedback-123", true},
		{"cloudsave/v1/namespaces/other/users/player/records/mahjong-player-settings", false},
		{"cloudsave/v1/namespaces/ns/users/player/records/wallet", false},
		{"cloudsave/v1/namespaces/ns/users/player/records/mahjong-player-settings/public", false},
		{"cloudsave/v1/admin/namespaces/ns/users/player/records/mahjong-player-settings", false},
	} {
		if got := proxy.matches("/ext-app/ags/" + tc.path); got != tc.want {
			t.Errorf("matches(%s) = %v", tc.path, got)
		}
	}
	request := httptest.NewRequest(http.MethodPut, "/ext-app/ags/cloudsave/v1/namespaces/ns/users/player/records/mahjong-player-settings", strings.NewReader(`{"showTutorial":false,"__META":{"is_public":false}}`))
	request.Header.Set("Authorization", "Bearer player-token")
	recorder := httptest.NewRecorder()
	corsMiddleware(proxy).ServeHTTP(recorder, request)
	if recorder.Code != 204 || recorder.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("response = %d %v", recorder.Code, recorder.Header())
	}
	request = httptest.NewRequest(http.MethodPut, "/ext-app/ags/session/v1/public/namespaces/ns/gamesession", nil)
	recorder = httptest.NewRecorder()
	proxy.ServeHTTP(recorder, request)
	if recorder.Code != 405 {
		t.Fatalf("Session PUT = %d", recorder.Code)
	}
}
