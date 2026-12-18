# Users directory

[Return to DESIGN.md](../../../DESIGN.md). Use the [Control Room sizing and color standard](../ui-standard.md) for toolbar and header acceptance.

## Purpose and boundaries

This is an application-wide account and access register for operators authorized to use it, not a monitoring dashboard. Team-only operators and nonmember observers use the verified team-scoped workspace; do not imply that application-wide status actions or hidden memberships are available there. Confirm capabilities against the [OpenAPI contract](../../../contracts/openapi/v1.yaml), [operator guide](../../guides/portal.md) and [scope rules](../../operations/platform-team-access.md). Backend policy is authoritative; UI visibility is not authorization.

A user may be active, disabled, or require setup. Account status is not real-time presence, verification, factor availability, or team access. A report of no visible memberships is not proof that the user belongs to no teams. Unknown sessions are not zero sessions.

## Directory and detail

- **Stats:** One panel with Total as the strongest metric, then Active and Disabled as peer labels. Keep the three counts comparable at narrow widths. Use a quiet Total icon where space permits; Active and Disabled need no colored leading dot. Align each 14 px information icon vertically with its label. The Active and Disabled tiles provide separate touch targets of at least 44 × 44 px; keep Total noninteractive and never open help on page load. The tooltip names what is counted and excludes accounts that still need setup. Account status isn't presence; counts do not change with directory filters.
- **Toolbars:** Search and filters sit outside the table card, with the authorized Export and Columns as one rightmost group. Desktop shows Teams and Status directly; compact widths use one inline Filter disclosure. Do not show hypothetical Role or date filters. Search and filters apply after a short debounce. There is no Search button; Enter can apply immediately. Search waits for text composition to finish, and clearing cancels a pending search or filter choice. Show removable chips and count without requiring the filter panel to be open. Keep an accessible live count for search. Do not autofocus the search or clear button on load, after filtering, or after pointer clear. Preserve visible keyboard focus; keyboard activation of the disappearing clear button returns focus to the search field. No toolbar sort or visible debug mode switch.
- **Active filter summary:** At narrow container widths, align the live result count and **Clear filters** on one row and place the removable chips in a full-width group below. Let long labels and multiple chips wrap without horizontal overflow; do not force a single-line filter rail. Clear and each chip keep a 44 px touch target. Only one Clear action is visible and focusable at any width, with keyboard order matching the layout. On desktop, keep the count, chips and Clear in that order on the same summary line when they fit. Clearing restores focus to the available filter control.
- **Columns:** Name and Actions cannot be hidden. Status, application role, Teams and Security can be hidden in the current account's view; Columns stays reachable to restore them. Compact layouts move the selected secondary fields into the existing expanded row instead of treating them as hidden. Email remains part of the identity and details.
- **Nested scroll:** In ordinary menus, popovers, inline filters and table viewports, let the containing page continue scrolling when the inner content reaches either vertical edge. Choose a nonmodal primitive for inline choices; a select primitive that locks the page is not suitable here. Keep horizontal containment separate where wide tables need it. Lock the background only for genuine modal surfaces (for example, confirmation, detail dialogs and modal command search). Do not add a global body lock or global overscroll override.
  - **QA gate:** With content that can scroll both inside and outside, use real wheel input at both edges of the inner surface and verify the actual outer scroll container moves. Check desktop and narrow mobile layouts, including sticky headers/footers; verify a real touch gesture on a device before claiming mobile touch parity. Also verify that modal scrolling does not move the background and nested dialogs restore focus and position.
  - **History loading:** Append after the user scrolls, keep loaded rows on failure, and retry only when the user asks. Do not let a scroll or a click intended for **Load more** become an implicit retry after an error.
- **Table:** Reuse the TanStack/shadcn table and server sorting/filtering. The sticky header uses the same cell widths as the rows. Only Name sorts. Clicking or activating its header button switches between ascending and descending immediately; there is no separate popup. Expose the effective direction via `aria-sort`. Use a quiet shadcn Badge for account status in the table; wrap localized multiword labels only between words and keep Disabled/Nonaktif on one line at 320 px. Load on scroll by default; no permanent table footer in that mode. Reveal the end indicator only after scrolling. Numbered routes use one pager with range, page size, current page/jump, and navigation. One result still has a modest minimum-height body. On mobile, secondary fields go into a detail row instead of compressing columns. Long names fit a line; full details remain accessible in the drawer.
- **Actions:** Kebab and context menu share the account name and the same permission-gated groups: details and history, access management (roles and team memberships), Security, then the separate account-status action when available. Hide empty groups. Right-click the row or its kebab to position the menu at the cursor; the kebab remains the touch and keyboard path. Keep email verification, factor recovery and session termination in the Security tab, not duplicated in the row menu. Opening either menu must not load security capabilities. Deactivate stays in the row menu; Reactivate can also appear next to the identity of a disabled account when authorized. Manage roles and Team memberships go directly to their workspace pages; neither opens the detail drawer first.
- **Empty results:** Search or filters with zero matches offer one clear reset. A directory with no visible accounts offers no reset or invented creation action. An out-of-range page offers the first page while preserving the search and filters.
- **Export:** CSV/XLSX capture the active filters and the authorized visible data columns in table order at selection time. The menu shows the two formats and the matching account count only; do not repeat column names or display-only exclusions there. Teams, Security, email-as-part-of-identity, avatars, presence and actions are not export fields. Responsive relocation is not manual hiding. Request feedback is one toast per export request. Ready, failed and expired exports use the standard notification row; an expired action doesn't silently start a new export.
- **Drawer:** The detail drawer is one flat surface, docks against the right edge with no outer vertical gap, and moves in and out from the right. At desktop/tablet size round only the two exposed left corners; at narrow widths the drawer fills the viewport. Put name, email and presence in the identity header. Overview explains whether the account can sign in, then shows the application role separately from visible team memberships and their roles. Keep authorized Roles and Teams links equally quiet. Do not duplicate identity, put Deactivate in Overview, or add a Related modules panel. Keep breadcrumb/filter/history behavior, focus return and click-away protection for confirmation. When opened from the directory, preserve both the outer workspace/document and table scroll offsets across open, tab changes and close. Test with a real pointer on a deep row; a direct deep link cannot catch this jump. Don't infer authorization from a mockup.

## History and Security

- **History list:** Use flat rows with the module and event summary. A compact
  date helps scanning. Keep the end marker in the list, not below a separate
  card. Do not show it for an empty list. Show only events the current operator
  is authorized to read, and do not equate this feed with all activity or the
  full Audit Trail.
- **Activity details:** Lead with the event and its module; then show time,
  actor, and affected account. Put recorded Reason above Changes. Changes
  starts closed on every open and shows the field count. Its disclosure uses
  one Before → After comparison per recorded change. Do not infer a missing
  value or render an empty Changes section. For long content, scroll the
  dialog body, keeping the Close control available.
- **Security:** Show the verified/not-verified state, configured sign-in
  factors, and active session count when known. Only show eligible actions.
  Each assistance action confirms the target and its impact. An optional reason
  on a request does not replace final authorization, mandatory audit evidence,
  or owner approval for factor removal. End all sessions does not change
  account status or sign-in methods.

## Visual and functional acceptance

Verify the actual application at 320, 390 and desktop widths with synthetic
data. Include long values, no changes, recorded changes, activity list end,
and unavailable data without implying a false state. Test row links, drawer
return focus, keyboard disclosure, cancel/confirm transitions, and restricted
roles. Scope and confirmation must still be enforced by the API.

### Account detail boundaries

Overview separates sign-in status, application-wide role, and per-team membership.
A missing application role is not presented as a team role or an assigned role.
The permitted reactivation shortcut stays with the identity across the three tabs.
Use a stronger full-width divider between content sections and a quiet inset
separator only between repeated rows. In Security, sessions are separate
from sign-in methods; show the count only when the API provides it for the
reviewer, distinguish unknown from zero, and never substitute a device list
or an unsupported per-device action. A confirmation for verification or an
approval request uses the compact dialog. A confirmation requiring operator
credentials gives the fields more room, stacking them on compact screens.
Both keep the target, impact, and the reason field visible and never replace
the server's permission or proof checks. History keeps its flat event list and a
separate event detail with reason before normally collapsed changes.

Opening, switching tabs in, or closing a directory drawer stays on the same
workspace surface and does not start the global navigation progress bar.
Use the drawer's own skeleton for pending data. Full page navigation keeps
its existing progress treatment.
