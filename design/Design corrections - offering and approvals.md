# Design Corrections: Offering Entry & Approvals

Three fixes to the existing design system, no change to the established visual style. These come from a direct conversation with the treasurer, correcting how her actual process works.

## 1. Denomination counts move inside each category, not the whole offering

The current Offering Entry screen shows one denomination breakdown for the whole service, with categories listed separately below it. That's backwards. In practice: Tithe and Worship Offering each arrive in their own envelope, counted separately, note by note. Everything else goes into an open offering box and gets counted as its own pool. So the cash breakdown belongs to each category, not to the offering as a whole.

Rebuild the flow category-first:
- The treasurer adds a category (Tithe, Worship Offering, Building Offering, etc).
- Inside that category, she enters its own denomination count, same stepper pattern already designed (₦1,000 x count, ₦500 x count, etc), computing that category's cash total live.
- Some categories won't have a denomination count at all, because they're transfers with no physical cash, Seed Faith, Special Offering, and Donations are almost always this type. The category still just needs a name and an amount in that case, no breakdown required.
- She repeats this for as many categories as apply that week, then the offering-level cash total and categories total both compute automatically from the sum of the categories underneath.

Same "never type a total" rule throughout, at every level.

## 2. Add a comment option to both approval screens

Right now the Senior Pastor's approval screens (weekly financial report and weekly expenses) only offer "Approve" or "Not yet." There's no way for him to ask a question or note a concern when he isn't fully clear on something. Add a comment field or action alongside "Not yet" so he can leave a note without it counting as approval or rejection. This should be visible to whoever submitted the report (Treasurer or Secretary).

## 3. Bucket account deductions

After every Sunday's collection, a fixed percentage of specific categories is automatically set aside into a contingency "bucket" account before the rest is treated as usable income. For example: Tithes and Offering, 10%; Missionary Offering, 40%; Sunday School Offering, 30%; each category has its own rate.

This needs a small, treasurer-maintainable rate table, category name paired with its percentage, similar in spirit to the expense-item list already designed. Nothing about the deduction amount itself gets typed or stored, it's computed live: category amount multiplied by its rate. On the Offering Entry and Full Financial Report screens, show the deduction and the resulting net amount for each applicable category, clearly labelled, calm presentation, not styled as a warning.
