import { describe, expect, it } from "vitest";
import { labelShortcutK } from "./help-search";

describe("labelShortcutK — hint shortcut search sesuai platform", () => {
  it("Mac/iOS → ⌘K", () => {
    expect(labelShortcutK("MacIntel")).toBe("⌘K");
    expect(labelShortcutK("MacARM64")).toBe("⌘K");
    expect(labelShortcutK("iPhone")).toBe("⌘K");
    expect(labelShortcutK("iPad")).toBe("⌘K");
  });

  it("Windows/Linux/kosong → Ctrl+K", () => {
    expect(labelShortcutK("Win32")).toBe("Ctrl+K");
    expect(labelShortcutK("Linux x86_64")).toBe("Ctrl+K");
    expect(labelShortcutK("")).toBe("Ctrl+K");
  });
});
