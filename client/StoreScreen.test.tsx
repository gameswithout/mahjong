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
