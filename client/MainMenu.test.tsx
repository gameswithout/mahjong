import { act } from "react";
import { createRoot } from "react-dom/client";
import { PlayerProfileBadge } from "./PlayerProfile";
import { defaultPlayerProfile } from "./player-profile";
import { afterEach, expect, it, vi } from "vitest";
import { MainMenuTabs, MainMenuHeader, MainMenuProfile } from "./MainMenu";
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let cleanup = () => {};
afterEach(() => cleanup());
it("defaults to Journey and switches a single shared panel by pointer and keyboard", () => {
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host); const select = vi.fn();
  act(() => root.render(<MainMenuTabs journey="Your progress" inventory="Your inventory" chronicle="Your home" social="Your party" store="Your store" onSelect={select} />));
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  const tab = (id: string) => host.querySelector<HTMLButtonElement>(`#menu-tab-${id}`)!;
  const panel = (id: string) => host.querySelector<HTMLElement>(`#menu-panel-${id}`)!;
  expect(tab("journey").getAttribute("aria-selected")).toBe("true");
  expect(panel("journey").hidden).toBe(false); expect(panel("social").hidden).toBe(true);
  expect(host.querySelectorAll('.main-menu-tabs [role="tab"]')).toHaveLength(5);
  act(() => tab("inventory").click()); expect(panel("inventory").hidden).toBe(false);
  expect(panel("inventory").textContent).toBe("Your inventory");
  expect(tab("chronicle")).toBeNull();
  expect(panel("chronicle")).toBeNull();
  act(() => tab("social").click());
  expect(panel("social").hidden).toBe(false); expect(panel("journey").hidden).toBe(true);
  act(() => tab("invites").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  expect(document.activeElement).toBe(tab("store")); expect(panel("store").hidden).toBe(false);
  expect(select).toHaveBeenLastCalledWith("store");
  act(() => tab("store").dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })));
  expect(panel("journey").hidden).toBe(false);
});

it("shows all profile tiles and nickname, icon utilities, unread count, and an edit overlay", () => {
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host); const settings = vi.fn();
  act(() => root.render(<MainMenuHeader unreadCount={3} onSettings={settings}
    profile={<MainMenuProfile onSettings={settings} badge={<PlayerProfileBadge profile={defaultPlayerProfile(true)} />} editor={<p>Editor content</p>} />} />));
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  expect(host.querySelector(".main-menu-brand strong")?.textContent).toBe("Mahjong");
  expect(host.querySelectorAll(".profile-tile-icon")).toHaveLength(3);
  expect(host.querySelector(".profile-nickname")?.textContent).toBeTruthy();
  expect(host.querySelector(".menu-unread-count")?.textContent).toBe("3");
  expect(host.querySelector("summary")?.getAttribute("aria-label")).toBe("Notifications: 3 unread");
  expect(host.querySelector('button[aria-label="Settings"]')).toBeNull();
  expect(host.querySelector('.account-menu [data-menu-glyph="menu"]')).not.toBeNull();
  act(() => [...host.querySelectorAll<HTMLButtonElement>(".account-menu button")].find(button => button.textContent === "Settings")!.click());
  expect(settings).toHaveBeenCalledOnce();
  expect(host.querySelector("dialog")).toBeNull();
  act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Edit player profile"]')!.click());
  expect(host.querySelector("dialog")?.hasAttribute("open")).toBe(true);
  expect(host.querySelector("dialog")?.textContent).toContain("Editor content");
  act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Close profile editor"]')!.click());
  expect(host.querySelector("dialog")).toBeNull();
});

it("opens an Invite Friends quest placeholder without live reward actions", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<MainMenuTabs journey="Journey" store="Store" />));
  cleanup = () => act(() => root.unmount());
  const tab = host.querySelector<HTMLButtonElement>("#menu-tab-invites")!;
  expect(tab.textContent).toBe("Invite Friends");
  act(() => tab.click());
  const panel = host.querySelector<HTMLElement>("#menu-panel-invites")!;
  expect(panel.hidden).toBe(false);
  expect(panel.textContent).toContain("earn rewards");
  expect(panel.textContent).toContain("Coming soon");
  expect(panel.querySelector("button, a, input")).toBeNull();
});

it("makes Match History the default tab and removes the promoted invites tab", () => {
 const host=document.createElement("div");const root=createRoot(host);
 act(()=>root.render(<MainMenuTabs history="Recent games" journey="Achievements" inventory="Cosmetics" store="Shop" />));
 cleanup=()=>act(()=>root.unmount());
 expect(host.querySelector('#menu-tab-history')?.getAttribute("aria-selected")).toBe("true");
 expect(host.querySelector<HTMLElement>('#menu-panel-history')?.hidden).toBe(false);
 expect(host.querySelector('#menu-tab-invites')).toBeNull();
 act(()=>host.querySelector<HTMLButtonElement>('#menu-tab-journey')!.click());
 expect(host.querySelector<HTMLElement>('#menu-panel-journey')?.hidden).toBe(false);
});

it("opens account options before profile customization and supports sign out", () => {
 const host=document.createElement("div");const root=createRoot(host);const settings=vi.fn(),signOut=vi.fn();
 act(()=>root.render(<MainMenuProfile badge={<span>Train</span>} editor="Profile editor" onSettings={settings} onSignOut={signOut} />));
 cleanup=()=>act(()=>root.unmount());
 const details=host.querySelector("details")!;
 expect(details.open).toBe(false);expect(host.querySelector("dialog")).toBeNull();
 act(()=>{details.open=true;});
 expect(host.textContent).toContain("Customize Profile");
 act(()=>host.querySelector<HTMLButtonElement>('[aria-label="Edit player profile"]')!.click());
 expect(details.open).toBe(false);expect(host.querySelector("dialog")?.textContent).toContain("Profile editor");
 act(()=>host.querySelector<HTMLButtonElement>('[aria-label="Close profile editor"]')!.click());
 const signout=[...host.querySelectorAll("button")].find(b=>b.textContent==="Sign Out")!;
 act(()=>signout.click());expect(signOut).toHaveBeenCalledOnce();
});

it("signals claimable rewards on Journey while another tab is active", () => {
 const host=document.createElement("div");const root=createRoot(host);
 act(()=>root.render(<MainMenuTabs history="History" journey="Journey" store="Store" claimableCount={2}/>));
 cleanup=()=>act(()=>root.unmount());
 expect(host.querySelector("#menu-tab-journey .claimable-count")?.textContent).toBe("2");
 expect(host.querySelector("#menu-tab-history")?.getAttribute("aria-selected")).toBe("true");
});
