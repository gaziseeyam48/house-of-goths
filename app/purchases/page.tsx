"use client";

import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { Pagination } from "@/components/pagination";
import { supabase } from "@/lib/supabase";

type Product = { id: string; name: string; sku: string };
type Purchase = {
  id: string;
  purchase_number: string;
  supplier_name: string | null;
  purchase_date: string;
};

const PAGE_SIZE = 15;

export default function Purchases() {
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  async function load() {
    setLoading(true);
    setErr("");
    const [p, x] = await Promise.all([
      supabase
        .from("products")
        .select("id,name,sku")
        .is("archived_at", null)
        .order("name", { ascending: true }),
      supabase
        .from("stock_purchases")
        .select("id,purchase_number,supplier_name,purchase_date")
        .order("created_at", { ascending: false }),
    ]);
    if (x.error) setErr(x.error.message);
    setProducts(p.data ?? []);
    setItems(x.data ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const f = new FormData(e.currentTarget);
    const product = String(f.get("product"));
    const quantity = Number(f.get("quantity"));
    const cost = Number(f.get("cost"));
    if (!product || quantity < 1 || cost < 0) {
      setErr("Choose a product and enter a valid quantity and cost.");
      return;
    }
    const { error } = await supabase.rpc("create_stock_purchase", {
      p_supplier: f.get("supplier") || null,
      p_date: f.get("date"),
      p_notes: null,
      p_items: [{ product_id: product, quantity, unit_cost: cost }],
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg("Stock purchase recorded and inventory updated.");
    setOpen(false);
    load();
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (x) =>
        !q ||
        x.purchase_number.toLowerCase().includes(q) ||
        (x.supplier_name ?? "").toLowerCase().includes(q),
    );
  }, [items, search]);

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Stock purchases</h1>
          <p>Every received item creates an auditable movement.</p>
        </div>
        <button className="primary" onClick={() => setOpen(!open)}>
          {open ? "Close form" : "Record purchase"}
        </button>
      </div>

      {open && (
        <form className="card form" onSubmit={save} style={{ marginBottom: 16 }}>
          <div className="form-row">
            <div className="field">
              <label>Product</label>
              <select name="product" required>
                <option value="">Select product</option>
                {products.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name} · {p.sku}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Quantity</label>
              <input name="quantity" type="number" min="1" required />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Unit purchase cost</label>
              <input name="cost" type="number" min="0" step=".01" required />
            </div>
            <div className="field">
              <label>Purchase date</label>
              <input
                name="date"
                type="date"
                defaultValue={new Date().toLocaleDateString("en-CA")}
                required
              />
            </div>
          </div>
          <div className="field">
            <label>Supplier</label>
            <input name="supplier" />
          </div>
          <button className="primary">Record stock purchase</button>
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

      <div className="card" style={{ marginBottom: 16 }}>
        <input
          type="search"
          placeholder="Search purchase number or supplier..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          style={{ width: "100%" }}
        />
      </div>

      <div className="card">
        {loading ? (
          <p className="hint">Loading purchases...</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Purchase</th>
                  <th>Supplier</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((x) => (
                  <tr key={x.id}>
                    <td>{x.purchase_number}</td>
                    <td>{x.supplier_name || "—"}</td>
                    <td>{x.purchase_date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && (
              <p className="empty">No purchases have been recorded.</p>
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
    </Shell>
  );
}
