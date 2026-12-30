import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { FriendsPanel, type FriendsState } from "./FriendsPanel";
import { PartyPanel, type PartyState } from "./PartyPanel";

const noop = vi.fn();

const handlers = {
  onAdd: noop,
  onAccept: noop,
  onReject: noop,
  onCancel: noop,
  onUnfriend: noop,
  onRetry: noop,
};

const partyHandlers = {
  onCreate: noop,
  onLeave: noop,
  onJoinByCode: noop,
  onGenerateCode: noop,
  onKick: noop,
  onRetry: noop,
};

describe("FriendsPanel", () => {
  it("shows presence as text, not colour alone", () => {
    const state: FriendsState = {
      status: "ready",
      friends: [
        { userId: "alice-1234567890", presence: "online" },
        { userId: "bob-1234567890", presence: "busy" },
        { userId: "carol-1234567890", presence: "offline" },
      ],
      incoming: [],
      outgoing: [],
    };
    const markup = renderToStaticMarkup(<FriendsPanel state={state} {...handlers} />);

    expect(markup).toContain("Online");
    expect(markup).toContain("In a match");
    expect(markup).toContain("Offline");
  });

  it("surfaces incoming requests with their count", () => {
    const state: FriendsState = {
      status: "ready",
      friends: [],
      incoming: [{ userId: "alice" }, { userId: "bob" }],
      outgoing: [{ userId: "carol" }],
    };
    const markup = renderToStaticMarkup(<FriendsPanel state={state} {...handlers} />);

    expect(markup).toContain("Requests (3)");
    expect(markup).toContain("New friend requests");
  });

  it("limits discovery to player IDs and filters only existing friends", () => {
    const state: FriendsState = { status: "ready", friends: [], incoming: [], outgoing: [] };
    const markup = renderToStaticMarkup(
      <FriendsPanel state={state} ownUserId="me-123" {...handlers} />,
    );

    // Search filters the supplied friends list; it never discovers accounts.
    expect(markup).toContain("Add a friend by player ID");
    expect(markup).toContain("Search your friends");
    expect(markup).not.toContain("Find friend by email");
    // The player needs their own ID to hand out, or nobody can add them.
    expect(markup).toContain("me-123");
  });

  it("allows inviting a friend with unavailable presence but blocks a full party", () => {
    const state: FriendsState = {
      status: "ready",
      friends: [{ userId: "alice", presence: "offline" }],
      incoming: [],
      outgoing: [],
    };
    const offline = renderToStaticMarkup(
      <FriendsPanel state={state} {...handlers} onInviteToParty={noop} canInviteToParty />,
    );
    expect(offline).toContain(">Invite to party</button>");
    expect(offline).not.toContain("disabled");

    const online: FriendsState = {
      status: "ready",
      friends: [{ userId: "alice", presence: "online" }],
      incoming: [],
      outgoing: [],
    };
    const full = renderToStaticMarkup(
      <FriendsPanel
        state={online}
        {...handlers}
        onInviteToParty={noop}
        canInviteToParty={false}
      />,
    );
    expect(full).toContain("Invites are unavailable");
  });
});

describe("PartyPanel", () => {
  it("explains what a party is for before one exists", () => {
    const markup = renderToStaticMarkup(
      <PartyPanel state={{ status: "none" }} {...partyHandlers} />,
    );

    expect(markup).toContain("Invite friends or share a code.");
    expect(markup).toContain("Start a party");
    expect(markup).toContain("Join with a code");
  });

  it("counts held seats including an unanswered invite", () => {
    const state: PartyState = {
      status: "ready",
      party: {
        partyId: "p1",
        leaderId: "alice",
        members: [
          { userId: "alice", status: "CONNECTED" },
          { userId: "bob", status: "INVITED" },
        ],
      },
    };
    const markup = renderToStaticMarkup(
      <PartyPanel state={state} ownUserId="alice" {...partyHandlers} />,
    );

    // An outstanding invite holds a seat, so the count must include it or the
    // panel contradicts what matchmaking will do.
    expect(markup).toContain("2 of 4 seats taken");
    expect(markup).toContain("Invited");
    expect(markup).toContain("You are the LEADER");
    expect(markup).toContain("You");
  });

  it("only offers kick to the leader", () => {
    const asMember: PartyState = {
      status: "ready",
      party: {
        partyId: "p1",
        leaderId: "alice",
        members: [
          { userId: "alice", status: "CONNECTED" },
          { userId: "bob", status: "CONNECTED" },
        ],
      },
    };
    const memberView = renderToStaticMarkup(
      <PartyPanel state={asMember} ownUserId="bob" {...partyHandlers} />,
    );
    expect(memberView).not.toContain("Remove");

    const leaderView = renderToStaticMarkup(
      <PartyPanel state={asMember} ownUserId="alice" {...partyHandlers} />,
    );
    expect(leaderView).toContain("Remove");
  });

  it("hides departed members rather than listing them as present", () => {
    const state: PartyState = {
      status: "ready",
      party: {
        partyId: "p1",
        leaderId: "alice",
        members: [
          { userId: "alice", status: "CONNECTED" },
          { userId: "ghost", status: "LEFT" },
        ],
      },
    };
    const markup = renderToStaticMarkup(
      <PartyPanel state={state} ownUserId="alice" {...partyHandlers} />,
    );
    expect(markup).not.toContain("ghost");
    expect(markup).toContain("1 of 4 seats taken");
  });
});

it("shows shared display names and presents unknown presence as Offline", () => {
  const markup = renderToStaticMarkup(<FriendsPanel state={{ status: "ready",
    friends: [{ userId: "opaque-player-id-123456", displayName: "Train", presence: "unknown" }],
    incoming: [], outgoing: [] }} {...handlers} />);
  expect(markup).toContain("Train");
  expect(markup).toContain("Offline");
  expect(markup).not.toContain("opaque-p");
  expect(markup).not.toContain("Status unavailable");
});

it("uses known display names in the party roster and offers a share-code copy action", () => {
  const markup = renderToStaticMarkup(<PartyPanel state={{status:"ready",party:{partyId:"p",leaderId:"self",code:"JADE42",members:[{userId:"self",status:"CONNECTED"},{userId:"opaque-id",status:"INVITED"}]}}} ownUserId="self" displayNames={{"opaque-id":"Jade Sparrow"}} {...partyHandlers}/>);
  expect(markup).toContain("Jade Sparrow");
  expect(markup).not.toContain("opaque-id");
  expect(markup).toContain("Copy code");
  expect(markup).toContain("JADE42");
});
