import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canAssignRole, hasPermission, type StaffRole } from "./permissions";

export const createBusinessSchema = z.object({
  name: z.string().trim().min(2, "Business name is required").max(120),
  category: z.string().trim().min(2, "Business category is required").max(80),
  businessEmail: z.string().trim().email("Valid email required").optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  address: z.string().trim().max(240).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  websiteOrSocial: z.string().trim().max(160).optional().or(z.literal("")),
  cacNumber: z.string().trim().max(40).optional().or(z.literal("")),
  receivingBankName: z.string().trim().max(100).optional().or(z.literal("")),
  receivingAccountNumber: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "Nigerian account number must be 10 digits")
    .optional()
    .or(z.literal("")),
  receivingAccountName: z.string().trim().max(140).optional().or(z.literal("")),
});

export const inviteStaffSchema = z.object({
  invitedEmail: z.string().trim().email("Valid staff email is required").max(160),
  role: z.enum(["admin", "manager", "cashier", "auditor"]),
});

export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;
export type InviteStaffInput = z.infer<typeof inviteStaffSchema>;

export async function logStaffActivity(
  adminDb: SupabaseClient,
  params: {
    businessId: string;
    actorId: string;
    action: string;
    targetType?: string;
    targetId?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await adminDb.from("staff_activity_logs").insert({
    business_id: params.businessId,
    actor_id: params.actorId,
    action: params.action,
    target_type: params.targetType ?? null,
    target_id: params.targetId ?? null,
    metadata: params.metadata ?? {},
  });
}

export async function getActiveMembership(
  adminDb: SupabaseClient,
  businessId: string,
  userId: string
): Promise<{ role: StaffRole; status: string } | null> {
  const { data, error } = await adminDb
    .from("business_members")
    .select("role, status")
    .eq("business_id", businessId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return { role: data.role as StaffRole, status: data.status as string };
}

export async function createBusinessWithOwner(
  adminDb: SupabaseClient,
  ownerId: string,
  rawInput: unknown
) {
  const parsed = createBusinessSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid business details" };
  }

  const input = parsed.data;

  // Ensure profile exists for authenticated user
  await adminDb.from("profiles").upsert({ id: ownerId }, { onConflict: "id" });

  const { data: business, error: bizError } = await adminDb
    .from("businesses")
    .insert({
      owner_id: ownerId,
      name: input.name,
      category: input.category,
      business_email: input.businessEmail || null,
      phone: input.phone || null,
      address: input.address || null,
      city: input.city || null,
      state: input.state || null,
      website_or_social: input.websiteOrSocial || null,
      cac_number: input.cacNumber || null,
      receiving_bank_name: input.receivingBankName || null,
      receiving_account_number: input.receivingAccountNumber || null,
      receiving_account_name: input.receivingAccountName || null,
    })
    .select("*")
    .single();

  if (bizError || !business) {
    return { ok: false as const, error: bizError?.message ?? "Failed to create business" };
  }

  const { error: memberError } = await adminDb.from("business_members").insert({
    business_id: business.id,
    user_id: ownerId,
    role: "owner",
    status: "active",
    invited_by: ownerId,
    joined_at: new Date().toISOString(),
  });

  if (memberError) {
    return { ok: false as const, error: memberError.message };
  }

  // Assign default FREE plan subscription if none exists
  const { data: freePlan } = await adminDb
    .from("subscription_plans")
    .select("id")
    .eq("code", "FREE")
    .maybeSingle();

  if (freePlan?.id) {
    await adminDb
      .from("subscriptions")
      .upsert(
        {
          business_id: business.id,
          plan_id: freePlan.id,
          status: "active",
          billing_cycle: "monthly",
        },
        { onConflict: "business_id" }
      );
  }

  await logStaffActivity(adminDb, {
    businessId: business.id,
    actorId: ownerId,
    action: "business.created",
    targetType: "business",
    targetId: business.id,
    metadata: { name: business.name, category: business.category },
  });

  return { ok: true as const, business };
}

export async function inviteStaffMember(
  adminDb: SupabaseClient,
  params: {
    businessId: string;
    actorId: string;
    rawInput: unknown;
  }
) {
  const membership = await getActiveMembership(adminDb, params.businessId, params.actorId);
  if (!membership || !hasPermission(membership.role, "manage_staff")) {
    return { ok: false as const, statusCode: 403, error: "Forbidden: insufficient staff permissions" };
  }

  const parsed = inviteStaffSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      statusCode: 400,
      error: parsed.error.issues[0]?.message ?? "Invalid staff invitation data",
    };
  }

  const { invitedEmail, role } = parsed.data;
  if (!canAssignRole(membership.role, role)) {
    return {
      ok: false as const,
      statusCode: 403,
      error: `Role '${membership.role}' cannot assign role '${role}'`,
    };
  }

  const normalizedEmail = invitedEmail.toLowerCase();

  const { data: member, error } = await adminDb
    .from("business_members")
    .upsert(
      {
        business_id: params.businessId,
        invited_email: normalizedEmail,
        role,
        status: "invited",
        invited_by: params.actorId,
      },
      { onConflict: "business_id,invited_email" }
    )
    .select("id, business_id, invited_email, role, status, created_at")
    .single();

  if (error || !member) {
    return { ok: false as const, statusCode: 500, error: error?.message ?? "Failed to invite staff" };
  }

  await logStaffActivity(adminDb, {
    businessId: params.businessId,
    actorId: params.actorId,
    action: "staff.invited",
    targetType: "business_member",
    targetId: member.id,
    metadata: { invited_email: normalizedEmail, role },
  });

  return { ok: true as const, statusCode: 201, member };
}
