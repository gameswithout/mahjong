import { ProfileTile } from "./PlayerProfile";

export function LockIcon() {
  return <svg className="reward-lock-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>;
}

/** Claimable rewards are the action; no separate status caption or button. */
export function RewardPreview({ id, name, unlocked, claimed, busy = false, onClaim }: {
  id: string; name: string; unlocked: boolean; claimed: boolean; busy?: boolean; onClaim?: () => void;
}) {
  const claimable = unlocked && !claimed;
  const className = `reward-preview ${!unlocked ? "is-locked" : claimed ? "is-claimed" : "is-claimable"}${busy ? " is-claiming" : ""}`;
  const art = <><span className="reward-artwork" aria-hidden="true"><ProfileTile id={id} /></span>{!unlocked && <span className="reward-state-icon"><LockIcon /></span>}{claimable && <span className="reward-state-icon"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v11m-4-4 4 4 4-4M5 16v5h14v-5" /></svg></span>}</>;
  return claimable ? <button type="button" className={`${className} achievement-claim`} aria-label={`${busy ? "Claiming" : "Claim"} ${name}`} title={busy ? "Claiming reward…" : `Claim ${name}`} aria-busy={busy} disabled={busy || !onClaim} onClick={onClaim}>{art}</button> : <span className={className} role="img" aria-label={`${name} · ${claimed ? "Claimed" : "Locked"}`} title={claimed ? `${name} · Claimed` : `${name} · Locked`}>{art}</span>;
}
