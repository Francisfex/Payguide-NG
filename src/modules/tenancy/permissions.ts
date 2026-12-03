export type StaffRole = "owner" | "admin" | "manager" | "cashier" | "auditor";

export type BusinessPermission =
  | "view_monitor"
  | "create_order"
  | "match_transaction"
  | "submit_receipt"
  | "manage_staff"
  | "manage_sources"
  | "view_credentials"
  | "manage_billing"
  | "view_audit_logs";

const ROLE_PERMISSIONS: Record<StaffRole, ReadonlySet<BusinessPermission>> = {
  owner: new Set<BusinessPermission>([
    "view_monitor",
    "create_order",
    "match_transaction",
    "submit_receipt",
    "manage_staff",
    "manage_sources",
    "view_credentials",
    "manage_billing",
    "view_audit_logs",
  ]),
  admin: new Set<BusinessPermission>([
    "view_monitor",
    "create_order",
    "match_transaction",
    "submit_receipt",
    "manage_staff",
    "manage_sources",
    "manage_billing",
    "view_audit_logs",
  ]),
  manager: new Set<BusinessPermission>([
    "view_monitor",
    "create_order",
    "match_transaction",
    "submit_receipt",
    "manage_sources",
    "view_audit_logs",
  ]),
  cashier: new Set<BusinessPermission>([
    "view_monitor",
    "create_order",
    "match_transaction",
    "submit_receipt",
  ]),
  auditor: new Set<BusinessPermission>([
    "view_monitor",
    "view_audit_logs",
  ]),
};

export function hasPermission(role: StaffRole, permission: BusinessPermission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function canAssignRole(actorRole: StaffRole, targetRole: StaffRole): boolean {
  if (actorRole === "owner") {
    return targetRole !== "owner";
  }
  if (actorRole === "admin") {
    return targetRole === "manager" || targetRole === "cashier" || targetRole === "auditor";
  }
  return false;
}
