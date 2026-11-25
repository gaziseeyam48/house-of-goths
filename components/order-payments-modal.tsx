"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";
import {
  PAYMENT_METHODS,
  PaymentKind,
  PaymentRecord,
  paymentStatusBadgeClass,
  paymentStatusLabel,
  summarizePayments,
} from "@/lib/payments";
import { paymentSchema } from "@/lib/validation";

export type PaymentOrderTarget = {
  id: string;
  order_number: string;
  status: string;
  total: number;
  customer_name?: string | null;
};

type Props = {
  order: PaymentOrderTarget;
  onClose: () => void;
  onUpdated: () => void;
};

export function OrderPaymentsModal({ order, onClose, onUpdated }: Props) {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [kind, setKind] = useState<PaymentKind>("payment");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [notes, setNotes] = useState("");

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: fetchError } = await supabase
      .from("payments")
      .select("id,order_id,amount,kind,method,paid_at,notes,recorded_by,profiles(full_name)")
      .eq("order_id", order.id)
      .order("paid_at", { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      const list = (data ?? []) as unknown as PaymentRecord[];
      setPayments(list);
      const summary = summarizePayments(order.total, list);
      if (summary.outstanding > 0 && order.status !== "cancelled") {
        setKind("payment");
        setAmount(String(summary.outstanding));
      } else if (summary.netPaid > 0) {
        setKind("refund");
        setAmount(String(summary.netPaid));
      } else {
        setAmount("");
      }
    }
    setLoading(false);
  }, [order.id, order.total, order.status]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const summary = summarizePayments(order.total, payments);
  const canPay = order.status !== "cancelled" && summary.outstanding > 0;
  const canRefund = summary.netPaid > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const parsed = paymentSchema.safeParse({
      amount,
      method,
      kind,
      notes,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid payment input.");
      return;
    }

    if (kind === "payment" && parsed.data.amount > summary.outstanding) {
      setError(
        `Payment (${money(parsed.data.amount)}) cannot exceed outstanding balance (${money(summary.outstanding)}).`,
      );
      return;
    }

    if (kind === "refund" && parsed.data.amount > summary.netPaid) {
      setError(
        `Refund (${money(parsed.data.amount)}) cannot exceed net paid amount (${money(summary.netPaid)}).`,
      );
      return;
    }

    setSubmitting(true);
    const { error: rpcError } = await supabase.rpc("record_order_payment", {
      p_order: order.id,
      p_amount: parsed.data.amount,
      p_method: parsed.data.method,
      p_kind: parsed.data.kind,
      p_notes: parsed.data.notes?.trim() || null,
    });
    setSubmitting(false);

    if (rpcError) {
      setError(rpcError.message);
      return;
    }

    setNotes("");
    setSuccess(
      kind === "refund" ? "Refund recorded." : "Payment recorded.",
    );
    await loadPayments();
    onUpdated();
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal card">
        <div className="topline">
          <div>
            <h2 className="section-title" style={{ marginBottom: 4 }}>
              Payments · {order.order_number}
            </h2>
            <p className="hint" style={{ margin: 0 }}>
              {order.customer_name || "Customer"} · Order status:{" "}
              {order.status.replaceAll("_", " ")}
            </p>
          </div>
          <button className="secondary" type="button" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="grid" style={{ marginBottom: 16 }}>
          <div className="card">
            <div className="label">Order total</div>
            <div className="value">{money(order.total)}</div>
          </div>
          <div className="card">
            <div className="label">Net paid</div>
            <div className="value">{money(summary.netPaid)}</div>
            {summary.totalRefunded > 0 && (
              <div className="hint">
                Refunded: {money(summary.totalRefunded)}
              </div>
            )}
          </div>
          <div className="card">
            <div className="label">Outstanding</div>
            <div className="value">{money(summary.outstanding)}</div>
          </div>
          <div className="card">
            <div className="label">Payment status</div>
            <div style={{ marginTop: 10 }}>
              <span className={paymentStatusBadgeClass(summary.status)}>
                {paymentStatusLabel(summary.status)}
              </span>
            </div>
          </div>
        </div>

        {(canPay || canRefund) && (
          <form onSubmit={handleSubmit} className="form" style={{ maxWidth: "100%", marginBottom: 20 }}>
            <div className="form-row">
              <div className="field">
                <label>Transaction type</label>
                <select
                  value={kind}
                  onChange={(e) => {
                    const nextKind = e.target.value as PaymentKind;
                    setKind(nextKind);
                    setAmount(
                      nextKind === "payment"
                        ? String(summary.outstanding)
                        : String(summary.netPaid),
                    );
                  }}
                >
                  {canPay && <option value="payment">Payment</option>}
                  {canRefund && <option value="refund">Refund</option>}
                </select>
              </div>
              <div className="field">
                <label>Method</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>
                  Amount (max{" "}
                  {money(kind === "payment" ? summary.outstanding : summary.netPaid)})
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={kind === "payment" ? summary.outstanding : summary.netPaid}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Notes (optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Transaction ID or reference"
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <button className="primary" type="submit" disabled={submitting}>
                {submitting
                  ? "Saving..."
                  : kind === "refund"
                    ? "Record refund"
                    : "Record payment"}
              </button>
              {error && <span className="error">{error}</span>}
              {success && <span className="success">{success}</span>}
            </div>
          </form>
        )}

        {!canPay && !canRefund && (
          <p className="hint" style={{ marginBottom: 16 }}>
            {order.status === "cancelled"
              ? "Order is cancelled with no net paid balance."
              : "Order is fully paid."}
          </p>
        )}

        <h3 className="section-title">Payment history</h3>
        {loading ? (
          <p className="hint">Loading payment records...</p>
        ) : payments.length ? (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Method</th>
                <th>Amount</th>
                <th>Recorded by</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{new Date(p.paid_at).toLocaleString()}</td>
                  <td>
                    <span
                      className={
                        p.kind === "refund" ? "badge bad" : "badge good"
                      }
                    >
                      {p.kind === "refund" ? "Refund" : "Payment"}
                    </span>
                  </td>
                  <td>{p.method}</td>
                  <td>{money(p.amount)}</td>
                  <td>{p.profiles?.full_name ?? "—"}</td>
                  <td>{p.notes ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">No payment records yet.</p>
        )}
      </div>
    </div>
  );
}

