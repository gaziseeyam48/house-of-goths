"use client";

import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { supabase } from "@/lib/supabase";

type Settings = {
  business_name: string;
  currency: string;
  default_delivery_charge: number;
  default_low_stock_threshold: number;
  contact_details: string | null;
  logo_url: string | null;
  order_prefix?: string | null;
};

export default function SettingsPage() {
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const [businessName, setBusinessName] = useState("House of Goths");
  const [currency, setCurrency] = useState("BDT");
  const [defaultDelivery, setDefaultDelivery] = useState("0");
  const [defaultThreshold, setDefaultThreshold] = useState("2");
  const [orderPrefix, setOrderPrefix] = useState("HOG-O");
  const [contactDetails, setContactDetails] = useState("");
  const [logoUrl, setLogoUrl] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;

      const [profRes, setRes] = await Promise.all([
        uid
          ? supabase
              .from("profiles")
              .select("role")
              .eq("id", uid)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        supabase
          .from("business_settings")
          .select("*")
          .eq("id", true)
          .maybeSingle(),
      ]);

      setIsOwner(profRes.data?.role === "owner");
      const s = setRes.data as Settings | null;
      if (s) {
        setBusinessName(s.business_name ?? "House of Goths");
        setCurrency(s.currency ?? "BDT");
        setDefaultDelivery(String(s.default_delivery_charge ?? 0));
        setDefaultThreshold(String(s.default_low_stock_threshold ?? 2));
        setOrderPrefix(s.order_prefix ?? "HOG-O");
        setContactDetails(s.contact_details ?? "");
        setLogoUrl(s.logo_url ?? "");
      }
      setLoading(false);
    }
    load();
  }, []);

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErr("");
    const ext = file.name.split(".").pop()?.toLowerCase() || "png";
    const path = `logos/logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("product-images")
      .upload(path, file, { upsert: true });

    if (error) {
      setErr(`Logo upload failed: ${error.message}`);
      setUploading(false);
      return;
    }

    const { data: pub } = supabase.storage
      .from("product-images")
      .getPublicUrl(path);
    setLogoUrl(pub.publicUrl);
    setUploading(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner) return;
    setSaving(true);
    setErr("");
    setMsg("");

    const { error } = await supabase.from("business_settings").upsert({
      id: true,
      business_name: businessName.trim() || "House of Goths",
      currency: currency.trim() || "BDT",
      default_delivery_charge: Number(defaultDelivery || 0),
      default_low_stock_threshold: Number(defaultThreshold || 2),
      order_prefix: orderPrefix.trim() || "HOG-O",
      contact_details: contactDetails.trim() || null,
      logo_url: logoUrl.trim() || null,
    });

    setSaving(false);
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg("Business settings saved.");
  }

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Business Settings</h1>
          <p>
            Configure branding, currency, default charges, and invoice details.
          </p>
        </div>
      </div>

      {!loading && !isOwner && (
        <p className="hint" style={{ marginBottom: 14 }}>
          Read-only view: only the business owner can modify settings.
        </p>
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

      <div className="card" style={{ maxWidth: 680 }}>
        {loading ? (
          <p className="hint">Loading settings...</p>
        ) : (
          <form onSubmit={save} className="form" style={{ maxWidth: "100%" }}>
            <div className="form-row">
              <div className="field">
                <label>Business name</label>
                <input
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  disabled={!isOwner}
                  required
                />
              </div>
              <div className="field">
                <label>Currency</label>
                <input
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  disabled={!isOwner}
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Default delivery charge</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={defaultDelivery}
                  onChange={(e) => setDefaultDelivery(e.target.value)}
                  disabled={!isOwner}
                />
              </div>
              <div className="field">
                <label>Default low-stock threshold</label>
                <input
                  type="number"
                  min="0"
                  value={defaultThreshold}
                  onChange={(e) => setDefaultThreshold(e.target.value)}
                  disabled={!isOwner}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Order ID prefix</label>
                <input
                  value={orderPrefix}
                  onChange={(e) => setOrderPrefix(e.target.value)}
                  disabled={!isOwner}
                />
              </div>
              <div className="field">
                <label>Business logo</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  disabled={!isOwner || uploading}
                />
              </div>
            </div>

            {logoUrl && (
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <img
                  src={logoUrl}
                  alt="Business logo"
                  style={{ maxHeight: 48, borderRadius: 6 }}
                />
                {isOwner && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setLogoUrl("")}
                  >
                    Remove logo
                  </button>
                )}
              </div>
            )}

            <div className="field">
              <label>Contact details (shown on invoices)</label>
              <textarea
                value={contactDetails}
                onChange={(e) => setContactDetails(e.target.value)}
                disabled={!isOwner}
                placeholder="Phone, address, Instagram/Facebook page..."
              />
            </div>

            {isOwner && (
              <button
                className="primary"
                type="submit"
                disabled={saving || uploading}
              >
                {saving ? "Saving..." : "Save settings"}
              </button>
            )}
          </form>
        )}
      </div>
    </Shell>
  );
}

