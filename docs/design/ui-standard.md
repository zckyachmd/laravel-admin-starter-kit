# Control Room UI standard

[Design entry point](../../DESIGN.md) · [Pattern index](../../DESIGN.md#pattern-index)

This is the target for new and changed UI, not a claim all existing screens
already conform. Apply it first to Users; then audit the rest against the same
criteria before proposing cross-page changes. Dimensions are CSS pixels at
default zoom unless noted. Preserve zoom, EN/ID labels, and long data.

## 1. Ownership and layout

- Use the existing shadcn/Radix components, then an existing variant or a local
  composition. [Theme source](../../web/src/styles/theme.css) owns colors, the
  app font and shadows; primitives and feature CSS own the relevant geometry.
  Reuse semantics instead of copying palette literals or inventing a parallel
  scale. See [shadcn theming](https://ui.shadcn.com/docs/theming).
- Use **4 px** between closely related text, **8 px** between peers, **12 px**
  for compact insets, **16 px** for cards/sections and phone workspace gutters,
  **24 px** between distinct groups and for wide workspace gutters, and
  **32 px** for major separation. A **6 px** icon-to-label gap is a deliberate
  control exception, not a second grid.
- Reflow when the content container can no longer fit its controls. Do not
  shrink text or hit targets. Search can take a full row; wrap related
  controls together and leave a distinct results rail when needed. Verify
  320, 390, 768 and 1440 px, plus the real breakpoint with sidebar expanded
  and collapsed. Long labels can wrap or truncate with their full accessible
  text preserved. A table's contained scroll is not page overflow.
- One title and one heading per distinct section. Stronger line between
  sections, quieter line between repeated items. No extra rules to substitute
  for group hierarchy.

## 2. Typography and dimensions

Use Plus Jakarta Sans with the existing system fallback. Body defaults to
**15 px / 1.5**. Approved heroes and utility shells can keep a documented
role-specific exception; don't infer the scale from a screenshot.

| Role | Size / line height | Weight |
| --- | --- | --- |
| Page title | 30 / 36 wide; 24 / 30 compact | 700 |
| Section or dialog heading | 16 / 22 | 700 |
| Body | 15 / 22.5 | 400 |
| Toolbar labels, select, search | 14 / 20; search input 16 / 20 on touch | 600 for labels; 400 for entered search text |
| Table header | 13 / 18 | 650 |
| Metadata | 12 / 16 | 500 |

| Surface | Default geometry |
| --- | --- |
| Primary button, search, select, toolbar action | **44 px** minimum outer height; peer outlines **1 px**; Users toolbar radius **14 px**, inline padding **12 px**, icon gap **6 px** and sibling gap **8 px** |
| Icon and icon-only action | **16 px** leading glyph; **14 px** trailing chevron; **44 × 44 px** target for compact toolbar/row actions; meaningful names independent of glyph |
| Dense desktop utility | **36 px** minimum only as an explicit fine-pointer variant; raise to **44 px** on touch. Don't mix densities among 44 px peers |
| Table | One **44 px** header rail. Labels and sort button share a vertical center; body starts on the matching horizontal axis. Row minimum **44 px**, growing with content. Preserve a separate trailing action track |
| Cards, menus, rules | **16 px** standard card; **12 px** menu, **4 px** edge inset and **8 px** item radius; **1 px** rules where useful; pill/circle reserved for roles such as badges and avatars |
| Dialog | **16 px** corner radius; compact confirmation maximum **25rem**, proof **32rem**, long task/detail **40rem** where appropriate. Match height to contents, use visual-viewport gutters and scroll long content. The keyboard must not cover an irreplaceable action |

The 44 px target is our web design choice. [WCAG 2.2 target size minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
uses 24 CSS px with specified exceptions; it does not require 44 px for every
web control. Neither rule applies to a decorative glyph alone.
Use [Carbon's table specifications](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/specifications)
as a structural reference, not a palette or dependency.

### Button, dropdown, and alignment checklist

| Part | What to measure |
| --- | --- |
| Button/trigger | Measure the outer hit box including border, not the glyph. Main peers use 44 px, a 1 px outline when outlined, 14/20/600 label type, 12 px inline inset and 6 px icon gap in Users. Center icon-only controls; text labels inside a form or menu align to logical start. Don't enlarge decorative glyphs to create hit targets. |
| Select/input choice popup | The options surface follows the trigger's width and start edge with or without internal search. Fit within the viewport with at least 8 px edge clearance; viewport collision wins over exact width. Preserve the complete option text via wrapping or accessible name, and reserve a separate chevron/check rail. |
| Command menu/dropdown | Align at the trigger end (or the click anchor for context menus). It may be wider than the trigger to fit labels; never wider than the visible viewport minus edge clearance. Use one column, 14/20 option text, 36 px minimum on fine pointer and 44 px on compact/coarse. Explicit legacy 32/34 px fine-pointer options are migration gaps, not new defaults. |
| Surface and options | Popup radius 12 px, 1 px edge + 3 px inner padding, 8 px option radius, a 1 px rule only for distinct groups. Control, label, icon and check are vertically centered; visible hover/selected/focus must use the same inner geometry. |
| Table alignment | Text and labels align to logical start on matching cell tracks; standalone row action is centered. Right-align true numeric columns only and keep their headers on the same axis. A short status label is not a numeric column. Padding and text centers should not shift on hover or while data loads. |

Accept ≤1 px width/edge differences for equivalent non-colliding controls
and ≤2 px visual label-center drift in the same header rail at baseline zoom.
Test with a long option, portal open/closed, keyboard focus, and narrow or
coarse pointer. Do not force an equal-width rule onto an Export command menu
or a context menu. Keep any migration exceptions named in the owning scope.

## 3. Color and states

| Role | Existing token/ownership | Rule |
| --- | --- | --- |
| Page and surface | --canvas, --panel; shell remaps workspace roles | Surface boundary should support hierarchy, not dominate it |
| Primary and supporting text | --text, --muted | Supporting and placeholder text still readable; don't rely on placeholder as a label |
| Decorative separator | --line | Do not use it as the only boundary of an interactive field |
| Interactive outline | --control | Consistent 1 px treatment on peer outlined controls; variant ghosts are intentional |
| Keyboard focus | --ring | Distinct from hover/press, still visible when sticky or portaled |
| Success, caution, invalid and destructive action | Existing alert and danger semantic pairs | Keep a label or equivalent accessible meaning alongside color, never hue alone |

Measure contrast against the actual adjacent computed surface in both
themes, including opacity and blends. Use [4.5:1 for normal text, 3:1 for
large text](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
and [3:1 for necessary interactive boundaries and graphics](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
with the specified exceptions. Check idle, focus, hover, pressed,
open/selected, disabled, busy, error, and destructive. Don't infer
conformance from token values or a static screenshot alone.

## 4. Users acceptance example

Search/filter and Export/Columns use one visual family. Columns remains
rightmost; auto-apply, Enter, feedback and reset behavior remain. At compact
sizes, reorder or wrap control groups; keep the 44 px targets.

Name is the only sortable heading. Keep direction near its label and expose
the effective direction to assistive technology. A compact trailing action
track may omit the visible heading if its accessible name and button target
remain. Wide header labels stay on one line. Unknown, no matches, no data,
out-of-range page, loading and errors are distinct. Retain sticky header,
expanded mobile rows, and vertical scroll handoff. In the compact table,
keep a 64 px row floor, allow names two 17 px lines before truncating,
and keep the separate status column and both 44 px touch targets. The
full email stays available in the expanded row. Below 360 px the
directory uses a 12 px page gutter rather than squeezing its controls.

## 5. Review gate

Measure rendered dimensions, label centers, overflow and actual colors.
Compare like-for-like screenshots in a real fixture: same theme, locale,
width and sample data. Use 320/390/768/1440, long labels, zero/one/many
records, and both themes. Test keyboard focus, 200% text enlargement where
relevant, and the [reflow requirement](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).
List routes/states not exercised and label browser emulation honestly.
Record deliberate exceptions (such as transactional email and OTP) with an
owning pattern rather than forcing their rendering to mimic a toolbar.

## 6. Utility screens and transactional email

- **404, 500 and offline:** Use the utility shell rather than portal table density. The display heading is intentionally larger and tighter; explanatory copy uses a readable line length. Preserve the utility shell's 24 px minimum content gutters, 16 px illustration surface radius, and compact status label. The illustration is decorative; convey the state in words. Keep the main recovery action at least 46 px tall and full-width on narrow screens. Header controls and focus must remain reachable when text grows; verify layout at 320 CSS px, 200% text, and forced colors independently of ordinary light/dark captures.
- **Standalone offline document:** Keep local colors, system fonts, and embedded styling so the fallback does not need the app bundle. Its compact 10 px control radius and narrower header/footer gutters are intentional. Preserve light/dark and language controls, text alongside the connection indicator, and a keyboard-reachable recovery link.
- **Transactional email:** Email is not a web toolbar. Allow table-based layout, inline styling, practical gutters that survive a narrow client, and square-corner or system-font fallbacks where email clients ignore the preferred styles. Keep the main action identifiable without color or imagery and include a usable plain-text alternative. Verify a synthetic HTML and plain-text render locally; do not infer Outlook, Gmail, Apple Mail, or physical-device compatibility from a browser screenshot. Never use real recipients for visual QA.

**Team detail:** Keep the selected team's name as the single page heading across Members, Invitations, Access requests, Activity and Audit trail. Use authorized route links in the section rail with an underline for the current page, scroll within the rail on narrow screens, and title each section separately. Only application-scope viewers get the return link to the Teams index; read-only access is called out beside the team name. Do not infer counts, owner, or status from navigation.
