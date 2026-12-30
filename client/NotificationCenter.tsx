import { useState } from "react";
import { MenuIcon } from "./MainMenu";
import type { Party } from "./party";
import type { ReferralNotice } from "./referrals";

export function NotificationCenter({ userId, invitations, notices, names, busy, inParty, onAccept, onDecline }: {
  userId: string; invitations: Party[]; notices: ReferralNotice[]; names: Record<string, string>;
  busy: boolean; inParty: boolean; onAccept: (id: string) => void; onDecline: (id: string) => void;
}) {
  const key = `mahjong-notifications-read:${userId}`;
  const [read, setRead] = useState<string[]>(() => {
    try { const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []; } catch { return []; }
  });
  const ids = [...invitations.map(p => `party-${p.partyId}`), ...notices.map(n => n.id)];
  const unread = ids.filter(id => !read.includes(id)).length;
  function markRead() {
    const next = [...new Set([...read, ...ids])].slice(-500);
    setRead(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Reading remains usable without storage. */ }
  }
  const name = (id: string) => names[id] || "Your friend";
  return <details className="menu-notifications" onToggle={event => { if (event.currentTarget.open) markRead(); }}>
    <summary className="menu-icon-button" aria-label={`Notifications: ${unread} unread`}><MenuIcon name="mail" /><span className="menu-unread-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span></summary>
    <div className="notification-center"><strong>Notifications</strong>
      {!ids.length && <p>No notifications yet.</p>}
      <ul aria-label="Notifications">
        {invitations.map(p => <li key={p.partyId}><strong>Party invitation</strong><p>{name(p.leaderId)} invited you to a party.</p>
          <div className="notification-actions"><button className="secondary-action" disabled={busy || inParty} onClick={() => onAccept(p.partyId)}>Accept</button><button className="secondary-action" disabled={busy} onClick={() => onDecline(p.partyId)}>Decline</button></div>
          {inParty && <small>Leave your current party to accept.</small>}
        </li>)}
        {notices.map(n => <li key={n.id}><strong>{n.inviter ? "Your friend joined!" : "You’re connected!"}</strong>
          <p>{n.inviter ? `${name(n.friend_id)} joined through your invite link and is now in your friends list. Invite them to a party!` : `You joined through ${name(n.friend_id)}’s invite link. You’re now friends and ready for party invites.`}</p>
          <time dateTime={n.created_at}>{new Date(n.created_at).toLocaleDateString()}</time>
        </li>)}
      </ul>
    </div>
  </details>;
}
