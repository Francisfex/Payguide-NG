export type PaidPlanCode = "STARTER" | "BUSINESS" | "PROFESSIONAL";
export type AllPlanCode = "FREE" | PaidPlanCode | "ENTERPRISE";

export interface PlanLinkConfig {
code: AllPlanCode;
name: string;
checkoutUrl: string | null;
}

export const SYSTEM_A_PLAN_LINKS: Record<AllPlanCode, PlanLinkConfig> = {
FREE: {
code: "FREE",
name: "Free",
checkoutUrl: null,
},
STARTER: {
code: "STARTER",
name: "Starter",
checkoutUrl: "https://flutterwave.com/pay/zddqfynipnyz",
},
BUSINESS: {
code: "BUSINESS",
name: "Business",
checkoutUrl: "https://flutterwave.com/pay/oheirvbegpna",
},
PROFESSIONAL: {
code: "PROFESSIONAL",
name: "Professional",
checkoutUrl: "https://flutterwave.com/pay/jvzcrqmrttv9",
},
ENTERPRISE: {
code: "ENTERPRISE",
name: "Enterprise",
checkoutUrl: null,
},
};

export function getFlutterwaveCheckoutUrl(planCode: string): string | null {
const normalized = planCode.trim().toUpperCase() as AllPlanCode;
return SYSTEM_A_PLAN_LINKS[normalized]?.checkoutUrl ?? null;
}
