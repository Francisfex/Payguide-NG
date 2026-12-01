# PAYGUARD NG — Planned Database Schema (Day 2)

All tables will use `uuid` primary keys, foreign keys, constraints, and `business_id` scoping + RLS where business-owned:
- `profiles`, `businesses`, `business_members`, `business_verification_records`
- `payment_sources`, `payment_source_credentials`, `bank_connections`, `bank_notifications`, `webhook_events`
- `orders`, `transactions`, `transaction_events`, `verification_attempts`, `verification_evidence`, `reconciliation_records`
- `receipt_uploads`, `receipt_analysis_results`
- `staff_activity_logs`, `notifications`, `subscription_plans`, `subscriptions`, `billing_transactions`, `audit_logs`
