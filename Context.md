# KeySpex Tutorials — Project Context

> **Purpose:** Implementation-ready architectural and UI specification for developers and AI coding agents.  
> **Completed & Protected:** Class Owner experience (`OWNER`, Phases 0–5) and core Student experience (`STUDENT`, Phases S1–S5). See [docs/API.md](./docs/API.md).  
> **Immediate Addition (Pre-Parent):** **Student Calendar (`STUDENT` Phase S6)** — interactive monthly calendar showing **exam dates**, **timetable**, and **classwork/homework**.  
> **Primary Focus:** **Parent View (`PARENT`, Phases P1–P5)** — multi-child `GuardianLink` provisioning, **calendar (attendance + exam dates)**, **academics (exams/marks, teacher reviews & timetable — no notes)**, **fees/UPI & shareable receipts**, and **notifications**.  
> **Deferred:** `TEACHER` view UI/endpoints must not be built yet, though new schemas (`ClassworkTask`, `AttendanceSession`, `AttendanceRecord`, `StudentFeedback`) must be Teacher-ready without future migrations.

---

## 1. Product Overview & Scope Boundaries

**KeySpex Tutorials** is a multi-branch coaching-class application (`iOS`, `Android`, and `Web` preview) built with one shared codebase for four user roles:

1. **Class Owner (`OWNER` — Done, Protected)**  
   Manages branches, students (manual entry and Excel/CSV import), teachers, classes, subjects, timetables, fees, payments, revenue analytics, payment reminders, and portal credential issuance.
2. **Student (`STUDENT` — Core Done + Phase S6 Calendar Addition)**  
   Logs in with `studentCode` (`KSPX-0001`) or Email, tracks exam marks & progress, views weekly timetable, views/downloads teacher study materials (notes), views fee dues with UPI payment links and notifications, and views an interactive **Calendar** with **exam dates**, **timetable**, and **classwork/homework**.
3. **Parent (`PARENT` — Active Focus)**  
   Receives a Parent Login ID & temporary password via SMS/WhatsApp or directly from the Class Owner, logs in to view all linked children via a **Child Switcher**, checks an interactive **Calendar** showing **day-by-day attendance & exam dates**, tracks **fees & payment history with shareable receipts + UPI links**, reviews **exams/marks, performance trends & teacher reviews/feedback**, views the child's **weekly timetable**, and receives **notifications**. *(Study notes/downloads are intentionally excluded from Parent View.)*
4. **Teacher (`TEACHER` — Deferred)**  
   Future portal to view assigned subjects/classes, mark daily batch attendance, post classwork/homework, enter exam/class-test marks, write student reviews/feedback, and upload study materials.

### Non-Regression & Scope Boundary
- **Do not modify or break existing `OWNER` flows or existing `STUDENT` tabs (`Home`, `Timetable`, `Marks`, `Notes`, `Fees`, `Notifications`, `Profile`).**
- **Additive `STUDENT` Calendar change (Phase S6 only):**
  - Add `ClassworkTask` model, `GET /api/v1/student/calendar`, and `(student)/calendar.tsx` reachable via a Calendar icon button in `StudentHeader` and a quick link on Student Home/Timetable—keeping existing Student tabs and tests untouched.
- **Additive `OWNER` change (Phase P1 only):**
  - Add a **Parent Portal Access** section inside `mobile/src/app/(owner)/students/[studentId].tsx` (mirroring the existing Student Portal Access card) and `POST /api/v1/students/:studentId/parent-credentials` on the server.
  - Extend `GET /api/v1/students/:studentId` response with additive `parentCredentialStatus` metadata.
- Only touch shared auth/app entry files (`login.tsx`, `_layout.tsx`, `index.tsx`, `authStore.ts`) to allow the `PARENT` role alongside `OWNER` and `STUDENT`.
- **Do not** build `TEACHER` UI screens or teacher-portal routes yet.
- **Do not** include study notes/materials in `PARENT` routes or UI.
- Reuse shared components (like `CalendarGrid`) and shared server query helpers—**never duplicate logic** across Student and Parent modules.

---

## 2. Tech Stack & Repository Layout

Use already-installed dependencies. Do not add new packages without verifying Expo SDK compatibility first.

### Mobile (`mobile/`)
- **Core:** Expo (`~58.1`), React Native (`0.88.2`), React (`19.3.0`), TypeScript (`mobile/src/app/`).
- **Navigation:** Expo Router (`~58.1`) with typed routes and React Compiler enabled (`mobile/app.json`).
- **Data & State:** TanStack Query (`@tanstack/react-query`) for server state; Zustand (`authStore.ts`) for session, active branch/date filters, and `selectedChildId` only; Axios (`apiClient.ts`).
- **Forms & Validation:** React Hook Form + Zod (`zod` v4 + `@hookform/resolvers`).
- **UI & Media:** `lucide-react-native`, `expo-blur`, `expo-glass-effect`, `react-native-svg`, `react-native-reanimated`.
- **Device & Files:** `expo-secure-store`, `expo-file-system`, `expo-sharing`, `expo-linking`, `expo-web-browser`.
- **Existing UI Primitives (`mobile/src/components/ui/`):** `GlassCard`, `SurfaceCard`, `AppButton`, `FormField`, `StatusBadge`, `LoadingSkeleton`, `EmptyState`, `ErrorState`, `AnimatedPressable`, `CollectionBarChart`, `BranchFilterBar`.
- **Theme Tokens (`mobile/src/theme/tokens.ts`):** `Brand`, `Palette`, `Spacing`, `Radii`, `Typography`, `Motion`, `Shadows`.

### Server (`server/`)
- **Core:** Node.js, Express 5, TypeScript, Mongoose (MongoDB Atlas, Docker replica set, or `dev:memory`).
- **Auth & Validation:** `argon2` (`argon2id`), JWT access tokens, rotating SHA-256 refresh tokens, Zod.
- **Files & Testing:** Multer, ExcelJS, `csv-parse`, Pino logger, Vitest + Supertest.

### Key File Map (Full Codebase: Owner, Student & Parent)

```text
mobile/src/
├── app/
│   ├── _layout.tsx                       # [Update - Additive] Restore OWNER, STUDENT, and PARENT sessions
│   ├── index.tsx                         # [Update - Additive] Redirect by role: OWNER, STUDENT, or PARENT
│   ├── (auth)/
│   │   ├── _layout.tsx                   # [Done - Protected] Auth stack layout
│   │   ├── login.tsx                     # [Update - Additive] Allow PARENT role + __DEV__ Parent quick-fill
│   │   └── change-password.tsx           # [Done - Protected] Mandatory first-login password update
│   ├── (owner)/                          # [Done - Protected] Class Owner portal
│   │   ├── _layout.tsx                   # Owner role guard + stack screens
│   │   ├── (tabs)/
│   │   │   ├── _layout.tsx               # 5 Owner bottom tabs
│   │   │   ├── index.tsx                 # Owner dashboard overview
│   │   │   ├── students.tsx              # Student directory & search
│   │   │   ├── academics.tsx             # Branches, classes, subjects, teachers & timetable hub
│   │   │   ├── fees.tsx                  # Fee plans, assignments & dues
│   │   │   └── analytics.tsx             # Revenue & collection analytics
│   │   ├── branches/
│   │   │   ├── index.tsx                 # Branch list & creation
│   │   │   └── [branchId].tsx            # Branch detail & settings
│   │   ├── classes/index.tsx             # Class/batch management
│   │   ├── fees/
│   │   │   ├── plans.tsx                 # Standard fee plans
│   │   │   ├── assign.tsx                # Assign fee to student
│   │   │   └── record-payment.tsx        # Record manual/UPI payment
│   │   ├── students/
│   │   │   ├── new.tsx                   # Create student
│   │   │   ├── import.tsx                # Excel/CSV bulk student import
│   │   │   └── [studentId].tsx           # [Update - Additive] Keep Student card + add Parent Portal Access card
│   │   ├── teachers/
│   │   │   ├── index.tsx                 # Teacher directory
│   │   │   └── [teacherId].tsx           # Teacher detail & assignments
│   │   └── timetable/index.tsx           # Weekly timetable management
│   ├── (student)/                        # [Done - Protected + Phase S6 Calendar]
│   │   ├── _layout.tsx                   # [Update - Additive] Register calendar stack screen
│   │   ├── (tabs)/
│   │   │   ├── _layout.tsx               # 4 floating glass tabs (Home, Timetable, Marks, Notes)
│   │   │   ├── index.tsx                 # Student home overview (+ Calendar quick card/link)
│   │   │   ├── timetable.tsx             # Weekly timetable
│   │   │   ├── marks.tsx                 # Exam marks & progress chart
│   │   │   └── notes.tsx                 # Study materials & downloads
│   │   ├── calendar.tsx                  # [New - Phase S6] Monthly Calendar (exams, timetable, classwork/homework)
│   │   ├── fees.tsx                      # Fee dues, history & UPI launcher
│   │   ├── notifications.tsx             # Student notification inbox
│   │   └── profile.tsx                   # Student profile & logout
│   └── (parent)/                         # [New] Parent portal route group (NO notes feature)
│       ├── _layout.tsx                   # Role guard (PARENT) + stack screens
│       ├── (tabs)/
│       │   ├── _layout.tsx               # 4 floating glass tabs (Home, Calendar, Academics, Fees)
│       │   ├── index.tsx                 # Parent Home overview + today's attendance & fee banner
│       │   ├── calendar.tsx              # Interactive monthly Calendar (attendance + exam dates) & logs
│       │   ├── academics.tsx             # Segmented: Exams & Marks + Reviews | Timetable
│       │   └── fees.tsx                  # Fee dues, UPI launcher, ledger & shareable receipts
│       ├── notifications.tsx             # In-app Parent notification inbox
│       └── profile.tsx                   # Parent profile, linked children overview & logout
├── components/
│   ├── parent/                           # [New] ParentHeader (with ChildSwitcher), ReceiptSheet
│   ├── student/                          # [Update - Additive] StudentHeader (+ Calendar icon button), MarksTrendChart
│   └── ui/                               # [Done + CalendarGrid] AnimatedPressable, AppButton, BranchFilterBar,
│                                         #   CalendarGrid [New shared], CollectionBarChart, FormField,
│                                         #   GlassCard, SurfaceCard, StateView, StatusBadge
├── hooks/
│   ├── useOwnerData.ts                   # [Update - Additive] Add issueParentCredentials mutation
│   ├── useStudentData.ts                 # [Update - Additive] Add useStudentCalendar hook
│   └── useParentData.ts                  # [New] Parent TanStack Query hooks keyed by selectedChildId
├── lib/                                  # [Done] apiClient.ts, queryClient.ts, resolveApiUrl.ts, storage.ts
├── services/
│   ├── ownerApi.ts                       # [Update - Additive] issueParentCredentials endpoint call
│   ├── studentApi.ts                     # [Update - Additive] Add getCalendar endpoint call
│   └── parentApi.ts                      # [New] /api/v1/parent/* API client methods
├── store/
│   └── authStore.ts                      # [Update - Additive] selectedChildId state (cleared on logout)
├── theme/tokens.ts                       # [Done] Brand, Palette, Spacing, Radii, Typography, Motion, Shadows
├── types/api.ts                          # [Update - Additive] Calendar, ClassworkTask, Parent, Feedback & Receipt DTOs
└── utils/                                # [Done] format.ts, studentHelpers.ts

server/src/
├── app.ts                                # [Update - Additive] Mount /api/v1/parent -> parentPortalRouter
├── server.ts                             # [Done] Server entrypoint
├── config/                               # [Done] db.ts, env.ts, logger.ts
├── middleware/
│   ├── auth.ts                           # [Done] JWT & user status verification
│   ├── authorize.ts                      # [Update - Additive] requireParentContext, getParentAuth, assertParentChildAccess
│   └── ...                               # [Done] errorHandler.ts, idempotency.ts, rateLimit.ts, validate.ts
├── models/
│   ├── User.ts                           # [Done] Supports OWNER, TEACHER, STUDENT, PARENT roles + sparse loginId/email
│   ├── Institute.ts                      # [Update - Additive] settings.parentCodeNextSeq (default: 1)
│   ├── Branch.ts                         # [Done] Multi-branch entity
│   ├── ClassBatch.ts                     # [Done] Batch entity
│   ├── Subject.ts                        # [Done] Subject entity
│   ├── TeacherProfile.ts                 # [Done] Teacher profile
│   ├── TeacherAssignment.ts              # [Done] Teacher-subject-batch link
│   ├── TimetableEntry.ts                 # [Done] Weekly timetable slots
│   ├── Student.ts                        # [Done] Student record + guardian metadata
│   ├── GuardianLink.ts                   # [Done/Verify] Active parentUserId <-> studentId link per institute
│   ├── FeePlan.ts                        # [Done] Standard fee plan templates
│   ├── StudentFee.ts                     # [Done] Student fee assignments
│   ├── Installment.ts                    # [Done] Installment schedules
│   ├── Payment.ts                        # [Done] Immutable payment & reversal ledger
│   ├── Assessment.ts                     # [Done] Exams / class tests
│   ├── StudentMark.ts                    # [Done] Student scores & exam remarks
│   ├── StudyMaterial.ts                  # [Done] Notes (PDF, image, link, text note — Student only)
│   ├── StudentNotification.ts            # [Done] Student in-app notifications
│   ├── NotificationLog.ts                # [Done] External SMS/WhatsApp delivery audit log
│   ├── AuditLog.ts                       # [Done] Sensitive action audit trail
│   ├── ImportJob.ts                      # [Done] Excel/CSV import tracking
│   ├── IdempotencyRecord.ts              # [Done] Idempotent request cache
│   ├── RefreshToken.ts                   # [Done] Rotating refresh tokens
│   ├── enums.ts                          # [Done] Shared enums (ROLES, statuses, days, payment modes)
│   ├── ClassworkTask.ts                  # [New - Phase S6] Daily classwork & homework tasks (Teacher-ready)
│   ├── AttendanceSession.ts              # [New - Phase P2] Daily batch attendance header (Teacher-ready)
│   ├── AttendanceRecord.ts               # [New - Phase P2] Per-student daily status: PRESENT | ABSENT | LATE | EXCUSED
│   ├── StudentFeedback.ts                # [New - Phase P2] Teacher/coaching reviews, category, sentiment & ratings
│   └── ParentNotification.ts             # [New - Phase P2] In-app alerts for fees, attendance, marks, feedback & timetable
├── modules/
│   ├── auth/                             # [Done] admin.routes.ts, auth.routes.ts, auth.service.ts
│   ├── branches/                         # [Done] branch.routes.ts, branch.service.ts
│   ├── classes/                          # [Done] class.routes.ts
│   ├── subjects/                         # [Done] subject.routes.ts
│   ├── teachers/                         # [Done] teacher.routes.ts, teacher.service.ts
│   ├── timetable/                        # [Done] timetable.routes.ts, timetable.service.ts
│   ├── dashboard/                        # [Done] dashboard.routes.ts, dashboard.service.ts
│   ├── analytics/                        # [Done] analytics.routes.ts, analytics.service.ts
│   ├── fees/                             # [Done] fee.routes.ts, fee.service.ts
│   ├── payments/                         # [Done] payment.routes.ts, payment.service.ts
│   ├── imports/                          # [Done] import.routes.ts, import.service.ts
│   ├── audit/                            # [Done] audit.service.ts
│   ├── health/                           # [Done] health.routes.ts
│   ├── student-portal/                   # [Update - Additive] Add GET /api/v1/student/calendar (keep existing routes intact)
│   ├── students/                         # [Update - Additive] POST /:studentId/parent-credentials + status in detail
│   ├── notifications/                    # [Update - Additive] Sync GUARDIAN fee reminders into ParentNotification
│   └── parent-portal/                    # [New] /api/v1/parent/* routes & service (scoped via GuardianLink)
├── services/storage/storage.provider.ts  # [Done] LocalDiskStorageProvider + S3-ready file boundary
├── scripts/
│   ├── dev-memory.ts                     # [Update - Additive] Seed classwork/homework, demo parent KSPX-P-0001, 2nd sibling, attendance & reviews
│   └── provision-owner.ts                # [Done] Owner CLI provisioning
├── types/express.d.ts                    # [Update - Additive] Add ParentAuthContext & req.parentAuth
└── utils/                                # [Done] csvSafe.ts, money.ts, pagination.ts
```

---

## 3. Core Architecture & Security Rules

- **Strict Server-Side `GuardianLink` Scoping:** Every `/api/v1/parent/*` endpoint that accesses child data must require a `studentId` parameter, validate it as a Mongo `ObjectId`, and verify an `ACTIVE` `GuardianLink` matching `{ instituteId: req.parentAuth.instituteId, parentUserId: req.parentAuth.userId, studentId, status: 'ACTIVE' }`. Never trust `studentId`, `branchId`, or `instituteId` from request bodies/headers without verifying the link.
- **Active Account & Enrollment Enforcement:** Reject requests if `User.status !== 'ACTIVE'` or `Institute.status !== 'ACTIVE'`. For child-scoped endpoints, block portal access for a child whose `Student.enrollmentStatus` is `DROPPED` or `INACTIVE` (`403 STUDENT_ENROLLMENT_INACTIVE`) while still allowing the parent to switch to another active linked child.
- **Phone Normalization Consistency:** Normalize `guardianPhone` identically when matching siblings for `GuardianLink` so formatting differences (`+91 98765 43210` vs `9876543210`) do not split accounts. Scope matching strictly within `instituteId`.
- **Financial Precision:** Store and calculate all amounts as integer `amountPaise` (`100 paise = ₹1 INR`). Never trust client-side fee calculations.
- **UPI & Receipt Safety:** A `upi://pay?...` link only launches the user's UPI app to initiate payment; never mark a fee paid client-side. Payment receipts reflect only verified `Payment` ledger entries (`entryType: 'PAYMENT'`, with `REVERSAL` history clearly surfaced).
- **Credential Hygiene:** Hash passwords with `argon2id`. Store tokens in `expo-secure-store` (in-memory fallback on Web), never `AsyncStorage`. Never log plaintext passwords or return them after initial provisioning/reset.
- **Visibility Control on Reviews:** `StudentFeedback` supports `PARENT_ONLY` and `PARENT_AND_STUDENT`; Parent endpoints return both, while Student endpoints must never expose `PARENT_ONLY` reviews.

---

## 4. Student Calendar Addition (Phase S6 — Pre-Parent)

### 4.1 `ClassworkTask` Model (`server/src/models/ClassworkTask.ts`)
Teacher-ready schema storing daily classwork and homework for a batch:
- `instituteId`, `branchId`, `classBatchId`, `subjectId`, `teacherId?` (ref `TeacherProfile`), `createdByUserId` (ref `User`)
- `taskType`: `'CLASSWORK' | 'HOMEWORK'`
- `title` (`String`, max 160), `description` (`String`, max 2000)
- `assignedDateKey` (`String`, `YYYY-MM-DD`, indexed), `assignedDate` (`Date`)
- `dueDateKey?` (`String`, `YYYY-MM-DD`), `dueDate?` (`Date`)
- `status`: `'ACTIVE' | 'ARCHIVED'` (default `'ACTIVE'`)
- Indexes: `{ instituteId: 1, classBatchId: 1, status: 1, assignedDateKey: -1 }` and `{ instituteId: 1, classBatchId: 1, dueDateKey: 1 }`.

### 4.2 Student Calendar Endpoint (`GET /api/v1/student/calendar`)
- Query: `?month=YYYY-MM` (defaults to current month).
- Aggregates for the authenticated student's `classBatchId` within that month:
  1. **Exam Dates:** `Assessment` (`status: 'PUBLISHED'`) mapped to `examDate` (`YYYY-MM-DD`).
  2. **Timetable:** `TimetableEntry` (`status: 'ACTIVE'`) projected by `dayOfWeek` across each day of the month.
  3. **Classwork & Homework:** `ClassworkTask` (`status: 'ACTIVE'`) mapped to `assignedDateKey` (and `dueDateKey` if homework has a due date).
- Returns summary counts for the month + a per-day event map so the mobile calendar renders dot indicators and instant day details with a single request.

### 4.3 Student Calendar UI (`mobile/src/app/(student)/calendar.tsx`)
- Reached from a clean Calendar icon button in `StudentHeader` and a quick link on Student Home (`index.tsx`), leaving all 4 existing Student tabs (`Home`, `Timetable`, `Marks`, `Notes`) untouched.
- Uses the shared `CalendarGrid` (`mobile/src/components/ui/CalendarGrid.tsx`) with color-coded event dots (`#D64545` / `#FF9638` Exam, `#1769D2` Timetable, `#16865B` Classwork/Homework).
- Tapping any date shows a crisp sectioned day agenda below the calendar: **Exams**, **Classwork & Homework**, and **Timetable Classes** for that selected date, with category filter chips (`All`, `Exams`, `Classwork/HW`, `Timetable`).

---

## 5. Parent View — Decisions & Backend Design

### 5.1 Parent Credential Provisioning & Multi-Child `GuardianLink`

- **One Parent Account per Guardian Phone (Multi-Child Support):**
  - Within an `instituteId`, one `PARENT` `User` account corresponds to a unique normalized `guardianPhone`.
  - When the Owner triggers `POST /api/v1/students/:studentId/parent-credentials` (with `{ sendVia: 'NONE' | 'SMS' | 'WHATSAPP' }`):
    1. Load `Student` in `auth.instituteId` and normalize `student.guardianPhone`.
    2. Look for an existing `GuardianLink` for `student._id` or an existing `PARENT` `User` in `instituteId` matching that normalized `guardianPhone`.
    3. **If no `PARENT` User exists yet:**
       - Generate a sequential institute-scoped `loginId` using `Institute.settings.studentCodePrefix` + `-P-` + 4-digit padded `Institute.settings.parentCodeNextSeq` (e.g., `KSPX-P-0001`), atomically incrementing `parentCodeNextSeq`.
       - Create `User` (`role: 'PARENT'`, `name: student.guardianName`, `loginId`, `phone: normalizedPhone`, `instituteId`, `status: 'ACTIVE'`, `mustChangePassword: true`, `argon2id` temp password).
    4. **If a `PARENT` User already exists:**
       - Reuse that `PARENT` `User` (and reset password + revoke active `RefreshToken`s when resetting).
    5. Upsert `ACTIVE` `GuardianLink` records for this `studentId` **and** automatically link any other `ACTIVE` students in the same `instituteId` whose normalized `guardianPhone` matches—so siblings automatically appear in the Parent's **Child Switcher**.
    6. Return `temporaryCredentialNotice` **once** (`loginId`, `temporaryPassword`, `mustChangePassword`, `linkedChildrenCount`, `deliveryChannel`, `deliveryStatus`), and optionally send via `NotificationProvider` (`templateKey: 'PARENT_CREDENTIALS'`).
- **Login & First-Login Password Gate:**
  - Parent signs in via existing `POST /api/v1/auth/login` using their `loginId` (e.g., `KSPX-P-0001`).
  - If `mustChangePassword` is `true`, root routing forces `/(auth)/change-password`, identical to Student View.

### 5.2 New & Updated Models (Teacher-Ready Schemas)

1. **`Institute` (`server/src/models/Institute.ts`) — Additive**
   - Add `settings.parentCodeNextSeq` (`Number`, default `1`, min `1`) to generate `KSPX-P-0001`, `KSPX-P-0002`, etc.

2. **`AttendanceSession` (`server/src/models/AttendanceSession.ts`) — New**
   - Daily batch attendance header: `instituteId`, `branchId`, `classBatchId`, `dateKey` (`YYYY-MM-DD`), `sessionDate` (`Date`), `markedByUserId`, `teacherId?`, `notes?`, `status` (`'SUBMITTED' | 'LOCKED'`).
   - Unique index on `{ instituteId: 1, classBatchId: 1, dateKey: 1 }`.

3. **`AttendanceRecord` (`server/src/models/AttendanceRecord.ts`) — New**
   - Per-student daily status: `instituteId`, `branchId`, `classBatchId`, `sessionId`, `studentId`, `dateKey`, `sessionDate`, `status` (`'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'`), `remarks?`, `markedByUserId`.
   - Unique index on `{ sessionId: 1, studentId: 1 }` and compound index on `{ instituteId: 1, studentId: 1, dateKey: -1 }`.

4. **`StudentFeedback` (`server/src/models/StudentFeedback.ts`) — New**
   - Periodic or subject-specific teacher/coaching review complementing per-exam `StudentMark.remarks`:
     - `instituteId`, `branchId`, `studentId`, `classBatchId?`, `subjectId?`, `teacherId?`, `authorUserId`, `authorRole` (`'OWNER' | 'TEACHER'`)
     - `periodLabel?`, `category` (`'ACADEMIC' | 'BEHAVIOR' | 'ATTENDANCE' | 'GENERAL'`), `sentiment` (`'POSITIVE' | 'NEUTRAL' | 'NEEDS_ATTENTION'`)
     - `ratings?`: `{ discipline?: number; participation?: number; homework?: number }` (`1..5`)
     - `title`, `comment`, `visibility` (`'PARENT_ONLY' | 'PARENT_AND_STUDENT'`), `publishedAt`
   - Index on `{ instituteId: 1, studentId: 1, publishedAt: -1 }`.

5. **`ParentNotification` (`server/src/models/ParentNotification.ts`) — New**
   - In-app notifications for Parent users:
     - `instituteId`, `branchId`, `parentUserId`, `studentId`
     - `type`: `'FEE_DUE' | 'FEE_OVERDUE' | 'ATTENDANCE_ABSENT' | 'MARKS_PUBLISHED' | 'FEEDBACK_ADDED' | 'TIMETABLE_UPDATED'` *(no `NOTE_ADDED`)*
     - `title`, `body`, `referenceType?` (`'STUDENT_FEE' | 'ATTENDANCE' | 'ASSESSMENT' | 'FEEDBACK' | 'TIMETABLE'`), `referenceId?`, `upiLink?`, `readAt?`
   - Index on `{ instituteId: 1, parentUserId: 1, readAt: 1, createdAt: -1 }`.
   - Update `PaymentReminderJob` (`notification.service.ts`) so when `recipientTargets` includes `'GUARDIAN'` and the student has `ACTIVE` `GuardianLink` records, each linked `parentUserId` receives a synced `ParentNotification` (with `upiLink`).

6. **Dev Seed Data (`server/src/scripts/dev-memory.ts`) — Additive**
   - Keep existing `OWNER` (`owner@keyspex.local`) and `STUDENT` (`KSPX-0001`) intact.
   - Seed `ClassworkTask` items (classwork + homework) across the current month for Student Calendar.
   - Add a 2nd linked sibling student (`KSPX-0002`, sharing the same `guardianPhone`) and demo Parent `KSPX-P-0001` (`ParentPass!2026` in `__DEV__`).
   - Seed 25–30 days of `AttendanceSession` + `AttendanceRecord` entries (`PRESENT`, `ABSENT`, `LATE`, `EXCUSED`), multiple `StudentFeedback` reviews across subjects/categories, plus `ParentNotification` entries.

### 5.3 Parent API Endpoints (`/api/v1/parent/*`)

All routes require `authenticate` and `requireParentContext`. Every child route enforces `assertParentChildAccess(req.parentAuth, req.params.studentId)`. Study notes/materials endpoints are intentionally omitted.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/parent/children` | List all linked children (`GuardianLink` + branch/batch/enrollment summary) and unread notification count. |
| `GET` | `/api/v1/parent/profile` | Parent user info, institute info, and all linked children metadata. |
| `GET` | `/api/v1/parent/children/:studentId/home` | Child overview: today's attendance status, next/ongoing class, upcoming exam, fee-due alert, overall marks %, latest review, and unread count. |
| `GET` | `/api/v1/parent/children/:studentId/calendar` | Monthly **Attendance + Exam Dates** calendar (`?month=YYYY-MM&filter=ALL|ATTENDANCE|EXAMS&status=`), monthly attendance stats (`present`, `absent`, `late`, `excused`, `attendancePct`), specific date check (`?date=YYYY-MM-DD`), and chronological records. |
| `GET` | `/api/v1/parent/children/:studentId/academics/marks` | Overall average, subject breakdown, trend series, and paginated exam/test scores with teacher exam remarks (`?subjectId=&examType=&page=&limit=`). |
| `GET` | `/api/v1/parent/children/:studentId/academics/reviews` | Paginated `StudentFeedback` reviews & behavioral/academic ratings (`?category=&subjectId=&page=&limit=`). |
| `GET` | `/api/v1/parent/children/:studentId/academics/timetable` | Weekly `ACTIVE` timetable for the child's `classBatchId` (`?dayOfWeek=`). |
| `GET` | `/api/v1/parent/children/:studentId/fees` | Fee summary (`totalPayablePaise`, `totalPaidPaise`, `outstandingPaise`, `overduePaise`), installments, full payment/reversal ledger, and `upiLink` when due. |
| `GET` | `/api/v1/parent/children/:studentId/payments/:paymentId/receipt` | Verified structured receipt payload (receipt number, institute/branch details, student code/name, fee title, amount, method, date, reference) for display & sharing. |
| `GET` | `/api/v1/parent/notifications` | Paginated `ParentNotification` inbox (`?studentId=&unreadOnly=&page=&limit=`) + unread count. |
| `PATCH` | `/api/v1/parent/notifications/:notificationId/read` | Mark a single parent notification as read. |
| `POST` | `/api/v1/parent/notifications/read-all` | Mark all unread parent notifications as read. |

---

## 6. Parent UI & Glassmorphic Minimalism (`mobile/src/app/(parent)/`)

### 6.1 Visual & Performance Principles
- **Palette (`mobile/src/theme/tokens.ts`):** Primary Blue (`#1769D2`), Deep Blue (`#124A9C`), Light Background (`#F3F7FC`), White (`#FFFFFF`), Accent Orange (`#FF9638`), Success (`#16865B`), Warning (`#D98A19`), Error (`#D64545`).
- **Selective Glassmorphism:** Use `GlassCard` (`expo-blur` on iOS/Android, translucent `Palette.glassSurface` fallback on Web) **strictly** for hero summary cards and the floating bottom tab bar (`(tabs)/_layout.tsx`) so the UI feels airy, modern, and legible.
- **High-FPS Minimalist Lists:** Render dense lists (calendar day events, exam rows, review cards, timetable slots, installments, payment ledger) inside crisp `SurfaceCard` (`#FFFFFF`, `#E2EAF3` border) with `FlatList` / memoized rows—avoid nesting `BlurView` inside scroll items so scrolling stays smooth on mid-range Android devices.
- **Clarity & Breathing Room:** Maximum 2–3 key data points per row, generous `Spacing` (`16px`–`20px`), `StatusBadge` (icon + label), `AnimatedPressable` (`160ms` press feedback), static subtle header tint shapes (no looping animations), and consistent `LoadingSkeleton` / `EmptyState` / `ErrorState` on every view.

### 6.2 Shared Top Header & Child Switcher
Rendered across all 4 Parent tabs (`ParentHeader`):
- **Left:** Active Child Switcher pill showing child's initials avatar, full name, and `studentCode · batchName`. If 2+ children are linked via `GuardianLink`, tapping opens a clean bottom sheet to switch `selectedChildId` (automatically updating all child-scoped TanStack Query caches).
- **Right:** Notification Bell with unread count badge (`→ /(parent)/notifications`) and Profile button (`→ /(parent)/profile`).

### 6.3 4 Floating Glass Bottom Tabs (`mobile/src/app/(parent)/(tabs)/_layout.tsx`)

1. **Home (`index.tsx`)**
   - **Fee-Due Alert Card** when `outstandingPaise > 0` (taps directly to `fees.tsx`).
   - **Hero `GlassCard`:** Today's Attendance Status pill (`Present`, `Absent`, `Late`, `Not Marked Yet`) + Today's Next/Ongoing Class + upcoming Exam badge if scheduled soon.
   - **Quick Metrics Row:** Two balanced `SurfaceCard` tiles for **Monthly Attendance %** (taps to `calendar.tsx`) and **Overall Marks %** (taps to `academics.tsx`).
   - **Latest Updates:** Clean 2–3 item feed of newest Teacher Review, Exam Score, or Attendance update.

2. **Calendar (`calendar.tsx`)**
   - **Monthly Summary `GlassCard`:** Attendance percentage, Present / Absent / Late / Excused counts, Upcoming Exams count, and month selector (`< Prev` | `Month Year` | `Next >`).
   - **Interactive Monthly Calendar Grid (`CalendarGrid`):** Compact 7-column calendar with color-coded status dots (`#16865B` Present, `#D64545` Absent, `#D98A19` Late, `#1769D2` Excused, `#FF9638` Exam Date). Tapping any date updates the **Selected Day Detail** card showing:
     - **Attendance Status** for that day (*"Present"*, *"Absent"*, *"Late"*, *"Excused"*, or *"No attendance recorded"*) + teacher remark.
     - **Exam(s) on that Date** (exam title, subject, exam type, max marks), if any.
   - **Chronological Activity List:** Filter chips (`All`, `Exams`, `Present`, `Absent`, `Late`, `Excused`) + crisp `SurfaceCard` rows.

3. **Academics (`academics.tsx`)** *(No Notes section)*
   - Clean top **Segmented Pill Switcher** with 2 focused sub-views:
     - **Exams & Reviews (Default):**
       - **Exams / Tests & Marks Section:** Performance summary `GlassCard` (overall %, tests taken, top subject), `react-native-svg` progress trend chart (`0–100%`), subject & exam-type filter chips (`Class Test`, `Quiz`, `Midterm`, `Final`, `Assignment`), and paginated test cards showing score, percentage, absent badge, and exam remarks.
       - **Performance & Teacher Reviews Section:** `StudentFeedback` cards displaying category badge (`Academic`, `Behavior`, `Attendance`, `General`), sentiment pill, optional ratings (`Discipline`, `Participation`, `Homework`), author name, period label, and feedback comment.
     - **Timetable:** Horizontal Mon–Sun day selector (defaults to current weekday) + crisp `SurfaceCard` class slots (time range, subject, teacher, room).

4. **Fees (`fees.tsx`)**
   - **Fee Summary `GlassCard`:** Total Payable, Paid, Outstanding, and Overdue amounts in INR.
   - **"Pay via UPI App" Primary Action:** Opens `upi://pay?...` via `expo-linking` when `outstandingPaise > 0` and `upiLink` is available, with clear helper text: *"Opens your UPI app to initiate payment. Balance updates after institute verification."*
   - **Installment Schedule:** `SurfaceCard` list with due dates, amounts, and `StatusBadge` (`PAID`, `PARTIAL`, `PENDING`, `OVERDUE`).
   - **Payment History & Shareable Receipts:** Chronological ledger of `PAYMENT` and `REVERSAL` entries. Tapping any `PAYMENT` row opens a crisp **Receipt Sheet** (`ReceiptSheet`) showing receipt number, student & parent details, fee title, paid amount, payment method, date, and a **"Share Receipt"** button (`Share` / formatted receipt export).

### 6.4 Header / Push Screens (`mobile/src/app/(parent)/`)
- **Notifications (`notifications.tsx`):** Filter (`All` / `Unread`), `"Mark all read"`, child badge on multi-child alerts, and tap-to-open deep links to `Fees`, `Calendar`, or `Academics (Marks/Reviews/Timetable)`.
- **Profile (`profile.tsx`):** Parent name, `loginId`, phone, institute name, list of all linked children (with enrollment status & batch), `"Change Password"` link, and `"Sign Out"` action (revokes refresh token and clears `credentialStorage` + `selectedChildId`).

---

## 7. Build Plan & Verification

Implement one phase at a time; run verification after each phase and confirm existing `OWNER` and `STUDENT` suites remain green.

### Phase S6 — Student Calendar & Classwork/Homework (Pre-Parent)
- Create `ClassworkTask` model (`server/src/models/ClassworkTask.ts`), seed sample classwork/homework in `dev-memory.ts`, and add `GET /api/v1/student/calendar` in `student-portal` (aggregating `Assessment` exam dates, `TimetableEntry` slots, and `ClassworkTask` items).
- Build shared `CalendarGrid` (`mobile/src/components/ui/CalendarGrid.tsx`), add `useStudentCalendar`, add Calendar icon button in `StudentHeader`, and implement `(student)/calendar.tsx`.
- **Done when:** Student can inspect any month/day on the calendar to view exams, timetable classes, and classwork/homework, and all existing `OWNER` & `STUDENT` tests pass.

### Phase P1 — Parent Auth, `GuardianLink` & Owner Provisioning
- Add `Institute.settings.parentCodeNextSeq`, `ParentAuthContext`, `requireParentContext`, and `assertParentChildAccess`.
- Implement `POST /api/v1/students/:studentId/parent-credentials` (normalized phone matching, auto-linking siblings in `GuardianLink`, one-time `temporaryCredentialNotice`, optional SMS/WhatsApp dispatch) and additive `parentCredentialStatus` in `GET /api/v1/students/:studentId`.
- Add the **"Parent Portal Access"** card in `mobile/src/app/(owner)/students/[studentId].tsx`.
- **Done when:** Owner can issue/reset parent credentials, siblings sharing a `guardianPhone` auto-link to one Parent `User`, Parent can log in & complete first-login password change, and all existing `OWNER` & `STUDENT` tests pass.

### Phase P2 — Attendance, `StudentFeedback`, `ParentNotification`, APIs & Seed Data
- Create `AttendanceSession`, `AttendanceRecord`, `StudentFeedback`, and `ParentNotification` models.
- Implement `/api/v1/parent/*` routes and service (`parent-portal`), including `/calendar` (attendance + exam dates), `/academics/marks`, `/academics/reviews`, `/academics/timetable`, `/fees`, and `/payments/:paymentId/receipt` (no study notes/materials routes).
- Sync `PaymentReminderJob` (`GUARDIAN` target) into `ParentNotification` and extend `dev-memory.ts` with demo Parent `KSPX-P-0001`, 2nd linked child `KSPX-0002`, attendance history, and teacher reviews.
- **Done when:** Supertest suite verifies strict `GuardianLink` isolation, inactive-child blocking, calendar attendance & exam date lookups, feedback visibility, and receipt payloads.

### Phase P3 — Mobile Auth Routing, Child Switcher & Parent Shell
- Update `_layout.tsx`, `index.tsx`, `login.tsx` (allow `PARENT` + `__DEV__` Parent quick-fill), and `authStore.ts` (`selectedChildId`).
- Build `parentApi.ts`, `useParentData.ts`, `ParentHeader` with `ChildSwitcher` bottom sheet, and `(parent)/_layout.tsx` + `(tabs)/_layout.tsx` (4 floating glass tabs: `Home`, `Calendar`, `Academics`, `Fees`).
- **Done when:** `OWNER`, `STUDENT`, and `PARENT` sessions route cleanly and switching children updates queries seamlessly.

### Phase P4 — Parent Home & Calendar Screens
- Implement `(parent)/(tabs)/index.tsx` and `(parent)/(tabs)/calendar.tsx` reusing shared `CalendarGrid` to display child attendance statuses and exam dates per day, plus filterable activity logs.
- **Done when:** Daily attendance + exam date lookups and monthly summaries render smoothly with loading, empty, and error states.

### Phase P5 — Parent Academics (Exams, Reviews, Timetable), Fees/Receipts, Notifications & Profile
- Implement `(parent)/(tabs)/academics.tsx` (2-part segmented view: Exams & Marks + Reviews, and Timetable — no Notes), `(parent)/(tabs)/fees.tsx` (UPI launcher + Ledger + `ReceiptSheet` sharing), `notifications.tsx`, and `profile.tsx`.
- **Done when:** All typecheck, lint, unit/integration tests, and builds pass across `server/` and `mobile/` with zero regressions to `OWNER` or `STUDENT`.

### Verification Commands (Repo Root)
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## 8. Deferred Decisions (Do Not Build Yet)

- **Teacher View (`TEACHER`):** Teacher portal login/tabs, mark-entry UI, classwork/homework composer (will write directly to `ClassworkTask`), attendance marking UI (will write directly to `AttendanceSession` / `AttendanceRecord`), and review composer UI (will write directly to `StudentFeedback`).
- **Owner Attendance / Feedback / Classwork Management UI:** Optional future Owner screens; current scope focuses on Student Calendar (`S6`) and Parent View (`P1`–`P5`) without altering existing Owner tabs.
- **Production Services:** Live WhatsApp BSP / DLT SMS templates, S3/R2 storage configuration, and verified payment gateway webhooks.
