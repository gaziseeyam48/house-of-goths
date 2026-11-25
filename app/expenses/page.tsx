"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar } from "lucide-react";
import { Shell } from "@/components/shell";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";
import { expenseSchema } from "@/lib/validation";

type Expense = {
  id: string;
  title: string;
  category: string;
  amount: number;
  expense_date: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  profiles?: { full_name: string } | null;
};

export default function ExpensesPage() {
  const [items, setItems] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Form
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Packaging");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(() =>
    new Date().toLocaleDateString("en-CA"),
  );
  const [notes, setNotes] = useState("");

  async function load() {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase
      .from("expenses")
      .select(
        "id,title,category,amount,expense_date,notes,created_by,created_at,profiles(full_name)",
      )
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      setErr(error.message);
    } else {
      setItems((data ?? []) as unknown as Expense[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function resetForm() {
    setEditing(null);
    setTitle("");
    setCategory("Packaging");
    setAmount("");
    setExpenseDate(new Date().toLocaleDateString("en-CA"));
    setNotes("");
  }

  function startEdit(row: Expense) {
    setEditing(row);
    setTitle(row.title);
    setCategory(row.category);
    setAmount(String(row.amount));
    setExpenseDate(row.expense_date);
    setNotes(row.notes ?? "");
    setOpen(true);
    setErr("");
    setMsg("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");

    const parsed = expenseSchema.safeParse({
      title,
      category,
      amount,
      expense_date: expenseDate,
      notes: notes || null,
    });

    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? "Invalid expense data.");
      return;
    }

    if (editing) {
      const { error } = await supabase
        .from("expenses")
        .update(parsed.data)
        .eq("id", editing.id);
      if (error) {
        setErr(error.message);
        return;
      }
      setMsg("Expense updated.");
    } else {
      const { data: userData } = await supabase.auth.getUser();
      const { error } = await supabase.from("expenses").insert({
        ...parsed.data,
        created_by: userData.user?.id ?? null,
      });
      if (error) {
        setErr(error.message);
        return;
      }
      setMsg("Expense recorded.");
    }

    resetForm();
    setOpen(false);
    load();
  }

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.category))).sort(),
    [items],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((x) => {
      if (catFilter !== "all" && x.category !== catFilter) return false;
      if (fromDate && x.expense_date < fromDate) return false;
      if (toDate && x.expense_date > toDate) return false;
      if (
        q &&
        !x.title.toLowerCase().includes(q) &&
        !x.category.toLowerCase().includes(q) &&
        !(x.notes ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, catFilter, fromDate, toDate, search]);

  const totalFiltered = filtered.reduce((s, x) => s + Number(x.amount), 0);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Expenses</h1>
          <p>Track operating expenses (owner-managed).</p>
        </div>
        <button
          className="primary"
          onClick={() => {
            if (open && !editing) {
              setOpen(false);
            } else {
              resetForm();
              setOpen(true);
            }
          }}
        >
          {open && !editing ? "Close form" : "Add expense"}
        </button>
      </div>

      {open && (
        <form
          onSubmit={save}
          className="card form"
          style={{ marginBottom: 16, maxWidth: 640 }}
        >
          <div className="form-row">
            <div className="field">
              <label>Expense title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Category</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Packaging, Marketing, Delivery, Rent..."
                required
              />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Amount</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Date</label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="field">
            <label>Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="primary" type="submit">
              {editing ? "Update expense" : "Save expense"}
            </button>
            {editing && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  resetForm();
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
          placeholder="Search title, category, notes..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: "1 1 200px" }}
        />
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <div className="date-range">
          <Calendar size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <span className="hint" style={{ margin: 0 }}>–</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>
        <div style={{ marginLeft: "auto", fontWeight: 700 }}>
          Total: {money(totalFiltered)}
        </div>
      </div>

      <div className="card">
        {loading ? (
          <p className="hint">Loading expenses...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Title</th>
                <th>Category</th>
                <th>Amount</th>
                <th>Created by</th>
                <th>Notes</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((x) => (
                <tr key={x.id}>
                  <td>{x.expense_date}</td>
                  <td>{x.title}</td>
                  <td>
                    <span className="badge">{x.category}</span>
                  </td>
                  <td>{money(x.amount)}</td>
                  <td>{x.profiles?.full_name ?? "—"}</td>
                  <td>{x.notes || "—"}</td>
                  <td>
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => startEdit(x)}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && !filtered.length && (
          <p className="empty">No expenses recorded for the selected filters.</p>
        )}
      </div>
    </Shell>
  );
}

