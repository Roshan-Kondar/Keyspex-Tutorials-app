# KeySpex Tutorials — Teacher View Architecture & Implementation Context

> **Purpose:** Implementation-ready, end-to-end engineering specification for building the **Teacher Portal (`TEACHER`)** in KeySpex Tutorials (`Expo + React Native + Express 5 + MongoDB`).  
> **Completed & Protected:**
> - **Class Owner (`OWNER`)**: Multi-branch ops, students, Excel/CSV bulk import, teacher directory & assignments, classes/subjects, weekly timetable, fees/installments/payments/UPI reminders, analytics, and **User Management & Credential Vault** (`(owner)/(tabs)/users.tsx`, `/api/v1/owner/users`).
> - **Student & Parent Unified Portal (`STUDENT` & `PARENT`)**: Encapsulated under `mobile/src/app/(portal)/` and `server/src/modules/portal/` (`/api/v1/portal/*`), with multi-child `GuardianLink` switcher, interactive calendar, marks & performance trends, teacher reviews, UPI fee payment & shareable receipts, and Student-only study materials (`Notes`).
> - **Active Focus (`TEACHER`)**: Full implementation of the **Teacher View** across `server/` and `mobile/`.

---

## 1. Product Overview & Teacher Scope

**KeySpex Tutorials** is a multi-branch coaching institute management platform (`iOS`, `Android`, and `Web`) built on one shared codebase across four user roles:

1. **Class Owner (`OWNER` — Done, Protected)**
2. **Student (`STUDENT` — Done, Protected)**
3. **Parent (`PARENT` — Done, Protected)**
4. **Teacher (`TEACHER` — Active Implementation Target)**

### Core Teacher Capabilities (Required Scope)
1. **Teacher ID & Password Login:** Teachers sign in using a **Teacher Login ID** (e.g., `KSPX-T-0001`) or their registered email and password provisioned by the Class Owner (with mandatory first-login password change when `mustChangePassword: true` and Owner visibility via the User Management vault).
2. **Subject-Scoped Student Progress Tracking:** Teachers view only the branches, classes/batches, and subjects explicitly assigned to them via `TeacherAssignment`, inspect enrolled students' subject-wise marks trends, exam history, and attendance rates, and optionally record subject feedback (`StudentFeedback`).
3. **Lecture Counter & Weekly Timetable:** Teachers view their weekly recurring timetable (`TimetableEntry`), log conducted lectures (`LectureLog`), and track lecture metrics (total lectures conducted all-time, this month, this week, and per batch/subject).
4. **Class Test & Exam Marks Entry:** Teachers create assessments (`CLASS_TEST`, `QUIZ`, `MIDTERM`, `FINAL`, `ASSIGNMENT`) for their assigned batch + subject, enter/update marks or absent flags for all students in the batch in one bulk transaction, and publish results (automatically notifying Students and linked Parents).
5. **Subject & Class Study Materials Upload (`≤ 10 MB` + Image Compression):** Teachers upload **PDFs, compressed Photos (`expo-image-manipulator`), Links, and Text Notes** targeted to a specific assigned `classBatchId` + `subjectId`, enforcing a strict **10 MB per-file limit** and automatic client-side image resizing/compression before upload.

### Non-Regression & Isolation Rules
- **Do not break** existing `OWNER` routes/tabs (including `(owner)/(tabs)/users.tsx`), unified `(portal)` (`STUDENT` + `PARENT`) routes/tabs, or existing Vitest suites.
- **Keep Notes Student-Only:** Uploaded `StudyMaterial` items must notify `StudentNotification` (`NOTE_ADDED`) and appear in the Student `Notes` tab, and must **never** create `ParentNotification` items or leak into Parent views.
- **Strict Assignment Scoping:** A `TEACHER` can **never** read or mutate students, marks, lectures, or study materials outside their `ACTIVE` `TeacherAssignment` records (`{ instituteId, teacherId, branchId, classBatchId, subjectId, status: 'ACTIVE' }`).

---

## 2. Tech Stack & Actual Codebase Layout

### Mobile (`mobile/`)
- **Core:** Expo (`~58.1.3`), React Native (`0.88.2`), React (`19.3.0`), TypeScript (`~6.0.3`).
- **Navigation:** Expo Router (`~58.1.0`) with typed routes (`mobile/src/app/`).
- **Server & Client State:** TanStack Query (`@tanstack/react-query` `^5.108.7`), Axios (`apiClient.ts`), Zustand (`authStore.ts` for session & lightweight UI filters only).
- **Forms & Validation:** `react-hook-form` + `zod` v4 (`@hookform/resolvers`).
- **UI & Charts:** `lucide-react-native`, `expo-blur`, `expo-glass-effect`, `react-native-svg`, `react-native-reanimated`.
- **Files, Storage & Media:** `expo-secure-store`, `expo-file-system`, `expo-document-picker`, `expo-sharing`, `expo-clipboard`, `expo-linking`, `expo-web-browser`.
- **Required Expo Additions for Teacher Media Upload:** Install with `npx expo install expo-image-manipulator expo-image-picker` (verify Expo SDK 58 compatibility via `npx expo install`; never mix incompatible native versions).
- **Reusable UI Primitives (`mobile/src/components/ui/`):** `GlassCard`, `SurfaceCard`, `AppButton`, `FormField`, `StatusBadge`, `LoadingSkeleton`, `EmptyState`, `ErrorState`, `AnimatedPressable`, `CalendarGrid`, `CollectionBarChart`, `BranchFilterBar`.
- **Theme Tokens (`mobile/src/theme/tokens.ts`):** `Brand`, `Palette`, `Spacing`, `Radii`, `Typography`, `Motion`, `Shadows`.

### Server (`server/`)
- **Core:** Node.js, Express (`^5.3.0`), TypeScript, Mongoose (`^9.13.4`).
- **Auth & Security:** `argon2` (`argon2id`), AES-256-GCM credential vault (`server/src/utils/credentialVault.ts`), `jsonwebtoken`, `helmet`, `express-rate-limit`, `zod`.
- **File Uploads & Parsing:** `multer` (`^2.5.0`), `LocalDiskStorageProvider` / `StorageProvider` (`server/src/services/storage/storage.provider.ts`), `exceljs`, `csv-parse`.
- **Logging & Testing:** `pino` (with secret redaction), `vitest` + `supertest` + `mongodb-memory-server`.

### Repository Map (Current + Teacher Target Files)

```text
mobile/src/
├── app/
│   ├── _layout.tsx                          # [Update - Additive] Restore OWNER, STUDENT, PARENT, and TEACHER sessions
│   ├── index.tsx                            # [Update - Additive] Route TEACHER -> /(teacher)/(tabs)
│   ├── (auth)/
│   │   ├── _layout.tsx                      # [Done - Protected]
│   │   ├── login.tsx                        # [Update - Additive] Allow TEACHER role + __DEV__ Teacher quick-fill
│   │   └── change-password.tsx              # [Done - Protected] Mandatory first-login password update
│   ├── (owner)/                             # [Done - Protected] 6 tabs: Dashboard, Students, Academics, Fees, Analytics, User Mgmt
│   ├── (portal)/                            # [Done - Protected] Unified Student & Parent portal
│   └── (teacher)/                           # [New - Teacher View]
│       ├── _layout.tsx                      # Role guard (TEACHER) + Stack screens
│       ├── (tabs)/
│       │   ├── _layout.tsx                  # 4 floating glass tabs (Home, Timetable, Progress, Materials)
│       │   ├── index.tsx                    # Teacher Home: KPIs (lectures conducted, classes, students), today's schedule, quick actions
│       │   ├── timetable.tsx                # Weekly timetable (Mon–Sun) + lecture counter & "Log Lecture" sheet
│       │   ├── progress.tsx                 # Assigned batch/subject selector + student progress list + assessment/marks launch
│       │   └── materials.tsx                # Upload & manage subject/class notes, links, PDFs & compressed photos
│       ├── assessments/
│       │   ├── index.tsx                    # Assessments list & filter by batch/subject/examType
│       │   ├── new.tsx                      # Create class test / exam & immediately enter marks
│       │   └── [assessmentId].tsx           # Bulk marks entry grid (score, absent toggle, remarks, publish toggle)
│       ├── students/
│       │   └── [studentId].tsx              # Subject-scoped student detail (marks chart, exam history, attendance, feedback)
│       ├── lectures/
│       │   └── index.tsx                    # Full conducted lecture history, filter by batch/subject/month & add manual log
│       └── profile.tsx                      # Teacher profile, assigned branches/batches/subjects, change password & sign out
├── components/
│   ├── teacher/                             # [New] TeacherHeader, LectureLogModal, MaterialUploadSheet, MarksTrendMini
│   ├── owner/                               # [Done] UserFilterSearchBar
│   ├── portal/                              # [Done] PortalHeader, ReceiptSheet
│   └── ui/                                  # [Done] Shared UI kit
├── hooks/
│   └── useTeacherData.ts                    # [New] TanStack Query hooks & mutations for /api/v1/teacher/*
├── services/
│   └── teacherApi.ts                        # [New] Typed Axios client + multipart/form-data upload helper
├── store/
│   └── authStore.ts                         # [Update - Additive] Add TEACHER support in isPortalRoleSupported & getPortalHomeRoute
├── types/
│   └── api.ts                               # [Update - Additive] Teacher DTOs (TeacherHomeData, LectureLogItem, etc.)
└── utils/
    └── imageCompression.ts                  # [New] expo-image-manipulator wrapper (resize + JPEG compress + 10 MB guard)

server/src/
├── app.ts                                   # [Update - Additive] Mount /api/v1/teacher -> teacherPortalRouter
├── middleware/
│   ├── auth.ts                              # [Done] Validates JWT + User.status === 'ACTIVE'
│   └── authorize.ts                         # [Update - Additive] requireTeacherContext, getTeacherAuth, assertTeacherAssignmentAccess
├── models/
│   ├── Institute.ts                         # [Update - Additive] settings.teacherCodeNextSeq (default: 1)
│   ├── User.ts                              # [Done] Supports loginId, email, passwordHash, encryptedPassword (vault)
│   ├── TeacherProfile.ts                    # [Done] Links userId <-> branchIds, qualification, status
│   ├── TeacherAssignment.ts                 # [Done] Links teacherId <-> branchId + classBatchId + subjectId
│   ├── TimetableEntry.ts                    # [Done] Weekly timetable slots
│   ├── Assessment.ts                        # [Done] Class tests, quizzes, midterms, finals, assignments
│   ├── StudentMark.ts                       # [Done] Per-student scores, isAbsent, remarks, gradedByUserId
│   ├── StudyMaterial.ts                     # [Done] PDF, IMAGE, LINK, NOTE scoped to branchId + classBatchId + subjectId
│   ├── StudentNotification.ts               # [Done] MARKS_PUBLISHED, NOTE_ADDED
│   ├── ParentNotification.ts                # [Done] MARKS_PUBLISHED (no NOTE_ADDED)
│   ├── AttendanceSession.ts / AttendanceRecord.ts / StudentFeedback.ts / ClassworkTask.ts  # [Done - Teacher-ready]
│   └── LectureLog.ts                        # [New] Tracks conducted lectures per teacher/batch/subject/date
├── modules/
│   ├── teachers/                            # [Update - Additive] Generate KSPX-T-XXXX loginId on createTeacher
│   ├── users/                               # [Done] Owner User Management & Credential Vault
│   └── teacher-portal/                      # [New] teacher-portal.routes.ts + teacher-portal.service.ts
├── services/storage/storage.provider.ts     # [Done] LocalDiskStorageProvider (PDF, JPEG, PNG, WEBP) + S3 boundary
├── scripts/dev-memory.ts                    # [Update - Additive] Seed demo Teacher (KSPX-T-0001) + assignments + sample lectures
└── types/express.d.ts                       # [Update - Additive] TeacherAuthContext & req.teacherAuth
```

---

## 3. Core Architecture, RBAC & Security Invariants

1. **Teacher Auth Context (`requireTeacherContext` in `server/src/middleware/authorize.ts`):**
   - Requires `req.auth?.role === 'TEACHER'` and non-null `req.auth.instituteId`.
   - Loads `TeacherProfileModel.findOne({ userId: req.auth.userId, instituteId: req.auth.instituteId })` and verifies `profile.status === 'ACTIVE'`.
   - Loads all `ACTIVE` `TeacherAssignmentModel` records for `{ instituteId, teacherId: profile._id, status: 'ACTIVE' }` and attaches `req.teacherAuth`:
     ```ts
     export interface TeacherAuthContext extends AuthContext {
       role: 'TEACHER';
       instituteId: string;
       teacherId: string;
       branchIds: string[];
       assignments: Array<{
         assignmentId: string;
         branchId: string;
         classBatchId: string;
         subjectId: string;
       }>;
     }
     ```
2. **Strict Assignment Boundary (`assertTeacherAssignmentAccess`):**
   - Every teacher endpoint that touches a `classBatchId` and/or `subjectId` must verify that an `ACTIVE` assignment exists in `req.teacherAuth.assignments` matching `(classBatchId, subjectId)` (and `branchId` if provided).
   - Never trust `instituteId`, `teacherId`, `branchId`, or `uploadedByUserId` from request bodies; always derive them from `req.teacherAuth` and the verified `ClassBatch` / `TeacherAssignment`.
   - Reject unpermitted batch/subject access with `403 TEACHER_ASSIGNMENT_DENIED`.
   - For student-detail endpoints (`/api/v1/teacher/students/:studentId`), verify that the student belongs to `instituteId` AND their `classBatchId` is in the teacher's active assigned `classBatchId`s; return only marks/assessments for subjects assigned to this teacher.
3. **Upload Security & 10 MB Hard Limit:**
   - Configure a dedicated Multer middleware (`memoryStorage()`) for teacher study materials with:
     - `limits: { fileSize: 10 * 1024 * 1024, files: 1 }` (`10 MB` = `10,485,760` bytes). Return a structured `413` / `400 FILE_TOO_LARGE` error (`"File exceeds the 10 MB limit"`) if exceeded.
     - Validate MIME type against `ALLOWED_MATERIAL_MIME_TYPES` (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`) **and** inspect magic bytes (`%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47`, WEBP `RIFF....WEBP`) before writing to `StorageProvider` so spoofed extensions are rejected.
     - Store objects under institute-scoped keys: `institutes/${instituteId}/materials/${classBatchId}/${subjectId}/${uuid}-${sanitizedFileName}`.
   - Never expose raw disk paths (`storageKey`) to clients; serve downloads strictly through authenticated endpoints (`GET /api/v1/teacher/materials/:materialId/download` and existing Student `/api/v1/portal/materials/:materialId/download`).
4. **Credential Vault & Password Hygiene:**
   - All newly created or reset Teacher passwords must be hashed with `argon2id` (`passwordHash`) **and** encrypted with `encryptCredentialSecret` (`encryptedPassword`) in `UserModel` so the Class Owner can view/copy/reset them in the **User Management** tab (`(owner)/(tabs)/users.tsx`).
   - `POST /api/v1/auth/change-password` already updates both `passwordHash` and `encryptedPassword` automatically when the teacher changes their temporary password on first login.

---

## 4. Feature 1 — Teacher ID Provisioning & Login Flow

### 4.1 Teacher Login ID Format & Generation
Currently, `teacher.service.ts` creates Teacher users with `email` only and no `loginId`. Extend provisioning to generate an institute-scoped **Teacher ID** (`KSPX-T-0001`, `KSPX-T-0002`, ...):
1. **`Institute.ts` Additive Field:** Add `settings.teacherCodeNextSeq: { type: Number, default: 1, min: 1 }`.
2. **Atomic Generator (`generateNextTeacherLoginId`):** Mirrors `generateNextParentLoginId` in `student.service.ts`: uses `Institute.settings.studentCodePrefix` (default `'KSPX'`) + `'-T-'` + 4-digit zero-padded sequence (`KSPX-T-0001`), checking `UserModel.exists({ loginId: candidate })` in a retry loop.
3. **Update `createTeacher` (`server/src/modules/teachers/teacher.service.ts`):**
   - Generate `loginId` inside the transaction and save it on `UserModel` alongside `email`, `passwordHash`, `encryptedPassword`, and `mustChangePassword: true`.
   - Return `loginId` in `teacher` and `temporaryCredentialNotice` (`{ loginId, email, temporaryPassword, mustChangePassword: true }`).
   - Update Owner's Add Teacher alert/UI (`mobile/src/app/(owner)/teachers/index.tsx`) to display both **Teacher ID (`loginId`)** and **Temporary Password** with Share/Copy.
   - Note: `user-management.service.ts` already uses `user.loginId ?? user.email`, so `KSPX-T-0001` will automatically appear as the Teacher's Login ID in the Owner's **User Management** tab!
4. **Login Compatibility:**
   - Existing `POST /api/v1/auth/login` (`loginWithPassword`) already inspects `identifier.includes('@')` — if no `@`, it queries `{ loginId: trimmed.toUpperCase() }`, otherwise `{ email: trimmed.toLowerCase() }`. Thus teachers can seamlessly log in with **either** their Teacher ID (`KSPX-T-0001`) or their Email!
5. **Mobile Auth Entry Updates:**
   - `mobile/src/store/authStore.ts`: Update `isPortalRoleSupported` to include `'TEACHER'`, extend `PortalHomeRoute` with `'/(teacher)/(tabs)'`, and route `'TEACHER'` -> `'/(teacher)/(tabs)'`.
   - `mobile/src/app/(auth)/login.tsx`: Add a `__DEV__` quick-fill chip `"Teacher"` (`KSPX-T-0001` / `TeacherPass!2026`, seeded in `dev-memory.ts`).

---

## 5. Data Model Additions & Existing Schema Mapping

### 5.1 New Model: `LectureLog` (`server/src/models/LectureLog.ts`)
Tracks every lecture conducted by a teacher for accurate lecture counts and topic history:

```ts
export const LECTURE_STATUSES = ['CONDUCTED', 'CANCELLED'] as const;
export type LectureStatus = (typeof LECTURE_STATUSES)[number];

export interface ILectureLog {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  teacherId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  subjectId: Types.ObjectId;
  timetableEntryId?: Types.ObjectId | null;
  dateKey: string;              // YYYY-MM-DD
  conductedAt: Date;
  startTime?: string;           // HH:mm
  endTime?: string;             // HH:mm
  durationMinutes: number;      // e.g. 60 (min 5, max 480)
  topicCovered: string;         // max 200 chars
  notes?: string;               // max 1000 chars
  status: LectureStatus;        // 'CONDUCTED' | 'CANCELLED'
  createdByUserId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
```
- **Indexes:**
  - `{ instituteId: 1, teacherId: 1, status: 1, dateKey: -1 }` (fast lecture counting & monthly lists)
  - `{ instituteId: 1, teacherId: 1, classBatchId: 1, subjectId: 1, dateKey: -1 }`
  - Partial unique index on `{ timetableEntryId: 1, dateKey: 1 }` with `partialFilterExpression: { timetableEntryId: { $type: 'objectId' }, status: 'CONDUCTED' }` so a teacher cannot accidentally double-log the exact same timetable slot on the same date.

### 5.2 Existing Models Reused Directly (No Migrations Needed)
| Model | File | How Teacher View Uses It |
|---|---|---|
| `TeacherProfile` & `TeacherAssignment` | `TeacherProfile.ts`, `TeacherAssignment.ts` | Defines permitted `(branchId, classBatchId, subjectId)` scope |
| `TimetableEntry` | `TimetableEntry.ts` | Weekly schedule (`ACTIVE` entries filtered by `teacherId`) |
| `Student` | `Student.ts` | Enrolled students in assigned `classBatchId` (`ACTIVE` enrollment) |
| `Assessment` | `Assessment.ts` | Class tests & exams created by teacher (`teacherId`, `classBatchId`, `subjectId`) |
| `StudentMark` | `StudentMark.ts` | Per-student marks, `isAbsent`, `remarks`, `gradedByUserId` |
| `StudyMaterial` | `StudyMaterial.ts` | Uploaded `PDF`, `IMAGE`, `LINK`, `NOTE` items for a batch + subject |
| `AttendanceSession` & `AttendanceRecord` | `AttendanceSession.ts`, `AttendanceRecord.ts` | Read attendance % for student progress; optional future/bonus mark-attendance UI |
| `StudentFeedback` | `StudentFeedback.ts` | Read/write teacher reviews (`PARENT_ONLY` / `PARENT_AND_STUDENT`) |
| `StudentNotification` & `ParentNotification` | `StudentNotification.ts`, `ParentNotification.ts` | Trigger `MARKS_PUBLISHED` (Student + Parent) and `NOTE_ADDED` (Student only) |
| `GuardianLink` | `GuardianLink.ts` | Resolve active `parentUserId`s when notifying parents of published marks |

---

## 6. Teacher Portal API Specification (`/api/v1/teacher/*`)

Mount `teacherPortalRouter` at `/api/v1/teacher` in `server/src/app.ts`. Every route uses `authenticate` + `requireTeacherContext`.

| Method | Path | Purpose & Key Behavior |
|---|---|---|
| `GET` | `/api/v1/teacher/profile` | Teacher user info (`name`, `loginId`, `email`, `phone`), qualification, institute info, assigned branches, and list of active `assignments` (`assignmentId`, `branchId`, `branchName`, `classBatchId`, `classBatchName`, `subjectId`, `subjectName`, `subjectCode`). |
| `GET` | `/api/v1/teacher/home` | Aggregated Home dashboard: `todayDayOfWeek`, `todaySchedule` (today's `TimetableEntry` slots + whether each slot already has a `CONDUCTED` `LectureLog` for today's `dateKey`), `lectureStats` (`totalConducted`, `thisMonthConducted`, `thisWeekConducted`), `assignedClassesCount`, `assignedSubjectsCount`, `totalStudentsCount`, `recentAssessments` (last 5), and `recentMaterials` (last 5). |
| `GET` | `/api/v1/teacher/timetable` | Weekly `ACTIVE` `TimetableEntry` slots for `teacherId` (`?dayOfWeek=&branchId=&classBatchId=`), sorted by `dayOfWeek` and `startMinute`, enriched with `todayLogged` / `dateLogged` status for `?dateKey=YYYY-MM-DD`. |
| `GET` | `/api/v1/teacher/lectures` | Paginated `LectureLog` history (`?month=YYYY-MM&classBatchId=&subjectId=&status=&page=&limit=`) + `summary` (`totalConducted`, `monthConducted`, `weekConducted`, `totalMinutes`, `byBatchSubject` breakdown showing count per batch+subject). |
| `POST` | `/api/v1/teacher/lectures` | Log a conducted lecture (`{ classBatchId, subjectId, timetableEntryId?, dateKey, startTime?, endTime?, durationMinutes, topicCovered, notes? }`). Validates `assertTeacherAssignmentAccess`; if `timetableEntryId` is given, verifies ownership & derives `durationMinutes`/`startTime`/`endTime` defaults. |
| `PATCH` | `/api/v1/teacher/lectures/:lectureId` | Edit `topicCovered`, `notes`, `durationMinutes`, or mark `status: 'CANCELLED'` for a lecture owned by `teacherId`. |
| `GET` | `/api/v1/teacher/progress` | Subject-scoped class progress (`?classBatchId=&subjectId=&search=`). Validates `assertTeacherAssignmentAccess(classBatchId, subjectId)`. Returns batch+subject KPIs (`classAveragePercent`, `assessmentsCount`, `studentsCount`, `lecturesConducted`) and per-student summary (`studentId`, `studentCode`, `fullName`, `testsAttempted`, `averagePercent`, `latestScore`, `attendancePct`, `trendDirection`). |
| `GET` | `/api/v1/teacher/students/:studentId/progress` | Detailed progress for one student in the teacher's assigned subject(s) (`?subjectId=`). Returns student header, subject-specific `assessments` + `StudentMark` history, `trend` points (`0–100%`), `attendanceSummary`, and `feedback` authored for this student. |
| `POST` | `/api/v1/teacher/students/:studentId/feedback` | Optional quick feedback/review (`{ subjectId?, category, sentiment, title, comment, visibility, ratings? }`) writing directly to `StudentFeedback` (`authorRole: 'TEACHER'`) and notifying linked Parents (`FEEDBACK_ADDED`). |
| `GET` | `/api/v1/teacher/assessments` | List assessments created for the teacher's assigned `(classBatchId, subjectId)` pairs (`?classBatchId=&subjectId=&examType=&status=&page=&limit=`) with `gradedCount` / `totalStudentsCount` and class average. |
| `POST` | `/api/v1/teacher/assessments` | Create a new assessment (`{ classBatchId, subjectId, title, examType, examDate, maxMarks, passingMarks?, remarks?, status: 'DRAFT' \| 'PUBLISHED' }`). Validates `assertTeacherAssignmentAccess`. |
| `GET` | `/api/v1/teacher/assessments/:assessmentId` | Get assessment metadata + full roster of `ACTIVE` students in `classBatchId` merged with their existing `StudentMark` (`obtainedMarks`, `isAbsent`, `remarks`) so the marks-entry screen loads in one call. |
| `PUT` | `/api/v1/teacher/assessments/:assessmentId/marks` | Bulk upsert class test marks inside a MongoDB transaction (`{ status?: 'DRAFT' \| 'PUBLISHED', entries: [{ studentId, obtainedMarks: number \| null, isAbsent: boolean, remarks? }] }`). Validates each `studentId` belongs to `assessment.classBatchId`, enforces `0 <= obtainedMarks <= assessment.maxMarks` when `!isAbsent`, and sets `gradedByUserId = req.teacherAuth.userId`. When published, dispatches `MARKS_PUBLISHED` to `StudentNotification` and linked `ParentNotification`s (deduplicated per assessment+recipient or on publish transition). |
| `GET` | `/api/v1/teacher/materials` | List `ACTIVE` `StudyMaterial` items scoped to the teacher's assigned `(classBatchId, subjectId)` pairs (`?classBatchId=&subjectId=&materialType=&search=&page=&limit=`). |
| `POST` | `/api/v1/teacher/materials` | Upload a note, link, PDF, or compressed photo. Accepts `multipart/form-data` (Multer 10 MB file limit) for `PDF` / `IMAGE`, or JSON/multipart for `LINK` / `NOTE`. Validates `assertTeacherAssignmentAccess(classBatchId, subjectId)`, validates magic bytes + 10 MB cap, writes binary via `StorageProvider`, saves `StudyMaterial`, creates `StudentNotification` (`NOTE_ADDED`) for all `ACTIVE` students in `classBatchId` (never `ParentNotification`), and records `AuditLog`. |
| `GET` | `/api/v1/teacher/materials/:materialId/download` | Streams the uploaded PDF/image if the material's `(classBatchId, subjectId)` is in `req.teacherAuth.assignments`. |
| `DELETE` | `/api/v1/teacher/materials/:materialId` | Archives (`status: 'ARCHIVED'`) a material uploaded by/assigned to this teacher (and optionally removes stored object or keeps audit trail). |

---

## 7. Mobile UI & Media Compression Spec (`mobile/src/app/(teacher)/`)

### 7.1 Visual System & Performance Guidelines
- Reuse `Palette` (`#1769D2` Primary Blue, `#124A9C` Deep Blue, `#F3F7FC` Background, `#FFFFFF` Surface, `#FF9638` Accent Orange, `#16865B` Success, `#D98A19` Warning, `#D64545` Error).
- **Selective Glassmorphism:** Use `GlassCard` for the top hero summary card and the floating bottom tab bar (`(teacher)/(tabs)/_layout.tsx`, matching `(portal)/(tabs)/_layout.tsx` aesthetic). Use crisp `SurfaceCard` + `FlatList` for lists and marks entry rows.
- Every data screen must implement `LoadingSkeleton`, `EmptyState`, `ErrorState`, and `RefreshControl`.

### 7.2 4 Floating Glass Bottom Tabs (`mobile/src/app/(teacher)/(tabs)/_layout.tsx`)
1. **Home (`index.tsx`):**
   - `TeacherHeader`: Displays teacher name, Teacher ID pill (`KSPX-T-0001`), institute name, and Profile button (`→ /(teacher)/profile`).
   - **Hero `GlassCard`:** Lectures Conducted counter (**Total**, **This Month**, **This Week**) with `"View History"` link (`→ /(teacher)/lectures`) + Today's Next/Active Class banner.
   - **Today's Schedule Section:** Today's timetable slots with a one-tap `"Log Lecture"` button on unlogged slots (opens `LectureLogModal` prefilled with batch, subject, time, and duration).
   - **Quick Actions Row:** `"Enter Test Marks"` (`→ /(teacher)/assessments/new`), `"Upload Notes / Photo"` (`→ /(teacher)/(tabs)/materials`).
   - **Recent Assessments & Uploads:** Compact 2–3 row summary cards.

2. **Timetable (`timetable.tsx`):**
   - **Lecture Summary Strip:** Compact `SurfaceCard` stats (`Total Lectures`, `This Month`, `Hours Taught`) + `"Breakdown by Class & Subject"` button (`→ /(teacher)/lectures`).
   - **Mon–Sun Day Selector:** Defaults to today's weekday, showing all `ACTIVE` slots for that day (`time range`, `subject`, `classBatchName`, `room`, `branchName`, `periodLabel`).
   - **One-Tap Lecture Logging:** Each slot for today shows `"Logged ✓"` or `"Mark Conducted"` to record a `LectureLog` with `topicCovered`.

3. **Progress (`progress.tsx`):**
   - **Assigned Class/Batch & Subject Selector:** Horizontal selector chips populated exclusively from the teacher's `assignments` (defaults to the first assignment).
   - **Subject Progress Summary `GlassCard`:** Class Average %, Total Class Tests, Enrolled Students, Lectures Conducted, and `"New Class Test"` CTA (`→ /(teacher)/assessments/new`).
   - **Search & Student List (`FlatList`):** Search by student name or `studentCode`. Each student card displays `fullName`, `studentCode`, `averagePercent`, `testsAttempted`, `attendancePct`, and trend badge (`Improving`, `Steady`, `Needs Attention`).
   - Tapping a student opens `/(teacher)/students/[studentId]` with full subject exam history, `react-native-svg` score trend chart, and optional Teacher Feedback composer.
   - Top segmented toggle or `"Assessments"` button switches/pushes to `/(teacher)/assessments` to open any existing test for marks entry.

4. **Materials (`materials.tsx`):**
   - **Assignment Filter Chips:** Filter by assigned `Class/Batch` + `Subject` and `MaterialType` (`All`, `PDF`, `IMAGE`, `LINK`, `NOTE`).
   - **Upload Composer / Bottom Sheet (`MaterialUploadSheet`):**
     - Select target **Class/Batch & Subject** (from `assignments` only).
     - Choose **Type**:
       - `Photo (Image)`: Pick from Camera or Photo Library via `expo-image-picker` (or `expo-document-picker`).
       - `PDF Document`: Pick via `expo-document-picker` (`application/pdf`).
       - `Link`: Enter validated `https://...` URL.
       - `Text Note`: Enter rich `contentText` (max 5000 chars).
     - Title & optional description.
   - **Client-Side Image Compression (`mobile/src/utils/imageCompression.ts`):**
     - Use `expo-image-manipulator` (`ImageManipulator.manipulateAsync` or `ImageManipulator.manipulate(uri).resize({ width: 1600 }).renderAsync()` -> `.saveAsync({ compress: 0.72, format: SaveFormat.JPEG })`) whenever an image is picked.
     - Automatically downscale large camera photos (max width `1600px`, preserving aspect ratio) and re-encode as compressed JPEG (`0.72` quality; if still > 8 MB, run a second pass at `width: 1200`, `compress: 0.55`).
     - Display original size → compressed size badge (e.g. `4.8 MB → 420 KB saved 91%`) in the upload sheet before submitting.
     - **Hard 10 MB Validation (`MAX_MATERIAL_FILE_BYTES = 10 * 1024 * 1024`):** Reject any PDF or compressed image > `10 MB` client-side with a clear message before calling the API, matching the server's Multer `10 MB` limit.
   - **Materials List:** Displays uploaded items with file size, type badge, batch/subject label, preview/download action, and archive/delete button.

### 7.3 Stack Screens (`mobile/src/app/(teacher)/`)
- **`assessments/new.tsx` & `assessments/[assessmentId].tsx`:**
  - Create test (`title`, `classBatchId + subjectId`, `examType`, `examDate`, `maxMarks`, `passingMarks`).
  - Bulk Marks Entry screen: Displays all `ACTIVE` students in the batch with numeric score input (validated `0..maxMarks`), `Absent` toggle (clears/disables score input), optional per-student remark, `"Save as Draft"` button, and `"Publish Marks"` button (with confirmation summary: graded count, absent count, class average).
- **`lectures/index.tsx`:**
  - Full conducted lecture log with month switcher, batch/subject filters, per-subject lecture count breakdown, `"Add Extra Lecture"` modal, and edit/cancel support.
- **`students/[studentId].tsx`:**
  - Student's progress in the teacher's subject(s): marks chart, individual test scores, attendance summary, and optional `StudentFeedback` composer (`PARENT_ONLY` vs `PARENT_AND_STUDENT`).
- **`profile.tsx`:**
  - Displays Teacher Name, Teacher Login ID (`KSPX-T-0001`), Email, Phone, Qualification, Assigned Branches & Subjects, `"Change Password"` link (`/(auth)/change-password`), and `"Sign Out"` action.

---

## 8. Phased Implementation Plan & Verification

Execute sequentially; keep all existing `OWNER`, `(portal)` (`STUDENT` + `PARENT`), and `USER_MANAGEMENT` tests green after every phase.

### Phase T1 — Teacher Login ID (`KSPX-T-XXXX`), Auth Context & `LectureLog` Model
- Add `Institute.settings.teacherCodeNextSeq` (`Institute.ts`), `generateNextTeacherLoginId` in `teacher.service.ts`, and update `createTeacher` + Owner UI (`(owner)/teachers/index.tsx`) to issue and display `KSPX-T-XXXX` alongside `encryptedPassword`.
- Add `TeacherAuthContext`, `requireTeacherContext`, `getTeacherAuth`, and `assertTeacherAssignmentAccess` in `authorize.ts` & `express.d.ts`.
- Create `LectureLog` model (`server/src/models/LectureLog.ts`) and seed a demo Teacher (`KSPX-T-0001` / `TeacherPass!2026`, `encryptedPassword` stored, `TeacherAssignment`s, sample `LectureLog`s, `Assessment`s, `StudentMark`s, and `StudyMaterial`s) in `server/src/scripts/dev-memory.ts`.
- **Done when:** Teacher can sign in with `KSPX-T-0001` or email via `/api/v1/auth/login`, Owner sees `KSPX-T-0001` and password in User Management, and `requireTeacherContext` enforces active teacher + institute checks.

### Phase T2 — Teacher Portal Backend APIs (`/api/v1/teacher/*`)
- Implement `server/src/modules/teacher-portal/teacher-portal.service.ts` and `teacher-portal.routes.ts` and mount at `/api/v1/teacher` in `server/src/app.ts`.
- Implement profile, home overview, weekly timetable, lecture counter & logging (`LectureLog`), subject-scoped student progress + feedback, assessments & transactional bulk marks entry (`MARKS_PUBLISHED` notifications to Students & linked Parents), and study materials upload/download/archive (Multer 10 MB limit, magic-byte validation, `StorageProvider`, `NOTE_ADDED` to `StudentNotification` only).
- Write comprehensive Supertest suite `server/test/teacher-portal.test.ts` covering:
  - `KSPX-T-XXXX` login & mandatory password change.
  - Strict `TeacherAssignment` isolation (403 on unassigned batch/subject or cross-institute access).
  - Lecture counter & duplicate timetable-slot guard.
  - Bulk marks validation (`obtainedMarks > maxMarks` rejected, `isAbsent` handling, `StudentNotification` + `ParentNotification` sync).
  - 10 MB upload limit enforcement, MIME/magic-byte validation, download authorization, and verifying `NOTE_ADDED` never leaks into `ParentNotification`.
- **Done when:** `npm --prefix server run typecheck`, `npm --prefix server run lint`, and `npm --prefix server test` all pass.

### Phase T3 — Mobile Auth Routing, `expo-image-manipulator`, API Client & Teacher Shell
- Install `expo-image-manipulator` and `expo-image-picker` in `mobile/` (`npx expo install expo-image-manipulator expo-image-picker`).
- Update `authStore.ts`, `_layout.tsx`, `index.tsx`, and `(auth)/login.tsx` to support `TEACHER`.
- Add Teacher DTOs in `mobile/src/types/api.ts`, `mobile/src/services/teacherApi.ts`, `mobile/src/hooks/useTeacherData.ts`, and `mobile/src/utils/imageCompression.ts`.
- Create `(teacher)/_layout.tsx`, `(teacher)/(tabs)/_layout.tsx` (4 floating glass tabs: `Home`, `Timetable`, `Progress`, `Materials`), `TeacherHeader`, and `(teacher)/profile.tsx`.
- **Done when:** Teacher logs in with `KSPX-T-0001`, completes first-login password change if flagged, and navigates cleanly across the 4 tabs and profile.

### Phase T4 — Teacher Home, Weekly Timetable & Lecture Tracking Screens
- Implement `(teacher)/(tabs)/index.tsx`, `(teacher)/(tabs)/timetable.tsx`, `(teacher)/lectures/index.tsx`, and `LectureLogModal`.
- **Done when:** Teacher sees total/monthly/weekly lectures conducted, inspects Mon–Sun timetable, and marks scheduled/extra lectures as conducted with instant cache updates.

### Phase T5 — Student Progress, Bulk Class Test Marks Entry & Compressed Study Materials Upload
- Implement `(teacher)/(tabs)/progress.tsx`, `(teacher)/students/[studentId].tsx`, `(teacher)/assessments/index.tsx`, `assessments/new.tsx`, `assessments/[assessmentId].tsx`, `(teacher)/(tabs)/materials.tsx`, and `MaterialUploadSheet` (with `expo-image-manipulator` compression preview & 10 MB limit guard).
- Add unit tests in `mobile/test/teacher-helpers.test.ts` for marks validation, lecture stats formatting, and 10 MB / compression threshold helpers.
- **Done when:** All `typecheck`, `lint`, and `test` suites pass across both `server/` and `mobile/`.

### Verification Commands (Repo Root)
```bash
npm --prefix server run typecheck
npm --prefix server run lint
npm --prefix server test
npm --prefix mobile run lint
npm --prefix mobile test
```
