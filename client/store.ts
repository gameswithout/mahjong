import { getLocale } from "./i18n";

export const FOUNDER_PACK_SKU = "og_founder_pack";
export const FOUNDER_TILE_ID = "founder-og";

export interface FounderPackStatus {
  sku: string;
  owned: boolean;
  checkout_available: boolean;
  sandbox: boolean;
}

export interface StoreClient {
  status(): Promise<FounderPackStatus>;
  checkout(): Promise<{ checkout_url: string }>;
}

export class StoreError extends Error {
  constructor(readonly code: "configuration" | "network" | "unavailable" | "protocol" | "unauthenticated" | "forbidden", message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "StoreError";
  }
}

export function storeErrorMessage(error: unknown): string {
  return error instanceof StoreError ? error.message : "The store is unavailable. Please retry.";
}

export function createStoreClient(accessToken: string, serviceURL: string, namespace: string, options: {
  getAccessToken?: () => string;
  refreshAccessToken?: () => Promise<boolean>;
} = {}): StoreClient {
  if (!accessToken || !serviceURL || !namespace) {
    throw new StoreError("configuration", "Store configuration is incomplete.");
  }
  const path = `${serviceURL.replace(/\/+$/, "")}/v1/namespaces/${encodeURIComponent(namespace)}/store/founder-pack`;

  async function request<T>(method: "GET" | "POST", retried = false): Promise<T> {
    let response: Response;
    try {
      response = await fetch(path + (method === "POST" ? "/checkout" : ""), {
        method,
        cache: "no-store",
        redirect: "error",
        headers: {
          Authorization: `Bearer ${options.getAccessToken?.() ?? accessToken}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: method === "POST" ? JSON.stringify({ locale: getLocale() }) : undefined,
      });
    } catch (cause) {
      throw new StoreError("network", "The store could not be reached.", { cause });
    }
    if (response.status === 401 && !retried && options.refreshAccessToken) {
      let refreshed = false;
      try { refreshed = await options.refreshAccessToken(); } catch { /* Keep the failure in the Store context. */ }
      if (refreshed) return request<T>(method, true);
    }
    if (!response.ok) {
      if (response.status === 401) throw new StoreError("unauthenticated", "Your session expired. Please sign in again.");
      if (response.status === 403) throw new StoreError("forbidden", "Your account cannot access the store.");
      const body = await response.json().catch(() => null);
      const message = typeof body?.message === "string" ? body.message : "";
      throw new StoreError(response.status === 503 ? "unavailable" : "network", message || "The store is unavailable. Please retry.");
    }
    const body = await response.json().catch(() => null) as T | null;
    if (!body) throw new StoreError("protocol", "The store returned an invalid response.");
    return body;
  }

  return {
    status: () => request<FounderPackStatus>("GET"),
    checkout: () => request<{ checkout_url: string }>("POST"),
  };
}
