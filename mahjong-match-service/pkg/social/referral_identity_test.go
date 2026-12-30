package social

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestReferralIdentityUsesLinkedXsollaVerificationAndRegistration(t *testing.T) {
	for _, tc := range []struct {
		name, confirmed, anonymous, active, project, id, registered string
		links                                                       bool
		wantVerified                                                bool
		wantErr                                                     bool
	}{
		{name: "confirmed email OTP account with empty IAM email", confirmed: "true", anonymous: "false", active: "true", project: "project", id: "xsolla-user", registered: "2020-01-01T00:00:00Z", wantVerified: true},
		{name: "optional anonymous flag omitted", confirmed: "true", anonymous: "omit", active: "true", project: "project", id: "xsolla-user", registered: "2020-01-01T00:00:00Z", wantVerified: true},
		{name: "omitted flag unconfirmed", confirmed: "false", anonymous: "omit", active: "true", project: "project", id: "xsolla-user"},
		{name: "link lookup", confirmed: "true", anonymous: "false", active: "true", project: "project", id: "xsolla-user", registered: "2020-01-01T00:00:00Z", links: true, wantVerified: true},
		{name: "unconfirmed", confirmed: "false", anonymous: "false", active: "true", project: "project", id: "xsolla-user"},
		{name: "guest", confirmed: "true", anonymous: "true", active: "true", project: "project", id: "xsolla-user"},
		{name: "inactive", confirmed: "true", anonymous: "false", active: "false", project: "project", id: "xsolla-user"},
		{name: "wrong project", confirmed: "true", anonymous: "false", active: "true", project: "other", id: "xsolla-user", wantErr: true},
		{name: "wrong linked ID", confirmed: "true", anonymous: "false", active: "true", project: "project", id: "other", wantErr: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				switch r.URL.Path {
				case "/iam/v3/public/users/me":
					if r.Header.Get("Authorization") != "Bearer caller" {
						t.Error("caller credential missing")
					}
					platform := `"platformId":"xsolla","platformUserId":"xsolla-user",`
					if tc.links {
						platform = ""
					}
					fmt.Fprintf(w, `{%s"userId":"ags-user","emailAddress":"","emailVerified":false,"createdAt":"2026-12-29T00:00:00Z"}`, platform)
				case "/iam/v3/public/namespaces/ns/users/ags-user/platforms":
					fmt.Fprint(w, `{"data":[{"platformId":"xsolla","platformUserId":"xsolla-user"}]}`)
				case "/api/oauth2/token":
					fmt.Fprint(w, `{"access_token":"server-token","expires_in":3600}`)
				case "/api/projects/project/users/search/by_id/xsolla-user":
					if r.Header.Get("Authorization") != "" || r.Header.Get("X-SERVER-AUTHORIZATION") != "server-token" {
						t.Error("credentials crossed provider boundary")
					}
					anonymousField := fmt.Sprintf(`"is_anonymous":%s,`, tc.anonymous)
					if tc.anonymous == "omit" {
						anonymousField = ""
					}
					fmt.Fprintf(w, `{"id":%q,"email":"user@example.test",%s"is_user_active":%s,"project_id":%q,"is_last_email_confirmed":%s,"registered":%q}`, tc.id, anonymousField, tc.active, tc.project, tc.confirmed, tc.registered)
				default:
					t.Errorf("unexpected path %s", r.URL.Path)
					http.NotFound(w, r)
				}
			}))
			defer server.Close()
			d := &Directory{AGSBaseURL: server.URL, LoginBaseURL: server.URL + "/api", Namespace: "ns", ProjectID: "project", ClientID: "client", ClientSecret: "fixture", Client: server.Client()}
			proof, err := d.ReferralIdentity(context.Background(), "caller")
			if (err != nil) != tc.wantErr {
				t.Fatalf("proof error %v", err)
			}
			if tc.wantErr {
				return
			}
			if proof.UserID != "ags-user" || proof.Verified != tc.wantVerified {
				t.Fatalf("proof %+v", proof)
			}
			if tc.wantVerified && !proof.CreatedAt.Equal(time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)) {
				t.Fatal("used newer AGS link date instead of Xsolla registration date")
			}
		})
	}
}
