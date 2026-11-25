"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar } from "lucide-react";
import { Shell } from "@/components/shell";
import { Metric } from "@/components/metric";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";
import { summarizePayments } from "@/lib/payments";

type OrderRow = {
  id: string;
  order_number: string;
  status: string;
  order_date: string;
  subtotal: number;
  delivery_charge: number;
  total: number;
  order_items: {
    quantity: number;
    purchase_cost_snapshot: number;
  }[];
  payments: {
    amount: number;
    kind?: string | null;
    method: string;
    paid_at: string;
  }[];
};

type PaymentRow = {
  id: string;
  order_id: string;
  amount: number;
  kind?: string | null;
  method: string;
  paid_at: string;
};

type ExpenseRow = {
  id: string;
  category: string;
  amount: number;
  expense_date: string;
};

type RangePreset = "daily" | "weekly" | "monthly" | "custom";

function localDateStr(d: Date) {
  return d.toLocaleDateString("en-CA");
}

export default function ReportsPage() {
  const todayStr = localDateStr(new Date());
  const [preset, setPreset] = useState<RangePreset>("monthly");
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return localDateStr(d);
  });
  const [toDate, setToDate] = useState(todayStr);

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  function applyPreset(next: RangePreset) {
    setPreset(next);
    const now = new Date();
    const end = localDateStr(now);
    if (next === "daily") {
      setFromDate(end);
      setToDate(end);
    } else if (next === "weekly") {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setFromDate(localDateStr(start));
      setToDate(end);
    } else if (next === "monthly") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(localDateStr(start));
      setToDate(end);
    }
  }

  useEffect(() => {
    async function load() {
      setLoading(true);
      setErr("");
      const [oRes, pRes, eRes] = await Promise.all([
        supabase
          .from("orders")
          .select(
            "id,order_number,status,order_date,subtotal,delivery_charge,total,order_items(quantity,purchase_cost_snapshot),payments(amount,kind,method,paid_at)",
          ),
        supabase
          .from("payments")
          .select("id,order_id,amount,kind,method,paid_at"),
        supabase
          .from("expenses")
          .select("id,category,amount,expense_date"),
      ]);

      if (oRes.error || pRes.error) {
        setErr(
          oRes.error?.message || pRes.error?.message || "Failed to load reports.",
        );
      }

      setOrders((oRes.data ?? []) as unknown as OrderRow[]);
      setPayments((pRes.data ?? []) as PaymentRow[]);
      // Non-owners may have RLS restrictions on expenses; handle gracefully
      setExpenses((eRes.data ?? []) as ExpenseRow[]);
      setLoading(false);
    }
    load();
  }, []);

  const stats = useMemo(() => {
    const periodOrders = orders.filter(
      (o) =>
        o.order_date >= fromDate &&
        o.order_date <= toDate &&
        o.status !== "cancelled" &&
        o.status !== "returned",
    );

    const deliveredOrders = periodOrders.filter(
      (o) => o.status === "delivered",
    );

    const totalSales = periodOrders.reduce((s, o) => s + Number(o.total), 0);
    const deliveredSales = deliveredOrders.reduce(
      (s, o) => s + Number(o.total),
      0,
    );
    const deliveredSubtotal = deliveredOrders.reduce(
      (s, o) => s + Number(o.subtotal),
      0,
    );
    const deliveryCharges = deliveredOrders.reduce(
      (s, o) => s + Number(o.delivery_charge),
      0,
    );

    const productCosts = deliveredOrders.reduce(
      (s, o) =>
        s +
        (o.order_items ?? []).reduce(
          (acc, item) =>
            acc + Number(item.quantity) * Number(item.purchase_cost_snapshot),
          0,
        ),
      0,
    );

    const outstandingPayments = periodOrders.reduce((s, o) => {
      const pay = summarizePayments(o.total, o.payments ?? []);
      return s + pay.outstanding;
    }, 0);

    // Cash collected in period: net of payments minus refunds by paid_at date
    const periodPayments = payments.filter((p) => {
      const d = localDateStr(new Date(p.paid_at));
      return d >= fromDate && d <= toDate;
    });

    const collectedPayments = periodPayments.reduce((s, p) => {
      const amt = Number(p.amount) || 0;
      return p.kind === "refund" ? s - amt : s + amt;
    }, 0);

    const byMethod = new Map<string, number>();
    for (const p of periodPayments) {
      const amt = Number(p.amount) || 0;
      const delta = p.kind === "refund" ? -amt : amt;
      byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + delta);
    }

    const periodExpenses = expenses.filter(
      (e) => e.expense_date >= fromDate && e.expense_date <= toDate,
    );
    const operatingExpenses = periodExpenses.reduce(
      (s, e) => s + Number(e.amount),
      0,
    );

    const grossProfit = deliveredSubtotal - productCosts;
    const netProfit = grossProfit - operatingExpenses;

    return {
      totalSales,
      deliveredSales,
      collectedPayments,
      outstandingPayments,
      productCosts,
      deliveryCharges,
      operatingExpenses,
      grossProfit,
      netProfit,
      byMethod: Array.from(byMethod.entries()),
      orderCount: periodOrders.length,
      deliveredCount: deliveredOrders.length,
    };
  }, [orders, payments, expenses, fromDate, toDate]);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Financial Reports</h1>
          <p>
            Revenue, collected cash, outstanding balances, COGS, and profit
            analysis.
          </p>
        </div>
      </div>

      <div
        className="card"
        style={{
          marginBottom: 16,
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        {(["daily", "weekly", "monthly", "custom"] as RangePreset[]).map(
          (p) => (
            <button
              key={p}
              type="button"
              className={preset === p ? "primary" : "secondary"}
              onClick={() => applyPreset(p)}
            >
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ),
        )}
        <div className="date-range" style={{ marginLeft: "auto" }}>
          <Calendar size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setPreset("custom");
              setFromDate(e.target.value);
            }}
          />
          <span className="hint" style={{ margin: 0 }}>–</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setPreset("custom");
              setToDate(e.target.value);
            }}
          />
        </div>
      </div>

      {err && (
        <p className="error" style={{ marginBottom: 12 }}>
          {err}
        </p>
      )}

      {loading ? (
        <p className="hint">Calculating financial report...</p>
      ) : (
        <>
          <section className="grid">
            <Metric
              label="Total sales (active orders)"
              value={money(stats.totalSales)}
              hint={`${stats.orderCount} non-cancelled orders`}
            />
            <Metric
              label="Delivered sales"
              value={money(stats.deliveredSales)}
              hint={`${stats.deliveredCount} delivered orders`}
            />
            <Metric
              label="Collected payments (net)"
              value={money(stats.collectedPayments)}
              hint="Payments minus refunds in period"
            />
            <Metric
              label="Outstanding payments"
              value={money(stats.outstandingPayments)}
              hint="Uncollected on period orders"
            />
            <Metric
              label="Product costs (COGS)"
              value={money(stats.productCosts)}
              hint="Delivered items cost snapshot"
            />
            <Metric
              label="Delivery charges"
              value={money(stats.deliveryCharges)}
              hint="On delivered orders"
            />
            <Metric
              label="Operating expenses"
              value={money(stats.operatingExpenses)}
              hint="Recorded business expenses"
            />
            <Metric
              label="Estimated gross profit"
              value={money(stats.grossProfit)}
              hint="Delivered item revenue − COGS"
            />
            <Metric
              label="Estimated net profit"
              value={money(stats.netProfit)}
              hint="Gross profit − operating expenses"
            />
          </section>

          <div className="card" style={{ marginTop: 16 }}>
            <h2 className="section-title">Net collections by payment method</h2>
            {stats.byMethod.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Method</th>
                    <th style={{ textAlign: "right" }}>Net Collected</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.byMethod.map(([method, amt]) => (
                    <tr key={method}>
                      <td>{method}</td>
                      <td style={{ textAlign: "right" }}>{money(amt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty">No payments recorded in this date range.</p>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}

