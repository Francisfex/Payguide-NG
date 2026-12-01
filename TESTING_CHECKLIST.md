# PAYGUARD NG — Mandatory Testing Checklist

- [ ] Genuine provider-confirmed payment
- [ ] Fake receipt (e.g., convincing ₦50,000 receipt with no matching incoming credit -> MUST NOT be `VERIFIED`)
- [ ] Reused receipt image or repeated reference
- [ ] Ambiguous genuine credit (differing sender name or reference -> must NOT auto-approve)
- [ ] Incorrect amount, incorrect receiving account, incorrect reference
- [ ] Duplicate transaction, duplicate webhook, invalid webhook signature
- [ ] Delayed notification, provider outage, expired bank connection
- [ ] Reversed transaction, failed transaction, unmatched payment
- [ ] Invalid bank email, unsupported email format, duplicate email
- [ ] Unauthorized cashier access, cross-business data access
- [ ] Failed subscription payment, successful subscription payment, subscription renewal
- [ ] CSV duplicate record, CSV mismatch (labeled merchant-supplied statement evidence)
