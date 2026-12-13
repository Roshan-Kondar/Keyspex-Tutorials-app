# Keyspex Tutorials — REST API Contract (`/api/v1`)

> **Milestone Scope:** Class Owner module (`OWNER`), plus `SUPER_ADMIN` Owner-account provisioning. Future `TEACHER`, `STUDENT`, and `PARENT` route groups are intentionally deferred per `Context.md`.

## Security & Conventions

- **Authentication:** `Authorization: Bearer <accessToken>` (15-minute JWT signed with `JWT_ACCESS_SECRET`).
- **Refresh Rotation:** `POST /api/v1/auth/refresh` rotates opaque refresh tokens (SHA-256 hashed in MongoDB) and revokes the entire token family if reuse is detected.
- **Tenant & Branch Isolation:** Every Owner endpoint derives `instituteId` strictly from the authenticated database `User` record (`req.auth.instituteId`) and validates every `branchId` against that `instituteId`. Client-supplied `ownerId`, `instituteId`, or `role` fields are never trusted.
- **Financial Precision:** Monetary values use integer minor units (`amountPaise`, `100 paise = ₹1 INR`).
- **Idempotency:** Pass `Idempotency-Key` header on `POST /api/v1/payments` and `POST /api/v1/students/import/confirm`.

---

## Health

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | Server & MongoDB connectivity status (`200` / `503`). |

## Authentication & Provisioning

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/v1/admin/owners` | `SUPER_ADMIN` | Provision Owner user, Institute, and optional initial Branch. |
| `POST` | `/api/v1/auth/login` | Public (rate-limited) | Email + password login (`argon2id`), issues access + refresh tokens. |
| `POST` | `/api/v1/auth/refresh` | Public (rate-limited) | Rotate refresh token with family replay protection. |
| `POST` | `/api/v1/auth/logout` | Optional | Revoke current refresh token or all sessions. |
| `GET` | `/api/v1/owner/profile` | `OWNER` | Fetch Owner profile, institute settings, and branch summary. |
| `PATCH` | `/api/v1/owner/institute` | `OWNER` | Update institute profile and configurable policies (`studentCodePrefix`, `duplicateMatchStrategy`, `upiMerchantVpa`, `reminderPolicy`). |

## Dashboard & Branches

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/dashboard/overview` | `OWNER` | Operational KPIs, recent payments, upcoming/overdue dues, recent activity. Query: `branchId=ALL\|<id>`, `fromDate`, `toDate`. |
| `GET` | `/api/v1/branches` | `OWNER` | List branches (`?status=ACTIVE\|ARCHIVED\|ALL&search=`). |
| `POST` | `/api/v1/branches` | `OWNER` | Create an active branch. |
| `GET` | `/api/v1/branches/:branchId` | `OWNER` | Branch details with active student, teacher, class, and outstanding fee stats. |
| `PATCH` | `/api/v1/branches/:branchId` | `OWNER` | Edit branch metadata or archive/reactivate (`status: ACTIVE\|ARCHIVED`). |

## Students & Bulk Import

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/students` | `OWNER` | Paginated student list (`branchId`, `classBatchId`, `enrollmentStatus`, `search`, `page`, `limit`). |
| `POST` | `/api/v1/students` | `OWNER` | Create student (auto-generates institute-scoped `studentCode` if omitted). |
| `GET` | `/api/v1/students/:studentId` | `OWNER` | Student profile, fee obligations, installments, and payment ledger. |
| `PATCH` | `/api/v1/students/:studentId` | `OWNER` | Update student profile (blocks branch transfer when fee records exist pending §14 policy). |
| `GET` | `/api/v1/students/import/template` | `OWNER` | Download Mode A template (`?format=csv\|xlsx`). |
| `POST` | `/api/v1/students/import/preview` | `OWNER` | Upload `.csv` or `.xlsx` (`multipart/form-data`), parse, auto-suggest mapping, validate & flag duplicates. |
| `PATCH` | `/api/v1/students/import/:jobId/mapping` | `OWNER` | Update Mode B flexible column mapping or duplicate behavior and re-validate. |
| `POST` | `/api/v1/students/import/confirm` | `OWNER` | Commit valid rows transactionally (`Idempotency-Key` supported). |
| `GET` | `/api/v1/students/import/:jobId` | `OWNER` | Retrieve import job summary and row statuses. |
| `GET` | `/api/v1/students/import/:jobId/errors.csv` | `OWNER` | Download formula-injection-safe CSV of invalid and duplicate rows. |

## Teachers, Classes, Subjects & Timetable

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/subjects` | `OWNER` | List institute subjects. |
| `POST` | `/api/v1/subjects` | `OWNER` | Create subject (`name`, `code`, `description`). |
| `PATCH` | `/api/v1/subjects/:subjectId` | `OWNER` | Update or deactivate subject. |
| `GET` | `/api/v1/classes` | `OWNER` | List branch classes/batches with student counts. |
| `POST` | `/api/v1/classes` | `OWNER` | Create class/batch inside an active branch. |
| `PATCH` | `/api/v1/classes/:classId` | `OWNER` | Update class/batch. |
| `GET` | `/api/v1/teachers` | `OWNER` | List teachers with branches and multi-subject assignments. |
| `POST` | `/api/v1/teachers` | `OWNER` | Provision Teacher `User` (`TEACHER`) + `TeacherProfile`; returns one-time temporary credential notice. |
| `GET` | `/api/v1/teachers/:teacherId` | `OWNER` | Teacher details and assignments. |
| `PATCH` | `/api/v1/teachers/:teacherId` | `OWNER` | Update profile/branches or deactivate teacher (syncs `User.status`). |
| `POST` | `/api/v1/teachers/:teacherId/assignments` | `OWNER` | Assign `(branchId, classBatchId, subjectId)` tuples to teacher. |
| `DELETE` | `/api/v1/teachers/:teacherId/assignments/:assignmentId` | `OWNER` | Deactivate teacher assignment. |
| `GET` | `/api/v1/timetable` | `OWNER` | List timetable entries (`branchId`, `classBatchId`, `teacherId`, `dayOfWeek`, `periodLabel`, `status`). |
| `POST` | `/api/v1/timetable` | `OWNER` | Create timetable entry; returns `409 TIMETABLE_CONFLICT` on teacher, class/batch, or room overlap. |
| `POST` | `/api/v1/timetable/revise-period` | `OWNER` | Replace a period's active slots while marking historical entries `REVISED`. |
| `POST` | `/api/v1/timetable/import/preview` | `OWNER` | Preview CSV timetable upload with overlap detection. |
| `PATCH` | `/api/v1/timetable/:entryId/archive` | `OWNER` | Archive timetable entry. |

## Fees, Payments, Analytics & Notifications

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/fees/plans` | `OWNER` | List standard course fee plans. |
| `POST` | `/api/v1/fees/plans` | `OWNER` | Create standard course fee plan (`amountPaise`). |
| `PATCH` | `/api/v1/fees/plans/:planId` | `OWNER` | Update or deactivate fee plan. |
| `GET` | `/api/v1/fees` | `OWNER` | Paginated student fee obligations (`branchId`, `studentId`, `status=PENDING\|PARTIAL\|PAID\|OVERDUE\|ALL`). |
| `GET` | `/api/v1/students/:studentId/fees` | `OWNER` | Student's fee plans and installments. |
| `POST` | `/api/v1/students/:studentId/fees` | `OWNER` | Assign `STANDARD_PLAN` or `CUSTOM` fee (`FULL` or `INSTALLMENT` schedule). |
| `GET` | `/api/v1/payments` | `OWNER` | Paginated payment & reversal ledger (`branchId`, `studentId`, `entryType`, `method`, `fromDate`, `toDate`). |
| `POST` | `/api/v1/payments` | `OWNER` | Record verified payment (`Idempotency-Key` supported, overpayment blocked). |
| `POST` | `/api/v1/payments/:paymentId/reverse` | `OWNER` | Append immutable `REVERSAL` entry and restore fee/installment balances. |
| `GET` | `/api/v1/payments/:paymentId/receipt` | `OWNER` | Retrieve formatted payment acknowledgment receipt. |
| `GET` | `/api/v1/analytics/overview` | `OWNER` | Branch- and date-filtered totals, trend, branch breakdown, batch counts, and distribution. |
| `GET` | `/api/v1/analytics/collections/export.csv` | `OWNER` | Export formula-safe CSV of period transactions. |
| `POST` | `/api/v1/notifications/payment-reminders` | `OWNER` | Prepare UPI initiation link & dispatch via `NotificationProvider` (`stub` dry-run by default), deduplicated per day/key. |
| `GET` | `/api/v1/notifications/logs` | `OWNER` | View reminder delivery audit logs. |
