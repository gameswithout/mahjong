import { useEffect, useState, type ReactNode } from "react";
import { App } from "./App";
import { followLocalLink } from "./public-profile-route";
import { t } from "./i18n";

export function AppRouter({ renderGame = () => <App /> }: { renderGame?: () => ReactNode }) {
  const readPath = () => window.location.pathname.slice(import.meta.env.BASE_URL.length);
  const [path, setPath] = useState(readPath);
  const isGame = path === "" || path === "index.html";
  const [gameMounted, setGameMounted] = useState(isGame);
  useEffect(() => {
    const update = () => { const next = readPath(); setPath(next); if (!next || next === "index.html") setGameMounted(true); };
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  // Keep the game mounted during profile visits so in-memory sign-in survives Back.
  return <>
    {gameMounted && <div hidden={!isGame}>{renderGame()}</div>}
    {!isGame && <main className="public-profile-page">
      <a href={import.meta.env.BASE_URL} onClick={followLocalLink}>{t("common.backToLobby")}</a>
    </main>}
  </>;
}
