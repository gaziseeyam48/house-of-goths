"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  MapPin,
  PackageCheck,
  Phone,
  Printer,
  Search,
  User,
  X,
} from "lucide-react";
import { Shell } from "@/components/shell";
import { OrderInvoiceModal } from "@/components/order-invoice-modal";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";
import {
  paymentStatusBadgeClass,
  paymentStatusLabel,
  summarizePayments,
} from "@/lib/payments";

type ProcessingOrder = {
  id: string;
  order_number: string;
  kind: string;
  status: string;
  order_date: string;
  subtotal: number;
  delivery_charge: number;
  total: number;
  payment_method: string | null;
  delivery_address: string | null;
  customer_notes: string | null;
  internal_notes: string | null;
  customers: {
    full_name: string;
    phone: string;
    address: string | null;
  } | null;
  order_items: {
    id: string;
    quantity: number;
    selling_price: number;
    products: {
      name: string;
      sku: string;
    } | null;
  }[];
  payments: {
    amount: number;
    kind?: string | null;
  }[];
};

export default function ProcessingQueuePage() {
  const [orders, setOrders] = useState<ProcessingOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ProcessingOrder | null>(null);
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_number,kind,status,order_date,subtotal,delivery_charge,total,payment_method,delivery_address,customer_notes,internal_notes,customers(full_name,phone,address),order_items(id,quantity,selling_price,products(name,sku)),payments(amount,kind)",
      )
      .in("status", ["processing", "confirmed", "ready_for_fulfillment"])
      .order("order_date", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      setErr(error.message);
    } else {
      setOrders((data ?? []) as unknown as ProcessingOrder[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.order_number.toLowerCase().includes(q) ||
        (o.customers?.full_name ?? "").toLowerCase().includes(q) ||
        (o.customers?.phone ?? "").toLowerCase().includes(q),
    );
  }, [orders, search]);

  async function advanceOrder(order: ProcessingOrder) {
    const nextStatus = order.status === "processing" ? "shipped" : "processing";
    const actionLabel =
      nextStatus === "shipped" ? "Mark as Shipped" : "Mark as Processing";
    if (!window.confirm(`${actionLabel} for order ${order.order_number}?`)) {
      return;
    }
    setErr("");
    setMsg("");
    setUpdatingId(order.id);
    const { error } = await supabase.rpc("transition_order", {
      p_order: order.id,
      p_next: nextStatus,
    });
    setUpdatingId(null);

    if (error) {
      setErr(error.message);
      return;
    }

    setMsg(`Order ${order.order_number} marked as ${nextStatus}.`);
    setSelected(null);
    load();
  }

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Processing Queue</h1>
          <p>
            Confirmed orders ready to be packed and processed. Tap any order to
            view full details.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="badge good" style={{ fontSize: 12, padding: "6px 12px" }}>
            <PackageCheck size={14} style={{ marginRight: 6 }} />
            {orders.length} {orders.length === 1 ? "order" : "orders"} to process
          </span>
        </div>
      </div>

      {err && (
        <p className="error" style={{ marginBottom: 12 }}>
          {err}
        </p>
      )}
      {msg && (
        <p className="success" style={{ marginBottom: 12 }}>
          {msg}
        </p>
      )}

      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
          <Search
            size={16}
            style={{
              position: "absolute",
              left: 12,
              color: "var(--muted)",
              pointerEvents: "none",
            }}
          />
          <input
            type="search"
            placeholder="Search order #, customer name, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: "100%", paddingLeft: 36 }}
          />
        </div>
      </div>

      {loading ? (
        <div className="card">
          <p className="hint">Loading confirmed orders...</p>
        </div>
      ) : !filtered.length ? (
        <div className="card">
          <p className="empty">
            {orders.length === 0
              ? "All caught up! No confirmed orders waiting to be processed."
              : "No confirmed orders match your search."}
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {filtered.map((o) => {
            const pay = summarizePayments(o.total, o.payments ?? []);
            const totalQty = o.order_items.reduce((s, i) => s + i.quantity, 0);
            const itemsSummary = o.order_items
              .map((i) => `${i.quantity}× ${i.products?.name ?? "Item"}`)
              .join(" · ");

            return (
              <div
                key={o.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelected(o)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelected(o);
                  }
                }}
                className="card"
                style={{
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 14,
                  flexWrap: "wrap",
                  transition: "border-color 150ms ease, background-color 150ms ease",
                }}
              >
                <div style={{ display: "grid", gap: 4, minWidth: 0, flex: "1 1 260px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 15, color: "#fff" }}>
                      {o.order_number}
                    </strong>
                    <span className="badge good">
                      {o.status === "ready_for_fulfillment"
                        ? "Ready (Pre-order)"
                        : o.status === "processing"
                          ? "Processing"
                          : "Confirmed"}
                    </span>
                    <span className="hint" style={{ margin: 0 }}>
                      {o.order_date}
                    </span>
                  </div>

                  <div style={{ fontSize: 13.5, color: "var(--text)" }}>
                    {o.customers?.full_name ?? "Walk-in / Unknown"}{" "}
                    {o.customers?.phone && (
                      <span className="hint" style={{ margin: 0 }}>
                        · {o.customers.phone}
                      </span>
                    )}
                  </div>

                  <div
                    className="hint"
                    style={{
                      margin: 0,
                      color: "#c4c4cc",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {totalQty} {totalQty === 1 ? "item" : "items"}: {itemsSummary}
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontWeight: 700, fontSize: 15, fontVariantNumeric: "tabular-nums" }}>
                      {money(o.total)}
                    </div>
                    <div style={{ marginTop: 3 }}>
                      <span className={paymentStatusBadgeClass(pay.status)}>
                        {paymentStatusLabel(pay.status)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <div
          className="modal-backdrop"
          onClick={() => setSelected(null)}
        >
          <div
            className="card modal"
            style={{ width: "min(640px, 100%)" }}
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const pay = summarizePayments(selected.total, selected.payments ?? []);
              const address =
                selected.delivery_address?.trim() ||
                selected.customers?.address?.trim() ||
                "No delivery address provided";

              return (
                <>
                  <div className="topline" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 14 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <h2 style={{ margin: 0, fontSize: 20, color: "#fff" }}>
                          {selected.order_number}
                        </h2>
                        <span className="badge good">
                          {selected.status === "ready_for_fulfillment"
                            ? "Ready for fulfillment"
                            : selected.status === "processing"
                              ? "Processing"
                              : "Confirmed"}
                        </span>
                      </div>
                      <p className="hint" style={{ margin: "4px 0 0" }}>
                        Order date: {selected.order_date}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setSelected(null)}
                      aria-label="Close details"
                    >
                      <X size={16} />
                      <span>Close</span>
                    </button>
                  </div>

                  {/* Customer & Delivery */}
                  <div
                    style={{
                      background: "#0e0e11",
                      border: "1px solid var(--line)",
                      borderRadius: 10,
                      padding: 14,
                      display: "grid",
                      gap: 8,
                      marginBottom: 16,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                      <User size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
                      <strong style={{ color: "#fff" }}>
                        {selected.customers?.full_name ?? "Unknown customer"}
                      </strong>
                    </div>
                    {selected.customers?.phone && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
                        <Phone size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
                        <a
                          href={`tel:${selected.customers.phone}`}
                          style={{ color: "#93c5fd", textDecoration: "none" }}
                        >
                          {selected.customers.phone}
                        </a>
                      </div>
                    )}
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13.5 }}>
                      <MapPin size={15} style={{ color: "var(--muted)", flexShrink: 0, marginTop: 2 }} />
                      <span style={{ color: "var(--text)", whiteSpace: "pre-wrap" }}>
                        {address}
                      </span>
                    </div>
                  </div>

                  {/* Items to Pack */}
                  <div style={{ marginBottom: 16 }}>
                    <h3 className="section-title" style={{ marginBottom: 10 }}>
                      Items to pack ({selected.order_items.reduce((s, i) => s + i.quantity, 0)})
                    </h3>
                    <div style={{ display: "grid", gap: 8 }}>
                      {selected.order_items.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 12,
                            padding: "10px 12px",
                            background: "var(--panel-2)",
                            border: "1px solid var(--line)",
                            borderRadius: 9,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                            <span
                              style={{
                                background: "#f4f4f5",
                                color: "#111113",
                                fontWeight: 700,
                                fontSize: 14,
                                padding: "4px 10px",
                                borderRadius: 7,
                                flexShrink: 0,
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {item.quantity}×
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, color: "#fff", fontSize: 14 }}>
                                {item.products?.name ?? "Product"}
                              </div>
                              {item.products?.sku && (
                                <div className="hint" style={{ margin: 0 }}>
                                  SKU: <code>{item.products.sku}</code> · {money(item.selling_price)} each
                                </div>
                              )}
                            </div>
                          </div>
                          <div style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                            {money(item.quantity * item.selling_price)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Notes (if any) */}
                  {(selected.customer_notes || selected.internal_notes) && (
                    <div
                      style={{
                        background: "rgba(88, 66, 28, 0.2)",
                        border: "1px solid rgba(231, 182, 93, 0.35)",
                        borderRadius: 10,
                        padding: 12,
                        display: "grid",
                        gap: 6,
                        marginBottom: 16,
                        fontSize: 13,
                      }}
                    >
                      {selected.customer_notes && (
                        <div>
                          <strong style={{ color: "#f0c979" }}>Customer note: </strong>
                          <span>{selected.customer_notes}</span>
                        </div>
                      )}
                      {selected.internal_notes && (
                        <div>
                          <strong style={{ color: "#f0c979" }}>Internal note: </strong>
                          <span>{selected.internal_notes}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Payment & Totals */}
                  <div
                    style={{
                      background: "#0e0e11",
                      border: "1px solid var(--line)",
                      borderRadius: 10,
                      padding: 14,
                      display: "grid",
                      gap: 6,
                      fontSize: 13.5,
                      marginBottom: 18,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span className="hint" style={{ margin: 0 }}>Payment method</span>
                      <span>{selected.payment_method ?? "—"}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span className="hint" style={{ margin: 0 }}>Subtotal</span>
                      <span>{money(selected.subtotal)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span className="hint" style={{ margin: 0 }}>Delivery charge</span>
                      <span>{money(selected.delivery_charge)}</span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        borderTop: "1px solid var(--line)",
                        paddingTop: 8,
                        marginTop: 2,
                        fontWeight: 700,
                        fontSize: 15,
                      }}
                    >
                      <span>Total</span>
                      <span>{money(selected.total)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span className="hint" style={{ margin: 0 }}>
                        Paid: {money(pay.netPaid)} · Due: <strong>{money(pay.outstanding)}</strong>
                      </span>
                      <span className={paymentStatusBadgeClass(pay.status)}>
                        {paymentStatusLabel(pay.status)}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setInvoiceOrderId(selected.id)}
                    >
                      <Printer size={15} />
                      <span>Print Invoice</span>
                    </button>
                    <button
                      type="button"
                      className="primary"
                      disabled={updatingId === selected.id}
                      onClick={() => advanceOrder(selected)}
                    >
                      <CheckCircle2 size={16} />
                      <span>
                        {updatingId === selected.id
                          ? "Updating..."
                          : selected.status === "processing"
                            ? "Mark as Shipped"
                            : "Mark as Processing"}
                      </span>
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {invoiceOrderId && (
        <OrderInvoiceModal
          orderId={invoiceOrderId}
          onClose={() => setInvoiceOrderId(null)}
        />
      )}
    </Shell>
  );
}
