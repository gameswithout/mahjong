import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { FriendsPanel } from "./FriendsPanel";

it("offers player ID discovery without email lookup", () => {
  const noop = () => {};
  const markup = renderToStaticMarkup(<FriendsPanel state={{ status: "ready", friends: [], incoming: [], outgoing: [] }} ownUserId="self" onAdd={noop} onAccept={noop} onReject={noop} onCancel={noop} onUnfriend={noop} onRetry={noop} />);
  expect(markup).toContain("Add a friend by player ID");
  expect(markup).not.toContain("friend-email");
  expect(markup).not.toContain("Find friend");
});
