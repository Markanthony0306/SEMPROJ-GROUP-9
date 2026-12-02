# Admin Reference Style and Help Center Implementation Plan

**Goal:** Apply the supplied Settings reference across all admin pages and add a working Help Center to Preferences.

**Architecture:** Keep the existing React pages and API operations. Apply a scoped admin visual system through DashboardShell, reshape the existing Settings forms into profile/security columns and a preferences tab, and add a reusable HelpCenter for desktop and mobile navigation.

**Tech stack:** Existing React, CSS, Vite, and Node checks; no added dependencies.

**Spec:** The user supplied Settings Dashboard Page.jpg and confirmed that its style should apply to all admin pages.

## Constraints

- Preserve existing work, FitPulse branding, account validation, and confirmation flows.
- Preserve ten-row pagination and directional page transitions; tables must not scroll internally.
- Use the reference for layout and styling; do not introduce its fictional business details or unsupported settings.
- Make header page search, help search, settings navigation, and Help Center links functional.
- Support desktop, tablet, phone, dark mode, keyboard operation, and reduced motion.

## Implementation

- [x] Extend scripts/test-ui-render.mjs with failing admin navigation, Settings security, and Help Center checks.
- [x] Update DashboardShell.jsx and add styles/admin-layout.css for the shared header, sidebar, account area, typography, and flat surfaces.
- [x] Update AdminSettingsSection.jsx around existing profile, email, password, gym, and notification controls; preserve their handlers.
- [x] Add HelpCenter.jsx and its stylesheet with role-appropriate, searchable guidance and real page links.
- [x] Wire Help Center into AdminStaffPage.jsx, UserPage.jsx, and desktop/mobile Preferences navigation.
- [x] Run production build, render checks, and pagination tests.
- [x] Inspect live fixture screenshots and exercise page search, Settings tabs, Help Center filtering, keyboard controls, mobile navigation, and pagination.

## Review focus

- Email changes must retain current-password verification and confirmation emails.
- Password changes must retain confirmation, policy guidance, and errors.
- Keep role permissions unchanged. The later member-design request extends the same visual system to member pages.
- Long tables must retain page-level scrolling, ten rows, and functioning page controls.
- Help Center must be reachable from every navigation location that lists it.

## Verification

- `npm run build`, `node scripts/test-ui-render.mjs`, `node scripts/test-record-pagination.mjs`, and `git diff --check` pass.
- Live browser fixtures passed at widths 1440, 1024, 820, and 390, including dark mode and reduced motion.
- Verified settings keyboard navigation, cancel/reset, save callbacks, password mismatch handling, and secure email controls.
- Verified Help Center page search/navigation, article search, category filters, accordion answers, empty results, quick links, and mobile Preferences.
- Verified six record tables retain 10/10/5 rows for 25 records, correct page controls and slides, and no internal table scrolling.
- Measured primary button contrast at 4.56:1; adjusted Settings and Help Center to grow naturally on shorter screens.
- Checks used isolated fixture data. No live account, email, or database changes were submitted.
- Final read-only code review found one password-toggle spacing regression. Restored the 56px input clearance and verified long-password visibility toggles on desktop and phone. No actionable review findings remain.

Suggested commit: `feat: restyle admin pages and add Help Center`.

## Member design follow-up

The user subsequently requested the latest design on member pages too. Reuse the existing dashboard theme and header, retain member navigation and scoped records, and arrange member profile/security settings in the same columns.

- [x] Share the reference theme and page header through DashboardShell without adding admin actions to member navigation.
- [x] Update member Settings around its existing photo, name, phone, secure email, password, Pulsy preference, and privacy controls.
- [x] Verify the member theme marker and workspace with the render checks; retain ten-row pagination tests and a successful production build.
- [x] Complete real-browser checks at 1440, 1024, 768, and 390 pixels, in light/dark modes and reduced motion. Verified member Help Center/search/links, profile save/reset, secure email fields, password-toggle clearance, QR rendering, and 10/10/5 pagination for both record tables without internal scrolling. Checks used sample records and intercepted API writes; no live account changes were made.

Suggested follow-up commit: `feat: apply shared dashboard design to member pages`.
