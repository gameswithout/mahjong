import { beforeEach, expect, it, vi } from "vitest";
import { referralClient } from "./referrals";
beforeEach(()=>{localStorage.clear();history.replaceState(null,"","/");});
it("captures before registration and credits only using the authenticated claim endpoint",async()=>{
 const code="a".repeat(32),ticket="b".repeat(32);history.replaceState(null,"","/?ref="+code);
 const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ticket}))).mockResolvedValueOnce(new Response(JSON.stringify({outcome:"credited"}))).mockResolvedValueOnce(new Response(JSON.stringify({code,count:8,target:8,unlocked:true,tile_id:"friend-of-mahjong"})));
 const client=referralClient("https://service.test","ns",()=>"token",fetcher);await client.capture();expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();expect(location.search).toBe("");
 const result=await client.sync();expect(result.count).toBe(8);expect(fetcher.mock.calls[1][0]).toContain("/referrals/claim");expect(fetcher.mock.calls[1][1].headers.Authorization).toBe("Bearer token");expect(fetcher.mock.calls[1][1].body).toBe(JSON.stringify({ticket}));expect(localStorage.getItem("mahjong-pending-referral")).toBeNull();
});

it("renews an expired game session once before loading referral progress", async () => {
 let token="expired";
 const refresh=vi.fn(async()=>{token="renewed";return true;});
 const fetcher=vi.fn().mockResolvedValueOnce(new Response("{}",{status:401})).mockResolvedValueOnce(new Response(JSON.stringify({code:"a".repeat(32),count:0,target:8,unlocked:false,tile_id:"friend-of-mahjong"})));
 const client=referralClient("https://service.test","ns",()=>token,fetcher,refresh);
 expect((await client.sync()).count).toBe(0);expect(refresh).toHaveBeenCalledOnce();expect(fetcher.mock.calls[1][1].headers.Authorization).toBe("Bearer renewed");
});

it("claims the reward through the authenticated server endpoint without client eligibility fields", async () => {
 const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({count:8,unlocked:true,claimed:true,tile_id:"friend-of-mahjong"})));
 const client=referralClient("https://service.test","ns",()=>"caller-token",fetcher);
 expect((await client.claimReward()).claimed).toBe(true);
 expect(fetcher.mock.calls[0][0]).toBe("https://service.test/v1/namespaces/ns/referrals/reward");
 expect(fetcher.mock.calls[0][1].method).toBe("POST");
 expect(fetcher.mock.calls[0][1].headers.Authorization).toBe("Bearer caller-token");
 expect(fetcher.mock.calls[0][1].body).toBe("{}");
});
