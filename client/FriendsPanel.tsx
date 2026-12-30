import { useEffect, useRef, useState } from "react";
import { profileHref, followLocalLink } from "./public-profile-route";
import type { Friend, FriendRequest, PresenceState } from "./friends";
import { t, type MessageKey } from "./i18n";

export type FriendsState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "ready";
      friends: Friend[];
      incoming: FriendRequest[];
      outgoing: FriendRequest[];
    }
  | { status: "error"; code: string; message: string };

const PRESENCE_LABEL: Record<PresenceState, MessageKey> = {
  unknown: "friends.offline",
  away: "friends.away",
  online: "friends.online",
  busy: "friends.inMatch",
  invisible: "friends.offline",
  offline: "friends.offline",
};
function shortId(id: string) {
  return id.length <= 12 ? id : `${id.slice(0, 8)}…${id.slice(-4)}`;
}
const available = (friend: Friend) =>
  ["online", "away", "busy"].includes(friend.presence);

export function FriendsPanel({
  state,
  ownUserId,
  onAdd,
  onAccept,
  onReject,
  onCancel,
  onUnfriend,
  onRetry,
  onInviteToParty,
  canInviteToParty,
}: {
  state: FriendsState;
  ownUserId?: string;
  onAdd: (id: string) => void;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onCancel: (id: string) => void;
  onUnfriend: (id: string) => void;
  onRetry: () => void;
  onInviteToParty?: (id: string) => void;
  canInviteToParty?: boolean;
}) {
  const toolsRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (toolsRef.current && !toolsRef.current.contains(event.target as Node)) toolsRef.current.open = false; };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  function chooseView(next: "friends" | "requests" | "add" | "id") {
    setView(next);
    if (toolsRef.current) toolsRef.current.open = false;
  }
  const [addValue, setAddValue] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [view, setView] = useState<"friends" | "requests" | "add" | "id">("friends");
  const [query, setQuery] = useState("");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const friends = state.status === "ready" ? state.friends : [];
  const incoming = state.status === "ready" ? state.incoming : [];
  const outgoing = state.status === "ready" ? state.outgoing : [];
  const filtered = friends
    .filter(
      (friend) =>
        (!onlineOnly || available(friend)) &&
        `${friend.displayName ?? ""} ${friend.userId}`
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(available(b)) - Number(available(a)) ||
        (a.displayName || a.userId).localeCompare(b.displayName || b.userId),
    );
  const name = (friend: Friend | FriendRequest) =>
    friend.displayName || shortId(friend.userId);

  function submitAdd(event: React.FormEvent) {
    event.preventDefault();
    const target = addValue.trim();
    if (!target) return;
    if (target === ownUserId) {
      setAddError(t("friends.ownIdError"));
      return;
    }
    setAddError(null);
    setAddValue("");
    onAdd(target);
  }

  return (
    <section className="friends-panel" aria-labelledby="friends-title">
      <div className="social-panel-heading">
        <h2 id="friends-title">{t("friends.title")}</h2>
        {state.status === "ready" && (
          <span>
            {t("friends.onlineCount", {
              count: friends.filter(available).length,
            })}
          </span>
        )}
        {state.status === "ready" && <details ref={toolsRef} className="friends-function-menu" onKeyDown={event => { if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); } }}>
          <summary aria-label="Friends menu">☰{incoming.length > 0 && <span className="friends-menu-count">{incoming.length}</span>}</summary>
          <div
            className="friends-function-options"
            role="group"
            aria-label={t("friends.views")}
          >
            <button
              type="button"
              aria-pressed={view === "friends"}
              onClick={() => chooseView("friends")}
            >
              {t("friends.yours", { count: friends.length })}
            </button>
            <button
              type="button"
              aria-pressed={view === "requests"}
              onClick={() => chooseView("requests")}
            >
              {t("friends.requestsTab", {
                count: incoming.length + outgoing.length,
              })}
              {incoming.length > 0 && (
                <span
                  className="friends-request-dot"
                  aria-label={t("friends.newRequests")}
                />
              )}
            </button>
            <button type="button" aria-pressed={view === "add"} onClick={() => chooseView("add")}>{t("friends.addById")}</button>
            {ownUserId && <button type="button" aria-pressed={view === "id"} onClick={() => chooseView("id")}>{t("friends.copyId")}</button>}
          </div>
        </details>}
      </div>
      {state.status === "loading" && (
        <p role="status">{t("friends.loading")}</p>
      )}
      {state.status === "error" && (
        <div className="session-error" role="alert">
          <p>{state.message}</p>
          <button className="secondary-action" onClick={onRetry}>
            {t("common.retry")}
          </button>
        </div>
      )}
      {state.status === "ready" && (
        <>
          {view === "friends" && (
            <div className="friends-tools">
              <input
                className="session-input"
                type="search"
                aria-label={t("friends.searchExisting")}
                placeholder={t("friends.searchExisting")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <label>
                <input
                  type="checkbox"
                  checked={onlineOnly}
                  onChange={(event) => setOnlineOnly(event.target.checked)}
                />
                {t("friends.onlineOnly")}
              </label>
            </div>
          )}
          <div
            hidden={view !== "friends" && view !== "requests"}
            className="friends-scroll-region"
            role="region"
            aria-label={
              view === "friends"
                ? t("friends.listLabel")
                : t("friends.requestsTab", {
                    count: incoming.length + outgoing.length,
                  })
            }
            tabIndex={0}
          >
            {view === "friends" ? (
              <>
                {filtered.length === 0 ? (
                  <p className="social-empty">
                    {friends.length === 0
                      ? t("friends.empty")
                      : t("friends.noMatches")}
                  </p>
                ) : (
                  <ul className="friends-list">
                    {filtered.map((friend) => (
                      <li key={friend.userId} className="friend-row">
                        <div className="friend-row-main">
                          <span
                            className={`friend-avatar${available(friend) ? " friend-avatar-online" : ""}`}
                            aria-hidden="true"
                          >
                            {name(friend).slice(0, 1).toLocaleUpperCase()}
                          </span>
                          <span className="friend-name friend-display-name">
                            <span
                              className="friend-name-text"
                              title={name(friend)}
                            >
                              {name(friend)}
                            </span>
                            <span
                              className={`friend-presence friend-presence-${friend.presence === "unknown" ? "offline" : friend.presence}`}
                            >
                              {t(PRESENCE_LABEL[friend.presence])}
                            </span>
                          </span>
                          <span className="friend-actions">
                            {onInviteToParty && (
                              <button
                                className="secondary-action friend-action"
                                type="button"
                                aria-label={`${t("friends.invite")} ${name(friend)}`}
                                disabled={!canInviteToParty}
                                title={
                                  !canInviteToParty
                                    ? t("friends.inviteUnavailable")
                                    : undefined
                                }
                                onClick={() => onInviteToParty(friend.userId)}
                              >
                                {t("friends.invite")}
                              </button>
                            )}
                            <button
                              className="friend-more"
                              type="button"
                              aria-label={t("friends.actionsNamed", { name: name(friend) })}
                              aria-expanded={menuId === friend.userId}
                              onClick={() =>
                                setMenuId(
                                  menuId === friend.userId
                                    ? null
                                    : friend.userId,
                                )
                              }
                            >
                              …
                            </button>
                          </span>
                        </div>
                        {menuId === friend.userId && (
                          <div className="friend-context-menu" onKeyDown={(event) => { if (event.key === "Escape") { setMenuId(null); event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(".friend-more")?.focus(); } }}>
                            <a href={profileHref(friend.displayName || friend.userId)} onClick={followLocalLink}>{t("friends.inspect")}</a>
                            <button type="button" onClick={() => { setMenuId(null); setRemoveId(friend.userId); }}>{t("common.remove")}</button>
                          </div>
                        )}
                        {removeId === friend.userId && (
                          <div className="friend-remove-confirm">
                            <p>
                              {t("friends.removeConfirm", {
                                name: name(friend),
                              })}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                onUnfriend(friend.userId);
                                setRemoveId(null);
                              }}
                            >
                              {t("common.remove")}
                            </button>
                            <button
                              type="button"
                              onClick={() => setRemoveId(null)}
                            >
                              {t("common.cancel")}
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <>
                {incoming.length + outgoing.length === 0 && (
                  <p className="social-empty">{t("friends.noRequests")}</p>
                )}
                {incoming.length > 0 && (
                  <div className="friends-group">
                    <h3 className="friends-group-title">
                      {t("friends.requests", { count: incoming.length })}
                    </h3>
                    <ul className="friends-list">
                      {incoming.map((request) => (
                        <li
                          className="friend-row friend-request-row"
                          key={request.userId}
                        >
                          <span className="friend-name friend-display-name">
                            {name(request)}
                          </span>
                          <span className="friend-actions">
                            <button
                              className="secondary-action friend-action"
                              onClick={() => onAccept(request.userId)}
                            >
                              {t("friends.accept")}
                            </button>
                            <button
                              className="secondary-action friend-action"
                              onClick={() => onReject(request.userId)}
                            >
                              {t("friends.decline")}
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {outgoing.length > 0 && (
                  <div className="friends-group">
                    <h3 className="friends-group-title">
                      {t("friends.sent", { count: outgoing.length })}
                    </h3>
                    <ul className="friends-list">
                      {outgoing.map((request) => (
                        <li
                          className="friend-row friend-request-row"
                          key={request.userId}
                        >
                          <span className="friend-name friend-display-name">
                            {name(request)}
                          </span>
                          <button
                            className="secondary-action friend-action"
                            onClick={() => onCancel(request.userId)}
                          >
                            {t("common.cancel")}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="friends-add-function" hidden={view !== "add"}>
            <form className="friends-add" onSubmit={submitAdd}>
              <label htmlFor="friend-add">
                {t("friends.addById")}
              </label>
              <div className="session-join-row">
                <input
                  id="friend-add"
                  className="session-input"
                  value={addValue}
                  onChange={(event) => setAddValue(event.target.value)}
                  placeholder={t("friends.pasteId")}
                  autoComplete="off"
                />
                <button
                  className="secondary-action session-join-action"
                  type="submit"
                >
                  {t("friends.add")}
                </button>
              </div>
              {addError && <p role="alert">{addError}</p>}
            </form>
          </div>
          {ownUserId && (
            <div className="friends-share-id" hidden={view !== "id"}>
              <span title={ownUserId}>
                {t("friends.yourId", { id: shortId(ownUserId) })}
              </span>
              <button
                className="social-copy"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(ownUserId);
                    setCopied(true);
                    setCopyError(false);
                  } catch {
                    setCopied(false);
                    setCopyError(true);
                  }
                }}
              >
                {copied ? t("friends.copiedShort") : t("friends.copyId")}
              </button>
              <span role="status" className="sr-only">
                {copied ? t("friends.copied") : ""}
              </span>
              {copyError && <p className="social-copy-fallback">{ownUserId}</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
