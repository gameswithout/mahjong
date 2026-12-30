export interface MatchParticipant { userId: string; displayName: string; isBot: boolean }
export interface MatchHistoryEntry {
 players?: MatchParticipant[];
  matchId: string;
  completedAt: string;
  mode: string;
  result: "Win" | "Loss" | "Draw" | "Neutral";
  winKind: string;
  winningTileId: string;
  rawTai: number;
  xpAwarded: number;
}

export class MatchHistoryError extends Error {
  constructor(
    readonly code: "unauthenticated" | "network" | "protocol",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "MatchHistoryError";
  }
}

function number(value: unknown): number {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : 0;
}

export async function getMatchHistory(
  accessToken: string,
  options: { url: string; namespace: string; fetchImpl?: typeof fetch },
): Promise<MatchHistoryEntry[]> {
  let response: Response;
  try {
    response = await (options.fetchImpl ?? fetch)(
      `${options.url.replace(/\/+$/, "")}/v1/namespaces/${encodeURIComponent(options.namespace)}/match-history?limit=30`,
      {
        cache: "no-store",
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      },
    );
  } catch (error) {
    throw new MatchHistoryError("network", "Match history could not be reached.", { cause: error });
  }
  if (response.status === 401) {
    throw new MatchHistoryError("unauthenticated", "Sign in again to see your match history.");
  }
  if (!response.ok) {
    throw new MatchHistoryError("network", `Match history request failed with HTTP ${response.status}.`);
  }
  let body: { matches?: unknown };
  try {
    body = await response.json() as { matches?: unknown };
  } catch (error) {
    throw new MatchHistoryError("protocol", "Match history returned an unexpected response.", {
      cause: error,
    });
  }
  if (!Array.isArray(body.matches)) return [];
  return body.matches.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const raw = value as Record<string, unknown>;
    const read = (snake: string, camel: string) => raw[snake] ?? raw[camel];
    const result = read("result", "result");
    if (result !== "Win" && result !== "Loss" && result !== "Draw" && result !== "Neutral") return [];
    return [{
      players: Array.isArray(raw.players) ? raw.players.flatMap((p: unknown) => {
        if (!p || typeof p !== "object") return [];
        const player = p as Record<string, unknown>;
        const userId = player.user_id ?? player.userId;
        if (typeof userId !== "string" || !userId) return [];
        return [{ userId, displayName: String(player.display_name ?? player.displayName ?? ""), isBot: player.is_bot === true || player.isBot === true || userId.startsWith("bot:") }];
      }) : undefined,
      matchId: String(read("match_id", "matchId") ?? ""),
      completedAt: String(read("completed_at", "completedAt") ?? ""),
      mode: String(read("mode", "mode") ?? "Mahjong"),
      result,
      winKind: String(read("win_kind", "winKind") ?? ""),
      winningTileId: String(read("winning_tile_id", "winningTileId") ?? ""),
      rawTai: number(read("raw_tai", "rawTai")),
      xpAwarded: number(read("xp_awarded", "xpAwarded")),
    } satisfies MatchHistoryEntry];
  });
}
