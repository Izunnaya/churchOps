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

  Nothing survives a reload. The token lives in a module variable in
  api-client, so a closed tab has no token to replay; on load `/me` answers 401
  and the guard sends the operator to sign in.
*/

import { hashKey, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { getDisplayMessage, OWNER_AUTH_PATH, request, setOwnerAccessToken } from "@/lib/api-client";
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
  operator: PlatformOperator;
};

export const ownerAuthKeys = {
  all: ["owner-session"] as const,
  me: () => [...ownerAuthKeys.all, "me"] as const,
};

/*
  The signed-in operator, or nothing.

  `retry: false` because the failure that matters is 401, and retrying it only
  delays the redirect to sign-in.
*/
export const useOwnerSession = () => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ownerAuthKeys.me(),
    queryFn: async (): Promise<PlatformOperator> => {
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
