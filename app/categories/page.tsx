"use client";

import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { supabase } from "@/lib/supabase";
import { categorySchema } from "@/lib/validation";

type CategoryRow = {
  id: string;
  name: string;
  archived_at: string | null;
  created_at: string;
};

type CategoryTable = "product_categories" | "customer_categories";

function CategoryPanel({
  title,
  subtitle,
  table,
}: {
  title: string;
  subtitle: string;
  table: CategoryTable;
}) {
  const [items, setItems] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from(table)
      .select("id,name,archived_at,created_at")
      .order("name", { ascending: true });
    if (error) {
      setErr(error.message);
    } else {
      setItems((data ?? []) as CategoryRow[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const parsed = categorySchema.safeParse({ name });
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? "Invalid category name.");
      return;
    }
    const { error } = await supabase
      .from(table)
      .insert({ name: parsed.data.name });
    if (error) {
      setErr(error.message);
      return;
    }
    setName("");
    setMsg("Category added.");
    load();
  }

  async function handleSaveEdit(id: string) {
    setErr("");
    setMsg("");
    const parsed = categorySchema.safeParse({ name: editingName });
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? "Invalid category name.");
      return;
    }
    const { error } = await supabase
      .from(table)
      .update({ name: parsed.data.name })
      .eq("id", id);
    if (error) {
      setErr(error.message);
      return;
    }
    setEditingId(null);
    setEditingName("");
    setMsg("Category updated.");
    load();
  }

  async function toggleArchive(row: CategoryRow) {
    setErr("");
    setMsg("");
    const archived_at = row.archived_at ? null : new Date().toISOString();
    const { error } = await supabase
      .from(table)
      .update({ archived_at })
      .eq("id", row.id);
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg(row.archived_at ? "Category restored." : "Category archived.");
    load();
  }

  const visible = items.filter((x) => (showArchived ? true : !x.archived_at));

  return (
    <div className="card">
      <div className="topline">
        <div>
          <h2 className="section-title" style={{ marginBottom: 4 }}>
            {title}
          </h2>
          <p className="hint" style={{ margin: 0 }}>
            {subtitle}
          </p>
        </div>
        <label className="hint" style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Show archived
        </label>
      </div>

      <form
        onSubmit={handleCreate}
        style={{ display: "flex", gap: 8, marginBottom: 14 }}
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New category name..."
          style={{ flex: 1 }}
          required
        />
        <button className="primary" type="submit">
          Add
        </button>
      </form>

      {err && (
        <p className="error" style={{ marginBottom: 10 }}>
          {err}
        </p>
      )}
      {msg && (
        <p className="success" style={{ marginBottom: 10 }}>
          {msg}
        </p>
      )}

      {loading ? (
        <p className="hint">Loading categories...</p>
      ) : visible.length ? (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((c) => (
              <tr key={c.id}>
                <td>
                  {editingId === c.id ? (
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                    />
                  ) : (
                    c.name
                  )}
                </td>
                <td>
                  <span className={c.archived_at ? "badge warn" : "badge good"}>
                    {c.archived_at ? "Archived" : "Active"}
                  </span>
                </td>
                <td style={{ display: "flex", gap: 6 }}>
                  {editingId === c.id ? (
                    <>
                      <button
                        className="primary"
                        type="button"
                        onClick={() => handleSaveEdit(c.id)}
                      >
                        Save
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => {
                          setEditingId(c.id);
                          setEditingName(c.name);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => toggleArchive(c)}
                      >
                        {c.archived_at ? "Restore" : "Archive"}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">No categories yet.</p>
      )}
    </div>
  );
}

export default function CategoriesPage() {
  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Categories</h1>
          <p>Manage product and customer categories dynamically.</p>
        </div>
      </div>

      <div className="columns" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <CategoryPanel
          title="Product categories"
          subtitle="Organize rings, necklaces, earrings, and collections."
          table="product_categories"
        />
        <CategoryPanel
          title="Customer categories"
          subtitle="Segment VIP, wholesale, and regular buyers."
          table="customer_categories"
        />
      </div>
    </Shell>
  );
}

