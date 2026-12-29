import { useEffect, useRef, useState } from "react";
import { XsollaEmailError } from "./xsolla-email";
import { IamAuthError } from "./iam";

export function EmailCodeSignIn({ onRequestCode, onConfirm }: {
  onRequestCode: (email: string) => Promise<string>;
  onConfirm: (email: string, code: string, operationId: string, keepLoggedIn: boolean) => Promise<void>;
}) {
  const [keepLoggedIn, setKeepLoggedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [operationId, setOperationId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<"send" | "verify">("send");
  const [resendAt, setResendAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [notice, setNotice] = useState("");
  const working = useRef(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!resendAt) return;
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  useEffect(() => {
    if (operationId && !busy) codeInput.current?.focus();
  }, [operationId, busy]);

  async function submit(resend = false) {
    if (working.current || (resend && Date.now() < resendAt)) return;
    working.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const requesting = !operationId || resend;
    setPendingAction(requesting ? "send" : "verify");
    try {
      if (requesting) {
        const address = email.trim();
        const nextOperation = await onRequestCode(address);
        setEmail(address);
        setOperationId(nextOperation);
        setCode("");
        setResendAt(Date.now() + 30000);
        setSecondsLeft(30);
        setNotice(resend ? "A new code has been sent. Use the latest email." : "Code sent. Check your inbox.");
      } else {
        await onConfirm(email, code.replace(/\s/g, ""), operationId, keepLoggedIn);
      }
    } catch (failure) {
      setError(failure instanceof XsollaEmailError || failure instanceof IamAuthError ? failure.message : "Email sign-in failed. Please try again.");
    } finally {
      working.current = false;
      setBusy(false);

    }
  }

  return <section className="email-auth-panel" aria-labelledby="email-code-title">
    <div className="email-auth-step" aria-label={operationId ? "Step 2 of 2" : "Step 1 of 2"}>
      <span className="email-auth-step-active" /><span className={operationId ? "email-auth-step-active" : ""} />
      <span>{operationId ? "02 / VERIFY EMAIL" : "01 / YOUR EMAIL"}</span>
    </div>
    <h2 id="email-code-title">{operationId ? "Check your email" : "Your seat is waiting"}</h2>
    <p className="email-auth-intro">{operationId ? "Enter the one-time code sent to" : "Sign in or create an account with your email. No password to remember."}</p>
    {operationId && <div className="email-auth-destination"><strong>{email}</strong><button className="email-auth-link" type="button" disabled={busy} aria-label="Use another email" onClick={() => {
      setOperationId(null); setCode(""); setError(""); setNotice("");
      window.setTimeout(() => emailInput.current?.focus(), 0);
    }}>Change</button></div>}
    <form className="email-auth-form" aria-busy={busy} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      {!operationId ? <>
        <label htmlFor="email-code-address">Email address</label>
        <input ref={emailInput} className="session-input" id="email-code-address" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" required disabled={busy} value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} aria-describedby={error ? "email-auth-error" : undefined} />
      </> : <>
        <label htmlFor="email-one-time-code">Verification code</label>
        <input ref={codeInput} className="session-input email-auth-code" id="email-one-time-code" name="verification-code" type="text" inputMode="numeric" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} pattern="[0-9]*" enterKeyHint="go" placeholder="Enter code" required disabled={busy} value={code} onChange={(event) => { setCode(event.target.value.replace(/\s/g, "")); setError(""); }} aria-invalid={error ? true : undefined} aria-describedby={`email-code-hint${error ? " email-auth-error" : ""}`} />
        <p id="email-code-hint" className="email-auth-hint">You can paste the code directly from your email.</p>
      </>}
      {error && <p id="email-auth-error" className="session-error" role="alert">{error}</p>}
      {operationId && <div className="email-auth-remember"><label className="email-auth-checkbox-label"><input type="checkbox" checked={keepLoggedIn} disabled={busy} onChange={(event) => setKeepLoggedIn(event.target.checked)} /> Keep me logged in</label><p>On this browser for up to 30 days. Use on a personal device.</p></div>}
      <button className="primary-action email-auth-submit" type="submit" disabled={busy}>{busy ? (pendingAction === "verify" ? "Verifying…" : "Sending code…") : operationId ? "Verify and continue" : "Send email code"}<span aria-hidden="true"> →</span></button>
      <p className="sr-only" role="status">{notice}</p>
      {operationId && <div className="email-auth-resend"><span>Didn’t get an email?</span><button className="email-auth-link" type="button" disabled={busy || secondsLeft > 0} onClick={() => { void submit(true); }}>{secondsLeft > 0 ? `Resend in ${secondsLeft}s` : "Request a new code"}</button><p>Check your spam folder, or use Change above to check your address.</p></div>}
    </form>
  </section>;
}
