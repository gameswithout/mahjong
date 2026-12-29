import type { MouseEvent } from "react";

export function profileHref(username: string, base = import.meta.env.BASE_URL): string {
  const segment = username === "." || username === ".." ? `@${username}` : username;
  return `${base}${encodeURIComponent(segment)}`;
}

export function followLocalLink(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, "", event.currentTarget.href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
