import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { InviteFriends } from "./InviteFriends";
const data = { code: "a".repeat(32), count: 7, target: 8, unlocked: false, tile_id: "friend-of-mahjong" };
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it("shows an eight-account goal and keeps the tile locked before the server award", () => {
 const html=renderToStaticMarkup(<InviteFriends state={{status:"ready",data}} guest={false} onRetry={vi.fn()} onEquip={vi.fn()}/>);
 expect(html).toContain("7 / 8");expect(html).toContain("Reward locked");expect(html).not.toContain("Equip tile");expect(html).toContain('max="8"');
});
it("copies the personal link and exposes equip only for a server-awarded tile", async () => {
 const writeText=vi.fn().mockResolvedValue(undefined);Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
 const node=document.createElement("div");const root=createRoot(node);const equip=vi.fn();
 act(()=>root.render(<InviteFriends state={{status:"ready",data:{...data,count:8,unlocked:true}}} guest={false} onRetry={vi.fn()} onEquip={equip}/>));
 const click=(label:string)=>[...node.querySelectorAll("button")].find(n=>n.textContent===label)!.click();
 await act(async()=>click("Copy link"));expect(writeText).toHaveBeenCalledWith(expect.stringContaining("?ref="+data.code));expect(node.textContent).toContain("Link copied");
 act(()=>click("Equip tile"));expect(equip).toHaveBeenCalledOnce();act(()=>root.unmount());
});
it("does not show a personal referral URL or invent a zero count while unavailable",()=>{const html=renderToStaticMarkup(<InviteFriends state={{status:"error",message:"Unavailable"}} guest={false} onRetry={vi.fn()}/>);expect(html).toContain("— / 8");expect(html).not.toContain("?ref=");});
