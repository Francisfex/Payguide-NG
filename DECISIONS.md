# PAYGUARD NG — Architecture & Product Decisions

1. **Separate Billing & Verification:** Flutterwave is used for PayGuard subscription billing (System A), not as a universal bank transaction-monitoring engine for customer transfers (System B).
2. **Evidence Hierarchy Enforcement:** Only authorized/authoritative evidence meeting verification rules can support `VERIFIED`; receipts, OCR, AI, references, and unauthenticated emails never independently mark a payment `VERIFIED`.
3. **Tech Stack:** Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion, Supabase (PostgreSQL, Auth, RLS), Vercel, Flutterwave, Gemini API (optional extraction helper).
4. **Android Companion App:** Postponed beyond the initial 14-day web MVP to protect security, stability, and delivery speed.
5. **UI Restraint on Cashier Screens:** Deep navy, near-black, and emerald accents with fast, low-overhead mobile performance; avoid heavy 3D graphics on live monitoring screens.
