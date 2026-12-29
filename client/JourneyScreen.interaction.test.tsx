import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { MainMenuTabs } from "./MainMenu";
import { JourneyScreen } from "./JourneyScreen";
import { journeyFixture } from "./fixtures/journey";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let cleanup = () => {};
afterEach(() => cleanup());
function mount(includeChronicle = false) {
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host); const fixture = journeyFixture(12);
  act(() => root.render(<><MainMenuTabs
    journey={<JourneyScreen embedded {...fixture} onClose={() => undefined} />}
    inventory={<JourneyScreen embedded view="inventory" {...fixture} onClose={() => undefined} />}
    chronicle={<JourneyScreen embedded view="chronicle" {...fixture} onClose={() => undefined} />}
    social="Social" store="Store" />{includeChronicle && <div id="retained-chronicle"><JourneyScreen embedded view="chronicle" {...fixture} onClose={() => undefined} /></div>}</>));
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  const click = (text: string) => { const button = [...host.querySelectorAll("button")].find((item) => item.textContent === text)!; expect(button).toBeTruthy(); act(() => button.click()); };
  return { host, click, fixture };
}
it("switches collections and never renders proposed achievements as unlocked", () => {
  const { host, click } = mount(); click("Skill");
  const panel = host.querySelector<HTMLElement>("#journey-collection-panel-skill")!;
  expect(panel.hidden).toBe(false);
  expect(host.querySelector<HTMLElement>("#journey-collection-panel-legacy")!.hidden).toBe(true);
  expect(panel.querySelectorAll('[data-definition-status="proposed"]')).toHaveLength(7);
  expect(panel.querySelector(".is-earned")).toBeNull();
  click("Highlights");
  expect(host.querySelector("#journey-collection-panel-highlights")!.textContent).toContain("No verified Highlight records");
});
it("shows only owned cosmetics in a private preview without changing equipment", () => {
  const { host, click, fixture } = mount(true);
  const equipment = [...fixture.profile.tileSlotIds];
  click("Inventory");
  expect(host.querySelector("#menu-panel-inventory")?.textContent).toContain("OG Founder profile tile");
  expect(host.querySelector("#menu-panel-inventory")?.textContent).not.toContain("Showcase in preview");
  click("Showcase in preview");
  click("Inventory");
  expect(host.querySelector("#retained-chronicle")?.textContent).toContain("Remove from preview");
  click("Preview showcase");
  const dialog = host.querySelector("dialog")!;
  expect(dialog.hasAttribute("open")).toBe(true);
  expect(dialog.textContent).toContain("OG Founder profile tile");
  expect(dialog.textContent).toContain("not published");
  expect(dialog.textContent).not.toContain("Jade balance");
  expect(fixture.profile.tileSlotIds).toEqual(equipment);
  click("Close preview"); expect(host.querySelector("dialog")).toBeNull();
  click("Remove from preview"); click("Preview showcase");
  expect(host.querySelectorAll("dialog .journey-showcase-slots li")).toHaveLength(3);
  expect(host.querySelector("dialog")?.textContent).toContain("Empty slot 1");
  expect(host.querySelector("dialog")?.textContent).not.toContain("OG Founder profile tile");
});
it("viewing an older earned chapter never downgrades the player's public preview", () => {
  const { host, click } = mount(true);
  act(() => host.querySelector<HTMLButtonElement>(".journey-chapters button")!.click());
  expect(host.querySelector(".journey-chronicle-copy h3")?.textContent).toBe("First Seat");
  expect(host.querySelector(".journey-score-legacy .journey-score-highlight")?.textContent).toBe("Table Regular");
  click("Preview public profile");
  expect(host.querySelector('dialog [role="img"]')?.getAttribute("aria-label")).toBe("Living Chronicle: Familiar Table");
});

it("routes dimension actions to their collections and omits XP-based Legacy levels", () => {
  const { host, click } = mount();
  expect(host.querySelector(".journey-scoreboard")?.textContent).not.toContain("XP");
  expect(host.querySelector(".journey-score-prestige")).toBeNull();
  click("Explore Highlight achievements");
  expect(host.querySelector<HTMLElement>("#journey-collection-panel-highlights")!.hidden).toBe(false);
  expect(host.querySelector(".journey-score-highlights .journey-score-kpi strong")?.textContent).toBe("—");
  click("Next: First Ranked Victory");
  expect(host.querySelector<HTMLElement>("#journey-collection-panel-skill")!.hidden).toBe(false);
  click("Next: Familiar Face · 38 hands to go");
  expect(host.querySelector<HTMLElement>("#journey-collection-panel-legacy")!.hidden).toBe(false);
});

it("filters completed and incomplete achievements without changing saved progress", () => {
  const { host, click, fixture } = mount();
  const panel = () => host.querySelector("#journey-collection-panel-legacy")!;
  const initial = panel().querySelectorAll(".journey-achievement-card").length;
  click("Completed");
  expect(panel().querySelectorAll(".journey-achievement-card").length).toBeGreaterThan(0);
  expect(panel().querySelectorAll(".journey-achievement-card:not(.is-earned)")).toHaveLength(0);
  click("Not completed");
  expect(panel().querySelector(".is-earned")).toBeNull();
  expect(panel().textContent).toContain("Familiar Face");
  click("All");
  expect(panel().querySelectorAll(".journey-achievement-card")).toHaveLength(initial);
  expect(fixture.journey.completed_hands).toBe(12);
  expect(fixture.journey.completed_rotations).toBe(3);
  expect(panel().querySelectorAll(".journey-scroll-controls button")).toHaveLength(2);
  click("Completed"); click("Skill");
  expect(host.querySelector("#journey-collection-panel-skill")?.textContent).toContain("No completed Skill achievements yet.");
});
