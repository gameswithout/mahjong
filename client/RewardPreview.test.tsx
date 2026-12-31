import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { RewardPreview } from "./RewardPreview";
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("uses a locked preview, clickable collectible, and full-color owned preview without status captions", () => {
 const host=document.createElement("div"); const root=createRoot(host); const claim=vi.fn();
 const render=(unlocked:boolean,claimed:boolean,busy=false)=>root.render(<RewardPreview id="friend-of-mahjong" name="Friend of Mahjong" unlocked={unlocked} claimed={claimed} busy={busy} onClaim={claim}/>);
 act(()=>render(false,false));
 expect(host.querySelector(".is-locked .reward-lock-icon")).not.toBeNull();
 expect(host.querySelector("button")).toBeNull();
 expect(host.textContent).not.toMatch(/Locked|Claimed|Ready to Claim/);
 act(()=>render(true,false));
 const tile=host.querySelector("button")!;
 expect(tile.getAttribute("aria-label")).toBe("Claim Friend of Mahjong");
 expect(tile.textContent).not.toContain("Claim");
 act(()=>tile.click());expect(claim).toHaveBeenCalledOnce();
 act(()=>render(true,false,true));
 expect(host.querySelector("button")!.disabled).toBe(true);
 act(()=>host.querySelector("button")!.click());expect(claim).toHaveBeenCalledOnce();
 act(()=>render(true,true));
 expect(host.querySelector(".is-claimed")?.getAttribute("aria-label")).toContain("Claimed");
 expect(host.querySelector("button, .reward-state-icon")).toBeNull();
 act(()=>root.unmount());
});
