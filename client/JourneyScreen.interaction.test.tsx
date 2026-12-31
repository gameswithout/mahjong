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
  const click = (text: string) => { const button = [...host.querySelectorAll("button")].find((item) => item.textContent === text || item.getAttribute("aria-label") === text)!; expect(button).toBeTruthy(); act(() => button.click()); };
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
  expect(host.querySelector(".journey-score-legacy .journey-score-highlight")?.textContent).toContain("Table Regular");
  click("Preview public profile");
  expect(host.querySelector('dialog [role="img"]')?.getAttribute("aria-label")).toBe("Living Chronicle: Familiar Table");
});

it("routes dimension actions to their collections and omits XP-based Legacy levels", () => {
  const { host, click } = mount();
  expect(host.querySelector(".journey-scoreboard")?.textContent).not.toContain("XP");
  expect(host.querySelector(".journey-score-prestige")).toBeNull();
  click("Highlights");
  expect(host.querySelector<HTMLElement>("#journey-collection-panel-highlights")!.hidden).toBe(false);
  expect(host.querySelector(".journey-score-highlights .journey-score-kpi strong")?.textContent).toBe("—");
  click("Skill");
  expect(host.querySelector<HTMLElement>("#journey-collection-panel-skill")!.hidden).toBe(false);
  click("Legacy");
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
  expect(panel().querySelectorAll(".embedded-scroll-controls button")).toHaveLength(0); // jsdom has no overflowing layout; measured overflow is covered by EmbeddedScroll.test.
  click("Completed"); click("Skill");
  expect(host.querySelector("#journey-collection-panel-skill")?.textContent).toContain("No completed Skill achievements yet.");
});

it("labels milestone roles and opens terminology help without expanding the toolbar", () => {
 const { host } = mount();
 const cards = host.querySelectorAll(".journey-score-card");
 for (const card of cards) {
   expect(card.querySelector(".journey-score-description")).not.toBeNull();
   expect(card.textContent).toContain("Latest Achievement");
   expect(card.textContent).toContain("Next Achievement");
 }
 const tip = host.querySelector<HTMLDetailsElement>(".journey-terms.help-tip")!;
 expect(tip.querySelector("summary")?.getAttribute("aria-label")).toBe("Hands & Rotations");
 const parent = tip.parentElement;
 act(() => { tip.open = true; tip.dispatchEvent(new Event("toggle")); });
 expect(tip.querySelector(".ui-popover")?.textContent).toContain("A hand is one deal");
 expect(tip.parentElement).toBe(parent);
 act(() => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
 expect(tip.open).toBe(false);
});

it("uses the three overview boxes as the only collection tabs with keyboard navigation", () => {
 const { host } = mount();
 const combined = host.querySelector(".journey-achievements-combined")!;
 expect(combined.querySelectorAll('[role="tab"]')).toHaveLength(3);
 expect(combined.querySelector(".journey-collection-tabs")).toBeNull();
 expect(host.querySelector("#journey-collections-title")).toBeNull();
 const legacy = host.querySelector<HTMLButtonElement>("#journey-collection-legacy")!;
 const highlights = host.querySelector<HTMLButtonElement>("#journey-collection-highlights")!;
 act(() => legacy.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight",bubbles:true})));
 expect(highlights.getAttribute("aria-selected")).toBe("true");
 expect(document.activeElement).toBe(highlights);
 expect(host.querySelector<HTMLElement>("#journey-collection-panel-highlights")!.hidden).toBe(false);
 expect(host.querySelector<HTMLElement>("#journey-collection-panel-legacy")!.hidden).toBe(true);
 act(() => highlights.dispatchEvent(new KeyboardEvent("keydown", {key:"End",bubbles:true})));
 expect(host.querySelector("#journey-collection-skill")?.getAttribute("aria-selected")).toBe("true");
});

it("previews an earned tile, counts it as claimable, and removes the count after server confirmation", async () => {
 const host=document.createElement("div"); document.body.append(host); const root=createRoot(host);
 const claim=async()=>{ render(true); };
 const render=(claimed:boolean)=>root.render(<JourneyScreen embedded {...journeyFixture(3)} referral={{count:8,unlocked:true,claimed}} onClaimReward={claim} onClose={()=>undefined}/>);
 act(()=>render(false));
 expect(host.querySelector(".journey-score-legacy .claimable-count")?.textContent).toBe("1");
 expect(host.querySelector('.achievement-reward-preview [role="img"]')?.getAttribute("aria-label")).toBe("Friend of Mahjong tile");
 const row=host.querySelector(".achievement-reward-preview")!.closest("article")!;
 const actions=row.querySelector(".achievement-row-actions")!;
 const tip=actions.querySelector<HTMLDetailsElement>("details")!;
 act(()=>{tip.open=true;tip.dispatchEvent(new Event("toggle"));});
 expect(row.querySelector(".achievement-row-actions")).toBe(actions);
 await act(async()=>row.querySelector<HTMLButtonElement>(".achievement-claim")!.click());
 expect(host.querySelector(".journey-score-legacy .claimable-count")).toBeNull();
 expect(host.querySelector(".achievement-reward-preview > [role=img]")?.getAttribute("aria-label")).toContain("Claimed");
 act(()=>root.unmount());host.remove();
});
