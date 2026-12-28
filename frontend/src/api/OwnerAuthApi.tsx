/*
  Signing a platform operator in, and who that operator is.

  Deliberately a separate file from AuthApi, holding a separate session, under a
  separate query key. DEC-14/19 makes an operator a separate account in a
  separate table reached by its own routes and signed with its own secret, and
  nothing good comes of the two sharing a cache entry: an operator is not a
  church user with extra powers, and a screen that confused the two would be
  asking the wrong server question about the wrong person.

  Same shape as the church session on purpose. The gate is the server's answer
  to `/me`, not the presence of a token — an operator can be DISABLED inside the
  life of a token they already hold, and `PlatformAuthController.me` re-reads
  the row for exactly that reason.

  The access token lives in a module variable in api-client and never in
  storage. The refresh token is kept in `sessionStorage` so a reload can get a
  new access token — see `lib/session-tokens.ts` for why that one is the half
  that may be stored. Closing the tab still ends the session.
*/

import { hashKey, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  getDisplayMessage,
  hasOwnerAccessToken,
  OWNER_AUTH_PATH,
  request,
  setOwnerAccessToken,
  setSessionRenewer,
} from "@/lib/api-client";
import { readRefreshToken, writeRefreshToken } from "@/lib/session-tokens";
import type { Envelope } from "@/types";

/// What the server says an operator is. No churchId and no roles, because an
/// operator has neither (DEC-14/19), and no name — the table holds an email and
/// a status and nothing else to show.
export type PlatformOperator = {
  id: string;
  email: string;
  status: "ACTIVE" | "DISABLED";
};

export type OwnerSignInRequest = {
  email: string;
  password: string;
};

export type OwnerSignInResult = {
  accessToken: string;
  refreshToken: string;
  operator: PlatformOperator;
};

export const ownerAuthKeys = {
  all: ["owner-session"] as const,
  me: () => [...ownerAuthKeys.all, "me"] as const,
};

/*
  Trade the stored refresh token for a new access token.

  Registered with api-client, which calls it when a request comes back 401, and
  called directly on load below. Rotation means the server retires the token it
  was given, so the new one has to be written back before anything else uses it.

  A failure here is a session that is genuinely over — revoked, expired, or an
  operator who has been disabled — so the stored token is cleared. Leaving a
  dead token in storage would make every load attempt a renewal that cannot
  succeed.
*/
export async function renewOwnerSession(): Promise<string | null> {
  const refreshToken = readRefreshToken("owner");
  if (!refreshToken) return null;

  try {
    const envelope = await request<Envelope<OwnerSignInResult>>(`${OWNER_AUTH_PATH}/refresh`, {
      method: "POST",
      body: { refreshToken },
    });

    writeRefreshToken("owner", envelope.data.refreshToken);
    setOwnerAccessToken(envelope.data.accessToken);
    return envelope.data.accessToken;
  } catch {
    writeRefreshToken("owner", null);
    setOwnerAccessToken(null);
    return null;
  }
}

setSessionRenewer("owner", renewOwnerSession);

/*
  The signed-in operator, or nothing.

  On a fresh load there is no access token in memory, so `/me` would answer 401
  before anything had a chance to renew. Rather than lean on the 401 path for
  the ordinary case of reloading a page, this asks for a new access token first
  whenever it has a refresh token and no access token — one request instead of
  a refused one followed by a retry.

  `retry: false` because the failure that matters is 401, and retrying it only
  delays the redirect to sign-in.
*/
export const useOwnerSession = () => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ownerAuthKeys.me(),
    queryFn: async (): Promise<PlatformOperator> => {
      if (!hasOwnerAccessToken() && readRefreshToken("owner")) {
        await renewOwnerSession();
      }

      const envelope = await request<Envelope<PlatformOperator>>(`${OWNER_AUTH_PATH}/me`);
      return envelope.data;
    },
    retry: false,
    staleTime: Infinity,
  });

  return { operator: data ?? null, isLoading, isSignedOut: isError };
};

export const useOwnerSignIn = () => {
  const queryClient = useQueryClient();

  const { mutateAsync, isPending } = useMutation({
    mutationFn: async (credentials: OwnerSignInRequest): Promise<OwnerSignInResult> => {
      const envelope = await request<Envelope<OwnerSignInResult>>(`${OWNER_AUTH_PATH}/login`, {
        method: "POST",
        body: credentials,
      });
      return envelope.data;
    },
    onSuccess: (result) => {
      setOwnerAccessToken(result.accessToken);
      writeRefreshToken("owner", result.refreshToken);
      // Whatever a previous operator left in the cache is not this one's to
      // read. Only the owner entries are dropped: a church session on the same
      // device is a different account and is none of this sign-in's business.
      dropOtherOwnerQueries(queryClient);
      // The server already said who this is, so /me is not asked again.
      queryClient.setQueryData(ownerAuthKeys.me(), result.operator);
    },
  });

  return { signIn: mutateAsync, isSigningIn: isPending };
};

export const useOwnerSignOut = () => {
  const queryClient = useQueryClient();

  return () => {
    const refreshToken = readRefreshToken("owner");

    /*
      Revoke the session on the server, not just locally. Without this the row
      stays live until it expires, so a token copied out of storage would go on
      working after the operator believed they had signed out.

      Not awaited, and failure is ignored: signing out must happen on screen
      even with no connection. The local half below is what the person sees.
    */
    if (refreshToken) {
      void request(`${OWNER_AUTH_PATH}/logout`, { method: "POST", body: { refreshToken } }).catch(
        () => undefined,
      );
    }

    writeRefreshToken("owner", null);
    setOwnerAccessToken(null);
    expireOwnerSession(queryClient);
  };
};

/*
  Runs when the server refuses the operator's token. The session entry is set to
  null rather than removed: a removed query does not notify the components
  watching it, so the guard would keep admitting the operator to a console the
  server has already stopped answering.
*/
export const expireOwnerSession = (queryClient: QueryClient): void => {
  writeRefreshToken("owner", null);
  dropOtherOwnerQueries(queryClient);
  queryClient.setQueryData(ownerAuthKeys.me(), null);
};

/// Every owner query except the session itself. Scoped to the owner keys so a
/// church session on the same device is left alone.
function dropOtherOwnerQueries(queryClient: QueryClient): void {
  const sessionHash = hashKey(ownerAuthKeys.me());
  queryClient.removeQueries({
    predicate: (query) =>
      query.queryHash !== sessionHash && query.queryKey[0] === ownerAuthKeys.all[0],
  });
}

/// The server answers a wrong email and a wrong password identically, so this
/// never guesses at which half was wrong.
export const ownerSignInProblem = (error: unknown): string =>
  getDisplayMessage(error, "We could not sign you in. Check your details and try again.");
