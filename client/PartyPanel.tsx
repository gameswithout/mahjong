import { useEffect, useRef, useState } from "react";

import {
  activeMembers,
  partyHasFullRoster,
  occupiesSeat,
  partyIsFull,
  seatedCount,
  type Party,
} from "./party";
import { FullPartyTable } from "./FullPartyTable";
import type { PlayerProfileConfig } from "./player-profile";
import { t, translateSource as tr } from "./i18n";

// §8.6 party surface. A party exists for one reason here: to enter matchmaking
// as a group. Everything on this panel serves that — who is in, how to get
// someone else in, and how to leave.

export type PartyState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "none" }
  | { status: "ready"; party: Party }
  | { status: "error"; code: string; message: string };

function shortId(userId: string): string {
  return userId.length <= 12
    ? userId
    : `${userId.slice(0, 8)}…${userId.slice(-4)}`;
}

export function PartyPanel({
  state,
  ownUserId,
  onCreate,
  onLeave,
  onJoinByCode,
  onGenerateCode,
  onKick,
  onRetry,
  invitations = [],
  onAcceptInvite,
  onDeclineInvite,
  busy,
  displayNames = {},
  profiles = {},
}: {
  state: PartyState;
  ownUserId?: string;
  onCreate: () => void;
  onLeave: () => void;
  onJoinByCode: (code: string) => void;
  onGenerateCode: () => void;
  onKick: (userId: string) => void;
  onRetry: () => void;
  invitations?: Party[];
  onAcceptInvite?: (partyId: string) => void;
  onDeclineInvite?: (partyId: string) => void;
  busy?: boolean;
  displayNames?: Record<string, string>;
  profiles?: Record<string, PlayerProfileConfig>;
}) {
  const [codeValue, setCodeValue] = useState("");
  const [copiedCode, setCopiedCode] = useState("");
  const [copyFailed, setCopyFailed] = useState(false);

  const complete = state.status === "ready" && partyHasFullRoster(state.party);
  const partyId = state.status === "ready" ? state.party.partyId : "";
  const rosterKey =
    state.status === "ready"
      ? activeMembers(state.party)
          .map((member) => member.userId)
          .sort()
          .join("|")
      : "";
  const [celebrate, setCelebrate] = useState(false);
  const previous = useRef({
    complete,
    partyId,
    rosterKey,
    known: state.status === "ready" || state.status === "none",
  });
  useEffect(() => {
    // Loading/refresh states are not a player leaving or joining.
    if (state.status !== "ready" && state.status !== "none") return;
    const enteringFullParty =
      previous.current.known &&
      complete &&
      (!previous.current.complete ||
        previous.current.partyId !== partyId ||
        previous.current.rosterKey !== rosterKey);
    previous.current = { complete, partyId, rosterKey, known: true };
    setCelebrate(enteringFullParty);
    if (!enteringFullParty) return;
    const timer = window.setTimeout(() => setCelebrate(false), 2200);
    return () => window.clearTimeout(timer);
  }, [complete, partyId, rosterKey, state.status]);

  function submitCode(event: React.FormEvent) {
    event.preventDefault();
    const code = codeValue.trim();
    if (!code) {
      return;
    }
    setCodeValue("");
    onJoinByCode(code);
  }

  return (
    <section className="party-panel" aria-labelledby="party-title">
      <div className="social-panel-heading">
        <h2 id="party-title">
          {complete ? t("party.tableComplete") : t("party.title")}
        </h2>
        <span>
          {state.status === "ready"
            ? `${seatedCount(state.party)} / 4`
            : t("party.upToFour")}
        </span>
      </div>
      <p className="sr-only" role="status">
        {celebrate ? t("party.tableComplete") : ""}
      </p>
      {!complete &&
        (state.status === "ready" ||
          state.status === "none" ||
          state.status === "idle") && (
          <div className="party-seat-strip" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => (
              <span
                key={index}
                className={
                  state.status === "ready" && index < seatedCount(state.party)
                    ? "party-seat-filled"
                    : ""
                }
              >
                {index + 1}
              </span>
            ))}
          </div>
        )}

      {state.status === "loading" && (
        <p className="session-detail" role="status" aria-live="polite">
          {t("party.loading")}
        </p>
      )}

      {state.status === "error" && (
        <div className="session-error" role="alert">
          <p>{state.message}</p>
          <button
            className="secondary-action session-action"
            type="button"
            onClick={onRetry}
          >
            {t("common.retry")}
          </button>
        </div>
      )}

      {(state.status === "none" || state.status === "idle") && (
        <>
          <p className="practice-description">{t("party.description")}</p>
          <button
            className="secondary-action session-action"
            type="button"
            onClick={onCreate}
            disabled={busy}
          >
            {busy ? t("party.starting") : t("party.start")}
          </button>

          <form className="party-join" onSubmit={submitCode}>
            <label className="session-input-label" htmlFor="party-code">
              {t("party.joinCode")}
            </label>
            <div className="session-join-row">
              <input
                id="party-code"
                className="session-input"
                type="text"
                value={codeValue}
                onChange={(event) => setCodeValue(event.target.value)}
                placeholder={t("party.enterCode")}
                autoComplete="off"
                maxLength={12}
              />
              <button
                className="secondary-action session-join-action"
                type="submit"
                disabled={busy || !codeValue.trim()}
              >
                {t("common.join")}
              </button>
            </div>
          </form>
        </>
      )}

      {invitations.length > 0 && (
        <div
          className="party-invitations-scroll"
          role="region"
          aria-label={t("party.invitationsLabel")}
          tabIndex={0}
        >
          {invitations.map((party) => (
            <div key={party.partyId} className="party-invitation">
              <p>
                {tr("Party invitation from")}{" "}
                {displayNames[party.leaderId] || shortId(party.leaderId)}
              </p>
              <div className="party-actions">
                <button
                  className="secondary-action session-action"
                  disabled={busy || state.status === "ready"}
                  onClick={() => onAcceptInvite?.(party.partyId)}
                >
                  {t("friends.accept")}
                </button>
                <button
                  className="secondary-action session-action"
                  disabled={busy}
                  onClick={() => onDeclineInvite?.(party.partyId)}
                >
                  {t("friends.decline")}
                </button>
              </div>
              {state.status === "ready" && (
                <p>
                  {tr(
                    "Leave your current party before accepting another invitation.",
                  )}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      {state.status === "ready" && (
        <>
          {complete ? (
            <FullPartyTable
              members={[
                ...new Map(
                  activeMembers(state.party).map((member) => [
                    member.userId,
                    member,
                  ]),
                ).values(),
              ]}
              ownUserId={ownUserId}
              leaderId={state.party.leaderId}
              displayNames={displayNames}
              profiles={profiles}
              celebrate={celebrate}
              busy={busy}
              onKick={onKick}
            />
          ) : (
            <>
              <p className="session-detail sr-only">
                {t("party.seats", {
                  count: seatedCount(state.party),
                  full: partyIsFull(state.party) ? t("party.full") : "",
                })}
              </p>

              <ul className="party-members">
                {state.party.members
                  .filter((member) => occupiesSeat(member.status))
                  .map((member) => {
                    const isLeader = member.userId === state.party.leaderId;
                    const isSelf = member.userId === ownUserId;
                    const pending = member.status === "INVITED";
                    return (
                      <li key={member.userId} className="party-member">
                        <span className="party-member-name">
                          {isSelf
                            ? t(isLeader ? "party.youAreLeader" : "common.you")
                            : displayNames[member.userId] ||
                              shortId(member.userId)}
                          {isLeader && !isSelf && (
                            <span className="party-role">
                              {t("party.leader")}
                            </span>
                          )}
                          {/* An unanswered invite still holds a seat, so it has to
                          be visible or the seat count looks wrong. */}
                          {pending && (
                            <span className="party-role">
                              {t("party.invited")}
                            </span>
                          )}
                        </span>
                        {ownUserId === state.party.leaderId && !isSelf && (
                          <button
                            className="secondary-action friend-action"
                            type="button"
                            disabled={busy}
                            onClick={() => onKick(member.userId)}
                          >
                            {t("common.remove")}
                          </button>
                        )}
                      </li>
                    );
                  })}
              </ul>
            </>
          )}

          {activeMembers(state.party).length < 4 && (
            <p className="session-detail">{t("party.inviteHelp")}</p>
          )}

          <div className="party-actions">
            {state.party.code ? (
              <div className="party-code-share">
                <p className="party-code">
                  {t("party.inviteCode", { code: state.party.code })}
                </p>
                <button
                  className="social-copy"
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(state.party.code!);
                      setCopiedCode(state.party.code!);
                      setCopyFailed(false);
                    } catch {
                      setCopiedCode("");
                      setCopyFailed(true);
                    }
                  }}
                >
                  {copiedCode === state.party.code
                    ? t("friends.copiedShort")
                    : t("party.copyCode")}
                </button>
                <span className="sr-only" role="status">
                  {copiedCode === state.party.code ? t("friends.copied") : ""}
                </span>
                {copyFailed && <p>{t("party.copyFallback")}</p>}
              </div>
            ) : (
              <button
                className="secondary-action session-action"
                type="button"
                onClick={onGenerateCode}
                disabled={busy}
              >
                {t("party.getCode")}
              </button>
            )}
            <button
              className="secondary-action session-action"
              type="button"
              onClick={onLeave}
              disabled={busy}
            >
              {t("party.leave")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
