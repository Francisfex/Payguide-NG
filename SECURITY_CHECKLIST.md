# PAYGUARD NG — Security Checklist

- [ ] No real secrets, `.env`, or `.env.local` files exist in Git.
- [ ] `SUPABASE_SERVICE_ROLE_KEY`, `FLW_SECRET_KEY`, and `FLW_WEBHOOK_HASH` are server-only (`NEXT_PUBLIC_` never holds secrets).
- [ ] Row Level Security (RLS) enabled on all multi-tenant tables scoped by `business_id`.
- [ ] Server-side verification only; frontend never sets a transaction directly to `VERIFIED`.
- [ ] Webhook signature verification, idempotency, replay protection, rate limiting, and Zod validation enforced on API routes.
- [ ] Cashiers cannot view secret API keys, provider credentials, or owner-only settings.
- [ ] Bank passwords, PINs, and OTPs are never requested or stored.
- [ ] File uploads (receipts, CSVs) enforce strict MIME/extension, size, and storage-path checks.
