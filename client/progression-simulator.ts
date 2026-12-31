import type { JourneyAchievement } from "./journey-model";
import type { MatchHistoryEntry } from "./match-history";
import { useSyncExternalStore } from "react";
import type { PlayerJourney } from "../protocol/envelope";

const titles = ["Newcomer", "Table Regular", "Familiar Face", "Mahjong Veteran", "Table Elder", "Mahjong Luminary", "Living Legend"];
export const previewPrestige = [1, 10, 50, 100, 500, 1000, 5000].map((games, i) => ({ games, title: titles[i], chapter: titles[i] }));
// Provisional examples for click-through testing, not approved eligibility rules.
export const SIMULATED_HIGHLIGHTS = [
  { id: "self-draw", name: "Self Draw", description: "A sample Self Draw victory during the rotation." },
  { id: "exceptional-tai", name: "Exceptional Tai", description: "A sample high-Tai hand. The qualifying threshold is not finalized." },
  { id: "personal-best", name: "Personal Tai Best", description: "A sample new personal Tai record." },
  { id: "rare-hand", name: "Rare Winning Hand", description: "A sample rare hand. Patterns and rarity are not finalized." },
  { id: "taiwanese-pattern", name: "Special Taiwanese Pattern", description: "A sample unusual Taiwanese pattern. The pattern catalog is not finalized." },
] as const;
export type SimulatedHighlight = { id: string; matchId: string; rotation: number; mode: "Unranked" | "Ranked"; humanSeats: number; botSeats: number };
export type Simulation = { sessionId: number; claimedRewards: string[]; rotations: number; xp: number; rankedWins: number; rankedLosses: number; elo: number; equipment: Record<number, string>; highlights: SimulatedHighlight[]; matches: MatchHistoryEntry[] };
let snapshot: Simulation | undefined;
let sessionId = 0;
const listeners = new Set<() => void>();
function emit() { listeners.forEach((listener) => listener()); }
export function simulateRotation(mode: "Unranked" | "Ranked", win: boolean, random: () => number = Math.random) {
  const previous = snapshot ?? { sessionId: ++sessionId, claimedRewards: [], rotations: 0, xp: 0, rankedWins: 0, rankedLosses: 0, elo: 1200, equipment: {}, highlights: [], matches: [] };
  const matchId = `sample-match-${previous.rotations + 1}`;
  const event: SimulatedHighlight[] = random() < 0.6 ? [{
    id: SIMULATED_HIGHLIGHTS[Math.min(SIMULATED_HIGHLIGHTS.length - 1, Math.max(0, Math.floor(random() * SIMULATED_HIGHLIGHTS.length)))].id,
    matchId, rotation: previous.rotations + 1, mode, humanSeats: mode === "Ranked" ? 4 : 1, botSeats: mode === "Ranked" ? 0 : 3,
  }] : [];
  const taiRoll = random();
  const rawTai = Math.max(event.some((item) => item.id === "exceptional-tai") ? 12 : 1, Math.min(16, 1 + Math.floor((Number.isFinite(taiRoll) ? taiRoll : 0) * 16)));
  snapshot = { ...previous, matches: [...previous.matches, { matchId, completedAt: new Date(Date.now() + previous.rotations).toISOString(), mode, result: win ? "Win" : "Loss", winKind: "", winningTileId: "", rawTai, xpAwarded: 100 }], highlights: [...previous.highlights, ...event], rotations: previous.rotations + 1, xp: previous.xp + 100,
    rankedWins: previous.rankedWins + Number(mode === "Ranked" && win), rankedLosses: previous.rankedLosses + Number(mode === "Ranked" && !win),
    elo: previous.elo + (mode === "Ranked" ? win ? 25 : -25 : 0) };
  emit();
}
export function resetSimulation() { snapshot = undefined; emit(); }
export function equipSimulationTile(slot: number, id: string) {
  if (!snapshot || !simulationTiles(snapshot).some((tile) => tile.id === id)) return;
  snapshot = { ...snapshot, equipment: { ...snapshot.equipment, [slot]: id } }; emit();
}
export function clearSimulationSlot(slot: number) {
  if (!snapshot) return;
  const equipment = { ...snapshot.equipment }; delete equipment[slot];
  snapshot = { ...snapshot, equipment }; emit();
}
export function useProgressionSimulation() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => snapshot, () => undefined);
}
export function simulationJourney(state: Simulation): PlayerJourney {
  return { completed_hands: state.rotations * 4, completed_rotations: state.rotations, rotation_prestige: previewPrestige.map((step) => ({ ...step, title: `${step.games} Full Rotations` })), prestige: previewPrestige, anniversaries: [] };
}
export function simulationAchievements(state: Simulation): JourneyAchievement[] {
  const reward = (item: JourneyAchievement): JourneyAchievement => ({ ...item,
    reward: "Simulation profile tile", rewardTileId: `preview-achievement:${item.name}`,
    rewardDelivered: state.claimedRewards.includes(item.id),
  });
  return [
    ...previewPrestige.map(step => reward({ id: `prestige-${step.games}`, collection: "legacy", category: "Completed Hands", name: step.title, description: `Complete ${step.games} hands.`, status: "approved", unlocked: state.rotations * 4 >= step.games, current: state.rotations * 4, target: step.games })),
    reward({ id: "preview-first-ranked-victory", collection: "skill", category: "Ranked", name: "First Ranked Victory", description: "Win one simulated Ranked rotation.", status: "approved", unlocked: state.rankedWins > 0, current: state.rankedWins, target: 1 }),
    ...SIMULATED_HIGHLIGHTS.map(definition => {
      const events = state.highlights.filter(event => event.id === definition.id);
      const latest = events.at(-1);
      return reward({ id: `highlight-${definition.id}`, collection: "highlights", category: "Highlights", name: definition.name, description: definition.description, status: "approved", unlocked: events.length > 0,
        provenance: latest ? { mode: latest.mode, humanSeats: latest.humanSeats, botSeats: latest.botSeats, sourceMatchId: latest.matchId } : undefined });
    }),
  ];
}
export function simulationClaimable(state: Simulation) {
  return simulationAchievements(state).filter(item => item.unlocked && !item.rewardDelivered);
}
export function claimSimulationReward(id: string) {
  if (!snapshot || !simulationClaimable(snapshot).some(item => item.id === id)) return;
  snapshot = { ...snapshot, claimedRewards: [...snapshot.claimedRewards, id] };
  emit();
}
export function simulationTiles(state: Simulation) {
  return simulationAchievements(state).filter(item => item.unlocked && item.rewardDelivered).map(item => ({ id: item.rewardTileId!, label: item.name }));
}
export function simulationTileLabel(id: string) { return id.startsWith("preview-achievement:") ? id.slice(20) : undefined; }
