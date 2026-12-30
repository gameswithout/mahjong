import { describe, expect, it, vi } from "vitest";

import { getMatchHistory } from "./match-history";

describe("getMatchHistory", () => {
  it("bypasses browser caches when hydrating a returning player", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ matches: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await getMatchHistory("player-token", {
      url: "https://match.example.test/mahjong",
      namespace: "mahjong-test",
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://match.example.test/mahjong/v1/namespaces/mahjong-test/match-history?limit=30",
      expect.objectContaining({ cache: "no-store" }),
    );
  });
});

it("reads saved roster names and rejects malformed participants", async () => {
 const fetchImpl=vi.fn(async()=>new Response(JSON.stringify({matches:[{match_id:"m",result:"Win",players:[{user_id:"alice",display_name:"Alice",is_bot:false},{userId:"bot:1",displayName:"Bot"},null,{}]}]}),{status:200}));
 const history=await getMatchHistory("token",{url:"https://example.test",namespace:"ns",fetchImpl});
 expect(history[0].players).toEqual([{userId:"alice",displayName:"Alice",isBot:false},{userId:"bot:1",displayName:"Bot",isBot:true}]);
});
