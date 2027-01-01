import { ProfileTile } from "./ProfileTile";
import { translateSource as tr } from "./i18n";

export function InventoryItemCard({ id, name, equipped = false, selected = false, title, label, onSelect }: {
  id: string;
  name: string;
  equipped?: boolean;
  selected?: boolean;
  title?: string;
  label?: string;
  onSelect?: () => void;
}) {
  const className = `journey-cosmetic inventory-item${selected ? " is-selected" : ""}`;
  const content = <>
    <span className="inventory-item-art" aria-hidden="true" data-artwork-id={`cosmetic-${id}`}>
      {id === "founder-og" || id === "friend-of-mahjong" || id.startsWith("preview-achievement:") ? <ProfileTile id={id} /> : <span className="achievement-tile-face">{name}</span>}
    </span>
    {onSelect ? <span className="inventory-item-name">{tr(name)}</span> : <h3>{tr(name)}</h3>}
    {equipped && <span className="inventory-equipped">{tr("Equipped")}</span>}
  </>;
  return onSelect
    ? <button type="button" className={className} title={title} aria-label={label ?? tr(name)} aria-pressed={selected} onClick={onSelect}>{content}</button>
    : <article className={className} title={title}>{content}</article>;
}
