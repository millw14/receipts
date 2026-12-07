import { describe, expect, it } from "vitest";
import { healthError } from "./http";

// r18 H18-06: /api/health answers a code for a failed check, never the error's own words.
describe("healthError", () => {
  it("maps the measured PGlite failure (a data dir that is a file) to misconfigured, without its path", () => {
    const e = Object.assign(new Error("EEXIST: file already exists, mkdir '/Users/someone/data/notadir'"), { code: "EEXIST" });
    const out = healthError(e);
    expect(out).toBe("misconfigured");
    expect(JSON.stringify({ error: out })).not.toContain("/Users/");
  });

  it("maps timeouts by name, code or words", () => {
    expect(healthError(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }))).toBe("timeout");
    expect(healthError(Object.assign(new Error("x"), { name: "AbortError" }))).toBe("timeout");
    expect(healthError(Object.assign(new Error("connect"), { code: "ETIMEDOUT" }))).toBe("timeout");
  });

  it("maps a host that does not answer to unreachable", () => {
    expect(healthError(Object.assign(new Error("Phoenix API unreachable (fetch failed)"), { status: 503 }))).toBe("unreachable");
    expect(healthError(Object.assign(new Error("connect ECONNREFUSED 10.0.0.1:5432"), { code: "ECONNREFUSED" }))).toBe("unreachable");
    expect(healthError(new TypeError("fetch failed"))).toBe("unreachable");
  });

  it("maps a database the credentials cannot open to misconfigured", () => {
    expect(healthError(new Error('password authentication failed for user "app"'))).toBe("misconfigured");
  });

  it("answers a plain code for anything else, a non-Error included", () => {
    expect(healthError(new Error("something odd at postgres://user:pw@host/db"))).toBe("error");
    expect(healthError("boom")).toBe("error");
    expect(healthError(null)).toBe("error");
  });
});
