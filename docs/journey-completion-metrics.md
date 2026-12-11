# Journey completion metrics — December 10, 2026

Completed hands are the primary measure of games played. Every committed
completed hand counts once, including Casual, Ranked, Practice, bot-supported
play, losses, neutral results, and exhaustive draws. Zero XP does not prevent a
completed hand from counting. Unfinished hands do not count.

Prestige, Chronicle chapters, and the anniversary start date use completed hands.
The existing Prestige thresholds remain 1, 10, 50, 100, 500, 1,000, and 5,000.

Completed full dealer rotations remain an independent secondary measure. Their
milestones use the same thresholds in a separate Full Rotations collection;
they do not replace hand-based Prestige or award new XP/cosmetics. A rotation
cut short by its time limit does not count as a full rotation. Its completed
hands still count. A full rotation can contain more than four hands because of
dealer continuations; never derive either count by multiplying or dividing.

The server reads hand totals from unique runtime IDs in committed hand XP
awards (including zero-amount awards), excluding onboarding, achievement, and
rotation-placement awards. Full-rotation totals retain the existing completed
rotation records and natural-completion reason. Existing records are read
retroactively; no client counter, data reset, or new currency configuration is
needed.

The Journey wire contract adds completed_hands, rotation_prestige, and
first_rotation_at while retaining completed_rotations. Statistics returns the
additional completed-full-rotations counter from this same authoritative
repository; it requires no new AGS Statistics configuration.

Rollout requires deploying the updated Extend service as well as the client.
An older service cannot report hand-based Journey progress; the new client
does not reinterpret old rotation totals as hand totals.
