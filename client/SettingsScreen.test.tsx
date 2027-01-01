import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SettingsScreen } from "./SettingsScreen";
import { DEFAULT_PLAYER_SETTINGS } from "./settings";

describe("SettingsScreen", () => {
  it("keeps player preferences and sync status without duplicate account or developer controls", () => {
    const markup = renderToStaticMarkup(
      <SettingsScreen
        settings={{
          ...DEFAULT_PLAYER_SETTINGS,
          showTutorial: false,
          optionalAnalyticsConsent: false,
          tableLayoutOutlines: false,
        }}
        syncStatus="ready"
        onSettingsChange={vi.fn()}
        onClose={vi.fn()}
        onRetry={vi.fn()}
      />,
    );

    expect(markup).toContain("Show Learn section");
    expect(markup).toContain("Display language");
    expect(markup).toContain("Simplified Chinese");
    expect(markup).toContain("Traditional Chinese");
    expect(markup).toContain("Share optional gameplay analytics");
    expect(markup).toContain("Show Learning HUD");
    expect(markup).toContain("Auto-pass when Pass is the only action");
    // Auto-pass is a delay, not a switch: every offered wait has to be here,
    // including the off that is the default.
    expect(markup).toContain('value="off"');
    expect(markup).toContain(">1s</option>");
    expect(markup).toContain(">3s</option>");
    expect(markup).toContain(">5s</option>");
    expect(markup).toContain("Guide");
    expect(markup).toContain("Actions Feed");
    expect(markup).toContain("Learning</option>");
    expect(markup).toContain(">Fast</option>");
    expect(markup).not.toContain("Sign Out");
    expect(markup).not.toContain("UI debug mode");
    expect(markup).not.toContain("settings-rules-title");
    expect(markup).toContain("Settings saved to your account.");
    expect(markup).not.toContain('checked=""');
  });
});
