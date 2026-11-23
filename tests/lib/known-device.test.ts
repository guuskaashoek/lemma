import { describe, expect, it } from "vitest";
import { signKnownDevice, verifyKnownDevice } from "@/lib/known-device-token";

const S = "test-secret-0123456789";

describe("known-device token", () => {
  it("verifies for the same address (any case)", () => {
    const v = signKnownDevice(S, "a@example.com");
    expect(verifyKnownDevice(S, "a@example.com", v)).toBe(true);
    expect(verifyKnownDevice(S, "A@Example.com", v)).toBe(true);
  });
  it("refuses another address, another secret, tampering and expiry", () => {
    const now = Date.now();
    const v = signKnownDevice(S, "a@example.com", now);
    expect(verifyKnownDevice(S, "b@example.com", v)).toBe(false);
    expect(verifyKnownDevice("other-secret", "a@example.com", v)).toBe(false);
    const [exp, sig] = v.split(".");
    expect(verifyKnownDevice(S, "a@example.com", `${Number(exp) + 1}.${sig}`)).toBe(false);
    expect(verifyKnownDevice(S, "a@example.com", v, Number(exp) + 1)).toBe(false);
  });
  it("refuses empty secret and junk", () => {
    expect(verifyKnownDevice("", "a@example.com", signKnownDevice("", "a@example.com"))).toBe(false);
    for (const junk of [undefined, "", "x", "1.2", "a".repeat(200), "9999999999999." + "A".repeat(43)]) {
      expect(verifyKnownDevice(S, "a@example.com", junk)).toBe(false);
    }
  });
});
