import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AppRouter } from "./AppRouter";
import { profileHref } from "./public-profile-route";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it("encodes profile names within the deployed site base", () => {
  expect(profileHref("Alice 王", "/mahjong/")).toBe("/mahjong/Alice%20%E7%8E%8B");
  expect(profileHref("..", "/")).toBe("/%40..");
});
it("keeps game state during profile visits and does not start it on direct profile loads", () => {
  history.replaceState(null, "", "/Alice");
  const node = document.createElement("div");
  const root = createRoot(node);
  const game = vi.fn(() => <Game />);
  function Game() { const [count, setCount] = useState(0); return <button onClick={() => setCount(count + 1)}>{count}</button>; }
  act(() => root.render(<AppRouter renderGame={game} />));
  expect(game).not.toHaveBeenCalled();
  const visit = (path: string) => act(() => { history.pushState(null, "", path); window.dispatchEvent(new PopStateEvent("popstate")); });
  visit("/");
  act(() => node.querySelector("button")!.click());
  visit("/Alice");
  expect(node.querySelector("[hidden]")).not.toBeNull();
  visit("/");
  expect(node.querySelector("button")!.textContent).toBe("1");
  act(() => root.unmount());
});
