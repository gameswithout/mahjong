package referrals

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type friendsRepo struct {
	fakeRepo
	pending []Friendship
	marked  int
}

func (f *friendsRepo) PendingReferralFriends(context.Context, string) ([]Friendship, error) {
	return f.pending, nil
}
func (f *friendsRepo) MarkReferralFriendAdded(_ context.Context, pair Friendship) error {
	f.marked++
	f.pending = nil
	return nil
}
func TestReferralFriendshipRetriesWithoutDuplicatingCreditOrReaddingRemovedFriend(t *testing.T) {
	repo := &friendsRepo{pending: []Friendship{{Invitee: "caller", Inviter: "inviter"}}}
	fail := true
	calls := 0
	h := Handler{Namespace: "ns", Repo: repo, Authenticate: func(*http.Request) (string, error) { return "caller", nil }, Profile: func(*http.Request) (Profile, error) {
		return Profile{UserID: "caller", Email: "user@example.test", Verified: true, CreatedAt: time.Now()}, nil
	}, AddFriend: func(_ *http.Request, user, other string) error {
		calls++
		if user != "caller" || other != "inviter" {
			t.Fatal("untrusted friendship pair")
		}
		if fail {
			return errors.New("temporary")
		}
		return nil
	}}
	status := func() Status {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/v1/namespaces/ns/referrals/status", nil))
		if w.Code != 200 {
			t.Fatalf("%d %s", w.Code, w.Body.String())
		}
		var value Status
		_ = json.Unmarshal(w.Body.Bytes(), &value)
		return value
	}

	claim := httptest.NewRecorder()
	h.ServeHTTP(claim, httptest.NewRequest("POST", "/v1/namespaces/ns/referrals/claim", strings.NewReader(`{"ticket":"`+strings.Repeat("b", 32)+`"}`)))
	var credited struct {
		Outcome string `json:"outcome"`
		Pending int    `json:"friendships_pending"`
	}
	_ = json.Unmarshal(claim.Body.Bytes(), &credited)
	if claim.Code != 200 || credited.Outcome != "credited" || credited.Pending != 1 || repo.marked != 0 || repo.claims != 1 {
		t.Fatal("friend failure lost saved conversion or pending friendship")
	}

	fail = false
	if value := status(); value.FriendshipsPending != 0 || repo.marked != 1 {
		t.Fatal("retry did not finish friendship")
	}
	_ = status()
	if calls != 2 || repo.marked != 1 || repo.claims != 1 {
		t.Fatal("refresh re-added a completed friendship")
	}
}
func TestBulkFriendAddUsesCallerCredentialAndExpectedPayload(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/friends/namespaces/ns/users/caller/add/bulk" || r.Header.Get("Authorization") != "Bearer caller-token" {
			t.Error("wrong caller or path")
		}
		var body struct {
			Friends []string `json:"friendIds"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if len(body.Friends) != 1 || body.Friends[0] != "inviter" {
			t.Error("wrong friend payload")
		}
		w.WriteHeader(204)
	}))
	defer server.Close()
	r := httptest.NewRequest("POST", "/", strings.NewReader("{}"))
	r.Header.Set("Authorization", "Bearer caller-token")
	if err := BulkAddFriend(server.URL, "ns", server.Client())(r, "caller", "inviter"); err != nil {
		t.Fatal(err)
	}
}
