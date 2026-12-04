/*
  O2 — Add a church.

  Four sections, in the order the owner meets them on the church's onboarding
  form: who the church is, the WhatsApp number it will send from, whether it
  agreed to AI help, and who its first Secretary is.

  The WhatsApp section is required and says why in its own subtitle: "Every
  message comes from this number." Nothing in this product sends from a
  platform number, so a church without one cannot be set up at all — which is
  why it sits here, at creation, rather than in a settings screen afterwards.

  Creating a church completes nothing. The five steps on the right all start
  as not-started, including the two that are Meta's to approve and the one
  that is the church's to pay for. The form cannot make any of them true, and
  pretending otherwise is how an owner ends up believing a church is ready
  when Meta has not approved its name.
*/

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronLeft } from "lucide-react";
import Field from "@/owner/components/Field";
import StepList from "@/owner/components/StepList";
import { addChurch, usernameFor } from "@/owner/store";
import { seedState } from "@/owner/fixtures";
import type { OnboardingStep } from "@/owner/types";

/// The five steps as they look before anything has happened.
const blankSteps = (): OnboardingStep[] =>
  (seedState().churches[0]?.steps ?? []).map((step) => ({ ...step, state: "todo" as const }));

type Draft = {
  name: string;
  shortName: string;
  cityState: string;
  sundayServices: string;
  whatsappNumber: string;
  whatsappDisplayName: string;
  connectedByName: string;
  connectedByEmail: string;
  secretaryFullName: string;
  secretaryWhatsappNumber: string;
};

const EMPTY: Draft = {
  name: "",
  shortName: "",
  cityState: "",
  sundayServices: "",
  whatsappNumber: "",
  whatsappDisplayName: "",
  connectedByName: "",
  connectedByEmail: "",
  secretaryFullName: "",
  secretaryWhatsappNumber: "",
};

/// What must be filled in before a church can exist. The optional ones — the
/// logo, the short name — are the ones a Secretary can supply later.
const REQUIRED: (keyof Draft)[] = [
  "name",
  "cityState",
  "whatsappNumber",
  "whatsappDisplayName",
  "connectedByName",
  "secretaryFullName",
  "secretaryWhatsappNumber",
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
  <section className="mt-9 first:mt-0">
    <div className="flex flex-wrap items-baseline gap-2.5">
      <h2 className="text-detail-header text-ink">{title}</h2>
      {description ? <p className="text-secondary text-ink-3">{description}</p> : null}
    </div>
    <div className="mt-3 grid gap-4 sm:grid-cols-2">{children}</div>
  </section>
);

const AddChurchPage = () => {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [aiHelp, setAiHelp] = useState(true);
  const [showErrors, setShowErrors] = useState(false);

  const set = (key: keyof Draft) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((current) => ({ ...current, [key]: event.target.value }));

  const missing = REQUIRED.filter((key) => draft[key].trim().length === 0);
  const errorFor = (key: keyof Draft): string | undefined =>
    showErrors && draft[key].trim().length === 0 ? "This is needed to set the church up" : undefined;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (missing.length > 0) {
      setShowErrors(true);
      return;
    }

    const id = addChurch({
      ...draft,
      shortName: draft.shortName.trim() || draft.name.trim(),
      aiHelp,
    });
    navigate(`/owner/churches/${id}/connect`);
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <button
        type="button"
        onClick={() => navigate("/owner")}
        className="-ml-1 flex min-h-touch items-center gap-1 text-body font-semibold text-accent-blue"
      >
        <ChevronLeft aria-hidden size={18} />
        Churches
      </button>

      <h1 className="mt-1 text-page-title text-ink">Add a church</h1>
      <p className="mt-1 text-secondary text-ink-3">From the church&rsquo;s onboarding form</p>

      <div className="mt-8 gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div>
          <Section title="The church">
            <div className="sm:col-span-2">
              <Field
                label="Church name"
                value={draft.name}
                onChange={set("name")}
                error={errorFor("name")}
                placeholder="Grace Assembly, Enugu"
              />
            </div>
            <Field
              label="Short name"
              value={draft.shortName}
              onChange={set("shortName")}
              optional
              hint="Shown in headers where space is tight."
              placeholder="Grace Assembly"
            />
            <Field
              label="City and state"
              value={draft.cityState}
              onChange={set("cityState")}
              error={errorFor("cityState")}
              placeholder="Enugu, Enugu State"
            />
            <div className="sm:col-span-2">
              <Field
                label="Sunday services"
                value={draft.sundayServices}
                onChange={set("sundayServices")}
                optional
                hint="The Secretary can change these later."
                placeholder="1st Service 7:30 AM · 2nd Service 10:00 AM"
              />
            </div>
          </Section>

          <Section
            title="Church WhatsApp"
            description="Required. Every message comes from this number"
          >
            <Field
              label="WhatsApp Business number"
              prefix="+234"
              value={draft.whatsappNumber}
              onChange={set("whatsappNumber")}
              error={errorFor("whatsappNumber")}
              inputMode="tel"
              placeholder="806 902 3315"
            />
            <Field
              label="Name shown on WhatsApp"
              value={draft.whatsappDisplayName}
              onChange={set("whatsappDisplayName")}
              error={errorFor("whatsappDisplayName")}
              hint="Must match the church's name. Meta checks it."
              placeholder="Grace Assembly Enugu"
            />
            <div className="sm:col-span-2">
              <Field
                label="Who will connect it"
                value={draft.connectedByName}
                onChange={set("connectedByName")}
                error={errorFor("connectedByName")}
                hint="Needs admin access to the church's Meta business account."
                placeholder="Pastor Uche Obi"
              />
            </div>
            <div className="sm:col-span-2">
              <Field
                label="Their email"
                type="email"
                value={draft.connectedByEmail}
                onChange={set("connectedByEmail")}
                optional
                hint="Where the reminder goes, since the church's WhatsApp cannot send yet."
                placeholder="uche.obi@graceassembly.example"
              />
            </div>
          </Section>

          <section className="mt-9">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="text-detail-header text-ink">AI help</h2>
              <p className="text-secondary text-ink-3">
                Drafts and suggestions only. Never totals or approvals.
              </p>
            </div>

            <fieldset className="mt-3">
              <legend className="text-secondary font-semibold text-ink">
                The church agreed to AI help on its form
              </legend>
              <div className="mt-1.5 flex gap-2">
                {[true, false].map((value) => (
                  <label
                    key={String(value)}
                    className={`flex min-h-field flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border-control text-body font-semibold ${
                      aiHelp === value
                        ? "border-accent-blue bg-tint-blue text-accent-blue"
                        : "border-line-4 text-ink-2"
                    }`}
                  >
                    <input
                      type="radio"
                      name="ai-help"
                      className="sr-only"
                      checked={aiHelp === value}
                      onChange={() => setAiHelp(value)}
                    />
                    {aiHelp === value ? <Check aria-hidden size={16} /> : null}
                    {value ? "Yes" : "No"}
                  </label>
                ))}
              </div>
            </fieldset>
          </section>

          <Section title="First Secretary" description="Gets her login once WhatsApp is ready">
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
              placeholder="Ngozi Eze"
            />
            <Field
              label="WhatsApp number"
              prefix="+234"
              value={draft.secretaryWhatsappNumber}
              onChange={set("secretaryWhatsappNumber")}
              error={errorFor("secretaryWhatsappNumber")}
              inputMode="tel"
              placeholder="803 512 9047"
            />
          </Section>

          {showErrors && missing.length > 0 ? (
            <p className="mt-6 text-body text-accent-red">
              {missing.length === 1
                ? "One field still needs filling in."
                : `${missing.length} fields still need filling in.`}
            </p>
          ) : null}

          <div className="mt-8 flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              className="flex min-h-control items-center justify-center gap-2 rounded-lg bg-accent-blue px-5 text-button text-surface sm:flex-none"
            >
              <Check aria-hidden size={18} />
              Create church
            </button>
            <button
              type="button"
              onClick={() => navigate("/owner")}
              className="flex min-h-control items-center justify-center rounded-lg border-control border-line-3 px-5 text-button text-ink-2 sm:flex-none"
            >
              Cancel
            </button>
          </div>
        </div>

        <aside className="mt-10 rounded-xl bg-sunken p-5 lg:mt-0">
          <h2 className="text-caption uppercase text-ink-4">After you create it</h2>
          <div className="mt-1">
            <StepList steps={blankSteps()} tense="forecast" />
          </div>
        </aside>
      </div>
    </form>
  );
};

export default AddChurchPage;
