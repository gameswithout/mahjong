import { useState, type ReactNode } from "react";
import { referralURL, type ReferralState } from "./referrals";
import { ProfileTile } from "./PlayerProfile";
import { translateSource as tr } from "./i18n";

export function InviteFriends({ state, guest, signIn, onRetry, onEquip }: { state: ReferralState; guest: boolean; signIn?: ReactNode; onRetry: () => void; onEquip?: () => void }) {
  const [notice, setNotice] = useState("");
  const data = state.status === "ready" ? state.data : undefined;
  const link = data ? referralURL(data.code) : "";
  return <section className="friend-invites" aria-labelledby="invite-friends-title">
    <header><h2 id="invite-friends-title">{tr("Invite Friends")}</h2><p>{tr("Bring friends to the table. Unlock Friend of Mahjong when 8 new friends create verified full accounts through your link.")}</p></header>
    <div className="friend-invites-layout"><div>
      {guest ? <>{signIn || <p>{tr("Sign in with email to get your invite link.")}</p>}</> : state.status === "loading" ? <p role="status">{tr("Loading your invite link…")}</p> : state.status === "error" ? <div role="alert"><p>{state.message}</p><button type="button" className="secondary-action" onClick={onRetry}>{tr("Retry")}</button></div> : <>
        <label htmlFor="friend-invite-link">{tr("Your invite link")}</label>
        <div className="friend-invite-link"><input type="text" id="friend-invite-link" readOnly value={link} onFocus={(event) => event.target.select()} /><button type="button" className="primary-action" onClick={async () => { try { await navigator.clipboard.writeText(link); setNotice("Link copied"); } catch { setNotice("Select and copy your invite link above."); } }}>{tr("Copy link")}</button></div>
        <div className="friend-invite-share"><button type="button" className="secondary-action" onClick={async () => {
          if (!navigator.share) { try { await navigator.clipboard.writeText(link); setNotice("Link copied"); } catch { setNotice("Select and copy your invite link above."); } return; }
          try { await navigator.share({ title: "Mahjong Online", text: "Join me at the Mahjong table.", url: link }); } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setNotice("Sharing is unavailable. Copy your link instead."); }
        }}>{tr("Share invite")}</button><button type="button" className="text-action" onClick={onRetry}>{tr("Refresh progress")}</button></div>
        <p className="friend-invite-notice" role="status">{tr(notice)}</p>
        {data && data.friendships_pending !== undefined && data.friendships_pending !== 0 && <p className="friend-invite-rules" role="status">{tr("A friend connection is pending. Refresh progress to retry; your referral credit is saved.")}</p>}
      </>}
      <p className="friend-invite-rules">{tr("Share your link in a message or group chat. Each new, email-verified full account counts once. Existing accounts and self-invites do not count. Joining through your link also connects you as friends, ready for party invites. No gameplay required. Sign-ups must finish within 30 days of opening the link.")}</p>
    </div><aside className="friend-invite-reward"><span className="friend-tile-preview"><ProfileTile id="friend-of-mahjong" /></span><div><strong>{tr("Friend of Mahjong")}</strong><p>{tr("Special achievement + permanent profile tile")}</p><span>{data ? `${Math.min(data.count, 8)} / 8` : "— / 8"} {tr("verified sign-ups")}</span><progress max={8} value={Math.min(data?.count ?? 0, 8)} aria-label={tr("Verified friend sign-ups")} /><small>{data?.unlocked ? tr("Unlocked") : tr("Reward locked")}</small>{data?.unlocked && onEquip && <button type="button" className="secondary-action" onClick={onEquip}>{tr("Equip tile")}</button>}</div></aside></div>
  </section>;
}
