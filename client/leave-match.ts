import type { PartyClient } from "./party";

// Explicit departure also leaves the social party. Requeue/result navigation
// continues using the match-only release path so a party can keep playing.
export async function leaveMatchAndParty(
  partyClient: Pick<PartyClient, "current" | "leave"> | null,
  leaveMatch: () => Promise<boolean>,
): Promise<boolean> {
  if (partyClient) {
    const party = await partyClient.current();
    if (party) await partyClient.leave(party.partyId);
  }
  return leaveMatch();
}
