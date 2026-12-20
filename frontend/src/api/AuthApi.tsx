/*
  Signing in, signing out, and who the signed-in person is.

  The session lives in the query cache under one key rather than in a React
  context. `GET /api/auth/me` is the server's own answer to "who is this", and
  the server is the only thing that can answer it — the access token is a
  fifteen-minute snapshot and `scopeToChurch` re-reads the account on every
  request, so a role removed a minute ago is gone a minute ago. Caching the
  server's answer keeps one source; a context would have been a second copy
  that could disagree with it.

  The access token stays in a module variable and never in storage, so nothing
  on the page can read one out. The refresh token is kept in `sessionStorage`,
  which is what lets a reload recover the session instead of ending it — see
  `lib/session-tokens.ts` for why that half may be stored and the access token
  may not. Closing the tab still ends the session.
*/

import { hashKey, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AUTH_PATH,
  getDisplayMessage,
  hasChurchAccessToken,
  request,
  setAccessToken,
  setSessionRenewer,
} from "@/lib/api-client";
import { readRefreshToken, writeRefreshToken } from "@/lib/session-tokens";
import type { Envelope, SignInRequest, SignInResult, SignedInUser } from "@/types";

export const authKeys = {
  all: ["session"] as const,
  me: () => [...authKeys.all, "me"] as const,
};

/*
  Trade the stored refresh token for a new access token. The server rotates on
  use, so the replacement is written back before anything else reads it.

  A failure is a session that is really over — revoked, expired, or an account
  that is no longer active — so the stored token is cleared rather than left to
  fail on every future load.
*/
export async function renewChurchSession(): Promise<string | null> {
  const refreshToken = readRefreshToken("church");
  if (!refreshToken) return null;

  try {
    const envelope = await request<Envelope<SignInResult>>(`${AUTH_PATH}/refresh`, {
      method: "POST",
      body: { refreshToken },
    });

    writeRefreshToken("church", envelope.data.refreshToken);
    setAccessToken(envelope.data.accessToken);
    return envelope.data.accessToken;
  } catch {
    writeRefreshToken("church", null);
    setAccessToken(null);
    return null;
  }
}

setSessionRenewer("church", renewChurchSession);

/*
  Who is signed in, or nothing.

  On a fresh load there is no access token in memory, so this asks for one
  first when there is a refresh token to ask with — one request rather than a
  401 followed by a retry.

  `retry: false` because the failure that matters here is 401, and retrying a
  401 three times only delays the redirect to sign-in by a second.
*/
export const useSession = () => {
  const { data, isLoading, isError } = useQuery({
    queryKey: authKeys.me(),
    queryFn: async (): Promise<SignedInUser> => {
      if (!hasChurchAccessToken() && readRefreshToken("church")) {
        await renewChurchSession();
      }

      const envelope = await request<Envelope<SignedInUser>>(`${AUTH_PATH}/me`);
      return envelope.data;
    },
    retry: false,
    staleTime: Infinity,
  });

  return { user: data ?? null, isLoading, isSignedOut: isError };
};

export const useSignIn = () => {
  const queryClient = useQueryClient();

  const { mutateAsync, isPending } = useMutation({
    mutationFn: async (credentials: SignInRequest): Promise<SignInResult> => {
      const envelope = await request<Envelope<SignInResult>>(`${AUTH_PATH}/login`, {
        method: "POST",
        body: credentials,
      });
      return envelope.data;
    },
    onSuccess: (result) => {
      setAccessToken(result.accessToken);
      writeRefreshToken("church", result.refreshToken);
      // Whatever the previous account left in the cache is not this account's
      // to read; drop everything but the session entry before installing it.
      const sessionHash = hashKey(authKeys.me());
      queryClient.removeQueries({ predicate: (query) => query.queryHash !== sessionHash });
      // The server already told us who this is, so /me is not asked again.
      queryClient.setQueryData(authKeys.me(), result.user);
    },
  });

  return { signIn: mutateAsync, isSigningIn: isPending };
};

/*
  Signing out clears the whole cache, not only the session.

  This is finding F-08, and the vestry tablet is the reason: the treasurer signs
  out, the secretary signs in on the same device, and without this the cached
  offering detail is still the treasurer's copy — including the three bucket
  fields the server withholds from a Secretary — and the screen renders them
  until a refetch lands. Build Spec 16.10 requires every cache key to carry the
  church and the account; clearing on sign-out is the half of that which stops
  one person reading another's figures.
*/
export const useSignOut = () => {
  const queryClient = useQueryClient();

  return () => {
    const refreshToken = readRefreshToken("church");

    /*
      Revoke on the server as well as locally. Without it the session row stays
      live until it expires, so a token lifted from storage would keep working
      after the person believed they had signed out — which on the vestry
      tablet is the whole point of signing out.

      Not awaited, and a failure is ignored: signing out has to happen on screen
      even with no connection.
    */
    if (refreshToken) {
      void request(`${AUTH_PATH}/logout`, { method: "POST", body: { refreshToken } }).catch(
        () => undefined,
      );
    }

    writeRefreshToken("church", null);
    setAccessToken(null);
    // Not `queryClient.clear()`: that drops the entries without telling the
    // mounted session observer, so the protected screen would stay up.
    expireSession(queryClient);
  };
};

/*
  Runs when the server refuses the current token. The session entry is set to
  null rather than removed: a removed query does not tell the components
  watching it, so ProtectedRoute would keep admitting the person. Everything
  else is dropped, for the same reason sign-out drops it.
*/
export const expireSession = (queryClient: QueryClient): void => {
  writeRefreshToken("church", null);
  const sessionHash = hashKey(authKeys.me());
  queryClient.removeQueries({ predicate: (query) => query.queryHash !== sessionHash });
  queryClient.setQueryData(authKeys.me(), null);
};

/// The sign-in failure a person should see. The server answers the same way for
/// a wrong username and a wrong password on purpose, so this never guesses at
/// which half was wrong.
export const signInProblem = (error: unknown): string =>
  getDisplayMessage(error, "We could not sign you in. Check your details and try again.");

export const reportSignInProblem = (error: unknown): void => {
  toast.error(signInProblem(error));
};
