import { MainMenuTabs } from "./MainMenu";
import { NotificationCenter } from "./NotificationCenter";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MatchHistorySummaryButton } from "./MatchHistoryTable";
import { GameModeMenu } from "./GameModeMenu";
import { JourneyScreen } from "./JourneyScreen";
import { PlayerProfileBadge, PlayerProfileEditor } from "./PlayerProfile";
import { defaultPlayerProfile } from "./player-profile";
import { claimSimulationReward, resetSimulation, simulateRotation } from "./progression-simulator";
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => resetSimulation());
it("simulates both modes, unlocks and equips tiles, and restores account presentation on exit", () => {
  const node = document.createElement("div"); document.body.append(node);
  const root = createRoot(node); const change = vi.fn(); const profile = defaultPlayerProfile(false);
  act(() => root.render(<><GameModeMenu onPlayRanked={vi.fn()} onPlayUnranked={vi.fn()} /><JourneyScreen view="journey" onClose={vi.fn()} /><JourneyScreen view="inventory" onClose={vi.fn()} /><MatchHistorySummaryButton onClick={vi.fn()}>0 Wins / 0 Games Played</MatchHistorySummaryButton><PlayerProfileBadge profile={profile} /><PlayerProfileEditor profile={profile} guest={false} onChange={change} /></>));
  const click = (label: string) => { const button = [...node.querySelectorAll("button")].find((button) => button.textContent === label || button.getAttribute("aria-label") === label)!; expect(button).toBeTruthy(); act(() => button.click()); };
  click("Simulate Casual Loss");
  expect(node.textContent).toContain("0 Wins / 1 Games Played · Simulation");
  expect(node.querySelector(".journey-score-legacy .journey-score-kpi strong")?.textContent).toBe("4");
  expect(node.querySelector(".journey-score-skill .journey-score-kpi strong")?.textContent).toBe("1,200");
  act(() => claimSimulationReward("prestige-1"));
  click("Equip Newcomer in slot 1");
  click("Save Profile");
  expect(node.querySelector(".player-profile-badge .achievement-tile-face")?.textContent).toBe("Newcomer");
  expect(change).not.toHaveBeenCalled();
  click("Simulate Ranked Win");
  expect(node.textContent).toContain("1 Wins / 2 Games Played · Simulation");
  expect([...node.querySelectorAll("tbody tr")].every((row) => parseFloat(row.querySelector(".history-tai")?.textContent ?? "") >= 1)).toBe(true);
  expect(node.textContent).toContain("First Ranked Victory");
  expect(node.querySelector(".journey-score-skill .journey-score-kpi strong")?.textContent).toBe("1,225");
  click("Simulate Ranked Loss");
  expect(node.querySelector(".journey-score-skill .journey-score-kpi strong")?.textContent).toBe("1,200");
  click("Exit and reset simulation");
  expect(node.textContent).toContain("0 Wins / 0 Games Played");
  expect(node.querySelector(".player-profile-badge .achievement-tile-face")).toBeNull();
  expect(node.querySelector(".journey-score-legacy .journey-score-kpi strong")?.textContent).toBe("—");
  act(() => root.unmount()); node.remove();
});

it("collects random sample Highlights, deduplicates rewards, and clears them on reset", () => {
  const node = document.createElement("div"); const root = createRoot(node);
  act(() => root.render(<><JourneyScreen onClose={vi.fn()} /><JourneyScreen view="inventory" onClose={vi.fn()} /></>));
  act(() => simulateRotation("Unranked", false, () => 0));
  expect(node.querySelector(".journey-score-highlights .journey-score-kpi strong")?.textContent).toBe("1");
  expect(node.querySelector("#journey-collection-panel-highlights")?.textContent).toContain("1 humans · 3 Bots");
  expect(node.querySelector('#journey-collection-panel-highlights button[aria-label="Claim Self Draw"]')).not.toBeNull();
  act(() => claimSimulationReward("highlight-self-draw"));
  act(() => simulateRotation("Ranked", true, () => 0));
  expect(node.querySelector(".journey-score-highlights .journey-score-kpi strong")?.textContent).toBe("1");
  expect(node.querySelector("#journey-collection-panel-highlights")?.textContent).toContain("2 sample moments · latest rotation 2 · Ranked · 4 humans · 0 Bots");
  expect([...node.querySelectorAll(".journey-cosmetic h3")].filter((item) => item.textContent === "Self Draw")).toHaveLength(1);
  act(() => simulateRotation("Ranked", false, () => 0.99));
  expect(node.querySelector(".journey-score-highlights .journey-score-kpi strong")?.textContent).toBe("1");
  act(() => simulateRotation("Ranked", true, vi.fn().mockReturnValueOnce(0).mockReturnValueOnce(0.99)));
  expect(node.querySelector(".journey-score-highlights .journey-score-kpi strong")?.textContent).toBe("2");
  act(() => resetSimulation());
  expect(node.querySelector(".journey-score-highlights .journey-score-kpi strong")?.textContent).toBe("—");
  act(() => root.unmount());
});

it("opens a Highlight's source match even outside the ten latest games", () => {
  const node = document.createElement("div"); document.body.append(node); const root = createRoot(node);
  act(() => root.render(<JourneyScreen onClose={vi.fn()} />));
  act(() => simulateRotation("Unranked", true, () => 0));
  for (let i = 0; i < 11; i++) act(() => simulateRotation("Ranked", false, () => 0.99));
  expect(node.querySelectorAll("tbody tr")).toHaveLength(0);
  expect([...node.querySelectorAll("tbody button")].map((button) => button.textContent)).not.toContain("sample-match-1");
  const source = [...node.querySelectorAll("button")].find((button) => button.textContent === "View match · rotation 1")!;
  expect(source).toBeTruthy(); act(() => source.click());
  const detail = node.querySelector("#journey-match-detail");
  expect(detail?.textContent).toContain("sample-match-1");
  expect(detail?.textContent).toContain("Self Draw");
  expect(detail?.textContent).toContain("Casual · Win");
  expect(document.activeElement).toBe(detail);
  act(() => root.unmount()); node.remove();
});


it("shows simulated claim notifications and per-category badges, then claims without a server mutation", async () => {
 const host=document.createElement("div"); document.body.append(host); const root=createRoot(host); const serverClaim=vi.fn();
 act(()=>root.render(<><NotificationCenter userId="sim-user" invitations={[]} notices={[]} names={{}} busy={false} inParty={false} onAccept={vi.fn()} onDecline={vi.fn()} /><MainMenuTabs history="History" journey={<JourneyScreen onClose={vi.fn()} onClaimReward={serverClaim}/>} store="Store" claimableCount={1}/></>));
 act(()=>simulateRotation("Ranked",true,()=>0));
 expect(host.querySelector("#menu-tab-journey .claimable-count")?.textContent).toBe("3");
 for (const category of ["legacy","skill","highlights"]) expect(host.querySelector(`.journey-score-${category} .claimable-count`)?.textContent).toBe("1");
 expect(host.querySelector(".menu-notifications summary")?.getAttribute("aria-label")).toBe("Notifications: 3 unread");
 expect(host.querySelectorAll(".notification-list li")).toHaveLength(3);
 const viewJourney=host.querySelector<HTMLButtonElement>(".notification-actions button")!;
 act(()=>viewJourney.click());
 expect(host.querySelector("#menu-tab-journey")?.getAttribute("aria-selected")).toBe("true");
 const rows=host.querySelectorAll(".journey-achievement-card");
 for(const name of ["Newcomer","First Ranked Victory","Self Draw"]) {
  const row=[...rows].find(row=>row.querySelector("h4")?.textContent===name)!;
  expect(row.querySelector('.achievement-reward-preview [role="img"]')).not.toBeNull();
  await act(async()=>row.querySelector<HTMLButtonElement>(".achievement-claim")!.click());
 }
 expect(host.querySelector("#menu-tab-journey .claimable-count")).toBeNull();
 expect(host.querySelectorAll(".journey-score-card .claimable-count")).toHaveLength(0);
 expect(host.querySelectorAll(".notification-list li")).toHaveLength(0);
 expect(serverClaim).not.toHaveBeenCalled();
 act(()=>resetSimulation());
 expect(host.querySelector("#menu-tab-journey .claimable-count")?.textContent).toBe("1");
 act(()=>root.unmount());host.remove();
});

it("shows compact Highlight metadata and opens the latest source hand directly", () => {
 const host=document.createElement("div"); document.body.append(host); const root=createRoot(host);
 act(()=>root.render(<JourneyScreen onClose={vi.fn()}/>));
 act(()=>simulateRotation("Unranked",true,()=>0));
 const row=[...host.querySelectorAll(".journey-highlight-row")].find(row=>row.querySelector("h4")?.textContent==="Self Draw")!;
 expect(row.querySelector(".highlight-metadata")?.textContent).toContain("1 moment");
 expect(row.querySelector(".highlight-metadata")?.textContent).toContain("Latest: Casual · Rotation 1");
 act(()=>row.querySelector<HTMLButtonElement>(".highlight-view-match")!.click());
 expect(host.querySelector("#journey-match-detail")?.textContent).toContain("sample-match-1");
 act(()=>root.unmount());host.remove();
});

it("returns from sample history to the signed-in account's saved matches", () => {
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host); const retry = vi.fn();
  const matches = [{ matchId: "account-match", completedAt: "2026-12-20T12:00:00Z", mode: "Casual", result: "Loss" as const, winKind: "", winningTileId: "", rawTai: 3, xpAwarded: 100 }];
  act(() => root.render(<JourneyScreen view="history" matches={matches} onRetryHistory={retry} onClose={vi.fn()} />));
  act(() => simulateRotation("Unranked", true, () => 0));
  expect(host.textContent).toContain("Simulation Preview · sample data");
  expect(host.querySelector(".history-result")?.textContent).toBe("Win");
  const exit = [...host.querySelectorAll("button")].find(button => button.textContent === "Return to Account")!;
  act(() => exit.click());
  expect(host.textContent).not.toContain("Simulation Preview");
  expect(host.querySelector(".history-result")?.textContent).toBe("Loss");
  expect(host.querySelector("time")?.getAttribute("datetime")).toBe(matches[0].completedAt);
  expect(retry).toHaveBeenCalledOnce();
  act(() => root.unmount()); host.remove();
});
