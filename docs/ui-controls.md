# Menu UI conventions

- Use one neutral, rounded card per section. Expanding a menu never changes the card's border color or row height.
- Use a 24px section heading with 18px of space before its description. Avoid decorative eyebrow headings that repeat the section name.
- Use Title Case for short action labels: Play Casual, Start a Party, Copy Link. Keep supporting sentences in sentence case.
- The main play action uses `ui-hero`: solid gold, dark text, bold weight. Regular controls use a neutral border, subtle surface, light text, and medium weight. Gold also indicates progress and keyboard focus.
- Use `FloatingMenu` for contextual actions and short help panels. It positions a shared `ui-popover` within the viewport, dismisses on outside clicks/Escape, and supports arrow-key navigation. Never put revealed contextual actions into row layout.
- Friend lists stay bounded and scroll internally. Referral links use a shrinking input column and an intrinsically sized Copy Link button; neither may overlap the reward panel.

Menu icons use `MenuGlyph`: a hamburger for account/friend function menus, centered horizontal dots for contextual actions. SVG geometry avoids font baseline differences. All use the neutral control text color; gold is reserved for the hero action, progress, and focus. Settings has one lobby entry point in the account menu and uses the same green surfaces and compact neutral controls.
