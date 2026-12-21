/*
  The platform owner's churches, from the server.

  Three endpoints and no more: list, read one, create one. They are the first
  part of the owner console with real data behind it — every figure on these
  screens used to come out of `owner/store.ts`, which is to say out of the
  browser.

  --- the mapping, and what it is honest about ---

  The server knows who a church is, how to reach whoever administers its
  WhatsApp, and how far through onboarding it has got. It does not know how
  many messages the church sent, how many arrived, whether Meta has approved
  its templates, or when its card expires. All four come from Meta, which this
  platform is not connected to, and the server leaves them out of the response
  rather than sending zeroes.

  `toChurch` below still has to produce the shape the screens render, so it
  fills those fields with emptiness — and every one of them is commented with
  why that emptiness is TRUE rather than convenient. A church created a minute
  ago really has sent no messages and really has no reminder history. What
  would not be true is a delivery rate, which is why the screens show nothing
  at all rather than 0% when nothing has been sent (`store.ts` returns null
  from `deliveredPercent` for exactly this case).

  When a church turns out to have message history the server cannot account
  for, that is the moment to stop mapping and give these screens their own
  types — not the moment to invent a number here.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "@/lib/api-client";
import { stepCopy } from "@/owner/fixtures";
import { replaceChurches, usernameFor } from "@/owner/store";
import type { Church, ChurchStatus, OnboardingStepId, StepState } from "@/owner/types";
import type { Envelope } from "@/types";

export const OWNER_CHURCHES_PATH = "/api/owner/churches";

/// Exactly what `OwnerChurchController.presentChurch` sends. Written out
/// rather than inferred, so a field the server stops sending is a type error
/// here instead of an `undefined` on a screen.
export type OwnerChurchFromServer = {
  id: string;
  name: string;
  slug: string;
  shortName: string | null;
  cityState: string | null;
  sundayServices: string | null;
  status: ChurchStatus;
  aiHelp: boolean;
  whatsapp: { number: string | null; displayName: string | null };
  metaAdminContact: { fullName: string | null; email: string | null; phone: string | null };
  secretary: { fullName: string | null; whatsappNumber: string | null };
  steps: { id: OnboardingStepId; state: StepState; blockedSince: string | null }[];
  startedAt: string;
  liveSince: string | null;
  userCount: number;
  activeUserCount: number;
};

/// What `POST /api/owner/churches` accepts. The optional fields are the ones
/// O2 marks optional; an empty string is sent as such and the server records
/// it as nothing rather than as a blank answer.
export type CreateChurchRequest = {
  name: string;
  shortName?: string;
  cityState: string;
  sundayServices?: string;
  whatsappNumber: string;
  whatsappDisplayName: string;
  metaAdminName: string;
  metaAdminEmail: string;
  metaAdminPhone?: string;
  secretaryName: string;
  secretaryWhatsappNumber: string;
  aiHelpEnabled: boolean;
};

export const ownerChurchKeys = {
  all: ["owner-session", "churches"] as const,
  list: () => [...ownerChurchKeys.all, "list"] as const,
  detail: (id: string) => [...ownerChurchKeys.all, "detail", id] as const,
};

/*
  The server's church, in the shape the screens render.

  Note where the emptiness comes from. `reminders` is empty because nothing has
  ever sent one — there is no endpoint that does, and Phase 3 is parked.
  `cardExpiresAt` is absent because Meta is the only thing that knows it. The
  three message counts are zero because a church the server created has sent
  nothing, and `store.ts` turns "nothing sent" into no delivery figure at all
  rather than into 0%.
*/
function toChurch(church: OwnerChurchFromServer): Church {
  const fullName = church.secretary.fullName ?? "";

  return {
    id: church.id,
    name: church.name,
    /// O1's rows and O4's title use the short name. A church that gave none
    /// is shown by its full name, which is what the local store did too.
    shortName: church.shortName ?? church.name,
    cityState: church.cityState ?? "",
    sundayServices: church.sundayServices ?? "",
    status: church.status,
    aiHelp: church.aiHelp,

    whatsapp: {
      number: church.whatsapp.number ?? "",
      displayName: church.whatsapp.displayName ?? church.name,
      // Meta's, not ours. 0 of 0 is not "none approved" — it is the absence of
      // an answer, and no screen in this slice reads either figure.
      templatesApproved: 0,
      templatesTotal: 0,
    },
    metaAdminContact: {
      fullName: church.metaAdminContact.fullName ?? "",
      email: church.metaAdminContact.email ?? "",
      phone: church.metaAdminContact.phone ?? "",
    },
    secretary: {
      fullName,
      whatsappNumber: church.secretary.whatsappNumber ?? "",
      /// Derived from the name, the way the local store derived it. It is a
      /// preview of what her username would be, not an account that exists:
      /// no `User` row is written until she follows her own setup link.
      username: fullName ? usernameFor(fullName) : "",
    },

    /// The server sends each step's identity and state; the wording is the
    /// product's and lives with the other copy. Reusing `stepCopy` keeps one
    /// spelling of each step rather than a second copy that can drift.
    steps: church.steps.map((step) => {
      const copy = stepCopy(step.id);
      return {
        ...copy,
        state: step.state,
        ...(step.blockedSince ? { blockedSince: step.blockedSince } : {}),
      };
    }),

    // Nothing has sent a reminder, because nothing can: there is no endpoint
    // for one, and the screens that sent them are parked.
    reminders: [],

    startedAt: church.startedAt,
    ...(church.liveSince ? { liveSince: church.liveSince } : {}),
    // cardExpiresAt is deliberately absent rather than a date. Meta holds it.

    userCount: church.userCount,
    activeUserCount: church.activeUserCount,

    // A church the server created has sent nothing. `store.ts` reads "0 sent"
    // as no delivery figure rather than as 0% delivered, which is the
    // difference between "we have not been told" and "it is failing".
    messagesSentThisMonth: 0,
    messagesDeliveredThisMonth: 0,
    messagesRetryingThisMonth: 0,
    failedMessages: [],
  };
}

/*
  Every church the operator may see.

  The result is also pushed into `owner/store.ts`. The console's other screens
  — church detail, WhatsApp health, notifications — still read the store, and
  a list that showed churches those screens could not find would be a console
  full of dead links. One source of churches, with the store holding only what
  no endpoint answers yet; see `replaceChurches` for what that costs.
*/
export const useOwnerChurches = () => {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ownerChurchKeys.list(),
    queryFn: async (): Promise<Church[]> => {
      const envelope = await request<Envelope<OwnerChurchFromServer[]>>(OWNER_CHURCHES_PATH);
      const churches = envelope.data.map(toChurch);
      replaceChurches(churches);
      return churches;
    },
  });

  return { churches: data ?? [], isLoading, isError, error };
};

export const useOwnerChurch = (id: string | undefined) => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ownerChurchKeys.detail(id ?? ""),
    enabled: Boolean(id),
    queryFn: async (): Promise<Church> => {
      const envelope = await request<Envelope<OwnerChurchFromServer>>(
        `${OWNER_CHURCHES_PATH}/${id}`,
      );
      return toChurch(envelope.data);
    },
  });

  return { church: data ?? null, isLoading, isError };
};

export const useCreateChurch = () => {
  const queryClient = useQueryClient();

  const { mutateAsync, isPending } = useMutation({
    mutationFn: async (input: CreateChurchRequest): Promise<Church> => {
      const envelope = await request<Envelope<OwnerChurchFromServer>>(OWNER_CHURCHES_PATH, {
        method: "POST",
        body: input,
      });
      return toChurch(envelope.data);
    },
    onSuccess: () => {
      // The list is now wrong by one. Invalidating rather than writing the new
      // church into the cached array: the server decides the order, and a
      // church inserted at the wrong end of it would be a second answer to a
      // question the server already answers.
      void queryClient.invalidateQueries({ queryKey: ownerChurchKeys.list() });
    },
  });

  return { createChurch: mutateAsync, isCreating: isPending };
};
