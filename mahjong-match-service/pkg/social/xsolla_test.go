package social

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDirectoryLinkedAccounts(t *testing.T) {
	for _, tc := range []struct {
		name, anonymous, email string
		status                 int
	}{
		{"signed in", "false", "friend@example.com", 200},
		{"guest", "true", "friend@example.com", 403},
		{"partial match", "false", "otherfriend@example.com", 404},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tokens, searches := 0, 0
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				switch r.URL.Path {
				case "/api/oauth2/token":
					tokens++
					r.ParseForm()
					if r.Form.Get("grant_type") != "client_credentials" {
						t.Error("wrong grant")
					}
					w.Write([]byte(`{"access_token":"server-token","expires_in":3600}`))
				case "/iam/v3/public/users/me":
					if r.Header.Get("Authorization") != "Bearer caller-token" {
						t.Error("wrong caller token")
					}
					w.Write([]byte(`{"userId":"caller","platformId":"xsolla","platformUserId":"xsolla-caller"}`))
				case "/api/projects/project/users/search/by_id/xsolla-caller":
					if r.Header.Get("X-SERVER-AUTHORIZATION") != "server-token" {
						t.Error("wrong server token")
					}
					w.Write([]byte(`{"id":"xsolla-caller","email":"self@example.com","is_anonymous":` + tc.anonymous + `,"is_user_active":true,"project_id":"project"}`))
				case "/api/projects/project/users/search":
					searches++
					if r.URL.Query().Get("search_query") != "friend@example.com" {
						t.Error("wrong query")
					}
					w.Write([]byte(`{"users":[{"id":"xsolla-friend","email":"` + tc.email + `","is_anonymous":false,"is_user_active":true}]}`))
				case "/iam/v3/public/namespaces/ns/platforms/xsolla/users/xsolla-friend":
					if r.Header.Get("Authorization") != "Bearer caller-token" || r.Header.Get("X-SERVER-AUTHORIZATION") != "" {
						t.Error("credential crossed services")
					}
					w.Write([]byte(`{"userId":"friend","displayName":"Friend"}`))
				default:
					t.Errorf("unexpected path %s", r.URL.Path)
					http.NotFound(w, r)
				}
			}))
			defer upstream.Close()
			d := &Directory{AGSBaseURL: upstream.URL, LoginBaseURL: upstream.URL + "/api", Namespace: "ns", ProjectID: "project", ClientID: "test", ClientSecret: "fixture", Client: upstream.Client()}
			h := &LookupHandler{Authenticate: func(*http.Request) (string, error) { return "caller", nil }, IsGuest: d.IsGuest, Lookup: d.Lookup}
			r := httptest.NewRequest("POST", "/friends/find", strings.NewReader(`{"email":"friend@example.com"}`))
			r.Header.Set("Authorization", "Bearer caller-token")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != tc.status {
				t.Fatalf("got %d: %s", w.Code, w.Body.String())
			}
			if strings.Contains(w.Body.String(), "@") {
				t.Fatal("email exposed")
			}
			if tokens != 1 {
				t.Errorf("token requests %d", tokens)
			}
			if tc.status == 403 && searches != 0 {
				t.Error("guest searched directory")
			}
		})
	}
}
func TestDirectoryRequiresConfiguration(t *testing.T) {
	_, err := (&Directory{}).serverToken(context.Background())
	if !errors.Is(err, ErrDirectoryConfiguration) {
		t.Fatal(err)
	}
}

func TestDirectoryDiagnosticsExcludeUpstreamDetails(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(403)
		w.Write([]byte(`{"message":"private-email@example.com secret-token"}`))
	}))
	defer upstream.Close()
	d := &Directory{AGSBaseURL: upstream.URL, Client: upstream.Client()}
	h := &LookupHandler{Authenticate: func(*http.Request) (string, error) { return "caller", nil }, IsGuest: d.IsGuest}
	r := httptest.NewRequest("POST", "/friends/find", strings.NewReader(`{"email":"friend@example.com"}`))
	r.Header.Set("Authorization", "Bearer secret-token")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 503 || !strings.Contains(w.Body.String(), `"code":"directory_ags_profile_http_403"`) {
		t.Fatalf("unexpected safe diagnostic: %s", w.Body.String())
	}
	if strings.Contains(w.Body.String(), "secret-token") || strings.Contains(w.Body.String(), "@") || strings.Contains(w.Body.String(), upstream.URL) {
		t.Fatal("private detail exposed")
	}
}
