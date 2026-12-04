/*
  The shell every owner screen sits in.

  Deliberately church-less. The owner runs the platform and belongs to none of
  the churches on it, so this carries the product's own identity and never a
  church name, crest or accent — the handoff says so directly of this group:
  "Not tied to any church, so no church name or logo appears."

  That is not only tidiness. Every other shell in this product takes its name
  and colours from the signed-in church's settings. If the owner's shell did
  the same it would have to pick one, and a platform screen wearing one
  church's branding while listing another's is the kind of thing nobody
  notices until a church sees it.

  248px sidebar on desktop, a header on mobile, both from the kit. There is no
  role switcher: the owner holds one role and the kit marks it as having none.
*/

import { NavLink, Outlet } from "react-router-dom";
import { Layers, MessageSquare, RotateCcw } from "lucide-react";
import { resetOwnerState } from "@/owner/store";

const NAV: { group: string; items: { to: string; label: string; icon: typeof Layers }[] }[] = [
  { group: "", items: [{ to: "/owner", label: "Churches", icon: Layers }] },
  {
    group: "Platform",
    items: [{ to: "/owner/whatsapp", label: "WhatsApp health", icon: MessageSquare }],
  },
];

const navClass = ({ isActive }: { isActive: boolean }): string =>
  [
    "flex h-touch items-center gap-3 rounded-lg px-2 text-body",
    isActive ? "bg-tint-blue font-semibold text-accent-blue" : "text-ink-2",
  ].join(" ");

const Brand = () => (
  <div className="flex items-center gap-2.5 px-2">
    <span className="flex size-8 flex-none items-center justify-center rounded-lg bg-neutral-bg">
      <Layers aria-hidden size={18} className="text-ink-2" />
    </span>
    <span className="text-secondary font-semibold text-ink">Church Operations</span>
  </div>
);

const OwnerLayout = () => {
  return (
    <div className="min-h-dvh bg-page text-ink md:flex">
      {/* Desktop sidebar. Hidden on a phone, where the header carries it. */}
      <aside className="hidden w-sidebar flex-none flex-col border-r border-line bg-surface px-4 py-6 md:flex">
        <Brand />

        <p className="mt-1.5 flex min-h-touch items-center px-2 text-secondary text-ink-2">
          Platform owner
        </p>

        <nav className="mt-2 flex flex-col gap-0.5">
          {NAV.map(({ group, items }) => (
            <div key={group || "primary"}>
              {group ? (
                <p className="mt-4 mb-1 px-2 text-caption uppercase text-ink-4">{group}</p>
              ) : null}
              {items.map((item) => (
                <NavLink key={item.to} to={item.to} end className={navClass}>
                  <item.icon aria-hidden size={19} />
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {/*
          Not in the design, and deliberately so. These screens run on invented
          data in the browser, and anyone testing them needs a way back to a
          known state after breaking something. It goes when a real API does.
        */}
        <button
          type="button"
          onClick={resetOwnerState}
          className="mt-auto flex min-h-touch items-center gap-2 rounded-lg px-2 text-secondary text-ink-4"
        >
          <RotateCcw aria-hidden size={16} />
          Reset the sample data
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-topbar items-center justify-between gap-3 border-b border-line bg-surface px-4 md:hidden">
          <Brand />
          <span className="text-secondary text-ink-3">Platform owner</span>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-10 md:py-9">
          <Outlet />
        </main>

        {/* The mobile way to the second screen, since there is no sidebar. */}
        <nav className="flex border-t border-line bg-surface md:hidden">
          {NAV.flatMap(({ items }) => items).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              className={({ isActive }) =>
                [
                  "flex min-h-touch flex-1 items-center justify-center gap-2 py-3 text-secondary",
                  isActive ? "font-semibold text-accent-blue" : "text-ink-2",
                ].join(" ")
              }
            >
              <item.icon aria-hidden size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
};

export default OwnerLayout;
