# FitPulse interaction principles

Historical record of the first interaction pass. The follow-up restored the
original hover and animation timings and added native dashboard view
transitions for supported browsers.

This is a refinement of the existing clay interface for members and administrators.
The system is an Operate surface: people need to finish gym tasks quickly. Motion
should clarify an action or state. It should not delay access to information.

Ponytail governs implementation size. Impeccable provides the design guidance
below. The named commands are parts of Impeccable, not separate installations.

| # | Principle | Impeccable guidance | FitPulse application |
| --- | --- | --- | --- |
| 1 | Squash and stretch | animate, delight | Small press compression; the mobile primary action animates its icon inside a stationary target. |
| 2 | Anticipation | animate | Pressed state previews activation without delaying the event handler. |
| 3 | Staging | layout, distill | Keep grouped forms and one focused dialog; remove competing dashboard entrances. |
| 4 | Pose to pose | animate | CSS defines the start, settling, and final dialog poses. |
| 5 | Follow through | animate | A subtle dialog settling pose resolves within 240 ms. |
| 6 | Slow in, slow out | animate | Shared easing for arrivals and quick state changes. Continuous progress indicators may use linear timing. |
| 7 | Arcs | animate, delight | The mobile primary icon turns slightly while lifting; routine navigation stays still. |
| 8 | Secondary action | delight | Existing icon, label, and surface feedback reinforce the main action without a second competing sequence. |
| 9 | Snappy timing | animate, optimize | 120 ms feedback, 160 ms dashboard fade, 240 ms dialog arrival, with no stagger delays. |
| 10 | Exaggerated feedback | delight, clarify | Restrained compression and visible invalid-field feedback; no decorative shaking of the whole form. |
| 11 | Solid drawing | polish | Retain existing clay lighting, inset controls, and dialog elevation. |
| 12 | Appeal | polish | Consistent focus, hover, active, disabled, and loading states in the shared controls. |
| 13 | Fitts's law | adapt | Common icon controls and table-sort controls have targets at least 44 px high. |
| 14 | Bigger hit areas | adapt | Close and small icon buttons use 44-by-44 px boxes while keeping their existing icon size. |
| 15 | Hick's law | distill | Preserve mobile primary destinations and the More group; show record-specific actions in their existing context. |
| 16 | Miller's law | layout, clarify | Preserve labeled field groups, category reports, and chart periods. This is grouping guidance, not a fixed maximum of seven items. |
| 17 | Doherty threshold | optimize, harden | Keep immediate pending labels and disabled duplicate-submit controls; never hold a completed request for an animation. Network completion is not guaranteed within 400 ms. |
| 18 | Postel's law | harden, clarify | Email and search already trim surrounding whitespace and ignore case. Passwords remain exact, and server validation remains authoritative. |
| 19 | Jakob's law | harden, polish | Preserve native dialog focus, Escape, familiar navigation, visible labels, and standard submit behavior. |
| 20 | Frequency of use | quieter, animate | Navigation and record actions keep stable targets and short feedback; dashboards fade once as a group instead of replaying card choreography. |

## Inspection and focused plan

Inspected routing and role guards, login/recovery, the admin and member dashboard
shells, mobile navigation and sheets, tables, shared styles, charts, loaders,
notification UI, and the existing render checks. Existing input normalization was
also checked at the password-login API boundary.

1. Add shared feedback/easing tokens and stationary hover states; enlarge common
   icon, sort, and chart controls. Preserve the current colors and layout.
2. Replace the desktop dashboard's 360 ms entrance plus up to 240 ms of stagger
   with one 160 ms fade. Give dialogs a bounded 240 ms arrival and a reduced-motion
   alternative. Keep the existing 240 ms mobile sheet behavior.
3. Keep member and admin chart changes within 200 ms. Focus the first invalid
   login field and restore dialog focus to its opener. During password reset,
   announce the busy form, prevent duplicate submissions, and keep cancellation
   disabled until the request finishes.
4. Run the fixture browser checks, existing UI render checks, a production build,
   and diff validation. Inspect screenshots at desktop, tablet, and phone sizes.

## Verification

`scripts/test-interaction-ux.mjs` renders the real app with fixture-only API
responses. It serves the production build locally with environment-file loading disabled,
blocks outside requests, and never starts the backend. It uses an existing
Playwright installation and Microsoft Edge. No package is installed by this work.

```powershell
# If Playwright is supplied outside node_modules, use its module URL:
$env:PLAYWRIGHT_MODULE = '<file URL to an existing playwright/index.mjs>'
npm run build -- --configLoader runner
node scripts/test-interaction-ux.mjs
node scripts/test-ui-render.mjs
git diff --check
```

Screenshots default to `output/interaction-principles`. Set `UX_REVIEW_DIR` to
keep different review runs. The browser checks use fixture accounts and empty
records: they do not establish live Auth, Supabase, email, camera, payment, or
physical-device performance. External fonts and the Chart.js CDN are blocked,
so canvas charts exercise their unavailable state. Motion captures sample paused
CSS keyframes; they do not measure frame rate. Sub-300 ms CSS timing is not a
measured backend response-time guarantee.

Verified on 2026-11-27: all 27 browser checks passed, the UI render suite passed,
the production build passed, and `git diff --check` passed. Desktop admin/member
navigation, 1440/768/390 px layouts, mobile sign-out sheets, login validation,
password-reset pending controls, dialog keyboard focus, and normal/reduced motion
were exercised. The independent visual review returned `ship` for the captured
desktop dialog entrance only. Changes are on `codex/interaction-principles`.
