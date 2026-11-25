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

type Order = {
  id: string;
  order_number: string;
  status: string;
  total: number;
  expected_stock_date: string | null;
  customers: { full_name: string } | null;
  payments: { amount: number; kind?: string | null }[];
};

type Product = {
  id: string;
  name: string;
  selling_price: number;
  physical_stock: number;
  reserved_stock: number;
};

type Customer = {
  id: string;
  full_name: string;
  phone: string;
};

const PAGE_SIZE = 15;

export default function PreOrders() {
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
  const [activeOrder, setActiveOrder] = useState<PaymentOrderTarget | null>(
    null,
  );
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  async function load() {
    setLoading(true);
    const [o, p, c] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id,order_number,status,total,expected_stock_date,customers(full_name),payments(amount,kind)",
        )
        .eq("kind", "preorder")
        .order("created_at", { ascending: false }),
      supabase
        .from("products")
        .select("id,name,selling_price,physical_stock,reserved_stock")
        .is("archived_at", null),
      supabase.from("customers").select("id,full_name,phone"),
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
    const product = String(f.get("product"));
    const quantity = Number(f.get("quantity"));

    // Resolve customer
    let customer: string;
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
      customer = nc.id;
    } else {
      customer = existingCustId;
    }

    if (!product || !customer || quantity < 1) {
      setErr("Choose a customer, product, and valid quantity.");
      return;
    }
    const { error } = await supabase.rpc("create_order", {
      p_customer: customer,
      p_kind: "preorder",
      p_items: [{ product_id: product, quantity }],
      p_delivery: Number(f.get("delivery") || 0),
      p_method: f.get("payment_method") || null,
      p_address: null,
      p_expected: f.get("expected") || null,
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg("Pre-order created. Allocate stock when it becomes available.");
    setOpen(false);
    setNewCustMode(false);
    setNewName("");
    setNewPhone("");
    setNewAddress("");
    setExistingCustId("");
    load();
  }

  async function action(id: string, kind: "allocate" | "cancel") {
    if (
      kind === "cancel" &&
      !window.confirm("Cancel this pre-order and release any allocated stock?")
    ) {
      return;
    }
    setErr("");
    setMsg("");
    const { error } =
      kind === "allocate"
        ? await supabase.rpc("allocate_preorder", { p_order: id })
        : await supabase.rpc("transition_order", {
            p_order: id,
            p_next: "cancelled",
          });
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg(
      kind === "allocate"
        ? "Available stock allocated."
        : "Pre-order cancelled and stock released.",
    );
    load();
  }

  const active = orders.filter(
    (x) => !["delivered", "cancelled"].includes(x.status),
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (
        q &&
        !o.order_number.toLowerCase().includes(q) &&
        !(o.customers?.full_name ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, search, statusFilter]);

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Pre-orders</h1>
          <p>Orders awaiting stock or staged for fulfillment.</p>
        </div>
        <button className="primary" onClick={() => setOpen(!open)}>
          {open ? "Close form" : "Create pre-order"}
        </button>
      </div>

      {open && (
        <form
          className="card form"
          onSubmit={create}
          style={{ marginBottom: 16 }}
        >
          <div className="form-row">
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
                  />
                  <input
                    type="tel"
                    placeholder="Phone number *"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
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
                >
                  <option value="">Select customer</option>
                  {customers.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.full_name} · {x.phone}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="field">
              <label>Product</label>
              <select name="product" required>
                <option value="">Select product</option>
                {products.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} — available {x.physical_stock - x.reserved_stock}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Quantity</label>
              <input name="quantity" type="number" min="1" required />
            </div>
            <div className="field">
              <label>Expected stock date</label>
              <input name="expected" type="date" />
            </div>
          </div>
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
          <button className="primary">Save pre-order</button>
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

      <section className="grid">
        <div className="card">
          <div className="label">Active pre-orders</div>
          <div className="value">{active.length}</div>
        </div>
        <div className="card">
          <div className="label">Awaiting stock</div>
          <div className="value">
            {orders.filter((x) => x.status === "awaiting_stock").length}
          </div>
        </div>
        <div className="card">
          <div className="label">Partially available</div>
          <div className="value">
            {orders.filter((x) => x.status === "partially_available").length}
          </div>
        </div>
        <div className="card">
          <div className="label">Ready to fulfill</div>
          <div className="value">
            {orders.filter((x) => x.status === "ready_for_fulfillment").length}
          </div>
        </div>
      </section>

      <div
        className="card"
        style={{
          marginTop: 16,
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <input
          type="search"
          placeholder="Search pre-order # or customer..."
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
          <option value="awaiting_stock">Awaiting stock</option>
          <option value="partially_available">Partially available</option>
          <option value="ready_for_fulfillment">Ready for fulfillment</option>
          <option value="processing">Processing</option>
          <option value="shipped">Shipped</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        {loading ? (
          <p className="hint">Loading pre-orders...</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Pre-order</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Expected stock</th>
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
                        <span className="badge warn">
                          {o.status.replaceAll("_", " ")}
                        </span>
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
                      <td>{o.expected_stock_date ?? "—"}</td>
                      <td>{money(o.total)}</td>
                      <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {[
                          "awaiting_stock",
                          "partially_available",
                          "ready_for_fulfillment",
                        ].includes(o.status) && (
                          <>
                            <button
                              className="secondary"
                              onClick={() => action(o.id, "allocate")}
                            >
                              Allocate
                            </button>
                            <button
                              className="secondary"
                              onClick={() => action(o.id, "cancel")}
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        <button
                          className="secondary"
                          onClick={() => setDetailOrderId(o.id)}
                        >
                          Details / Edit
                        </button>
                        <button
                          className="secondary"
                          onClick={() =>
                            setActiveOrder({
                              id: o.id,
                              order_number: o.order_number,
                              status: o.status,
                              total: o.total,
                              customer_name: o.customers?.full_name ?? null,
                            })
                          }
                        >
                          Payments
                        </button>
                        <button
                          className="secondary"
                          onClick={() => setInvoiceOrderId(o.id)}
                        >
                          Invoice
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filtered.length && (
              <p className="empty">No matching pre-orders found.</p>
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
              setActiveOrder({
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

      {activeOrder && (
        <OrderPaymentsModal
          order={activeOrder}
          onClose={() => setActiveOrder(null)}
          onUpdated={load}
        />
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
