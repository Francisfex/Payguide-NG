# PAYGUARD NG — Technical Architecture

- **Frontend:** Mobile-first Next.js App Router + TypeScript + Tailwind CSS + shadcn/ui + Framer Motion.
- **Backend:** Next.js server-side route handlers with Zod validation, RBAC, rate limiting, idempotency, and webhook signature verification.
- **Database & Auth:** Supabase PostgreSQL with UUID primary keys, `business_id` multi-tenant isolation, Row Level Security (RLS), and Supabase Auth.
- **Evidence Hierarchy:**
  - Level 1: Authoritative payment provider
  - Level 2: Authorised bank transaction API / permissioned feed
  - Level 3: Validated bank notification (`NOTIFICATION_RECEIVED` / `PENDING` default unless strictly qualified)
  - Level 4: Unverified notification (`UNVERIFIED` / `MANUAL_REVIEW`)
  - Level 5: Customer-supplied receipt (`RECEIPT_SUBMITTED` / `MANUAL_REVIEW`, never `VERIFIED` alone)
- **Statuses (12):** `VERIFIED`, `PENDING`, `RECEIPT_SUBMITTED`, `NOTIFICATION_RECEIVED`, `UNMATCHED`, `POSSIBLE_MATCH`, `MISMATCH`, `DUPLICATE`, `FAILED`, `REVERSED`, `UNVERIFIED`, `MANUAL_REVIEW`.
