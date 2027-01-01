import { simulationClaimable, useProgressionSimulation } from "./progression-simulator";
import { MenuGlyph } from "./MenuGlyph";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { JourneyPreviewProvider } from "./journey-preview-context";
import { translateSource as tr } from "./i18n";

export type MenuTab = "history" | "journey" | "inventory" | "chronicle" | "social" | "invites" | "store";
const menuTabs: { id: MenuTab; label: string }[] = [
  { id: "history", label: "Match History" },
  { id: "journey", label: "Journey" },
  { id: "inventory", label: "Inventory" },
  { id: "social", label: "Party" },
  { id: "invites", label: "Invite Friends" },
  { id: "store", label: "Store" },
];

export function MainMenuTabs({ journey, inventory, chronicle, social, store, invites, history, claimableCount = 0, onSelect }: {
  claimableCount?: number;
  journey: ReactNode;
  history?: ReactNode;
  inventory?: ReactNode;
  chronicle?: ReactNode;
  social?: ReactNode;
  store: ReactNode;
  invites?: ReactNode;
  onSelect?: (tab: MenuTab) => void;
}) {
  const simulation = useProgressionSimulation();
  if (simulation) claimableCount = simulationClaimable(simulation).length;
  const tabs = menuTabs.filter((tab) => (tab.id !== "social" || social !== undefined) && (tab.id !== "history" || history !== undefined) && (tab.id !== "invites" || history === undefined));
  const [selected, setSelected] = useState<MenuTab>(history === undefined ? "journey" : "history");
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const select = (id: MenuTab) => { setSelected(id); onSelect?.(id); };
  return <JourneyPreviewProvider><section className="main-menu-explore" aria-label={tr("Explore Mahjong")}>
    <div className="main-menu-tabs" role="tablist" aria-orientation="horizontal" aria-label={tr("Main menu sections")}>
      {tabs.map((tab, index) => <button key={tab.id} ref={(node) => { refs.current[index] = node; }} type="button" role="tab"
        id={`menu-tab-${tab.id}`} aria-controls={`menu-panel-${tab.id}`} aria-selected={selected === tab.id}
        tabIndex={selected === tab.id ? 0 : -1} onClick={() => select(tab.id)}
        onKeyDown={(event) => {
          const delta = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
          const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : delta ? (index + delta + tabs.length) % tabs.length : -1;
          if (next < 0) return;
          event.preventDefault(); select(tabs[next].id); refs.current[next]?.focus();
        }}>{tr(tab.label)}{tab.id === "journey" && claimableCount > 0 && <span className="claimable-count" aria-label={`${claimableCount} rewards to claim`}>{claimableCount}</span>}</button>)}
    </div>
    {tabs.map((tab) => <div key={tab.id} role="tabpanel" id={`menu-panel-${tab.id}`} aria-labelledby={`menu-tab-${tab.id}`}
      hidden={selected !== tab.id} tabIndex={0} className="main-menu-tab-content">
      {{ history, journey, inventory, chronicle, social, invites: invites ?? <InviteFriendsPlaceholder />, store }[tab.id]}
    </div>)}
  </section></JourneyPreviewProvider>;
}

export function InviteFriendsPlaceholder() {
  return <section className="invite-friends-placeholder" aria-labelledby="invite-friends-title">
    <p className="status-label">{tr("Coming soon")}</p>
    <h2 id="invite-friends-title">{tr("Invite Friends")}</h2>
    <p>{tr("A quest to invite friends and earn rewards is coming soon.")}</p>
    <div className="invite-friends-rewards">
      <h3>{tr("Quest rewards")}</h3>
      <p>{tr("Rewards will be revealed when the quest launches.")}</p>
    </div>
  </section>;
}

export function MenuIcon({ name }: { name: "settings" | "mail" | "edit" }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === "mail" ? <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 6 9 7 9-7" /></> : name === "edit" ? <><path d="m14 5 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14z" /></> : <><path d="m9 3-.6 3-2 .9-2.7-.9-2 3.5L4 11v2l-2.3 1.5 2 3.5 2.7-.9 2 .9.6 3h6l.6-3 2-.9 2.7.9 2-3.5L20 13v-2l2.3-1.5-2-3.5-2.7.9-2-.9L15 3z" /><circle cx="12" cy="12" r="3" /></>}
  </svg>;
}

export function MainMenuProfile({ badge, editor, open: controlledOpen, onOpenChange, onSettings, onSignOut, onSignIn, guest = false }: { badge: ReactNode; editor: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void; onSettings?: () => void; onSignOut?: () => void; onSignIn?: () => void; guest?: boolean }) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement>(null);
  const accountRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) accountRef.current.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  useEffect(() => {
    if (open) {
      const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const returnFocus = activeElement && activeElement !== document.body && !accountRef.current?.contains(activeElement) ? activeElement : triggerRef.current;
      const dialog = dialogRef.current;
      if (dialog?.showModal) dialog.showModal();
      else dialog?.setAttribute("open", "");
      return () => returnFocus?.focus();
    }
  }, [open]);
  return <div className="main-menu-profile">
    <details ref={accountRef} className="account-menu" onKeyDown={event => { if (event.key === "Escape") { event.currentTarget.open = false; triggerRef.current?.focus(); } }}>
      <summary ref={triggerRef} aria-label={tr("Account menu")}>{badge}<MenuGlyph /></summary>
      <div className="account-menu-options" aria-label={tr("Account options")}>
        <strong>{tr(guest ? "Guest account" : "Your account")}</strong>
        <button type="button" aria-label={tr("Edit player profile")} onClick={() => { if (accountRef.current) accountRef.current.open = false; setOpen(true); }}>{tr("Customize Profile")}</button>
        {onSettings && <button type="button" onClick={() => { if (accountRef.current) accountRef.current.open = false; onSettings(); }}>{tr("Settings")}</button>}
        {guest && onSignIn && <button type="button" onClick={() => { if (accountRef.current) accountRef.current.open = false; onSignIn(); }}>{tr("Sign In / Create Account")}</button>}
        {onSignOut && <button type="button" onClick={onSignOut}>{tr("Sign Out")}</button>}
      </div>
    </details>
    {open && <dialog ref={dialogRef} className="menu-profile-dialog" aria-label={tr("Edit player profile")} onClose={() => setOpen(false)} onCancel={() => setOpen(false)}>
      <button type="button" className="ui-control profile-overlay-close" aria-label={tr("Close profile editor")} autoFocus onClick={() => setOpen(false)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
      {editor}
    </dialog>}
  </div>;
}

export function MainMenuHeader({ profile, connection = "connected", unreadCount = 0, notifications }: {
  profile: ReactNode;
  onSettings: () => void;
  connection?: "connected" | "connecting" | "reconnecting";
  unreadCount?: number;
  notifications?: ReactNode;
}) {
  const unread = Math.max(0, Math.floor(unreadCount));
  return <header className="main-menu-header">
    <div className="main-menu-brand"><span aria-hidden="true" data-artwork-id="menu-brand-mark">中</span><div><strong>{tr("Mahjong")}</strong><small role={connection !== "connected" ? "status" : undefined}>{tr(connection === "connecting" ? "Connecting…" : connection === "reconnecting" ? "Reconnecting…" : "Take your seat.")}</small></div></div>
    <nav aria-label={tr("Player menu")}>
      {notifications ?? <details className="menu-notifications"><summary className="menu-icon-button" aria-label={`${tr("Notifications")}: ${unread} ${tr("unread")}`}><MenuIcon name="mail" /><span className="menu-unread-count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span></summary><div><strong>{tr("Notifications")}</strong><p>{tr("No notifications yet.")}</p></div></details>}
      {profile}
    </nav>
  </header>;
}

export function MainMenuAdPlaceholder() {
  return <footer className="main-menu-ad-footer" aria-label={tr("Advertisement placeholder")}>
    <p className="main-menu-ad-label">{tr("Advertisement")}</p>
    <div className="main-menu-ad-frame">
      <span>{tr("Ad space placeholder")}</span>
      <small className="ad-size-desktop">728 × 90</small>
      <small className="ad-size-mobile">320 × 100</small>
    </div>
  </footer>;
}
