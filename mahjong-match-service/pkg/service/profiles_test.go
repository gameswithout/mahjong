package service

import (
	"context"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/common"
	pb "github.com/gameswithout/mahjong/mahjong-match-service/pkg/pb"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/storage"
	"testing"
)

type fakeProfiles struct {
	seat   string
	values map[string]storage.CosmeticProfile
}

func (f *fakeProfiles) SaveMatchProfile(_ context.Context, _ storage.MatchKey, seat string, p storage.CosmeticProfile) error {
	f.seat = seat
	f.values[seat] = p
	return nil
}
func (f *fakeProfiles) MatchProfiles(context.Context, storage.MatchKey) (map[string]storage.CosmeticProfile, error) {
	return f.values, nil
}
func TestJoinSharesOnlyAuthenticatedSeatProfile(t *testing.T) {
	runtime := &fakeRuntime{joinView: privateView()}
	service := NewMatchService("gameswithout-mahjong", runtime)
	repo := &fakeProfiles{values: map[string]storage.CosmeticProfile{"S": {Nickname: "Friend", TileSlotIDs: []string{"dots-1-1", "dots-2-1", "dots-3-1"}}}}
	service.SetProfiles(repo)
	ctx := common.ContextWithPrincipal(context.Background(), common.Principal{UserID: "user-east"})
	response, err := service.JoinMatch(ctx, &pb.JoinMatchRequest{Namespace: "gameswithout-mahjong", SessionId: "session-1", MatchId: "match-1", Profile: &pb.CosmeticProfile{Nickname: " Train ", TileSlotIds: []string{"characters-1-1", "characters-2-1", "characters-3-1"}}})
	if err != nil {
		t.Fatal(err)
	}
	if repo.seat != "E" {
		t.Fatalf("wrote another player's seat %s", repo.seat)
	}
	if response.State.Players[0].GetProfile().GetNickname() != "Train" || response.State.Players[1].GetProfile().GetNickname() != "Friend" {
		t.Fatal("profiles not projected")
	}
	if len(response.State.Players[1].GetProfile().GetTileSlotIds()) != 3 {
		t.Fatal("missing cosmetic tiles")
	}
}
func TestProfileValidation(t *testing.T) {
	for _, p := range []*pb.CosmeticProfile{nil, {Nickname: "", TileSlotIds: []string{"dots-1-1", "dots-2-1", "dots-3-1"}}, {Nickname: "Name", TileSlotIds: []string{"arbitrary-html", "dots-2-1", "dots-3-1"}}, {Nickname: "Name", TileSlotIds: []string{"dots-1-1"}}} {
		if _, ok := sanitizeProfile(p); ok {
			t.Fatal("accepted invalid profile")
		}
	}
}
