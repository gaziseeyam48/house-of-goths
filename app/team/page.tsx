"use client";

import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { supabase } from "@/lib/supabase";

type Profile = {
  id: string;
  full_name: string;
  role: "owner" | "manager";
  is_active: boolean;
  created_at: string;
};

export default function TeamPage() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  // Create manager form
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    setLoading(true);
    setErr("");
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id ?? null;
    setCurrentUserId(uid);

    const { data, error } = await supabase
      .from("profiles")
      .select("id,full_name,role,is_active,created_at")
      .order("created_at", { ascending: true });

    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }

    const list = (data ?? []) as Profile[];
    setProfiles(list);
    const me = list.find((p) => p.id === uid);
    setIsOwner(me?.role === "owner");
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function createManager(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    setSubmitting(true);

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;

    const res = await fetch("/api/team", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token ?? ""}`,
      },
      body: JSON.stringify({
        full_name: fullName,
        email,
        password,
      }),
    });

    const body = await res.json().catch(() => ({}));
    setSubmitting(false);

    if (!res.ok) {
      setErr(body.error ?? "Failed to create manager.");
      return;
    }

    setFullName("");
    setEmail("");
    setPassword("");
    setOpen(false);
    setMsg("Manager account created.");
    load();
  }

  async function saveName(id: string) {
    setErr("");
    setMsg("");
    const trimmed = editingName.trim();
    if (trimmed.length < 2) {
      setErr("Name must be at least 2 characters.");
      return;
    }
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: trimmed })
      .eq("id", id);

    if (error) {
      setErr(error.message);
      return;
    }
    setEditingId(null);
    setMsg("Staff member updated.");
    load();
  }

  async function toggleActive(p: Profile) {
    if (p.id === currentUserId) {
      setErr("You cannot deactivate your own owner account.");
      return;
    }
    setErr("");
    setMsg("");
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: !p.is_active })
      .eq("id", p.id);

    if (error) {
      setErr(error.message);
      return;
    }
    setMsg(
      p.is_active ? "Account deactivated." : "Account activated.",
    );
    load();
  }

  return (
    <Shell>
      <div className="head">
        <div>
          <h1>Team Management</h1>
          <p>Owner-only management of staff accounts and access.</p>
        </div>
        {isOwner && (
          <button className="primary" onClick={() => setOpen(!open)}>
            {open ? "Close form" : "Add manager"}
          </button>
        )}
      </div>

      {!loading && !isOwner && (
        <div className="card">
          <p className="error" style={{ margin: 0 }}>
            Owner access is required to manage team members.
          </p>
        </div>
      )}

      {isOwner && open && (
        <form
          onSubmit={createManager}
          className="card form"
          style={{ marginBottom: 16 }}
        >
          <div className="field">
            <label>Full name</label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div className="form-row">
            <div className="field">
              <label>Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Temporary password (min 8 chars)</label>
              <input
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>
          <button className="primary" type="submit" disabled={submitting}>
            {submitting ? "Creating..." : "Create manager account"}
          </button>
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

      {isOwner && (
        <div className="card">
          {loading ? (
            <p className="hint">Loading team...</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Joined</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {editingId === p.id ? (
                        <input
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                        />
                      ) : (
                        p.full_name
                      )}
                    </td>
                    <td>
                      <span className="badge">{p.role}</span>
                    </td>
                    <td>
                      <span
                        className={p.is_active ? "badge good" : "badge bad"}
                      >
                        {p.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>{new Date(p.created_at).toLocaleDateString()}</td>
                    <td style={{ display: "flex", gap: 6 }}>
                      {editingId === p.id ? (
                        <>
                          <button
                            className="primary"
                            type="button"
                            onClick={() => saveName(p.id)}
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
                              setEditingId(p.id);
                              setEditingName(p.full_name);
                            }}
                          >
                            Edit
                          </button>
                          {p.id !== currentUserId && (
                            <button
                              className="secondary"
                              type="button"
                              onClick={() => toggleActive(p)}
                            >
                              {p.is_active ? "Deactivate" : "Activate"}
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Shell>
  );
}

