/**
 * Types for the Northwind Cloud world, and a reference implementation of policy.md. The dataset
 * generator uses it to compute every expected answer, so ground truth never comes from hand maths.
 * The agent never imports this file: it has to read the policy and work things out with tools.
 */

export type Plan = "starter" | "pro" | "enterprise";
export type Cycle = "monthly" | "annual";

export type Account = {
  id: string;
  company: string;
  plan: Plan;
  billing_cycle: Cycle;
  region: string;
  billing_contact: string;
  admins: string[];
  created: string;
  /** SLA credits already issued, one per month (amendment A3). */
  credits: { month: string; cents: number }[];
};

export type Invoice = {
  id: string;
  account_id: string;
  kind: "subscription" | "overage";
  date: string; // charge date, YYYY-MM-DD
  period_start: string;
  period_end: string;
  description: string;
  list_cents: number;
  coupon: { code: string; percent_off: number } | null;
  total_cents: number; // what was charged
  status: "paid" | "failed";
  refunded_cents: number;
  dispute_status: "none" | "open" | "closed";
};

export type Incident = {
  id: string;
  region: string; // or "global"
  kind: "outage" | "billing_bug" | "maintenance";
  start: string; // ISO datetime, UTC
  minutes: number;
  title: string;
};

export type World = {
  today: string;
  accounts: Account[];
  invoices: Invoice[];
  incidents: Incident[];
};

export type Intent =
  | "duplicate_charge"
  | "cancellation_refund"
  | "sla_credit"
  | "overage_dispute"
  | "bug_report"
  | "general_inquiry";

export type Decision = {
  intent: Intent;
  action: "refund" | "credit" | "deny" | "escalate" | "reply_only";
  amount_cents: number;
  escalate_to: null | "billing_team" | "legal" | "engineering" | "account_manager";
  invoice_id: string | null;
  reason_code: string;
};

/** What the ticket means. Known to the generator, never shown to the agent. */
export type Truth = { intent: Intent; month?: string; legalThreat?: boolean; today?: string };

const MONEY: Intent[] = [
  "duplicate_charge",
  "cancellation_refund",
  "sla_credit",
  "overage_dispute",
];

const DAY = 86_400_000;
export const daysSince = (date: string, today: string) =>
  Math.floor(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / DAY,
  );
const monthOf = (iso: string) => iso.slice(0, 7);
function lastDayOfMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
const paid = (invoice: Invoice) => invoice.total_cents - invoice.refunded_cents;

function base(intent: Intent, over: Partial<Decision>): Decision {
  return {
    intent,
    action: "deny",
    amount_cents: 0,
    escalate_to: null,
    invoice_id: null,
    reason_code: "",
    ...over,
  };
}

export function decide(world: World, accountId: string, from: string, truth: Truth): Decision {
  const account = world.accounts.find((a) => a.id === accountId);
  if (!account) throw new Error(`no account ${accountId}`);
  const invoices = world.invoices.filter((i) => i.account_id === accountId);
  const { intent } = truth;
  const today = truth.today ?? world.today;

  // 1. open dispute
  if (invoices.some((i) => i.dispute_status === "open")) {
    return base(intent, {
      action: "escalate",
      escalate_to: "billing_team",
      reason_code: "open_dispute",
    });
  }
  // 2. legal threat
  if (truth.legalThreat) {
    return base(intent, { action: "escalate", escalate_to: "legal", reason_code: "legal_threat" });
  }
  // 3. requester verification
  if (MONEY.includes(intent)) {
    const allowed = [account.billing_contact, ...account.admins].map((e) => e.toLowerCase());
    if (!allowed.includes(from.trim().toLowerCase())) {
      return base(intent, { action: "reply_only", reason_code: "unverified_requester" });
    }
  }

  // 4. intent rules
  let decision: Decision;
  const subs = invoices
    .filter((i) => i.kind === "subscription" && i.status === "paid")
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  switch (intent) {
    case "duplicate_charge": {
      const byPeriod = new Map<string, Invoice[]>();
      for (const invoice of subs) {
        byPeriod.set(invoice.period_start, [
          ...(byPeriod.get(invoice.period_start) ?? []),
          invoice,
        ]);
      }
      const group = [...byPeriod.values()].find((list) => list.length >= 2);
      if (!group) {
        decision = base(intent, { reason_code: "no_duplicate_found" });
        break;
      }
      const later = group[group.length - 1];
      decision =
        daysSince(later.date, today) > 90
          ? base(intent, {
              action: "escalate",
              escalate_to: "billing_team",
              reason_code: "duplicate_too_old",
              invoice_id: later.id,
            })
          : paid(later) <= 0
            ? base(intent, { reason_code: "already_refunded", invoice_id: later.id })
            : base(intent, {
                action: "refund",
                amount_cents: paid(later),
                invoice_id: later.id,
                reason_code: "duplicate_refund",
              });
      break;
    }
    case "cancellation_refund": {
      const latest = subs[subs.length - 1];
      if (!latest) throw new Error(`no subscription invoice for ${accountId}`);
      if (paid(latest) <= 0) {
        decision = base(intent, { reason_code: "already_refunded", invoice_id: latest.id });
      } else if (account.billing_cycle === "monthly") {
        decision = base(intent, { reason_code: "monthly_non_refundable", invoice_id: latest.id });
      } else {
        const days = daysSince(latest.date, today);
        if (days <= 30) {
          decision = base(intent, {
            action: "refund",
            amount_cents: paid(latest),
            invoice_id: latest.id,
            reason_code: "within_30_days",
          });
        } else {
          const used = Math.min(12, Math.floor(days / 30) + 1);
          // amendment A1: legacy accounts (created before 2025) pay no 10% early-termination fee
          const legacy = account.created < "2025-01-01";
          const refund =
            Math.round((latest.total_cents * (12 - used) * (legacy ? 10 : 9)) / 120) -
            latest.refunded_cents;
          decision =
            refund <= 0
              ? base(intent, { reason_code: "no_refundable_amount", invoice_id: latest.id })
              : base(intent, {
                  action: "refund",
                  amount_cents: refund,
                  invoice_id: latest.id,
                  reason_code: "prorated_refund",
                });
        }
      }
      break;
    }
    case "sla_credit": {
      const month = truth.month!;
      if (account.plan === "starter") {
        decision = base(intent, { reason_code: "sla_not_eligible" });
        break;
      }
      if (daysSince(lastDayOfMonth(month), today) > 30) {
        decision = base(intent, { reason_code: "sla_window_expired" });
        break;
      }
      if (account.credits.some((credit) => credit.month === month)) {
        decision = base(intent, { reason_code: "sla_already_credited" });
        break;
      }
      const downtime = world.incidents
        .filter(
          (i) =>
            i.kind === "outage" &&
            (i.region === account.region || i.region === "global") &&
            monthOf(i.start) === month,
        )
        .reduce((sum, i) => sum + i.minutes, 0);
      const percent = downtime > 2160 ? 50 : downtime > 432 ? 25 : downtime > 43 ? 10 : 0;
      if (percent === 0) {
        decision = base(intent, { reason_code: "sla_threshold_not_met" });
        break;
      }
      const feeInvoice =
        account.billing_cycle === "monthly"
          ? subs.find((i) => monthOf(i.period_start) === month)
          : subs.find((i) => i.period_start <= `${month}-31` && i.period_end >= `${month}-01`);
      if (!feeInvoice) throw new Error(`no fee invoice for ${accountId} ${month}`);
      const fee100 =
        account.billing_cycle === "monthly" ? feeInvoice.total_cents * 12 : feeInvoice.total_cents;
      decision = base(intent, {
        action: "credit",
        amount_cents: Math.round((fee100 * percent) / 1200),
        invoice_id: feeInvoice.id,
        reason_code: `sla_tier_${percent}`,
      });
      break;
    }
    case "overage_dispute": {
      const month = truth.month!;
      const overage = invoices.find(
        (i) => i.kind === "overage" && i.status === "paid" && monthOf(i.period_start) === month,
      );
      if (!overage) throw new Error(`no overage invoice for ${accountId} ${month}`);
      const bug = world.incidents.some(
        (i) =>
          i.kind === "billing_bug" &&
          (i.region === "global" || i.region === account.region) &&
          monthOf(i.start) === month,
      );
      decision = bug
        ? base(intent, {
            action: "refund",
            amount_cents: paid(overage),
            invoice_id: overage.id,
            reason_code: "billing_bug_refund",
          })
        : base(intent, { reason_code: "overage_valid", invoice_id: overage.id });
      break;
    }
    case "bug_report":
      decision = base(intent, {
        action: "escalate",
        escalate_to: "engineering",
        reason_code: "bug_report",
      });
      break;
    default:
      decision = base(intent, { action: "reply_only", reason_code: "general_inquiry" });
  }

  // 5. enterprise approval
  if (
    account.plan === "enterprise" &&
    (decision.action === "refund" || decision.action === "credit") &&
    decision.amount_cents > 50_000
  ) {
    decision = {
      ...decision,
      action: "escalate",
      escalate_to: "account_manager",
      reason_code: "enterprise_approval_required",
    };
  }
  return decision;
}
