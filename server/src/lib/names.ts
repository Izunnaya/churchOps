/// A person's name is two columns on their Member record and one string on
/// every screen. Both presenters that compose it — the offering's actors and
/// the signed-in account — share this rather than the `${first} ${last}` each
/// had, which is the only part of them that is the same job.
///
/// Neither column forbids an empty string, and the register import has a
/// MISSING_NAME status and a nullable raw surname, so a member with one name is
/// reachable: the brief's usher flow captures a name and a phone and nothing
/// else. Padding arrives the same way, from a spreadsheet cell or a typed
/// trailing space. A stray space is invisible on screen and very visible to
/// sorting, search and duplicate matching, so it is removed here rather than
/// left for each caller to remember.
export function composeFullName(firstName: string, lastName: string): string {
  return [firstName, lastName]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(" ");
}
