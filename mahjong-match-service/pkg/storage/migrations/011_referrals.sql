CREATE TABLE referral_codes (
 user_id TEXT PRIMARY KEY,
 code TEXT NOT NULL UNIQUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE referral_visits (
 ticket TEXT PRIMARY KEY,
 inviter TEXT NOT NULL REFERENCES referral_codes(user_id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 claimed_by TEXT UNIQUE
);
CREATE INDEX referral_visits_inviter_time ON referral_visits(inviter, created_at);
CREATE TABLE referral_conversions (
 invitee TEXT PRIMARY KEY,
 inviter TEXT NOT NULL REFERENCES referral_codes(user_id),
 ticket TEXT NOT NULL UNIQUE REFERENCES referral_visits(ticket),
 converted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK (invitee <> inviter)
);
CREATE INDEX referral_conversions_inviter ON referral_conversions(inviter);
CREATE TABLE referral_rewards (
 user_id TEXT PRIMARY KEY REFERENCES referral_codes(user_id),
 achievement_id TEXT NOT NULL DEFAULT 'friend-of-mahjong',
 tile_id TEXT NOT NULL DEFAULT 'friend-of-mahjong',
 unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
