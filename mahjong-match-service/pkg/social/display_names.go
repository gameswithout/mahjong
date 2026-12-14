package social

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"
)

type DisplayNameHandler struct {
	Authenticate func(*http.Request) (string, error)
	Save         func(context.Context, string, string) error
}

func (h DisplayNameHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", 405)
		return
	}
	user, err := h.Authenticate(r)
	if err != nil || user == "" {
		http.Error(w, "unauthorized", 401)
		return
	}
	var input struct {
		Name string `json:"displayName"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&input) != nil {
		http.Error(w, "invalid profile", 400)
		return
	}
	name := strings.TrimSpace(input.Name)
	if name == "" || utf8.RuneCountInString(name) > 16 || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		http.Error(w, "invalid display name", 400)
		return
	}
	if err := h.Save(r.Context(), user, name); err != nil {
		http.Error(w, "profile unavailable", 503)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// FriendIDs extracts only the upstream response's graph members/requests.
// Client-supplied query IDs are never used for profile discovery.
func FriendIDs(body map[string]interface{}) []string {
	ids := []string{}
	for _, key := range []string{"friendIDs", "friendIds", "data", "friends"} {
		rows, ok := body[key].([]interface{})
		if !ok {
			continue
		}
		for _, row := range rows {
			if id, ok := row.(string); ok && id != "" {
				ids = append(ids, id)
				continue
			}
			if fields, ok := row.(map[string]interface{}); ok {
				for _, field := range []string{"friendId", "userId", "userID", "id"} {
					if id, ok := fields[field].(string); ok && id != "" {
						ids = append(ids, id)
						break
					}
				}
			}
		}
	}
	return ids
}
