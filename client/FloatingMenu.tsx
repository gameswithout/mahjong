import { MenuGlyph } from "./MenuGlyph";
import { useEffect, useRef, useState, type ReactNode } from "react";

// Shared, viewport-positioned popover: opening a control never changes layout.
export function FloatingMenu({ label, trigger = <MenuGlyph variant="more" />, children, className = "", panelClassName = "", triggerClassName = "", width = 200 }: {
  label: string; trigger?: ReactNode; children: ReactNode; className?: string;
  panelClassName?: string; triggerClassName?: string; width?: number;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  useEffect(() => {
    const dismiss = (event: Event) => {
      if (ref.current?.contains(event.target as Node)) return;
      if (ref.current) ref.current.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => { document.removeEventListener("pointerdown", dismiss); window.removeEventListener("resize", dismiss); window.removeEventListener("scroll", dismiss, true); };
  }, []);
  return <details ref={ref} className={`ui-menu ${className}`} onToggle={event => {
    const expanded = event.currentTarget.open;
    setOpen(expanded);
    if (!expanded) return;
    document.querySelectorAll<HTMLDetailsElement>(".ui-menu[open]").forEach(other => { if (other !== ref.current) other.open = false; });
    const rect = event.currentTarget.querySelector("summary")!.getBoundingClientRect();
    const height = Math.min(panelRef.current?.offsetHeight || 160, window.innerHeight - 16);
    const measuredWidth = Math.min(width, window.innerWidth - 16);
    setPosition({ top: rect.bottom + 8 + height <= window.innerHeight - 8 ? rect.bottom + 8 : Math.max(8, rect.top - height - 8), left: Math.max(8, Math.min(rect.right - measuredWidth, window.innerWidth - measuredWidth - 8)) });
  }} onKeyDown={event => {
    if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); }
    if (event.currentTarget.open && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      const items = [...event.currentTarget.querySelectorAll<HTMLElement>(".ui-popover button:not(:disabled), .ui-popover a")];
      if (!items.length) return;
      event.preventDefault();
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (current + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
      items[next].focus();
    }
  }}>
    <summary className={`ui-control ${triggerClassName || "ui-control-icon"}`} aria-label={label} aria-expanded={open}>{trigger}</summary>
    <div ref={panelRef} className={`ui-popover ${panelClassName}`} style={{ ...position, width: `min(${width}px, calc(100vw - 16px))` }}>{children}</div>
  </details>;
}
