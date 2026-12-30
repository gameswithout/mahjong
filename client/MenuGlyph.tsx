/** Shared geometry keeps menu symbols centered regardless of font metrics. */
export function MenuGlyph({ variant = "menu" }: { variant?: "menu" | "more" }) {
  return <svg className="menu-glyph" data-menu-glyph={variant} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
    {variant === "menu" ? <path d="M5 6h14M5 12h14M5 18h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /> : <g fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></g>}
  </svg>;
}
