import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

/*
  Who the sign-in throttle thinks is calling.

  `limitLoginAttempts` counts attempts per `req.ip`. Behind a reverse proxy
  that is the proxy's own address unless Express's `trust proxy` is set, so
  every caller on the internet shares one budget and the first flood locks
  everyone out. TRUST_PROXY_HOPS is what sets it.

  The reason it is a hop count and not true/false is the thing worth pinning,
  and the last describe below measures it rather than asserting it in prose:
  `trust proxy: true` believes the whole X-Forwarded-For header, so a caller
  who writes their own is believed, gets a different `req.ip` on every request
  and therefore a fresh allowance each time. That does not weaken the throttle,
  it removes it. A count takes the nth entry from the right — the one the proxy
  appended — which a caller cannot push past by adding more of their own.
*/

/*
  Two of these import `src/app`, which pulls in the Prisma client and every
  router. That costs well over vitest's default 5 seconds on a loaded machine,
  and this file timed out on its first run for exactly that reason. The budget
  is stated here rather than per case, following errorHandlerEnvironments.
*/
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

async function loadEnv(value: string | undefined) {
  vi.resetModules();
  if (value === undefined) vi.stubEnv("TRUST_PROXY_HOPS", "");
  else vi.stubEnv("TRUST_PROXY_HOPS", value);

  return import("../src/lib/env");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("how many proxies the server is told to trust", () => {
  it("trusts none when nothing is set, so req.ip is the socket address", async () => {
    const { env } = await loadEnv(undefined);

    expect(env.trustProxyHops).toBe(0);
  });

  it("takes a whole number of proxies", async () => {
    expect((await loadEnv("0")).env.trustProxyHops).toBe(0);
    expect((await loadEnv("1")).env.trustProxyHops).toBe(1);
    expect((await loadEnv("2")).env.trustProxyHops).toBe(2);

    /// Surrounding space is a copy-and-paste artefact, not a different answer.
    expect((await loadEnv("  1  ")).env.trustProxyHops).toBe(1);
  });

  it("refuses anything that is not a count, rather than guessing", async () => {
    /*
      `true` is the value someone reaches for first, and it is the one that
      silently removes the throttle. It has to fail loudly at startup, not be
      coerced to 1 — a wrong hop count is a quiet misconfiguration, and the
      point of this field is that the wrong form of it cannot be supplied by
      accident.
    */
    for (const bad of ["true", "false", "yes", "-1", "1.5", "abc", "1,2"]) {
      await expect(loadEnv(bad)).rejects.toThrow(/whole number of proxies/);
    }
  });
});

describe("what the app does with it", () => {
  it("leaves trust proxy off when the count is zero", async () => {
    vi.resetModules();
    vi.stubEnv("TRUST_PROXY_HOPS", "");
    const { app } = await import("../src/app");

    /// Express's own default, meaning req.ip is the socket address.
    expect(app.get("trust proxy")).toBeFalsy();
  });

  it("sets the count it was given", async () => {
    vi.resetModules();
    vi.stubEnv("TRUST_PROXY_HOPS", "2");
    const { app } = await import("../src/app");

    expect(app.get("trust proxy")).toBe(2);
  });
});

describe("why a count and not true", () => {
  /*
    This measures Express rather than our code. It is here because the whole
    choice above rests on how Express reads X-Forwarded-For, and an assumption
    the design depends on should fail a test if it is ever wrong.

    The header below is what a hostile caller sends: their own invented entry,
    which the proxy then appends its view of them to. Reading from the right is
    reading the part the caller could not write.
  */
  const FORGED = "1.2.3.4";

  function appTrusting(setting: number | boolean) {
    const probe = express();
    probe.set("trust proxy", setting);
    probe.get("/whoami", (req, response) => {
      response.json({ ip: req.ip });
    });
    return probe;
  }

  it("believes a forged header when told to trust everything", async () => {
    const response = await request(appTrusting(true))
      .get("/whoami")
      .set("X-Forwarded-For", FORGED);

    /// The caller chose their own identity, so each request can claim a new
    /// one and no per-address budget can hold.
    expect(response.body.ip).toBe(FORGED);
  });

  /// What a correctly configured proxy sends: the caller's invented entry,
  /// with the address the proxy actually saw them at appended to its right.
  const AS_SEEN_BY_PROXY = "203.0.113.9";

  it("reads past a forged entry to the one the proxy appended", async () => {
    const response = await request(appTrusting(1))
      .get("/whoami")
      .set("X-Forwarded-For", `${FORGED}, ${AS_SEEN_BY_PROXY}`);

    expect(response.body.ip).toBe(AS_SEEN_BY_PROXY);
    expect(response.body.ip).not.toBe(FORGED);
  });

  it("believes the forged entry if the count is one too high", async () => {
    /*
      The limit of this setting, measured so it is not a surprise later.

      Two hops against a one-proxy chain steps past what the proxy wrote and
      lands on what the caller wrote. That is why TRUST_PROXY_HOPS must match
      the real number of proxies and must not be set high "to be safe" —
      high is the unsafe direction.
    */
    const response = await request(appTrusting(2))
      .get("/whoami")
      .set("X-Forwarded-For", `${FORGED}, ${AS_SEEN_BY_PROXY}`);

    expect(response.body.ip).toBe(FORGED);
  });
});
