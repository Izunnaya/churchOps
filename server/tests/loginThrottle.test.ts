import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import {
  MAX_ATTEMPTS_PER_USERNAME,
  resetLoginAttempts,
} from "../src/middleware/limitLoginAttempts";

describe("POST /api/auth/login throttle", () => {
  beforeEach(() => resetLoginAttempts());

  it("refuses with 429 before the credentials are checked once a username is over its limit", async () => {
    // An empty password fails validation (400) without touching the database,
    // so this proves the 429 arrives ahead of any account lookup.
    for (let i = 0; i < MAX_ATTEMPTS_PER_USERNAME; i++) {
      const ok = await request(app).post("/api/auth/login").send({ username: "grace", password: "" });
      expect(ok.status).toBe(400);
    }

    const blocked = await request(app).post("/api/auth/login").send({ username: "Grace", password: "" });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_ATTEMPTS");
    expect(blocked.headers["retry-after"]).toBeDefined();
  });

  it("does not count one username against another", async () => {
    for (let i = 0; i < MAX_ATTEMPTS_PER_USERNAME; i++) {
      await request(app).post("/api/auth/login").send({ username: "grace", password: "" });
    }
    const other = await request(app).post("/api/auth/login").send({ username: "daniel", password: "" });
    expect(other.status).toBe(400);
  });
});
