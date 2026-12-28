// @vitest-environment jsdom
/*
  Does saving "Edit details" actually ask the server to save it?

  --- the defect this file exists to stop coming back ---------------------

  Until 28 December the dialog's Save wrote to React state and to
  `owner/store.ts`, which is to say to `localStorage`, and issued **no network
  request at all**. The new name survived a reload, so it looked permanently
  saved, and the database never heard about it. Nothing in the suite could
  have caught that: every assertion was about what the screen showed, and the
  screen showed the right thing.

  So the assertion here is on the REQUEST, not on the rendering. A save with
  no `fetch` is the regression; a save with the wrong body is the other half.
  `fetch` is stubbed rather than mocked at the hook — the point is that
  something leaves the browser, and a stub at `@/api/OwnerChurchesApi` would
  prove only that a mock was called.

  Rendering the real page rather than calling the hook directly, because the
  bug was in the wiring between them: the hook could exist, be correct, and
  simply not be the thing the dialog's Save called.
*/

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ChurchDetailPage from "@/owner/pages/ChurchDetailPage";
import { OWNER_CHURCHES_PATH, type OwnerChurchFromServer } from "@/api/OwnerChurchesApi";
import { replaceChurches } from "@/owner/store";
import type { Church } from "@/owner/types";
import { updateChurchSchema } from "../../server/src/controllers/OwnerChurchController";

const CHURCH_ID = "church-under-test";

/// Invented, like every fixture in this repo. The three fields the dialog
/// holds are each distinct, so a body that sent the wrong one is visible.
const STORED_CHURCH: Church = {
  id: CHURCH_ID,
  name: "Pillar of Faith Assembly",
  shortName: "Pillar of Faith",
  cityState: "Aba, Abia State",
  sundayServices: "8:00 AM and 10:30 AM",
  status: "live",
  aiHelp: true,
  secretary: {
    fullName: "Blessing Eze",
    whatsappNumber: "+234 805 222 4141",
    username: "blessing.eze",
  },
  steps: [],
  reminders: [],
  startedAt: "2026-09-20T08:00:00.000Z",
  liveSince: "2026-10-05T08:00:00.000Z",
  userCount: 4,
  activeUserCount: 3,
  messagesSentThisMonth: 0,
  messagesDeliveredThisMonth: 0,
  messagesRetryingThisMonth: 0,
  failedMessages: [],
};

/// What the server answers a successful PATCH with. The screen's own copy is
/// refreshed from it, so it has to be the server's shape and not the store's.
const serverAnswer = (changes: Partial<OwnerChurchFromServer> = {}): OwnerChurchFromServer => ({
  id: CHURCH_ID,
  name: STORED_CHURCH.name,
  slug: "pillar-of-faith-assembly",
  shortName: STORED_CHURCH.shortName,
  cityState: STORED_CHURCH.cityState,
  sundayServices: STORED_CHURCH.sundayServices,
  status: "live",
  aiHelp: true,
  secretary: { fullName: "Blessing Eze", whatsappNumber: "+234 805 222 4141" },
  startedAt: STORED_CHURCH.startedAt,
  liveSince: STORED_CHURCH.liveSince ?? null,
  userCount: 4,
  activeUserCount: 3,
  ...changes,
});

let fetchStub: ReturnType<typeof vi.fn>;

function answerWith(status: number, body: unknown) {
  fetchStub.mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  replaceChurches([STORED_CHURCH]);

  /// The page reads the 1600px breakpoint through matchMedia, which jsdom does
  /// not implement. Narrow, which is the screen this dialog is drawn for.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));

  fetchStub = vi.fn();
  vi.stubGlobal("fetch", fetchStub);
  answerWith(200, { data: serverAnswer() });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

function openEditDialog() {
  render(
    <MemoryRouter initialEntries={[`/owner/churches/${CHURCH_ID}`]}>
      <Routes>
        <Route path="/owner/churches/:churchId" element={<ChurchDetailPage />} />
      </Routes>
    </MemoryRouter>,
    { wrapper },
  );

  fireEvent.click(screen.getByText("Edit details"));
}

const typeInto = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const save = () => fireEvent.click(screen.getByText("Save changes"));

/// The one request the save makes, as `{ method, body }`. Reads the arguments
/// `fetch` was actually called with, so a hook that changed the verb or the
/// path shows up here.
function sentRequest() {
  expect(fetchStub).toHaveBeenCalledTimes(1);
  const [url, init] = fetchStub.mock.calls[0] as [string, RequestInit];

  return {
    url,
    method: init.method,
    body: JSON.parse(String(init.body)) as Record<string, unknown>,
  };
}

describe("saving the owner console's Edit details", () => {
  it("sends a PATCH to the church's own endpoint", async () => {
    openEditDialog();
    typeInto("Church name", "Pillar of Faith Cathedral");
    save();

    await waitFor(() => expect(fetchStub).toHaveBeenCalled());

    const sent = sentRequest();

    // The regression in one assertion: a save that made no request. Everything
    // after this is about the request being the right one.
    expect(sent.method).toBe("PATCH");
    /// `endsWith`, because the transport prefixes VITE_API_BASE_URL and a
    /// machine with one configured is not a different contract.
    expect(sent.url.endsWith(`${OWNER_CHURCHES_PATH}/${CHURCH_ID}`)).toBe(true);
    expect(sent.body).toEqual({ name: "Pillar of Faith Cathedral" });
  });

  it("sends only the fields the owner actually changed", async () => {
    openEditDialog();
    typeInto("City and state", "Umuahia, Abia State");
    save();

    await waitFor(() => expect(fetchStub).toHaveBeenCalled());

    /*
      The name is deliberately absent. A church that gave no short name is
      shown by its full name, so sending every field back would save that
      stand-in as a real short name — and the server cannot tell a resend from
      a change.
    */
    expect(sentRequest().body).toEqual({ cityState: "Umuahia, Abia State" });
  });

  it("clears a short name with null rather than an empty string", async () => {
    openEditDialog();
    typeInto("Short name", "");
    save();

    await waitFor(() => expect(fetchStub).toHaveBeenCalled());

    // "" would record a blank as though somebody had answered it. The server's
    // `clearableText` keeps "don't touch it" and "the church has none" apart,
    // and that distinction only survives if the client sends null for the
    // second one.
    expect(sentRequest().body).toEqual({ shortName: null });

    /// And the server would take it: `shortName` is the one clearable field.
    expect(updateChurchSchema.safeParse(sentRequest().body).success).toBe(true);
  });

  it("will not save a church with no city at all", async () => {
    /*
      `cityState` stopped being clearable on 28 December (Michael): Add a
      church requires a city, so an edit that emptied one would put a church
      into a state that form cannot produce. The server answers 400.

      So an emptied city is not a change. The dialog holds Save off, exactly as
      it does for an emptied name, rather than sending a body it knows will
      come back refused — and `saveDetails` drops an empty city from the body
      besides, so the refused request is unbuildable even if the button were
      ever weakened.

      Read synchronously, like the sibling name case: the claim is that NOTHING
      leaves, and the two `waitFor` assertions below give a request that arrived
      a tick late somewhere to show up.
    */
    openEditDialog();
    typeInto("City and state", "");
    save();

    expect(fetchStub).not.toHaveBeenCalled();
    /// And the dialog is still open, with the field as typed, so there is
    /// something to correct rather than a save that silently did nothing.
    expect(screen.queryByText("Save changes")).not.toBeNull();
    expect((screen.getByLabelText("City and state") as HTMLInputElement).value).toBe("");
    /*
      The gate itself, not just the absence of a request. Without this the case
      would pass for a dialog that had closed, unmounted or thrown on click —
      any of which also sends no request.
    */
    expect(screen.getByText("Save changes").closest("button")?.disabled).toBe(true);
  });

  it("will not save when only the name was emptied either, so neither required field is special", async () => {
    /// The same rule from the other side, and the reason the two are asserted
    /// apart: `canSave` is an AND of both, and a regression that dropped one
    /// of the two conditions would still pass the other case.
    openEditDialog();
    typeInto("Church name", "");
    typeInto("City and state", "Umuahia, Abia State");
    save();

    expect(fetchStub).not.toHaveBeenCalled();
    expect(screen.queryByText("Save changes")).not.toBeNull();
    expect(screen.getByText("Save changes").closest("button")?.disabled).toBe(true);
  });

  it("sends a body the server accepts whenever it sends one at all", async () => {
    /*
      The integration claim, kept after the fix rather than deleted with the
      bug: the body is parsed through the server's own `updateChurchSchema`, so
      a refusal here is the server refusing and not a copy of its rules drifting.
      A city that is CHANGED rather than emptied is the case that must reach the
      wire — it is the one an operator correcting a spelling makes.
    */
    openEditDialog();
    typeInto("City and state", "Umuahia, Abia State");
    save();

    await waitFor(() => expect(fetchStub).toHaveBeenCalled());

    const sent = sentRequest();
    const parsed = updateChurchSchema.safeParse(sent.body);

    expect(
      parsed.success,
      `the dialog sent ${JSON.stringify(sent.body)}, which the server refuses`,
    ).toBe(true);
    /// Not null, and not the stored city re-sent as a fake change: the two ways
    /// a client could satisfy the schema without honouring the rule.
    expect(sent.body).toEqual({ cityState: "Umuahia, Abia State" });
  });

  it("gives the required fields an accessible name that is the visible label, with no asterisk in it", () => {
    /*
      Marking the two fields required put an `aria-hidden` asterisk inside the
      `<label>`, and `getByLabelText` compares `label.textContent` without
      honouring `aria-hidden` — so every query in this file stopped matching
      until an `aria-label` was added. The `aria-label` is correct: accname
      ranks it above the label element, so it IS the accessible name a screen
      reader announces, and the asterisk is decoration.

      But it means the visible name and the announced name are now two separate
      strings that can drift, and if they drift this file goes on passing
      against a label nobody sees. So the two are asserted to agree, and the
      asterisk is asserted to be out of the announced one.
    */
    openEditDialog();

    for (const label of ["Church name", "City and state"]) {
      const input = screen.getByLabelText(label);

      /// The query resolved through `aria-label`, not through a label that
      /// happens to match — this is what makes the agreement below meaningful.
      expect(input.getAttribute("aria-label"), label).toBe(label);

      const visibleLabel = document.querySelector(`label[for="${input.id}"]`);
      expect(visibleLabel, label).not.toBeNull();
      /// The visible label is the same words plus the asterisk, and nothing else.
      expect(visibleLabel?.textContent, label).toBe(`${label}*`);
      expect(input.getAttribute("aria-label"), label).not.toContain("*");
    }

    /// The optional field has no asterisk and so needs no aria-label; its
    /// query must still resolve, through the real label.
    const shortName = screen.getByLabelText("Short name");
    expect(document.querySelector(`label[for="${shortName.id}"]`)?.textContent).toBe("Short name");
  });

  it("trims what was typed before sending it", async () => {
    openEditDialog();
    typeInto("Church name", "  Pillar of Faith Chapel  ");
    save();

    await waitFor(() => expect(fetchStub).toHaveBeenCalled());

    expect(sentRequest().body).toEqual({ name: "Pillar of Faith Chapel" });
  });

  it("asks for nothing when nothing was changed", async () => {
    openEditDialog();
    save();

    // The server refuses a PATCH naming none of the three, which is correct —
    // so an untouched form closes rather than sending a request it knows will
    // come back refused. Waited on rather than asserted immediately, so a
    // request fired a tick later would still be caught.
    await waitFor(() => expect(screen.queryByText("Save changes")).toBeNull());
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("will not save a church with no name at all", async () => {
    openEditDialog();
    typeInto("Church name", "   ");
    save();

    expect(fetchStub).not.toHaveBeenCalled();
    // And the dialog is still open, with the field as typed, so there is
    // something to correct.
    expect(screen.queryByText("Save changes")).not.toBeNull();
  });
});

describe("a save the server refuses", () => {
  it("does not change the browser's copy of the church, and says so on screen", async () => {
    answerWith(400, {
      error: {
        code: "BAD_REQUEST",
        message: "Please check the highlighted fields.",
        details: { fields: { name: "Give the church its name" } },
      },
    });

    openEditDialog();
    typeInto("Church name", "Pillar of Faith Cathedral");
    save();

    await waitFor(() => expect(screen.getByRole("alert")).not.toBeNull());

    /*
      The heart of the original defect, from the other side. A refused save
      that still wrote to the store would show the new name beside a database
      that never took it — which is exactly the state a person could not tell
      apart from a successful save.
    */
    const fromStore = JSON.parse(String(window.localStorage.getItem("church-ops.owner"))) as {
      churches: Church[];
    };
    expect(fromStore.churches[0]?.name).toBe(STORED_CHURCH.name);

    // The server's own sentence, never a code and never a raw error.
    expect(screen.getByRole("alert").textContent).toBe("Please check the highlighted fields.");
    expect(screen.getByRole("alert").textContent).not.toContain("BAD_REQUEST");
  });

  it("keeps the dialog open with the fields as typed", async () => {
    answerWith(500, { error: { code: "INTERNAL", message: "Something went wrong." } });

    openEditDialog();
    typeInto("Church name", "Pillar of Faith Cathedral");
    save();

    await waitFor(() => expect(screen.getByRole("alert")).not.toBeNull());

    expect((screen.getByLabelText("Church name") as HTMLInputElement).value).toBe(
      "Pillar of Faith Cathedral",
    );
  });
});

describe("a save the server accepts", () => {
  it("closes the dialog and leaves the screen showing the saved name", async () => {
    answerWith(200, { data: serverAnswer({ name: "Pillar of Faith Cathedral" }) });

    openEditDialog();
    typeInto("Church name", "Pillar of Faith Cathedral");
    save();

    await waitFor(() => expect(screen.queryByText("Save changes")).toBeNull());

    expect(screen.getAllByText(/Pillar of Faith/).length).toBeGreaterThan(0);
  });
});
