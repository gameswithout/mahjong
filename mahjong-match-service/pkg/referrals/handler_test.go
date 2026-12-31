package referrals

import (
	"context"
	"errors"
	"fmt"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/social"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type fakeRepo struct {
	claims int
	user   string
}

func (f *fakeRepo) ReferralStatus(context.Context, string) (Status, error) {
	return Status{Code: strings.Repeat("a", 32), Count: 8, Target: 8, Unlocked: true, TileID: TileID}, nil
}
func (f *fakeRepo) CaptureReferral(context.Context, string) (string, error) {
	return strings.Repeat("b", 32), nil
}
func (f *fakeRepo) ClaimReferral(_ context.Context, user, ticket string, created time.Time) (string, error) {
	f.claims++
	f.user = user
	return "credited", nil
}
func TestReferralClaimsRequireVerifiedServerIdentity(t *testing.T) {
	for _, tc := range []struct {
		name    string
		profile Profile
		authErr bool
		want    int
	}{
		{"verified", Profile{UserID: "caller", Email: "test@example.test", Verified: true, CreatedAt: time.Now()}, false, 200},
		{"guest", Profile{UserID: "caller"}, false, 403},
		{"unverified", Profile{UserID: "caller", Email: "test@example.test"}, false, 403},
		{"identity mismatch", Profile{UserID: "other", Email: "test@example.test", Verified: true}, false, 503},
		{"missing auth", Profile{}, true, 401},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &fakeRepo{}
			h := Handler{Namespace: "ns", Repo: repo, Authenticate: func(*http.Request) (string, error) {
				if tc.authErr {
					return "", errors.New("unauthorized")
				}
				return "caller", nil
			}, Profile: func(*http.Request) (Profile, error) { return tc.profile, nil }}
			request := httptest.NewRequest("POST", "/v1/namespaces/ns/referrals/claim", strings.NewReader(`{"ticket":"`+strings.Repeat("b", 32)+`","userId":"forged"}`))
			res := httptest.NewRecorder()
			h.ServeHTTP(res, request)
			if res.Code != tc.want {
				t.Fatalf("status %d body %s", res.Code, res.Body.String())
			}
			if tc.want == 200 && (repo.claims != 1 || repo.user != "caller") {
				t.Fatalf("claim used untrusted identity: %+v", repo)
			}
			if tc.want != 200 && repo.claims != 0 {
				t.Fatal("ineligible claim saved")
			}
		})
	}
}
func TestReferralCaptureAndNamespace(t *testing.T) {
	h := Handler{Namespace: "ns", Repo: &fakeRepo{}}
	for _, tc := range []struct {
		path, method, body string
		want               int
	}{
		{"/v1/namespaces/ns/referrals/capture", "POST", `{"code":"` + strings.Repeat("a", 32) + `"}`, 200},
		{"/v1/namespaces/other/referrals/capture", "POST", `{}`, 404},
		{"/v1/namespaces/ns/referrals/capture", "POST", `{"code":"invalid"}`, 400},
		{"/v1/namespaces/ns/referrals/capture", "GET", ``, 405},
	} {
		r := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Fatalf("%s = %d", tc.path, w.Code)
		}
	}
}
func TestIAMProfileUsesCallerTokenAndServerFields(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/iam/v3/public/users/me" || r.Header.Get("Authorization") != "Bearer caller" {
			t.Error("wrong identity request")
		}
		_, _ = w.Write([]byte(`{"userId":"caller","emailAddress":"a@example.test","emailVerified":true,"createdAt":"2026-12-29T00:00:00Z"}`))
	}))
	defer server.Close()
	req := httptest.NewRequest("POST", "/", nil)
	req.Header.Set("Authorization", "Bearer caller")
	profile, err := IAMProfile(server.URL, server.Client())(req)
	if err != nil || !profile.Verified || profile.CreatedAt.IsZero() {
		t.Fatalf("%+v %v", profile, err)
	}
}

func TestIdentityFailureReferenceDoesNotExposePrivateError(t *testing.T) {
	for _, tc := range []struct {
		err       error
		reference string
	}{
		{&social.DirectoryError{Stage: "login_profile_http", Status: 403}, "login_profile_http_403"},
		{fmt.Errorf("wrapped: %w", &social.DirectoryError{Stage: "ags_links_http", Status: 403}), "ags_links_http_403"},
		{errors.New("private-email-and-token"), "identity_unavailable"},
		{&social.DirectoryError{Stage: "private-email-and-token", Status: 500}, "identity_unavailable"},
	} {
		repo := &fakeRepo{}
		h := Handler{Namespace: "ns", Repo: repo, Authenticate: func(*http.Request) (string, error) { return "caller", nil }, Profile: func(*http.Request) (Profile, error) { return Profile{}, tc.err }}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/v1/namespaces/ns/referrals/status", nil))
		if w.Code != 503 || !strings.Contains(w.Body.String(), tc.reference) || strings.Contains(w.Body.String(), "private-email-and-token") || repo.claims != 0 {
			t.Fatalf("unsafe/missing diagnostic: %d %s", w.Code, w.Body.String())
		}
	}
}

type rewardRepo struct {
	fakeRepo
	eligible bool
	claimed  bool
}

func (r *rewardRepo) ClaimReferralReward(_ context.Context, user string) (Status, error) {
	r.user = user
	if !r.eligible {
		return Status{}, ErrRewardNotEligible
	}
	r.claimed = true
	return Status{Count: 8, Unlocked: true, Claimed: true, TileID: TileID}, nil
}
func TestRewardClaimUsesAuthenticatedIdentityAndEligibility(t *testing.T) {
	for _, eligible := range []bool{false, true} {
		repo := &rewardRepo{eligible: eligible}
		h := Handler{Namespace: "ns", Repo: repo, Authenticate: func(*http.Request) (string, error) { return "caller", nil }, Profile: func(*http.Request) (Profile, error) {
			return Profile{UserID: "caller", Email: "test@example.test", Verified: true}, nil
		}}
		for attempt := 0; attempt < 2; attempt++ {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest("POST", "/v1/namespaces/ns/referrals/reward", strings.NewReader(`{"userId":"forged"}`)))
			want := 409
			if eligible {
				want = 200
			}
			if w.Code != want || repo.user != "caller" || repo.claimed != eligible {
				t.Fatalf("code=%d repo=%+v body=%s", w.Code, repo, w.Body.String())
			}
		}
	}
}
