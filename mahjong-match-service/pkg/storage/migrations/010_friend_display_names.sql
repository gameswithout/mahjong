CREATE TABLE shared_display_names (
 namespace TEXT NOT NULL,
 user_id TEXT NOT NULL,
 nickname TEXT NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY (namespace, user_id)
);
