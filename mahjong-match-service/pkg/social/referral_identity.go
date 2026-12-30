package social

import (
	"context"
	"net/url"
	"strings"
	"time"
)

// ReferralIdentity is the canonical account proof, not a client assertion.
type ReferralIdentity struct {
	UserID, Email string
	Verified      bool
	CreatedAt     time.Time
}

func (d *Directory) ReferralIdentity(ctx context.Context, callerToken string) (ReferralIdentity, error) {
	var own struct {
		UserID         string    `json:"userId"`
		Email          string    `json:"emailAddress"`
		Verified       bool      `json:"emailVerified"`
		CreatedAt      time.Time `json:"createdAt"`
		PlatformID     string    `json:"platformId"`
		PlatformUserID string    `json:"platformUserId"`
	}
	if err := d.get(ctx, "ags_profile", strings.TrimRight(d.AGSBaseURL, "/")+"/iam/v3/public/users/me", "Authorization", "Bearer "+callerToken, &own); err != nil {
		return ReferralIdentity{}, err
	}
	if own.UserID == "" {
		return ReferralIdentity{}, directoryFailure("ags_account_shape", 200)
	}
	identity := ReferralIdentity{UserID: own.UserID, Email: own.Email, Verified: own.Verified, CreatedAt: own.CreatedAt}
	// Native verified IAM accounts remain supported. Xsolla accounts may have
	// no IAM email at all; their verified identity belongs to the linked provider.
	if own.Email != "" && own.Verified {
		return identity, nil
	}
	platformUserID := ""
	if own.PlatformID == "xsolla" {
		platformUserID = own.PlatformUserID
	}
	if platformUserID == "" {
		var links struct {
			Data []struct {
				PlatformID     string `json:"platformId"`
				PlatformUserID string `json:"platformUserId"`
			} `json:"data"`
		}
		target := strings.TrimRight(d.AGSBaseURL, "/") + "/iam/v3/public/namespaces/" + url.PathEscape(d.Namespace) + "/users/" + url.PathEscape(own.UserID) + "/platforms?platformId=xsolla"
		if err := d.get(ctx, "ags_links", target, "Authorization", "Bearer "+callerToken, &links); err != nil {
			return ReferralIdentity{}, err
		}
		for _, link := range links.Data {
			if link.PlatformID == "xsolla" {
				platformUserID = link.PlatformUserID
				break
			}
		}
	}
	if platformUserID == "" {
		return identity, nil
	}
	token, err := d.serverToken(ctx)
	if err != nil {
		return ReferralIdentity{}, err
	}
	var account struct {
		xsollaUser
		Confirmed  bool   `json:"is_last_email_confirmed"`
		Registered string `json:"registered"`
	}
	target := d.loginBase() + "/projects/" + url.PathEscape(d.ProjectID) + "/users/search/by_id/" + url.PathEscape(platformUserID)
	if err := d.get(ctx, "login_profile", target, "X-SERVER-AUTHORIZATION", token, &account); err != nil {
		return ReferralIdentity{}, err
	}
	if account.ID != platformUserID || account.Active == nil || (account.ProjectID != "" && account.ProjectID != d.ProjectID) {
		return ReferralIdentity{}, directoryFailure("login_account_shape", 200)
	}
	// Xsolla documents is_anonymous as optional. A confirmed email and active
	// account prove eligibility when it is absent; explicit anonymous accounts
	// are still rejected. Identity and project were checked above.
	// Never substitute the newer AGS link date for an older Xsolla account.
	registered, _ := time.Parse(time.RFC3339Nano, account.Registered)
	return ReferralIdentity{UserID: own.UserID, Email: account.Email, Verified: account.Confirmed && *account.Active && strings.TrimSpace(account.Email) != "" && (account.Anonymous == nil || !*account.Anonymous), CreatedAt: registered}, nil
}
