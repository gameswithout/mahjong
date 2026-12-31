import { useEffect, useRef, useState } from "react";

/** Shared overflow measurement for bounded lists; cues appear only when needed. */
export function useEmbeddedScroll(resetKey: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ up: false, down: false, overflow: false });
  const measure = () => {
    const node = ref.current;
    if (!node) return;
    const next = { up: node.scrollTop > 2, down: node.scrollTop + node.clientHeight < node.scrollHeight - 2, overflow: node.scrollHeight > node.clientHeight + 2 };
    setBounds(previous => previous.up === next.up && previous.down === next.down && previous.overflow === next.overflow ? previous : next);
  };
  useEffect(() => {
    measure();
    const node = ref.current;
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    if (node) { observer?.observe(node); Array.from(node.children).forEach(child => observer?.observe(child)); }
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [resetKey]);
  const scroll = (direction: number) => ref.current?.scrollBy({ top: direction * ref.current.clientHeight * .75, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return { ref, bounds, measure, scroll };
}
export function ScrollControls({ state, label }: { state: ReturnType<typeof useEmbeddedScroll>; label: string }) {
  if (!state.bounds.overflow) return null;
  return <div className="embedded-scroll-controls"><button type="button" aria-label={`Scroll ${label} up`} disabled={!state.bounds.up} onClick={() => state.scroll(-1)}>↑</button><button type="button" aria-label={`Scroll ${label} down`} disabled={!state.bounds.down} onClick={() => state.scroll(1)}>↓</button></div>;
}
