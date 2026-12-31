package storage

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/referrals"
	"github.com/jackc/pgx/v5"
	"time"
)

func referralToken() (string, error) {
	b := make([]byte, 16)
	_, err := rand.Read(b)
	return hex.EncodeToString(b), err
}
func (p *PostgreSQLStorage) ReferralStatus(ctx context.Context, user string) (referrals.Status, error) {
	result := referrals.Status{Target: referrals.Target, TileID: referrals.TileID}
	code, err := referralToken()
	if err != nil {
		return result, err
	}
	_, err = p.pool.Exec(ctx, `INSERT INTO referral_codes(user_id,code) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING`, user, code)
	if err != nil {
		return result, err
	}
	err = p.pool.QueryRow(ctx, `SELECT c.code,(SELECT COUNT(*) FROM referral_conversions WHERE inviter=c.user_id),r.unlocked_at,r.claimed_at FROM referral_codes c LEFT JOIN referral_rewards r USING(user_id) WHERE c.user_id=$1`, user).Scan(&result.Code, &result.Count, &result.UnlockedAt, &result.ClaimedAt)
	result.Unlocked = result.UnlockedAt != nil
	result.Claimed = result.ClaimedAt != nil
	if err != nil {
		return result, err
	}
	// Only completed friendships produce notices. Derive both recipients from
	// the committed ledger; no client-supplied IDs or separate credit mutation.
	rows, err := p.pool.Query(ctx, `SELECT invitee,inviter,friendship_added_at FROM referral_conversions WHERE (invitee=$1 OR inviter=$1) AND friendship_added_at IS NOT NULL ORDER BY friendship_added_at DESC LIMIT 50`, user)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var invitee, inviter string
		var at time.Time
		if err := rows.Scan(&invitee, &inviter, &at); err != nil {
			return result, err
		}
		friend := inviter
		if user == inviter {
			friend = invitee
		}
		result.Notifications = append(result.Notifications, referrals.ReferralNotice{ID: "referral-" + invitee, FriendID: friend, Inviter: user == inviter, CreatedAt: at})
	}
	return result, rows.Err()
}
func (p *PostgreSQLStorage) CaptureReferral(ctx context.Context, code string) (string, error) {
	ticket, err := referralToken()
	if err != nil {
		return "", err
	}
	tag, err := p.pool.Exec(ctx, `INSERT INTO referral_visits(ticket,inviter) SELECT $1,user_id FROM referral_codes c WHERE code=$2 AND (SELECT COUNT(*) FROM referral_visits v WHERE v.inviter=c.user_id AND v.created_at > NOW()-INTERVAL '1 day') < 1000`, ticket, code)
	if err != nil {
		return "", err
	}
	if tag.RowsAffected() != 1 {
		return "", fmt.Errorf("invite unavailable")
	}
	return ticket, nil
}

// Row locks serialize conversion and reward issuance. Both the invitee and ticket are unique.
func (p *PostgreSQLStorage) ClaimReferral(ctx context.Context, user, ticket string, created time.Time) (string, error) {
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var inviter string
	var visited time.Time
	var claimant *string
	err = tx.QueryRow(ctx, `SELECT inviter,created_at,claimed_by FROM referral_visits WHERE ticket=$1 FOR UPDATE`, ticket).Scan(&inviter, &visited, &claimant)
	if errors.Is(err, pgx.ErrNoRows) {
		return "invalid_link", nil
	}
	if err != nil {
		return "", err
	}
	if claimant != nil {
		if *claimant == user {
			return "already_credited", nil
		}
		return "used_link", nil
	}
	if inviter == user {
		return "self_invite", nil
	}
	if time.Since(visited) > 30*24*time.Hour {
		return "expired", nil
	}
	if created.Before(visited) {
		return "existing_account", nil
	}
	// Lock the inviter's durable row so concurrent eighth/ninth conversions cannot miss the award.
	if _, err = tx.Exec(ctx, `SELECT user_id FROM referral_codes WHERE user_id=$1 FOR UPDATE`, inviter); err != nil {
		return "", err
	}
	tag, err := tx.Exec(ctx, `INSERT INTO referral_conversions(invitee,inviter,ticket) VALUES($1,$2,$3) ON CONFLICT(invitee) DO NOTHING`, user, inviter, ticket)
	if err != nil {
		return "", err
	}
	if tag.RowsAffected() == 0 {
		return "already_attributed", nil
	}
	if _, err = tx.Exec(ctx, `UPDATE referral_visits SET claimed_by=$1 WHERE ticket=$2`, user, ticket); err != nil {
		return "", err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO referral_rewards(user_id) SELECT $1 WHERE (SELECT COUNT(*) FROM referral_conversions WHERE inviter=$1)>=$2 ON CONFLICT(user_id) DO NOTHING`, inviter, referrals.Target); err != nil {
		return "", err
	}
	if err = tx.Commit(ctx); err != nil {
		return "", err
	}
	return "credited", nil
}
func (p *PostgreSQLStorage) HasReferralTile(ctx context.Context, user string) (bool, error) {
	var owned bool
	err := p.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM referral_rewards WHERE user_id=$1)`, user).Scan(&owned)
	return owned, err
}

func (p *PostgreSQLStorage) PendingReferralFriends(ctx context.Context, user string) ([]referrals.Friendship, error) {
	rows, err := p.pool.Query(ctx, `SELECT invitee,inviter FROM referral_conversions WHERE (invitee=$1 OR inviter=$1) AND friendship_added_at IS NULL ORDER BY converted_at LIMIT 50`, user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []referrals.Friendship{}
	for rows.Next() {
		var pair referrals.Friendship
		if err := rows.Scan(&pair.Invitee, &pair.Inviter); err != nil {
			return nil, err
		}
		result = append(result, pair)
	}
	return result, rows.Err()
}
func (p *PostgreSQLStorage) MarkReferralFriendAdded(ctx context.Context, pair referrals.Friendship) error {
	_, err := p.pool.Exec(ctx, `UPDATE referral_conversions SET friendship_added_at=NOW() WHERE invitee=$1 AND inviter=$2 AND friendship_added_at IS NULL`, pair.Invitee, pair.Inviter)
	return err
}

// The server owns eligibility and records one durable claim, including retries.
func (p *PostgreSQLStorage) ClaimReferralReward(ctx context.Context, user string) (referrals.Status, error) {
	tag, err := p.pool.Exec(ctx, `UPDATE referral_rewards SET claimed_at=COALESCE(claimed_at,NOW()) WHERE user_id=$1 AND (SELECT COUNT(*) FROM referral_conversions WHERE inviter=$1)>=$2`, user, referrals.Target)
	if err != nil {
		return referrals.Status{}, err
	}
	if tag.RowsAffected() != 1 {
		return referrals.Status{}, referrals.ErrRewardNotEligible
	}
	return p.ReferralStatus(ctx, user)
}
