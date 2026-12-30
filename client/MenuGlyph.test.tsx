import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MenuGlyph } from "./MenuGlyph";

it("uses font-independent, vertically centered geometry for both menu controls", () => {
  const node = document.createElement("div");
  node.innerHTML = renderToStaticMarkup(<><MenuGlyph /><MenuGlyph variant="more" /></>);
  expect(node.querySelectorAll("svg[aria-hidden=true]")).toHaveLength(2);
  expect(node.querySelector('[data-menu-glyph="menu"] path')?.getAttribute("d")).toContain("M5 12h14");
  expect([...node.querySelectorAll("circle")].map(circle => circle.getAttribute("cy"))).toEqual(["12", "12", "12"]);
});
