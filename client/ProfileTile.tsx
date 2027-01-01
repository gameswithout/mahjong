import { TileFace } from "./TileFace";
import { simulationTileLabel } from "./progression-simulator";

export function ProfileTile({ id }: { id: string }) {
  if (id === "friend-of-mahjong") return <span className="friend-cosmetic-tile" role="img" aria-label="Friend of Mahjong tile"><span>友</span><small>8</small></span>;
  const label = simulationTileLabel(id);
  return label ? <span className="achievement-tile-face" role="img" aria-label={label}>{label}</span> : <TileFace id={id} size="sm" />;
}
