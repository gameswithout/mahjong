import { pendingReferral } from "./referrals";
import { useEffect, useRef, useState } from "react";
import { EmailCodeSignIn } from "./EmailCodeSignIn";
import { t, translateSource as tr } from "./i18n";

export function GuestPartySignIn({
  onRequestCode,
  onConfirm,
  title,
  description,
}: {
  title?: string;
  description?: string;
  onRequestCode: (email: string) => Promise<string>;
  onConfirm: (
    email: string,
    code: string,
    operationId: string,
    keepLoggedIn: boolean,
  ) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open)
      panel.current
        ?.querySelector<HTMLInputElement>('input[type="email"]')
        ?.focus();
    else if (wasOpen.current) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <section className="guest-party-signin" ref={panel}>
      {open ? (
        <>
          {pendingReferral() && <p className="friend-invite-rules">Joining through this invite will connect you with your inviter as friends, ready for party invites.</p>}
          <EmailCodeSignIn
            onRequestCode={async (email) => {
              setBusy(true);
              try {
                return await onRequestCode(email);
              } finally {
                setBusy(false);
              }
            }}
            onConfirm={async (...args) => {
              setBusy(true);
              try {
                await onConfirm(...args);
              } finally {
                setBusy(false);
              }
            }}
          />
          <button
            className="guest-party-cancel"
            type="button"
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            {t("common.cancel")}
          </button>
        </>
      ) : (
        <>
          <h2>{title ?? t("party.title")}</h2>
          <span className="guest-account-label">{t("auth.guestSession")}</span>
          <p>{tr(description ?? "Sign in to add friends and play Casual as a party.")}</p>
          <button
            ref={trigger}
            className="secondary-action"
            type="button"
            onClick={() => setOpen(true)}
          >
            {t("auth.signInEmail")}
          </button>
        </>
      )}
    </section>
  );
}
