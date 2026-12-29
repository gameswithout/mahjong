import { clearSimulationSlot, equipSimulationTile, simulationTileLabel, simulationTiles, useProgressionSimulation } from "./progression-simulator";
import { useState } from "react";

import { TileFace } from "./TileFace";
import {
  MAX_PROFILE_NICKNAME_LENGTH,
  FOUNDER_PROFILE_TILE_OPTION,
  FRIEND_PROFILE_TILE_OPTION,
  PROFILE_TILE_OPTIONS,
  type PlayerProfileConfig,
} from "./player-profile";
import { t } from "./i18n";

export function PlayerProfileBadge({
  profile,
  className = "",
}: {
  profile: PlayerProfileConfig;
  className?: string;
}) {
  const simulation = useProgressionSimulation();
  return (
    <div className={`player-profile-badge ${className}`.trim()}>
      <span className="profile-icon-row">
        {profile.tileSlotIds.map((tileId, index) => (
          <span
            className="profile-tile-icon"
            key={`${tileId}-${index}`}
            aria-label={t("profile.badgeSlot", { slot: index + 1 })}
          >
            <ProfileTile id={simulation?.equipment[index] ?? tileId} />
          </span>
        ))}
      </span>
      <span className="profile-nickname">{profile.nickname}</span>
    </div>
  );
}

type ProfileSlot = 0 | 1 | 2;

function tileForSlot(profile: PlayerProfileConfig, slot: ProfileSlot): string {
  return profile.tileSlotIds[slot];
}

function updateSlot(
  profile: PlayerProfileConfig,
  slot: ProfileSlot,
  tileId: string,
): PlayerProfileConfig {
  const tileSlotIds: [string, string, string] = [...profile.tileSlotIds];
  tileSlotIds[slot] = tileId;
  return { ...profile, tileSlotIds };
}

export function PlayerProfileEditor({
  profile,
  guest,
  onChange,
  founderTileUnlocked = false,
  friendTileUnlocked = false,
}: {
  profile: PlayerProfileConfig;
  guest: boolean;
  onChange: (profile: PlayerProfileConfig) => void;
  founderTileUnlocked?: boolean;
  friendTileUnlocked?: boolean;
}) {
  const simulation = useProgressionSimulation();
  const [activeSlot, setActiveSlot] = useState<ProfileSlot>(0);
  const slots: { id: ProfileSlot; label: string }[] = [
    { id: 0, label: t("profile.slot", { slot: 1 }) },
    { id: 1, label: t("profile.slot", { slot: 2 }) },
    { id: 2, label: t("profile.slot", { slot: 3 }) },
  ];

  return (
    <section className="profile-editor" aria-labelledby="profile-editor-title">
      <div className="profile-editor-heading">
        <div>
          <p className="status-label">{t("profile.eyebrow")}</p>
          <h2 id="profile-editor-title">{t("profile.title")}</h2>
        </div>
      </div>

      <label className="profile-nickname-field">
        {t("profile.nickname")}
        <input
          type="text"
          maxLength={MAX_PROFILE_NICKNAME_LENGTH}
          value={profile.nickname}
          disabled={guest}
          onChange={(event) => onChange({ ...profile, nickname: event.target.value })}
        />
      </label>

      <div className="profile-slot-picker" role="tablist" aria-label={t("profile.slotPicker")}>
        {slots.map((slot) => (
          <button
            key={slot.id}
            type="button"
            role="tab"
            aria-selected={activeSlot === slot.id}
            className={activeSlot === slot.id ? "profile-slot-active" : ""}
            onClick={() => setActiveSlot(slot.id)}
          >
            <span className="profile-tile-icon" aria-hidden="true">
              <ProfileTile id={simulation?.equipment[slot.id] ?? tileForSlot(profile, slot.id)} />
            </span>
            {slot.label}
          </button>
        ))}
      </div>

      {simulation && <button className="text-action" onClick={() => clearSimulationSlot(activeSlot)}>Restore saved tile in slot {activeSlot + 1}</button>}
      {simulation && <div className="profile-tile-picker" aria-label="Unlocked achievement tiles">{simulationTiles(simulation).map((tile) => <button key={tile.id} aria-label={`Equip ${tile.label} in slot ${activeSlot + 1}`} onClick={() => equipSimulationTile(activeSlot, tile.id)}><ProfileTile id={tile.id} /></button>)}</div>}
      <div className="profile-tile-picker" aria-label={t("profile.chooseTile", { slot: activeSlot + 1 })}>
        {[...PROFILE_TILE_OPTIONS, ...(founderTileUnlocked ? [FOUNDER_PROFILE_TILE_OPTION] : []), ...(friendTileUnlocked ? [FRIEND_PROFILE_TILE_OPTION] : [])].map((option) => {
          const selected = tileForSlot(profile, activeSlot) === option.id;
          return (
            <button
              type="button"
              key={option.id}
              className={selected ? "profile-tile-option-selected" : ""}
              aria-label={t("profile.useTile", { tile: option.label, slot: activeSlot + 1 })}
              aria-pressed={selected}
              title={option.label}
              onClick={() => onChange(updateSlot(profile, activeSlot, option.id))}
            >
              <ProfileTile id={option.id} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function ProfileTile({ id }: { id: string }) {
  if (id === "friend-of-mahjong") return <span className="friend-cosmetic-tile" role="img" aria-label="Friend of Mahjong tile"><span>友</span><small>8</small></span>;
  const label = simulationTileLabel(id);
  return label ? <span className="achievement-tile-face" role="img" aria-label={label}>{label}</span> : <TileFace id={id} size="sm" />;
}
