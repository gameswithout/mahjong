import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MainMenuProfile } from "./MainMenu";
import { PlayerProfileBadge, PlayerProfileEditor } from "./PlayerProfile";
import { defaultPlayerProfile, PROFILE_TILE_OPTIONS, type PlayerProfileConfig } from "./player-profile";
import { claimSimulationReward, resetSimulation, simulateRotation } from "./progression-simulator";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let cleanup = () => {};
afterEach(() => { cleanup(); act(() => resetSimulation()); });
function mount() {
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host); const commit = vi.fn();
  const original = { ...defaultPlayerProfile(false), nickname: "Train" };
  function Harness() {
    const [profile, setProfile] = useState<PlayerProfileConfig>(original);
    const [open, setOpen] = useState(false);
    return <MainMenuProfile open={open} onOpenChange={setOpen} badge={<PlayerProfileBadge profile={profile} />} editor={<PlayerProfileEditor profile={profile} guest={false} onChange={next => { commit(next); setProfile(next); }} onClose={() => setOpen(false)} founderTileUnlocked friendTileUnlocked />} />;
  }
  act(() => root.render(<Harness />));
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  const click = (label: string) => { const button = [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.getAttribute("aria-label") === label || button.textContent === label || button.title === label)!; expect(button).toBeTruthy(); act(() => button.click()); };
  const rename = (name: string) => {
    const input = host.querySelector<HTMLInputElement>('.profile-nickname-field input')!;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, name); input.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  click("Edit player profile");
  return { host, click, rename, commit, original };
}

it.each(["Close profile editor", "Cancel", "Escape"])("discards draft profile edits with %s", close => {
  const { host, click, rename, commit, original } = mount();
  rename("New name"); click("Base Tiles"); click("nine of dots");
  expect(host.querySelector('.profile-live-preview .profile-nickname')?.textContent).toBe("New name");
  expect(host.querySelector('.account-menu .profile-nickname')?.textContent).toBe(original.nickname);
  expect(commit).not.toHaveBeenCalled();
  if (close === "Escape") act(() => host.querySelector("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true })));
  else click(close);
  expect(host.querySelector("dialog")).toBeNull();
  expect(commit).not.toHaveBeenCalled();
  click("Edit player profile");
  expect(host.querySelector<HTMLInputElement>('.profile-nickname-field input')?.value).toBe(original.nickname);
  click("Base Tiles");
  expect(host.querySelector('button[title="nine of dots"]')?.getAttribute("aria-pressed")).toBe("false");
});

it("commits the three-tile-and-name preview only with Save Profile", () => {
  const { host, click, rename, commit, original } = mount();
  rename("Rainstorm"); click("Base Tiles"); click("nine of dots"); click("Slot 2"); click("Inventory"); click("OG Founder tile");
  expect(host.querySelectorAll(".profile-preview-slots .profile-tile-icon")).toHaveLength(3);
  expect(host.querySelector('.profile-live-preview .profile-nickname')?.textContent).toBe("Rainstorm");
  click("Save Profile");
  expect(commit).toHaveBeenCalledOnce();
  expect(commit).toHaveBeenCalledWith({ nickname: "Rainstorm", tileSlotIds: ["dots-9-1", "founder-og", original.tileSlotIds[2]] });
  expect(host.querySelector("dialog")).toBeNull();
  expect(host.querySelector('.account-menu .profile-nickname')?.textContent).toBe("Rainstorm");
});

it("organizes traditional tiles into three numbered rows, honors and flowers", () => {
  const { host, click } = mount();
  click("Base Tiles");
  for (const suit of ["characters", "bamboo", "dots"]) {
    const buttons = [...host.querySelectorAll<HTMLButtonElement>(`#profile-group-${suit} + .profile-traditional-row button`)];
    expect(buttons.map(button => button.title)).toEqual(PROFILE_TILE_OPTIONS.filter(tile => tile.id.startsWith(suit+"-")).map(tile => tile.label));
    expect(buttons).toHaveLength(9);
  }
  expect(host.querySelectorAll('#profile-group-honors + div button')).toHaveLength(7);
  expect(host.querySelectorAll('#profile-group-flowers + div button')).toHaveLength(8);
  expect(host.textContent).not.toContain("Restore saved tile");
});

it("keeps simulation equipment unchanged until Save and discards canceled selections", () => {
  act(() => { simulateRotation("Unranked", true, () => 0); claimSimulationReward("prestige-1"); });
  const { host, click, commit } = mount();
  click("Equip Newcomer in slot 1");
  expect(host.querySelector('.profile-live-preview .achievement-tile-face')?.textContent).toBe("Newcomer");
  expect(host.querySelector('.account-menu .achievement-tile-face')).toBeNull();
  click("Cancel");
  expect(host.querySelector('.account-menu .achievement-tile-face')).toBeNull();
  click("Edit player profile"); click("Equip Newcomer in slot 1"); click("Save Profile");
  expect(host.querySelector('.account-menu .achievement-tile-face')?.textContent).toBe("Newcomer");
  expect(commit).not.toHaveBeenCalled();
});

it("switches Inventory and Base Tiles with keyboard navigation and resets search", () => {
  const { host } = mount();
  const tabs = [...host.querySelectorAll<HTMLButtonElement>('.profile-collection-tabs [role="tab"]')];
  expect(tabs.map(tab => tab.textContent)).toEqual(["Inventory", "Base Tiles"]);
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  expect(host.querySelector('#profile-tile-panel')?.getAttribute("aria-labelledby")).toBe(tabs[0].id);
  const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "nothing matches"); search.dispatchEvent(new Event("input", { bubbles: true })); });
  expect(host.textContent).toContain("No tiles match your search.");
  act(() => tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  expect(document.activeElement).toBe(tabs[1]);
  expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  expect(search.value).toBe("");
  expect(host.querySelectorAll('.profile-traditional-row button')).toHaveLength(42);
  expect(host.querySelector('.profile-earned-grid')).toBeNull();
  expect(host.querySelector('.profile-editor-footer')?.textContent).toContain("Save Profile");
});
