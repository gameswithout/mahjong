import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { FloatingMenu } from "./FloatingMenu";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("keeps one menu open, supports keyboard navigation, and dismisses outside", () => {
  const node = document.createElement("div");
  document.body.append(node);
  const root = createRoot(node);
  act(() => root.render(<><FloatingMenu label="Friend actions"><a href="/Alice">Inspect</a><button>Remove</button></FloatingMenu><FloatingMenu label="Help"><p>Help text</p></FloatingMenu></>));
  const menus = node.querySelectorAll("details");
  const open = (menu: HTMLDetailsElement) => act(() => {
    menu.open = true;
    menu.dispatchEvent(new Event("toggle"));
  });
  open(menus[0]);
  expect(menus[0].querySelector("summary")?.getAttribute("aria-expanded")).toBe("true");
  act(() => menus[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
  expect(document.activeElement?.textContent).toBe("Inspect");
  act(() => menus[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
  expect(document.activeElement?.textContent).toBe("Remove");
  open(menus[1]);
  expect(menus[0].open).toBe(false);
  expect(menus[1].open).toBe(true);
  act(() => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
  expect(menus[1].open).toBe(false);
  open(menus[0]);
  act(() => menus[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(menus[0].open).toBe(false);
  expect(document.activeElement).toBe(menus[0].querySelector("summary"));
  act(() => root.unmount());
  node.remove();
});
