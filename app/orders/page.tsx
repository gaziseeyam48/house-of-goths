"use client";

import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { Pagination } from "@/components/pagination";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";
import {
  PAYMENT_METHODS,
  paymentStatusBadgeClass,
  paymentStatusLabel,
  summarizePayments,
} from "@/lib/payments";
import {
  OrderPaymentsModal,
  PaymentOrderTarget,
} from "@/components/order-payments-modal";
import { OrderDetailModal } from "@/components/order-detail-modal";
import { OrderInvoiceModal } from "@/components/order-invoice-modal";

type Product = {
  id: string;
  name: string;
  sku: string;
  selling_price: number;
  physical_stock: number;
  reserved_stock: number;
};

type Customer = {
  id: string;
  full_name: string;
  phone: string;
};

type Order = {
  id: string;
  order_number: string;
  status: string;
  total: number;
  order_date: string;
  customers: { full_name: string } | null;
  payments: { amount: number; kind?: string | null }[];
};

type DraftLine = {
  product_id: string;
  quantity: number;
};

type ConfirmAction = {
  orderId: string;
  orderNumber: string;
  currentStatus: string;
  nextStatus: string;
  label: string;
  description: string;
};

const PAGE_SIZE = 15;

export default function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Inline new-customer mode
  const [newCustMode, setNewCustMode] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [existingCustId, setExistingCustId] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([
    { product_id: "", quantity: 1 },
  ]);
  const [activePaymentOrder, setActivePaymentOrder] =
    useState<PaymentOrderTarget | null>(null);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );
  const [transitioning, setTransitioning] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Filters & pagination
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [page, setPage] = useState(1);

  async function load() {
    setLoading(true);
    const [o, p, c] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id,order_number,status,total,order_date,customers(full_name),payments(amount,kind)",
        )
        .eq("kind", "regular")
        .order("created_at", { ascending: false }),
      supabase
        .from("products")
        .select("id,name,sku,selling_price,physical_stock,reserved_stock")
        .is("archived_at", null)
        .order("name", { ascending: true }),
      supabase
        .from("customers")
        .select("id,full_name,phone")
        .order("full_name", { ascending: true }),
    ]);
    if (o.error) setErr(o.error.message);
    setOrders((o.data ?? []) as unknown as Order[]);
    setProducts(p.data ?? []);
    setCustomers(c.data ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const f = new FormData(e.currentTarget);
    const validLines = lines.filter((l) => l.product_id && l.quantity > 0);

    // Resolve customer — either existing or create inline
    let customerId: string;
    if (newCustMode) {
      if (!newName.trim() || !newPhone.trim()) {
        setErr("Please enter the new customer's name and phone number.");
        return;
      }
      const { data: nc, error: ncErr } = await supabase
        .from("customers")
        .insert({ full_name: newName.trim(), phone: newPhone.trim(), address: newAddress.trim() || null })
        .select("id")
        .single();
      if (ncErr) {
        setErr(ncErr.message.includes("duplicate") ? "A customer with that phone number already exists." : ncErr.message);
        return;
      }
      customerId = nc.id;
    } else {
      customerId = existingCustId;
    }

    if (!customerId || !validLines.length) {
      setErr("Choose a customer and at least one product with valid quantity.");
      return;
    }

    const merged = new Map<string, number>();
    for (const l of validLines) {
      merged.set(l.product_id, (merged.get(l.product_id) ?? 0) + l.quantity);
    }

    const { error } = await supabase.rpc("create_order", {
      p_customer: customerId,
      p_kind: "regular",
      p_items: Array.from(merged.entries()).map(([product_id, quantity]) => ({
        product_id,
        quantity,
      })),
      p_delivery: Number(f.get("delivery") || 0),
      p_method: f.get("payment_method") || null,
      p_address: f.get("address") || null,
      p_expected: null,
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setOpen(false);
    setLines([{ product_id: "", quantity: 1 }]);
    setNewCustMode(false);
    setNewName("");
    setNewPhone("");
    setNewAddress("");
    setExistingCustId("");
    setMsg(
      "Order created as New. Confirm it only when stock should be reserved.",
    );
    load();
  }

  async function executeTransition(action: ConfirmAction) {
    setErr("");
    setMsg("");
    setTransitioning(true);

    if (action.currentStatus === "new" && action.nextStatus === "processing") {
      // Reserve stock first via 'confirmed', then move to 'processing'
      const { error: confErr } = await supabase.rpc("transition_order", {
        p_order: action.orderId,
        p_next: "confirmed",
      });
      if (confErr) {
        setTransitioning(false);
        setConfirmAction(null);
        setErr(confErr.message);
        return;
      }
      const { error: procErr } = await supabase.rpc("transition_order", {
        p_order: action.orderId,
        p_next: "processing",
      });
      setTransitioning(false);
      setConfirmAction(null);
      if (procErr) {
        setErr(procErr.message);
        load();
        return;
      }
      setMsg(`Order ${action.orderNumber} confirmed and moved to Processing.`);
      load();
      return;
    }

    const { error } = await supabase.rpc("transition_order", {
      p_order: action.orderId,
      p_next: action.nextStatus,
    });
    setTransitioning(false);
    setConfirmAction(null);
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg(`Order ${action.orderNumber} marked ${action.nextStatus}.`);
    load();
  }

  function getStatusAction(o: Order): ConfirmAction | null {
    if (o.status === "new") {
      return {
        orderId: o.id,
        orderNumber: o.order_number,
        currentStatus: o.status,
        nextStatus: "processing",
        label: "Confirm",
        description:
          "This will reserve stock for this order and move its status to Processing.",
      };
    }
    if (o.status === "confirmed") {
      return {
        orderId: o.id,
        orderNumber: o.order_number,
        currentStatus: o.status,
        nextStatus: "processing",
        label: "Mark as Processing",
        description: "This will move the order status to Processing.",
      };
    }
    if (o.status === "processing") {
      return {
        orderId: o.id,
        orderNumber: o.order_number,
        currentStatus: o.status,
        nextStatus: "shipped",
        label: "Mark as Shipped",
        description: "This will mark the order as Shipped.",
      };
    }
    if (o.status === "shipped") {
      return {
        orderId: o.id,
        orderNumber: o.order_number,
        currentStatus: o.status,
        nextStatus: "delivered",
        label: "Mark as Delivered",
        description:
          "This will mark the order as Delivered and deduct reserved items from physical stock.",
      };
    }
    return null;
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      const pay = summarizePayments(o.total, o.payments ?? []);
      if (paymentFilter !== "all" && pay.status !== paymentFilter) return false;
      if (
        q &&
        !o.order_number.toLowerCase().includes(q) &&
        !(o.customers?.full_name ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, search, statusFilter, paymentFilter]);

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Orders</h1>
          <p>Regular orders reserve stock only at confirmation.</p>
        </div>
        <button className="primary" onClick={() => setOpen(!open)}>
          {open ? "Close form" : "Create order"}
        </button>
      </div>

      {open && (
        <form
          onSubmit={create}
          className="card form"
          style={{ marginBottom: 16, maxWidth: 720 }}
        >
          <div className="field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <label style={{ marginBottom: 0 }}>Customer</label>
              <button
                type="button"
                className="secondary"
                style={{ fontSize: 12, padding: "2px 10px" }}
                onClick={() => {
                  setNewCustMode((v) => !v);
                  setErr("");
                }}
              >
                {newCustMode ? "← Select existing" : "+ New customer"}
              </button>
            </div>
            {newCustMode ? (
              <div style={{ display: "grid", gap: 8 }}>
                <input
                  type="text"
                  placeholder="Full name *"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
                <input
                  type="tel"
                  placeholder="Phone number *"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  required
                />
                <input
                  type="text"
                  placeholder="Address (optional)"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                />
              </div>
            ) : (
              <select
                value={existingCustId}
                onChange={(e) => setExistingCustId(e.target.value)}
                required={!newCustMode}
              >
                <option value="">Select customer</option>
                {customers.map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.full_name} · {x.phone}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="field">
            <label>Order items</label>
            <div style={{ display: "grid", gap: 8 }}>
              {lines.map((line, idx) => (
                <div
                  key={idx}
                  style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}
                >
                  <select
                    value={line.product_id}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, product_id: e.target.value } : x,
                        ),
                      )
                    }
                    style={{ flex: "1 1 200px", minWidth: 180 }}
                    required
                  >
                    <option value="">Select product</option>
                    {products.map((x) => (
                      <option value={x.id} key={x.id}>
                        {x.name} ({money(x.selling_price)}) — avail{" "}
                        {x.physical_stock - x.reserved_stock}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={line.quantity}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                quantity: Math.max(
                                  1,
                                  Number(e.target.value || 1),
                                ),
                              }
                            : x,
                        ),
                      )
                    }
                    style={{ width: 90 }}
                    required
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setLines((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { product_id: "", quantity: 1 },
                    ])
                  }
                >
                  + Add another item
                </button>
              </div>
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label>Delivery charge</label>
              <input name="delivery" type="number" min="0" defaultValue="0" />
            </div>
            <div className="field">
              <label>Payment method</label>
              <select name="payment_method">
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
            <textarea name="address" />
          </div>
          <button className="primary">Create new order</button>
        </form>
      )}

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
        <input
          type="search"
          placeholder="Search order # or customer..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          style={{ flex: "1 1 220px" }}
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All statuses</option>
          <option value="new">New</option>
          <option value="confirmed">Confirmed</option>
          <option value="processing">Processing</option>
          <option value="shipped">Shipped</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          value={paymentFilter}
          onChange={(e) => {
            setPaymentFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All payments</option>
          <option value="unpaid">Unpaid</option>
          <option value="partial">Partially Paid</option>
          <option value="paid">Paid</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      <div className="card">
        {loading ? (
          <p className="hint">Loading orders...</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Total</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((o) => {
                  const pay = summarizePayments(o.total, o.payments ?? []);
                  return (
                    <tr key={o.id}>
                      <td>{o.order_number}</td>
                      <td>{o.customers?.full_name}</td>
                      <td>
                        <span className="badge">{o.status}</span>
                      </td>
                      <td>
                        <span className={paymentStatusBadgeClass(pay.status)}>
                          {paymentStatusLabel(pay.status)}
                        </span>
                        <div className="hint" style={{ marginTop: 4 }}>
                          Paid {money(pay.netPaid)} · Due{" "}
                          {money(pay.outstanding)}
                        </div>
                      </td>
                      <td>{money(o.total)}</td>
                      <td style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", position: "relative" }}>
                        {(() => {
                          const nextAction = getStatusAction(o);
                          return (
                            nextAction && (
                              <button
                                type="button"
                                className="primary btn-sm"
                                onClick={() => setConfirmAction(nextAction)}
                              >
                                {nextAction.label}
                              </button>
                            )
                          );
                        })()}
                        <button
                          type="button"
                          className="secondary btn-sm"
                          onClick={() => setDetailOrderId(o.id)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="secondary btn-sm"
                          aria-label="More actions"
                          onClick={() =>
                            setOpenMenuId((prev) => (prev === o.id ? null : o.id))
                          }
                        >
                          ⋯
                        </button>
                        {openMenuId === o.id && (
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              className="secondary btn-sm"
                              onClick={() => {
                                setOpenMenuId(null);
                                setActivePaymentOrder({
                                  id: o.id,
                                  order_number: o.order_number,
                                  status: o.status,
                                  total: o.total,
                                  customer_name: o.customers?.full_name ?? null,
                                });
                              }}
                            >
                              Payments
                            </button>
                            <button
                              type="button"
                              className="secondary btn-sm"
                              onClick={() => {
                                setOpenMenuId(null);
                                setInvoiceOrderId(o.id);
                              }}
                            >
                              Invoice
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filtered.length && (
              <p className="empty">No matching regular orders found.</p>
            )}
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={filtered.length}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {detailOrderId && (
        <OrderDetailModal
          orderId={detailOrderId}
          onClose={() => setDetailOrderId(null)}
          onUpdated={load}
          onOpenPayments={() => {
            const o = orders.find((x) => x.id === detailOrderId);
            if (o) {
              setActivePaymentOrder({
                id: o.id,
                order_number: o.order_number,
                status: o.status,
                total: o.total,
                customer_name: o.customers?.full_name ?? null,
              });
            }
          }}
          onOpenInvoice={() => setInvoiceOrderId(detailOrderId)}
        />
      )}

      {activePaymentOrder && (
        <OrderPaymentsModal
          order={activePaymentOrder}
          onClose={() => setActivePaymentOrder(null)}
          onUpdated={load}
        />
      )}

      {invoiceOrderId && (
        <OrderInvoiceModal
          orderId={invoiceOrderId}
          onClose={() => setInvoiceOrderId(null)}
        />
      )}

      {confirmAction && (
        <div
          className="modal-backdrop"
          onClick={() => !transitioning && setConfirmAction(null)}
        >
          <div
            className="card modal"
            style={{ width: "min(440px, 100%)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ margin: "0 0 8px", fontSize: 18, color: "#fff" }}>
              {confirmAction.label} — {confirmAction.orderNumber}?
            </h2>
            <p className="hint" style={{ margin: "0 0 18px", fontSize: 13.5 }}>
              {confirmAction.description}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="secondary"
                disabled={transitioning}
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary"
                disabled={transitioning}
                onClick={() => executeTransition(confirmAction)}
              >
                {transitioning ? "Updating..." : `Yes, ${confirmAction.label}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
