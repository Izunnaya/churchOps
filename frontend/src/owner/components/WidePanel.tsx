/*
  The frame every wide-monitor panel sits in.

  From 1600px four screens put the spare width into a panel beside their
  list or table — the selected church, a church's people and activity, the
  failures next to the totals, the notification the owner opened. The
  canvas draws the same frame on all four: stuck to the top of the page as
  the list scrolls past it, separated by a hairline rather than a box,
  because the owner screens have no boxes.

  Only the frame is shared. What goes in it is each screen's own.
*/

const WidePanel = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <aside aria-label={label} className="sticky top-12 min-w-0 self-start border-l border-owner-line pl-10">
    {children}
  </aside>
);

export default WidePanel;
