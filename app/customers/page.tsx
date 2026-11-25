"use client";

import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { Pagination } from "@/components/pagination";
import { supabase } from "@/lib/supabase";
import { customerSchema } from "@/lib/validation";

type Category = {
  id: string;
  name: string;
};

type Customer = {
  id: string;
  full_name: string;
  phone: string;
  address: string | null;
  category_id: string | null;
  notes: string | null;
  created_at: string;
  customer_categories?: { name: string } | null;
};

const PAGE_SIZE = 15;

export default function Customers() {
  const [items, setItems] = useState<Customer[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [categoryId, setCategoryId] = useState("");

  async function load() {
    setLoading(true);
    const [cRes, catRes] = await Promise.all([
      supabase
        .from("customers")
        .select("*,customer_categories(name)")
        .order("created_at", { ascending: false }),
      supabase
        .from("customer_categories")
        .select("id,name")
        .is("archived_at", null)
        .order("name", { ascending: true }),
    ]);
    if (cRes.error) setErr(cRes.error.message);
    setItems((cRes.data ?? []) as unknown as Customer[]);
    setCategories(catRes.data ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function startCreate() {
    setEditing(null);
    setFullName("");
    setPhone("");
    setAddress("");
    setCategoryId("");
    setOpen(!open);
  }

  function startEdit(c: Customer) {
    setEditing(c);
    setFullName(c.full_name);
    setPhone(c.phone);
    setAddress(c.address ?? "");
    setCategoryId(c.category_id ?? "");
    setOpen(true);
    setErr("");
    setMsg("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const parsed = customerSchema.safeParse({
      full_name: fullName,
      phone,
      address: address || null,
      category_id: categoryId || null,
    });
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? "Invalid customer data.");
      return;
    }

    if (editing) {
      const { error } = await supabase
        .from("customers")
        .update({
          ...parsed.data,
          updated_at: new Date().toISOString(),
        })
        .eq("id", editing.id);
      if (error) {
        setErr(error.message);
        return;
      }
      setMsg("Customer updated.");
    } else {
      const { error } = await supabase.from("customers").insert(parsed.data);
      if (error) {
        setErr(error.message);
        return;
      }
      setMsg("Customer saved.");
    }

    setOpen(false);
    setEditing(null);
    load();
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((c) => {
      if (catFilter !== "all" && c.category_id !== catFilter) return false;
      if (
        q &&
        !c.full_name.toLowerCase().includes(q) &&
        !c.phone.toLowerCase().includes(q) &&
        !(c.address ?? "").toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [items, search, catFilter]);

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Customers</h1>
          <p>
            Keep contact details and delivery addresses ready for fast ordering.
          </p>
        </div>
        <button className="primary" onClick={startCreate}>
          {open && !editing ? "Close" : "Add customer"}
        </button>
      </div>

      {open && (
        <form className="card form" onSubmit={save} style={{ marginBottom: 16 }}>
          <div className="form-row">
            <div className="field">
              <label>Full name</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="field">
            <label>Category</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Uncategorized</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Delivery address</label>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="primary" type="submit">
              {editing ? "Update customer" : "Save customer"}
            </button>
            {editing && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setEditing(null);
                  setOpen(false);
                }}
              >
                Cancel
              </button>
            )}
          </div>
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
          placeholder="Search name, phone, or address..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          style={{ flex: "1 1 220px" }}
        />
        <select
          value={catFilter}
          onChange={(e) => {
            setCatFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="card">
        {loading ? (
          <p className="hint">Loading customers...</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Category</th>
                  <th>Address</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((c) => (
                  <tr key={c.id}>
                    <td>{c.full_name}</td>
                    <td>{c.phone}</td>
                    <td>{c.customer_categories?.name ?? "—"}</td>
                    <td>{c.address || "—"}</td>
                    <td>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => startEdit(c)}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <p className="empty">No customers found.</p>}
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
