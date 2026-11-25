"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";
import {
  PAYMENT_METHODS,
  paymentStatusBadgeClass,
  paymentStatusLabel,
  summarizePayments,
} from "@/lib/payments";

type ProductOption = {
  id: string;
  name: string;
  sku: string;
  selling_price: number;
  physical_stock: number;
  reserved_stock: number;
};

type OrderItemDraft = {
  product_id: string;
  quantity: number;
  selling_price: number;
  allocated_quantity: number;
};

type ActivityRow = {
  id: string;
  action: string;
  metadata: Record<string, unknown>;
  created_at: string;
  profiles?: { full_name: string } | null;
};

type FullOrder = {
  id: string;
  order_number: string;
  kind: string;
  status: string;
  order_date: string;
  delivery_charge: number;
  subtotal: number;
  total: number;
  payment_method: string | null;
  delivery_address: string | null;
  customer_notes: string | null;
  internal_notes: string | null;
  customers: { full_name: string; phone: string } | null;
  order_items: {
    id: string;
    product_id: string;
    quantity: number;
    allocated_quantity: number;
    selling_price: number;
  }[];
  payments: { amount: number; kind?: string | null }[];
};

type Props = {
  orderId: string;
  onClose: () => void;
  onUpdated: () => void;
  onOpenPayments: () => void;
  onOpenInvoice: () => void;
};

export function OrderDetailModal({
  orderId,
  onClose,
  onUpdated,
  onOpenPayments,
  onOpenInvoice,
}: Props) {
  const [order, setOrder] = useState<FullOrder | null>(null);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [logs, setLogs] = useState<ActivityRow[]>([]);
  const [items, setItems] = useState<OrderItemDraft[]>([]);
  const [delivery, setDelivery] = useState("0");
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [address, setAddress] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [addProductId, setAddProductId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    const [oRes, pRes, lRes] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id,order_number,kind,status,order_date,delivery_charge,subtotal,total,payment_method,delivery_address,customer_notes,internal_notes,customers(full_name,phone),order_items(id,product_id,quantity,allocated_quantity,selling_price),payments(amount,kind)",
        )
        .eq("id", orderId)
        .single(),
      supabase
        .from("products")
        .select("id,name,sku,selling_price,physical_stock,reserved_stock")
        .is("archived_at", null)
        .order("name", { ascending: true }),
      supabase
        .from("activity_logs")
        .select("id,action,metadata,created_at,profiles(full_name)")
        .eq("entity_type", "order")
        .eq("entity_id", orderId)
        .order("created_at", { ascending: false }),
    ]);

    if (oRes.error) {
      setErr(oRes.error.message);
      setLoading(false);
      return;
    }

    const o = oRes.data as unknown as FullOrder;
    setOrder(o);
    setProducts((pRes.data ?? []) as ProductOption[]);
    setLogs((lRes.data ?? []) as unknown as ActivityRow[]);
    setItems(
      o.order_items.map((x) => ({
        product_id: x.product_id,
        quantity: x.quantity,
        selling_price: Number(x.selling_price),
        allocated_quantity: x.allocated_quantity,
      })),
    );
    setDelivery(String(o.delivery_charge ?? 0));
    setMethod(o.payment_method || PAYMENT_METHODS[0]);
    setAddress(o.delivery_address ?? "");
    setCustomerNotes(o.customer_notes ?? "");
    setInternalNotes(o.internal_notes ?? "");
    setLoading(false);
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  const isLocked = order
    ? ["delivered", "cancelled", "returned"].includes(order.status)
    : true;

  function addItem() {
    if (!addProductId) return;
    const prod = products.find((p) => p.id === addProductId);
    if (!prod) return;
    if (items.some((i) => i.product_id === prod.id)) {
      setItems((prev) =>
        prev.map((i) =>
          i.product_id === prod.id ? { ...i, quantity: i.quantity + 1 } : i,
        ),
      );
    } else {
      setItems((prev) => [
        ...prev,
        {
          product_id: prod.id,
          quantity: 1,
          selling_price: Number(prod.selling_price),
          allocated_quantity: 0,
        },
      ]);
    }
    setAddProductId("");
  }

  async function saveChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!order || isLocked) return;
    if (!items.length) {
      setErr("Order must have at least one item.");
      return;
    }
    setSaving(true);
    setErr("");
    setMsg("");

    const { error } = await supabase.rpc("update_order", {
      p_order: order.id,
      p_items: items.map((i) => ({
        product_id: i.product_id,
        quantity: i.quantity,
      })),
      p_delivery: Number(delivery || 0),
      p_method: method,
      p_address: address || null,
      p_customer_notes: customerNotes || null,
      p_internal_notes: internalNotes || null,
    });
    setSaving(false);

    if (error) {
      setErr(error.message);
      return;
    }

    setMsg("Order updated and reservations adjusted.");
    await load();
    onUpdated();
  }

  async function cancelOrder() {
    if (!order || isLocked) return;
    if (
      !window.confirm(
        `Cancel ${order.order_number}? Any reserved stock will be released.`,
      )
    ) {
      return;
    }
    setErr("");
    const { error } = await supabase.rpc("transition_order", {
      p_order: order.id,
      p_next: "cancelled",
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg("Order cancelled.");
    await load();
    onUpdated();
  }

  const draftSubtotal = items.reduce(
    (sum, i) => sum + i.quantity * i.selling_price,
    0,
  );
  const draftTotal = draftSubtotal + Number(delivery || 0);
  const pay = order
    ? summarizePayments(order.total, order.payments ?? [])
    : null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal card" style={{ maxWidth: 920 }}>
        <div className="topline">
          <div>
            <h2 className="section-title" style={{ marginBottom: 4 }}>
              {order ? `Order ${order.order_number}` : "Order details"}
            </h2>
            {order && (
              <p className="hint" style={{ margin: 0 }}>
                {order.customers?.full_name} · {order.customers?.phone} ·{" "}
                {order.status.replaceAll("_", " ")}
              </p>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              className="secondary"
              type="button"
              onClick={onOpenInvoice}
              disabled={!order}
            >
              Invoice
            </button>
            <button
              className="secondary"
              type="button"
              onClick={onOpenPayments}
              disabled={!order}
            >
              Payments
            </button>
            <button className="secondary" type="button" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {loading && <p className="hint">Loading order...</p>}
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

        {order && pay && (
          <>
            <div className="grid" style={{ marginBottom: 16 }}>
              <div className="card">
                <div className="label">Subtotal</div>
                <div className="value">{money(draftSubtotal)}</div>
              </div>
              <div className="card">
                <div className="label">Order total</div>
                <div className="value">{money(draftTotal)}</div>
              </div>
              <div className="card">
                <div className="label">Net paid</div>
                <div className="value">{money(pay.netPaid)}</div>
              </div>
              <div className="card">
                <div className="label">Payment status</div>
                <div style={{ marginTop: 10 }}>
                  <span className={paymentStatusBadgeClass(pay.status)}>
                    {paymentStatusLabel(pay.status)}
                  </span>
                </div>
              </div>
            </div>

            <form
              onSubmit={saveChanges}
              className="form"
              style={{ maxWidth: "100%", marginBottom: 20 }}
            >
              <h3 className="section-title" style={{ marginBottom: 8 }}>
                Line items
              </h3>
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Price</th>
                      <th>Qty</th>
                      <th>Allocated</th>
                      <th>Line Total</th>
                      {!isLocked && <th>Remove</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const prod = products.find((p) => p.id === item.product_id);
                      return (
                        <tr key={item.product_id}>
                          <td>{prod ? `${prod.name} (${prod.sku})` : item.product_id}</td>
                          <td>{money(item.selling_price)}</td>
                          <td>
                            {isLocked ? (
                              item.quantity
                            ) : (
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) => {
                                  const val = Math.max(1, Number(e.target.value || 1));
                                  setItems((prev) =>
                                    prev.map((x) =>
                                      x.product_id === item.product_id
                                        ? { ...x, quantity: val }
                                        : x,
                                    ),
                                  );
                                }}
                                style={{ width: 80 }}
                              />
                            )}
                          </td>
                          <td>{item.allocated_quantity}</td>
                          <td>{money(item.quantity * item.selling_price)}</td>
                          {!isLocked && (
                            <td>
                              <button
                                type="button"
                                className="secondary"
                                onClick={() =>
                                  setItems((prev) =>
                                    prev.filter((x) => x.product_id !== item.product_id),
                                  )
                                }
                              >
                                Remove
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {!isLocked && (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <select
                    value={addProductId}
                    onChange={(e) => setAddProductId(e.target.value)}
                    style={{ flex: "1 1 200px", minWidth: 180 }}
                  >
                    <option value="">Add product to order...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({money(p.selling_price)}) — avail{" "}
                        {p.physical_stock - p.reserved_stock}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="secondary"
                    onClick={addItem}
                    disabled={!addProductId}
                  >
                    Add item
                  </button>
                </div>
              )}

              <div className="form-row">
                <div className="field">
                  <label>Delivery charge</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={delivery}
                    onChange={(e) => setDelivery(e.target.value)}
                    disabled={isLocked}
                  />
                </div>
                <div className="field">
                  <label>Payment method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    disabled={isLocked}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label>Delivery address</label>
                <textarea
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  disabled={isLocked}
                />
              </div>

              <div className="form-row">
                <div className="field">
                  <label>Customer notes</label>
                  <textarea
                    value={customerNotes}
                    onChange={(e) => setCustomerNotes(e.target.value)}
                    disabled={isLocked}
                  />
                </div>
                <div className="field">
                  <label>Internal notes</label>
                  <textarea
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    disabled={isLocked}
                  />
                </div>
              </div>

              {!isLocked && (
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button className="primary" type="submit" disabled={saving}>
                    {saving ? "Saving..." : "Save order changes"}
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    onClick={cancelOrder}
                  >
                    Cancel order
                  </button>
                </div>
              )}
            </form>

            <h3 className="section-title">Activity history</h3>
            {logs.length ? (
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Action</th>
                    <th>By</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td>{new Date(l.created_at).toLocaleString()}</td>
                      <td>
                        <span className="badge">
                          {l.action.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>{l.profiles?.full_name ?? "System"}</td>
                      <td className="hint">
                        {Object.keys(l.metadata ?? {}).length
                          ? JSON.stringify(l.metadata)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty">No activity logs yet.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

