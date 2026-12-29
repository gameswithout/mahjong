# Friend invites

The Invite Friends tab supplies a personal link with `?ref=<opaque code>`, copy/share actions, and a server-owned verified-sign-up count. At **8** qualifying new accounts the inviter permanently unlocks the **Friend of Mahjong** achievement and the **友 / 8** profile tile. This is separate from party join codes and friend-list membership.

## Attribution and qualification

Opening a valid link creates a server-timestamped, opaque visit ticket. The client retains the first pending invitation for up to 30 days and captures it before completing email-code sign-in. Once authenticated, it submits only that ticket. The service authenticates the caller using the existing bearer validator and retrieves the caller's own IAM profile with their token. It requires matching user ID, a nonempty email, `emailVerified=true`, and an authoritative `createdAt` on or after the ticket's creation. Existing accounts, self-invites, expired visits, and previously attributed invitees do not generate another conversion. No gameplay requirement or automatic friend request is added.

This currently supports new game accounts created through the email sign-in flow; an older guest account does not become eligible merely by attaching an email later. Referral attribution is first-pending-link, and each invitee can credit one inviter. The app never stores invitees' emails in the referral ledger or displays other users' personal information. It does not send invitation emails automatically.

## Persistence and rewards

Migration `011_referrals.sql` adds invite codes, visit tickets, unique per-invitee conversions, and a permanent reward ledger. Transactions lock the visit and inviter rows; uniqueness constraints prevent duplicate conversion or duplicate reward grants. The eighth conversion inserts the reward in the same transaction. Subsequent conversions retain the original unlock date. The match profile service checks this entitlement before accepting the special tile. Counters and rewards are independent of seasonal XP resets.

These are functional conversion records, not optional analytics events. Link captures are limited to 1,000 per inviter per day. The ledger prevents simple replay and double-credit abuse; it does not prove eight accounts belong to eight different humans. More advanced account-farming controls can be added later.

## API

Under `/v1/namespaces/{namespace}/referrals/`:

- `POST capture` with `{code}`: public, returns an opaque visit ticket.
- `POST claim` with `{ticket}`: authenticated and email-verified, returns an attribution outcome; no client-supplied user ID or timestamps are trusted.
- `GET status`: authenticated and email-verified, returns personal code, count, target (8), reward ownership, tile ID and unlock date.

Transient verification/storage failures preserve the pending ticket for retry. The UI shows unavailable progress as a dash rather than an invented zero. Missing or false IAM email verification fails closed; confirm a real email-code-created account exposes `emailVerified=true` after deployment before announcing the referral program.

## Deploy and verify

The prepared local image is `mahjong-match-service:friend-invites-20261229`. Run:

```sh
bash "/Users/trainchiou/Documents/Games Without Mahjong/.tools/deploy-friend-invites.sh"
```

Enter the existing deployer secret at the hidden prompt. Migration runs automatically at server startup. No new IAM admin permission or Xsolla Quest configuration is needed; account checks use each caller's own profile endpoint.

After deployment, open the Invite Friends tab as a verified account, copy the link into a fresh browser profile, and create a genuinely new email-code account. Confirm progress increments once and refresh does not increment it again. Existing accounts must not qualify. Use isolated test accounts for the eight-account reward check rather than changing live ledger counts manually.

Validation includes full repository tests, a real PostgreSQL concurrency/idempotency/reward integration test, and desktop/mobile UI checks. Live IAM conversion verification still requires the deployed server and a new user account.
