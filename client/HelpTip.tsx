import type { ReactNode } from "react";
import { FloatingMenu } from "./FloatingMenu";

/** Help always floats above the layout and shares menu dismissal/keyboard behavior. */
export function HelpTip({ label, children, iconOnly = false, className = "" }: {
  label: string; children: ReactNode; iconOnly?: boolean; className?: string;
}) {
  return <FloatingMenu className={`help-tip ${className}`} label={label} width={320}
    triggerClassName={iconOnly ? "ui-control-icon help-tip-icon" : "ui-control-text"}
    trigger={iconOnly ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7v1" /></svg> : label}>
    {children}
  </FloatingMenu>;
}
