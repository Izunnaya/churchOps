/*
  O2 — Add a church.

  Four sections, in the order the owner meets them on the church's onboarding
  form: the church, its Sunday services, its first Secretary, and whether it
  agreed to AI help.

  **It was six until DEC-28 (21 December).** A "Church WhatsApp" section asked
  for the church's own number and the name Meta would show on it, and a "Meta
  admin contact" section asked for whoever could approve that number. Every
  church now sends from the one Church Operations number, so both sections
  described a thing that does not exist, and both are gone — along with the
  five-step rail that used to stand beside this form, four of whose steps were
  steps of connecting a church's own number.

  Read from the design canvas, not from `design/screens/owner/`: that export is
  the 4 December version of this screen and still shows all six sections, as
  does Phase 2 of the implementation plan. The canvas is the source of truth
  (CLAUDE.md), and the copy below is its, including the two-item rail.
*/

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Minus, Plus } from "lucide-react";
import BackLink from "@/owner/components/BackLink";
import Field, { inputClassName } from "@/owner/components/Field";
import LogoUpload from "@/owner/components/LogoUpload";
import SectionHeader from "@/owner/components/SectionHeader";
import { PrimaryButton, SecondaryButton, LinkButton } from "@/owner/components/Buttons";
import { toast } from "sonner";
import { getDisplayMessage } from "@/lib/api-client";
import { useCreateChurch } from "@/api/OwnerChurchesApi";
import { churchInitials, ordinal, usernameFor } from "@/owner/store";

type Draft = {
  name: string;
  shortName: string;
  cityState: string;
  logoName: string;
  sundayServices: string;
  secretaryFullName: string;
  secretaryWhatsappNumber: string;
};

const EMPTY: Draft = {
  name: "",
  shortName: "",
  cityState: "",
  logoName: "",
  sundayServices: "",
  secretaryFullName: "",
  secretaryWhatsappNumber: "",
};

/// What must be filled in before a church can exist. The optional ones — the
/// logo, the short name, Sunday services — are the ones a Secretary can supply
/// or correct later. The server's `createChurchSchema` requires the same four.
const REQUIRED: (keyof Draft)[] = [
  "name",
  "cityState",
  "secretaryFullName",
  "secretaryWhatsappNumber",
];

/*
  The rows become the one `sundayServices` line the record keeps —
  "1st Service 7:30 AM · 2nd Service 10:00 AM". A row with no name is
  dropped, and a 24-hour time from the input is shown the way a person
  would say it.
*/
const servicesSummary = (services: { name: string; time: string }[]): string =>
  services
    .filter((service) => service.name.trim())
    .map((service) => {
      if (!service.time) return service.name.trim();
      const [hours, minutes] = service.time.split(":").map(Number);
      if (hours === undefined || minutes === undefined) return service.name.trim();
      const suffix = hours < 12 ? "AM" : "PM";
      const hour12 = hours % 12 === 0 ? 12 : hours % 12;
      return `${service.name.trim()} ${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
    })
    .join(" · ");

/*
  The rail beside the form, from the canvas. Two items, where it used to be
  five: there is no number to connect, nothing for Meta to approve, and no card
  for the church to add, so the Secretary's login is the first thing that
  happens rather than the last.

  Neither of these is wired. Nothing sends a Secretary a login and nothing
  records that it was sent, which is why this rail is a statement of what
  happens next and the screens do not yet claim either has.
*/
const AFTER_CREATE = [
  {
    title: "Secretary login",
    detail: "Sent on WhatsApp from Church Operations. They add everyone else.",
  },
  {
    title: "Alerts",
    detail:
      "In-app and email work from day one. Members turn on WhatsApp alerts on their own profile.",
  },
];

const Section = ({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) => (
  <section className="mb-12 last:mb-0">
    <div className="border-b border-owner-line pb-3">
      <SectionHeader label={title} description={description} />
    </div>
    <div className="mt-5 flex flex-col gap-5">{children}</div>
  </section>
);

const AddChurchPage = () => {
  const navigate = useNavigate();
  const { createChurch, isCreating } = useCreateChurch();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [aiHelp, setAiHelp] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  /// Two empty rows to start with, which is what the frame shows — most
  /// churches have a first and second service.
  const [services, setServices] = useState<{ name: string; time: string }[]>([
    { name: "", time: "" },
    { name: "", time: "" },
  ]);

  const updateService = (index: number, key: "name" | "time", value: string) =>
    setServices((current) => current.map((service, i) => (i === index ? { ...service, [key]: value } : service)));

  const addService = () => setServices((current) => [...current, { name: "", time: "" }]);

  const removeService = (index: number) =>
    setServices((current) => current.filter((_, i) => i !== index));

  const handleLogoSelected = (file: File) => {
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoPreviewUrl(URL.createObjectURL(file));
    setDraft((current) => ({ ...current, logoName: file.name }));
  };

  const set = (key: keyof Draft) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((current) => ({ ...current, [key]: event.target.value }));

  const missing = REQUIRED.filter((key) => draft[key].trim().length === 0);
  const errorFor = (key: keyof Draft): string | undefined =>
    showErrors && draft[key].trim().length === 0 ? "This is needed to set the church up" : undefined;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (missing.length > 0) {
      setShowErrors(true);
      return;
    }

    /*
      The church is written on the server now. It used to be written into
      localStorage, which is why a church added here never appeared in the
      database — the form said "Create church" and created nothing.

      `shortName` is sent only when the owner gave one. The local store used to
      fall back to the full name here; the server records "nobody answered" as
      nothing and the screens fall back when they render, so the fallback
      belongs there and not in the stored row.
    */
    try {
      await createChurch({
        name: draft.name.trim(),
        shortName: draft.shortName.trim(),
        cityState: draft.cityState.trim(),
        sundayServices: servicesSummary(services),
        secretaryName: draft.secretaryFullName.trim(),
        secretaryWhatsappNumber: draft.secretaryWhatsappNumber.trim(),
        aiHelpEnabled: aiHelp,
      });
    } catch (error) {
      toast.error(
        getDisplayMessage(error, "We could not create the church just now. Try again."),
      );
      return;
    }

    /*
      To the list, not to the tracker.

      O2's spec says Create church opens O3, and O3 is parked: every church now
      sends from the one Church Operations number, so there is nothing to
      connect, and that screen still reads its church out of the browser.
      Sending a church that exists on the server to a screen that cannot see it
      would be worse than landing one screen earlier. The new church is at the
      top of "Needs attention".
    */
    navigate("/owner");
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="owner-single-column">
      <BackLink to="/owner">Churches</BackLink>

      <div className="flex flex-wrap items-start justify-between gap-8 mb-8 sm:mb-12 sm:flex-nowrap">
        <div>
          <h1 className="text-owner-ink owner-page-title">Add a church</h1>
          <p className="mt-1.5 text-owner-ink-3 text-body">
            Copy the details from the church&rsquo;s onboarding form. Fields marked{" "}
            <i aria-hidden="true" className="not-italic font-semibold text-owner-accent-red">
              *
            </i>{" "}
            are required.
          </p>
        </div>
        <div className="hidden sm:flex">
          <LinkButton type="button" onClick={(event) => event.preventDefault()}>
            Import onboarding form
          </LinkButton>
        </div>
      </div>

      <div className="mt-9 gap-16 lg:grid lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start">
        <div>
          <Section title="The church" description="How the church appears on every screen and message">
            <Field
              label="Church name"
              value={draft.name}
              onChange={set("name")}
              error={errorFor("name")}
              required
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Short name"
                value={draft.shortName}
                onChange={set("shortName")}
                optional
                hint="Used where space is tight."
                placeholder="e.g. Grace Assembly"
              />
              <Field
                label="City and state"
                value={draft.cityState}
                onChange={set("cityState")}
                error={errorFor("cityState")}
                placeholder="e.g. Enugu, Enugu State"
                required
              />
            </div>
            {/*
              The preview is local and stays local: there is no upload
              endpoint and `Church.logoFileId` is still null for every row.
              Choosing a file shows what the mark will look like and saves
              nothing, which is the one thing about this form that is still
              what it was.
            */}
            <LogoUpload
              initials={churchInitials(draft.name || draft.shortName || "?")}
              previewUrl={logoPreviewUrl}
              onFileSelected={handleLogoSelected}
            />
          </Section>

          <Section title="Sunday services" description="Optional. The Secretary can change these later.">
            {/*
              One row per service — a name, a start time, and a way to drop
              it — rather than one free-text field. The Secretary edits
              these later, so the owner only needs to get them down.
            */}
            <div className="flex flex-col gap-2.5">
              {services.map((service, index) => (
                <div key={index} className="grid grid-cols-[minmax(0,1fr)_150px_48px] gap-2">
                  <input
                    aria-label="Service name"
                    placeholder={`e.g. ${ordinal(index + 1)} Service`}
                    value={service.name}
                    onChange={(event) => updateService(index, "name", event.target.value)}
                    className={inputClassName}
                  />
                  <input
                    type="time"
                    aria-label="Start time"
                    value={service.time}
                    onChange={(event) => updateService(index, "time", event.target.value)}
                    className={inputClassName}
                  />
                  <SecondaryButton
                    aria-label="Remove service"
                    className="h-owner-field w-12 px-0"
                    onClick={() => removeService(index)}
                  >
                    <Minus aria-hidden size={16} />
                  </SecondaryButton>
                </div>
              ))}

              <LinkButton className="self-start" onClick={addService}>
                <Plus aria-hidden size={16} strokeWidth={2.2} />
                Add service
              </LinkButton>
            </div>
          </Section>

          <Section
            title="First Secretary"
            description="Gets a login on WhatsApp straight away, then adds everyone else"
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Full name"
                value={draft.secretaryFullName}
                onChange={set("secretaryFullName")}
                error={errorFor("secretaryFullName")}
                hint={
                  draft.secretaryFullName.trim()
                    ? `Her username will be ${usernameFor(draft.secretaryFullName)}`
                    : undefined
                }
                placeholder="e.g. Ngozi Eze"
                required
              />
              <Field
                label="WhatsApp number"
                prefix="NG +234"
                value={draft.secretaryWhatsappNumber}
                onChange={set("secretaryWhatsappNumber")}
                error={errorFor("secretaryWhatsappNumber")}
                inputMode="tel"
                placeholder="803 512 9047"
                required
              />
            </div>
          </Section>

          <Section title="AI help">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={aiHelp}
                onChange={(event) => setAiHelp(event.target.checked)}
                className="mt-0.5 size-5 flex-none accent-owner-accent-blue"
              />
              <span>
                <span className="block text-owner-ink text-body font-semibold">
                  The church agreed to AI help on its onboarding form
                </span>
                <span className="mt-0.5 block text-owner-ink-3 text-secondary">
                  Drafts and suggestions only, never totals or approvals. Leave unticked if the form
                  says no or is blank.
                </span>
              </span>
            </label>
          </Section>

          {showErrors && missing.length > 0 ? (
            <p className="mt-6 text-owner-accent-red text-body">
              {missing.length === 1
                ? "One field still needs filling in."
                : `${missing.length} fields still need filling in.`}
            </p>
          ) : null}

          {/* Cancel is a muted text link beside the one primary button, not
              a second button competing with it. */}
          <div className="mt-12 flex items-center gap-2.5 border-t border-owner-line pt-6">
            {/*
              Disabled while the request is in flight. A double submit on a
              slow connection is two churches, and the second is a duplicate
              nobody asked for — the server gives it its own slug and keeps it.
            */}
            <PrimaryButton type="submit" disabled={isCreating}>
              {isCreating ? "Creating…" : "Create church"}
            </PrimaryButton>
            <LinkButton type="button" className="ml-2 text-owner-ink-3" onClick={() => navigate("/owner")}>
              Cancel
            </LinkButton>
          </div>
        </div>

        <aside className="mt-10 lg:mt-0">
          <div className="border-b border-owner-line pb-2.5">
            <SectionHeader label="After you create it" />
          </div>
          {AFTER_CREATE.map((step, index) => (
            <div key={step.title} className="flex gap-3 py-3.5">
              <span className="flex size-6 flex-none items-center justify-center rounded-full bg-owner-sunken text-[12px] font-semibold">
                {index + 1}
              </span>
              <div>
                <div className="text-owner-ink text-body font-semibold">{step.title}</div>
                <p className="text-owner-ink-3 text-secondary">{step.detail}</p>
              </div>
            </div>
          ))}
        </aside>
      </div>
    </form>
  );
};

export default AddChurchPage;
