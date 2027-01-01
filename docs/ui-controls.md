# Menu UI conventions

- Use one neutral, rounded card per section. Expanding a menu never changes the card's border color or row height.
- Use a 24px section heading with 18px of space before its description. Avoid decorative eyebrow headings that repeat the section name.
- Use Title Case for short action labels: Play Casual, Start a Party, Copy Link. Keep supporting sentences in sentence case.
- The main play action uses `ui-hero`: solid gold, dark text, bold weight. Regular controls use a neutral border, subtle surface, light text, and medium weight. Gold also indicates progress and keyboard focus.
- Use `FloatingMenu` for contextual actions and short help panels. It positions a shared `ui-popover` within the viewport, dismisses on outside clicks/Escape, and supports arrow-key navigation. Never put revealed contextual actions into row layout.
- Friend lists stay bounded and scroll internally. Referral links use a shrinking input column and an intrinsically sized Copy Link button; neither may overlap the reward panel.

Menu icons use `MenuGlyph`: a hamburger for account/friend function menus, centered horizontal dots for contextual actions. SVG geometry avoids font baseline differences. All use the neutral control text color; gold is reserved for the hero action, progress, and focus. Settings has one lobby entry point in the account menu and uses the same green surfaces and compact neutral controls.

## Help tips

Use `HelpTip` for short explanations (category definitions, achievement metadata, and rules terminology). Use a neutral labeled button where the topic needs a name, or the shared info-circle beside a heading. Keep explanations short. The panel floats over content with a 320px maximum width, viewport bounds, neutral green surface, and body text. Opening it must never resize a card or row. Outside click, Escape, page scrolling, and opening another tip dismiss it. Keep focus visible and retain an accessible label for icon-only triggers. Use a dialog or dedicated page for longer workflows rather than putting forms into a help tip.

Journey overview cards use the same order: category + explanation, primary metric, Latest Achievement, Next Achievement. Achievement marks share the outlined tile/diamond language with the collection list. Unavailable tracking stays a dash; no earned achievement is inferred from an unavailable rating.

Achievement detail triggers sit in a fixed-size row action slot so opening and closing a popover does not move the trigger. Implemented cosmetic rewards include a tile preview and explicit claim state. Eligibility and claim persistence are separate server fields; only a confirmed claim enables equip. Journey and category badges count earned, unclaimed implemented rewards. Friend of Mahjong can also be claimed from Invite Friends. Proposed definitions and unimplemented cosmetic eligibility never create claim badges.

## Embedded scrolling

Use `useEmbeddedScroll` and `ScrollControls` for bounded lists (Friends, Notifications, Journey). Short lists fit naturally without scroll controls. When content exceeds its height limit, show the native scrollbar rail, a subtle fade only at edges with more content, and neutral up/down icon buttons below the list. Disable an arrow at its boundary. Do not add scrolling instructions or gold decoration. Keep search, titles, filters, and actions outside the scrolling body. Regions must be keyboard-focusable and named; preserve native wheel/touch/keyboard behavior, contain overscroll, and respect reduced motion. Re-measure on content changes and resize so cues also disappear after filtering to a short list.

Clicking a notification body marks only that message read, without closing the panel or activating its action. Enter/Space on the focused bubble does the same. Explicit actions also mark it read; merely opening the panel does not.

## Profile customization

Use a large, viewport-bounded dialog with a fixed three-tile-and-name preview, nickname field, collection tabs/search, and Save/Cancel footer. Only the collection body scrolls, using the shared embedded-scroll cues and controls. Inventory reuses the same item-card component, artwork size, spacing, and equipped badge as the main Inventory tab; Base Tiles groups Characters, Bamboo and Dots into separate 1–9 rows, followed by Winds & Dragons and Flowers. Tabs support arrow keys and Home/End. Keep edits local to the dialog until Save Profile. Cancel, X and Escape discard the draft, including simulation equipment. Use a neutral SVG close control and return focus to the opening control.
