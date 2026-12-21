/*
  The platform owner's churches, from the server.

  Three endpoints and no more: list, read one, create one. They are the first
  part of the owner console with real data behind it — every figure on these
  screens used to come out of `owner/store.ts`, which is to say out of the
  browser.

  --- the mapping, and what it is honest about ---

  The server knows who a church is, where it is, who its first Secretary is and
  when it was set up. It does not know how many messages the church sent or how
  many arrived; both come from WhatsApp, which this platform is not connected
  to, and the server leaves them out rather than sending zeroes.

  `toChurch` below still has to produce the shape the prototype screens render,
  so it fills what the server does not send with emptiness. Each one is
  commented with why that emptiness is TRUE rather than convenient, and there
  are two different reasons:

  - **Gone.** A church WhatsApp number, a name for Meta to approve, a Meta admin
    contact and a five-step tracker are empty because DEC-28 (21 December)
    settled that every church sends from the one Church Operations number. None
    of them describes anything that exists, so empty is the fact.
  - **Not known.** Message counts are zero because a church the server created
    has sent nothing. A delivery RATE is the one thing never filled in, because
    0% is a claim — `store.ts` returns null from `deliveredPercent` when nothing
    has been sent, which is "we have not been told".

  The screens still reading the gone fields are the ones DEC-28 leaves to be
  redrawn — church detail, WhatsApp health, the parked connect screen. They are
  not updated here, because the canvas has moved and this file is not the place
  to guess at what it moved to.
*/

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "@/lib/api-client";
import { replaceChurches, usernameFor } from "@/owner/store";
import type { Church, ChurchStatus } from "@/owner/types";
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
  secretary: { fullName: string | null; whatsappNumber: string | null };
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
  secretaryName: string;
  secretaryWhatsappNumber: string;
  aiHelpEnabled: boolean;
};

export const ownerChurchKeys = {
  all: ["owner-session", "churches"] as const,
  list: () => [...ownerChurchKeys.all, "list"] as const,
  detail: (id: string) => [...ownerChurchKeys.all, "detail", id] as const,
};

/// The server's church, in the shape the prototype screens still render. See
/// the two kinds of emptiness in this file's header.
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

    // GONE, per DEC-28. There is no church WhatsApp number, so there is no
    // display name for Meta to approve and no template count against it; and
    // the Meta admin contact existed only to approve that number once. Empty is
    // the fact, not a placeholder. The screens still reading these are the ones
    // the canvas has redrawn and this commit does not touch.
    whatsapp: { number: "", displayName: church.name, templatesApproved: 0, templatesTotal: 0 },
    metaAdminContact: { fullName: "", email: "", phone: "" },
    secretary: {
      fullName,
      whatsappNumber: church.secretary.whatsappNumber ?? "",
      /// Derived from the name, the way the local store derived it. It is a
      /// preview of what her username would be, not an account that exists:
      /// no `User` row is written until she follows her own setup link.
      username: fullName ? usernameFor(fullName) : "",
    },

    // GONE, per DEC-28. Four of the five steps were per-church-number steps,
    // so there is no tracker to report. Anything rendering a progress bar has
    // to handle an empty list rather than divide by five — see `stepProgress`.
    steps: [],

    // Nothing has sent a reminder, because nothing can: there is no endpoint
    // for one, and the screen that sent them is parked.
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
