/*
  The canvas's wide-monitor breakpoint.

  From 1600px the list screens stop stretching their lines and put the
  spare width into a panel beside the list — which changes behaviour, not
  just layout: a row selects into that panel instead of navigating. CSS
  can do the layout but not that, so the breakpoint has to be readable
  from JavaScript too.

  Subscribed to rather than held in state: the width is the browser's, not
  ours, and reading it on every render is what keeps a resize from leaving
  a row wired to the wrong gesture.
*/

import { useSyncExternalStore } from "react";

export const WIDE_QUERY = "(min-width: 1600px)";

const subscribe = (onChange: () => void): (() => void) => {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

const isWide = (): boolean => window.matchMedia(WIDE_QUERY).matches;

/// Narrow is the honest answer where there is no window to measure: the
/// panel is the enhancement, the list is the screen.
const isWideOnServer = (): boolean => false;

export const useWideLayout = (): boolean =>
  useSyncExternalStore(subscribe, isWide, isWideOnServer);
