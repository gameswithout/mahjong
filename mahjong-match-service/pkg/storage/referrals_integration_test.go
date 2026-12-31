//go:build integration

package storage

import (
	"context"
	"fmt"
	"sync"
	"testing"
	"time"
)

func TestReferralConversionsAreUniqueAndAwardAtEight(t *testing.T) {
	p := progressionStore(t)
	ctx := context.Background()
	prefix := fmt.Sprintf("referral-%d-", time.Now().UnixNano())
	owner := prefix + "owner"
	other := prefix + "other"
	s, err := p.ReferralStatus(ctx, owner)
	if err != nil {
		t.Fatal(err)
	}
	alternative, err := p.ReferralStatus(ctx, other)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := p.ClaimReferralReward(ctx, owner); err == nil {
		t.Fatal("unearned reward could be claimed")
	}
	ticket, err := p.CaptureReferral(ctx, s.Code)
	if err != nil {
		t.Fatal(err)
	}
	if result, err := p.ClaimReferral(ctx, owner, ticket, time.Now()); err != nil || result != "self_invite" {
		t.Fatalf("self: %s %v", result, err)
	}
	if result, err := p.ClaimReferral(ctx, prefix+"old", ticket, time.Now().Add(-time.Hour)); err != nil || result != "existing_account" {
		t.Fatalf("old: %s %v", result, err)
	}
	if result, err := p.ClaimReferral(ctx, prefix+"one", ticket, time.Now().Add(time.Second)); err != nil || result != "credited" {
		t.Fatalf("first claim: %s %v", result, err)
	}
	if result, err := p.ClaimReferral(ctx, prefix+"one", ticket, time.Now().Add(time.Second)); err != nil || result != "already_credited" {
		t.Fatalf("first claim: %s %v", result, err)
	}
	ticket2, _ := p.CaptureReferral(ctx, alternative.Code)
	if result, err := p.ClaimReferral(ctx, prefix+"one", ticket2, time.Now().Add(time.Second)); err != nil || result != "already_attributed" {
		t.Fatalf("duplicate: %s %v", result, err)
	}
	var wg sync.WaitGroup
	for i := 2; i <= 8; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			ticket, err := p.CaptureReferral(ctx, s.Code)
			if err != nil {
				t.Error(err)
				return
			}
			if _, err = p.ClaimReferral(ctx, fmt.Sprintf("%su%d", prefix, i), ticket, time.Now().Add(time.Second)); err != nil {
				t.Error(err)
			}
		}(i)
	}
	wg.Wait()
	final, err := p.ReferralStatus(ctx, owner)
	if err != nil || final.Count != 8 || !final.Unlocked || final.UnlockedAt == nil {
		t.Fatalf("%+v %v", final, err)
	}
	if final.Claimed {
		t.Fatal("eligible reward was claimed automatically")
	}
	claimed, err := p.ClaimReferralReward(ctx, owner)
	if err != nil || !claimed.Claimed || claimed.ClaimedAt == nil {
		t.Fatalf("claim: %+v %v", claimed, err)
	}
	again, err := p.ClaimReferralReward(ctx, owner)
	if err != nil || !again.ClaimedAt.Equal(*claimed.ClaimedAt) {
		t.Fatal("retry changed claim time")
	}
	before := *final.UnlockedAt
	ticket3, _ := p.CaptureReferral(ctx, s.Code)
	_, err = p.ClaimReferral(ctx, prefix+"ninth", ticket3, time.Now().Add(time.Second))
	if err != nil {
		t.Fatal(err)
	}
	after, _ := p.ReferralStatus(ctx, owner)
	if !after.UnlockedAt.Equal(before) {
		t.Fatal("reward issued twice")
	}
	expired, err := p.CaptureReferral(ctx, s.Code)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.pool.Exec(ctx, `UPDATE referral_visits SET created_at=NOW()-INTERVAL '31 days' WHERE ticket=$1`, expired); err != nil {
		t.Fatal(err)
	}
	if outcome, err := p.ClaimReferral(ctx, prefix+"expired", expired, time.Now().Add(time.Second)); err != nil || outcome != "expired" {
		t.Fatalf("expired: %s %v", outcome, err)
	}

	pairs, err := p.PendingReferralFriends(ctx, owner)
	if err != nil || len(pairs) != 9 {
		t.Fatalf("pending friendships: %d %v", len(pairs), err)
	}
	pair := pairs[0]
	if err = p.MarkReferralFriendAdded(ctx, pair); err != nil {
		t.Fatal(err)
	}
	for _, user := range []string{owner, pair.Invitee} {
		status, err := p.ReferralStatus(ctx, user)
		if err != nil || len(status.Notifications) != 1 {
			t.Fatalf("notices for %s: %+v %v", user, status.Notifications, err)
		}
		n := status.Notifications[0]
		if n.Inviter != (user == owner) || n.CreatedAt.IsZero() || n.FriendID == user {
			t.Fatalf("wrong notification recipient: %+v", n)
		}
	}
	unrelatedStatus, err := p.ReferralStatus(ctx, prefix+"unrelated-notice")
	if err != nil || len(unrelatedStatus.Notifications) != 0 {
		t.Fatal("notification leaked")
	}
	remaining, err := p.PendingReferralFriends(ctx, pair.Invitee)
	if err != nil || len(remaining) != 0 {
		t.Fatal("completed friendship remained pending")
	}
	unrelated, err := p.PendingReferralFriends(ctx, prefix+"unrelated")
	if err != nil || len(unrelated) != 0 {
		t.Fatal("friendship leaked to unrelated player")
	}

	restarted := &PostgreSQLStorage{pool: p.pool, now: time.Now}
	owned, err := restarted.HasReferralTile(ctx, owner)
	if err != nil || !owned {
		t.Fatal("entitlement did not survive repository recreation")
	}
}
