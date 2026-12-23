# Platform owner journey: build spec

4 Dec 2026. This covers every platform owner screen. The screens are in `screens/owner/` (open `index.html`). This spec and those screens replace the O screens in `screens/1 Access, Getting in, Owner, Treasurer, Shared.html` and the `D('O', ...)` calls in `source/v2-kit.js`.

The screens are mockups. Build them as real components and don't copy their inline styles. Copy, colours and spacing can be taken from the HTML.

> **Partly superseded, read this first — 21 December 2026.** This spec is dated 4 December and describes a product where **each church sends from its own WhatsApp number**. It no longer does. Every church sends from the one Church Operations number (DEC-28), so everything below about a church's own number, the Meta admin contact who approved it, the setup reminders, the payment card on Meta and the five-step onboarding tracker describes something that does not exist.
>
> **Dead:** O3 and its dialogs (Connect church WhatsApp, Send reminder, Setup instructions, Change Meta admin contact) — their frames are in `screens/owner/parked/`. **Changed:** O2 has four sections, not six, and a two-item rail, not five; O1 has no onboarding state at all. **Still accurate:** the shared pieces, the collapsible and confirm-dialog patterns, O5b's reason-to-fix table, and the general shape of O4 and O7.
>
> The design canvas at https://claude.ai/artifact/4soh9iuNonDTZCZuR8wsid is the source of truth and is newer than both this file and the export in `screens/owner/`. `docs/OWNER-SCREENS-IMPLEMENTATION-PLAN.md` says which phases this affects.

---

## Shared pieces

Build these once and reuse them.

| Piece | Used on | Notes |
|---|---|---|
| Owner shell | All | Sidebar on desktop: Churches, WhatsApp health (dot when something is wrong), Notifications (unread count). Bottom tab bar on mobile with the same three items. Detail screens on mobile use a back link and no tab bar. |
| Status chip | All | Icon + label. Grey = waiting on someone else, amber = owner must act, green = done or healthy, red = problem. |
| Confirm dialog | O3a, O4a, O4b, O5c | A centred dialog on desktop and a bottom sheet on mobile. It has a title that asks the question, the consequence in plain words, then the action next to an equal-weight "Not yet" or "Cancel". |
| Email preview | O3a, O5c | To, Subject, then the full body in a grey box. The owner sees exactly what is sent. |
| Onboarding progress | O1, O3 | 5 steps: number connected, name and messages approved, payment card on Meta, test message, Secretary login sent. |
| Send test | O3 (step 4), O4a | It sends from the church's number to the owner's WhatsApp, then shows Sent and Delivered (or Failed with a reason) in the same dialog. |
| Collapsible section | O3, O4 | Use native `<details>`/`<summary>`. Collapse what is finished or rarely used. Never collapse the problem or its fix. |

## Screens

### O1 Churches
- **Shows:** a search box, then "Needs attention" and "Live".
- **Needs attention** includes:
  - churches in onboarding, longest waiting first, showing the step, a progress bar, the last reminder and a grey "Waiting N days" chip.
  - live churches with a problem (for now an expiring Meta card, as an amber chip).
- **Row actions:** Remind (opens O3a) or Email contact (opens O5c). The row itself opens O3 for an onboarding church and O4 for a live church.
- **Live** rows show the user count, the WhatsApp number and the delivery rate this month.
- **Add church** opens O2.

### O2 Add a church
- **Sections:**
  - The church: name, short name (optional), city and state, logo (optional).
  - Sunday services (optional).
  - Church WhatsApp: the number, plus the name shown on WhatsApp.
  - Meta admin contact: name, email, and own phone (optional).
  - First Secretary: name and WhatsApp number.
  - AI help: a checkbox.
- **WhatsApp name** fills itself from the church name until it is edited. If the two differ, warn: "Meta may reject it".
- **Phone fields** have a country prefix (default NG +234) and accept any format.
- **Create church** opens O3 for the new church.
- "Import onboarding form" is not decided yet (see the brief's open items).

### O3 Connect church WhatsApp
- **Header:** a grey chip, "Waiting on church · step N of 5", the church WhatsApp number and the start date. Actions: Send reminder (primary, opens O3a) and View instructions (opens O3b).
- **Finished steps** collapse into one "N steps done" row.
- **The current step** is highlighted. It says what is missing and what the church has to do, plus the reminder history (the last reminder and a count, with the full list on expand).
- **Meta admin contact:** name, email and own phone, with a Change contact link (opens O3c).
- **Reminders** go by email, because the church's WhatsApp can't send yet.

### O3a Send reminder (dialog)
- **Shows:** an email preview to the Meta admin contact, written for the current step, plus "This will be the Nth reminder. The last one went <date>."
- **Send reminder** sends it, logs it in the reminder history and closes.

### O3b Setup instructions (dialog)
- **Shows:** plain text for the current step: where the church is, what's done, and the next steps. It has no passwords and no links that expire.
- **Copy text** puts it on the clipboard and shows "Copied".

### O3c Change Meta admin contact (dialog)
- **Fields:** full name, email, and own phone (optional).
- **"Email them the setup instructions now"** is ticked by default.
- **Note:** the previous contact stops getting reminders.

### O4 Church detail (live church)
- **Header:** a Live chip, city, and the live-since date. Edit details opens O4c.
- **Figures:** users (active and waiting), last activity, messages sent this month, delivered % (delivered of sent).
- **Church WhatsApp:**
  - Number with a Connected chip.
  - "Shown as" name with Send test (opens O4a).
  - Delivery with View delivery (opens O5a).
- **People:**
  - Secretary, with Change (opens O4b).
  - Meta admin contact, with Change (the same component as O3c, for this church).
- **Settings:** an AI help switch. Turning it off removes every suggestion.
- **More actions** (collapsed): Change WhatsApp number (messages pause until the new number is connected and approved) and Pause church (nobody can sign in, records are kept). Both confirm first.

### O4a Send test (dialog)
- **Ask state:** "From <church number> to your WhatsApp ending NNNN."
- **Result state:** Sent and Delivered with times, or Failed with the reason.

### O4b Change Secretary (dialog)
- **Fields:** the new Secretary's full name and WhatsApp number.
- **"What happens" box:** the new Secretary gets a setup link from the church's WhatsApp. The old Secretary loses only the Secretary role, keeps her account and other roles, and is told on WhatsApp.
- **Send login to new Secretary** opens O6 for the new person.

### O4c Edit church details (dialog)
- **Fields:** church name, short name, city and state, logo.
- **Left out on purpose:** the WhatsApp number, people and AI help are changed on O4, and Sunday services belong to the Secretary.
- **If the church name changes:** show the amber notice that Meta has to approve the new name and messages keep the old name until it does. The button then reads "Save and send to Meta" and saving opens O4d.
- **Any other change** saves straight away.

### O4d Church detail, rename waiting for Meta
- O4 with a second, grey chip: "Name change waiting for Meta".
- The "Shown as" row says "changing to <new name>", when it was sent, and has "Cancel name change".

### O5 WhatsApp health
- **Figures** for the period: sent, delivered (%), retrying, failed. **Delivered + retrying + failed must equal sent.** "See why" under Failed opens O5b.
- **By church:** problems first, with sent, delivered, retrying and failed per church. A church with a problem shows its chip and action, such as "Card expires 31 Dec" with Email contact (opens O5c). A healthy church is one line on mobile.
- **Churches not live yet** aren't listed. A link points to onboarding.

### O5a WhatsApp health, one church
- O5 filtered to one church, with a removable "Church: <name>" filter and "Show all churches".
- Shows the figures plus that church's failed messages.

### O5b Failed messages
- **Each row:** when, the message type and recipient's role, the church, the masked number, the reason (a red chip) and the fix.
- **Reason to fix** (extend as you meet new ones):
  - Number not on WhatsApp: the Secretary corrects the number, then resends.
  - Phone off for 24 hours: nothing to do, because it is in their in-app Notifications.
  - Blocked the church's number: ask the church to have them unblock it.
- **Note:** a failed message is still in the person's in-app Notifications.

### O5c Email about expiring card (dialog)
- An email preview to the church's Meta admin contact: the card expiry date and what stops if it runs out. It uses the same component as O3a.

### O6 Secretary login sent
- **Header:** a grey chip, "Waiting for Secretary", plus who the login went to. Actions: Open church (primary) and Copy setup link.
- **Delivery timeline:** sent, delivered, not signed in yet, with the full expiry date.
- **Resend link:** cancels the old link and starts a new 48 hours.
- **Preview:** the exact WhatsApp message. It never mentions the platform.

### O7 Notifications (owner)
- **Grouped by day.** Unread items have bold text, a tint and a dot. Each one opens its record. Filters: All and Unread. Mark all read.
- **Types and triggers:**

| Type | When | Opens |
|---|---|---|
| Church stuck in onboarding | Same step for 3+ days (then daily) | O3 |
| Card expiring | 30 days before expiry | O4 |
| Message failed | Any failure that isn't a retry | O5b |
| Reminder sent | When the owner sends one | O3 |
| Meta approval | Name and templates approved | O3 |
| Monthly delivery summary | 1st of the month | O5 |

## Data this needs (on top of the existing model)

- **Church:** onboarding step and when each step was reached; Meta admin contact (name, email, phone); a pending display name and when it was sent; the card expiry date (from Meta).
- **Reminder:** church, recipient, type (step reminder or card expiry), sent at, channel (email).
- **Message delivery:** church, recipient role and number, template, status (sent, delivered, retrying, failed), failure reason, timestamps. O5 is computed from this.
- **Owner notification:** type, church, created at, read at.
- **Secretary change:** removes the Secretary role from the old user (their account stays), creates or updates the new user, sends the setup link, and tells the old Secretary.

## Placeholders in the mockups

Pastor Daniel Akin, Deacon Femi Adeyemi and the owner's number ending 0188 are invented. Replace them with real data.
