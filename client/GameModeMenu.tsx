import { useEffect, useState, type ReactNode } from "react";
import { resetSimulation, simulateRotation, useProgressionSimulation } from "./progression-simulator";
import { t, translateSource as tr } from "./i18n";

function QueueTimer({ active, ranked = false }: { active: boolean; ranked?: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    setElapsed(0);
    if (!active) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  const duration = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  return <p className="game-mode-timer" aria-label={active ? "Matchmaking duration" : undefined}>{active ? `${duration} elapsed${ranked ? " · 2:00 maximum" : ""}` : "\u00a0"}</p>;
}

export function GameModeMenu({ partyPanel, friendsPanel, invitePanel, rankedSeasonLocked = false, partyComplete = false, onPlayRanked, rankedBusy = false, rankedUnavailable = false, rankedStatus, rankedBalance, onCancelRanked, onPlayUnranked, unrankedBusy = false, unrankedUnavailable = false, unrankedStatus, onCancelUnranked }: {
  invitePanel?: ReactNode;
  rankedSeasonLocked?: boolean;
  partyComplete?: boolean;
  partyPanel?: ReactNode;
  friendsPanel?: ReactNode;
  onPlayRanked: () => void;
  rankedBusy?: boolean;
  rankedUnavailable?: boolean;
  rankedStatus?: string;
  rankedBalance?: ReactNode;
  onCancelRanked?: () => void;
  onPlayUnranked: () => void;
  unrankedBusy?: boolean;
  unrankedUnavailable?: boolean;
  unrankedStatus?: string;
  onCancelUnranked?: () => void;
}) {
  const simulation = useProgressionSimulation();
  const [socialView, setSocialView] = useState<"party" | "friends">("party");
  return (
    <section className="game-mode-menu" aria-label={tr("Choose your game mode")}>
      <div className="game-mode-grid">
        <section className={`game-mode-card game-mode-direct casual-party-card${partyComplete ? " is-full-party" : ""}`} aria-labelledby="unranked-title">
        <div className="casual-party-layout mode-card-layout">
        <div className="casual-play-pane mode-play-pane">
          <span className="status-label">{tr("Play your way")}</span>
          <h2 id="unranked-title">{tr("Casual")}</h2>
          <p>{tr("Play solo or with your party. Match with other players, with Bots filling any open seats.")}</p>
          <button className="primary-action" type="button" onClick={() => { resetSimulation(); onPlayUnranked(); }} disabled={unrankedBusy || rankedBusy || unrankedUnavailable}>
            {tr(unrankedBusy ? "Finding a table…" : "Play Casual")}
          </button>
          <div className="game-mode-feedback">
          <QueueTimer active={unrankedBusy} />
          <p className="game-mode-status" role={unrankedStatus ? "status" : undefined} aria-live="polite">{unrankedStatus ? tr(unrankedStatus) : ""}</p>
          <div className="game-mode-cancel-slot">{unrankedBusy && onCancelUnranked && <button className="text-action game-mode-cancel" type="button" onClick={onCancelUnranked}>{tr("Cancel")}</button>}</div>
          </div>
        </div>
        {partyPanel && friendsPanel && !partyComplete && <div className="casual-social-switch" role="group" aria-label={t("social.views")}><button type="button" aria-pressed={socialView === "party"} onClick={() => setSocialView("party")}>{tr("Party")}</button><button type="button" aria-pressed={socialView === "friends"} onClick={() => setSocialView("friends")}>{tr("Friends")}</button></div>}
        {partyPanel && <div data-social-active={partyComplete || socialView === "party"} className="casual-party-pane" aria-label={tr("Party")}>{partyPanel}</div>}
        {friendsPanel && !partyComplete && <div data-social-active={socialView === "friends"} className="casual-friends-pane">{friendsPanel}</div>}
        </div>
        </section>
        {invitePanel && <div className="game-mode-invites">{invitePanel}</div>}
        <section className="game-mode-card game-mode-direct ranked-leaderboard-card" aria-labelledby="ranked-title">
        <div className="mode-card-layout">
        <div className="mode-play-pane">
          <span className="status-label">{tr("Test your skill")}</span>
          <h2 id="ranked-title">{tr("Ranked")}</h2>
          <p>{tr(rankedSeasonLocked ? "Ranked play returns with Seasons. During Alpha, everyone plays together in Casual." : "Test your skills against other challengers. Queue solo against three human opponents for a full rotation.")}</p>
          <button className="primary-action" type="button" onClick={() => { resetSimulation(); onPlayRanked(); }} disabled={rankedSeasonLocked || rankedBusy || unrankedBusy || rankedUnavailable}>
            {tr(rankedSeasonLocked ? "Ranked · Coming with Seasons" : rankedBusy ? "Finding a table…" : "Play Ranked")}
          </button>
          <div className="game-mode-feedback">
          <QueueTimer active={rankedBusy} ranked />
          <p className="game-mode-status" role={rankedStatus ? "status" : undefined}>{rankedStatus ? tr(rankedStatus) : ""}</p>
          <div className="game-mode-cancel-slot">{rankedBusy && onCancelRanked && <button className="text-action game-mode-cancel" type="button" onClick={onCancelRanked}>{tr("Cancel")}</button>}</div>
          </div>
        </div>
        <section className="leaderboard-pane" aria-labelledby="leaderboard-title">
          <div className="ranked-card-heading"><span className="status-label">{tr("Leaderboard")}</span>{rankedBalance}</div>
          <h2 id="leaderboard-title">{tr("Leaderboard")}</h2>
          <p>{tr("Coming soon")}</p>
        </section>
        </div>
        </section>
      </div>
      <details className="developer-tools"><summary>Developer Tools · progression simulation</summary>
        <p>Each result simulates one full rotation with four sample completed hands. Local preview only; no account progress, Jade, or rewards are saved. Draft tuning: 100 XP per rotation, Ranked ±25 Elo. Each rotation has a 60% sample Highlight chance; this is for UI testing, not real rarity.</p>
        {(["Unranked", "Ranked"] as const).map((mode) => <fieldset key={mode}><legend>{mode === "Unranked" ? "Casual" : mode}</legend><button className="secondary-action" onClick={() => simulateRotation(mode, true)}>Simulate {mode === "Unranked" ? "Casual" : mode} Win</button>{" "}<button className="secondary-action" onClick={() => simulateRotation(mode, false)}>Simulate {mode === "Unranked" ? "Casual" : mode} Loss</button></fieldset>)}
        {simulation && <p role="status">Simulation: {simulation.rotations} rotations · {simulation.xp} XP · {simulation.elo} Elo · {simulation.highlights.length} sample Highlights <button className="text-action" onClick={resetSimulation}>Exit and reset simulation</button></p>}
      </details>
    </section>
  );
}
