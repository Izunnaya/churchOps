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
    "flex h-owner-control items-center gap-3 rounded-owner-control px-2.5 text-body",
    isActive ? "bg-owner-surface font-semibold text-owner-ink ring-1 ring-owner-line-3" : "text-owner-ink-2",
  ].join(" ");

const OwnerLayout = () => {
  const state = useOwnerState();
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
    <div className="min-h-dvh bg-owner-surface text-owner-ink md:flex">
      <aside className="hidden w-owner-sidebar flex-none flex-col border-r border-owner-line bg-owner-sidebar p-4 md:flex">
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

        <div className="mt-auto flex items-center justify-between gap-2 px-2.5">
          <div className="text-owner-ink-3 text-secondary">
            Signed in as
            <br />
            <span className="font-semibold text-owner-ink">Platform owner</span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="flex size-9 flex-none items-center justify-center rounded-full text-owner-ink-3 hover:bg-owner-avatar-bg"
          >
            {theme === "dark" ? <Sun aria-hidden size={17} /> : <Moon aria-hidden size={17} />}
          </button>
        </div>

        {/*
          Not in the design, and deliberately so. These screens run on
          invented data in the browser, and anyone testing them needs a way
          back to a known state after breaking something. It goes when a
          real API does.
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
            className="flex size-9 flex-none items-center justify-center rounded-full text-owner-ink-3"
          >
            {theme === "dark" ? <Sun aria-hidden size={17} /> : <Moon aria-hidden size={17} />}
          </button>
        </header>

        <main className="mx-auto w-full max-w-220 flex-1 px-4 py-8 md:px-16 md:py-12">
          <Outlet />
        </main>

        {showTabBar ? (
          <nav className="flex border-t border-owner-line bg-owner-surface md:hidden">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end
                className={({ isActive }) =>
                  [
                    "flex min-h-owner-touch flex-1 items-center justify-center gap-2 py-3 text-secondary",
                    isActive ? "font-semibold text-owner-accent-blue" : "text-owner-ink-2",
                  ].join(" ")
                }
              >
                <item.icon aria-hidden size={18} />
                {item.label}
                {item.badge}
              </NavLink>
            ))}
          </nav>
        ) : null}
      </div>
    </div>
  );
};

export default OwnerLayout;
