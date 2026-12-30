import { expect, it, vi } from "vitest";
import { leaveMatchAndParty } from "./leave-match";
import type { Party } from "./party";
it("leaves the authoritative party before releasing the match", async () => {
 const calls: string[] = [];
 const client = { current: async () => ({partyId:"party"} as Party), leave: async (id: string) => {calls.push(id);} };
 expect(await leaveMatchAndParty(client, async () => {calls.push("match"); return true;})).toBe(true);
 expect(calls).toEqual(["party","match"]);
});
it("keeps departure retryable if party release fails", async () => {
 const release = vi.fn();
 await expect(leaveMatchAndParty({current:async()=>({partyId:"party"} as Party),leave:async()=>{throw new Error("network");}},release)).rejects.toThrow("network");
 expect(release).not.toHaveBeenCalled();
});
it("releases solo and practice matches without a party mutation", async () => {
 const release = vi.fn(async()=>true);
 await leaveMatchAndParty(null,release);
 await leaveMatchAndParty({current:async()=>null,leave:vi.fn()},release);
 expect(release).toHaveBeenCalledTimes(2);
});
