CREATE TABLE match_cosmetic_profiles (
 runtime_id TEXT NOT NULL,
 seat TEXT NOT NULL CHECK (seat IN ('E','S','W','N')),
 nickname TEXT NOT NULL,
 tile_slot_ids JSONB NOT NULL,
 PRIMARY KEY (runtime_id, seat)
);
