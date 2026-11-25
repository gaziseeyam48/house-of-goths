"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Clock,
  Gem,
  Lock,
  PackageCheck,
  Plus,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import { Shell } from "@/components/shell";
import { Metric } from "@/components/metric";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";
import {
  paymentStatusBadgeClass,
  paymentStatusLabel,
  summarizePayments,
} from "@/lib/payments";

type OrderMetricRow = {
  id: string;
  status: string;
  total: number;
  order_date: string;
};

type RecentOrder = {
  id: string;
  order_number: string;
  status: string;
  total: number;
  order_date: string;
  customers: { full_name: string } | null;
  payments: { amount: number; kind?: string | null }[];
};

const PENDING_STATUSES = new Set([
  "new",
  "confirmed",
  "processing",
  "shipped",
  "awaiting_stock",
  "partially_available",
  "ready_for_fulfillment",
]);

export default function Dashboard() {
  const [data, setData] = useState({
    products: 0,
    physical: 0,
    reserved: 0,
    today: 0,
    pending: 0,
    delivered: 0,
    sales: 0,
    low: 0,
  });
  const [orders, setOrders] = useState<RecentOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      const today = new Date().toLocaleDateString("en-CA");

      const [productsRes, allOrdersRes, recentOrdersRes] = await Promise.all([
        supabase
          .from("products")
          .select("physical_stock,reserved_stock,low_stock_threshold")
          .is("archived_at", null),
        supabase.from("orders").select("id,status,total,order_date"),
        supabase
          .from("orders")
          .select(
            "id,order_number,status,total,order_date,customers(full_name),payments(amount,kind)",
          )
          .order("created_at", { ascending: false })
          .limit(6),
      ]);

      if (productsRes.error || allOrdersRes.error || recentOrdersRes.error) {
        setError(
          productsRes.error?.message ||
            allOrdersRes.error?.message ||
            recentOrdersRes.error?.message ||
            "Failed to load dashboard.",
        );
        setLoading(false);
        return;
      }

      const products = productsRes.data ?? [];
      const allOrders = (allOrdersRes.data ?? []) as OrderMetricRow[];
      const recent = (recentOrdersRes.data ?? []) as unknown as RecentOrder[];

      setOrders(recent);
      setData({
        products: products.length,
        physical: products.reduce((a, x) => a + x.physical_stock, 0),
        reserved: products.reduce((a, x) => a + x.reserved_stock, 0),
        today: allOrders.filter((x) => x.order_date === today).length,
        pending: allOrders.filter((x) => PENDING_STATUSES.has(x.status)).length,
        delivered: allOrders.filter((x) => x.status === "delivered").length,
        sales: allOrders
          .filter((x) => x.status === "delivered")
          .reduce((a, x) => a + Number(x.total), 0),
        low: products.filter(
          (x) => x.physical_stock - x.reserved_stock <= x.low_stock_threshold,
        ).length,
      });
      setLoading(false);
    }

    load();
  }, []);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Overview</h1>
          <p>Your jewellery business at a glance.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/orders" className="primary">
            <Plus size={15} />
            <span>New order</span>
          </Link>
          <Link href="/products" className="secondary">
            <Gem size={15} />
            <span>Products</span>
          </Link>
          <Link href="/purchases" className="secondary">
            <Boxes size={15} />
            <span>Stock purchase</span>
          </Link>
        </div>
      </div>

      {error && (
        <p className="error" style={{ marginBottom: 16 }}>
          {error}
        </p>
      )}

      <section className="grid">
        <Metric
          label="Total products"
          value={data.products}
          icon={<Gem size={15} />}
        />
        <Metric
          label="Physical stock"
          value={data.physical}
          icon={<Boxes size={15} />}
        />
        <Metric
          label="Reserved stock"
          value={data.reserved}
          icon={<Lock size={15} />}
        />
        <Metric
          label="Available stock"
          value={data.physical - data.reserved}
          icon={<PackageCheck size={15} />}
        />
        <Metric
          label="Today's orders"
          value={data.today}
          icon={<ShoppingBag size={15} />}
        />
        <Metric
          label="Pending orders"
          value={data.pending}
          icon={<Clock size={15} />}
        />
        <Metric
          label="Delivered orders"
          value={data.delivered}
          icon={<CheckCircle2 size={15} />}
        />
        <Metric
          label="Delivered sales"
          value={money(data.sales)}
          icon={<TrendingUp size={15} />}
        />
      </section>

      <section className="columns">
        <div className="card">
          <div className="topline">
            <h2 className="section-title" style={{ margin: 0 }}>
              Recent orders
            </h2>
            <Link href="/orders" className="secondary btn-sm">
              View all
            </Link>
          </div>
          {loading ? (
            <p className="hint">Loading recent orders...</p>
          ) : orders.length ? (
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const pay = summarizePayments(o.total, o.payments ?? []);
                  return (
                    <tr key={o.id}>
                      <td>{o.order_number}</td>
                      <td>{o.customers?.full_name ?? "—"}</td>
                      <td>
                        <span className="badge">
                          {o.status.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        <span className={paymentStatusBadgeClass(pay.status)}>
                          {paymentStatusLabel(pay.status)}
                        </span>
                      </td>
                      <td>{money(o.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="empty">
              No orders yet. Create your first order to begin.
            </p>
          )}
        </div>
        <div className="card metric-card">
          <div className="metric-top">
            <h2 className="section-title" style={{ margin: 0 }}>
              Stock attention
            </h2>
            <div className="metric-icon">
              <AlertTriangle size={15} />
            </div>
          </div>
          <div>
            <div className="value">{data.low}</div>
            <p className="hint">
              products at or below their low-stock threshold
            </p>
          </div>
          <div>
            <Link href="/inventory" className="secondary btn-sm">
              Inspect inventory
            </Link>
          </div>
        </div>
      </section>
    </Shell>
  );
}
