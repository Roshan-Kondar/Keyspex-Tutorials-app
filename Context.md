# KeySpex Tutorials — Project Context

> **Purpose:** A compact, implementation-ready source of truth for AI coding agents and developers working on KeySpex Tutorials.  
> **Current development focus:** Class Owner experience only. The other roles are part of the product architecture and roadmap, but must not be implemented unless explicitly requested.

## 1. Product Overview

**Product name:** KeySpex Tutorials  
**Product type:** Coaching-class / institute management mobile application  
**Primary platform:** iOS and Android  
**Client:** Expo + React Native + TypeScript  
**Backend:** Node.js + Express.js  
**Database:** MongoDB Atlas  
**Visual identity:** Blue, white and orange  
**Core design direction:** Clean minimalism with restrained glassmorphism and subtle, smooth animations.

KeySpex Tutorials is one mobile application with role-based experiences for four user types:

1. **Class Owner** — manages branches, students, teachers, classes/batches, timetables, fees, revenue and institute analytics.
2. **Teacher** — views assigned subjects/classes, tracks student progress, records test marks, views teaching schedules and shares learning material.
3. **Student** — views timetable, marks/progress, learning material and fee notifications.
4. **Parent** — views their linked student's academic information and fee notifications.

The product must support one Owner managing **multiple branches** under the same institute/account. Data and reporting must be branch-aware.

### Current scope boundary

Build and refine the **Owner module first**. Keep the codebase and data model ready for the future Teacher, Student and Parent modules, but do not spend time implementing their dashboards or workflows now.

Do not invent unspecified product rules. Where a decision is missing, use a configurable design or mark it as `TODO — product decision required`.

## 2. Confirmed Product Decisions

| Area | Decision |
|---|---|
| Application structure | One app with role-based dashboards |
| Backend | Node.js + Express.js |
| Database | MongoDB Atlas |
| Owner account provisioning | Super Admin creates Owner accounts |
| Institute structure | One Owner can manage multiple branches |
| Fees | Support both standard course fees and student-specific custom fees |
| Payment modes | Full one-time payment or partial/installment payment |
| WhatsApp | Provider undecided; prepare an integration boundary |
| Student import | Support template-based upload and flexible column mapping |
| Owner dashboard | Revenue, pending fees, students, analytics, quick actions and recent activity |
| Visuals | Clean, minimal, responsive, lightly animated |

## 3. Recommended Technical Architecture

Use a modular client/server architecture with clear separation of UI, business logic, persistence and external services.

### Mobile application

- Expo + React Native + TypeScript.
- Expo Router for file-based navigation and route groups.
- React Native StyleSheet or a consistent styling system. Choose one primary approach and avoid mixing styling conventions without a reason.
- Reusable design tokens and UI components.
- TanStack Query (or an equivalent server-state library) for API data, caching and mutations.
- Zustand or React Context for small amounts of app/session state; do not duplicate server data in global state.
- React Hook Form + Zod for forms and validation where appropriate.
- Lucide React Native for consistent icons.
- Use a chart library compatible with the selected Expo SDK for analytics.
- Use Expo-supported secure storage for session credentials; never store secrets in plain AsyncStorage.

### Backend

- Node.js + Express.js + TypeScript.
- MongoDB Atlas with Mongoose (or an explicitly chosen equivalent ODM).
- REST API with versioned routes, e.g. `/api/v1/...`.
- Centralized authentication, authorization, validation, error handling and logging middleware.
- Environment-based configuration; validate required environment variables at startup.
- Keep controllers thin. Put business rules in services and database access in repositories/models where useful.
- Use transactions for multi-document financial or import operations when supported by the selected MongoDB deployment.

### High-level request flow

`Expo App → API client → Express routes → middleware → controllers → services → MongoDB`

External integrations (SMS, WhatsApp, file storage, payment provider) must sit behind service/provider interfaces. Do not couple core business logic directly to a vendor SDK.

### Suggested repository layout

```text
keyspex-tutorials/
├── mobile/
│   ├── app/
│   │   ├── (auth)/
│   │   ├── (owner)/
│   │   └── _layout.tsx
│   ├── src/
│   │   ├── components/
│   │   ├── features/
│   │   │   ├── dashboard/
│   │   │   ├── branches/
│   │   │   ├── students/
│   │   │   ├── teachers/
│   │   │   ├── classes/
│   │   │   ├── timetable/
│   │   │   ├── fees/
│   │   │   └── analytics/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── services/
│   │   ├── store/
│   │   ├── theme/
│   │   ├── types/
│   │   └── utils/
│   ├── assets/
│   └── package.json
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── owners/
│   │   │   ├── branches/
│   │   │   ├── students/
│   │   │   ├── teachers/
│   │   │   ├── subjects/
│   │   │   ├── classes/
│   │   │   ├── timetable/
│   │   │   ├── fees/
│   │   │   ├── payments/
│   │   │   ├── imports/
│   │   │   ├── analytics/
│   │   │   └── notifications/
│   │   ├── services/
│   │   ├── utils/
│   │   ├── app.ts
│   │   └── server.ts
│   └── package.json
├── docs/
│   └── API.md
├── .env.example
└── README.md
```

Treat this as a suggested structure, not a reason to restructure an existing working project unnecessarily. Inspect the current repository before creating, moving or replacing files.

## 4. Roles, Authentication and Access Control

### Roles

Use explicit roles: `SUPER_ADMIN`, `OWNER`, `TEACHER`, `STUDENT`, `PARENT`.

- Super Admin provisions Owner accounts.
- Owners must not be able to create other Owner or Super Admin accounts.
- Owner accounts can manage multiple branches belonging to their institute.
- Future Teacher accounts are created by an Owner and receive only the subjects/classes assigned to them.
- Student and Parent accounts are provisioned or linked through an approved Owner workflow; exact delivery and recovery flows remain to be finalized.

### Authorization requirements

- Authentication identifies the user; authorization checks role and resource ownership.
- Every Owner request must be scoped to the authenticated Owner's institute.
- Every branch-scoped request must verify that the branch belongs to that institute.
- Never trust `ownerId`, `instituteId`, `branchId`, role or permissions supplied by the client without server-side verification.
- Enforce authorization in the backend, not only by hiding mobile UI elements.
- Keep role-specific route groups and navigation guards in the app.
- Plan for refresh-token/session expiry and secure logout.
- Passwords must be hashed with a modern password-hashing algorithm; never store plaintext passwords.
- Do not expose credentials in logs, API responses or imported/exported files.

## 5. Owner Module — Functional Requirements

### 5.1 Owner dashboard

The first screen should provide a useful operational overview, not a crowded analytics wall.

Display, subject to available data:

- Total active students.
- Total teachers.
- Total branches.
- Fees collected for the selected period.
- Outstanding / overdue fees.
- Collection summary and recent payments.
- Upcoming fee dues.
- Recent activity.
- Quick actions: Add Student, Import Students, Add Teacher, Manage Fees, Timetable and View Analytics.

Dashboard data must respect the selected branch and date filters. Provide an **All Branches** view and individual branch selection. Clearly label the active filter and date range. Avoid showing fabricated sample metrics in production.

### 5.2 Branch management

Owners can manage multiple branches.

Expected capabilities:

- Create, view, edit and deactivate a branch.
- Store branch name, address/contact details and status.
- Assign students, teachers, classes/batches and timetable entries to a branch.
- Filter dashboard, fees, students and analytics by branch.
- Prevent records from being accidentally exposed across branches.
- Preserve historical financial and academic records when a branch is deactivated.

Branch deletion policy and whether students can transfer between branches are not yet specified. Prefer archive/deactivation over destructive deletion.

### 5.3 Student management

Owners can:

- Add a student manually.
- View, search, filter and edit student records.
- Assign each student to a branch and class/batch.
- Record guardian/parent contact details.
- See the student's fee plan, total payable, amount paid and outstanding balance.
- View payment history and relevant academic/class information when available.

Suggested student fields (final required fields must be confirmed before enforcing them):

- Student name and unique institute-level student code.
- Contact number and optional email.
- Parent/guardian name and contact number.
- Branch, class/batch and enrollment status.
- Admission/enrollment date.
- Fee-plan reference or custom fee configuration.
- Optional notes and metadata.

Do not assume a student's phone number is globally unique. Define uniqueness rules at the institute level and handle duplicate detection during import.

### 5.4 Excel/CSV bulk student import

Support both import modes:

**Mode A — Template-based import**
- Owner downloads a predefined Excel/CSV template.
- Template contains documented column names and an example row.
- Owner fills it and uploads the file.

**Mode B — Flexible column mapping**
- Owner uploads a supported spreadsheet.
- App previews detected columns and lets the Owner map source columns to application fields.
- Show required/missing fields and validation issues before committing.

**Required import workflow**

1. Select target branch and, where appropriate, default class/batch.
2. Upload a supported file.
3. Parse and validate the file on the server.
4. Show a preview with valid rows, invalid rows and possible duplicates.
5. Let the Owner resolve supported mapping or row-level issues.
6. Require explicit confirmation before importing.
7. Import valid records safely; do not silently discard invalid rows.
8. Return a summary: created, skipped, updated (only if update mode is explicitly selected), duplicate and failed counts.
9. Provide row-level error details and a downloadable error report where practical.

Security and reliability:
- Validate file type, size, headers, row count and cell values.
- Treat spreadsheet contents as untrusted input.
- Protect against formula injection in exported error/report files.
- Never import arbitrary roles, account permissions or internal database IDs from a spreadsheet.
- Use an import batch/job ID and an audit record.
- Avoid duplicate records on retry; use idempotency/deduplication safeguards.
- Do not make destructive updates by default. The default import mode should create new students and report duplicates for review.

### 5.5 Teacher management

Owners can:

- Create teacher accounts and issue login credentials through a secure provisioning flow.
- Edit or deactivate teacher accounts.
- Assign one or more subjects to a teacher.
- Associate teachers with relevant branches and classes/batches.
- Review assignments.

The same teacher may teach multiple subjects. Model assignments as relationships, not a single subject field. Future teacher access must be restricted to assigned subjects/classes and permitted branches.

Credential delivery method (SMS, temporary password, invitation link or another secure method) is not finalized. Do not hard-code an SMS provider.

### 5.6 Class, batch and subject management

The Owner must be able to organize students into classes/batches and define subjects offered by the institute/branch.

Keep these concepts distinct:
- **Branch:** physical or operational location.
- **Class/Batch:** teaching group or course cohort.
- **Subject:** academic subject.
- **Teacher assignment:** which teacher teaches which subject to which class/batch and branch.

A student belongs to a relevant class/batch; a class/batch can have multiple subjects and teacher assignments. Final rules for batch capacity, academic years and student transfers remain open.

### 5.7 Timetable management

Owners can upload and manage timetables.

Support a clear timetable representation with:
- Branch.
- Class/batch.
- Subject.
- Assigned teacher.
- Day/date and start/end time.
- Optional room/location.
- Effective date or timetable period.

Validate overlapping sessions and flag conflicts (teacher, class/batch and, if tracked, room). Provide a readable weekly view and a way to replace or revise a timetable without losing historical context. The exact upload format and timetable file types must be decided during implementation.

### 5.8 Fees and payment tracking

Support both:

1. **Standard course fee:** a default fee structure associated with a course/class/batch.
2. **Custom student fee:** a fee amount or plan specifically configured for an individual student.

Support:
- One-time full payment.
- Partial payments/installments.
- Owner-defined due dates and installment schedules.
- Payment recording and transaction history.
- Total fee, total paid, outstanding balance and overdue amount.
- Filters by branch, class/batch, student, payment status and date range.
- Receipts or payment acknowledgements as a future-ready capability.

Financial rules:
- Store money as integer minor units (e.g. paise) or use a safe decimal strategy; never rely on floating-point arithmetic for financial totals.
- Store currency explicitly; default display currency for this India-focused product is INR (₹), unless configured otherwise.
- A payment must be linked to the student and relevant fee obligation.
- Prevent overpayment or underpayment inconsistencies through server-side validation and explicit business rules.
- Never treat a payment reminder or UPI link as proof of payment.
- Maintain an auditable payment ledger. Do not silently edit or delete completed payment records; use correction/reversal entries with an audit trail.
- Define whether discounts, late fees, refunds and payment reversals are supported before implementing them. Do not invent their rules.

### 5.9 Payment due notifications and UPI links

The intended workflow is: when a fee becomes due/overdue, notify both the student and parent/guardian through WhatsApp and include a UPI payment URL.

Provider choice is deliberately deferred. Build a notification abstraction, for example:

- `NotificationProvider`
- `WhatsAppProvider` (future implementation)
- `SmsProvider` (future/optional)
- `NotificationService`
- `PaymentReminderJob`

Requirements:
- Keep provider credentials in server-side environment secrets.
- Record notification status, recipient, template/version, timestamp and provider reference.
- Support retry with limits and idempotency; do not send duplicate reminders on every app refresh.
- Respect consent, opt-out, applicable messaging rules and provider template requirements.
- Do not expose private student/parent information to unrelated recipients.
- Generate UPI links from validated payment details using a defined format. A UPI deep link is a payment initiation mechanism, not confirmation.
- Payment confirmation must come from a verified payment-provider/webhook or an authorized reconciliation process. Never mark a fee paid merely because a link was opened or a user says they paid.
- Reminder timing, frequency, escalation and exact message wording remain configurable/product decisions.

### 5.10 Analytics and reports

Provide institute-wide and branch-filtered analytics.

Initial useful metrics:
- Total fees expected.
- Fees collected.
- Outstanding balance.
- Overdue balance.
- Collection trend over a selected period.
- Collection breakdown by branch.
- Student counts by branch/class/batch.
- Payment status distribution.
- Recent transactions.

All analytics must:
- Respect institute and branch authorization.
- Use explicit date ranges and clearly stated filters.
- Derive totals from reliable underlying records.
- Handle empty states and partial data.
- Avoid misleading chart scales or unexplained percentages.
- Support loading, error and no-data states.
- Offer export only where the Owner is authorized to access the underlying data.

## 6. Future Role Scope — Architecture Only

These features are part of the product vision, but are not part of the current Owner-only implementation milestone.

### Teacher
- Login using Owner-provisioned account.
- View assigned branches, classes and subjects.
- Track student progress in assigned subjects.
- View conducted lecture count and weekly timetable.
- Enter class-test marks.
- Upload notes, links and photos for a specific subject and class/batch.

### Student
- Receive credentials through a yet-to-be-decided secure delivery process or from the Owner.
- View exam marks and progress.
- View timetable.
- View/download teacher-provided notes.
- Receive fee-due notifications.

### Parent
- Securely link to the correct student.
- View the linked student's timetable, academic progress and learning material as permitted.
- Receive fee-due notifications and payment information.

Design data relationships and authorization so these roles can be added without rewriting the Owner module. Do not build these screens until explicitly requested.

## 7. UI/UX and Design System

### Visual principles

- Clean, minimal and highly readable.
- Use glassmorphism selectively for elevated surfaces, overlays or highlighted panels; do not make every component translucent.
- Prioritize information hierarchy and task completion over decoration.
- Use consistent spacing, typography, corner radii, icon sizes and component states.
- Avoid clutter, excessive gradients, heavy shadows, excessive borders and oversized cards.
- Maintain strong contrast and readable text on glass surfaces.
- Use skeletons or subtle placeholders for loading; provide helpful empty and error states.

### Suggested palette

| Token | Suggested value | Usage |
|---|---|---|
| Primary blue | `#1769D2` | Primary actions, navigation, links |
| Deep blue | `#124A9C` | Pressed/strong emphasis |
| Orange | `#FF9638` | Secondary emphasis, alerts requiring attention |
| White | `#FFFFFF` | Surfaces and text on dark backgrounds |
| App background | `#F3F7FC` | Main light background |
| Primary text | `#172B4D` | Headings and body text |
| Secondary text | `#66758A` | Supporting text |
| Border | `#E2EAF3` | Subtle separators |
| Success | `#16865B` | Paid/success states |
| Warning | `#D98A19` | Due-soon states |
| Error | `#D64545` | Failed/overdue/destructive states |

Treat these as initial design tokens; centralize them so the theme can be adjusted consistently. Ensure statuses are not communicated by color alone.

### Responsive and device optimization

- Support small phones, large phones, tablets and different aspect ratios.
- Use safe-area insets and platform-aware navigation.
- Avoid fixed-width layouts and hard-coded screen dimensions.
- Use flexible layouts, `ScrollView`/`FlatList` appropriately and virtualize long lists.
- Keep forms usable with the keyboard open; handle keyboard avoidance and scroll-to-field.
- Respect system font scaling where practical.
- Test portrait layouts first; support landscape only where it improves a specific workflow.
- Optimize images and avoid unnecessarily large assets.
- Use pagination or incremental loading for large student/payment lists.
- Keep touch targets comfortably accessible and provide clear pressed, disabled and loading states.

### Motion and interaction

Use **subtle, purposeful animations** to make the app feel responsive without slowing down routine work.

Appropriate examples:
- Short fade/slide transitions between screens or panels.
- Gentle card press feedback.
- Smooth modal and bottom-sheet presentation.
- Small count/graph transitions when dashboard data changes.
- Animated loading indicators and skeleton-to-content transitions.

Rules:
- Prefer native-driver or performant animation solutions supported by the chosen Expo SDK.
- Keep most micro-interactions brief (roughly 150–250 ms); use longer transitions only when the interaction needs them.
- Avoid constant movement, decorative looping animations, excessive parallax and animation on every list row.
- Respect reduced-motion preferences where possible.
- Animation must never block input or hide important state changes.
- Maintain smooth scrolling and responsive touch feedback on mid-range Android devices.

## 8. Data Model — Initial Domain Blueprint

This is a starting model, not a final schema. Define indexes, validation and relationships during implementation.

| Entity | Purpose / important relationships |
|---|---|
| `User` | Authentication identity, role, status, credential metadata |
| `Institute` | Institute owned/managed by an Owner account |
| `Branch` | Belongs to an Institute; contains operational records |
| `Student` | Belongs to Institute and Branch; linked to class/batch and guardian details |
| `GuardianLink` | Links a Parent user/contact to one or more permitted students |
| `TeacherProfile` | Teacher-specific profile associated with a User |
| `Subject` | Institute/branch subject catalogue |
| `ClassBatch` | Teaching group within an Institute/Branch |
| `TeacherAssignment` | Teacher + subject + class/batch + branch relationship |
| `TimetableEntry` | Branch, class/batch, subject, teacher and time slot |
| `FeePlan` | Standard fee structure; may be associated with a course/class/batch |
| `StudentFee` | Student-specific fee obligation, amount and due schedule |
| `Installment` | Due amount, due date, status and associated StudentFee |
| `Payment` | Recorded transaction against a fee/installment |
| `ImportJob` | Uploaded file metadata, mapping, status and summary |
| `NotificationLog` | Recipient, channel, template, delivery state and provider reference |
| `AuditLog` | Actor, action, target, timestamp and safe change metadata |

### Data integrity rules

- Include `instituteId` on institute-owned records for tenant scoping; include `branchId` on branch-scoped records.
- Use MongoDB ObjectIds or another consistent identifier strategy; do not mix ID formats casually.
- Add indexes for common lookups: institute, branch, status, student code, class/batch and relevant dates.
- Define uniqueness at the correct scope (for example, student code unique within an institute, not necessarily globally).
- Store timestamps in UTC; format them for the user's locale/time zone in the client.
- Use soft deletion/archive status for important business records where history must remain.
- Keep payment and audit history append-oriented.
- Avoid embedding unbounded arrays such as all payments or all students inside a single document.

## 9. API Design Guidelines

Use versioned, resource-oriented REST endpoints. Exact route names may evolve, but preserve consistent conventions.

Example Owner endpoints:

```text
POST   /api/v1/auth/login
POST   /api/v1/auth/refresh
POST   /api/v1/auth/logout
GET    /api/v1/owner/profile

GET    /api/v1/branches
POST   /api/v1/branches
GET    /api/v1/branches/:branchId
PATCH  /api/v1/branches/:branchId

GET    /api/v1/students
POST   /api/v1/students
GET    /api/v1/students/:studentId
PATCH  /api/v1/students/:studentId

POST   /api/v1/students/import/preview
POST   /api/v1/students/import/confirm
GET    /api/v1/students/import/:jobId

GET    /api/v1/teachers
POST   /api/v1/teachers
PATCH  /api/v1/teachers/:teacherId
POST   /api/v1/teachers/:teacherId/assignments

GET    /api/v1/classes
POST   /api/v1/classes
GET    /api/v1/subjects
POST   /api/v1/subjects

GET    /api/v1/timetable
POST   /api/v1/timetable
POST   /api/v1/timetable/import/preview

GET    /api/v1/fees
POST   /api/v1/fees/plans
POST   /api/v1/students/:studentId/fees
GET    /api/v1/students/:studentId/fees
POST   /api/v1/payments
GET    /api/v1/payments

GET    /api/v1/analytics/overview
GET    /api/v1/analytics/collections
```

API conventions:
- Validate path parameters, query parameters and request bodies.
- Use consistent response and error formats.
- Paginate list endpoints; support search, sort and filters server-side.
- Use explicit date-range and branch filters.
- Return only fields the requesting role is permitted to see.
- Use idempotency keys for operations that may be retried, especially imports and payment-related actions.
- Never trust client-supplied totals for financial operations; calculate them on the server.
- Document endpoints and authorization requirements.

## 10. Security, Privacy and Reliability

- Enforce HTTPS in deployed environments.
- Keep MongoDB credentials, JWT secrets, storage keys and messaging-provider credentials on the server.
- Use secure password hashing, token expiry and refresh/session revocation strategy.
- Apply rate limiting to authentication and sensitive endpoints.
- Validate and sanitize all inputs; protect against injection and unsafe file uploads.
- Configure CORS narrowly for known clients where applicable.
- Avoid leaking stack traces, secrets or personal data in API errors and logs.
- Scope every query by authenticated institute and authorized branch.
- Use audit logs for sensitive actions: account provisioning, student changes, fee changes, payment entries, imports and branch changes.
- Back up the database and define a recovery process before production launch.
- Do not store card/bank credentials. Use a compliant payment provider if online payment collection is added.
- Obtain appropriate consent and follow applicable privacy, data-retention and messaging requirements.

## 11. Development Plan and Acceptance Criteria

Build in small, testable milestones. Do not generate the entire application in one pass.

### Phase 0 — Project foundation
- Inspect repository and existing code before editing.
- Confirm Expo SDK and compatible package versions.
- Set up TypeScript, Expo Router, environment configuration and linting.
- Establish design tokens, reusable components and API client.
- Set up Express server, MongoDB connection, validation and error handling.

**Done when:** app launches on target devices, server starts reliably, environment configuration is documented and the client can reach a health-check endpoint.

### Phase 1 — Authentication and Owner foundation
- Implement Super Admin-provisioned Owner login.
- Implement role-aware navigation and protected Owner routes.
- Implement institute and multi-branch foundations.
- Add secure session handling and logout.

**Done when:** only authenticated Owners can access their own institute data and branch selection works.

### Phase 2 — Owner dashboard and branch management
- Build dashboard summary cards, recent activity and quick actions.
- Add All Branches and individual branch filters.
- Build branch create/edit/list/detail workflows.

**Done when:** dashboard figures are API-backed, filter-aware and show correct loading, error and empty states.

### Phase 3 — Student management and import
- Build manual student CRUD.
- Build template download, upload, column mapping, preview, validation and confirmation.
- Add duplicate detection, import summaries and audit records.

**Done when:** valid rows import correctly, invalid rows are explained, retries do not create accidental duplicates and branch/institute isolation is tested.

### Phase 4 — Teachers, subjects, classes and timetable
- Build Owner-side teacher provisioning.
- Support multi-subject teacher assignments.
- Build class/batch and subject management.
- Build timetable create/upload/view and conflict validation.

**Done when:** assignments and timetable entries are branch-aware and conflicting sessions are clearly reported.

### Phase 5 — Fees, payments and analytics
- Build standard fee plans and custom student fees.
- Support one-time and installment schedules.
- Record payments with an auditable ledger.
- Build due/overdue views and revenue analytics.
- Add notification-provider interface; defer live WhatsApp sending until provider and compliance decisions are finalized.

**Done when:** balances are calculated server-side, payment history is auditable and analytics reconcile with the underlying fee/payment records.

### Future phases
- Teacher dashboard and academic workflows.
- Student and Parent dashboards.
- Secure credential delivery and account recovery.
- WhatsApp/SMS provider integration.
- Verified online payment integration, if required.

## 12. Testing Expectations

At minimum, test:

- Role and institute/branch authorization boundaries.
- Owner with one branch and multiple branches.
- Student creation, editing, searching and duplicate handling.
- Excel/CSV parsing, malformed files, missing fields, invalid values and retry behavior.
- Teacher with multiple subject assignments.
- Timetable overlap detection.
- Full payment, installment payment, overdue and balance calculations.
- Payment correction/reversal audit trail.
- Analytics totals against known test data.
- Empty, loading, error and offline/network-failure states.
- Small Android screen, common Android devices, iOS and tablet layouts.
- Keyboard behavior, safe areas, text scaling and reduced-motion behavior.

Use realistic test fixtures, but never use real student personal data in development screenshots or committed test files.

## 13. AI Coding-Agent Operating Rules

When working on this project, an AI coding agent must:

1. Read this file before making architectural or feature changes.
2. Inspect the existing repository, package versions and current implementation before editing.
3. Preserve working code and existing conventions unless a change is necessary and explained.
4. Work on the **Owner module only** unless explicitly instructed to expand scope.
5. Implement one coherent feature at a time; do not scaffold unrelated future modules.
6. Use TypeScript types consistently and avoid `any` unless justified.
7. Keep UI components reusable, accessible and focused.
8. Keep business logic out of presentation components.
9. Validate data on both client and server; the server is authoritative.
10. Never fabricate backend data, successful payments, analytics or notification delivery.
11. Include loading, empty, error, success and disabled states for user-facing workflows.
12. Ensure every list, dashboard and report respects institute and branch authorization.
13. Use responsive layouts and restrained animations; performance and clarity take priority over visual effects.
14. Do not introduce a new dependency without checking Expo SDK compatibility and explaining its purpose.
15. Do not overwrite configuration files, environment files or existing features without inspecting them first.
16. Update this context or the relevant project documentation when a confirmed product decision changes.
17. Clearly report files changed, behavior implemented, validation performed and remaining TODOs.

### Definition of done for each feature

A feature is not complete merely because its screen looks correct. It must include:
- Correct navigation and access control.
- Typed UI and API contracts.
- Server-side validation and authorization where data is involved.
- Loading, empty, error and success states.
- Responsive behavior and accessible interaction.
- Relevant tests or a clearly stated testing gap.
- No hard-coded secrets or misleading mock success states.

## 14. Open Product Decisions

Do not silently decide these. Raise them when the related feature is about to be implemented.

- Institute identity/profile fields and Owner onboarding details.
- Branch transfer rules for students, teachers and fee balances.
- Academic year, course, class and batch structure.
- Required student fields and student-code generation rules.
- Parent account linking and credential delivery.
- Teacher credential delivery and password-reset flow.
- Timetable upload formats and recurring schedule rules.
- Installment schedule rules, discounts, late fees, refunds and reversals.
- Whether online payment collection is required and which provider to use.
- WhatsApp/SMS provider, approved templates, reminder timing and consent process.
- Import update mode and exact duplicate-resolution policy.
- Receipt format, exports and data-retention policy.
- Super Admin web console requirements.

---

**Guiding principle:** Build KeySpex Tutorials as a secure, branch-aware coaching management product. Keep the Owner experience simple and efficient, keep financial records trustworthy, and make future role expansion possible without implementing those roles prematurely.
