package service

import (
	"context"
	pb "github.com/gameswithout/mahjong/mahjong-match-service/pkg/pb"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/storage"
	"regexp"
	"strings"
	"unicode"
)

type MatchProfileRepository interface {
	SaveMatchProfile(context.Context, storage.MatchKey, string, storage.CosmeticProfile) error
	MatchProfiles(context.Context, storage.MatchKey) (map[string]storage.CosmeticProfile, error)
}

func (s *MatchService) SetProfiles(repo MatchProfileRepository) { s.profiles = repo }

var profileTilePattern = regexp.MustCompile(`^(?:(?:characters|bamboo|dots)-[1-9]-1|wind-(?:east|south|west|north)-1|dragon-(?:red|green|white)-1|flower-(?:plum|orchid|chrysanthemum|bamboo|spring|summer|autumn|winter))$`)

func sanitizeProfile(profile *pb.CosmeticProfile) (storage.CosmeticProfile, bool) {
	if profile == nil {
		return storage.CosmeticProfile{}, false
	}
	nickname := strings.TrimSpace(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, profile.Nickname))
	runes := []rune(nickname)
	if len(runes) > 16 {
		nickname = string(runes[:16])
	}
	if nickname == "" || len(profile.TileSlotIds) != 3 {
		return storage.CosmeticProfile{}, false
	}
	for _, tile := range profile.TileSlotIds {
		if tile != "friend-of-mahjong" && !profileTilePattern.MatchString(tile) {
			return storage.CosmeticProfile{}, false
		}
	}
	return storage.CosmeticProfile{Nickname: nickname, TileSlotIDs: append([]string(nil), profile.TileSlotIds...)}, true
}

// Cosmetic ownership is checked on the server before sharing special tiles.
func (s *MatchService) ownsSpecialProfileTiles(ctx context.Context, user string, profile storage.CosmeticProfile) bool {
	for _, tile := range profile.TileSlotIDs {
		if tile != "friend-of-mahjong" {
			continue
		}
		repo, ok := s.profiles.(interface {
			HasReferralTile(context.Context, string) (bool, error)
		})
		if !ok {
			return false
		}
		owned, err := repo.HasReferralTile(ctx, user)
		if err != nil || !owned {
			return false
		}
	}
	return true
}
