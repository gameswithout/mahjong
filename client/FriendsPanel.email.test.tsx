import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FriendsPanel } from "./FriendsPanel";

it("finds by email and waits for an explicit friend request", async () => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div"); document.body.append(container);
  const root = createRoot(container);
  const find = vi.fn().mockResolvedValue({userId:"friend",displayName:"My friend"});
  const add = vi.fn(); const noop = () => {};
  try {
    await act(async () => root.render(<FriendsPanel state={{status:"ready",friends:[],incoming:[],outgoing:[]}} ownUserId="self" onFindByEmail={find} onAdd={add} onAccept={noop} onReject={noop} onCancel={noop} onUnfriend={noop} onRetry={noop}/>));
    const input = container.querySelector<HTMLInputElement>("#friend-email")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"friend@example.com");
      input.dispatchEvent(new Event("input",{bubbles:true}));
    });
    await act(async () => { input.closest("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})); });
    expect(find).toHaveBeenCalledWith("friend@example.com");
    expect(container.textContent).toContain("My friend");
    expect(add).not.toHaveBeenCalled();
    await act(async () => { Array.from(container.querySelectorAll("button")).find(button=>button.textContent==="Send friend request")!.click(); });
    expect(add).toHaveBeenCalledWith("friend");
  } finally { await act(async()=>root.unmount());container.remove(); }
});
