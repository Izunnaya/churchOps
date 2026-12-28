/*
  The two sentences the owner console says about WhatsApp not being connected,
  and the one way it renders the first of them.

  They live together because they are one decision — Michael's, 28 December —
  and they appear on four screens. Declared twice, as they were, they drift:
  one screen ends up saying "Not connected" and the next "Not connected yet",
  and an owner reading both is left wondering which is the worse state.

  Nothing here is data, so it is not in `store.ts`; nothing here is a screen, so
  it is not in `pages/`. It is the wording, in one place, until there is
  something connected and all of it goes.
*/

/// Wherever a count, a rate, a limit or a spend would have gone.
export const NOT_CONNECTED_YET = "Not connected yet";

/// Under every disabled control that would have sent somebody a login.
export const LOGIN_NOT_CONNECTED = "A login can't be sent until WhatsApp is connected.";

/*
  What every church sends from, since DEC-28.

  Here so that the two screens naming it — Church detail's "Sent from" row and
  the login-sent screen's delivery timeline — say the same noun rather than a
  second and third phrasing of one number. Each adds its own sentence around it.
*/
export const CHURCH_OPERATIONS_NUMBER = "Church Operations number";

/*
  A figure with no source.

  Deliberately muted and at body size, including inside a 32px stat slot: the
  absence of a figure, drawn at the size of a figure, is read as a figure. Each
  screen keeps its own label and layout around this — the sentence is the only
  part that has to be the same everywhere.
*/
export const NotConnectedYet = () => (
  <span className="text-owner-ink-3 text-body">{NOT_CONNECTED_YET}</span>
);
