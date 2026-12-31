export interface ReferralNotice { id: string; friend_id: string; inviter: boolean; created_at: string }
export interface ReferralStatus {
 claimed?: boolean; claimed_at?: string;
 notifications?: ReferralNotice[];
  code: string; count: number; target: number; unlocked: boolean; unlocked_at?: string; tile_id: string; friendships_pending?: number;
}
export type ReferralState = { status: "loading" } | { status: "ready"; data: ReferralStatus } | { status: "error"; message: string };
const KEY = "mahjong-pending-referral";
const opaque = /^[a-f0-9]{32}$/;
interface Pending { code: string; ticket?: string; saved: number }
let volatilePending: Pending | undefined;
function clearPending() { volatilePending = undefined; try { localStorage.removeItem(KEY); } catch { /* optional storage */ } }
class ReferralError extends Error { constructor(message: string, readonly status: number) { super(message); } }
function pending(): Pending | undefined {
  if (volatilePending && Date.now() - volatilePending.saved < 30 * 86400000) return volatilePending;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as Pending | null;
    if (saved && opaque.test(saved.code) && Date.now() - saved.saved < 30 * 86400000) return saved;
    localStorage.removeItem(KEY);
  } catch { /* Storage is optional. */ }
}
function save(value: Pending) { volatilePending = value; try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* Continue without persistence. */ } }
export function pendingReferral(): boolean { return !!pending() || opaque.test(new URLSearchParams(window.location.search).get("ref") ?? ""); }
export function referralURL(code: string): string {
  const url = new URL(import.meta.env.BASE_URL, window.location.origin);
  url.searchParams.set("ref", code);
  return url.href;
}
export function referralClient(base: string, namespace: string, token: () => string | null, fetchImpl = fetch, refresh?: () => Promise<boolean>) {
  const root = `${base.replace(/\/$/, "")}/v1/namespaces/${encodeURIComponent(namespace)}/referrals/`;
  async function request<T>(action: string, body?: unknown, authenticated = true, retried = false): Promise<T> {
    const response = await fetchImpl(root + action, { method: body ? "POST" : "GET", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json", ...(authenticated ? { Authorization: `Bearer ${token()}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (response.status === 401 && authenticated && !retried && refresh && await refresh()) return request<T>(action, body, authenticated, true);
    if (!response.ok) { const result = await response.json().catch(() => null); throw new ReferralError(result?.message || "Friend invites are temporarily unavailable. Please retry.", response.status); }
    return response.json();
  }
  let captureInFlight: Promise<void> | undefined;
  async function capture() {
    if (captureInFlight) return captureInFlight;
    captureInFlight = (async () => {
      const ref = new URLSearchParams(window.location.search).get("ref");
      let value = pending();
      if (!value && ref && opaque.test(ref)) { value = { code: ref, saved: Date.now() }; save(value); }
      if (!value || value.ticket) return;
      let result: { ticket: string };
      try { result = await request<{ ticket: string }>("capture", { code: value.code }, false); }
      catch (error) { if (error instanceof ReferralError && error.status === 400) { clearPending(); return; } throw error; }
      if (!opaque.test(result.ticket)) throw new Error("Invalid invite response.");
      save({ ...value, ticket: result.ticket });
      const url = new URL(window.location.href); url.searchParams.delete("ref"); window.history.replaceState(null, "", url);
    })();
    try { await captureInFlight; } finally { captureInFlight = undefined; }
  }
  return {
    capture,
    claimReward: () => request<ReferralStatus>("reward", {}),
    async sync(): Promise<ReferralStatus> {
      await capture();
      const value = pending();
      if (value?.ticket) {
        await request("claim", { ticket: value.ticket });
        clearPending();
      }
      const data = await request<ReferralStatus>("status");
      if (!opaque.test(data.code) || !Number.isInteger(data.count) || data.count < 0 || data.target !== 8 || data.tile_id !== "friend-of-mahjong" || typeof data.unlocked !== "boolean") throw new Error("Invalid invite progress response.");
      return data;
    },
  };
}
