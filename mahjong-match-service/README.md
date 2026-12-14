# Mahjong Match Service

Authoritative Taiwanese Mahjong match runtime implemented as an AccelByte
Extend Go Service Extension.

The service owns seven authenticated RPCs:

- `JoinMatch` creates or restores a match from a fixed AGS game-session roster.
- `GetMatchState` returns only the authenticated player's private projection.
- `SubmitMatchCommand` durably applies an idempotent draw, discard, or claim.
- `GetJadeAccount` creates or loads the caller's authoritative Jade account.
- `ReserveJade` and `ReleaseJade` gate the staked public queue.
- `ClaimJadeWelfare` restores an eligible locked-out account to the Bamboo
  minimum after a same-day AI Practice hand.
- State and command requests lazily restore persisted matches on any replica;
  load-balancer session affinity is not required.
- Per-match locks preserve command order without serializing unrelated tables,
  and replicas check the persisted event head before serving cached state.

The generated REST surface is mounted below `/mahjong`:

```text
POST /v1/namespaces/{namespace}/sessions/{session_id}/matches/{match_id}/join
GET  /v1/namespaces/{namespace}/sessions/{session_id}/matches/{match_id}
POST /v1/namespaces/{namespace}/sessions/{session_id}/matches/{match_id}/commands
GET  /v1/namespaces/{namespace}/jade
POST /v1/namespaces/{namespace}/jade/reservation
DELETE /v1/namespaces/{namespace}/jade/reservation
POST /v1/namespaces/{namespace}/jade/welfare
```

## Architecture

```text
Browser → gRPC-Gateway → bearer auth → match service
                                           ├─ AGS Session roster resolver
                                           ├─ single-writer match actor
                                           ├─ PostgreSQL events + seats
                                           ├─ PostgreSQL Jade ledger
                                           └─ AGS Wallet balance mirror
```

- Caller identity is derived from the validated bearer token, never from a
  request body.
- The initial four-member AGS Session roster is hashed and persisted.
- Player-to-seat assignments are randomized once and immutable.
- The browser receives its own concealed hand, public tiles, and other-player
  hand counts. It never receives wall order or another concealed hand.
- Events are appended transactionally before a command is acknowledged.
- Duplicate request IDs return the previously committed result.
- Bamboo Courtyard reserves the 300 Jade maximum loss before matchmaking.
- Completed four-human settlements update all four balances in one PostgreSQL
  transaction. An append-only journal and runtime-derived idempotency key make
  repeated result reads safe.
- PostgreSQL is the gameplay authority. A retrying target-balance worker
  reconciles committed balances to the namespace's zero-decimal `JADE`
  virtual currency in AGS Wallet.
- AI Practice is free and never creates a Jade reservation or settlement.
- Completed public hands award the 250-Jade first-hand and 500-Jade
  three-hand daily grants exactly once per UTC day. Completed Practice hands
  award no Jade, but unlock that day's welfare recovery.

## Requirements

- Go 1.24 or newer
- Docker with Compose
- For AGS-backed mode, a confidential service client with Session game-session
  read access
- For browser calls, a valid AGS user access token from the
  `gameswithout-mahjong` namespace

Copy `.env.template` to `.env`. Never commit `.env` or a client secret.

The project configuration uses:

```text
AB_BASE_URL=https://gameswithout-mahjong.prod.gamingservices.accelbyte.io
AB_NAMESPACE=gameswithout-mahjong
BASE_PATH=/mahjong
JADE_CURRENCY_CODE=JADE
JADE_WALLET_MIRROR_ENABLED=true
```

Set `JADE_WALLET_MIRROR_ENABLED=false` only for isolated local testing. The
authoritative local ledger still runs; only AGS Wallet reconciliation is
disabled.

## Fully local test mode

Start PostgreSQL:

```shell
docker compose up -d postgres
```

Run the service without contacting AGS:

```shell
PLUGIN_GRPC_SERVER_AUTH_ENABLED=false \
AB_BASE_URL=https://gameswithout-mahjong.prod.gamingservices.accelbyte.io \
AB_NAMESPACE=gameswithout-mahjong \
BASE_PATH=/mahjong \
MATCH_TEST_ROSTER=local-east,local-south,local-west,local-north \
MATCH_TEST_USER_ID=local-east \
SQLDB_HOST=127.0.0.1:5432 \
SQLDB_USERNAME=postgres \
SQLDB_PASSWORD=postgres \
SQLDB_DATABASE_NAME=mahjong_match \
go run .
```

`MATCH_TEST_ROSTER` and `MATCH_TEST_USER_ID` are test-only switches. The process
refuses to combine `MATCH_TEST_USER_ID` with enabled authentication.

Open Swagger UI:

```text
http://127.0.0.1:8000/mahjong/apidocs/
```

Join a local match:

```shell
curl -X POST \
  -H 'Content-Type: application/json' \
  -d '{}' \
  http://127.0.0.1:8000/mahjong/v1/namespaces/gameswithout-mahjong/sessions/local-session-1/matches/local-match-1/join
```

## AGS-backed local mode

Leave `MATCH_TEST_ROSTER` and `MATCH_TEST_USER_ID` empty. Set:

```text
PLUGIN_GRPC_SERVER_AUTH_ENABLED=true
AB_CLIENT_ID=<dedicated confidential service client>
AB_CLIENT_SECRET=<secret supplied outside git>
```

The service logs in with client credentials for AGS Session lookups. Browser
requests must include `Authorization: Bearer <user-access-token>`. The Session
must contain exactly four non-terminal members, and the caller must be one of
them.

## Tests

Run unit and contract tests:

```shell
GOCACHE=/tmp/mahjong-match-service-go-cache go test ./...
```

Run race detection:

```shell
GOCACHE=/tmp/mahjong-match-service-go-race-cache \
go test -race ./pkg/common ./pkg/match ./pkg/service ./pkg/session ./pkg/storage
```

Run PostgreSQL integration tests after starting the sidecar:

```shell
TEST_DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5432/mahjong_match?sslmode=disable' \
GOCACHE=/tmp/mahjong-match-service-go-cache \
go test -tags=integration ./pkg/storage -v
```

The integration suite applies migrations to PostgreSQL, reaches welfare
lockout through real capped settlements, proves same-day Practice gating and
one-claim idempotency, verifies daily play grants, and checks that every faucet
remains balanced against the issuance treasury.

## Protobuf workflow

The API source is `pkg/proto/service.proto`. Regenerate checked-in Go bindings,
the REST gateway, and Swagger with:

```shell
make proto
```

Do not hand-edit files under `pkg/pb`.

## Standalone image dependency bundle

The shared rules engine remains canonical in the parent Mahjong module and is
consumed locally through:

```text
replace github.com/gameswithout/mahjong => ../
```

The service checks in Go's generated `vendor/` dependency bundle so the
standalone Extend image can build without resolving the parent directory.
Refresh it whenever the service dependencies or the canonical rules engine
change:

```shell
make vendor
```

The Docker build uses `-mod=vendor`; do not edit vendored source by hand.
Publishing the parent module as an immutable version remains a future cleanup,
but is no longer required to build and test the standalone image.

## Deployment

### Xsolla Founder Pack test store

The first store slice sells the single `og_founder_pack` SKU. Configure:

```text
XSOLLA_PROJECT_ID=
XSOLLA_MERCHANT_ID=
XSOLLA_API_KEY=
XSOLLA_WEBHOOK_SECRET=
XSOLLA_FOUNDER_PACK_SKU=og_founder_pack
XSOLLA_SANDBOX=true
XSOLLA_FULFILL_SANDBOX=true
XSOLLA_RETURN_URL=https://your-game.example/
```

Set the Xsolla webhook URL to the deployed service base path followed by
`/webhooks/xsolla`. `XSOLLA_FULFILL_SANDBOX` deliberately defaults to false;
enable it only in a test deployment when the sandbox purchase should unlock
the Founder tile. Production ownership is granted only by a signed
`order_paid` webhook and is revoked by `order_canceled`.

Deployed to AGS Extend (`gameswithout-mahjong` namespace, app
`mahjong-match-service`, service-extension scenario) via `extend-helper-cli
image-upload` + `deploy-app`, backed by an AGS Extend-provisioned SQL
cluster (AWS RDS Aurora Postgres). See `IMPLEMENTATION_PLAN.md`'s
"Deployment record" for the current image tag, service URL, and what has
and hasn't been verified against the live deployment (Session-read
permission and append latency against the real cluster are still
unverified). Live AGS permission changes remain outside this phase.

The deployed base path is platform-assigned
(`/ext-gameswithout-mahjong-mahjong-match-service`), not the `/mahjong`
value used for local dev above — do not assume the two match when wiring a
client at the live deployment.

### Friend lookup for Xsolla Login accounts

Email lookup uses the Xsolla Login directory because linked AGS profiles may not
contain the player's Login email. Configure these on the Extend service, never
in the browser bundle:

- `XSOLLA_LOGIN_PROJECT_ID`: the Login project UUID.
- `XSOLLA_LOGIN_SERVER_CLIENT_ID`: a Login OAuth client configured for Server
  (server-to-server) access.
- `XSOLLA_LOGIN_SERVER_CLIENT_SECRET`: that client's secret, stored in Extend
  Environment Configuration **Secrets**.

Find the client in Publisher Account → Login → Configure project → Security →
OAuth 2.0. Browser OAuth client 18508 and the AGS deployment client are separate
credentials; neither should be assumed to provide Login directory access.
Restart/apply configuration after setting these values. Do not paste secrets
into chat, source files, or command arguments.

The endpoint verifies the caller's linked Login identity, rejects anonymous
accounts, searches exact email matches, and resolves the result to an AGS player
ID. Only the player ID and display name reach the browser.

Party creation also requires the AGS Party session configuration named by
`ACCELBYTE_PARTY_TEMPLATE` (default `mahjong-party`). A creation HTTP 404 can
indicate a missing configuration; it does not establish that an existing party
was deleted. Check the upstream response and configuration before changing it.

### Public profiles at the match table

A client may attach its nickname and three ordinary profile tile IDs to the
join request. After authentication and membership resolution, the service saves
those cosmetics against the caller's resolved seat in `match_cosmetic_profiles`
(migration 009). Match projections include only that public cosmetic data, not
account email or credentials. Older clients may omit the profile. Invalid
profiles are ignored; bot identities remain controlled by the runtime.

Deploy the backend image before checking the new table badges. Each participant
must refresh the client and join/reconnect so its browser-saved profile is shared.


### Friend display names

The friend graph relay enriches successful, authenticated friend-list and
request-list responses with public nicknames. It looks up only the IDs returned
by AGS for that caller, scoped to the configured namespace. No new IAM
permission is required.

The client publishes its current nickname to `POST /ags/friends/profile`;
the service binds it to the bearer token's caller rather than a supplied user
ID. Migration 010 stores names separately from private account details.
Previously shared match nicknames are a fallback until users revisit the lobby.
Name publication/lookup failures preserve the AGS friend graph.

The UI displays unknown presence as Offline while retaining the underlying
unknown state. This label is a presentation choice, not a verified presence
signal.
