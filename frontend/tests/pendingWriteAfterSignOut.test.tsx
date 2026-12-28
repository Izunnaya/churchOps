// @vitest-environment jsdom
/*
  A write still in flight when its account signs out must not put that
  account's offering back in the cache for the next person on the device.
*/
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useSignOut } from "@/api/AuthApi";
import { offeringKeys, useFinalizeOffering } from "@/api/OfferingApi";
import { setAccessToken } from "@/lib/api-client";

const OFFERING_ID = "offering-1";
const offering = { id: OFFERING_ID, status: "FINALIZED" };

let queryClient: QueryClient;
let answer: () => void;

beforeEach(() => {
  queryClient = new QueryClient();
  setAccessToken("account-a");
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          answer = () => resolve(new Response(JSON.stringify({ data: offering }), { status: 200 }));
        }),
    ),
  );
});

afterEach(() => {
  cleanup();
  setAccessToken(null);
  vi.unstubAllGlobals();
});

const startFinalizing = async () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => ({ finalize: useFinalizeOffering(OFFERING_ID), signOut: useSignOut() }),
    { wrapper },
  );
  act(() => result.current.finalize.finalizeOffering());
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  return result;
};

const settled = () =>
  waitFor(() => expect(queryClient.getMutationCache().getAll()[0]?.state.status).not.toBe("pending"));

test("a write that finishes in the same session updates the cache", async () => {
  await startFinalizing();
  await act(async () => answer());
  await settled();

  expect(queryClient.getQueryData(offeringKeys.detail(OFFERING_ID))).toEqual(offering);
});

test.each([
  ["nobody has signed in yet", null],
  ["another account has signed in", "account-b"],
])("a write that finishes after sign-out is kept out of the cache when %s", async (_, nextToken) => {
  const result = await startFinalizing();
  act(() => result.current.signOut());
  setAccessToken(nextToken);
  await act(async () => answer());
  await settled();

  expect(queryClient.getQueryData(offeringKeys.detail(OFFERING_ID))).toBeUndefined();
});
