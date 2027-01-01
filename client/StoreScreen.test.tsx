import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { StoreScreen } from "./StoreScreen";

it("labels the available checkout action Buy", () => {
  const html = renderToStaticMarkup(<StoreScreen state={{ status: "ready", pack: {
    sku: "og_founder_pack", owned: false, checkout_available: true, sandbox: false,
  } }} purchasing={false} onPurchase={vi.fn()} onRefresh={vi.fn()} onClose={vi.fn()} />);
  const host = document.createElement("div");
  host.innerHTML = html;
  expect(host.querySelector(".primary-action")?.textContent).toBe("Buy");
  expect(html).not.toContain("Buy with Xsolla");
});

it("keeps purchase states in a keyboard-accessible panel with retry and ownership feedback", () => {
  for (const state of [
    { status: "loading" as const },
    { status: "error" as const, message: "Checkout temporarily unavailable." },
    { status: "ready" as const, pack: { sku: "og_founder_pack", owned: true, checkout_available: true, sandbox: false } },
  ]) {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<StoreScreen embedded state={state} purchasing={false} onPurchase={vi.fn()} onRefresh={vi.fn()} onClose={vi.fn()} />);
    const panel = host.querySelector('.store-purchase-flow[role="region"]')!;
    expect(panel.getAttribute("tabindex")).toBe("0");
    expect(panel.getAttribute("aria-labelledby")).toBe("founder-pack-title");
    expect(host.querySelector(".founder-pack-art .tile-face")).not.toBeNull();
    if (state.status === "loading") expect(panel.getAttribute("aria-busy")).toBe("true");
    if (state.status === "error") {
      expect(panel.querySelector('[role="alert"]')?.textContent).toContain(state.message);
      expect(panel.querySelector("button")?.textContent).toBe("Retry");
    }
    if (state.status === "ready") {
      expect(panel.textContent).toContain("your Founder tile is unlocked");
      expect(panel.querySelector(".primary-action")).toBeNull();
    }
  }
});
