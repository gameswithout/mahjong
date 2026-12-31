import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ScrollControls, useEmbeddedScroll } from "./EmbeddedScroll";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it("shows arrows only for overflow and updates boundaries after scrolling and filtering", () => {
  function Fixture({ count }: { count: number }) {
    const state = useEmbeddedScroll(count);
    return <><div ref={state.ref} onScroll={state.measure}>Items: {count}</div><ScrollControls state={state} label="items" /></>;
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<Fixture count={1} />));
  const region = host.firstElementChild as HTMLDivElement;
  let height = 400;
  Object.defineProperties(region, { clientHeight: { get: () => 100 }, scrollHeight: { get: () => height } });
  region.scrollBy = vi.fn();
  act(() => root.render(<Fixture count={10} />));
  const [up, down] = host.querySelectorAll("button");
  expect(up.disabled).toBe(true);
  expect(down.disabled).toBe(false);
  act(() => down.click());
  expect(region.scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 75 }));
  act(() => { region.scrollTop = 300; region.dispatchEvent(new Event("scroll")); });
  expect(up.disabled).toBe(false);
  expect(down.disabled).toBe(true);
  height = 100;
  act(() => root.render(<Fixture count={1} />));
  expect(host.querySelector("button")).toBeNull();
  act(() => root.unmount());
});
