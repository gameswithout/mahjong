import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PartyPanel } from "./PartyPanel";
import { GameModeMenu } from "./GameModeMenu";
import { partyHasFullRoster, type Party } from "./party";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const handlers = {
  onCreate: vi.fn(),
  onLeave: vi.fn(),
  onJoinByCode: vi.fn(),
  onGenerateCode: vi.fn(),
  onKick: vi.fn(),
  onRetry: vi.fn(),
};
const party = (fourth: string): Party => ({
  partyId: "party",
  leaderId: "self",
  members: [
    { userId: "self", status: "CONNECTED" },
    { userId: "a", status: "JOINED" },
    { userId: "b", status: "CONNECTED" },
    { userId: "c", status: fourth },
  ],
});
it("requires four distinct joined players, not reserved or disconnected seats", () => {
  expect(partyHasFullRoster(party("INVITED"))).toBe(false);
  expect(partyHasFullRoster(party("DISCONNECTED"))).toBe(false);
  expect(partyHasFullRoster(party("CONNECTED"))).toBe(true);
  const duplicate = party("CONNECTED");
  duplicate.members[3].userId = "a";
  expect(partyHasFullRoster(duplicate)).toBe(false);
});
it("expands, celebrates once, preserves controls and restores friends when a player leaves", () => {
  vi.useFakeTimers();
  const node = document.createElement("div");
  const root = createRoot(node);
  const render = (status: string) =>
    act(() =>
      root.render(
        <GameModeMenu
          partyComplete={partyHasFullRoster(party(status))}
          onPlayRanked={() => {}}
          onPlayUnranked={() => {}}
          friendsPanel={<p>Friends placeholder</p>}
          partyPanel={
            <PartyPanel
              state={{ status: "ready", party: party(status) }}
              ownUserId="self"
              displayNames={{ a: "Jade", b: "Bamboo", c: "Sparrow" }}
              profiles={{
                self: {
                  nickname: "Train",
                  tileSlotIds: ["dragon-red-1", "wind-east-1", "dots-1-1"],
                },
              }}
              {...handlers}
            />
          }
        />,
      ),
    );
  render("INVITED");
  expect(node.querySelector(".casual-friends-pane")).not.toBeNull();
  expect(node.querySelector(".full-party-table")).toBeNull();
  render("CONNECTED");
  expect(node.querySelector(".casual-friends-pane")).toBeNull();
  expect(node.querySelectorAll(".full-party-player")).toHaveLength(4);
  expect(node.textContent).toContain("Train");
  expect(node.textContent).toContain("Sparrow");
  expect(node.querySelectorAll(".party-profile-tile")).toHaveLength(3);
  expect(node.querySelector(".full-party-celebrate")).not.toBeNull();
  act(() => vi.advanceTimersByTime(2300));
  render("CONNECTED");
  expect(node.querySelector(".full-party-celebrate")).toBeNull();
  act(() =>
    node
      .querySelector<HTMLButtonElement>(
        '[aria-label="Remove Jade from party"]',
      )!
      .click(),
  );
  expect(handlers.onKick).toHaveBeenCalledWith("a");
  render("DISCONNECTED");
  expect(node.querySelector(".casual-friends-pane")).not.toBeNull();
  expect(node.querySelector(".full-party-table")).toBeNull();
  act(() => root.unmount());
  vi.useRealTimers();
});
it("does not replay a celebration just from loading an already-full party", () => {
  const node = document.createElement("div");
  const root = createRoot(node);
  act(() =>
    root.render(
      <PartyPanel
        state={{ status: "ready", party: party("CONNECTED") }}
        {...handlers}
      />,
    ),
  );
  expect(node.querySelector(".full-party-celebrate")).toBeNull();
  act(() => root.unmount());
});

it("does not celebrate initial loading or a refresh of the same full roster", () => {
  const node = document.createElement("div");
  const root = createRoot(node);
  act(() =>
    root.render(<PartyPanel state={{ status: "loading" }} {...handlers} />),
  );
  act(() =>
    root.render(
      <PartyPanel
        state={{ status: "ready", party: party("JOINED") }}
        {...handlers}
      />,
    ),
  );
  expect(node.querySelector(".full-party-celebrate")).toBeNull();
  act(() =>
    root.render(<PartyPanel state={{ status: "loading" }} {...handlers} />),
  );
  act(() =>
    root.render(
      <PartyPanel
        state={{ status: "ready", party: party("CONNECTED") }}
        {...handlers}
      />,
    ),
  );
  expect(node.querySelector(".full-party-celebrate")).toBeNull();
  act(() => root.unmount());
});
