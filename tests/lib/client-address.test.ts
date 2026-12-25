import { describe, expect, it } from "vitest";
import { visitorKey } from "@/lib/client-address";

describe("visitorKey", () => {
  it("keeps an IPv4 address", () => {
    expect(visitorKey("203.0.113.5")).toBe("203.0.113.5");
    expect(visitorKey("::ffff:203.0.113.5")).toBe("203.0.113.5");
  });
  it("counts an IPv6 /64 as one visitor", () => {
    const key = "2001:db8:1:2::/64";
    for (const ip of ["2001:db8:1:2::1", "2001:DB8:1:2:ffff::9", "2001:0db8:0001:0002:0:0:0:3", "2001:db8:1:2::1.2.3.4"]) {
      expect(visitorKey(ip)).toBe(key);
    }
    expect(visitorKey("2001:db8:1:3::1")).not.toBe(key);
    expect(visitorKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(visitorKey("::1")).toBe("0:0:0:0::/64");
    expect(visitorKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });
  it("puts everything else under one key", () => {
    for (const v of [null, undefined, "", "x".repeat(5000), "1.2.3.4, 5.6.7.8"]) expect(visitorKey(v)).toBe("unknown");
  });
});
