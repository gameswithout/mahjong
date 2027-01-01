import { InventoryItemCard } from "./InventoryItemCard";
import { ProfileTile } from "./ProfileTile";
export { ProfileTile } from "./ProfileTile";
import { ScrollControls, useEmbeddedScroll } from "./EmbeddedScroll";
import { clearSimulationSlot, equipSimulationTile, simulationTiles, useProgressionSimulation } from "./progression-simulator";
import { useState } from "react";

import {
  MAX_PROFILE_NICKNAME_LENGTH,
  FOUNDER_PROFILE_TILE_OPTION,
  FRIEND_PROFILE_TILE_OPTION,
  PROFILE_TILE_OPTIONS,
  type PlayerProfileConfig,
  type ProfileTileOption,
} from "./player-profile";
import { t, translateSource as tr } from "./i18n";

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

function updateSlot(
  profile: PlayerProfileConfig,
  slot: ProfileSlot,
  tileId: string,
): PlayerProfileConfig {
  const tileSlotIds: [string, string, string] = [...profile.tileSlotIds];
  tileSlotIds[slot] = tileId;
  return { ...profile, tileSlotIds };
}

const TRADITIONAL_GROUPS = [
  { id: "characters", name: "Characters", includes: (id: string) => id.startsWith("characters-") },
  { id: "bamboo", name: "Bamboo", includes: (id: string) => id.startsWith("bamboo-") },
  { id: "dots", name: "Dots", includes: (id: string) => id.startsWith("dots-") },
  { id: "honors", name: "Winds & Dragons", includes: (id: string) => id.startsWith("wind-") || id.startsWith("dragon-") },
  { id: "flowers", name: "Flowers", includes: (id: string) => id.startsWith("flower-") },
];

export function PlayerProfileEditor({ profile, guest, onChange, onClose, founderTileUnlocked = false, friendTileUnlocked = false }: {
  profile: PlayerProfileConfig;
  guest: boolean;
  onChange: (profile: PlayerProfileConfig) => void;
  onClose?: () => void;
  founderTileUnlocked?: boolean;
  friendTileUnlocked?: boolean;
}) {
  const simulation = useProgressionSimulation();
  const savedPreview = (): PlayerProfileConfig => ({ ...profile, tileSlotIds: profile.tileSlotIds.map((id, index) => simulation?.equipment[index] ?? id) as PlayerProfileConfig["tileSlotIds"] });
  const [draft, setDraft] = useState(savedPreview);
  const [activeSlot, setActiveSlot] = useState<ProfileSlot>(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("inventory");
  const earned: ProfileTileOption[] = [
    ...(founderTileUnlocked ? [FOUNDER_PROFILE_TILE_OPTION] : []),
    ...(friendTileUnlocked ? [FRIEND_PROFILE_TILE_OPTION] : []),
    ...(simulation ? simulationTiles(simulation).map(tile => ({ id: tile.id, label: tile.label })) : []),
  ];
  const matches = (option: ProfileTileOption) => option.label.toLowerCase().includes(query.trim().toLowerCase());
  const groups = [
    ...(category === "inventory" && earned.length ? [{ id: "earned", name: "Earned tiles", items: earned.filter(matches) }] : []),
    ...(category === "base" ? TRADITIONAL_GROUPS.map(group => ({ ...group, items: PROFILE_TILE_OPTIONS.filter(option => group.includes(option.id) && matches(option)) })) : []),
  ].filter(group => group.items.length);
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);
  const scroll = useEmbeddedScroll(`${category}:${query}:${earned.map(tile => tile.id).join(",")}`);

  function switchCollection(value: string) {
    setCategory(value);
    setQuery("");
    if (scroll.ref.current) scroll.ref.current.scrollTop = 0;
  }

  function save() {
    const tileSlotIds = [...draft.tileSlotIds] as PlayerProfileConfig["tileSlotIds"];
    if (simulation) {
      for (const slot of [0, 1, 2] as const) {
        if (earned.some(tile => tile.id === tileSlotIds[slot] && tile.id.startsWith("preview-achievement:"))) {
          equipSimulationTile(slot, tileSlotIds[slot]);
          tileSlotIds[slot] = profile.tileSlotIds[slot];
        } else clearSimulationSlot(slot);
      }
    }
    const next = { ...draft, nickname: guest ? profile.nickname : draft.nickname.trim() || profile.nickname, tileSlotIds };
    if (next.nickname !== profile.nickname || next.tileSlotIds.some((id, index) => id !== profile.tileSlotIds[index])) onChange(next);
    onClose?.();
  }

  function cancel() { setDraft(savedPreview()); onClose?.(); }

  function tileButton(option: ProfileTileOption, earnedTile = false) {
    const selected = draft.tileSlotIds[activeSlot] === option.id;
    if (earnedTile) return <InventoryItemCard key={option.id} id={option.id} name={option.id === "founder-og" ? "OG Founder profile tile" : option.label} equipped={draft.tileSlotIds.includes(option.id)} selected={selected} title={option.label} label={option.id.startsWith("preview-achievement:") ? `Equip ${option.label} in slot ${activeSlot + 1}` : t("profile.useTile", { tile: option.label, slot: activeSlot + 1 })} onSelect={() => setDraft(updateSlot(draft, activeSlot, option.id))} />;
    return <button type="button" key={option.id} className={`profile-collection-tile${selected ? " is-selected" : ""}`} aria-label={option.id.startsWith("preview-achievement:") ? `Equip ${option.label} in slot ${activeSlot + 1}` : t("profile.useTile", { tile: option.label, slot: activeSlot + 1 })} aria-pressed={selected} title={option.label} onClick={() => setDraft(updateSlot(draft, activeSlot, option.id))}>
      <span className="profile-collection-art" aria-hidden="true"><ProfileTile id={option.id} /></span>
    </button>;
  }

  return <section className="profile-editor profile-editor-v2" aria-labelledby="profile-editor-title">
    <header className="profile-editor-heading"><h2 id="profile-editor-title">{tr("Customize Profile")}</h2></header>
    <div className="profile-editor-summary">
      <div className="profile-live-preview" aria-label={tr("Profile preview")}>
        <div className="profile-preview-slots" role="group" aria-label={t("profile.slotPicker")}>
          {([0, 1, 2] as const).map(slot => <button type="button" key={slot} className={`profile-preview-slot${activeSlot === slot ? " is-active" : ""}`} aria-label={t("profile.slot", { slot: slot + 1 })} title={t("profile.slot", { slot: slot + 1 })} aria-pressed={activeSlot === slot} onClick={() => setActiveSlot(slot)}><span className="profile-tile-icon" aria-hidden="true"><ProfileTile id={draft.tileSlotIds[slot]} /></span></button>)}
        </div>
        <span className="profile-nickname">{draft.nickname || profile.nickname}</span>
      </div>
      <label className="profile-nickname-field">{t("profile.nickname")}<input type="text" maxLength={MAX_PROFILE_NICKNAME_LENGTH} value={draft.nickname} disabled={guest} onChange={event => setDraft({ ...draft, nickname: event.target.value })} /></label>
    </div>
    <div className="profile-collection-toolbar">
      <div className="profile-collection-tabs" role="tablist" aria-label={tr("Profile tile collections")}>
        {[{ id: "inventory", label: "Inventory" }, { id: "base", label: "Base Tiles" }].map((tab, index) => <button type="button" role="tab" key={tab.id} id={`profile-collection-tab-${tab.id}`} aria-controls="profile-tile-panel" aria-selected={category === tab.id} tabIndex={category === tab.id ? 0 : -1} onClick={() => switchCollection(tab.id)} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? "inventory" : event.key === "End" ? "base" : index === 0 ? "base" : "inventory";
          switchCollection(next);
          document.getElementById(`profile-collection-tab-${next}`)?.focus();
        }}>{tr(tab.label)}</button>)}
      </div>
      <span className="profile-collection-count">{count} {tr(category === "inventory" ? count === 1 ? "item" : "items" : "tiles")} · {t("profile.slot", { slot: activeSlot + 1 })}</span>
      <label className="profile-tile-search"><span className="visually-hidden">{tr("Search tiles")}</span><input type="search" value={query} placeholder={tr("Search tiles")} onChange={event => { setQuery(event.target.value); if (scroll.ref.current) scroll.ref.current.scrollTop = 0; }} /></label>
    </div>
    <div className="profile-collection-body" id="profile-tile-panel" role="tabpanel" aria-labelledby={`profile-collection-tab-${category}`}>
      <div ref={scroll.ref} className={`profile-collection-scroll embedded-scroll${scroll.bounds.up ? " can-scroll-up" : ""}${scroll.bounds.down ? " can-scroll-down" : ""}`} tabIndex={0} role="region" aria-label={tr("Profile tile collection")} onScroll={scroll.measure}><div>
        {groups.map(group => <section key={group.id} className="profile-tile-group" aria-labelledby={`profile-group-${group.id}`}><h3 className={group.id === "earned" ? "visually-hidden" : undefined} id={`profile-group-${group.id}`}>{tr(group.name)}</h3><div className={group.id === "earned" ? "profile-earned-grid inventory-grid" : "profile-traditional-row"}>{group.items.map(option => tileButton(option, group.id === "earned"))}</div></section>)}
        {!count && <p className="journey-empty">{tr(category === "inventory" && !query.trim() ? "Your earned tiles will appear here." : "No tiles match your search.")}</p>}
      </div></div>
      <ScrollControls state={scroll} label="profile tiles" />
    </div>
    <footer className="profile-editor-footer"><button type="button" className="secondary-action ui-control" onClick={cancel}>{tr("Cancel")}</button><button type="button" className="secondary-action ui-control" onClick={save}>{tr("Save Profile")}</button></footer>
  </section>;
}
