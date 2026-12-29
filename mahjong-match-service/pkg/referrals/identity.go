package referrals

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Uses the authenticated caller's IAM profile; request bodies never supply identity or account age.
func IAMProfile(base string, client *http.Client) func(*http.Request) (Profile, error) {
	if client == nil {
		client = &http.Client{Timeout: 5 * time.Second}
	}
	return func(r *http.Request) (Profile, error) {
		request, err := http.NewRequestWithContext(r.Context(), "GET", strings.TrimRight(base, "/")+"/iam/v3/public/users/me", nil)
		if err != nil {
			return Profile{}, err
		}
		request.Header.Set("Authorization", r.Header.Get("Authorization"))
		response, err := client.Do(request)
		if err != nil {
			return Profile{}, err
		}
		defer response.Body.Close()
		if response.StatusCode != 200 {
			return Profile{}, fmt.Errorf("IAM profile status %d", response.StatusCode)
		}
		var profile Profile
		err = json.NewDecoder(response.Body).Decode(&profile)
		return profile, err
	}
}
