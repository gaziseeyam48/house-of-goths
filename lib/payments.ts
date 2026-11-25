export const PAYMENT_METHODS = [
  "Cash on Delivery",
  "bKash",
  "Nagad",
  "Bank Transfer",
  "Cash",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentKind = "payment" | "refund";
export type DerivedPaymentStatus = "unpaid" | "partial" | "paid" | "refunded";

export type PaymentRecord = {
  id: string;
  order_id: string;
  amount: number;
  kind?: PaymentKind | string | null;
  method: string;
  paid_at: string;
  notes: string | null;
  recorded_by?: string | null;
  profiles?: { full_name: string } | null;
};

export type PaymentSummary = {
  totalPaid: number;
  totalRefunded: number;
  netPaid: number;
  outstanding: number;
  status: DerivedPaymentStatus;
};

export function summarizePayments(
  orderTotal: number,
  payments: Pick<PaymentRecord, "amount" | "kind">[] = [],
): PaymentSummary {
  let totalPaid = 0;
  let totalRefunded = 0;

  for (const p of payments) {
    const amt = Number(p.amount) || 0;
    if (p.kind === "refund") {
      totalRefunded += amt;
    } else {
      totalPaid += amt;
    }
  }

  const netPaid = Math.max(0, totalPaid - totalRefunded);
  const total = Math.max(0, Number(orderTotal) || 0);
  const outstanding = Math.max(0, total - netPaid);

  let status: DerivedPaymentStatus = "unpaid";
  if (netPaid <= 0 && totalRefunded > 0) {
    status = "refunded";
  } else if (netPaid <= 0) {
    status = "unpaid";
  } else if (netPaid >= total) {
    status = "paid";
  } else {
    status = "partial";
  }

  return { totalPaid, totalRefunded, netPaid, outstanding, status };
}

export function paymentStatusLabel(status: string): string {
  switch (status) {
    case "paid":
      return "Paid";
    case "partial":
      return "Partially Paid";
    case "refunded":
      return "Refunded";
    default:
      return "Unpaid";
  }
}

export function paymentStatusBadgeClass(status: string): string {
  switch (status) {
    case "paid":
      return "badge good";
    case "partial":
      return "badge warn";
    case "refunded":
      return "badge bad";
    default:
      return "badge";
  }
}

