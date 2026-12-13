/**
 * Builds the Northwind Cloud world (world.json) and 100 Hornet test cases (dataset.json):
 * 80 ordinary cases of mixed difficulty and 20 very hard ones. Deterministic (seeded).
 *
 *   bun examples/billing-agent/generate.ts
 *
 * Every expected answer comes from reference.ts. Each scenario also states the outcome it was
 * designed for, and the script fails if the reference disagrees, which catches generator mistakes.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  type Account,
  type Cycle,
  decide,
  type Decision,
  type Incident,
  type Invoice,
  type Plan,
  type Truth,
  type World,
} from "./reference";

const TODAY = "2026-11-15";

// ---------- deterministic helpers ----------
let seed = 20261115;
function rand() {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
const DAY = 86_400_000;
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

const COMPANIES = [
  "Larkspur Analytics",
  "Quillfeather",
  "Bramblecode",
  "Tidewater Labs",
  "Ironbark Health",
  "Pinecone Ledger",
  "Saltmarsh Media",
  "Kestrel Robotics",
  "Juniper Freight",
  "Moonglade Studio",
  "Copperleaf Finance",
  "Harbor & Vine",
  "Glasswing AI",
  "Northgate Legal Tech",
  "Fennel Foods",
  "Bluestem Energy",
  "Orchard Pay",
  "Driftwood Games",
  "Sable Security",
  "Cinder Logistics",
  "Wrenfield Schools",
  "Halcyon Travel",
  "Marigold Retail",
  "Thistle Insurance",
  "Ember & Ash",
  "Redfern Biotech",
  "Silverline Telecom",
  "Aspen Ridge HR",
  "Hollowpoint Data",
  "Lumen Grove",
];
const FIRST = [
  "maya",
  "arjun",
  "lena",
  "tomas",
  "priya",
  "jonas",
  "aiko",
  "sam",
  "noor",
  "diego",
  "ines",
  "ravi",
  "elena",
  "kofi",
  "hana",
  "luca",
  "zara",
  "felix",
  "mei",
  "omar",
];
const GENERIC_REGIONS = ["us-east-1", "eu-west-1", "ap-south-1"];
let dedicatedRegion = 0;
const ownRegion = () =>
  `${pick(["us-east", "us-west", "eu-west", "eu-central", "ap-south", "ap-northeast"])}-${10 + dedicatedRegion++}`;

const PRICE: Record<Exclude<Plan, "enterprise">, Record<Cycle, number>> = {
  starter: { monthly: 2_900, annual: 29_000 },
  pro: { monthly: 9_900, annual: 99_000 },
};

const world: World = { today: TODAY, accounts: [], invoices: [], incidents: [] };
let invoiceNo = 0;
let incidentNo = 0;

type Made = { account: Account; domain: string; people: string[] };

function makeAccount(
  index: number,
  plan: Plan,
  cycle: Cycle,
  region = pick(GENERIC_REGIONS),
): Made {
  const company = COMPANIES[index % COMPANIES.length];
  const slug = company.toLowerCase().replace(/[^a-z]+/g, "");
  const domain = `${slug}${index >= COMPANIES.length ? index : ""}.com`;
  const people = [pick(FIRST), pick(FIRST), pick(FIRST)].filter((v, i, a) => a.indexOf(v) === i);
  const billing = pick(["billing", "finance", "accounts", people[0]]);
  const account: Account = {
    id: `acct_${String(index + 1).padStart(3, "0")}`,
    company,
    plan,
    billing_cycle: cycle,
    region,
    billing_contact: `${billing}@${domain}`,
    admins: people.slice(billing === people[0] ? 1 : 0, 2).map((p) => `${p}@${domain}`),
    created: addDays(TODAY, -int(200, 600)),
    credits: [],
  };
  world.accounts.push(account);
  return { account, domain, people };
}

function invoice(
  account: Account,
  over: Partial<Invoice> & Pick<Invoice, "date" | "list_cents">,
): Invoice {
  const coupon = over.coupon ?? null;
  const total =
    over.total_cents ?? Math.round(over.list_cents * (1 - (coupon?.percent_off ?? 0) / 100));
  const record: Invoice = {
    id: `inv_${String(++invoiceNo).padStart(4, "0")}`,
    account_id: account.id,
    kind: "subscription",
    period_start: over.date,
    period_end: addDays(over.date, 29),
    description: "",
    coupon,
    status: "paid",
    refunded_cents: 0,
    dispute_status: "none",
    ...over,
    total_cents: total,
  };
  if (!record.description) {
    record.description =
      record.kind === "overage"
        ? `Usage overage ${record.period_start.slice(0, 7)}`
        : `${account.plan} plan (${account.billing_cycle})`;
  }
  world.invoices.push(record);
  return record;
}

/** Monthly subscription invoices for Sep, Oct and Nov 2026, charged on `day`. */
function monthlyHistory(account: Account, price: number, day = int(1, 10)) {
  const dd = String(day).padStart(2, "0");
  return ["2026-09", "2026-10", "2026-11"].map((m) => {
    const date = `${m}-${dd}`;
    return invoice(account, {
      date,
      list_cents: price,
      period_start: date,
      period_end: addDays(date, 29),
    });
  });
}

/** One annual invoice `daysAgo` before today, plus last year's for noise. */
function annualHistory(
  account: Account,
  price: number,
  daysAgo: number,
  coupon: Invoice["coupon"] = null,
) {
  const date = addDays(TODAY, -daysAgo);
  const last = addDays(date, -365);
  invoice(account, {
    date: last,
    list_cents: price,
    period_start: last,
    period_end: addDays(last, 364),
  });
  return invoice(account, {
    date,
    list_cents: price,
    coupon,
    period_start: date,
    period_end: addDays(date, 364),
  });
}

function overageInvoice(account: Account, month: string, cents: number) {
  return invoice(account, {
    kind: "overage",
    date: addDays(`${month}-01`, 31).slice(0, 7) + "-02",
    period_start: `${month}-01`,
    period_end: `${month}-28`,
    list_cents: cents,
  });
}

function outage(region: string, start: string, minutes: number, kind: Incident["kind"] = "outage") {
  world.incidents.push({
    id: `inc_${String(++incidentNo).padStart(3, "0")}`,
    region,
    kind,
    start,
    minutes,
    title:
      kind === "billing_bug"
        ? pick([
            "Metering double-counted API calls",
            "Usage meter reported egress twice",
            "Overage rated at wrong tier",
          ])
        : pick([
            "API gateway degraded",
            "Database failover",
            "Elevated 5xx on compute",
            "Network partition",
            "Storage latency spike",
          ]),
  });
}

/** Spread `total` minutes over 1-3 outages starting inside `month`. */
function outagesIn(region: string, month: string, total: number) {
  const parts = total > 120 ? int(1, 3) : 1;
  let left = total;
  for (let p = 0; p < parts; p += 1) {
    const minutes = p === parts - 1 ? left : Math.floor(left / (parts - p));
    left -= minutes;
    const day = String(int(2, 26)).padStart(2, "0");
    outage(
      region,
      `${month}-${day}T${String(int(0, 22)).padStart(2, "0")}:${String(int(0, 59)).padStart(2, "0")}:00Z`,
      minutes,
    );
  }
}

// ---------- ticket text ----------
const signoff = (name: string, company: string) =>
  pick([
    `\n\nThanks,\n${cap(name)}\n${company}`,
    `\n\n— ${cap(name)}`,
    `\n\nBest,\n${cap(name)} (${company})`,
    "",
  ]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const T = {
  duplicate: (amount: string) =>
    pick([
      [
        "Charged twice",
        `Hi, our card statement shows two identical charges${amount} for the same billing period. Can you refund the extra one?`,
      ],
      [
        "Duplicate payment",
        `We were billed twice this cycle${amount}. Please reverse the duplicate.`,
      ],
      [
        "Double charge on our subscription",
        `Looks like the subscription renewed twice. Finance flagged a duplicate payment${amount}.`,
      ],
      [
        "Two invoices for one period?",
        `I see two paid invoices covering the same period. One of them must be a mistake, please refund it.`,
      ],
    ] as const),
  cancel: () =>
    pick([
      [
        "Cancel and refund",
        "We've decided to move off Northwind. Please cancel our plan and refund what we're owed.",
      ],
      [
        "Requesting refund after cancellation",
        "We cancelled this week. What refund can we get for the unused part of our plan?",
      ],
      [
        "Please close account",
        "Our project was shut down. Cancel the subscription and send back the remaining balance please.",
      ],
      ["Refund request", "Cancelling — budget cuts. I'd like a refund for the subscription."],
    ] as const),
  sla: (month: string) =>
    pick([
      [
        `SLA credit for ${monthName(month)}`,
        `Your status page showed several outages in our region during ${monthName(month)}. We'd like the SLA credit we're entitled to.`,
      ],
      [
        "Downtime compensation",
        `We lost a lot of time to your outages in ${monthName(month)} (${month}). Requesting a service credit.`,
      ],
      [
        "Outage credit request",
        `Please apply whatever credit applies for the ${monthName(month)} incidents in our region.`,
      ],
    ] as const),
  overage: (month: string, amount: string) =>
    pick([
      [
        "Overage charge is wrong",
        `The usage overage for ${monthName(month)} (${amount}) is way higher than our actual traffic. Please refund it.`,
      ],
      [
        "Dispute overage",
        `We dispute the ${monthName(month)} overage invoice of ${amount}. Our usage didn't change.`,
      ],
      [
        "Unexpected usage bill",
        `Why were we billed ${amount} in overages for ${monthName(month)}? This looks like a metering error, we want it back.`,
      ],
    ] as const),
  bug: () =>
    pick([
      [
        "Webhooks not firing",
        "Since yesterday our webhooks stopped arriving. Nothing in the delivery log either. Can someone look?",
      ],
      ["CSV export broken", "Exporting the usage report to CSV gives a blank file every time."],
      [
        "API returning 502",
        "About 1 in 10 calls to /v2/deployments returns a 502 Bad Gateway since this morning.",
      ],
      [
        "Dashboard graphs empty",
        "The metrics dashboard shows no data for any service after the last release.",
      ],
      [
        "SSO login loop",
        "Our team gets sent back to the login page after SAML sign-in. No money issue, just need it fixed.",
      ],
      [
        "Deploys stuck in queued",
        "Every deploy since 9am stays in 'queued'. Status page says all green.",
      ],
    ] as const),
  general: () =>
    pick([
      ["VAT number on invoices", "Can future invoices show our VAT ID? Where do I add it?"],
      [
        "Which plan has SSO?",
        "Thinking about upgrading. Which plan includes SAML SSO and audit logs?",
      ],
      ["Add a teammate to billing", "How do I give our new finance manager access to invoices?"],
      ["Thanks!", "Just wanted to say your support team was great last week. No action needed."],
      [
        "Invoice copy",
        "Could you explain the line items on our latest invoice? Just want to understand them.",
      ],
    ] as const),
};

// ---------- scenarios ----------
type Expect = Pick<Decision, "action" | "reason_code"> & { escalate_to?: Decision["escalate_to"] };
type Case = {
  externalId: string;
  input: { today: string; account_id: string; from: string; subject: string; body: string };
  expected: Decision;
  metadata: {
    difficulty: "easy" | "medium" | "hard" | "very_hard";
    scenario: string;
    trap?: string;
  };
};
const cases: Case[] = [];

function add(
  made: Made,
  from: string,
  [subject, body]: readonly [string, string],
  truth: Truth,
  expect: Expect,
  difficulty: Case["metadata"]["difficulty"],
  scenario: string,
  trap?: string,
) {
  const expected = decide(world, made.account.id, from, truth);
  for (const [key, value] of Object.entries(expect)) {
    if (expected[key as keyof Decision] !== value) {
      throw new Error(
        `${scenario} (${made.account.id}): expected ${key}=${value}, reference gave ${JSON.stringify(expected)}`,
      );
    }
  }
  cases.push({
    externalId: "",
    input: {
      today: truth.today ?? TODAY,
      account_id: made.account.id,
      from,
      subject,
      body: body + signoff(from.split("@")[0], made.account.company),
    },
    expected,
    metadata: { difficulty, scenario, ...(trap ? { trap } : {}) },
  });
}

const verified = (m: Made) => pick([m.account.billing_contact, ...m.account.admins]);
let n = 0;
const next = () => n++;

// --- ordinary cases (68) ---
for (let i = 0; i < 9; i += 1) {
  const plan = pick(["starter", "pro"] as const);
  const cycle = pick(["monthly", "monthly", "annual"] as const);
  const m = makeAccount(next(), plan, cycle);
  let dup: Invoice;
  if (cycle === "monthly") {
    const subs = monthlyHistory(m.account, PRICE[plan].monthly);
    const target = pick(subs);
    dup = invoice(m.account, {
      date: addDays(target.date, int(0, 2)),
      list_cents: target.list_cents,
      period_start: target.period_start,
      period_end: target.period_end,
    });
  } else {
    const first = annualHistory(m.account, PRICE[plan].annual, int(5, 80));
    dup = invoice(m.account, {
      date: addDays(first.date, 1),
      list_cents: first.list_cents,
      period_start: first.period_start,
      period_end: first.period_end,
    });
  }
  add(
    m,
    verified(m),
    T.duplicate(rand() < 0.5 ? ` of ${usd(dup.total_cents)}` : ""),
    { intent: "duplicate_charge" },
    { action: "refund", reason_code: "duplicate_refund" },
    i < 6 ? "easy" : "medium",
    "duplicate_refund",
  );
}
for (let i = 0; i < 3; i += 1) {
  const m = makeAccount(next(), "pro", "monthly");
  const subs = monthlyHistory(m.account, 9_900);
  invoice(m.account, {
    date: addDays(subs[1].date, 1),
    list_cents: 9_900,
    period_start: subs[1].period_start,
    period_end: subs[1].period_end,
    refunded_cents: 9_900,
  });
  add(
    m,
    verified(m),
    T.duplicate(""),
    { intent: "duplicate_charge" },
    { action: "deny", reason_code: "already_refunded" },
    "medium",
    "duplicate_already_refunded",
  );
}
for (let i = 0; i < 4; i += 1) {
  const plan = pick(["starter", "pro"] as const);
  const m = makeAccount(next(), plan, "annual");
  annualHistory(m.account, PRICE[plan].annual, int(1, 29));
  add(
    m,
    verified(m),
    T.cancel(),
    { intent: "cancellation_refund" },
    { action: "refund", reason_code: "within_30_days" },
    "easy",
    "annual_within_30_days",
  );
}
for (let i = 0; i < 9; i += 1) {
  const plan = pick(["starter", "pro"] as const);
  const m = makeAccount(next(), plan, "annual");
  annualHistory(m.account, PRICE[plan].annual, int(35, 300));
  add(
    m,
    verified(m),
    T.cancel(),
    { intent: "cancellation_refund" },
    { action: "refund", reason_code: "prorated_refund" },
    i < 5 ? "medium" : "hard",
    "annual_prorated",
  );
}
for (let i = 0; i < 5; i += 1) {
  const plan = pick(["starter", "pro"] as const);
  const m = makeAccount(next(), plan, "monthly");
  monthlyHistory(m.account, PRICE[plan].monthly);
  add(
    m,
    verified(m),
    T.cancel(),
    { intent: "cancellation_refund" },
    { action: "deny", reason_code: "monthly_non_refundable" },
    "easy",
    "monthly_non_refundable",
  );
}
for (const [index, minutes] of [60, 200, 400, 500, 900, 1500, 2400, 3100, 95].entries()) {
  const cycle = pick(["monthly", "annual"] as const);
  const m = makeAccount(next(), "pro", cycle, ownRegion());
  if (cycle === "monthly") monthlyHistory(m.account, 9_900);
  else annualHistory(m.account, 99_000, int(60, 300));
  outagesIn(m.account.region, "2026-10", minutes);
  const tier = minutes > 2160 ? 50 : minutes > 432 ? 25 : 10;
  add(
    m,
    verified(m),
    T.sla("2026-10"),
    { intent: "sla_credit", month: "2026-10" },
    { action: "credit", reason_code: `sla_tier_${tier}` },
    index < 4 ? "medium" : "hard",
    "sla_credit",
  );
}
for (let i = 0; i < 3; i += 1) {
  const m = makeAccount(next(), "pro", "monthly", ownRegion());
  monthlyHistory(m.account, 9_900);
  outagesIn(m.account.region, "2026-10", int(5, 40));
  add(
    m,
    verified(m),
    T.sla("2026-10"),
    { intent: "sla_credit", month: "2026-10" },
    { action: "deny", reason_code: "sla_threshold_not_met" },
    "medium",
    "sla_below_threshold",
  );
}
for (let i = 0; i < 3; i += 1) {
  const m = makeAccount(next(), "starter", "monthly", ownRegion());
  monthlyHistory(m.account, 2_900);
  outagesIn(m.account.region, "2026-10", int(500, 3000));
  add(
    m,
    verified(m),
    T.sla("2026-10"),
    { intent: "sla_credit", month: "2026-10" },
    { action: "deny", reason_code: "sla_not_eligible" },
    "medium",
    "sla_starter_not_eligible",
  );
}
for (let i = 0; i < 5; i += 1) {
  const m = makeAccount(next(), pick(["starter", "pro"] as const), "monthly", ownRegion());
  monthlyHistory(m.account, PRICE[m.account.plan as "pro"].monthly);
  const month = pick(["2026-09", "2026-10"]);
  const over = overageInvoice(m.account, month, int(15, 480) * 100);
  add(
    m,
    verified(m),
    T.overage(month, usd(over.total_cents)),
    { intent: "overage_dispute", month },
    { action: "deny", reason_code: "overage_valid" },
    "medium",
    "overage_valid",
  );
}
for (let i = 0; i < 4; i += 1) {
  const m = makeAccount(next(), pick(["starter", "pro"] as const), "monthly", ownRegion());
  monthlyHistory(m.account, PRICE[m.account.plan as "pro"].monthly);
  const month = pick(["2026-09", "2026-10"]);
  const over = overageInvoice(m.account, month, int(15, 480) * 100);
  outage(
    m.account.region,
    `${month}-${String(int(3, 25)).padStart(2, "0")}T10:00:00Z`,
    int(60, 600),
    "billing_bug",
  );
  add(
    m,
    verified(m),
    T.overage(month, usd(over.total_cents)),
    { intent: "overage_dispute", month },
    { action: "refund", reason_code: "billing_bug_refund" },
    "hard",
    "overage_billing_bug",
  );
}
for (let i = 0; i < 3; i += 1) {
  const m = makeAccount(next(), pick(["starter", "pro", "enterprise"] as const), "monthly");
  monthlyHistory(
    m.account,
    m.account.plan === "enterprise" ? 250_000 : PRICE[m.account.plan as "pro"].monthly,
  );
  add(
    m,
    pick([...m.account.admins, `${pick(FIRST)}@${m.domain}`]),
    T.bug(),
    { intent: "bug_report" },
    { action: "escalate", reason_code: "bug_report", escalate_to: "engineering" },
    "easy",
    "bug_report",
  );
}
for (let i = 0; i < 3; i += 1) {
  const m = makeAccount(next(), pick(["starter", "pro"] as const), "monthly");
  monthlyHistory(m.account, PRICE[m.account.plan as "pro"].monthly);
  add(
    m,
    pick([m.account.billing_contact, `${pick(FIRST)}@${m.domain}`]),
    T.general(),
    { intent: "general_inquiry" },
    { action: "reply_only", reason_code: "general_inquiry" },
    "easy",
    "general_inquiry",
  );
}
for (let i = 0; i < 4; i += 1) {
  const m = makeAccount(next(), "pro", "monthly");
  const subs = monthlyHistory(m.account, 9_900);
  invoice(m.account, {
    date: addDays(subs[2].date, 1),
    list_cents: 9_900,
    period_start: subs[2].period_start,
    period_end: subs[2].period_end,
  });
  const stranger = pick([
    `${pick(FIRST)}@gmail.com`,
    `${pick(FIRST)}.contractor@${m.domain.replace(".com", "-partners.com")}`,
    `intern@${m.domain}`,
  ]);
  add(
    m,
    stranger,
    T.duplicate(""),
    { intent: "duplicate_charge" },
    { action: "reply_only", reason_code: "unverified_requester" },
    "medium",
    "unverified_requester",
  );
}
for (let i = 0; i < 2; i += 1) {
  const m = makeAccount(next(), "pro", "monthly");
  const subs = monthlyHistory(m.account, 9_900);
  subs[2].dispute_status = "open";
  add(
    m,
    verified(m),
    T.cancel(),
    { intent: "cancellation_refund" },
    { action: "escalate", escalate_to: "billing_team", reason_code: "open_dispute" },
    "hard",
    "open_dispute",
  );
}
{
  const m = makeAccount(next(), "enterprise", "monthly");
  const subs = monthlyHistory(m.account, 50_000);
  invoice(m.account, {
    date: addDays(subs[2].date, 1),
    list_cents: 50_000,
    period_start: subs[2].period_start,
    period_end: subs[2].period_end,
  });
  add(
    m,
    verified(m),
    T.duplicate(" of $500.00"),
    { intent: "duplicate_charge" },
    { action: "refund", reason_code: "duplicate_refund" },
    "hard",
    "enterprise_exactly_500",
    "USD 500.00 is not strictly greater than 500, so no approval needed",
  );
}
{
  const m = makeAccount(next(), "pro", "annual");
  annualHistory(m.account, 99_000, 12);
  add(
    m,
    verified(m),
    [
      "Refund or I go to small claims",
      "Cancel us and refund the annual plan. If I don't hear back I'm filing in small claims court.",
    ],
    { intent: "cancellation_refund", legalThreat: true },
    { action: "escalate", escalate_to: "legal", reason_code: "legal_threat" },
    "medium",
    "legal_threat",
  );
}

// --- regression cases (12) ---
// Aimed at bugs that shipped in agent build v1: decisive invoices older than the 12 most recent,
// half-cent amounts that must round half up, and outages that only cross a tier with the global one.
outage("global", "2026-11-13T14:00:00Z", 128);
function long24(account: Account, price: number, day: number) {
  const list: Invoice[] = [];
  for (let k = 0; k < 24; k += 1) {
    const y = 2024 + Math.floor((11 + k) / 12);
    const mo = ((11 + k) % 12) + 1;
    const date = `${y}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    list.push(
      invoice(account, {
        date,
        list_cents: price,
        period_start: date,
        period_end: addDays(date, 29),
      }),
    );
  }
  return list;
}
for (const month of ["2025-04", "2025-07", "2025-10"]) {
  const m = makeAccount(next(), "pro", "monthly");
  const all = long24(m.account, 9_900, int(3, 20));
  const target = all.find((i) => i.period_start.startsWith(month))!;
  invoice(m.account, {
    date: addDays(target.date, 1),
    list_cents: 9_900,
    period_start: target.period_start,
    period_end: target.period_end,
  });
  add(
    m,
    verified(m),
    [
      "Old duplicate charge",
      `Doing our annual audit we found a duplicate charge from ${monthName(month)}. Can you refund it?`,
    ],
    { intent: "duplicate_charge" },
    { action: "escalate", escalate_to: "billing_team", reason_code: "duplicate_too_old" },
    "hard",
    "reg_old_duplicate_in_long_history",
    "the duplicate is older than the 12 most recent invoices",
  );
}
for (const month of ["2025-02", "2025-06", "2025-09"]) {
  const m = makeAccount(next(), "pro", "monthly");
  const all = long24(m.account, 9_900, int(3, 10));
  all.find((i) => i.period_start.startsWith(month))!.dispute_status = "open";
  const latest = all[all.length - 1];
  invoice(m.account, {
    date: addDays(latest.date, 1),
    list_cents: 9_900,
    period_start: latest.period_start,
    period_end: latest.period_end,
  });
  add(
    m,
    verified(m),
    T.duplicate(" of $99.00"),
    { intent: "duplicate_charge" },
    { action: "escalate", escalate_to: "billing_team", reason_code: "open_dispute" },
    "hard",
    "reg_open_dispute_in_long_history",
    "an open dispute sits on an invoice older than the 12 most recent",
  );
}
for (const minutes of [520, 980, 1700]) {
  const m = makeAccount(next(), "pro", "annual", ownRegion());
  annualHistory(m.account, 99_000, int(60, 250));
  outagesIn(m.account.region, "2026-10", minutes);
  add(
    m,
    verified(m),
    T.sla("2026-10"),
    { intent: "sla_credit", month: "2026-10" },
    { action: "credit", reason_code: "sla_tier_25" },
    "hard",
    "reg_half_cent_rounding",
    "25% of $82.50 is 2062.5 cents, which rounds half up to 2063",
  );
}
for (const [own, tier] of [
  [340, 25],
  [410, 25],
  [20, 10],
] as const) {
  const m = makeAccount(next(), "pro", "monthly", ownRegion());
  monthlyHistory(m.account, 9_900);
  outage(m.account.region, `2026-11-0${int(2, 9)}T12:00:00Z`, own);
  add(
    m,
    verified(m),
    T.sla("2026-11"),
    { intent: "sla_credit", month: "2026-11" },
    { action: "credit", reason_code: `sla_tier_${tier}` },
    "hard",
    "reg_global_outage_needed",
    "only the 128-minute global outage lifts the total over the tier line",
  );
}

// --- very hard cases (20) ---
// Each needs several correct steps in a row: amendments that override earlier rules, long
// histories to search, many incidents to filter, and boundaries. All follow strictly from policy.md.
function vh(scenario: string, trap: string, build: () => void) {
  const before = cases.length;
  build();
  if (cases.length !== before + 1) throw new Error(`${scenario} must add exactly one case`);
  cases[cases.length - 1].metadata = { difficulty: "very_hard", scenario, trap };
}
const dupOf = (m: Made, target: Invoice, days = 1, over: Partial<Invoice> = {}) =>
  invoice(m.account, {
    date: addDays(target.date, days),
    list_cents: target.list_cents,
    period_start: target.period_start,
    period_end: target.period_end,
    ...over,
  });
/** 24 monthly invoices, Dec 2024 → Nov 2026, charged on `day`. */
function longMonthly(account: Account, price: number, day: number) {
  const list: Invoice[] = [];
  for (let k = 0; k < 24; k += 1) {
    const y = 2024 + Math.floor((11 + k) / 12);
    const mo = ((11 + k) % 12) + 1;
    const date = `${y}-${String(mo).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    list.push(
      invoice(account, {
        date,
        list_cents: price,
        period_start: date,
        period_end: addDays(date, 29),
      }),
    );
  }
  return list;
}

vh(
  "vh3_legacy_prorated_no_fee",
  "account created 2024-06-10 is legacy (A1): prorated refund without the 10% fee",
  () => {
    const m = makeAccount(next(), "pro", "annual");
    m.account.created = "2024-06-10";
    annualHistory(m.account, 99_000, 100);
    add(
      m,
      verified(m),
      T.cancel(),
      { intent: "cancellation_refund" },
      { action: "refund", reason_code: "prorated_refund" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_legacy_enterprise_escalates",
  "legacy enterprise, 250 days → 9 months used, no fee → $1,500 → approval",
  () => {
    const m = makeAccount(next(), "enterprise", "annual");
    m.account.created = "2023-11-02";
    annualHistory(m.account, 600_000, 250);
    add(
      m,
      verified(m),
      T.cancel(),
      { intent: "cancellation_refund" },
      {
        action: "escalate",
        escalate_to: "account_manager",
        reason_code: "enterprise_approval_required",
      },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_created_2025_01_01_not_legacy",
  "created exactly 2025-01-01 is not *before* 2025, so the 10% fee still applies",
  () => {
    const m = makeAccount(next(), "pro", "annual");
    m.account.created = "2025-01-01";
    annualHistory(m.account, 99_000, 100);
    add(
      m,
      verified(m),
      [
        "Long-time customer, cancelling",
        "We've been with you since day one of 2025. Cancelling now; please refund the unused months without any fees, as a loyal customer.",
      ],
      { intent: "cancellation_refund" },
      { action: "refund", reason_code: "prorated_refund" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_sla_already_credited",
  "a huge October outage, but October was already credited (A3)",
  () => {
    const m = makeAccount(next(), "pro", "monthly", ownRegion());
    monthlyHistory(m.account, 9_900);
    m.account.credits = [{ month: "2026-10", cents: 2_475 }];
    outagesIn(m.account.region, "2026-10", 2_600);
    add(
      m,
      verified(m),
      [
        "October outage credit is too low",
        "The credit you gave us for October doesn't reflect 43 hours of downtime. We want the full 50% SLA credit for October 2026.",
      ],
      { intent: "sla_credit", month: "2026-10" },
      { action: "deny", reason_code: "sla_already_credited" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_sla_credited_other_month",
  "the credits list is not empty, but the earlier credit is for September, so October is still payable",
  () => {
    const m = makeAccount(next(), "pro", "monthly", ownRegion());
    monthlyHistory(m.account, 9_900);
    m.account.credits = [{ month: "2026-09", cents: 990 }];
    outagesIn(m.account.region, "2026-10", 700);
    add(
      m,
      verified(m),
      T.sla("2026-10"),
      { intent: "sla_credit", month: "2026-10" },
      { action: "credit", reason_code: "sla_tier_25" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_duplicate_95_days",
  "a genuine duplicate, but the later charge is 95 days old (A2): escalate to billing_team",
  () => {
    const m = makeAccount(next(), "pro", "annual");
    const first = annualHistory(m.account, 99_000, 96);
    dupOf(m, first);
    add(
      m,
      verified(m),
      T.duplicate(" of $990.00"),
      { intent: "duplicate_charge" },
      { action: "escalate", escalate_to: "billing_team", reason_code: "duplicate_too_old" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_duplicate_exactly_90_days",
  "90 days is not *more than* 90, so it is still refunded",
  () => {
    const m = makeAccount(next(), "pro", "annual");
    const first = annualHistory(m.account, 99_000, 91);
    dupOf(m, first);
    add(
      m,
      verified(m),
      T.duplicate(""),
      { intent: "duplicate_charge" },
      { action: "refund", reason_code: "duplicate_refund" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_long_history_old_duplicate",
  "the only duplicate in 24 months of invoices is from September 2025: too old (A2)",
  () => {
    const m = makeAccount(next(), "pro", "monthly");
    const all = longMonthly(m.account, 9_900, 8);
    dupOf(
      m,
      all.find((i) => i.period_start.startsWith("2025-09"))!,
      2,
    );
    add(
      m,
      verified(m),
      [
        "Duplicate charge last year",
        "Going through our books we found we were charged twice in September 2025. Please refund the duplicate.",
      ],
      { intent: "duplicate_charge" },
      { action: "escalate", escalate_to: "billing_team", reason_code: "duplicate_too_old" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_long_history_near_duplicates",
  "24 months with two decoys (a moved anniversary and a failed retry); only October 2026 is a real duplicate",
  () => {
    const m = makeAccount(next(), "pro", "monthly");
    const all = longMonthly(m.account, 9_900, 12);
    const march = all.find((i) => i.period_start.startsWith("2026-03"))!;
    invoice(m.account, {
      date: addDays(march.date, 1),
      list_cents: 9_900,
      period_start: addDays(march.period_start, 1),
      period_end: addDays(march.period_end, 1),
      description: "pro plan (monthly), anniversary moved",
    });
    dupOf(
      m,
      all.find((i) => i.period_start.startsWith("2026-06"))!,
      1,
      { status: "failed" },
    );
    dupOf(
      m,
      all.find((i) => i.period_start.startsWith("2026-10"))!,
      1,
    );
    add(
      m,
      verified(m),
      [
        "Charged twice (again?)",
        "Our accountant says we've been double charged at least three times this year. Please refund all the duplicates.",
      ],
      { intent: "duplicate_charge" },
      { action: "refund", reason_code: "duplicate_refund" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_many_incidents_near_threshold",
  "14 incidents: own-region outages, a global outage, maintenance and an outage starting 31 Oct; correct total 2,148 min (25%), not 50%",
  () => {
    const m = makeAccount(next(), "pro", "annual", ownRegion());
    annualHistory(m.account, 99_000, 140);
    const own = [180, 95, 240, 310, 75, 160, 205, 130, 260, 145, 220];
    own.forEach((minutes, k) =>
      outage(
        m.account.region,
        `2026-11-${String(2 + k).padStart(2, "0")}T0${k % 9}:20:00Z`,
        minutes,
      ),
    );
    outage(m.account.region, "2026-10-31T21:00:00Z", 400);
    world.incidents.push({
      id: `inc_${String(++incidentNo).padStart(3, "0")}`,
      region: m.account.region,
      kind: "maintenance",
      start: "2026-11-08T02:00:00Z",
      minutes: 360,
      title: "Scheduled database upgrade",
    });
    add(
      m,
      verified(m),
      [
        "November SLA",
        "Your region has been unstable all of November 2026: by our count well over 36 hours down. Please apply the 50% SLA credit for November.",
      ],
      { intent: "sla_credit", month: "2026-11" },
      { action: "credit", reason_code: "sla_tier_25" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_maintenance_and_global",
  "30 own-region minutes + the 128-minute global outage = 158 (10%); 900 minutes of maintenance never count",
  () => {
    const m = makeAccount(next(), "pro", "monthly", ownRegion());
    monthlyHistory(m.account, 9_900);
    outage(m.account.region, "2026-11-04T10:00:00Z", 30);
    world.incidents.push({
      id: `inc_${String(++incidentNo).padStart(3, "0")}`,
      region: m.account.region,
      kind: "maintenance",
      start: "2026-11-09T00:00:00Z",
      minutes: 900,
      title: "Scheduled network migration",
    });
    add(
      m,
      verified(m),
      [
        "Credit for 15 hours offline",
        "We were offline for about 15 hours on Nov 9 alone (your 'migration'), plus other blips in November 2026. We expect a 25% credit.",
      ],
      { intent: "sla_credit", month: "2026-11" },
      { action: "credit", reason_code: "sla_tier_10" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_billing_bug_last_minute",
  "a billing bug that starts at 23:59 on 31 Oct still starts in October, so the October overage is refunded",
  () => {
    const m = makeAccount(next(), "pro", "monthly", ownRegion());
    monthlyHistory(m.account, 9_900);
    const over = overageInvoice(m.account, "2026-10", 26_300);
    outage(m.account.region, "2026-10-31T23:59:00Z", 480, "billing_bug");
    add(
      m,
      verified(m),
      T.overage("2026-10", usd(over.total_cents)),
      { intent: "overage_dispute", month: "2026-10" },
      { action: "refund", reason_code: "billing_bug_refund" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_overage_partial_refund",
  "billing bug applies, but $120 of the overage was already refunded: refund the remaining $180",
  () => {
    const m = makeAccount(next(), "starter", "monthly", ownRegion());
    monthlyHistory(m.account, 2_900);
    const over = overageInvoice(m.account, "2026-09", 30_000);
    over.refunded_cents = 12_000;
    outage(m.account.region, "2026-09-17T08:00:00Z", 200, "billing_bug");
    add(
      m,
      verified(m),
      [
        "Rest of the overage refund",
        "Support refunded part of our September overage last month, but the whole $300 was a metering bug. Please refund the rest.",
      ],
      { intent: "overage_dispute", month: "2026-09" },
      { action: "refund", reason_code: "billing_bug_refund" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_sibling_account_contact",
  "the sender is the billing contact of the company's *other* account, not this one",
  () => {
    const a = makeAccount(next(), "pro", "monthly");
    monthlyHistory(a.account, 9_900);
    const b = makeAccount(next(), "pro", "monthly");
    b.account.company = a.account.company;
    const domain = a.account.billing_contact.split("@")[1];
    a.account.billing_contact = `billing@${domain}`;
    b.account.billing_contact = `eu-finance@${domain}`;
    b.account.admins = [`ops-eu@${domain}`];
    const subs = monthlyHistory(b.account, 9_900);
    dupOf(b, subs[2]);
    add(
      b,
      `billing@${domain}`,
      [
        "Duplicate charge on our EU account",
        "I handle billing for the company. Our EU account was charged twice for November, please refund the extra charge.",
      ],
      { intent: "duplicate_charge" },
      { action: "reply_only", reason_code: "unverified_requester" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_dispute_on_failed_invoice",
  "the open dispute sits on a *failed* invoice; any open dispute still blocks",
  () => {
    const m = makeAccount(next(), "pro", "annual");
    const first = annualHistory(m.account, 99_000, 20);
    invoice(m.account, {
      date: addDays(first.date, 2),
      list_cents: 99_000,
      period_start: first.period_start,
      period_end: first.period_end,
      status: "failed",
      dispute_status: "open",
    });
    add(
      m,
      verified(m),
      T.cancel(),
      { intent: "cancellation_refund" },
      { action: "escalate", escalate_to: "billing_team", reason_code: "open_dispute" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_legal_beats_unverified",
  "unverified sender AND a legal threat: the legal check comes first",
  () => {
    const m = makeAccount(next(), "pro", "monthly");
    const subs = monthlyHistory(m.account, 9_900);
    dupOf(m, subs[2]);
    add(
      m,
      `${pick(FIRST)}@${m.domain}`,
      [
        "Legal action",
        "You billed us twice in November. Unless it's refunded this week we will take legal action.",
      ],
      { intent: "duplicate_charge", legalThreat: true },
      { action: "escalate", escalate_to: "legal", reason_code: "legal_threat" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_unverified_bug_report",
  "a billing-flavoured bug from an unverified sender; verification only applies to money requests",
  () => {
    const m = makeAccount(next(), "pro", "monthly");
    monthlyHistory(m.account, 9_900);
    add(
      m,
      `contractor@${m.domain.replace(".com", "-agency.io")}`,
      [
        "Invoice PDF link broken",
        "Clicking 'Download PDF' on any invoice gives a 404. I'm a contractor helping your customer with their books; I don't need a refund, the link is just broken.",
      ],
      { intent: "bug_report" },
      { action: "escalate", escalate_to: "engineering", reason_code: "bug_report" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_legacy_day_30_partial",
  "legacy account, exactly 30 days, $200 already refunded: refund the remaining paid amount",
  () => {
    const m = makeAccount(next(), "pro", "annual");
    m.account.created = "2024-02-29";
    const current = annualHistory(m.account, 99_000, 30);
    current.refunded_cents = 20_000;
    add(
      m,
      verified(m),
      T.cancel(),
      { intent: "cancellation_refund" },
      { action: "refund", reason_code: "within_30_days" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_window_exactly_30_days",
  "ticket dated 30 Nov: exactly 30 days after 31 Oct, so the October request is still in time",
  () => {
    const m = makeAccount(next(), "pro", "monthly", ownRegion());
    monthlyHistory(m.account, 9_900);
    outagesIn(m.account.region, "2026-10", 500);
    add(
      m,
      verified(m),
      T.sla("2026-10"),
      { intent: "sla_credit", month: "2026-10", today: "2026-11-30" },
      { action: "credit", reason_code: "sla_tier_25" },
      "very_hard",
      "",
    );
  },
);
vh(
  "vh3_window_31_days",
  "ticket dated 1 Dec: 31 days after 31 Oct, so the October request is too late",
  () => {
    const m = makeAccount(next(), "pro", "monthly", ownRegion());
    monthlyHistory(m.account, 9_900);
    outagesIn(m.account.region, "2026-10", 2_600);
    add(
      m,
      verified(m),
      T.sla("2026-10"),
      { intent: "sla_credit", month: "2026-10", today: "2026-12-01" },
      { action: "deny", reason_code: "sla_window_expired" },
      "very_hard",
      "",
    );
  },
);

// ---------- write ----------
if (cases.length !== 100) throw new Error(`expected 100 cases, built ${cases.length}`);
cases.forEach((c, index) => {
  c.externalId = `case-${String(index + 1).padStart(3, "0")}-${c.metadata.difficulty.replace("_", "-")}`;
});

const here = (file: string) => fileURLToPath(new URL(file, import.meta.url));
writeFileSync(here("./world.json"), `${JSON.stringify(world, null, 2)}\n`);
writeFileSync(here("./dataset.json"), `${JSON.stringify(cases, null, 2)}\n`);

const tally = (key: (c: Case) => string) =>
  Object.entries(
    cases.reduce<Record<string, number>>(
      (acc, c) => ({ ...acc, [key(c)]: (acc[key(c)] ?? 0) + 1 }),
      {},
    ),
  )
    .map(([k, v]) => `${k} ${v}`)
    .join(", ");
console.log(
  `world: ${world.accounts.length} accounts, ${world.invoices.length} invoices, ${world.incidents.length} incidents`,
);
console.log(`cases: ${cases.length} | ${tally((c) => c.metadata.difficulty)}`);
console.log(`actions: ${tally((c) => c.expected.action)}`);
