"use client";

import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { supabase } from "@/lib/supabase";
import { productSchema } from "@/lib/validation";
import { money } from "@/lib/money";

type Category = {
  id: string;
  name: string;
};

type Product = {
  id: string;
  sku: string;
  name: string;
  category_id: string | null;
  description: string | null;
  purchase_price: number;
  selling_price: number;
  physical_stock: number;
  reserved_stock: number;
  low_stock_threshold: number;
  image_url: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  product_categories?: { name: string } | null;
};

export default function Products() {
  const [items, setItems] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [openForm, setOpenForm] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [viewing, setViewing] = useState<Product | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockFilter, setStockFilter] = useState("all");
  const [showArchived, setShowArchived] = useState(false);

  // Form fields
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [threshold, setThreshold] = useState("2");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  async function load() {
    setLoading(true);
    const [pRes, cRes] = await Promise.all([
      supabase
        .from("products")
        .select(
          "id,sku,name,category_id,description,purchase_price,selling_price,physical_stock,reserved_stock,low_stock_threshold,image_url,archived_at,created_at,updated_at,product_categories(name)",
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("product_categories")
        .select("id,name")
        .is("archived_at", null)
        .order("name", { ascending: true }),
    ]);
    if (pRes.error) {
      setError(pRes.error.message);
    } else {
      setItems((pRes.data ?? []) as unknown as Product[]);
    }
    setCategories(cRes.data ?? []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  function resetForm() {
    setEditing(null);
    setName("");
    setCategoryId("");
    setPurchasePrice("");
    setSellingPrice("");
    setThreshold("2");
    setDescription("");
    setImageUrl("");
  }

  function startCreate() {
    if (openForm && !editing) {
      setOpenForm(false);
      return;
    }
    resetForm();
    setOpenForm(true);
  }

  function startEdit(p: Product) {
    setEditing(p);
    setName(p.name);
    setCategoryId(p.category_id ?? "");
    setPurchasePrice(String(p.purchase_price));
    setSellingPrice(String(p.selling_price));
    setThreshold(String(p.low_stock_threshold));
    setDescription(p.description ?? "");
    setImageUrl(p.image_url ?? "");
    setOpenForm(true);
    setError("");
    setMessage("");
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setUploading(true);
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("product-images")
      .upload(fileName, file, { upsert: true });

    if (uploadError) {
      setError(
        `Image upload failed: ${uploadError.message}. Ensure migration 004_storage_bucket.sql is applied.`,
      );
      setUploading(false);
      return;
    }

    const { data: pub } = supabase.storage
      .from("product-images")
      .getPublicUrl(fileName);
    setImageUrl(pub.publicUrl);
    setUploading(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");

    const parsed = productSchema.safeParse({
      name,
      category_id: categoryId || null,
      purchase_price: purchasePrice,
      selling_price: sellingPrice,
      low_stock_threshold: threshold,
      description: description || null,
      image_url: imageUrl || null,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid product data.");
      return;
    }

    if (editing) {
      const { error: updErr } = await supabase
        .from("products")
        .update({
          name: parsed.data.name,
          category_id: parsed.data.category_id,
          purchase_price: parsed.data.purchase_price,
          selling_price: parsed.data.selling_price,
          low_stock_threshold: parsed.data.low_stock_threshold,
          description: parsed.data.description,
          image_url: parsed.data.image_url,
          updated_at: new Date().toISOString(),
        })
        .eq("id", editing.id);

      if (updErr) {
        setError(updErr.message);
        return;
      }
      setMessage("Product updated. Historical order and purchase costs remain unchanged.");
    } else {
      const { error: insErr } = await supabase
        .from("products")
        .insert(parsed.data);

      if (insErr) {
        setError(insErr.message);
        return;
      }
      setMessage("Product saved.");
    }

    resetForm();
    setOpenForm(false);
    load();
  }

  async function toggleArchive(p: Product) {
    setError("");
    setMessage("");
    const archived_at = p.archived_at ? null : new Date().toISOString();
    const { error: archErr } = await supabase
      .from("products")
      .update({ archived_at, updated_at: new Date().toISOString() })
      .eq("id", p.id);
    if (archErr) {
      setError(archErr.message);
      return;
    }
    setMessage(p.archived_at ? "Product restored." : "Product archived.");
    load();
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) => {
      if (!showArchived && p.archived_at) return false;
      if (categoryFilter !== "all" && p.category_id !== categoryFilter)
        return false;
      const available = p.physical_stock - p.reserved_stock;
      if (stockFilter === "low" && available > p.low_stock_threshold)
        return false;
      if (stockFilter === "out" && available > 0) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.sku.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, showArchived, categoryFilter, stockFilter, search]);

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Products</h1>
          <p>Catalogue, pricing, images, and live stock availability.</p>
        </div>
        <button className="primary" onClick={startCreate}>
          {openForm && !editing ? "Close form" : "Add product"}
        </button>
      </div>

      {openForm && (
        <form
          className="card form"
          onSubmit={save}
          style={{ marginBottom: 16, maxWidth: 720 }}
        >
          <div className="topline" style={{ marginBottom: 6 }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              {editing ? `Edit ${editing.name}` : "New product"}
            </h2>
            {editing && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  resetForm();
                  setOpenForm(false);
                }}
              >
                Cancel
              </button>
            )}
          </div>

          <div className="form-row">
            <div className="field">
              <label>Product name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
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
          </div>

          <div className="form-row">
            <div className="field">
              <label>Purchase price</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Selling price</label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label>Low-stock threshold</label>
              <input
                type="number"
                min="0"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Product image</label>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                disabled={uploading}
              />
              {uploading && <span className="hint">Uploading image...</span>}
            </div>
          </div>

          {imageUrl && (
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <img
                src={imageUrl}
                alt="Product preview"
                style={{
                  width: 64,
                  height: 64,
                  objectFit: "cover",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                }}
              />
              <button
                type="button"
                className="secondary"
                onClick={() => setImageUrl("")}
              >
                Remove image
              </button>
            </div>
          )}

          <div className="field">
            <label>Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <button className="primary" type="submit" disabled={uploading}>
            {editing ? "Update product" : "Save product"}
          </button>
        </form>
      )}

      {error && (
        <p className="error" style={{ marginBottom: 12 }}>
          {error}
        </p>
      )}
      {message && (
        <p className="success" style={{ marginBottom: 12 }}>
          {message}
        </p>
      )}

      <div
        className="card"
        style={{
          marginBottom: 16,
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <input
          type="search"
          placeholder="Search by name or SKU..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: "1 1 220px" }}
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value)}
        >
          <option value="all">All stock levels</option>
          <option value="low">Low stock</option>
          <option value="out">Out of stock</option>
        </select>
        <label
          className="hint"
          style={{ display: "flex", gap: 6, alignItems: "center", margin: 0 }}
        >
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Show archived
        </label>
      </div>

      <div className="card">
        {loading ? (
          <p className="hint">Loading products...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Category</th>
                <th>Available</th>
                <th>Cost</th>
                <th>Price</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const avail = p.physical_stock - p.reserved_stock;
                const isLow = avail <= p.low_stock_threshold;
                return (
                  <tr key={p.id}>
                    <td style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          style={{
                            width: 36,
                            height: 36,
                            objectFit: "cover",
                            borderRadius: 6,
                            border: "1px solid var(--line)",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 6,
                            background: "#262629",
                            border: "1px solid var(--line)",
                          }}
                        />
                      )}
                      <div>
                        <div>{p.name}</div>
                        {p.archived_at && (
                          <span className="badge warn">Archived</span>
                        )}
                      </div>
                    </td>
                    <td>{p.sku}</td>
                    <td>{p.product_categories?.name ?? "—"}</td>
                    <td>
                      <span className={isLow ? "badge warn" : "badge good"}>
                        {avail} / {p.physical_stock}
                      </span>
                    </td>
                    <td>{money(p.purchase_price)}</td>
                    <td>{money(p.selling_price)}</td>
                    <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => setViewing(p)}
                      >
                        View
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => startEdit(p)}
                      >
                        Edit
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => toggleArchive(p)}
                      >
                        {p.archived_at ? "Restore" : "Archive"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {!loading && !filtered.length && (
          <p className="empty">No matching products found.</p>
        )}
      </div>

      {viewing && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal card" style={{ maxWidth: 620 }}>
            <div className="topline">
              <div>
                <h2 className="section-title" style={{ marginBottom: 4 }}>
                  {viewing.name}
                </h2>
                <p className="hint" style={{ margin: 0 }}>
                  SKU: {viewing.sku} ·{" "}
                  {viewing.product_categories?.name ?? "Uncategorized"}
                </p>
              </div>
              <button
                className="secondary"
                type="button"
                onClick={() => setViewing(null)}
              >
                Close
              </button>
            </div>

            {viewing.image_url && (
              <img
                src={viewing.image_url}
                alt={viewing.name}
                style={{
                  width: "100%",
                  maxHeight: 280,
                  objectFit: "contain",
                  borderRadius: 10,
                  marginBottom: 16,
                  background: "#121214",
                }}
              />
            )}

            <div className="grid" style={{ marginBottom: 16 }}>
              <div className="card">
                <div className="label">Purchase cost</div>
                <div className="value">{money(viewing.purchase_price)}</div>
              </div>
              <div className="card">
                <div className="label">Selling price</div>
                <div className="value">{money(viewing.selling_price)}</div>
              </div>
              <div className="card">
                <div className="label">Physical / Reserved</div>
                <div className="value">
                  {viewing.physical_stock} / {viewing.reserved_stock}
                </div>
              </div>
              <div className="card">
                <div className="label">Low-stock alert</div>
                <div className="value">{viewing.low_stock_threshold}</div>
              </div>
            </div>

            <div className="field">
              <label>Description</label>
              <p style={{ margin: 0, color: "var(--text)" }}>
                {viewing.description || "No description provided."}
              </p>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
