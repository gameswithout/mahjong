package social

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"sync"
	"time"
)

var ErrNotFound = errors.New("friend not found")

type Friend struct {
	UserID      string `json:"userId"`
	DisplayName string `json:"displayName"`
}
type LookupHandler struct {
	Authenticate func(*http.Request) (string, error)
	IsGuest      func(context.Context, string) (bool, error)
	Lookup       func(context.Context, string) (Friend, error)
	mu           sync.Mutex
	attempts     map[string][]time.Time
}

func (h *LookupHandler) allow(userID string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now()
	cutoff := now.Add(-time.Minute)
	if h.attempts == nil {
		h.attempts = make(map[string][]time.Time)
	}
	// Bound memory even when many different accounts use the endpoint.
	for id, times := range h.attempts {
		if len(times) == 0 || times[len(times)-1].Before(cutoff) {
			delete(h.attempts, id)
		}
	}
	times := h.attempts[userID]
	recent := times[:0]
	for _, t := range times {
		if t.After(cutoff) {
			recent = append(recent, t)
		}
	}
	if len(recent) >= 5 || len(h.attempts) >= 10000 {
		return false
	}
	h.attempts[userID] = append(recent, now)
	return true
}
func respond(w http.ResponseWriter, code int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(value)
}
func fail(w http.ResponseWriter, code int, message string) {
	respond(w, code, map[string]string{"message": message})
}
func (h *LookupHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		fail(w, 405, "Method not allowed.")
		return
	}
	id, err := h.Authenticate(r)
	if err != nil {
		fail(w, 401, "Please sign in again.")
		return
	}
	r = r.WithContext(context.WithValue(r.Context(), callerTokenKey{}, strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")))
	guest, err := h.IsGuest(r.Context(), strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	if errors.Is(err, ErrDirectoryConfiguration) {
		fail(w, 503, "Email lookup is waiting for server configuration.")
		return
	}
	if err != nil {
		directoryFail(w, err, "Your account could not be checked. Please retry.")
		return
	}
	if guest {
		fail(w, 403, "Sign in to find friends.")
		return
	}
	if !h.allow(id) {
		w.Header().Set("Retry-After", "60")
		fail(w, 429, "Too many searches. Please wait a minute.")
		return
	}
	var input struct {
		Email string `json:"email"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&input) != nil {
		fail(w, 400, "Enter a valid email address.")
		return
	}
	email := strings.TrimSpace(input.Email)
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email || !strings.Contains(email, "@") || len(email) > 254 {
		fail(w, 400, "Enter a valid email address.")
		return
	}
	friend, err := h.Lookup(r.Context(), strings.ToLower(email))
	if errors.Is(err, ErrNotFound) {
		fail(w, 404, "No player found with that email.")
		return
	}
	if err != nil {
		directoryFail(w, err, "Friend lookup is unavailable. Please try again later.")
		return
	}
	if friend.UserID == id {
		fail(w, 409, "That is your own account.")
		return
	}
	respond(w, 200, friend)
}

func directoryFail(w http.ResponseWriter, err error, message string) {
	var failure *DirectoryError
	if errors.As(err, &failure) {
		respond(w, 503, map[string]string{"message": message, "code": failure.Error()})
		return
	}
	fail(w, 503, message)
}
