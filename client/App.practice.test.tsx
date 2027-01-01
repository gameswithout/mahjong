import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MatchCommandRequest, SeatView } from "../protocol/envelope";
import type { BrowserIam } from "./iam";
import { JadeError } from "./jade";
import { MatchHistoryError } from "./match-history";
import { savedMatchReviewIds } from "./match-reviews";
import { MatchRuntimeError } from "./match-runtime";
import { PlayerStatsError, summarisePlayerStats } from "./player-stats";
import { ProgressionError } from "./progression";
import type { MatchRuntimeConnection, MatchRuntimeConnectionOptions } from "./match-runtime";
import { SessionLookupError, type SessionClient } from "./session";

import { browserMatchResumeStore } from "./match-resume";
import { saveRememberedSession } from "./remembered-session";

const dependencies = vi.hoisted(() => ({
  createJadeClient: vi.fn(),
  createMatchmakingClient: vi.fn(),
  casualPool: undefined as string | undefined,
  createProgressionClient: vi.fn(),
  createPlayerStatsClient: vi.fn(),
  getMatchHistory: vi.fn(),
  createLobbyConnection: vi.fn(),
  createMatchRuntimeConnection: vi.fn(),
  createSessionClient: vi.fn(),
}));

vi.mock("./jade", async () => {
  const actual = await vi.importActual<typeof import("./jade")>("./jade");
  return { ...actual, createJadeClient: dependencies.createJadeClient };
});

vi.mock("./progression", async () => {
  const actual = await vi.importActual<typeof import("./progression")>("./progression");
  return {
    ...actual,
    createProgressionClient: dependencies.createProgressionClient,
  };
});

vi.mock("./player-stats", async () => {
  const actual = await vi.importActual<typeof import("./player-stats")>("./player-stats");
  return { ...actual, createPlayerStatsClient: dependencies.createPlayerStatsClient };
});

vi.mock("./match-history", async () => {
  const actual = await vi.importActual<typeof import("./match-history")>("./match-history");
  return { ...actual, getMatchHistory: dependencies.getMatchHistory };
});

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
      get unrankedMatchPool() { return dependencies.casualPool; },
      sessionTemplate: "mahjong",
      sessionClientVersion: "test",
    },
  };
});

vi.mock("./matchmaking", async () => {
  const actual = await vi.importActual<typeof import("./matchmaking")>("./matchmaking");
  return { ...actual, createMatchmakingClient: dependencies.createMatchmakingClient };
});

vi.mock("./lobby", async () => {
  const actual = await vi.importActual<typeof import("./lobby")>("./lobby");
  return { ...actual, createLobbyConnection: dependencies.createLobbyConnection };
});

vi.mock("./match-runtime", async () => {
  const actual = await vi.importActual<typeof import("./match-runtime")>("./match-runtime");
  return {
    ...actual,
    createMatchRuntimeConnection: dependencies.createMatchRuntimeConnection,
  };
});

vi.mock("./session", async () => {
  const actual = await vi.importActual<typeof import("./session")>("./session");
  return { ...actual, createSessionClient: dependencies.createSessionClient };
});

import { App, shouldAutomaticallyRetryMatchRuntime } from "./App";
import { MAX_RECONNECT_ATTEMPTS } from "./poll-backoff";

function completedPracticeView(matchId: string): SeatView {
  return {
    match_id: matchId,
    seat: "E",
    state_version: 9,
    phase: "exhaustive_draw",
    active_seat: "E",
    own_hand: [],
    own_exposed: [],
    players: [
      { seat: "E", hand_count: 0 },
      { seat: "S", hand_count: 0, is_bot: true },
      { seat: "W", hand_count: 0, is_bot: true },
      { seat: "N", hand_count: 0, is_bot: true },
    ],
    wall: { remaining: 16, drawable_remaining: 0, reserve_remaining: 16 },
    hand_result: { kind: "exhaustive_draw", winners: [] },
    settlement: {
      transfers: [],
      net: {},
      total_credits: 0,
      total_debits: 0,
    },
  };
}

function activePracticeView(matchId: string): SeatView {
  return {
    match_id: matchId,
    seat: "E",
    state_version: 1,
    phase: "awaiting_draw",
    active_seat: "E",
    own_hand: [],
    own_exposed: [],
    players: [
      { seat: "E", hand_count: 16 },
      { seat: "S", hand_count: 16, is_bot: true },
      { seat: "W", hand_count: 16, is_bot: true },
      { seat: "N", hand_count: 16, is_bot: true },
    ],
    wall: { remaining: 80, drawable_remaining: 64, reserve_remaining: 16 },
  };
}

function discardPracticeView(matchId: string): SeatView {
  const view = activePracticeView(matchId);
  return {
    ...view,
    phase: "awaiting_discard",
    state_version: 2,
    own_hand: [
      { id: "characters-1-1", kind: "characters", rank: 1, copy: 1 },
    ],
    players: view.players.map((player) =>
      player.seat === "E" ? { ...player, hand_count: 1 } : player,
    ),
  };
}

function chowOpportunityView(matchId: string): SeatView {
  const view = activePracticeView(matchId);
  return {
    ...view,
    seat: "S",
    active_seat: "E",
    phase: "claim_window",
    state_version: 12,
    own_hand: [
      { id: "characters-1-1", kind: "characters", rank: 1, copy: 1 },
      { id: "characters-2-1", kind: "characters", rank: 2, copy: 1 },
    ],
    claim: {
      action_id: "claim-12",
      state_version: 12,
      discard: {
        seat: "E",
        tile: { id: "characters-3-1", kind: "characters", rank: 3, copy: 1 },
        sequence: 12,
      },
      deadline: "2026-07-25T00:00:00Z",
      eligible: ["S"],
      options: { chow_sets: [["characters-1-1", "characters-2-1"]] },
    },
  };
}

function button(container: HTMLElement, label: string): HTMLButtonElement {
  const match = Array.from(container.querySelectorAll("button")).find(
    (candidate) =>
      candidate.textContent === label ||
      candidate.querySelector(".action-label-single")?.textContent === label,
  );
  if (!(match instanceof HTMLButtonElement)) {
    throw new Error(`Button not found: ${label}`);
  }
  return match;
}

async function clickAndFlush(container: HTMLElement, label: string): Promise<void> {
  await act(async () => {
    button(container, label).click();
    // The journey composes event handling, Session promises, runtime ready,
    // and a queued joined projection. Flush each microtask boundary inside
    // React's act scope before making DOM assertions.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("App Practice journey", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let sessionNumber: number;
  let calls: string[];
  let sessionClient: SessionClient;
  let runtimeOptions: MatchRuntimeConnectionOptions | undefined;
  let getJadeAccount: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    (
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    // A joined guest match persists a reload-resume pointer (match-resume.ts);
    // clear it between tests so one test's live match cannot make the next
    // test's App mount try to resume it.
    dependencies.casualPool = undefined;
    window.localStorage.clear();
    for (const id of ["guest-1", "player-1"]) window.localStorage.setItem(`mahjong.neo.v1:${id}`, JSON.stringify({ path: "experienced", step: "home", dismissed: true }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    sessionNumber = 0;
    calls = [];
    const jadeAccount = {
      currency_code: "JADE",
      balance: 5000,
      reserved: 0,
      available: 5000,
      eligible: true,
      minimum_balance: 1000,
      stake_per_tai: 10,
      debit_cap: 300,
      wallet_sync_status: "synced",
    };
    getJadeAccount = vi.fn().mockResolvedValue(jadeAccount);
    dependencies.createJadeClient.mockReturnValue({
      getAccount: getJadeAccount,
      reserve: vi.fn().mockResolvedValue({
        account: { ...jadeAccount, reserved: 300, available: 4700 },
        reservation: { reservation_id: "reserve-1", amount: 300, status: "active" },
      }),
      release: vi.fn().mockResolvedValue(jadeAccount),
    });
    dependencies.createProgressionClient.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        progression: {
          level: 2,
          lifetime_xp: 500,
          xp_into_level: 0,
          xp_for_next_level: 600,
          earned: [],
        },
        curve: [],
      }),
      awardOnboarding: vi.fn().mockResolvedValue({
        progression: { level: 2, lifetime_xp: 500 },
        award: { total: 500 },
        granted: true,
      }),
    });
    dependencies.createPlayerStatsClient.mockReturnValue({
      get: vi.fn().mockResolvedValue(summarisePlayerStats({})),
    });
    dependencies.getMatchHistory.mockResolvedValue([]);

    sessionClient = {
      listMySessions: vi.fn().mockResolvedValue([]),
      getSession: vi.fn(),
      joinSession: vi.fn(),
      createSession: vi.fn(async (attributes?: Record<string, unknown>) => {
        sessionNumber += 1;
        calls.push(`create:${JSON.stringify(attributes)}`);
        return {
          sessionId: `practice-${sessionNumber}`,
          status: "JOINED",
          members: [{ userId: "guest-1" }],
        };
      }),
      leaveSession: vi.fn(async (sessionId: string) => {
        calls.push(`leave:${sessionId}`);
      }),
    };
    dependencies.createSessionClient.mockReturnValue(sessionClient);
    dependencies.createLobbyConnection.mockImplementation((_sdk, callbacks) => {
      queueMicrotask(() => callbacks.onOpen());
      return { disconnect: vi.fn() };
    });
    dependencies.createMatchRuntimeConnection.mockImplementation(
      (_accessToken: string, options: MatchRuntimeConnectionOptions) => {
        runtimeOptions = options;
        let closed = false;
        const connection: MatchRuntimeConnection = {
          ready: Promise.resolve({
            protocol_version: "1",
            server_time: "2026-07-24T00:00:00Z",
            user_id: "guest-1",
          }),
          join: vi.fn((matchId: string) => {
            calls.push(`connect:${matchId}`);
            queueMicrotask(() => {
              if (!closed) {
                const view = completedPracticeView(matchId);
                options.onJoined?.({ match_id: matchId, seat: "E", view });
              }
            });
            return `join-${matchId}`;
          }),
          sync: vi.fn(() => "sync"),
          command: vi.fn(() => "command"),
          close: vi.fn(() => {
            closed = true;
          }),
        };
        return connection;
      },
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  it("retries a newly created Session's transient not-found window only within the bound", () => {
    expect(shouldAutomaticallyRetryMatchRuntime("not_found", 0)).toBe(true);
    expect(shouldAutomaticallyRetryMatchRuntime("not_found", MAX_RECONNECT_ATTEMPTS - 1)).toBe(true);
    expect(shouldAutomaticallyRetryMatchRuntime("not_found", MAX_RECONNECT_ATTEMPTS)).toBe(false);
    expect(shouldAutomaticallyRetryMatchRuntime("protocol", 0)).toBe(false);
  });

  it("returns to login when a session expires and closes active connections", async () => {
    let expire: (() => void) | undefined;
    const renew = vi.fn().mockResolvedValue(undefined);
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}), getAccessToken: vi.fn().mockReturnValue("token"),
      subscribeSessionExpired: vi.fn((listener: () => void) => { expire = listener; return () => { expire = undefined; }; }),
      refreshSessionIfNeeded: renew,
    } as unknown as BrowserIam;
    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    expect(renew).toHaveBeenCalledOnce();
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(renew).toHaveBeenCalledTimes(2);
    act(() => expire!());
    await vi.waitFor(() => expect(container.textContent).toContain("Your session expired"));
    expect(container.querySelector("#email-code-address")).not.toBeNull();
    expect(container.textContent).not.toContain("Play Mahjong");
    expect(expire).toBeUndefined();
  });

  it("restores an opted-in session and clears simulation when signing out from the profile menu", async () => {
    const clearSession = vi.fn();
    const iam = {
      restoreRememberedSession: vi.fn().mockResolvedValue({ userId: "same-player", isGuest: false }),
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", isGuest: true }),
      clearSession, getAuthenticatedSdk: vi.fn().mockReturnValue({}), getAccessToken: vi.fn().mockReturnValue("token"),
    } as unknown as BrowserIam;
    act(() => root.render(<App iam={iam} />));
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    expect(iam.restoreRememberedSession).toHaveBeenCalledOnce();
    await clickAndFlush(container, "Simulate Casual Win");
    await vi.waitFor(() => expect(container.textContent).toContain("Simulation Preview"));
    const signOut = [...container.querySelectorAll<HTMLButtonElement>(".account-menu button")].find(button => button.textContent === "Sign Out")!;
    await act(async () => { signOut.click(); });
    expect(container.querySelector("#email-code-address")).not.toBeNull();
    expect(clearSession).toHaveBeenCalledOnce();
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    expect(container.textContent).not.toContain("Simulation Preview");
    expect(container.textContent).not.toContain("Exit and reset simulation");
  });

  it("restores a remembered email identity before an old guest match pointer", async () => {
    saveRememberedSession({ refreshToken: "saved-refresh", kind: "full", expiresAt: Date.now() + 60000 });
    browserMatchResumeStore.save({ sessionId: "old-guest-match", userId: "old-guest" });
    const loginAsGuest = vi.fn();
    const iam = {
      restoreRememberedSession: vi.fn().mockResolvedValue({ userId: "email-player", isGuest: false }),
      loginAsGuest, getAuthenticatedSdk: vi.fn().mockReturnValue({}), getAccessToken: vi.fn().mockReturnValue("email-token"),
    } as unknown as BrowserIam;
    act(() => root.render(<App iam={iam} />));
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    expect(loginAsGuest).not.toHaveBeenCalled();
    expect(container.querySelector(".guest-party-signin")).toBeNull();
    expect(browserMatchResumeStore.load()).toBeNull();
    expect(sessionClient.getSession).not.toHaveBeenCalledWith("old-guest-match");
  });

  it.each(["missing", "network"])("does not silently become a guest when saved email restoration fails: %s", async (failure) => {
    saveRememberedSession({ refreshToken: "saved-refresh", kind: "full", expiresAt: Date.now() + 60000 });
    browserMatchResumeStore.save({ sessionId: "old-guest-match", userId: "old-guest" });
    const loginAsGuest = vi.fn();
    const restoreRememberedSession = failure === "missing" ? vi.fn().mockResolvedValue(null) : vi.fn().mockRejectedValue(new Error("offline"));
    const iam = { restoreRememberedSession, loginAsGuest } as unknown as BrowserIam;
    act(() => root.render(<App iam={iam} />));
    await vi.waitFor(() => expect(container.textContent).toContain("Your saved sign-in could not be restored"));
    expect(container.querySelector("#email-code-address")).not.toBeNull();
    expect(loginAsGuest).not.toHaveBeenCalled();
    expect(browserMatchResumeStore.load()).toBeNull();
    expect(container.textContent).not.toContain("Play Mahjong");
  });

  it("reuses a restored identity to resume its own match without another device login", async () => {
    browserMatchResumeStore.save({ sessionId: "old-guest-match", userId: "restored-player" });
    vi.mocked(sessionClient.getSession).mockRejectedValueOnce(new Error("match ended"));
    const loginAsGuest = vi.fn();
    const iam = {
      restoreRememberedSession: vi.fn().mockResolvedValue({ userId: "restored-player", isGuest: true }),
      loginAsGuest, getAuthenticatedSdk: vi.fn().mockReturnValue({}), getAccessToken: vi.fn().mockReturnValue("restored-token"),
    } as unknown as BrowserIam;
    act(() => root.render(<App iam={iam} />));
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    expect(loginAsGuest).not.toHaveBeenCalled();
    expect(sessionClient.getSession).toHaveBeenCalledWith("old-guest-match");
  });

  it("joins a service-assigned Casual table with two humans without creating a private Bot table", async () => {
    dependencies.casualPool = "mahjong-casual-pool";
    const createTicket = vi.fn().mockResolvedValue({ ticketId: "casual-ticket", sessionId: "casual-table", matchFound: true });
    dependencies.createMatchmakingClient.mockReturnValue({ createTicket, getTicket: vi.fn(), cancelTicket: vi.fn() });
    vi.mocked(sessionClient.getSession).mockResolvedValue({ sessionId: "casual-table", members: [{ userId: "guest-1" }, { userId: "human-2" }], attributes: { game_mode: "unranked", ai_practice: true, full_rotation: true } });
    const iam = { loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }), getAuthenticatedSdk: vi.fn().mockReturnValue({}), getAccessToken: vi.fn().mockReturnValue("token") } as unknown as BrowserIam;
    act(() => root.render(<App iam={iam} />)); await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    await clickAndFlush(container, "Play");
    await vi.waitFor(() => expect(calls).toContain("connect:casual-table"));
    expect(createTicket).toHaveBeenCalledOnce();
    expect(sessionClient.createSession).not.toHaveBeenCalled();
    expect(sessionClient.joinSession).toHaveBeenCalledWith("casual-table");
    expect(dependencies.createMatchmakingClient).toHaveBeenCalledWith(expect.anything(), "mahjong-test", expect.objectContaining({ matchPool: "mahjong-casual-pool" }));
    expect(dependencies.createJadeClient().reserve).not.toHaveBeenCalled();
  });

  it("loads lobby progression and records an intentional tutorial skip", async () => {
    const awardOnboarding = vi.fn().mockResolvedValue({
      progression: {
        level: 2,
        lifetime_xp: 500,
        onboarding: { outcome: "ONBOARDING_OUTCOME_SKIPPED" },
      },
      award: { total: 500 },
      granted: true,
    });
    dependencies.createProgressionClient.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        progression: {
          level: 2,
          lifetime_xp: 500,
          xp_into_level: 0,
          xp_for_next_level: 600,
          earned: [],
        },
        curve: [],
      }),
      awardOnboarding,
    });
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("My Mahjong Journey"));
    expect(button(container, "Start the tutorial").hidden).toBe(true);
    await clickAndFlush(container, "Start the tutorial");
    await clickAndFlush(container, "Skip the tutorial");

    await vi.waitFor(() =>
      expect(awardOnboarding).toHaveBeenCalledWith("ONBOARDING_OUTCOME_SKIPPED"),
    );
    await vi.waitFor(() => expect(container.textContent).toContain("Continue the tutorial"));
  });

  it("refreshes an expired restored token before hydrating first-login history and Journey", async () => {
    const progressionGet = vi
      .fn()
      .mockRejectedValueOnce(new ProgressionError("unauthenticated", "expired"))
      .mockResolvedValue({
        progression: {
          level: 1,
          lifetime_xp: 125,
          xp_into_level: 125,
          xp_for_next_level: 500,
          earned: [],
        },
        curve: [],
      });
    dependencies.createProgressionClient.mockReturnValue({
      get: progressionGet,
      awardOnboarding: vi.fn(),
    });
    const statisticsGet = vi
      .fn()
      .mockRejectedValueOnce(new PlayerStatsError("unauthenticated", "expired"))
      .mockResolvedValue(summarisePlayerStats({}));
    dependencies.createPlayerStatsClient.mockReturnValue({ get: statisticsGet });
    dependencies.getMatchHistory.mockRejectedValueOnce(
      new MatchHistoryError("unauthenticated", "expired"),
    ).mockResolvedValue([
      { result: "Win" },
      { result: "Loss" },
      { result: "Loss" },
      { result: "Loss" },
      { result: "Loss" },
    ]);
    const refreshAccessToken = vi.fn().mockResolvedValue(true);
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("restored-token"),
      refreshAccessToken,
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");

    await vi.waitFor(() => expect(progressionGet.mock.calls.length).toBeGreaterThanOrEqual(2));
    await vi.waitFor(() => expect(container.querySelector("#menu-panel-history")?.textContent).toContain("Match History"));
    expect(refreshAccessToken).toHaveBeenCalled();
  });

  it("launches, replays with a fresh Session, and returns to the lobby", async () => {
    const refreshAccessToken = vi.fn().mockResolvedValue(true);
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
      refreshAccessToken,
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));

    await clickAndFlush(container, "Play");
    await vi.waitFor(() => expect(container.textContent).toContain("Practice result"));
    expect(savedMatchReviewIds("guest-1").has("practice-1")).toBe(true);
    expect(calls).toEqual([
      'create:{"game_mode":"unranked","full_rotation":"true","ai_practice":"true"}',
      "connect:practice-1",
    ]);

    await clickAndFlush(container, "Play Again");
    await vi.waitFor(() => expect(calls).toContain("connect:practice-2"));
    await vi.waitFor(() => expect(container.textContent).toContain("Practice result"));
    expect(calls).toEqual([
      'create:{"game_mode":"unranked","full_rotation":"true","ai_practice":"true"}',
      "connect:practice-1",
      "leave:practice-1",
      'create:{"game_mode":"unranked","full_rotation":"true","ai_practice":"true"}',
      "connect:practice-2",
    ]);

    // A practice hand can outlive its original AGS access token. Returning to
    // the lobby renews once and retries the Jade read rather than replacing a
    // valid balance with an "Unavailable" header.
    getJadeAccount.mockRejectedValueOnce(
      new JadeError("unauthenticated", "Jade service request failed with HTTP 401."),
    );
    await clickAndFlush(container, "Return to Lobby");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    expect(calls.at(-1)).toBe("leave:practice-2");
    expect(refreshAccessToken).toHaveBeenCalledOnce();
    // Sign-in hydrates once immediately and once more when Lobby confirms the
    // session; the remaining reads are the two post-hand lobby refreshes.
    expect(getJadeAccount).toHaveBeenCalledTimes(4);
    expect(container.textContent).toContain("5,000");
    expect(container.textContent).not.toContain("Unavailable");
    expect(container.querySelector('[aria-label="Hand result"]')).toBeNull();
  });

  it("offers one direct Unranked action without a guided-play choice", async () => {
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    expect(container.textContent).not.toContain("Guided Practice");
  });

  it("keeps a live table on screen when a poll fails, and recovers on the next good state", async () => {
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    await clickAndFlush(container, "Play");
    await vi.waitFor(() => expect(container.textContent).toContain("Practice result"));

    // The live four-human stall: the service answered a routine poll with a
    // 4xx, which the runtime reports as a non-retryable "protocol" error.
    // That used to replace the whole table with the error panel — every seat
    // lost the hand at once, with no way back.
    await act(async () => {
      runtimeOptions?.onError?.(
        new MatchRuntimeError("protocol", "Match service request failed with HTTP 400."),
      );
      await Promise.resolve();
    });

    expect(container.querySelector('[aria-label="System Alerts"]')).not.toBeNull();
    expect(container.textContent).toContain("Practice result");
    expect(container.textContent).not.toContain("Match service request failed with HTTP 400.");

    // A single good poll clears the notice; nothing was torn down.
    await act(async () => {
      const view = completedPracticeView("practice-1");
      runtimeOptions?.onState?.({ match_id: "practice-1", seat: "E", view });
      await Promise.resolve();
    });

    expect(container.querySelector('[aria-label="System Alerts"]')).toBeNull();
    expect(container.textContent).toContain("Practice result");
  });

  it("automatically draws when the local seat enters its draw phase", async () => {
    const command = vi.fn(() => "command");
    dependencies.createMatchRuntimeConnection.mockImplementation(
      (_accessToken: string, options: MatchRuntimeConnectionOptions) => {
        const connection: MatchRuntimeConnection = {
          ready: Promise.resolve({
            protocol_version: "1",
            server_time: "2026-07-24T00:00:00Z",
            user_id: "guest-1",
          }),
          join: vi.fn((matchId: string) => {
            queueMicrotask(() =>
              options.onJoined?.({
                match_id: matchId,
                seat: "E",
                view: activePracticeView(matchId),
              }),
            );
            return `join-${matchId}`;
          }),
          sync: vi.fn(() => "sync"),
          command,
          close: vi.fn(),
        };
        return connection;
      },
    );
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    await clickAndFlush(container, "Play");
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 360));
    });

    expect(command).toHaveBeenCalledWith({
      match_id: "practice-1",
      type: "draw",
      expected_version: 1,
    });
    expect(command).toHaveBeenCalledOnce();
  });

  it("sends a discard command after inspecting and reactivating a hand tile", async () => {
    const command = vi.fn(() => "command");
    dependencies.createMatchRuntimeConnection.mockImplementation(
      (_accessToken: string, options: MatchRuntimeConnectionOptions) => {
        const connection: MatchRuntimeConnection = {
          ready: Promise.resolve({
            protocol_version: "1",
            server_time: "2026-07-24T00:00:00Z",
            user_id: "guest-1",
          }),
          join: vi.fn((matchId: string) => {
            queueMicrotask(() =>
              options.onJoined?.({
                match_id: matchId,
                seat: "E",
                view: discardPracticeView(matchId),
              }),
            );
            return `join-${matchId}`;
          }),
          sync: vi.fn(() => "sync"),
          command,
          close: vi.fn(),
        };
        return connection;
      },
    );
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    await clickAndFlush(container, "Play");
    const discardTile = await vi.waitFor(() => {
      const candidate = container.querySelector<HTMLButtonElement>(
        '.essential-hand button[aria-label^="Inspect 1 of characters"]',
      );
      expect(candidate).not.toBeNull();
      return candidate!;
    });
    expect(container.querySelector(".main-menu-ad-footer")).toBeNull();
    await act(async () => discardTile.click());
    expect(command).not.toHaveBeenCalled();
    expect(discardTile.getAttribute("aria-pressed")).toBe("true");
    await act(async () => discardTile.click());

    expect(command).toHaveBeenCalledWith({
      match_id: "practice-1",
      type: "discard",
      expected_version: 2,
      tile_id: "characters-1-1",
    });
    expect(command).toHaveBeenCalledOnce();
  });

  it("does not race automatic drawing after the fallback is used", async () => {
    const command = vi.fn(() => "command");
    dependencies.createMatchRuntimeConnection.mockImplementation(
      (_accessToken: string, options: MatchRuntimeConnectionOptions) => {
        const connection: MatchRuntimeConnection = {
          ready: Promise.resolve({
            protocol_version: "1",
            server_time: "2026-07-24T00:00:00Z",
            user_id: "guest-1",
          }),
          join: vi.fn((matchId: string) => {
            queueMicrotask(() =>
              options.onJoined?.({
                match_id: matchId,
                seat: "E",
                view: activePracticeView(matchId),
              }),
            );
            return `join-${matchId}`;
          }),
          sync: vi.fn(() => "sync"),
          command,
          close: vi.fn(),
        };
        return connection;
      },
    );
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    await clickAndFlush(container, "Play");
    await vi.waitFor(() => expect(container.textContent).toContain("Draw now"));
    await clickAndFlush(container, "Draw now");
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 400));
    });

    expect(command).toHaveBeenCalledOnce();
  });

  it("draws after passing a Chow opportunity when play advances to this seat", async () => {
    const command = vi.fn((request: MatchCommandRequest) => {
      if (request.type === "submit_claim") {
        queueMicrotask(() => {
          const next = activePracticeView(request.match_id);
          optionsRef?.onCommandAccepted?.({
            match_id: request.match_id,
            seat: "S",
            state_version: 13,
            phase: "awaiting_draw",
          });
          optionsRef?.onState?.({
            match_id: request.match_id,
            seat: "S",
            view: { ...next, seat: "S", active_seat: "S", state_version: 13 },
          });
        });
      }
      return "command";
    });
    let optionsRef: MatchRuntimeConnectionOptions | undefined;
    dependencies.createMatchRuntimeConnection.mockImplementation(
      (_accessToken: string, options: MatchRuntimeConnectionOptions) => {
        optionsRef = options;
        return {
          ready: Promise.resolve({
            protocol_version: "1",
            server_time: "2026-07-24T00:00:00Z",
            user_id: "guest-1",
          }),
          join: vi.fn((matchId: string) => {
            queueMicrotask(() =>
              options.onJoined?.({
                match_id: matchId,
                seat: "S",
                view: chowOpportunityView(matchId),
              }),
            );
            return `join-${matchId}`;
          }),
          sync: vi.fn(() => "sync"),
          command,
          close: vi.fn(),
        };
      },
    );
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    await clickAndFlush(container, "Play");
    await vi.waitFor(() => expect(container.textContent).toContain("Chow"));
    await clickAndFlush(container, "Pass");
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 360));
    });

    expect(command).toHaveBeenNthCalledWith(1, {
      match_id: "practice-1",
      type: "submit_claim",
      expected_version: 12,
      claim: expect.objectContaining({ type: "pass" }),
    });
    expect(command).toHaveBeenNthCalledWith(2, {
      match_id: "practice-1",
      type: "draw",
      expected_version: 13,
    });
  });

  it("does not create a replacement until a failed leave is retried", async () => {
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    await clickAndFlush(container, "Play");
    await vi.waitFor(() => expect(container.textContent).toContain("Practice result"));

    vi.mocked(sessionClient.leaveSession).mockRejectedValueOnce(
      new SessionLookupError("network", "Could not leave the old table."),
    );
    await clickAndFlush(container, "Play Again");
    await vi.waitFor(() => expect(container.textContent).toContain("Retry Casual"));

    expect(sessionClient.createSession).toHaveBeenCalledOnce();
    expect(sessionClient.leaveSession).toHaveBeenCalledOnce();

    await clickAndFlush(container, "Retry Casual");
    await vi.waitFor(() => expect(calls).toContain("connect:practice-2"));

    expect(sessionClient.leaveSession).toHaveBeenCalledTimes(2);
    expect(sessionClient.createSession).toHaveBeenCalledTimes(2);
    expect(calls.slice(-3)).toEqual([
      "leave:practice-1",
      'create:{"game_mode":"unranked","full_rotation":"true","ai_practice":"true"}',
      "connect:practice-2",
    ]);
  });

  it("blocks every new table while failed cleanup remains outstanding", async () => {
    const iam = {
      loginAsGuest: vi.fn().mockResolvedValue({ userId: "guest-1", deviceId: "device-1", isGuest: true }),
      getAuthenticatedSdk: vi.fn().mockReturnValue({}),
      getAccessToken: vi.fn().mockReturnValue("guest-token"),
    } as unknown as BrowserIam;

    act(() => root.render(<App iam={iam} />));
    await clickAndFlush(container, "Continue as Guest");
    await vi.waitFor(() => expect(container.textContent).toContain("Play Mahjong"));
    await clickAndFlush(container, "Play");
    await vi.waitFor(() => expect(container.textContent).toContain("Practice result"));

    vi.mocked(sessionClient.leaveSession)
      .mockRejectedValueOnce(new SessionLookupError("network", "First leave failed."))
      .mockRejectedValueOnce(new SessionLookupError("network", "Second leave failed."));

    await clickAndFlush(container, "Play Again");
    await vi.waitFor(() => expect(container.textContent).toContain("Retry Casual"));
    await clickAndFlush(container, "Leave match");
    await vi.waitFor(() =>
      expect(container.textContent).toContain("Second leave failed."),
    );

    expect(button(container, "Play").disabled).toBe(true);
    expect(button(container, "Find a table").disabled).toBe(true);
    expect(sessionClient.createSession).toHaveBeenCalledOnce();

    await clickAndFlush(container, "Retry leaving table");
    await vi.waitFor(() => expect(button(container, "Play").disabled).toBe(false));
    expect(button(container, "Find a table").disabled).toBe(false);
    expect(sessionClient.leaveSession).toHaveBeenCalledTimes(3);
  });
});
