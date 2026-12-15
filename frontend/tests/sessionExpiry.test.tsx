// @vitest-environment jsdom
/*
  An expired access token has to close the gate. The session entry never goes
  stale on its own, so without the 401 handling the person stays on a protected
  screen while every request behind it fails.
*/
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { authKeys, expireSession } from "@/api/AuthApi";
import ProtectedRoute from "@/components/ProtectedRoute";
import { AUTH_PATH, request, setAccessToken, setSessionExpiredHandler } from "@/lib/api-client";

const refused = () =>
  new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Sign in again." } }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });

let queryClient: QueryClient;

beforeEach(() => {
  queryClient = new QueryClient();
  queryClient.setQueryData(authKeys.me(), { fullName: "Ada", roles: [] });
  queryClient.setQueryData(["offerings"], ["private"]);
  setAccessToken("token-1");
  setSessionExpiredHandler(() => expireSession(queryClient));
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Routes>
          <Route path="/sign-in" element={<p>sign-in screen</p>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<p>protected screen</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
});

afterEach(() => {
  cleanup();
  setAccessToken(null);
  setSessionExpiredHandler(null);
  vi.unstubAllGlobals();
});

test("a refused token returns the person to sign-in and drops cached data", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => refused()));
  expect(screen.queryByText("protected screen")).not.toBeNull();

  await act(async () => {
    await expect(request("/api/offerings")).rejects.toMatchObject({ status: 401 });
  });

  expect(await screen.findByText("sign-in screen")).not.toBeNull();
  expect(queryClient.getQueryData(["offerings"])).toBeUndefined();
});

test("a wrong password does not end the session", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => refused()));

  await act(async () => {
    await expect(request(`${AUTH_PATH}/login`, { method: "POST" })).rejects.toMatchObject({ status: 401 });
  });

  expect(screen.queryByText("protected screen")).not.toBeNull();
});

test("a late 401 for an older token does not sign out the new session", async () => {
  let answer: (response: Response) => void = () => {};
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; })));

  await act(async () => {
    const late = request("/api/offerings");
    setAccessToken("token-2");
    answer(refused());
    await expect(late).rejects.toMatchObject({ status: 401 });
  });

  expect(screen.queryByText("protected screen")).not.toBeNull();
});
