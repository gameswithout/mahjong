import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BrowserIam } from "./iam";

const dependencies = vi.hoisted(() => ({
  createFriendsClient: vi.fn(),
  createStoreClient: vi.fn(),
  createJadeClient: vi.fn(),
  createLobbyConnection: vi.fn(),
  createPartyClient: vi.fn(),
  createProgressionClient: vi.fn(),
}));

vi.mock("./config", async () => {
  const actual = await vi.importActual<typeof import("./config")>("./config");
  return {
    ...actual,
    accelByteConfig: {
      baseURL: "https://example.test",
      namespace: "mahjong-test",
      clientId: "browser-client",
      matchServiceURL: "https://match.example.test",
      matchPool: "bamboo",
      sessionTemplate: "mahjong",
      sessionClientVersion: "test",
      partyTemplate: "mahjong-party",
    },
  };
});

vi.mock("./friends", async () => {
  const actual = await vi.importActual<typeof import("./friends")>("./friends");
  return { ...actual, createFriendsClient: dependencies.createFriendsClient };
});

vi.mock("./jade", async () => {
  const actual = await vi.importActual<typeof import("./jade")>("./jade");
  return { ...actual, createJadeClient: dependencies.createJadeClient };
});

vi.mock("./lobby", async () => {
  const actual = await vi.importActual<typeof import("./lobby")>("./lobby");
  return { ...actual, createLobbyConnection: dependencies.createLobbyConnection };
});

vi.mock("./party", async () => {
  const actual = await vi.importActual<typeof import("./party")>("./party");
  return { ...actual, createPartyClient: dependencies.createPartyClient };
});

vi.mock("./progression", async () => {
  const actual = await vi.importActual<typeof import("./progression")>("./progression");
  return {
    ...actual,
    createProgressionClient: dependencies.createProgressionClient,
  };
});

vi.mock("./store", async () => {
  const actual = await vi.importActual<typeof import("./store")>("./store");
  return { ...actual, createStoreClient: dependencies.createStoreClient };
});

import { StoreError } from "./store";
import { App } from "./App";

function button(container: HTMLElement, label: string): HTMLButtonElement {
  const target = Array.from(container.querySelectorAll("button")).find(
    (candidate) => candidate.textContent === label,
  );
  if (!(target instanceof HTMLButtonElement)) {
    throw new Error(`Button not found: ${label}`);
  }
  return target;
}

describe("App social feature access", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let friendsClient: {
    list: ReturnType<typeof vi.fn>;
    incoming: ReturnType<typeof vi.fn>;
    outgoing: ReturnType<typeof vi.fn>;
  };
  let partyClient: {
    current: ReturnType<typeof vi.fn>;
    invitations: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    (
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    for (const id of ["guest-1", "player-1"]) window.localStorage.setItem(`mahjong.neo.v1:${id}`, JSON.stringify({ path: "experienced", step: "home", dismissed: true }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    dependencies.createStoreClient.mockReturnValue({
      status: vi.fn().mockResolvedValue({ sku: "og_founder_pack", owned: false, checkout_available: true, sandbox: false }),
    });
    dependencies.createJadeClient.mockReturnValue({
      getAccount: vi.fn().mockResolvedValue({
        balance: 5000,
        available: 5000,
        reserved: 0,
        eligible: true,
      }),
    });
    dependencies.createProgressionClient.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        progression: { level: 1, lifetime_xp: 0 },
        curve: [],
      }),
      getAchievements: vi.fn().mockResolvedValue([
        {
          code: "first-hand",
          name: "First Hand",
          description: "Complete your first public hand.",
          current: 0,
          goal: 1,
          xp_reward: 100,
          eligible: true,
          unlocked: false,
        },
      ]),
    });
    dependencies.createLobbyConnection.mockImplementation((_sdk, callbacks) => {
      queueMicrotask(() => callbacks.onOpen());
      return { disconnect: vi.fn() };
    });

    friendsClient = {
      list: vi.fn().mockResolvedValue([]),
      incoming: vi.fn().mockResolvedValue([]),
      outgoing: vi.fn().mockResolvedValue([]),
    };
    partyClient = {
      current: vi.fn().mockResolvedValue(null),
      invitations: vi.fn().mockResolvedValue([]),
    };
    dependencies.createFriendsClient.mockReturnValue(friendsClient);
    dependencies.createPartyClient.mockReturnValue(partyClient);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  async function enterLobby(isGuest: boolean): Promise<BrowserIam> {
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({
        userId: "player-1",
        deviceId: "device-1",
        isGuest,
      }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("player-token"),
      requestEmailCode: vi.fn().mockResolvedValue("email-operation"),
      loginWithEmailCode: vi.fn().mockResolvedValue({ userId: "email-player", isGuest: false }),
      setKeepLoggedIn: vi.fn(),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await act(async () => {
      button(container, "Continue as Guest").click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    return iam;
  }

  it("does not render or request friends and party features for a guest", async () => {
    await enterLobby(true);

    expect(container.querySelector(".main-menu-ad-footer")).not.toBeNull();
    expect(container.querySelector(".friends-panel")).toBeNull();
    expect(container.querySelector(".party-panel")).toBeNull();
    expect(dependencies.createFriendsClient).not.toHaveBeenCalled();
    expect(dependencies.createPartyClient).not.toHaveBeenCalled();
    expect(friendsClient.list).not.toHaveBeenCalled();
    expect(partyClient.current).not.toHaveBeenCalled();
  });

  it("lets a guest sign in with an email code directly from the Casual card", async () => {
    const iam = await enterLobby(true);
    await act(async () => { button(container, "Sign in with email").click(); });
    const email = container.querySelector<HTMLInputElement>('#email-code-address')!;
    expect(document.activeElement).toBe(email);
    function input(element: HTMLInputElement, value: string) {
      act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, value); element.dispatchEvent(new Event("input", { bubbles: true })); });
    }
    input(email, "player@example.com");
    await act(async () => { email.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(iam.requestEmailCode).toHaveBeenCalledWith("player@example.com");
    const code = container.querySelector<HTMLInputElement>('#email-one-time-code')!;
    input(code, "1234");
    await act(async () => { code.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(iam.loginWithEmailCode).toHaveBeenCalledWith("player@example.com", "1234", "email-operation");
    await vi.waitFor(() => expect(container.querySelector(".friends-panel")).not.toBeNull());
    expect(container.querySelector(".guest-party-signin")).toBeNull();
  });

  it("can dismiss Casual sign-in and keep playing as a guest", async () => {
    const iam = await enterLobby(true);
    await act(async () => { button(container, "Sign in with email").click(); });
    await act(async () => { button(container, "Cancel").click(); });
    expect(container.querySelector('#email-code-address')).toBeNull();
    expect(document.activeElement?.textContent).toBe("Sign in with email");
    expect(iam.loginWithEmailCode).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Play Mahjong");
  });

  it("shows Store errors in the signed-in Store without a guest-login message", async () => {
    dependencies.createStoreClient.mockReturnValue({
      status: vi.fn().mockRejectedValue(new StoreError("unavailable", "Checkout is not configured.")),
    });
    await enterLobby(false);
    await act(async () => { button(container, "Store").click(); });
    await vi.waitFor(() => expect(container.querySelector(".store-screen")?.textContent).toContain("Checkout is not configured."));
    expect(container.querySelector(".store-screen")?.textContent).not.toContain("Guest sign-in failed");
    const options = dependencies.createStoreClient.mock.calls.at(-1)?.[3];
    expect(options.getAccessToken()).toBe("player-token");
    expect(options.refreshAccessToken).toBeTypeOf("function");
  });

  it("keeps friends and party available to a full account", async () => {
    await enterLobby(false);

    await vi.waitFor(() => expect(container.querySelector(".friends-panel")).not.toBeNull());
    await vi.waitFor(() => expect(container.querySelector(".party-panel")).not.toBeNull());
    await vi.waitFor(() => expect(friendsClient.list).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(partyClient.current).toHaveBeenCalledOnce());
    expect(container.textContent).toContain("Start a Party");
    expect(container.textContent).toContain("Add a friend by player ID");
  });

  it("lets a signed-in player explicitly accept a party invitation", async () => {
    const invitation = { partyId: "invited-party", leaderId: "friend", members: [{ userId: "player-1", status: "INVITED" }] };
    partyClient.invitations.mockResolvedValue([invitation]);
    const join = vi.fn().mockImplementation(async () => {
      partyClient.invitations.mockResolvedValue([]);
      partyClient.current.mockResolvedValue({ ...invitation, members: [{ userId: "player-1", status: "JOINED" }] });
    });
    dependencies.createPartyClient.mockReturnValue({ ...partyClient, join });
    await enterLobby(false);
    await vi.waitFor(() => expect(container.textContent).toContain("Party invitation from"));
    expect(join).not.toHaveBeenCalled();
    await act(async () => { button(container, "Accept").click(); });
    expect(join).toHaveBeenCalledWith("invited-party");
    await vi.waitFor(() => expect(container.textContent).not.toContain("Party invitation from"));
  });

  it("defaults to Match History and shows hand and rotation progress in Journey", async () => {
    dependencies.createProgressionClient.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        progression: {
          journey: { completed_hands: 12, completed_rotations: 2, anniversaries: [], prestige: [
            { games: 10, title: "Table Regular", chapter: "Familiar Table" },
            { games: 50, title: "Familiar Face", chapter: "A Place of Your Own" },
          ] },
        },
        curve: [],
      }),
    });
    await enterLobby(false);
    await vi.waitFor(() => expect(container.textContent).toContain("12 completed hands"));
    expect(container.querySelector('#menu-tab-history[aria-selected="true"]')?.textContent).toContain("Match History");
    await act(async () => { container.querySelector<HTMLButtonElement>("#menu-tab-journey")!.click(); });
    expect(container.querySelector("#journey-title")?.textContent).toBe("My Mahjong Journey");
    expect(container.textContent).toContain("Table Regular");
    expect(container.textContent).toContain("38 hands to go");
    expect(container.querySelectorAll(".journey-chapters button:disabled")).toHaveLength(0);
    expect(container.querySelector("#menu-tab-chronicle")).toBeNull();
    expect(container.querySelector("#menu-panel-journey .journey-header button")).toBeNull();
    expect(container.querySelector("#menu-tab-social")).toBeNull();
    await act(async () => { container.querySelector<HTMLButtonElement>("#menu-tab-inventory")!.click(); });
    expect(container.querySelector<HTMLElement>("#menu-panel-journey")!.hidden).toBe(true);
    expect(container.querySelector<HTMLElement>("#menu-panel-inventory")!.hidden).toBe(false);
    await act(async () => { container.querySelector<HTMLButtonElement>("#menu-tab-journey")!.click(); });
    expect(container.querySelector<HTMLElement>("#menu-panel-journey")!.hidden).toBe(false);
    await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Edit player profile"]')!.click(); });
    expect(container.querySelector("dialog.menu-profile-dialog")?.hasAttribute("open")).toBe(true);
    expect(container.querySelector("dialog.menu-profile-dialog")?.textContent).toContain("Personalize your player profile");
  });
  it("keeps Alpha players in Casual and opens Match History first", async () => {
    await enterLobby(false);
    expect(container.querySelector('#menu-tab-history')?.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('#menu-tab-invites')).toBeNull();
    const ranked = [...container.querySelectorAll("button")].find(b => b.textContent === "Play Ranked");
    expect(ranked?.disabled).toBe(true);
    expect(container.querySelector(".casual-party-card")?.nextElementSibling?.textContent).toContain("Invite Friends");
  });

});
