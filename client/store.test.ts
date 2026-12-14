import { afterEach, expect, it, vi } from "vitest";
import { createStoreClient, StoreError, storeErrorMessage } from "./store";

afterEach(() => vi.unstubAllGlobals());

it("renews the signed-in session once and uses the new bearer token for Store requests", async () => {
  let token = "expired";
  const refreshAccessToken = vi.fn(async () => { token = "renewed"; return true; });
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response("", { status: 401 }))
    .mockResolvedValueOnce(Response.json({ owned: false, checkout_available: true }));
  vi.stubGlobal("fetch", fetch);
  const store = createStoreClient(token, "https://game.test", "ns", { getAccessToken: () => token, refreshAccessToken });
  expect((await store.status()).checkout_available).toBe(true);
  expect(refreshAccessToken).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer expired");
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe("Bearer renewed");
});

it("preserves checkout locale and authenticated identity after renewal", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response("", { status: 401 }))
    .mockResolvedValueOnce(Response.json({ checkout_url: "https://secure.xsolla.com/paystation4/?token=test" }));
  vi.stubGlobal("fetch", fetch);
  const store = createStoreClient("expired", "https://game.test", "ns", {
    getAccessToken: () => "current-user-token", refreshAccessToken: async () => true,
  });
  await store.checkout();
  expect(fetch.mock.calls[1][1].method).toBe("POST");
  expect(fetch.mock.calls[1][1].body).toBe(fetch.mock.calls[0][1].body);
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe("Bearer current-user-token");
});

it("stops retrying rejected sessions and reports Store-specific errors instead of guest login errors", async () => {
  const fetch = vi.fn(async () => new Response("", { status: 401 }));
  vi.stubGlobal("fetch", fetch);
  const refreshAccessToken = vi.fn(async () => true);
  const store = createStoreClient("expired", "https://game.test", "ns", { refreshAccessToken });
  await expect(store.status()).rejects.toMatchObject({ code: "unauthenticated", message: "Your session expired. Please sign in again." });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(refreshAccessToken).toHaveBeenCalledOnce();
  expect(storeErrorMessage(new StoreError("unavailable", "Checkout is not configured."))).toBe("Checkout is not configured.");
  expect(storeErrorMessage(new Error("failure"))).toBe("The store is unavailable. Please retry.");
});

it("keeps service errors visible without trying to create another identity", async () => {
  const fetch = vi.fn(async () => Response.json({ message: "Xsolla checkout is not configured" }, { status: 503 }));
  const refreshAccessToken = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(createStoreClient("signed-in", "https://game.test", "ns", { refreshAccessToken }).status())
    .rejects.toMatchObject({ code: "unavailable", message: "Xsolla checkout is not configured" });
  expect(refreshAccessToken).not.toHaveBeenCalled();
});
