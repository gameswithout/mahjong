// §10.6 friends, on AGS's native Friends and Presence services.
//
// No first-party friend graph exists and none should: AGS owns the
// relationship, the request lifecycle, and presence. This module is a typed
// transport over those endpoints, shaped like jade.ts and progression.ts —
// stable error codes, no thrown strings, no derivation of anything the server
// owns.

export type FriendsErrorCode =
  | "configuration"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "network"
  | "timeout"
  | "protocol";

export class FriendsError extends Error {
  constructor(
    readonly code: FriendsErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "FriendsError";
  }
}

// AGS presence availability. The numeric form is what the lobby service
// returns; the names are ours, because "2" in a UI is not an answer.
export type PresenceState = "offline" | "online" | "busy" | "invisible" | "unknown" | "away";

export interface Friend {
  userId: string;
  displayName?: string;
  presence: PresenceState;
  // Free-text activity AGS carries alongside presence. Present only when the
  // player's own client has set it.
  activity?: string;
}

export interface FriendRequest {
  userId: string;
  displayName?: string;
  // AGS returns request time on the *WithTime variants; absent otherwise.
  requestedAt?: string;
}

export interface FoundFriend { userId: string; displayName: string; }

export interface FriendsClient {
  findByEmail(email: string): Promise<FoundFriend>;
  list(): Promise<Friend[]>;
  incoming(): Promise<FriendRequest[]>;
  outgoing(): Promise<FriendRequest[]>;
  sendRequest(userId: string): Promise<void>;
  accept(userId: string): Promise<void>;
  reject(userId: string): Promise<void>;
  cancel(userId: string): Promise<void>;
  unfriend(userId: string): Promise<void>;
}

export interface FriendsClientOptions {
  displayName?: string;
  url: string;
  namespace: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  getAccessToken?: () => string;
  refreshAccessToken?: () => Promise<boolean>;
}

const DEFAULT_TIMEOUT_MS = 8_000;

function codeForStatus(status: number): FriendsErrorCode {
  if (status === 401) {
    return "unauthenticated";
  }
  if (status === 403) {
    return "forbidden";
  }
  if (status === 404) {
    return "not_found";
  }
  // §10.6 caps requests at 20/day and 5/min, enforced server-side. A player
  // who hits that has done nothing wrong and needs telling, not a retry loop.
  if (status === 429) {
    return "rate_limited";
  }
  if (status >= 500) {
    return "network";
  }
  return "protocol";
}

// AGS REST presence uses named strings; retain numeric compatibility.
// Missing or unrecognised presence is unknown, not evidence of offline status.
function readPresence(value: unknown): PresenceState {
  switch (typeof value === "string" ? value.toLowerCase() : value) {
    case "online":
    case 1:
    case "1":
      return "online";
    case "busy":
    case 2:
    case "2":
      return "busy";
    case "invisible":
    case 3:
    case "3":
      return "invisible";
    case "away": return "away";
    case "offline":
    case 0:
    case "0": return "offline";
    default:
      return "unknown";
  }
}

// AGS spells this "friendIDs" — capital ID — on the live service. Getting it
// wrong is silent: the request succeeds and the list is simply empty, which
// looks identical to having no friends. Verified against the live namespace,
// with the other spellings kept as fallbacks rather than guesses.
function readIdList(value: unknown): string[] {
  if (!value || typeof value !== "object") {
    return [];
  }
  const raw = value as Record<string, unknown>;
  const entries = raw.friendIDs ?? raw.friendIds ?? raw.data ?? raw.friends;
  if (Array.isArray(entries)) {
    return entries.flatMap((entry) => {
      if (typeof entry === "string" && entry) return [entry];
      if (!entry || typeof entry !== "object") return [];
      const record = entry as Record<string, unknown>;
      const id = record.userId ?? record.userID ?? record.friendId ?? record.id;
      return typeof id === "string" && id ? [id] : [];
    });
  }
  return [];
}

function readDisplayNames(value: unknown): Map<string, string> {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const names = new Map<string, string>();
  if (raw.displayNames && typeof raw.displayNames === "object") {
    for (const [id, name] of Object.entries(raw.displayNames)) if (typeof name === "string" && name.trim()) names.set(id, name.trim());
  }
  for (const key of ["friends", "data", "friendIDs", "friendIds"]) {
    if (!Array.isArray(raw[key])) continue;
    for (const row of raw[key]) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      const id = record.userId ?? record.userID ?? record.friendId ?? record.id;
      const name = record.displayName ?? record.display_name ?? record.nickname ?? record.username;
      if (typeof id === "string" && typeof name === "string" && name.trim() && !names.has(id)) names.set(id, name.trim());
    }
  }
  return names;
}

function readRequests(value: unknown): FriendRequest[] {
  if (!value || typeof value !== "object") {
    return [];
  }
  const raw = value as Record<string, unknown>;
  const names = readDisplayNames(value);
  const entries = raw.friendIDs ?? raw.friendIds ?? raw.data;
  if (!Array.isArray(entries)) {
    return [];
  }
  return entries
    .map((entry): FriendRequest | null => {
      if (typeof entry === "string") {
        return { userId: entry, ...(names.has(entry) ? { displayName: names.get(entry) } : {}) };
      }
      if (!entry || typeof entry !== "object") {
        return null;
      }
      const record = entry as Record<string, unknown>;
      const userId = record.friendId ?? record.userId ?? record.id;
      if (typeof userId !== "string" || !userId) {
        return null;
      }
      const requestedAt = record.requestedAt;
      return {
        userId,
        ...(names.has(userId) ? { displayName: names.get(userId) } : {}),
        requestedAt: typeof requestedAt === "string" ? requestedAt : undefined,
      };
    })
    .filter((entry): entry is FriendRequest => entry !== null);
}

export function createFriendsClient(
  accessToken: string,
  options: FriendsClientOptions,
): FriendsClient {
  if (!accessToken || !options.url || !options.namespace) {
    throw new FriendsError("configuration", "Friends configuration is incomplete.");
  }
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const namespace = encodeURIComponent(options.namespace);
  const friendsBase = `${options.url}/friends/namespaces/${namespace}/me`;
  const presenceURL = `${options.url}/lobby/v1/public/presence/namespaces/${namespace}/users/presence`;

  async function request(
    method: "GET" | "POST",
    url: string,
    payload?: Record<string, unknown>,
    retried = false,
  ): Promise<unknown> {
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method,
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${options.getAccessToken?.() ?? accessToken}`,
          ...(payload ? { "Content-Type": "application/json" } : {}),
        },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new FriendsError("timeout", "Friends did not respond in time.", { cause: error });
      }
      throw new FriendsError("network", "Friends could not be reached.", { cause: error });
    } finally {
      globalThis.clearTimeout(timeout);
    }
    if (response.status === 401 && !retried && await options.refreshAccessToken?.()) return request(method, url, payload, true);
    if (!response.ok) {
      const lookupMessages: Record<number, string> = {
        400: "Enter a valid email address.", 404: "No player found with that email.",
        409: "That is your own account.", 429: "Too many searches. Please wait a minute.",
        503: "Friend lookup is unavailable. Please try again later.",
      };
      throw new FriendsError(
        codeForStatus(response.status),
        url.endsWith("/friends/find") ? lookupMessages[response.status] ?? friendlyMessage(codeForStatus(response.status), response.status) : friendlyMessage(codeForStatus(response.status), response.status),
      );
    }
    const text = await response.text();
    if (!text) {
      return null;
    }
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new FriendsError("protocol", "Friends returned invalid JSON.", { cause: error });
    }
  }

  // Presence for a set of friends, in one call. Absent entries stay unknown
  // rather than being dropped, so a friend never vanishes from the list
  // because presence was unavailable.
  async function presenceFor(userIds: string[]): Promise<Map<string, Friend>> {
    const known = new Map<string, Friend>();
    for (const userId of userIds) {
      known.set(userId, { userId, presence: "unknown" });
    }
    if (userIds.length === 0) {
      return known;
    }
    let body: unknown;
    try {
      body = await request("GET", `${presenceURL}?userIds=${userIds.map(encodeURIComponent).join(",")}`);
    } catch {
      // Presence is decoration on top of the friend list. Losing it must not
      // lose the list itself.
      return known;
    }
    const data = (body as Record<string, unknown> | null)?.data;
    if (!Array.isArray(data)) {
      return known;
    }
    for (const entry of data) {
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const record = entry as Record<string, unknown>;
      const userId = record.userID ?? record.userId;
      if (typeof userId !== "string" || !known.has(userId)) {
        continue;
      }
      known.set(userId, {
        userId,
        presence: readPresence(record.availability),
        activity: typeof record.activity === "string" && record.activity ? record.activity : undefined,
      });
    }
    return known;
  }

  return {
    async findByEmail(email) {
      const body = await request("POST", `${options.url}/friends/find`, { email: email.trim() });
      if (!body || typeof body !== "object" || typeof (body as Record<string, unknown>).userId !== "string") throw new FriendsError("protocol", "Friend lookup returned an invalid player.");
      const result = body as Record<string, unknown>;
      return { userId: result.userId as string, displayName: typeof result.displayName === "string" ? result.displayName : "" };
    },
    async list() {
      // Older servers can still return friends while this optional publication
      // endpoint is rolling out. No failed name request hides the graph.
      if (options.displayName) {
        try { await request("POST", `${options.url}/friends/profile`, { displayName: options.displayName }); } catch { /* Names retry on the next poll. */ }
      }
      const body = await request("GET", `${friendsBase}?limit=100`);
      const ids = readIdList(body);
      const names = readDisplayNames(body);
      const withPresence = await presenceFor(ids);
      // Online first, then by id so the order is stable between polls — a list
      // that reshuffles under the cursor is worse than one that is not sorted.
      return ids
        .map((id) => ({ ...(withPresence.get(id) ?? { userId: id, presence: "unknown" as const }), ...(names.has(id) ? { displayName: names.get(id) } : {}) }))
        .sort((a, b) => {
          const rank = (f: Friend) => (["online", "busy", "away"].includes(f.presence) ? 0 : 1);
          return rank(a) - rank(b) || a.userId.localeCompare(b.userId);
        });
    },
    async incoming() {
      return readRequests(await request("GET", `${friendsBase}/incoming?limit=100`));
    },
    async outgoing() {
      return readRequests(await request("GET", `${friendsBase}/outgoing?limit=100`));
    },
    async sendRequest(userId) {
      await request("POST", `${friendsBase}/request`, { friendId: userId });
    },
    async accept(userId) {
      await request("POST", `${friendsBase}/request/accept`, { friendId: userId });
    },
    async reject(userId) {
      await request("POST", `${friendsBase}/request/reject`, { friendId: userId });
    },
    async cancel(userId) {
      await request("POST", `${friendsBase}/request/cancel`, { friendId: userId });
    },
    async unfriend(userId) {
      await request("POST", `${friendsBase}/unfriend`, { friendId: userId });
    },
  };
}

function friendlyMessage(code: FriendsErrorCode, status: number): string {
  switch (code) {
    case "unauthenticated":
      return "Your session is no longer valid. Please sign in again.";
    case "forbidden":
      return "You do not have access to that.";
    case "not_found":
      return "That player could not be found.";
    case "rate_limited":
      return "You have sent too many friend requests. Try again later.";
    case "network":
      return "Friends could not be reached. Please retry.";
    default:
      return `Friends request failed with HTTP ${status}.`;
  }
}
