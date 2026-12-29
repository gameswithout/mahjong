import { ProfileTile } from "./PlayerProfile";
import type { PlayerProfileConfig } from "./player-profile";
import type { PartyMember } from "./party";
import { t } from "./i18n";

export function FullPartyTable({
  members,
  ownUserId,
  leaderId,
  displayNames,
  profiles,
  celebrate,
  busy,
  onKick,
}: {
  members: PartyMember[];
  ownUserId?: string;
  leaderId: string;
  displayNames: Record<string, string>;
  profiles: Record<string, PlayerProfileConfig>;
  celebrate: boolean;
  busy?: boolean;
  onKick: (userId: string) => void;
}) {
  // These positions are a party portrait, not assigned in-game winds.
  const positions = ["north", "east", "south", "west"];
  const sorted = [...members].sort(
    (a, b) =>
      Number(b.userId === leaderId) - Number(a.userId === leaderId) ||
      a.userId.localeCompare(b.userId),
  );
  const self = sorted.find((member) => member.userId === ownUserId);
  const others = sorted.filter((member) => member.userId !== ownUserId);
  const ordered = self ? [others[0], others[1], self, others[2]] : sorted;
  return (
    <div
      className={`full-party-table${celebrate ? " full-party-celebrate" : ""}`}
    >
      <div className="full-party-felt" aria-hidden="true">
        <div>
          <span>四</span>
          <strong>{t("party.tableTogether")}</strong>
          <small>4 / 4</small>
        </div>
      </div>
      <ul className="full-party-players" aria-label={t("party.completeRoster")}>
        {ordered.map((member, index) => {
          const profile = profiles[member.userId];
          const name =
            profile?.nickname ||
            displayNames[member.userId] ||
            (member.userId.length > 12
              ? `${member.userId.slice(0, 8)}…${member.userId.slice(-4)}`
              : member.userId);
          return (
            <li
              className={`full-party-player full-party-player-${positions[index]}`}
              key={member.userId}
            >
              <div className="party-profile-tiles">
                {profile ? (
                  profile.tileSlotIds.map((id, slot) => (
                    <span className="party-profile-tile" key={`${id}-${slot}`}>
                      <ProfileTile id={id} />
                    </span>
                  ))
                ) : (
                  <span className="party-name-tile" aria-hidden="true">
                    {Array.from(name)[0]?.toLocaleUpperCase()}
                  </span>
                )}
              </div>
              <strong className="full-party-player-name" title={name}>
                {name}
              </strong>
              <span className="full-party-player-role">
                {member.userId === ownUserId
                  ? t(member.userId === leaderId ? "party.youAreLeader" : "common.you")
                  : t("party.joinedLabel")}
                {member.userId === leaderId && member.userId !== ownUserId ? ` · ${t("party.leader")}` : ""}
              </span>
              {ownUserId === leaderId && member.userId !== ownUserId && (
                <button
                  className="full-party-remove"
                  type="button"
                  disabled={busy}
                  aria-label={t("party.removeNamed", { name })}
                  title={t("party.removeNamed", { name })}
                  onClick={() => onKick(member.userId)}
                >
                  ×
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
