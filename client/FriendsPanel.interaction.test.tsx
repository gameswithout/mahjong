import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FriendsPanel } from "./FriendsPanel";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
it("filters only existing friends, separates requests, and confirms removal", async () => {
  const node = document.createElement("div");
  const root = createRoot(node);
  const onUnfriend = vi.fn();
  const onInviteToParty = vi.fn();
  const onAccept = vi.fn();
  const noop = vi.fn();
  act(() =>
    root.render(
      <FriendsPanel
        state={{
          status: "ready",
          friends: [
            { userId: "alice", displayName: "Alice", presence: "online" },
            { userId: "bob", displayName: "Bob", presence: "offline" },
          ],
          incoming: [{ userId: "carol", displayName: "Carol" }],
          outgoing: [{ userId: "dan" }],
        }}
        onAdd={noop}
        onAccept={onAccept}
        onReject={noop}
        onCancel={noop}
        onUnfriend={onUnfriend}
        onRetry={noop}
        onInviteToParty={onInviteToParty}
        canInviteToParty
      />,
    ),
  );
  const click = (text: string) =>
    act(() => {
      [...node.querySelectorAll("button")]
        .find((button) => button.textContent === text)!
        .click();
    });
  const region = () => node.querySelector('[role="region"]')!;
  expect(region().getAttribute("tabindex")).toBe("0");
  expect(region().textContent).toContain("Alice");
  expect(region().textContent).toContain("Bob");
  act(() =>
    node.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click(),
  );
  expect(region().textContent).not.toContain("Bob");
  const search = node.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(search, "no match");
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(region().textContent).toContain("No friends match");
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(search, "Alice");
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  click("Invite to Party");
  expect(onInviteToParty).toHaveBeenCalledWith("alice");
  act(() =>
    node
      .querySelector<HTMLButtonElement>('[aria-label="Actions for Alice"]')!
      .click(),
  );
  expect(onUnfriend).not.toHaveBeenCalled();
  expect(node.querySelector(".friend-context-menu a")?.getAttribute("href")).toBe("/Alice");
  click("Remove");
  expect(onUnfriend).not.toHaveBeenCalled();
  act(() => node.querySelector<HTMLButtonElement>(".friend-remove-confirm button")!.click());
  expect(onUnfriend).toHaveBeenCalledWith("alice");
  click("Requests (2)");
  expect(region().textContent).toContain("Carol");
  expect(region().textContent).toContain("Sent (1)");
  expect(node.querySelector('input[type="search"]')).toBeNull();
  click("Accept");
  expect(onAccept).toHaveBeenCalledWith("carol");
  act(() => root.unmount());
});

it("copies the full player ID while displaying a shortened ID", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  const node = document.createElement("div");
  const root = createRoot(node);
  const noop = () => {};
  act(() =>
    root.render(
      <FriendsPanel
        ownUserId="0123456789abcdef0123456789abcdef"
        state={{ status: "ready", friends: [], incoming: [], outgoing: [] }}
        onAdd={noop}
        onAccept={noop}
        onReject={noop}
        onCancel={noop}
        onUnfriend={noop}
        onRetry={noop}
      />,
    ),
  );
  act(() => { node.querySelector<HTMLDetailsElement>(".friends-function-menu")!.open = true; });
  act(() => { node.querySelector<HTMLButtonElement>(".friends-function-options button:last-child")!.click(); });
  expect(node.querySelector<HTMLElement>(".friends-scroll-region")!.hidden).toBe(true);
  await act(async () => {
    [...node.querySelectorAll<HTMLButtonElement>(".friends-share-id button")]
      .find((button) => button.textContent === "Copy ID")!
      .click();
  });
  expect(writeText).toHaveBeenCalledWith("0123456789abcdef0123456789abcdef");
  expect(node.textContent).toContain("Copied");
  act(() => root.unmount());
  Reflect.deleteProperty(navigator, "clipboard");
});

it("defaults to friends and switches functions through the collapsed menu", () => {
 const node=document.createElement("div");const root=createRoot(node);const add=vi.fn(),noop=()=>{};
 act(()=>root.render(<FriendsPanel state={{status:"ready",friends:Array.from({length:30},(_,i)=>({userId:`player-${i}`,presence:"offline" as const})),incoming:[],outgoing:[]}} ownUserId="self" onAdd={add} onAccept={noop} onReject={noop} onCancel={noop} onUnfriend={noop} onRetry={noop} />));
 const menu=node.querySelector<HTMLDetailsElement>(".friends-function-menu")!;
 const list=node.querySelector<HTMLElement>(".friends-scroll-region")!;
 expect(menu.open).toBe(false);expect(list.hidden).toBe(false);
 expect(list.querySelectorAll(".friend-row")).toHaveLength(30);
 expect(node.querySelector<HTMLElement>(".friends-add-function")!.hidden).toBe(true);
 act(()=>{menu.open=true;});
 act(()=>[...menu.querySelectorAll("button")].find(b=>b.textContent==="Add a friend by player ID")!.click());
 expect(menu.open).toBe(false);expect(list.hidden).toBe(true);
 const input=node.querySelector<HTMLInputElement>("#friend-add")!;
 act(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"new-player");input.dispatchEvent(new Event("input",{bubbles:true}));});
 act(()=>node.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
 expect(add).toHaveBeenCalledWith("new-player");
 act(()=>[...menu.querySelectorAll("button")].find(b=>b.textContent==="Your friends (30)")!.click());
 expect(list.hidden).toBe(false);
 act(()=>root.unmount());
});
