package referrals

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"

	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/social"
	"net/http"
	"regexp"
	"strings"
	"time"
)

var ErrIdentityConfiguration = errors.New("referral identity verification is not configured")

var ErrRewardNotEligible = errors.New("reward not eligible")

type RewardRepository interface {
	ClaimReferralReward(context.Context, string) (Status, error)
}

const Target = 8
const TileID = "friend-of-mahjong"

type ReferralNotice struct {
	ID        string    `json:"id"`
	FriendID  string    `json:"friend_id"`
	Inviter   bool      `json:"inviter"`
	CreatedAt time.Time `json:"created_at"`
}

type Status struct {
	Claimed            bool             `json:"claimed"`
	ClaimedAt          *time.Time       `json:"claimed_at,omitempty"`
	Notifications      []ReferralNotice `json:"notifications,omitempty"`
	Code               string           `json:"code"`
	Count              int              `json:"count"`
	Target             int              `json:"target"`
	Unlocked           bool             `json:"unlocked"`
	UnlockedAt         *time.Time       `json:"unlocked_at,omitempty"`
	TileID             string           `json:"tile_id"`
	FriendshipsPending int              `json:"friendships_pending"`
}
type Repository interface {
	ReferralStatus(context.Context, string) (Status, error)
	CaptureReferral(context.Context, string) (string, error)
	ClaimReferral(context.Context, string, string, time.Time) (string, error)
}
type Profile struct {
	UserID    string    `json:"userId"`
	Email     string    `json:"emailAddress"`
	Verified  bool      `json:"emailVerified"`
	CreatedAt time.Time `json:"createdAt"`
}
type Handler struct {
	Namespace    string
	Repo         Repository
	Authenticate func(*http.Request) (string, error)
	Profile      func(*http.Request) (Profile, error)
	AddFriend    func(*http.Request, string, string) error
}

var opaque = regexp.MustCompile(`^[a-f0-9]{32}$`)

func (h Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	path := "/v1/namespaces/" + h.Namespace + "/referrals/"
	at := strings.Index(r.URL.Path, path)
	if at < 0 {
		http.NotFound(w, r)
		return
	}
	action := strings.TrimPrefix(r.URL.Path[at:], path)
	if action != "capture" && action != "status" && action != "claim" && action != "reward" {
		http.NotFound(w, r)
		return
	}
	if (action == "status" && r.Method != "GET") || (action != "status" && r.Method != "POST") {
		w.WriteHeader(405)
		return
	}
	var input struct {
		Code   string `json:"code"`
		Ticket string `json:"ticket"`
	}
	if action != "status" && json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&input) != nil {
		fail(w, 400, "Invalid invite request.")
		return
	}
	if action == "capture" {
		if !opaque.MatchString(input.Code) {
			fail(w, 400, "Invalid invite link.")
			return
		}
		ticket, err := h.Repo.CaptureReferral(r.Context(), input.Code)
		if err != nil {
			fail(w, 400, "This invite link is unavailable.")
			return
		}
		respond(w, map[string]string{"ticket": ticket})
		return
	}
	user, err := h.Authenticate(r)
	if err != nil || user == "" {
		fail(w, 401, "Sign in to use friend invites.")
		return
	}
	profile, err := h.Profile(r)
	if errors.Is(err, ErrIdentityConfiguration) {
		fail(w, 503, "Friend invites need Xsolla Login server credentials configured on the server.")
		return
	}
	if err != nil || profile.UserID != user {
		reference := "identity_mismatch"
		if err != nil {
			reference = "identity_unavailable"
			var failure *social.DirectoryError
			if errors.As(err, &failure) {
				// Only fixed operation names and numeric status are safe to expose.
				switch failure.Stage {
				case "ags_profile_request", "ags_profile_http", "ags_profile_response", "ags_links_request", "ags_links_http", "ags_links_response", "login_token_request", "login_token_http", "login_token_response", "login_profile_request", "login_profile_http", "login_profile_response", "account_shape", "ags_account_shape", "login_account_shape":
					reference = fmt.Sprintf("%s_%d", failure.Stage, failure.Status)
				}
			}
		}
		slog.Warn("Referral identity verification failed", "reference", reference)
		fail(w, 503, "Account verification is temporarily unavailable. Reference: "+reference+".")
		return
	}
	if strings.TrimSpace(profile.Email) == "" || !profile.Verified {
		fail(w, 403, "A verified full account is required.")
		return
	}
	if action == "reward" {
		repo, ok := h.Repo.(RewardRepository)
		if !ok {
			fail(w, 503, "Reward claims are unavailable.")
			return
		}
		result, err := repo.ClaimReferralReward(r.Context(), user)
		if errors.Is(err, ErrRewardNotEligible) {
			fail(w, 409, "Complete eight verified referrals before claiming.")
			return
		}
		if err != nil {
			fail(w, 503, "Reward could not be claimed. Please retry.")
			return
		}
		respond(w, result)
		return
	}
	if action == "claim" {
		if !opaque.MatchString(input.Ticket) || profile.CreatedAt.IsZero() {
			fail(w, 400, "Account creation could not be verified.")
			return
		}
		outcome, err := h.Repo.ClaimReferral(r.Context(), user, input.Ticket, profile.CreatedAt)
		if err != nil {
			fail(w, 503, "Invite credit could not be saved. Please retry.")
			return
		}
		pending := h.syncFriends(r, user)
		respond(w, map[string]any{"outcome": outcome, "friendships_pending": pending})
		return
	}
	result, err := h.Repo.ReferralStatus(r.Context(), user)
	if err != nil {
		fail(w, 503, "Invite progress is temporarily unavailable.")
		return
	}
	result.FriendshipsPending = h.syncFriends(r, user)
	respond(w, result)
}
func respond(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(value)
}
func fail(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"message": message})
}
