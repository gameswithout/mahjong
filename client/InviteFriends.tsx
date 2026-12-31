import { HelpTip } from "./HelpTip";
import { useState, type ReactNode } from "react";
import { referralURL, type ReferralState } from "./referrals";
import { ProfileTile } from "./PlayerProfile";
import { translateSource as tr } from "./i18n";

export function InviteFriends({ state, guest, signIn, onRetry, onEquip, onClaim }: { state: ReferralState; guest: boolean; signIn?: ReactNode; onRetry: () => void; onEquip?: () => void; onClaim?: () => Promise<void> }) {
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState("");
  const [notice, setNotice] = useState("");
  const data = state.status === "ready" ? state.data : undefined;
  const link = data ? referralURL(data.code) : "";
  const help = <HelpTip className="invite-rules" label={tr("How It Works")}><p>{tr("New friends must verify their email within 30 days. Each account counts once; existing accounts and self-invites do not count. You’re automatically added as friends. No gameplay required.")}</p></HelpTip>;
  return <section className="friend-invites" aria-labelledby="invite-friends-title">
    <h2 id="invite-friends-title">{tr("Invite Friends")}</h2><p className="invite-goal">{tr("Invite 8 friends. Earn a profile tile.")}</p>
    <div className="friend-invites-layout"><div>
      {guest ? <>{signIn || <p>{tr("Sign in with email to get your invite link.")}</p>}</> : state.status === "loading" ? <p role="status">{tr("Loading your invite link…")}</p> : state.status === "error" ? <div role="alert"><p>{state.message}</p><button type="button" className="secondary-action" onClick={onRetry}>{tr("Retry")}</button></div> : <>
        <label htmlFor="friend-invite-link">{tr("Your Invite Link")}</label>
        <div className="friend-invite-link"><input type="text" id="friend-invite-link" readOnly value={link} onFocus={(event) => event.target.select()} /><button type="button" className="secondary-action" onClick={async () => { try { await navigator.clipboard.writeText(link); setNotice("Link copied"); } catch { setNotice("Select and copy your invite link above."); } }}>{tr("Copy Link")}</button></div>
        <div className="friend-invite-share"><button type="button" className="secondary-action" onClick={async () => {
          if (!navigator.share) { try { await navigator.clipboard.writeText(link); setNotice("Link copied"); } catch { setNotice("Select and copy your invite link above."); } return; }
          try { await navigator.share({ title: "Mahjong Online", text: "Join me at the Mahjong table.", url: link }); } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setNotice("Sharing is unavailable. Copy your link instead."); }
        }}>{tr("Share Invite")}</button>{help}</div>
        <p className="friend-invite-notice" role="status">{tr(notice)}</p>
        {data && data.friendships_pending !== undefined && data.friendships_pending !== 0 && <p className="friend-invite-rules" role="status">{tr("A friend connection is pending. Refresh progress to retry; your referral credit is saved.")}</p>}
      </>}

      {(guest || state.status !== "ready") && <div className="friend-invite-share">{help}</div>}
    </div><aside className="friend-invite-reward"><button type="button" className="invite-refresh secondary-action" aria-label={tr("Refresh Progress")} title={tr("Refresh Progress")} disabled={guest || state.status === "loading"} onClick={onRetry}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M20 12a8 8 0 1 0-2.3 5.7M20 7l-2.3-2.3" /></svg></button><span className="friend-tile-preview"><ProfileTile id="friend-of-mahjong" /></span><div><strong>{tr("Friend of Mahjong")}</strong><p>{tr("Achievement + profile tile")}</p><span>{data ? `${Math.min(data.count, 8)} / 8` : "— / 8"} {tr("joined")}</span><progress max={8} value={Math.min(data?.count ?? 0, 8)} aria-label={tr("Verified friend sign-ups")} /><small>{data?.claimed ? tr("Claimed") : data?.unlocked ? tr("Ready to Claim") : tr("Locked")}</small>{data?.unlocked && !data.claimed && <button type="button" className="secondary-action" disabled={claiming || !onClaim} onClick={async () => {
      if (!onClaim || claiming) return;
      setClaiming(true); setClaimError("");
      try { await onClaim(); } catch { setClaimError("Could not claim reward. Please retry."); } finally { setClaiming(false); }
    }}>{tr(claiming ? "Claiming…" : "Claim")}</button>}{claimError && <p role="alert">{tr(claimError)}</p>}{data?.claimed && onEquip && <button type="button" className="secondary-action" onClick={onEquip}>{tr("Equip Tile")}</button>}</div></aside></div>
  </section>;
}
