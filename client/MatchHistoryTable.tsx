import { useEffect, useRef, useState, type ReactNode } from "react";
import { useProgressionSimulation } from "./progression-simulator";
import type { FriendsState } from "./FriendsPanel";
import type { MatchHistoryEntry, MatchParticipant } from "./match-history";
import { translateSource as tr } from "./i18n";

export function displayMatchMode(mode = "Mahjong") {
  return /unranked|casual/i.test(mode) ? "Casual" : /ranked/i.test(mode) ? "Ranked" : mode;
}
export function recentMatches(matches: readonly MatchHistoryEntry[], page = 0) {
  return [...matches].sort((a, b) => (Date.parse(b.completedAt) || 0) - (Date.parse(a.completedAt) || 0)).slice(page * 10, page * 10 + 10);
}
function MatchActions({ match, onSelect }: { match: MatchHistoryEntry; onSelect: (id: string) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  useEffect(() => {
    const close = (event: Event) => {
      if (event.type === "pointerdown" && ref.current?.contains(event.target as Node)) return;
      if (ref.current) ref.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("pointerdown", close); window.removeEventListener("resize", close); window.removeEventListener("scroll", close, true); };
  }, []);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "fallback">("idle");
  const date = Number.isFinite(Date.parse(match.completedAt)) ? new Date(match.completedAt).toLocaleString() : "—";
  return <details ref={ref} className="history-actions" onToggle={event => {
    if (!event.currentTarget.open) return;
    const rect = event.currentTarget.querySelector("summary")!.getBoundingClientRect();
    setPosition({ top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 170)), left: Math.max(8, Math.min(rect.right - 180, window.innerWidth - 188)) });
    document.querySelectorAll<HTMLDetailsElement>(".history-actions[open]").forEach(other => { if (other !== event.currentTarget) other.open = false; });
  }} onKeyDown={(event) => {
    if (event.key === "Escape") {
      event.currentTarget.open = false;
      event.currentTarget.querySelector("summary")?.focus();
    }
  }}>
    <summary aria-label={`${tr("Match actions")}: ${tr(match.result)} · ${date}`}>…</summary>
    <div className="history-actions-options" style={{ top: position.top, left: position.left }}>
      <button type="button" onClick={(event) => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        onSelect(match.matchId);
      }}>{tr("More details")}</button>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(match.matchId); setCopyState("copied"); }
        catch { setCopyState("fallback"); }
      }}>{tr("Copy match ID")}</button>
      {copyState !== "idle" && <span role="status">{copyState === "copied" ? tr("Copied") : <code>{match.matchId}</code>}</span>}
    </div>
  </details>;
}

export interface HistorySocial {
  ownUserId: string;
  state: FriendsState;
  onAdd: (id: string) => Promise<{ ok: boolean; message?: string }>;
  onAccept: (id: string) => Promise<{ ok: boolean; message?: string }>;
}
function HistoryPlayer({ player, social }: { player: MatchParticipant; social?: HistorySocial }) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const ready = social?.state.status === "ready" ? social.state : undefined;
  const friend = ready?.friends.some(f => f.userId === player.userId);
  const outgoing = sent || ready?.outgoing.some(f => f.userId === player.userId);
  const incoming = ready?.incoming.some(f => f.userId === player.userId);
  const name = player.displayName || (player.isBot ? "Bot" : `Player · ${player.userId.slice(0, 6)}`);
  async function request() {
    if (!social || pending) return;
    setPending(true); setError("");
    try {
      const outcome = await (incoming ? social.onAccept : social.onAdd)(player.userId);
      if (outcome.ok) setSent(true); else setError(outcome.message || "Please retry.");
    } catch { setError("Could not send friend request. Please retry."); }
    finally { setPending(false); }
  }
  return <span className="history-player"><span>{name}</span>
    {player.isBot ? <small>Bot</small> : friend ? <small>Friends</small> : outgoing ? <small>Request sent</small> : social && <button type="button" className="text-action" disabled={!ready || pending} aria-label={`${incoming ? "Accept request from" : "Add friend"} ${name}`} onClick={() => void request()}>{pending ? "…" : incoming ? "Accept request" : "Add friend"}</button>}
    {error && <small role="alert">{error}</small>}
  </span>;
}

export function MatchHistoryTable({ matches, onSelect, social }: { matches: readonly MatchHistoryEntry[]; onSelect: (id: string) => void; social?: HistorySocial }) {
  const [requestedPage, setPage] = useState(0);
  const [latestId, setLatestId] = useState(recentMatches(matches)[0]?.matchId);
  if (latestId !== recentMatches(matches)[0]?.matchId) { setLatestId(recentMatches(matches)[0]?.matchId); setPage(0); }
  const pageCount = Math.max(1, Math.ceil(matches.length / 10));
  const page = Math.min(requestedPage, pageCount - 1);
  const rows = recentMatches(matches, page);
  return rows.length ? <><div className="journey-history-scroll"><table className="journey-history-table"><caption>{page === 0 ? tr("Most recent 10 recorded games") : tr("Earlier recorded games")}</caption>
    <thead><tr>{["Result", "Mode", "Players", "Tai", "Completed", "Actions"].map((label) => <th key={label} scope="col">{tr(label)}</th>)}</tr></thead>
    <tbody>{rows.map((match) => <tr key={match.matchId}>
      <th scope="row" className="history-outcome"><span className={`history-result history-result-${match.result.toLowerCase()}`}>{tr(match.result ?? "—")}</span></th>
      <td className="history-mode">{tr(displayMatchMode(match.mode))}</td>
      <td className="history-players">{match.players?.length ? <div>{match.players.filter(p => p.userId !== social?.ownUserId).map(player => <HistoryPlayer key={player.userId} player={player} social={social} />)}</div> : <span className="muted">Roster unavailable</span>}</td>
      <td className="history-tai">{match.rawTai ?? "—"}<span className="history-tai-unit"> Tai</span></td>
      <td className="history-date"><time dateTime={match.completedAt} title={Number.isFinite(Date.parse(match.completedAt)) ? new Date(match.completedAt).toLocaleString() : undefined}>{Number.isFinite(Date.parse(match.completedAt)) ? new Date(match.completedAt).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—"}</time></td>
      <td className="history-menu"><MatchActions match={match} onSelect={onSelect} /></td>
    </tr>)}</tbody>
  </table></div>{pageCount > 1 && <nav className="journey-history-pagination" aria-label="Match history pages">
    <button className="secondary-action" aria-label="Newer games" disabled={page === 0} onClick={() => setPage(page - 1)}>←</button>
    <span role="status">{page * 10 + 1}–{Math.min((page + 1) * 10, matches.length)} of {matches.length} loaded games · Page {page + 1} of {pageCount}</span>
    <button className="secondary-action" aria-label="Older games" disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>→</button>
  </nav>}</> : <p>{tr("Your completed games will appear here.")}</p>;
}

export function MatchHistorySummaryButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  const simulation = useProgressionSimulation();
  return <button className="secondary-action" onClick={() => { if (simulation) document.getElementById("journey-history-title")?.scrollIntoView?.({ behavior: "smooth" }); else onClick(); }}>{simulation ? `${simulation.matches.filter((match) => match.result === "Win").length} Wins / ${simulation.matches.length} Games Played · Simulation` : children}</button>;
}
