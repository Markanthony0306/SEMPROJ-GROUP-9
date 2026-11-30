# Graph Report - server  (2026-11-27)

## Corpus Check
- Corpus is ~48,084 words - fits in a single context window. You may not need a graph.

## Summary
- 752 nodes · 1651 edges · 31 communities (29 shown, 2 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 61 edges (avg confidence: 0.85)
- Token cost: unavailable (semantic-agent tool does not expose usage)

## Community Hubs (Navigation)
- Biometric Worker Verification
- Identity and Login Routes
- Sessions and Event Streams
- Accounts and Profile Updates
- Member Update Workflow
- API Routes and Cleanup
- Report Records
- Attendance and QR Scanning
- Password Recovery Workflow
- Supabase Account Authentication
- Biometric Setup Documentation
- Membership Plans and Renewal
- Analytics and Revenue
- Password Change Workflow
- Payments and Notifications
- Database Persistence
- Account Rules and Dependencies
- Application Startup
- Membership Reminder Delivery
- Member Registration Workflow
- Member Codes and QR
- Runtime Configuration Checks
- Email Templates and Delivery
- Administrator Bootstrap Tests
- Member Registration Persistence
- Membership Renewal Workflow
- Dependency and Gateway Wiring
- Membership Repository
- Account Seed Persistence
- Membership Alert Scheduling
- Admin Notification Inbox

## God Nodes (most connected - your core abstractions)
1. `registerApiRoutes()` - 27 edges
2. `createDependencies()` - 25 edges
3. `createSupabaseAccountService()` - 21 edges
4. `identityVerificationRoutes()` - 19 edges
5. `BiometricError` - 19 edges
6. `BiometricWorkerTests` - 17 edges
7. `serviceError()` - 15 edges
8. `createSessionAuth()` - 13 edges
9. `accountRoutes()` - 13 edges
10. `verify_id()` - 12 edges

## Surprising Connections (you probably didn't know these)
- `createDependencies()` --indirect_call--> `addMembershipDays()`  [INFERRED]
  bootstrap/createDependencies.js → lib/accountRules.js
- `createDependencies()` --indirect_call--> `availablePlan()`  [INFERRED]
  bootstrap/createDependencies.js → lib/accountRules.js
- `createDependencies()` --indirect_call--> `membershipStatus()`  [INFERRED]
  bootstrap/createDependencies.js → lib/accountRules.js
- `createDependencies()` --indirect_call--> `paymentMethod()`  [INFERRED]
  bootstrap/createDependencies.js → lib/accountRules.js
- `createDependencies()` --indirect_call--> `publicAccount()`  [INFERRED]
  bootstrap/createDependencies.js → lib/accountRules.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Local OCR, face detection, and face recognition stack** — biometrics_readme_offline_verification, biometrics_readme_tesseract_ocr, biometrics_readme_yunet, biometrics_readme_sface [EXTRACTED 1.00]

## Communities (31 total, 2 thin omitted)

### Community 0 - "Biometric Worker Verification"
Cohesion: 0.06
Nodes (24): BiometricWorkerTests, best_face(), check_motion_evidence(), configure_tesseract(), cosine(), crop_philid_card(), descriptor(), document_guidance() (+16 more)

### Community 1 - "Identity and Login Routes"
Cohesion: 0.08
Nodes (40): DEMO_ACCOUNTS, identityVerificationRoutes(), loadFaceLoginAccount(), readMemberFaceProof(), respondFailure(), embedding, frames, motion (+32 more)

### Community 2 - "Sessions and Event Streams"
Cohesion: 0.05
Nodes (24): createSessionAuth(), checkSession(), createSession(), validateEventSession(), verifySession(), logoutHandler(), middleware(), EquipmentRepository (+16 more)

### Community 3 - "Accounts and Profile Updates"
Cohesion: 0.06
Nodes (21): MemberDeactivationRepository, deletionError(), MemberDeletionRepository, ProfileUpdateRepository, accountRoutes(), registerProfileUpdateRoutes(), account, setup() (+13 more)

### Community 4 - "Member Update Workflow"
Cohesion: 0.09
Nodes (10): MemberUpdateRepository, MemberUpdateRepositoryError, registerMemberUpdateRoutes(), MemberUpdateError, MemberUpdateService, createService(), MemberUpdateWorkflow, MemberUpdateWorkflowError (+2 more)

### Community 5 - "API Routes and Cleanup"
Cohesion: 0.11
Nodes (21): registerApiRoutes(), createSupabaseAuthClient(), pendingOperations, withMemberAccountLock(), analyticsRoutes(), avatarRoutes(), isJpeg(), registerSettingsRoutes() (+13 more)

### Community 6 - "Report Records"
Cohesion: 0.10
Nodes (9): ReportRepository, ReportRepositoryError, reportRoutes(), invalid(), REPORT_COLLECTIONS, reportRecordInput(), ReportError, ReportService (+1 more)

### Community 7 - "Attendance and QR Scanning"
Cohesion: 0.12
Nodes (6): AttendanceRepository, scannerRoutes(), AttendanceError, AttendanceService, membershipFailure(), AttendanceWorkflow

### Community 8 - "Password Recovery Workflow"
Cohesion: 0.13
Nodes (8): PasswordRecoveryRepository, registerPasswordRecoveryRoutes(), PasswordRecoveryService, PasswordRecoveryWorkflowError, PasswordRecoveryWorkflow, generic, resetArgs, setup()

### Community 9 - "Supabase Account Authentication"
Cohesion: 0.25
Nodes (28): accountPatch(), createSupabaseAccountService(), checkCollision(), createAccount(), deleteCreatedAccount(), findAuthCollision(), findCollision(), findProfile() (+20 more)

### Community 10 - "Biometric Setup Documentation"
Cohesion: 0.08
Nodes (17): FitPulse offline ID and facial verification documentation, Atomic member-registration wrapper, Biometric face enrollment, FITPULSE_BIOMETRIC_PYTHON, FITPULSE_TESSERACT_EXE, 025_remove_identity_verification.sql, 026_configure_gcash_payment_method.sql, 027_payment_methods_and_face_enrollment.sql (+9 more)

### Community 11 - "Membership Plans and Renewal"
Cohesion: 0.12
Nodes (8): Membership, NOW, membershipRenewalRoutes(), createTestApp(), makeService(), MembershipError, MembershipService, createService()

### Community 12 - "Analytics and Revenue"
Cohesion: 0.15
Nodes (10): AnalyticsRepository, readPages(), addDays(), AnalyticsService, centavos(), dateFormat, manilaDateKey(), midnight() (+2 more)

### Community 13 - "Password Change Workflow"
Cohesion: 0.18
Nodes (9): ChangePasswordRepository, registerChangePasswordRoutes(), ChangePasswordError, ChangePasswordService, ChangePasswordWorkflow, change(), expectRejection(), setup() (+1 more)

### Community 14 - "Payments and Notifications"
Cohesion: 0.15
Nodes (7): PaymentRepository, PaymentRepositoryError, registerActivityAndPaymentRoutes(), emitPayment(), PaymentService, PaymentValidationError, PaymentWorkflow

### Community 15 - "Database Persistence"
Cohesion: 0.23
Nodes (14): accountFromRow(), byId(), fail(), latestSubscriptions(), loadAccount(), loadDatabase(), same(), saveChanges() (+6 more)

### Community 16 - "Account Rules and Dependencies"
Cohesion: 0.22
Nodes (7): addMembershipDays(), availablePlan(), membershipStatus(), paymentMethod(), publicAccount(), validAccountInput(), generateTemporaryPassword()

### Community 17 - "Application Startup"
Cohesion: 0.20
Nodes (10): createFitPulseApp(), startReminders(), supabase, httpErrorHandler(), { app, port, host, accountSeedWorkflow, startReminders, startRockyAlerts }, serverReady, createEmailDelivery(), emailConfiguration() (+2 more)

### Community 18 - "Membership Reminder Delivery"
Cohesion: 0.25
Nodes (11): from(), expiryEmail(), checkMembershipReminderSetup(), createMembershipReminderService(), checkDue(), runDue(), sendReminder(), databaseCode() (+3 more)

### Community 19 - "Member Registration Workflow"
Cohesion: 0.23
Nodes (9): cleanupRejectedAuthUser(), CONFIRMED_SQL_REJECTIONS, identityDiagnostic(), isConfirmedRollback(), logAuthCreationDiagnostic(), MemberRegistrationWorkflow, MemberRegistrationWorkflowError, makeWorkflow() (+1 more)

### Community 20 - "Member Codes and QR"
Cohesion: 0.21
Nodes (4): migrateMemberAccess(), createMemberCode(), ensureMemberCodes(), issueMembershipQr()

### Community 21 - "Runtime Configuration Checks"
Cohesion: 0.22
Nodes (5): cwd, ./server/bootstrap/createFitPulseApp.js, createRuntimeConfig(), directory, loadEnvironmentFile()

### Community 22 - "Email Templates and Delivery"
Cohesion: 0.31
Nodes (7): assertEmailAccepted(), emailLayout(), escapeHtml(), logoPath, recoveryEmail(), welcomeEmail(), sendPasswordRecovery()

### Community 23 - "Administrator Bootstrap Tests"
Cohesion: 0.24
Nodes (3): AccountSeedWorkflow, bootstrap, makeWorkflow()

### Community 24 - "Member Registration Persistence"
Cohesion: 0.27
Nodes (3): MemberRegistrationPersistenceError, MemberRegistrationRepository, request

### Community 25 - "Membership Renewal Workflow"
Cohesion: 0.25
Nodes (3): MembershipRenewalWorkflow, paymentDetails, planRecord

### Community 26 - "Dependency and Gateway Wiring"
Cohesion: 0.36
Nodes (3): createDependencies(), SupabaseDatabaseGateway, createAdminNotificationService()

### Community 29 - "Membership Alert Scheduling"
Cohesion: 0.52
Nodes (5): manilaDay(), memberExpiryDue(), membershipAlertType(), startRockyMembershipAlerts(), check()

### Community 30 - "Admin Notification Inbox"
Cohesion: 0.53
Nodes (5): buildAdminNotifications(), list(), key(), readAll(), reminderType()

## Knowledge Gaps
- **9 isolated node(s):** `./server/bootstrap/createFitPulseApp.js`, `FITPULSE_TESSERACT_EXE`, `FITPULSE_BIOMETRIC_PYTHON`, `Supabase public.payment_methods: Cash and GCash`, `Atomic member-registration wrapper` (+4 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 210 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `registerApiRoutes()` connect `API Routes and Cleanup` to `Identity and Login Routes`, `Sessions and Event Streams`, `Accounts and Profile Updates`, `Member Update Workflow`, `Report Records`, `Attendance and QR Scanning`, `Password Recovery Workflow`, `Membership Plans and Renewal`, `Password Change Workflow`, `Payments and Notifications`, `Application Startup`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `registerApiRoutes()` (e.g. with `createSupabaseAuthClient()` and `withMemberAccountLock()`) actually correct?**
  _`registerApiRoutes()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `./server/bootstrap/createFitPulseApp.js`, `FITPULSE_TESSERACT_EXE`, `FITPULSE_BIOMETRIC_PYTHON` to the rest of the system?**
  _9 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Biometric Worker Verification` be split into smaller, more focused modules?**
  _Cohesion score 0.058823529411764705 - nodes in this community are weakly interconnected._
- **Why does `createDependencies()` connect `Dependency and Gateway Wiring` to `Identity and Login Routes`, `Sessions and Event Streams`, `Membership Plans and Renewal`, `Account Rules and Dependencies`, `Application Startup`, `Member Registration Workflow`, `Administrator Bootstrap Tests`, `Member Registration Persistence`, `Membership Renewal Workflow`, `Membership Repository`, `Account Seed Persistence`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `createDependencies()` (e.g. with `addMembershipDays()` and `availablePlan()`) actually correct?**
  _`createDependencies()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **Should `Identity and Login Routes` be split into smaller, more focused modules?**
  _Cohesion score 0.07837301587301587 - nodes in this community are weakly interconnected._
## Scope and integrity limits

This graph covers server/ only. SQL migrations and the live Supabase deployment were not scanned or verified by this graph. Two JavaScript test files yielded no symbols. The integrity check reported 91 dangling-endpoint edges, 5 self-loop edges, and 99 endpoint-pair collapses in the undirected graph. The graph may be incomplete; verify paths against source.

Token accounting: semantic-agent usage was not exposed by the collaboration tool. Numeric zero token fields are placeholders, not a measured zero cost.

`graphify-out/` was written into the working tree and is not ignored, so it appears in git status. Add it to .gitignore or commit only the outputs your team should share. See https://docs.graphify.com/guides/team-workflows.
