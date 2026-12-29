# Friend invites

The Invite Friends tab supplies a personal link with `?ref=<opaque code>`, copy/share actions, and a server-owned verified-sign-up count. At **8** qualifying new accounts the inviter permanently unlocks the **Friend of Mahjong** achievement and the **友 / 8** profile tile. This is separate from party join codes and friend-list membership.

## Attribution and qualification

Opening a valid link creates a server-timestamped, opaque visit ticket. The client retains the first pending invitation for up to 30 days and captures it before completing email-code sign-in. Once authenticated, it submits only that ticket. The service authenticates the caller using the existing bearer validator and retrieves the caller's own IAM profile with their token. For linked Xsolla accounts, it resolves the server-owned platform link and checks the Xsolla user using the existing Login server client. It requires a matching platform user ID and project, an active non-anonymous account, a nonempty email, and `is_last_email_confirmed=true`. The authoritative Xsolla `registered` timestamp must be on or after the ticket's creation. Native IAM accounts use their own verified email and `createdAt`. Existing accounts, self-invites, expired visits, and previously attributed invitees do not generate another conversion. No gameplay requirement is added. Verified referrals automatically create a mutual AGS friendship, ready for party invitations.

This currently supports new game accounts created through the email sign-in flow; an older guest account does not become eligible merely by attaching an email later. Referral attribution is first-pending-link, and each invitee can credit one inviter. A durable pending-friendship record retries transient failures when either account next loads invite progress. A completed sync is not replayed, so manually removing the friend later is respected. The app never stores invitees' emails in the referral ledger or displays other users' personal information. It does not send invitation emails automatically.

## Persistence and rewards

Migration `011_referrals.sql` adds invite codes, visit tickets, unique per-invitee conversions, and a permanent reward ledger. Transactions lock the visit and inviter rows; uniqueness constraints prevent duplicate conversion or duplicate reward grants. The eighth conversion inserts the reward in the same transaction. Subsequent conversions retain the original unlock date. The match profile service checks this entitlement before accepting the special tile. Counters and rewards are independent of seasonal XP resets.

These are functional conversion records, not optional analytics events. Link captures are limited to 1,000 per inviter per day. The ledger prevents simple replay and double-credit abuse; it does not prove eight accounts belong to eight different humans. More advanced account-farming controls can be added later.

## API

Under `/v1/namespaces/{namespace}/referrals/`:

- `POST capture` with `{code}`: public, returns an opaque visit ticket.
- `POST claim` with `{ticket}`: authenticated and email-verified, returns an attribution outcome; no client-supplied user ID or timestamps are trusted.
- `GET status`: authenticated and email-verified, returns personal code, count, target (8), reward ownership, tile ID and unlock date.

Transient verification/storage failures preserve the pending ticket for retry. The UI shows unavailable progress as a dash rather than an invented zero. Verification fails closed. Linked Xsolla accounts do not need an email mirrored into IAM. Their Xsolla `registered` date is used instead of the newer AGS linking date, so linking an existing Xsolla account does not turn it into a new-account conversion.

## Deploy and verify

The prepared local image is `mahjong-match-service:referral-friends-fix-20261229`. Run:

```sh
bash "/Users/trainchiou/Documents/Games Without Mahjong/.tools/deploy-friend-invites.sh"
```

Enter the existing deployer secret at the hidden prompt. Migration runs automatically at server startup. No new IAM admin permission or Xsolla Quest configuration is needed. The existing `XSOLLA_LOGIN_PROJECT_ID`, `XSOLLA_LOGIN_SERVER_CLIENT_ID`, and `XSOLLA_LOGIN_SERVER_CLIENT_SECRET` directory configuration is required for linked Xsolla verification.

After deployment, open the Invite Friends tab as a verified account, copy the link into a fresh browser profile, and create a genuinely new email-code account. Confirm progress increments once and refresh does not increment it again. Existing accounts must not qualify. Use isolated test accounts for the eight-account reward check rather than changing live ledger counts manually.

Validation includes full repository tests, a real PostgreSQL concurrency/idempotency/reward integration test, and desktop/mobile UI checks. Live IAM conversion verification still requires the deployed server and a new user account.

## Linked identity correction

If an email-code-signed-in account was rejected as needing a verified full account, deploy the corrected image with `.tools/deploy-referral-friends-fix.sh`. The first implementation checked only IAM email fields even though linked Xsolla profiles may legitimately leave them blank. No client update or new sign-in is required for the corrected server identity resolver.

## Automatic friendship

Migration `012_referral_friendships.sql` adds completion state to the conversion ledger. After a qualifying claim, the service uses the authenticated player's bearer token to call AGS Friends bulk-add for the ledger-derived inviter/invitee pair. Native Friends CREATE permission `NAMESPACE:{namespace}:USER:{userId}:FRIENDS` is required; no admin impersonation or second player token is used. Successful sync is marked durably. Failures preserve referral credit and return pending status, with retry on either player's next invite-progress request. The invite page and sign-in flow disclose that joining via a referral connects the players as friends. Party invitations still use the existing Party UI.
