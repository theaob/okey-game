import { describe, expect, it } from "vitest";
import { privacyPage } from "./privacy";

describe("privacy page", () => {
  it("shows the contact email when set, escaped", () => {
    expect(privacyPage("en", "a@b.co")).toContain('href="mailto:a@b.co"');
    expect(privacyPage("tr", "<x>")).not.toContain("<x>");
  });
  it("falls back to the Play page contact", () => {
    expect(privacyPage("en", undefined)).toContain("Google Play page");
    expect(privacyPage("tr", undefined)).toContain("Google Play sayfasındaki");
  });
});
