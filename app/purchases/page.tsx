"use client";

import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { Pagination } from "@/components/pagination";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";

type Product = {
  id: string;
  name: string;
  sku: string;
  purchase_price: number;
};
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

  // Form state
  const [selectedProductId, setSelectedProductId] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [quantity, setQuantity] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() =>
    new Date().toLocaleDateString("en-CA"),
  );
  const [supplier, setSupplier] = useState("");

  async function load() {
    setLoading(true);
    setErr("");
    const [p, x] = await Promise.all([
      supabase
        .from("products")
        .select("id,name,sku,purchase_price")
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

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId],
  );

  const parsedCost = unitCost === "" ? NaN : Number(unitCost);
  const costChanged =
    selectedProduct !== null &&
    !Number.isNaN(parsedCost) &&
    parsedCost >= 0 &&
    parsedCost !== Number(selectedProduct.purchase_price);

  function handleProductChange(id: string) {
    setSelectedProductId(id);
    const prod = products.find((p) => p.id === id);
    setUnitCost(prod ? String(prod.purchase_price) : "");
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const qty = Number(quantity);
    const cost = Number(unitCost);
    if (!selectedProductId || qty < 1 || unitCost === "" || Number.isNaN(cost) || cost < 0) {
      setErr("Choose a product and enter a valid quantity and cost.");
      return;
    }
    const { error } = await supabase.rpc("create_stock_purchase", {
      p_supplier: supplier.trim() || null,
      p_date: purchaseDate,
      p_notes: null,
      p_items: [{ product_id: selectedProductId, quantity: qty, unit_cost: cost }],
    });
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg("Stock purchase recorded and inventory updated.");
    setOpen(false);
    setSelectedProductId("");
    setUnitCost("");
    setQuantity("");
    setSupplier("");
    setPurchaseDate(new Date().toLocaleDateString("en-CA"));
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
              <select
                name="product"
                value={selectedProductId}
                onChange={(e) => handleProductChange(e.target.value)}
                required
              >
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
              <input
                name="quantity"
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Unit purchase cost</label>
              <input
                name="cost"
                type="number"
                min="0"
                step=".01"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                required
              />
              {costChanged && selectedProduct && (
                <p
                  className="hint"
                  style={{
                    margin: "4px 0 0",
                    color: "var(--warn)",
                    fontSize: 12,
                  }}
                >
                  This will change <strong>{selectedProduct.name}</strong>&apos;s
                  purchase price from{" "}
                  <strong>{money(selectedProduct.purchase_price)}</strong> to{" "}
                  <strong>{money(parsedCost)}</strong>.
                </p>
              )}
            </div>
            <div className="field">
              <label>Purchase date</label>
              <input
                name="date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="field">
            <label>Supplier</label>
            <input
              name="supplier"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
            />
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
