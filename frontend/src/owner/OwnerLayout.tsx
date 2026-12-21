/*
  The shell every owner screen sits in.

  Deliberately church-less. The owner runs the platform and belongs to none of
  the churches on it, so this carries the product's own identity and never a
  church name, crest or accent.

  240px sidebar on desktop; a bottom tab bar on mobile with the same three
  items — Churches, WhatsApp health (a dot when something is wrong),
  Notifications (the unread count) — exactly as the shared-pieces table
  names them. "Detail screens on mobile use a back link and no tab bar", so
  the bar is hidden on every route that is not one of the three list
  screens; the detail pages supply their own back link.
*/

import { Fragment } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useOwnerSession, useOwnerSignOut } from "@/api/OwnerAuthApi";
import { Church, Layers, MessageSquare, Moon, type LucideIcon, RotateCcw, Sun } from "lucide-react";
import { Bell } from "lucide-react";
import { platformHasProblem, resetOwnerState, unreadNotificationCount, useOwnerState } from "@/owner/store";
import { useOwnerTheme } from "@/owner/theme";

const LIST_ROUTES = new Set(["/owner", "/owner/whatsapp", "/owner/notifications"]);

type NavItem = { to: string; label: string; icon: LucideIcon; badge?: React.ReactNode };

const Brand = () => (
  <Link to="/owner" className="flex items-center gap-2.5 px-2.5 pb-7">
    <Layers aria-hidden size={20} />
    <span className="text-row-title text-owner-ink">Church Operations</span>
  </Link>
);

const navClass = ({ isActive }: { isActive: boolean }): string =>
  [
    "flex h-owner-control items-center gap-3 rounded-owner-control px-2.5 text-body transition-[background-color,border-color,box-shadow,color] duration-150 ease-out",
    isActive
      ? "bg-owner-surface font-semibold text-owner-ink ring-1 ring-owner-line-3"
      : "text-owner-ink-2 hover:bg-owner-sunken hover:text-owner-ink",
  ].join(" ");

const OwnerLayout = () => {
  const state = useOwnerState();
  const { operator } = useOwnerSession();
  const signOut = useOwnerSignOut();
  const location = useLocation();
  const showTabBar = LIST_ROUTES.has(location.pathname);
  const hasProblem = platformHasProblem(state);
  const unread = unreadNotificationCount(state);
  const [theme, toggleTheme] = useOwnerTheme();

  const items: NavItem[] = [
    { to: "/owner", label: "Churches", icon: Church },
    {
      to: "/owner/whatsapp",
      label: "WhatsApp health",
      icon: MessageSquare,
      badge: hasProblem ? (
        <span className="size-2 flex-none rounded-full bg-owner-state-act-ink" aria-label="1 problem" />
      ) : null,
    },
    {
      to: "/owner/notifications",
      label: "Notifications",
      icon: Bell,
      badge: unread > 0 ? <span className="font-semibold text-owner-accent-blue text-secondary">{unread}</span> : null,
    },
  ];

  return (
    <div className="min-h-dvh bg-owner-page text-owner-ink md:flex">
      <aside className="hidden w-owner-sidebar flex-none flex-col bg-owner-sidebar px-4 py-7 md:flex">
        <Brand />

        <nav className="flex flex-col gap-0.5">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end className={navClass}>
              <item.icon aria-hidden size={18} />
              <span className="flex-1">{item.label}</span>
              {item.badge}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto">
          {/*
            The operator the server says is signed in, not a fixed label. The
            email is the only thing a PlatformOperator row carries to show —
            there is no name field, because an operator is an account and not
            a person record (DEC-14/19).
          */}
          <div className="px-2.5 text-owner-ink-3 text-secondary">
            Signed in as
            <br />
            <span className="font-semibold text-owner-ink">
              {operator?.email ?? "Platform owner"}
            </span>
            <br />
            <button
              type="button"
              onClick={signOut}
              className="mt-1.5 min-h-owner-touch text-owner-accent-blue text-secondary font-semibold"
            >
              Sign out
            </button>
          </div>

          {/*
            A two-option segmented switch, not an icon toggle — the design's
            `.thm` / `.thm-o` pair. Each option carries its own icon and
            label; the selected one takes the raised surface and the lift
            shadow rather than a colour alone.
          */}
          <div className="mt-3 flex gap-0.5 rounded-[10px] border border-owner-line bg-owner-sunken p-[3px]">
            {(
              [
                { value: "light", label: "Light", icon: Sun },
                { value: "dark", label: "Dark", icon: Moon },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  if (option.value !== theme) toggleTheme();
                }}
                aria-pressed={theme === option.value}
                className={[
                  "owner-press flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[7px] text-[13px] font-semibold transition-[background-color,border-color,box-shadow,color,transform] duration-150 ease-out active:scale-[0.97]",
                  theme === option.value
                    ? "bg-owner-surface text-owner-ink shadow-owner-lift"
                    : "text-owner-ink-3 hover:text-owner-ink hover:bg-owner-hover",
                ].join(" ")}
              >
                <option.icon aria-hidden size={14} />
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/*
          Not in the design, and deliberately so. The screens that still run on
          invented data in the browser need a way back to a known state after
          somebody testing them breaks one.

          It no longer touches the churches — those come from the server, and
          this button cannot put a church back that the server does not have.
          It goes screen by screen, with the last one to move to the server.
        */}
        <button
          type="button"
          onClick={resetOwnerState}
          className="mt-4 flex min-h-owner-touch items-center gap-2 px-2.5 text-owner-ink-4 text-secondary"
        >
          <RotateCcw aria-hidden size={15} />
          Reset the sample data
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 items-center justify-between gap-3 border-b border-owner-line px-4 md:hidden">
          <Fragment>
            <Link to="/owner" className="flex items-center gap-2">
              <Layers aria-hidden size={18} />
              <span className="font-semibold text-owner-ink">Church Operations</span>
            </Link>
          </Fragment>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="flex size-11 flex-none items-center justify-center rounded-[10px] text-owner-ink-3 hover:bg-owner-hover"
          >
            {theme === "dark" ? <Sun aria-hidden size={17} /> : <Moon aria-hidden size={17} />}
          </button>
        </header>

        {/*
          The content column is left-aligned against the sidebar, not
          centred in what's left.

          880px up to 1600px wide. Past that the canvas doesn't widen the
          lines, it puts the spare width to work as a panel beside the list
          — see the "Wide monitors" note and the W-* artboards. Each screen
          opts into that itself; until a screen has its panel, it stays at
          880px rather than stretching, which is the one thing that note
          rules out.
        */}
        <main className="owner-main w-full flex-1 px-4 py-8 md:px-16 md:pt-12 md:pb-16 min-[1600px]:px-20">
          {/*
            912px, which is what the frame leaves for content and not a round
            number chosen here: the desktop artboard is 1280px wide, the sidebar
            takes 240px and this main element's own padding takes 64px on each
            side. 1280 - 240 - 128 = 912. It was capped at 880px, which made
            every desktop screen 32px narrower than the design.

            Past 1600px the wide artboards take over and the cap lifts, because
            that is where the canvas puts a panel beside the content rather than
            under it.
          */}
          <div className="max-w-228 min-[1600px]:max-w-[1600px]">
            <Outlet />
          </div>
        </main>

        {showTabBar ? (
          <nav className="flex border-t border-owner-line bg-owner-page md:hidden">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end
                className={({ isActive }) =>
                  [
                    "relative flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[12px] transition-[background-color,border-color,box-shadow,color] duration-150 ease-out",
                    isActive
                      ? "font-bold text-owner-accent-blue after:absolute after:inset-x-[32%] after:top-0 after:h-[3px] after:rounded-b-[3px] after:bg-owner-accent-blue"
                      : "font-semibold text-owner-ink-3",
                  ].join(" ")
                }
              >
                <item.icon aria-hidden size={22} />
                <span className="flex items-center gap-1">
                  {item.label}
                  {item.badge}
                </span>
              </NavLink>
            ))}
          </nav>
        ) : null}
      </div>
    </div>
  );
};

export default OwnerLayout;
