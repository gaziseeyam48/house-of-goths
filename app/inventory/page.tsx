"use client";

import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { Pagination } from "@/components/pagination";
import { supabase } from "@/lib/supabase";

type Product = {
  id: string;
  sku: string;
  name: string;
  physical_stock: number;
  reserved_stock: number;
  low_stock_threshold: number;
};

type Movement = {
  id: string;
  type: string;
  physical_delta: number;
  reserved_delta: number;
  note: string | null;
  created_at: string;
  products: { name: string; sku: string } | null;
};

const PAGE_SIZE = 15;

export default function Inventory() {
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setErr("");
      const [pRes, mRes] = await Promise.all([
        supabase
          .from("products")
          .select(
            "id,sku,name,physical_stock,reserved_stock,low_stock_threshold",
          )
          .is("archived_at", null)
          .order("name", { ascending: true }),
        supabase
          .from("stock_movements")
          .select(
            "id,type,physical_delta,reserved_delta,note,created_at,products(name,sku)",
          )
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (pRes.error) setErr(pRes.error.message);
      setProducts(pRes.data ?? []);
      setMovements((mRes.data ?? []) as unknown as Movement[]);
      setLoading(false);
    }
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((x) => {
      const available = x.physical_stock - x.reserved_stock;
      if (statusFilter === "out" && available > 0) return false;
      if (
        statusFilter === "low" &&
        (available <= 0 || available > x.low_stock_threshold)
      )
        return false;
      if (statusFilter === "healthy" && available <= x.low_stock_threshold)
        return false;
      if (
        q &&
        !x.name.toLowerCase().includes(q) &&
        !x.sku.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [products, search, statusFilter]);

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Inventory</h1>
          <p>
            Physical, reserved and available stock are maintained independently.
          </p>
        </div>
      </div>

      {err && (
        <p className="error" style={{ marginBottom: 12 }}>
          {err}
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
          placeholder="Search product or SKU..."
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
          <option value="all">All stock levels</option>
          <option value="healthy">Healthy</option>
          <option value="low">Low stock</option>
          <option value="out">Out of stock</option>
        </select>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        {loading ? (
          <p className="hint">Loading inventory...</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Physical</th>
                  <th>Reserved</th>
                  <th>Available</th>
                  <th>Threshold</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((x) => {
                  const available = x.physical_stock - x.reserved_stock;
                  return (
                    <tr key={x.id}>
                      <td>
                        {x.name}
                        <br />
                        <small>{x.sku}</small>
                      </td>
                      <td>{x.physical_stock}</td>
                      <td>{x.reserved_stock}</td>
                      <td>{available}</td>
                      <td>{x.low_stock_threshold}</td>
                      <td>
                        <span
                          className={
                            "badge " +
                            (available <= 0
                              ? "bad"
                              : available <= x.low_stock_threshold
                                ? "warn"
                                : "good")
                          }
                        >
                          {available <= 0
                            ? "Out of stock"
                            : available <= x.low_stock_threshold
                              ? "Low stock"
                              : "Healthy"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filtered.length && (
              <p className="empty">No matching inventory records.</p>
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

      <div className="card">
        <h2 className="section-title">Recent stock movements</h2>
        {movements.length ? (
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Product</th>
                <th>Type</th>
                <th>Physical</th>
                <th>Reserved</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <td>{new Date(m.created_at).toLocaleString()}</td>
                  <td>{m.products?.name ?? "—"}</td>
                  <td>
                    <span className="badge">{m.type.replaceAll("_", " ")}</span>
                  </td>
                  <td>
                    {m.physical_delta > 0
                      ? `+${m.physical_delta}`
                      : m.physical_delta}
                  </td>
                  <td>
                    {m.reserved_delta > 0
                      ? `+${m.reserved_delta}`
                      : m.reserved_delta}
                  </td>
                  <td>{m.note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">No stock movements recorded yet.</p>
        )}
      </div>
    </Shell>
  );
}
