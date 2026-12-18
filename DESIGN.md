# Starter Kit Design · Control Room

This is an internal administrative starter kit, not a public site or a decorative dashboard. Give the operator enough information to make the right decision in the current scope, then verify what actually happened. **Control Room** is the approved direction: calm, clear, dense enough for routine work, and visually distinct by hierarchy rather than ornament. It is not approval of a specific mockup.

## Start with the operator’s task

Before drawing a screen, write a short brief: **actor and scope → task trigger → what they need to decide → permitted action → proof of result**. Also state what the API does not tell us. Validate this against the actual app, the API contract and a realistic fixture. Do not infer operator permissions, data, or workflow frequency from a name, prototype, or seed.

Start with one end-to-end case. Show the highest-value decision early and secondary detail closer to the action it informs. Remove a card, chart, badge, divider, or duplicated instruction if it does not help that workflow. Do not change primary navigation, layout or actions without showing a current-versus-proposed workflow for review.

## Non-negotiables

- **Use the existing kit first.** Reuse local [shadcn/Radix components](web/src/components/ui/) and tokens before inventing a wrapper, variant, or another implementation. [Theme source](web/src/styles/theme.css) owns semantic colors, typography and shared shadows. Do not mirror those values into this document or create a competing system. [shadcn theming](https://ui.shadcn.com/docs/theming) is a reference.
- **Show real data in the right scope.** Explicitly distinguish application-wide, team and personal access. Authorized-only actions are not substitute security. Do not flatten zero, unknown, unavailable, no match, and forbidden into an empty dash. Keep localized action labels and meaningful feedback consistent in EN and ID.
- **Support different input and layouts.** Preserve keyboard, reduced motion, visible focus, tap targets and focus return. Capture narrow 320/390 and desktop 1440; add 768 when layout changes. Mobile should reorganize information, not just squeeze desktop columns.
- **Distinguish design from release.** Use Proposed, Approved for implementation, Verified in fixture, and Live only when supported by evidence. The rejected V2 layout is not canonical; neither a rendering nor a passing snapshot approves a new workflow.
- **Use evidence, not just screenshots.** Check light/dark, EN/ID, long data, no/one/many, loading, empty, error, read-only and unavailable variants. Test keyboard/touch, Back/Forward, focus restoration and the server-confirmed end state. Do not claim a physical-device or production test from a browser fixture.

## Pattern index

| What you are designing | Start here |
| --- | --- |
| Measurable sizes, responsive geometry, typography, contrast and states | [Control Room UI standard](docs/design/ui-standard.md) |
| Tokens, type, radius, shell, auth and branding | [Foundations and shell](docs/design/patterns/foundations-and-shell.md) |
| Controls, overlays, feedback and content states | [Interactions and feedback](docs/design/patterns/interactions-and-feedback.md) |
| List, filter, drawer and safe account triage | [Users directory](docs/design/patterns/users-directory.md) |
| Workflow QA, style ownership, shared components | [Visual parity](docs/design/visual-parity.md) · [Styling and locale](docs/design/web-styling.md) · [Shared components](docs/design/shared-components-audit.md) |

Use a brief handoff: `Task / actor / scope → data and permissions → existing component + variant → states and copy → tested workflow and captures → release status`.

## Established implementation and acceptance

**Live baseline** is what has passed QA and is in the tested application. **Approved, in QA** means the change may be implemented but must not be described as live yet. **Proposal** means design review only. Keep speculative behavior and pending API work out of current screen instructions.

| Latest change | Status |
| --- | --- |
| Users toolbar radius, compact stat header, and desktop/mobile command search radius | Implemented; ownership and exact tokens remain in source |
| Full-bleed Users drawer and flat Access treatment | Implemented and checked in Chrome; Security-action redesign is separate |
| Directory presence | Verified with real Reverb in an isolated fixture; optional feature, do not treat missing observations as Offline |
| Admin factor recovery and force logout | Separate work; do not expose or label controls as available until owner/actor policy and release gates pass |

### Acceptance before merge

1. Compare **current and proposed** in a real running fixture; do not approve from source or snapshots alone. Capture desktop 1440, tablet 768 when layout changes, and mobile 390 and 320.
2. Cover light/dark, EN/ID, long names, no/one/many data, error/loading/empty states, and permission variants. Read captions and labels, and inspect at least one actual hover/press/focus state.
3. Exercise mouse, keyboard, touch, reduced motion, back navigation, safe areas, visual keyboard viewport, and focus return where relevant. A screenshot doesn't prove animation, focus or API correctness.
4. Run appropriate static checks and focused browser tests in a disposable fixture. Say whether the result is a design, an isolated implementation, on local main, or deployed. Do not imply physical-device or production testing from a browser fixture.

References: [Visual parity checklist](docs/design/visual-parity.md) · [Testing](docs/development/testing.md) · [Component audit](docs/design/shared-components-audit.md).
