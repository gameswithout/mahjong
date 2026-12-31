import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { InviteFriends } from "./InviteFriends";
const data = { code: "a".repeat(32), count: 7, target: 8, unlocked: false, tile_id: "friend-of-mahjong" };
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it("shows an eight-account goal and keeps the tile locked before the server award", () => {
 const html=renderToStaticMarkup(<InviteFriends state={{status:"ready",data}} guest={false} onRetry={vi.fn()} onEquip={vi.fn()}/>);
 expect(html).toContain("7 / 8");expect(html).toContain("Locked");expect(html).not.toContain("Equip Tile");expect(html).toContain('max="8"');
});
it("copies the personal link and exposes equip only for a server-awarded tile", async () => {
 const writeText=vi.fn().mockResolvedValue(undefined);Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
 const node=document.createElement("div");const root=createRoot(node);const equip=vi.fn();
 act(()=>root.render(<InviteFriends state={{status:"ready",data:{...data,count:8,unlocked:true,claimed:true}}} guest={false} onRetry={vi.fn()} onEquip={equip}/>));
 const click=(label:string)=>[...node.querySelectorAll("button")].find(n=>n.textContent===label)!.click();
 await act(async()=>click("Copy Link"));expect(writeText).toHaveBeenCalledWith(expect.stringContaining("?ref="+data.code));expect(node.textContent).toContain("Link copied");
 act(()=>click("Equip Tile"));expect(equip).toHaveBeenCalledOnce();act(()=>root.unmount());
});
it("does not show a personal referral URL or invent a zero count while unavailable",()=>{const html=renderToStaticMarkup(<InviteFriends state={{status:"error",message:"Unavailable"}} guest={false} onRetry={vi.fn()}/>);expect(html).toContain("— / 8");expect(html).not.toContain("?ref=");});

it("groups share and help together and refreshes from the reward card", () => {
 const host = document.createElement("div"); const root = createRoot(host); const retry = vi.fn();
 act(() => root.render(<InviteFriends state={{status:"ready",data}} guest={false} onRetry={retry} />));
 const actions = host.querySelector(".friend-invite-share")!;
 expect(actions.textContent).toContain("Share Invite");
 expect(actions.querySelector("summary")?.textContent).toBe("How It Works");
 expect(actions.textContent).not.toContain("Refresh Progress");
 const refresh = host.querySelector<HTMLButtonElement>('.friend-invite-reward button[aria-label="Refresh Progress"]')!;
 expect(refresh.querySelector("svg")).not.toBeNull();
 act(() => refresh.click()); expect(retry).toHaveBeenCalledOnce();
 act(() => root.unmount());
});

it("offers an earned reward for claim without exposing equip before claim", async () => {
 const host=document.createElement("div"); const root=createRoot(host); const claim=vi.fn().mockResolvedValue(undefined);
 act(()=>root.render(<InviteFriends state={{status:"ready",data:{...data,count:8,unlocked:true}}} guest={false} onRetry={vi.fn()} onClaim={claim} onEquip={vi.fn()}/>));
 expect(host.querySelector('button[aria-label="Claim Friend of Mahjong"]')).not.toBeNull(); expect(host.textContent).not.toContain("Equip Tile");
 await act(async()=>host.querySelector<HTMLButtonElement>('button[aria-label="Claim Friend of Mahjong"]')!.click());
 expect(claim).toHaveBeenCalledOnce(); act(()=>root.unmount());
});
