# FitPulse Dashboard Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement the tasks in order. Track verification below; preserve all existing uncommitted work.

**Goal:** Apply the user's dashboard brief within the existing React UI and orange clay design.

**Architecture:** Keep DashboardShell, the dashboard cards, API payloads, and enrollment verification. Reuse the analytics Chart.js hook with a shared, version-pinned CDN loader. Keep a sourced quote catalogue on the server and expose one daily quote to authenticated users.

**Tech Stack:** React 18, existing CSS variables, Express 5, Chart.js 4.5.1 through jsDelivr. No installed dependencies.

**Spec:** The user's eight requested changes: theme-aware sidebar, CDN line/doughnut charts, consistent shiny orange buttons, immediate component navigation, backend daily famous quotes, clay Create Member modal with fewer visible choices, orange Renew, and dashboard polish. This is an application dashboard; retain its information layout rather than applying marketing-page hero sections or photographs.

## Global Constraints

- Preserve existing work and authentication, RLS, ID checks, camera consent, validation, and account creation behavior.
- Use Asia/Manila for the shared daily quote; source real quotations and include attribution.
- Retain keyboard focus, reduced-motion support, data summaries, error states, and zero-data handling.
- Preserve meaningful danger and secondary action styles; primary actions share the existing orange gradient and shine.

## Review Focus

- CDN failure, concurrent chart mounts, unmount during load, and theme changes must not leak chart instances.
- Zero, unavailable, and partial scan/payment data must remain accurate and readable.
- Slow operational requests must leave the selected page visible and its errors recoverable.
- Midnight in Manila, leap day, and repeated same-day requests must choose the right quote consistently.
- Create Member must keep form values, validation, focus management, and all four verification stages.

## Tasks

- [x] Add focused RED checks for the shared CDN loader, daily quote selection/API authorization, immediate navigation, and dashboard chart rendering.
- [x] Add the pinned CDN loader and adapt the existing chart hook. Replace dashboard line/doughnut visuals using their existing live API data and readable summaries.
- [x] Fix sidebar tokens and primary/renew buttons; refine card spacing, chart sizing, and responsive dashboard layout.
- [x] Render selected page content immediately while record requests run; retain aria-busy and error handling.
- [x] Add the sourced backend quote catalogue and authenticated daily endpoint; connect the existing motivation card and refresh at the existing dashboard interval.
- [x] Apply theme-aware clay surfaces, grouped details, a compact progress indicator, optional contact disclosure, and one clear primary action to Create Member.
- [x] Run focused tests, UI rendering, production build, and isolated browser checks at desktop/tablet/phone sizes in both themes; review the final changes.

## Verification Ledger

Recovered and verified on 29 November 2026. See [the recovery ledger](../../RECOVERY-2026-11-29.md) for backups, checks, remaining database setup, and limits.
