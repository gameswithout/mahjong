//go:build integration

package storage

import (
	"context"
	"testing"
)

func TestDisplayNamesAreScopedAndCurrent(t *testing.T) {
	store := progressionStore(t)
	ctx := context.Background()
	user := "display-name-" + randomSuffix(t)
	key := MatchKey{Namespace: "friend-names", SessionID: user, MatchID: "first"}
	record, _, err := store.EnsureMatch(ctx, key, []string{user, user + "b", user + "c", user + "d"})
	if err != nil {
		t.Fatal(err)
	}
	if err := store.SaveMatchProfile(ctx, key, string(record.Seats[user]), CosmeticProfile{Nickname: "Old Name", TileSlotIDs: []string{}}); err != nil {
		t.Fatal(err)
	}
	names, err := store.FriendDisplayNames(ctx, "friend-names", []string{user})
	if err != nil || names[user] != "Old Name" {
		t.Fatalf("fallback names %v, %v", names, err)
	}
	for _, name := range []string{"Train", "New Name"} {
		if err := store.SaveDisplayName(ctx, "friend-names", user, name); err != nil {
			t.Fatal(err)
		}
	}
	names, err = store.FriendDisplayNames(ctx, "friend-names", []string{user})
	if err != nil || names[user] != "New Name" {
		t.Fatalf("current names %v, %v", names, err)
	}
	names, err = store.FriendDisplayNames(ctx, "other-namespace", []string{user})
	if err != nil || len(names) != 0 {
		t.Fatalf("cross-namespace names %v, %v", names, err)
	}
}
