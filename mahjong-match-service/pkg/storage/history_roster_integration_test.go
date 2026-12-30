//go:build integration

package storage

import (
	"context"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/progression"
	"testing"
)

func TestHistoryRosterIncludesOnlyOwnMatchOpponents(t *testing.T) {
	p := progressionStore(t)
	ctx := context.Background()
	id := "history-" + randomSuffix(t)
	_, err := p.pool.Exec(ctx, `INSERT INTO matches(runtime_id,namespace,session_id,match_id,roster_hash) VALUES($1,'ns',$1,$1,'hash')`, id)
	if err != nil {
		t.Fatal(err)
	}
	for i, user := range []string{"owner", "alice", "bob", "bot:1"} {
		_, err = p.pool.Exec(ctx, `INSERT INTO match_seats(runtime_id,user_id,seat) VALUES($1,$2,$3)`, id, user, []string{"E", "S", "W", "N"}[i])
		if err != nil {
			t.Fatal(err)
		}
	}
	_, err = p.pool.Exec(ctx, `INSERT INTO match_cosmetic_profiles(runtime_id,seat,nickname,tile_slot_ids) VALUES($1,'S','Alice at match','[]')`, id)
	if err != nil {
		t.Fatal(err)
	}
	_, err = p.pool.Exec(ctx, `INSERT INTO shared_display_names(namespace,user_id,nickname) VALUES('ns','bob','Bob') ON CONFLICT(namespace,user_id) DO UPDATE SET nickname=EXCLUDED.nickname`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = p.pool.Exec(ctx, `INSERT INTO xp_awards(award_id,user_id,utc_day,source,amount,runtime_id) VALUES($1,'owner',CURRENT_DATE,$2,10,$1)`, id, progression.SourcePublicHand)
	if err != nil {
		t.Fatal(err)
	}
	history, err := p.PlayerMatchHistory(ctx, "owner", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(history) != 1 || len(history[0].Players) != 3 {
		t.Fatalf("roster: %+v", history)
	}
	for _, player := range history[0].Players {
		if player.UserID == "owner" {
			t.Fatal("included own player")
		}
		if player.UserID == "alice" && player.DisplayName != "Alice at match" {
			t.Fatal("lost saved name")
		}
		if player.UserID == "bob" && player.DisplayName != "Bob" {
			t.Fatal("lost shared name")
		}
		if player.UserID == "bot:1" && !player.IsBot {
			t.Fatal("bot not marked")
		}
	}
	unrelated, err := p.PlayerMatchHistory(ctx, "unrelated", 10)
	if err != nil || len(unrelated) != 0 {
		t.Fatal("history leaked")
	}
}
