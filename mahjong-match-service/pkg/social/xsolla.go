package social

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

var ErrDirectoryConfiguration = errors.New("Xsolla Login server credentials are not configured")
var errDirectoryUnavailable = errors.New("identity directory unavailable")

// DirectoryError contains only fixed operation names and HTTP status, never
// URLs, response bodies, identifiers, email addresses, or credentials.
type DirectoryError struct {
	Stage  string
	Status int
}

func (e *DirectoryError) Error() string { return fmt.Sprintf("directory_%s_%d", e.Stage, e.Status) }
func directoryFailure(stage string, status int) error {
	return &DirectoryError{Stage: stage, Status: status}
}

type callerTokenKey struct{}

// Directory reads identities from Xsolla Login, then resolves their linked AGS
// player IDs. AGS headless profiles do not mirror Xsolla email addresses.
type Directory struct {
	AGSBaseURL, Namespace, LoginBaseURL, ProjectID, ClientID, ClientSecret string
	Client                                                                 *http.Client
	mu                                                                     sync.Mutex
	token                                                                  string
	expires                                                                time.Time
}

func (d *Directory) client() *http.Client {
	if d.Client != nil {
		return d.Client
	}
	return &http.Client{Timeout: 5 * time.Second}
}
func (d *Directory) loginBase() string {
	if d.LoginBaseURL != "" {
		return strings.TrimRight(d.LoginBaseURL, "/")
	}
	return "https://login.xsolla.com/api"
}
func (d *Directory) serverToken(ctx context.Context) (string, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.ProjectID == "" || d.ClientID == "" || d.ClientSecret == "" {
		return "", ErrDirectoryConfiguration
	}
	if d.token != "" && time.Now().Before(d.expires) {
		return d.token, nil
	}
	form := url.Values{"grant_type": {"client_credentials"}, "client_id": {d.ClientID}, "client_secret": {d.ClientSecret}}
	req, err := http.NewRequestWithContext(ctx, "POST", d.loginBase()+"/oauth2/token", strings.NewReader(form.Encode()))
	if err != nil {
		return "", directoryFailure("login_token_request", 0)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := d.client().Do(req)
	if err != nil {
		return "", directoryFailure("login_token_request", 0)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", directoryFailure("login_token_http", resp.StatusCode)
	}
	var token struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 65536)).Decode(&token) != nil || token.AccessToken == "" {
		return "", directoryFailure("login_token_response", 200)
	}
	if token.ExpiresIn <= 60 {
		return "", directoryFailure("login_token_response", 200)
	}
	d.token = token.AccessToken
	d.expires = time.Now().Add(time.Duration(token.ExpiresIn-30) * time.Second)
	return d.token, nil
}
func (d *Directory) get(ctx context.Context, stage, target, header, token string, out any) error {
	req, err := http.NewRequestWithContext(ctx, "GET", target, nil)
	if err != nil {
		return directoryFailure(stage+"_request", 0)
	}
	req.Header.Set(header, token)
	resp, err := d.client().Do(req)
	if err != nil {
		return directoryFailure(stage+"_request", 0)
	}
	defer resp.Body.Close()
	if resp.StatusCode == 404 {
		return directoryFailure(stage+"_http", 404)
	}
	if resp.StatusCode != 200 {
		return directoryFailure(stage+"_http", resp.StatusCode)
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(out) != nil {
		return directoryFailure(stage+"_response", 200)
	}
	return nil
}

type xsollaUser struct {
	ID        string `json:"id"`
	Email     string `json:"email"`
	Nickname  string `json:"nickname"`
	Anonymous *bool  `json:"is_anonymous"`
	Active    *bool  `json:"is_user_active"`
	ProjectID string `json:"project_id"`
}

func (d *Directory) userValid(u xsollaUser) bool {
	return u.ID != "" && u.Anonymous != nil && !*u.Anonymous && u.Active != nil && *u.Active && strings.TrimSpace(u.Email) != "" && (u.ProjectID == "" || u.ProjectID == d.ProjectID)
}
func (d *Directory) IsGuest(ctx context.Context, callerToken string) (bool, error) {
	var own struct {
		UserID         string `json:"userId"`
		Email          string `json:"emailAddress"`
		PlatformID     string `json:"platformId"`
		PlatformUserID string `json:"platformUserId"`
	}
	err := d.get(ctx, "ags_profile", strings.TrimRight(d.AGSBaseURL, "/")+"/iam/v3/public/users/me", "Authorization", "Bearer "+callerToken, &own)
	if err != nil {
		return false, err
	}
	if own.Email != "" {
		return false, nil
	}
	if own.UserID == "" {
		return false, directoryFailure("account_shape", 200)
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
			return false, err
		}
		for _, link := range links.Data {
			if link.PlatformID == "xsolla" {
				platformUserID = link.PlatformUserID
				break
			}
		}
	}
	if platformUserID == "" {
		return true, nil
	}
	token, err := d.serverToken(ctx)
	if err != nil {
		return false, err
	}
	var profile xsollaUser
	target := d.loginBase() + "/projects/" + url.PathEscape(d.ProjectID) + "/users/search/by_id/" + url.PathEscape(platformUserID)
	if err := d.get(ctx, "login_profile", target, "X-SERVER-AUTHORIZATION", token, &profile); err != nil {
		return false, err
	}
	if profile.ID != platformUserID || profile.Anonymous == nil || profile.Active == nil || (profile.ProjectID != "" && profile.ProjectID != d.ProjectID) {
		return false, directoryFailure("account_shape", 200)
	}
	return !d.userValid(profile), nil
}
func (d *Directory) Lookup(ctx context.Context, email string) (Friend, error) {
	callerToken, _ := ctx.Value(callerTokenKey{}).(string)
	if callerToken == "" {
		return Friend{}, errDirectoryUnavailable
	}
	token, err := d.serverToken(ctx)
	if err != nil {
		return Friend{}, err
	}
	query := url.Values{"limit": {"20"}, "search_by": {"contact"}, "search_query": {email}}
	var matches struct {
		Users []xsollaUser `json:"users"`
	}
	if err := d.get(ctx, "login_search", d.loginBase()+"/projects/"+url.PathEscape(d.ProjectID)+"/users/search?"+query.Encode(), "X-SERVER-AUTHORIZATION", token, &matches); err != nil {
		return Friend{}, err
	}
	var match *xsollaUser
	for i := range matches.Users {
		u := &matches.Users[i]
		if strings.EqualFold(u.Email, email) && d.userValid(*u) {
			if match != nil {
				return Friend{}, errDirectoryUnavailable
			}
			match = u
		}
	}
	if match == nil {
		return Friend{}, ErrNotFound
	}
	var player Friend
	target := strings.TrimRight(d.AGSBaseURL, "/") + "/iam/v3/public/namespaces/" + url.PathEscape(d.Namespace) + "/platforms/xsolla/users/" + url.PathEscape(match.ID)
	if err := d.get(ctx, "ags_player", target, "Authorization", "Bearer "+callerToken, &player); err != nil {
		var failure *DirectoryError
		if errors.As(err, &failure) && failure.Status == 404 {
			return Friend{}, ErrNotFound
		}
		return Friend{}, err
	}
	if player.UserID == "" {
		return Friend{}, ErrNotFound
	}
	if player.DisplayName == "" {
		player.DisplayName = match.Nickname
	}
	return player, nil
}
