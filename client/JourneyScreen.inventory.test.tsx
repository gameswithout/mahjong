import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { JourneyScreen } from "./JourneyScreen";
import { defaultPlayerProfile } from "./player-profile";
import type { JourneyCosmetic } from "./journey-model";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let dispose = () => {};
afterEach(() => dispose());
it("shows compact items, one profile action, and an accessible refresh icon", () => {
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  dispose = () => { act(() => root.unmount()); host.remove(); };
  const refresh = vi.fn(); const customize = vi.fn();
  const item: JourneyCosmetic = { id: "earned-tile", name: "Newcomer", type: "profile_tile", source: "Achievement", owned: true, compatibleDisplays: ["showcase"] };
  const props = { view: "inventory" as const, embedded: true, inventory: [item, { ...item, id: "unowned", name: "Locked item", owned: false }], profile: { ...defaultPlayerProfile(false), tileSlotIds: [item.id, "", ""] as [string, string, string] }, onClose: vi.fn(), onRefreshInventory: refresh, onCustomize: customize };
  act(() => root.render(<JourneyScreen {...props} />));
  expect(host.querySelectorAll(".inventory-item")).toHaveLength(1);
  expect(host.textContent).toContain("1 item");
  expect(host.textContent).toContain("Equipped");
  expect(host.textContent).not.toContain("Locked item");
  for (const copy of ["Use in gameplay profile", "Owned, equipped", "Browse your owned", "verified entitlement", "Cosmetic collection"]) expect(host.textContent).not.toContain(copy);
  expect(host.querySelectorAll("select")).toHaveLength(0);
  const edit = [...host.querySelectorAll("button")].filter(button => button.textContent === "Edit Profile");
  expect(edit).toHaveLength(1); act(() => edit[0].click()); expect(customize).toHaveBeenCalledOnce();
  const refreshButton = host.querySelector<HTMLButtonElement>('button[aria-label="Refresh collection"]')!;
  expect(refreshButton.querySelector("svg")).not.toBeNull(); expect(refreshButton.textContent).toBe("");
  act(() => refreshButton.click()); expect(refresh).toHaveBeenCalledOnce();
  act(() => root.render(<JourneyScreen {...props} inventoryStatus="loading" />));
  expect(host.querySelector<HTMLButtonElement>('.inventory-refresh')?.disabled).toBe(true);
});

it("filters varied collections and clears obsolete filters when items change", () => {
  const host = document.createElement("div"); const root = createRoot(host);
  dispose = () => { act(() => root.unmount()); };
  const item: JourneyCosmetic = { id: "one", name: "Newcomer", type: "profile_tile", source: "Achievement", owned: true, compatibleDisplays: ["showcase"] };
  const inventory = [item, { ...item, id: "two", name: "Founder", source: "Store" }];
  const render = (items: JourneyCosmetic[]) => root.render(<JourneyScreen view="inventory" inventory={items} embedded onClose={vi.fn()} />);
  act(() => render(inventory));
  const source = host.querySelector<HTMLSelectElement>("select")!;
  act(() => { source.value = "Store"; source.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(host.querySelectorAll(".inventory-item")).toHaveLength(1);
  expect(host.querySelector(".inventory-item h3")?.textContent).toBe("Founder");
  act(() => render([item]));
  expect(host.querySelector(".inventory-item h3")?.textContent).toBe("Newcomer");
  expect(host.querySelectorAll("select")).toHaveLength(0);
});
