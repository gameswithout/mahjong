import { ScrollControls, useEmbeddedScroll } from "./EmbeddedScroll";
import { simulationClaimable, useProgressionSimulation } from "./progression-simulator";
import { useEffect, useRef, useState } from "react";
import { MenuIcon } from "./MainMenu";
import type { Party } from "./party";
import type { ReferralNotice } from "./referrals";

export function NotificationCenter({ userId, invitations, notices, names, busy, inParty, onAccept, onDecline }: {
  userId: string; invitations: Party[]; notices: ReferralNotice[]; names: Record<string, string>;
  busy: boolean; inParty: boolean; onAccept: (id: string) => void; onDecline: (id: string) => void;
}) {
  const simulation = useProgressionSimulation();
  const rewards = simulation ? simulationClaimable(simulation) : [];
  const rewardNoticeId = (id: string) => `simulation-${simulation?.sessionId}-${id}`;
  const popupRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!popupRef.current?.contains(event.target as Node) && popupRef.current) popupRef.current.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  const key = `mahjong-notifications-read:${userId}`;
  const [read, setRead] = useState<string[]>(() => {
    try { const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []; } catch { return []; }
  });
  const ids = [...invitations.map(p => `party-${p.partyId}`), ...notices.map(n => n.id), ...rewards.map(item => rewardNoticeId(item.id))];
  const scrollState = useEmbeddedScroll(ids.join("|"));
  const unread = ids.filter(id => !read.includes(id)).length;
  function markRead(selected = ids) {
    const next = [...new Set([...read, ...selected])].slice(-500);
    setRead(next);
    try { localStorage.setItem(key, JSON.stringify(next.filter(id => !id.startsWith("simulation-")))); } catch { /* Reading remains usable without storage. */ }
  }
  const name = (id: string) => names[id] || "Your friend";
  return <details ref={popupRef} className="menu-notifications" onKeyDown={event => {
    if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); }
  }}>
    <summary className="menu-icon-button" aria-label={`Notifications: ${unread} unread`}><MenuIcon name="mail" /><span className="menu-unread-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span></summary>
    <div className="notification-center"><header className="notification-heading"><strong>Notifications</strong>{unread > 0 && <button type="button" className="text-action" onClick={() => markRead()}>Mark All Read</button>}</header>
      {!ids.length && <p>No notifications yet.</p>}
      <div ref={scrollState.ref} className={`embedded-scroll notification-scroll${scrollState.bounds.up ? " can-scroll-up" : ""}${scrollState.bounds.down ? " can-scroll-down" : ""}`} onScroll={scrollState.measure} role="region" aria-label="Notification messages" tabIndex={0}><ul className="notification-list" aria-label="Notifications" tabIndex={0}>
        {rewards.map(item => {
          const id = rewardNoticeId(item.id);
          return <li key={id} tabIndex={0} onClick={() => markRead([id])} onKeyDown={event => { if (event.target === event.currentTarget && ["Enter", " "].includes(event.key)) { event.preventDefault(); markRead([id]); } }} className={`notification-bubble${read.includes(id) ? "" : " is-unread"}`}><div className="notification-message-heading"><strong>Reward Ready to Claim</strong><span className="notification-read-state">{read.includes(id) ? "Read" : "Unread"}</span></div><p>{item.name} · {item.collection === "legacy" ? "Legacy" : item.collection === "skill" ? "Skill" : "Highlights"}</p><small>Simulation only · no account rewards</small><div className="notification-actions"><button type="button" onClick={() => { markRead([id]); if (popupRef.current) popupRef.current.open = false; document.getElementById("menu-tab-journey")?.click(); }}>View Journey</button></div></li>;
        })}
        {invitations.map(p => <li key={p.partyId} tabIndex={0} onClick={() => markRead([`party-${p.partyId}`])} onKeyDown={event => { if (event.target === event.currentTarget && ["Enter", " "].includes(event.key)) { event.preventDefault(); markRead([`party-${p.partyId}`]); } }} className={`notification-bubble${read.includes(`party-${p.partyId}`) ? "" : " is-unread"}`}><div className="notification-message-heading"><strong>Party invitation</strong><span className="notification-read-state">{read.includes(`party-${p.partyId}`) ? "Read" : "Unread"}</span></div><p>{name(p.leaderId)} invited you to a party.</p>
          <div className="notification-actions"><button className="secondary-action" disabled={busy || inParty} onClick={() => { markRead([`party-${p.partyId}`]); onAccept(p.partyId); }}>Accept</button><button className="secondary-action" disabled={busy} onClick={() => { markRead([`party-${p.partyId}`]); onDecline(p.partyId); }}>Decline</button></div>
          {inParty && <small>Leave your current party to accept.</small>}
          {!read.includes(`party-${p.partyId}`) && <button type="button" className="notification-mark-read text-action" onClick={() => markRead([`party-${p.partyId}`])}>Mark as Read</button>}
        </li>)}
        {notices.map(n => <li key={n.id} tabIndex={0} onClick={() => markRead([n.id])} onKeyDown={event => { if (event.target === event.currentTarget && ["Enter", " "].includes(event.key)) { event.preventDefault(); markRead([n.id]); } }} className={`notification-bubble${read.includes(n.id) ? "" : " is-unread"}`}><div className="notification-message-heading"><strong>{n.inviter ? "Your friend joined!" : "You’re connected!"}</strong><span className="notification-read-state">{read.includes(n.id) ? "Read" : "Unread"}</span></div>
          <p>{n.inviter ? `${name(n.friend_id)} joined through your invite link and is now in your friends list. Invite them to a party!` : `You joined through ${name(n.friend_id)}’s invite link. You’re now friends and ready for party invites.`}</p>
          <time dateTime={n.created_at}>{new Date(n.created_at).toLocaleDateString()}</time>{!read.includes(n.id) && <button type="button" className="notification-mark-read text-action" onClick={() => markRead([n.id])}>Mark as Read</button>}
        </li>)}
      </ul></div><ScrollControls state={scrollState} label="notifications" />
    </div>
  </details>;
}
