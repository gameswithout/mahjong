package storage

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/progression"
)

// Completed hands come from idempotent hand awards, including zero-XP bot
// hands. Rotation placement and onboarding awards never count as hands.
// A full rotation still requires natural completion, excluding time limits.
func (p *PostgreSQLStorage) PlayerJourney(ctx context.Context, userID string) (progression.Journey, error) {
	userID = strings.TrimSpace(userID)
	if p == nil || p.pool == nil || userID == "" {
		return progression.Journey{}, progression.ErrNotInitialized
	}
	var count, hands int64
	var first, firstHand *time.Time
	err := p.pool.QueryRow(ctx, `
  SELECT COUNT(*), MIN(r.completed_at)
  FROM rotation_matches r
  WHERE r.complete AND r.state->>'completion_reason' = 'rotation_complete'
   AND EXISTS (SELECT 1 FROM match_seats s WHERE s.runtime_id = r.runtime_id AND s.user_id = $1)
 `, userID).Scan(&count, &first)
	if err != nil {
		return progression.Journey{}, fmt.Errorf("read player journey: %w", err)
	}
	err = p.pool.QueryRow(ctx, `
 SELECT COUNT(DISTINCT runtime_id), MIN(created_at)
 FROM xp_awards
 WHERE user_id = $1 AND runtime_id IS NOT NULL AND source IN ($2, $3, $4)
 `, userID, progression.SourcePublicHand, progression.SourcePractice, progression.SourceRotationHand).Scan(&hands, &firstHand)
	if err != nil {
		return progression.Journey{}, fmt.Errorf("read completed hands: %w", err)
	}
	var handTime, rotationTime time.Time
	if firstHand != nil {
		handTime = *firstHand
	}
	if first != nil {
		rotationTime = *first
	}
	return progression.JourneyFromCompletions(hands, count, handTime, rotationTime, p.progressionNow()), nil
}
