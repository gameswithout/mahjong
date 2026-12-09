import { describe, expect, it, vi } from "vitest";

import type { SeatView } from "../protocol/envelope";
import { seatViewToMatchTableState } from "./matchTableAdapter";

function seatView(overrides: Partial<SeatView> = {}): SeatView {
  return {
    match_id: "session-1",
    seat: "E",
    state_version: 2,
    phase: "awaiting_draw",
    active_seat: "E",
    own_hand: [{ id: "characters-1-1", kind: "characters", rank: 1, copy: 1 }],
    own_exposed: [],
    players: [
      { seat: "E", hand_count: 1 },
      { seat: "S", hand_count: 16 },
      { seat: "W", hand_count: 16 },
      { seat: "N", hand_count: 16 },
    ],
    wall: { remaining: 79, drawable_remaining: 63, reserve_remaining: 16 },
    ...overrides,
  };
}

describe("seatViewToMatchTableState", () => {
  it("maps authoritative self-turn Win and Gang options during discard", () => {
    const onSelfTurnAction = vi.fn();
    const state = seatViewToMatchTableState(
      seatView({
        phase: "awaiting_discard",
        self_turn_options: {
          can_win: true,
          win_preview: {
            winning: true,
            raw_tai: 3,
            patterns: [{ name: "Concealed Zimo", tai: 3 }],
            shape: { melds: [], pair: [] },
            effective_tiles: 17,
          },
          concealed_kongs: [{
            tile_ids: ["dots-4-1", "dots-4-2", "dots-4-3", "dots-4-4"],
          }],
          added_kong_tile_ids: ["characters-7-4"],
        },
      }),
      { now: Date.now(), onClaimAction: vi.fn(), onSelfTurnAction },
    );

    expect(state.legalActions.map((action) => action.id)).toEqual([
      "win-self",
      "kong-concealed-0",
      "kong-added-0",
    ]);
    state.legalActions[0].onClick?.();
    state.legalActions[1].onClick?.();
    state.legalActions[2].onClick?.();
    expect(onSelfTurnAction).toHaveBeenNthCalledWith(1, "win-self");
    expect(onSelfTurnAction).toHaveBeenNthCalledWith(
      2,
      "kong-concealed",
      ["dots-4-1", "dots-4-2", "dots-4-3", "dots-4-4"],
    );
    expect(onSelfTurnAction).toHaveBeenNthCalledWith(3, "kong-added", ["characters-7-4"]);
  });

  it("maps own hand, seat metadata, and wall counts", () => {
    const state = seatViewToMatchTableState(seatView(), { now: Date.now(), onClaimAction: vi.fn() });
    expect(state.localSeat).toBe("E");
    expect(state.seats.E.hand?.map((t) => t.id)).toEqual(["characters-1-1"]);
    expect(state.seats.E.handCount).toBe(1);
    expect(state.seats.S.hand).toBeUndefined();
    expect(state.seats.S.handCount).toBe(16);
    expect(state.wall.drawableRemaining).toBe(63);
    expect(state.wall.reserveRemaining).toBe(16);
  });

  it("preserves the decisive discard for the winning-hand reveal, but not for Zimo", () => {
    const last_discard = {
      seat: "S" as const,
      tile: { id: "dots-5-1", kind: "dots" as const, rank: 5, copy: 1 },
      sequence: 1,
    };
    const options = {
      now: Date.now(),
      onClaimAction: vi.fn(),
      revealWinningHands: true,
    };

    const discardWin = seatViewToMatchTableState(
      seatView({
        last_discard,
        hand_result: { kind: "discard", winners: [], winning_tile_id: "dots-5-1" },
      }),
      options,
    );
    expect(discardWin.showdownWinningDiscard?.tile.id).toBe("dots-5-1");
    expect(discardWin.showdownWinningDiscard?.seat).toBe("S");
    expect(discardWin.showdownWinningTile?.id).toBe("dots-5-1");
    expect(discardWin.showdownWinType).toEqual({ chinese: "胡", romanized: "Hu" });

    const zimo = seatViewToMatchTableState(
      seatView({
        last_discard,
        hand_result: { kind: "zimo", winners: [], winning_tile_id: "dots-7-1" },
      }),
      options,
    );
    expect(zimo.showdownWinningDiscard).toBeUndefined();
    expect(zimo.showdownWinType).toEqual({
      chinese: "自摸",
      romanized: "Zi Mo",
      english: "Self-Draw",
    });
  });

  it("maps takenOver from each player's public taken_over flag, defaulting to false", () => {
    const state = seatViewToMatchTableState(
      seatView({
        players: [
          { seat: "E", hand_count: 1 },
          { seat: "S", hand_count: 16, taken_over: true },
          { seat: "W", hand_count: 16 },
          { seat: "N", hand_count: 16 },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    expect(state.seats.S.takenOver).toBe(true);
    expect(state.seats.E.takenOver).toBe(false);
    expect(state.seats.W.takenOver).toBe(false);
  });

  it("maps isBot from each player's public is_bot flag, defaulting to false", () => {
    const state = seatViewToMatchTableState(
      seatView({
        players: [
          { seat: "E", hand_count: 1 },
          { seat: "S", hand_count: 13, taken_over: true, is_bot: true },
          { seat: "W", hand_count: 13, taken_over: true, is_bot: true },
          { seat: "N", hand_count: 13 },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    expect(state.seats.S.isBot).toBe(true);
    expect(state.seats.W.isBot).toBe(true);
    expect(state.seats.E.isBot).toBe(false);
    expect(state.seats.N.isBot).toBe(false);
  });

  it("names a bot seat after its persona and keeps the style tag", () => {
    const state = seatViewToMatchTableState(
      seatView({
        players: [
          { seat: "E", hand_count: 1 },
          {
            seat: "S",
            hand_count: 16,
            taken_over: true,
            is_bot: true,
            bot_persona_id: "swift-sparrow",
            bot_persona_name: "Swift Sparrow",
            bot_style_tag: "Rush",
            bot_glyph: "雀",
          },
          { seat: "W", hand_count: 16, taken_over: true, is_bot: true },
          { seat: "N", hand_count: 16, taken_over: true },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    expect(state.seats.S.displayName).toBe("Swift Sparrow");
    expect(state.seats.S.botStyleTag).toBe("Rush");
    expect(state.seats.S.botGlyph).toBe("雀");

    // A bot seat the service sent no persona for — an older match, or a
    // roster the deployment does not carry — still reads as a bot.
    expect(state.seats.W.displayName).toBe("Bot");
    expect(state.seats.W.botStyleTag).toBeUndefined();

    // A disconnect takeover is not a persona seat at all.
    expect(state.seats.N.displayName).toBe("Player");
    expect(state.seats.N.botStyleTag).toBeUndefined();
  });

  it("maps exposed Flowers and Seasons into each seat's public bonus area", () => {
    const state = seatViewToMatchTableState(
      seatView({
        own_exposed: [
          { id: "flower-spring", kind: "flower" },
          { id: "characters-2-1", kind: "characters", rank: 2, copy: 1 },
        ],
        players: [
          { seat: "E", hand_count: 1 },
          { seat: "S", hand_count: 16, exposed: [{ id: "flower-orchid", kind: "flower" }] },
          { seat: "W", hand_count: 16, exposed: [{ id: "flower-winter", kind: "flower" }] },
          { seat: "N", hand_count: 16 },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );

    expect(state.seats.E.bonusTiles.map((item) => item.id)).toEqual(["flower-spring"]);
    expect(state.seats.S.bonusTiles.map((item) => item.id)).toEqual(["flower-orchid"]);
    expect(state.seats.W.bonusTiles.map((item) => item.id)).toEqual(["flower-winter"]);
    expect(state.seats.N.bonusTiles).toEqual([]);
  });

  it("treats an omitted empty own_exposed list as no bonus tiles", () => {
    const view = seatView();
    delete (view as Partial<SeatView>).own_exposed;

    const state = seatViewToMatchTableState(view, {
      now: Date.now(),
      onClaimAction: vi.fn(),
    });

    expect(state.seats.E.bonusTiles).toEqual([]);
  });

  it("groups the public discard pile by seat", () => {
    const state = seatViewToMatchTableState(
      seatView({
        discards: [
          { seat: "E", tile: { id: "dots-1-1", kind: "dots", rank: 1, copy: 1 }, sequence: 1 },
          { seat: "S", tile: { id: "bamboo-2-1", kind: "bamboo", rank: 2, copy: 1 }, sequence: 2 },
          { seat: "E", tile: { id: "dots-3-1", kind: "dots", rank: 3, copy: 1 }, sequence: 3 },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    expect(state.seats.E.discards.map((t) => t.id)).toEqual(["dots-1-1", "dots-3-1"]);
    expect(state.seats.S.discards.map((t) => t.id)).toEqual(["bamboo-2-1"]);
    expect(state.seats.W.discards).toEqual([]);
  });

  it("renders another seat's concealed meld as a redacted placeholder", () => {
    const state = seatViewToMatchTableState(
      seatView({
        players: [
          { seat: "E", hand_count: 1 },
          { seat: "S", hand_count: 10, melds: [{ type: "kong", concealed: true }] },
          { seat: "W", hand_count: 16 },
          { seat: "N", hand_count: 16 },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    const meld = state.seats.S.melds[0];
    expect(meld.type).toBe("kong");
    expect(meld.concealed).toBe(true);
    expect(meld.tiles).toEqual([]);
    expect(meld.tileCount).toBe(4);
  });

  it("renders the discarded tile in the middle of a Chow meld", () => {
    const state = seatViewToMatchTableState(
      seatView({
        players: [
          { seat: "E", hand_count: 1 },
          {
            seat: "S",
            hand_count: 13,
            melds: [{
              type: "chow",
              tiles: [
                { id: "bamboo-7-1", kind: "bamboo", rank: 7, copy: 1 },
                { id: "bamboo-9-1", kind: "bamboo", rank: 9, copy: 1 },
                { id: "bamboo-8-4", kind: "bamboo", rank: 8, copy: 4 },
              ],
            }],
          },
          { seat: "W", hand_count: 16 },
          { seat: "N", hand_count: 16 },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );

    expect(state.seats.S.melds[0].tiles.map((item) => item.id)).toEqual([
      "bamboo-7-1",
      "bamboo-8-4",
      "bamboo-9-1",
    ]);
  });

  it("renders an exposed meld's real tiles for every seat", () => {
    const state = seatViewToMatchTableState(
      seatView({
        players: [
          { seat: "E", hand_count: 1 },
          {
            seat: "S",
            hand_count: 10,
            melds: [
              {
                type: "pong",
                concealed: false,
                tiles: [
                  { id: "wind-east-1", kind: "wind" },
                  { id: "wind-east-2", kind: "wind" },
                  { id: "wind-east-3", kind: "wind" },
                ],
              },
            ],
          },
          { seat: "W", hand_count: 16 },
          { seat: "N", hand_count: 16 },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    const meld = state.seats.S.melds[0];
    expect(meld.concealed).toBe(false);
    expect(meld.tiles.map((t) => t.id)).toEqual(["wind-east-1", "wind-east-2", "wind-east-3"]);
    expect(meld.tileCount).toBeUndefined();
  });

  it("maps the local seat's own concealed melds from own_melds, not the redacted players entry", () => {
    const state = seatViewToMatchTableState(
      seatView({
        own_melds: [{ type: "kong", concealed: true, tiles: [
          { id: "dots-5-1", kind: "dots", rank: 5, copy: 1 },
          { id: "dots-5-2", kind: "dots", rank: 5, copy: 2 },
          { id: "dots-5-3", kind: "dots", rank: 5, copy: 3 },
          { id: "dots-5-4", kind: "dots", rank: 5, copy: 4 },
        ] }],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    expect(state.seats.E.melds[0].tiles.map((t) => t.id)).toEqual([
      "dots-5-1",
      "dots-5-2",
      "dots-5-3",
      "dots-5-4",
    ]);
    expect(state.seats.E.melds[0].tileCount).toBeUndefined();
  });

  it("computes the claim countdown from claim.deadline, capped at the claim total", () => {
    const now = Date.parse("2026-07-19T10:00:00.000Z");
    const state = seatViewToMatchTableState(
      seatView({
        phase: "claim_window",
        claim: {
          action_id: "action-1",
          state_version: 2,
          discard: { seat: "S", tile: { id: "dots-1-1", kind: "dots", rank: 1, copy: 1 }, sequence: 1 },
          deadline: "2026-07-19T10:00:04.000Z",
          eligible: ["E"],
          options: {},
        },
      }),
      { now, onClaimAction: vi.fn() },
    );
    expect(state.countdownSeconds).toBe(4);
    expect(state.countdownTotalSeconds).toBe(7);
    expect(state.claimSource).toBe("S");
  });

  it("computes the turn countdown from turn_deadline only while awaiting draw/discard", () => {
    const now = Date.parse("2026-07-19T10:00:00.000Z");
    const state = seatViewToMatchTableState(
      seatView({ phase: "awaiting_discard", turn_deadline: "2026-07-19T10:00:09.000Z" }),
      { now, onClaimAction: vi.fn() },
    );
    expect(state.countdownSeconds).toBe(9);
    expect(state.countdownTotalSeconds).toBe(15);
  });

  it("marks untimed only when no deadline is present at all, not when one has expired", () => {
    const withoutDeadline = seatViewToMatchTableState(
      seatView({ phase: "awaiting_discard" }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    expect(withoutDeadline.untimed).toBe(true);
    expect(withoutDeadline.countdownSeconds).toBe(0);

    const now = Date.parse("2026-07-19T10:00:10.000Z");
    const expired = seatViewToMatchTableState(
      seatView({ phase: "awaiting_discard", turn_deadline: "2026-07-19T10:00:00.000Z" }),
      { now, onClaimAction: vi.fn() },
    );
    expect(expired.untimed).toBe(false);
    expect(expired.countdownSeconds).toBe(0);
  });

  it("marks untimed for a claim window's 24h no-deadline sentinel, not a real 7s countdown", () => {
    const now = Date.parse("2026-07-19T10:00:00.000Z");
    const state = seatViewToMatchTableState(
      seatView({
        phase: "claim_window",
        claim: {
          action_id: "action-1",
          state_version: 2,
          discard: { seat: "S", tile: { id: "dots-1-1", kind: "dots", rank: 1, copy: 1 }, sequence: 1 },
          // §5.10 untimed matches (AI Practice): the engine substitutes a
          // 24h sentinel deadline rather than omitting the field.
          deadline: "2026-07-20T10:00:00.000Z",
          eligible: ["E"],
          options: {},
        },
      }),
      { now, onClaimAction: vi.fn() },
    );
    expect(state.untimed).toBe(true);
    expect(state.countdownSeconds).toBe(0);
  });

  it("maps waits to the local player's wait list, defaulting to empty", () => {
    const withoutWaits = seatViewToMatchTableState(seatView(), { now: Date.now(), onClaimAction: vi.fn() });
    expect(withoutWaits.waits).toEqual([]);

    const state = seatViewToMatchTableState(
      seatView({
        waits: [
          { tile: { id: "dots-1-2", kind: "dots", rank: 1, copy: 2 }, visible_remaining: 3 },
          { tile: { id: "dots-9-3", kind: "dots", rank: 9, copy: 3 }, visible_remaining: 0 },
        ],
      }),
      { now: Date.now(), onClaimAction: vi.fn() },
    );
    expect(state.waits).toEqual([
      { tile: expect.objectContaining({ id: "dots-1-2" }), visibleRemaining: 3 },
      { tile: expect.objectContaining({ id: "dots-9-3" }), visibleRemaining: 0 },
    ]);
  });

  it("floors an expired deadline's countdown at zero rather than going negative", () => {
    const now = Date.parse("2026-07-19T10:00:10.000Z");
    const state = seatViewToMatchTableState(
      seatView({ phase: "awaiting_discard", turn_deadline: "2026-07-19T10:00:00.000Z" }),
      { now, onClaimAction: vi.fn() },
    );
    expect(state.countdownSeconds).toBe(0);
  });

  describe("legalActions (claim window)", () => {
    function claimView(options: Partial<SeatView["claim"]> = {}) {
      return seatView({
        phase: "claim_window",
        claim: {
          action_id: "action-1",
          state_version: 2,
          discard: { seat: "S", tile: { id: "dots-1-1", kind: "dots", rank: 1, copy: 1 }, sequence: 1 },
          deadline: "2026-07-19T10:00:04.000Z",
          eligible: ["E"],
          options: {},
          ...options,
        },
      });
    }

    it("is empty when the seat is not eligible", () => {
      const view = seatView({
        phase: "claim_window",
        claim: {
          action_id: "action-1",
          state_version: 2,
          discard: { seat: "S", tile: { id: "dots-1-1", kind: "dots", rank: 1, copy: 1 }, sequence: 1 },
          deadline: "2026-07-19T10:00:04.000Z",
          eligible: ["W"],
          options: {},
        },
      });
      const state = seatViewToMatchTableState(view, { now: Date.now(), onClaimAction: vi.fn() });
      expect(state.legalActions).toEqual([]);
    });

    it("keeps offering actions after an initial response, marking the chosen one (revision-until-deadline)", () => {
      const view = claimView({
        options: { can_pong: true },
        own_response: { seat: "E", type: "pass", state_version: 2, response_revision: 0 },
      });
      const dispatch = vi.fn();
      const state = seatViewToMatchTableState(view, { now: Date.now(), onClaimAction: dispatch });
      expect(state.legalActions.map((a) => a.id)).toEqual(["pong", "pass"]);
      expect(state.legalActions.find((a) => a.id === "pass")!.label).toBe("Pass ✓");
      expect(state.legalActions.find((a) => a.id === "pong")!.label).toBe("Pong");
      // Revising is still a real dispatch — the caller submits the new
      // choice with an incremented response_revision, which SubmitClaim
      // accepts right up to the deadline.
      state.legalActions.find((a) => a.id === "pong")!.onClick!();
      expect(dispatch).toHaveBeenCalledWith("pong");
    });

    it("marks the chosen chow set specifically, not just any chow button", () => {
      const view = claimView({
        discard: {
          seat: "S",
          tile: { id: "characters-3-2", kind: "characters", rank: 3, copy: 2 },
          sequence: 1,
        },
        options: {
          chow_sets: [
            ["characters-1-1", "characters-2-1"],
            ["characters-2-1", "characters-4-1"],
          ],
        },
        own_response: {
          seat: "E",
          type: "chow",
          tile_ids: ["characters-2-1", "characters-4-1"],
          state_version: 2,
          response_revision: 0,
        },
      });
      const state = seatViewToMatchTableState(view, { now: Date.now(), onClaimAction: vi.fn() });
      const chowActions = state.legalActions.filter((a) => a.id.startsWith("chow"));
      expect(chowActions.map((a) => a.label)).toEqual(["Chow 1", "Chow 2 ✓"]);
      expect(chowActions.map((a) => a.claimPreview?.tiles.map((item) => item.id))).toEqual([
        ["characters-1-1", "characters-2-1", "characters-3-2"],
        ["characters-2-1", "characters-3-2", "characters-4-1"],
      ]);
      expect(chowActions.every((a) => a.claimPreview?.claimedTileId === "characters-3-2")).toBe(true);
    });

    it("previews the complete exposed Pong and Kong with the claimed discard identified", () => {
      const base = {
        phase: "claim_window" as const,
        own_hand: [
          { id: "dots-1-2", kind: "dots" as const, rank: 1, copy: 2 },
          { id: "dots-1-3", kind: "dots" as const, rank: 1, copy: 3 },
          { id: "dots-1-4", kind: "dots" as const, rank: 1, copy: 4 },
        ],
        claim: {
          action_id: "action-1",
          state_version: 2,
          discard: { seat: "S" as const, tile: { id: "dots-1-1", kind: "dots" as const, rank: 1, copy: 1 }, sequence: 1 },
          deadline: "2026-07-19T10:00:04.000Z",
          eligible: ["E" as const],
          options: { can_pong: true, can_kong: true },
        },
      };
      const state = seatViewToMatchTableState(seatView(base), { now: Date.now(), onClaimAction: vi.fn() });
      const pong = state.legalActions.find((action) => action.id === "pong");
      const kong = state.legalActions.find((action) => action.id === "kong");

      expect(pong?.claimPreview?.tiles.map((item) => item.id)).toEqual([
        "dots-1-2", "dots-1-1", "dots-1-3",
      ]);
      expect(pong?.claimPreview?.claimedTileId).toBe("dots-1-1");
      expect(kong?.claimPreview?.tiles.map((item) => item.id)).toEqual([
        "dots-1-2", "dots-1-3", "dots-1-1", "dots-1-4",
      ]);
      expect(kong?.claimPreview?.claimedTileId).toBe("dots-1-1");
    });

    it("disables every claim action while a previous one is still pending", () => {
      const view = claimView({ options: { can_pong: true } });
      const state = seatViewToMatchTableState(view, {
        now: Date.now(),
        onClaimAction: vi.fn(),
        claimActionPending: true,
      });
      expect(state.legalActions.every((a) => a.disabled)).toBe(true);
      expect(state.legalActions.every((a) => a.disabledReason?.includes("confirm"))).toBe(true);
    });

    it("attaches the server's win_preview to the Win action, and omits it when absent", () => {
      const view = claimView({
        options: {
          can_win: true,
          win_preview: {
            winning: true,
            raw_tai: 5,
            patterns: [
              { name: "Base Win", tai: 1 },
              { name: "All Pongs", tai: 4},
            ],
            shape: { pair: [], melds: [] },
            effective_tiles: 17,
          },
        },
      });
      const state = seatViewToMatchTableState(view, { now: Date.now(), onClaimAction: vi.fn() });
      const winAction = state.legalActions.find((a) => a.id === "win");
      expect(winAction?.preview).toEqual({
        rawTai: 5,
        patterns: [
          { name: "Base Win", tai: 1 },
          { name: "All Pongs", tai: 4 },
        ],
      });

      const withoutPreview = claimView({ options: { can_win: true } });
      const stateWithoutPreview = seatViewToMatchTableState(withoutPreview, { now: Date.now(), onClaimAction: vi.fn() });
      expect(stateWithoutPreview.legalActions.find((a) => a.id === "win")?.preview).toBeUndefined();
    });

    it("always offers Pass alongside whatever the server marked legal", () => {
      const view = claimView({ options: { can_pong: true } });
      const dispatch = vi.fn();
      const state = seatViewToMatchTableState(view, { now: Date.now(), onClaimAction: dispatch });
      expect(state.legalActions.map((a) => a.id)).toEqual(["pong", "pass"]);
      expect(state.legalActions.find((a) => a.id === "pong")?.impact).toContain("three-of-a-kind");
      expect(state.legalActions.find((a) => a.id === "pass")?.impact).toContain("concealed");
      state.legalActions.find((a) => a.id === "pong")!.onClick!();
      expect(dispatch).toHaveBeenCalledWith("pong");
    });

    it("never offers an action the server did not mark legal", () => {
      const view = claimView({ options: {} });
      const state = seatViewToMatchTableState(view, { now: Date.now(), onClaimAction: vi.fn() });
      expect(state.legalActions.map((a) => a.id)).toEqual(["pass"]);
    });

    it("offers one button per chow_sets entry and passes the right tile pair through", () => {
      const view = claimView({
        options: {
          chow_sets: [
            ["characters-2-1", "characters-3-1"],
            ["characters-3-1", "characters-4-1"],
          ],
        },
      });
      const dispatch = vi.fn();
      const state = seatViewToMatchTableState(view, { now: Date.now(), onClaimAction: dispatch });
      const chowActions = state.legalActions.filter((a) => a.id.startsWith("chow"));
      expect(chowActions).toHaveLength(2);
      chowActions[1].onClick!();
      expect(dispatch).toHaveBeenCalledWith("chow", ["characters-3-1", "characters-4-1"]);
    });
  });
});

it("projects the other human's name and three selected profile tiles", () => {
 const view=seatView();
 view.players[1].profile={nickname:"Train",tile_slot_ids:["characters-1-1","characters-2-1","characters-3-1"]};
 const state=seatViewToMatchTableState(view,{now:Date.now(),onClaimAction:vi.fn()});
 expect(state.seats.S.displayName).toBe("Train");
 expect(state.seats.S.profile?.tileSlotIds).toEqual(["characters-1-1","characters-2-1","characters-3-1"]);
 expect(state.seats.W.displayName).toBe("Player");
});
