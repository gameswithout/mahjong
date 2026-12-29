package referrals

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Friendship struct{ Invitee, Inviter string }
type FriendshipRepository interface {
	PendingReferralFriends(context.Context, string) ([]Friendship, error)
	MarkReferralFriendAdded(context.Context, Friendship) error
}

// Uses the caller's own Friends CREATE permission. The other user ID comes
// only from a committed referral conversion, never from a request body.
func BulkAddFriend(base, namespace string, client *http.Client) func(*http.Request, string, string) error {
	if client == nil {
		client = &http.Client{Timeout: 5 * time.Second}
	}
	return func(r *http.Request, user, friend string) error {
		body, _ := json.Marshal(map[string]any{"friendIds": []string{friend}})
		target := strings.TrimRight(base, "/") + "/friends/namespaces/" + url.PathEscape(namespace) + "/users/" + url.PathEscape(user) + "/add/bulk"
		req, err := http.NewRequestWithContext(r.Context(), "POST", target, bytes.NewReader(body))
		if err != nil {
			return err
		}
		req.Header.Set("Authorization", r.Header.Get("Authorization"))
		req.Header.Set("Content-Type", "application/json")
		resp, err := client.Do(req)
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return fmt.Errorf("friend connection status %d", resp.StatusCode)
		}
		return nil
	}
}
func (h Handler) syncFriends(r *http.Request, user string) int {
	repo, ok := h.Repo.(FriendshipRepository)
	if !ok || h.AddFriend == nil {
		return 0
	}
	rows, err := repo.PendingReferralFriends(r.Context(), user)
	if err != nil {
		return -1
	}
	pending := 0
	for _, pair := range rows {
		other := pair.Inviter
		if pair.Inviter == user {
			other = pair.Invitee
		}
		if other == user || (pair.Invitee != user && pair.Inviter != user) {
			pending++
			continue
		}
		if err := h.AddFriend(r, user, other); err != nil {
			pending++
			continue
		}
		if err := repo.MarkReferralFriendAdded(r.Context(), pair); err != nil {
			pending++
		}
	}
	return pending
}
