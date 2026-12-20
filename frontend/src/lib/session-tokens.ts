/*
  Where a refresh token is kept between page loads.

  --- why anything is stored at all ---

  Access tokens stay in memory, as they always have: `api-client` holds them in
  a module variable, so a closed tab has no access token to replay and nothing
  on the page can read one out of storage. That rule is unchanged.

  What changed is that a reload used to end the session outright, because the
  access token was the only thing a session consisted of. Signing in again
  after every refresh is not a security property, it is an accident of there
  being nowhere to keep the long-lived half — and it pushed people towards
  leaving a tab open for hours, which is worse than storing the one credential
  that is designed to be stored.

  --- sessionStorage, not localStorage ---

  `sessionStorage` is scoped to the tab and cleared when it closes. That keeps
  the thing a reload needs and drops the thing a shared device would leak: the
  vestry tablet in REVIEW-FINDINGS F-08 is passed between a treasurer and a
  secretary, and a refresh token that outlived the tab would hand the next
  person the previous one's session. localStorage would also survive a browser
  restart, which is a longer window than any of this needs.

  --- what makes it survivable to store ---

  The token is single-use. The server rotates on every refresh, so a stolen
  token is good once and its use shows as the real session being signed out.
  It is revocable, because signing out marks the row revoked rather than
  forgetting a value. And it is useless on its own for reading anything: it
  buys an access token and nothing else.

  Every access is wrapped. Storage throws in a private window, with site data
  blocked, and inside some embedded webviews — and a session that cannot be
  restored has to degrade to "sign in again", never to a crash on load.
*/

export type Surface = "church" | "owner";

const KEYS: Record<Surface, string> = {
  church: "churchops.session.refresh",
  owner: "churchops.owner.refresh",
};

export function readRefreshToken(surface: Surface): string | null {
  try {
    return window.sessionStorage.getItem(KEYS[surface]);
  } catch {
    return null;
  }
}

export function writeRefreshToken(surface: Surface, token: string | null): void {
  try {
    if (token === null) window.sessionStorage.removeItem(KEYS[surface]);
    else window.sessionStorage.setItem(KEYS[surface], token);
  } catch {
    // A session that cannot be remembered still works for as long as the tab
    // is open; it just will not survive a reload. Nothing here is worth
    // failing a sign-in over.
  }
}
