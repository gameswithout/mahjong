package storage

import (
	"context"
	"encoding/json"
)

type CosmeticProfile struct {
	Nickname    string
	TileSlotIDs []string
}

func (p *PostgreSQLStorage) SaveMatchProfile(ctx context.Context, key MatchKey, seat string, profile CosmeticProfile) error {
	tiles, err := json.Marshal(profile.TileSlotIDs)
	if err != nil {
		return err
	}
	_, err = p.pool.Exec(ctx, `INSERT INTO match_cosmetic_profiles(runtime_id,seat,nickname,tile_slot_ids) VALUES($1,$2,$3,$4) ON CONFLICT(runtime_id,seat) DO UPDATE SET nickname=EXCLUDED.nickname,tile_slot_ids=EXCLUDED.tile_slot_ids`, key.RuntimeID(), seat, profile.Nickname, tiles)
	return err
}
func (p *PostgreSQLStorage) MatchProfiles(ctx context.Context, key MatchKey) (map[string]CosmeticProfile, error) {
	rows, err := p.pool.Query(ctx, `SELECT seat,nickname,tile_slot_ids FROM match_cosmetic_profiles WHERE runtime_id=$1`, key.RuntimeID())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	profiles := map[string]CosmeticProfile{}
	for rows.Next() {
		var seat string
		var profile CosmeticProfile
		var tiles []byte
		if err := rows.Scan(&seat, &profile.Nickname, &tiles); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(tiles, &profile.TileSlotIDs); err != nil {
			return nil, err
		}
		profiles[seat] = profile
	}
	return profiles, rows.Err()
}
