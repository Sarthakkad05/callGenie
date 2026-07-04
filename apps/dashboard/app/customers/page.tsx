"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Search, Plus, X, ChevronLeft, ChevronRight, UserCircle } from "lucide-react";
import { useCustomers } from "../../lib/hooks";
import { createCustomer } from "../../lib/api";
import { useQueryClient } from "@tanstack/react-query";

const SERVICE_OPTIONS = [
  "Initial Consultation",
  "Standard Appointment",
  "Premium Package",
  "Express Check-In",
  "Wellness Review",
  "Group Session",
];

const PAGE_SIZE = 20;

// ── Add Customer Modal ───────────────────────────────────────
function AddCustomerModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    preferredService: "",
    notes: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Name is required");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await createCustomer(form);
      await qc.invalidateQueries({ queryKey: ["customers"] });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md card !p-6 space-y-5 animate-slide-up">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text-primary">
            Add Customer
          </h2>
          <button onClick={onClose} className="btn-ghost !p-1.5">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Name *</label>
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Full name"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Email</label>
              <input
                className="input"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="email@example.com"
              />
            </div>
            <div>
              <label className="label">Phone</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+919876543210"
              />
            </div>
          </div>
          <div>
            <label className="label">Preferred Service</label>
            <select
              className="input"
              value={form.preferredService}
              onChange={(e) => setForm({ ...form, preferredService: e.target.value })}
            >
              <option value="">Select service…</option>
              {SERVICE_OPTIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea
              className="input resize-none"
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Any special requirements or notes…"
            />
          </div>

          {error && <p className="text-sm text-danger">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
            <button type="submit" disabled={loading} className="btn-primary flex-1">
              {loading ? "Saving…" : "Add Customer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────
export default function CustomersPage() {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [showModal, setShowModal] = useState(false);

  const offset = page * PAGE_SIZE;
  const { data, isLoading } = useCustomers(search, PAGE_SIZE, offset);

  const customers = data?.customers ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearch(searchInput);
    setPage(0);
  }

  return (
    <div className="space-y-5 animate-slide-up">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Customers</h1>
          <p className="text-sm text-text-muted mt-0.5">
            {total} customer{total !== 1 ? "s" : ""} in the database
          </p>
        </div>
        <button onClick={() => setShowModal(true)} className="btn-primary">
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="flex gap-2 max-w-sm">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
          <input
            className="input pl-9"
            placeholder="Name, phone, or email…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <button type="submit" className="btn-secondary">Search</button>
        {search && (
          <button
            type="button"
            onClick={() => { setSearch(""); setSearchInput(""); setPage(0); }}
            className="btn-ghost"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </form>

      {/* Table */}
      <div className="card !p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              {["Name", "Phone", "Email", "Preferred Service", "Last Visit", "Notes"].map((h) => (
                <th
                  key={h}
                  className="px-4 py-3 text-left text-[11px] font-semibold text-text-muted uppercase tracking-wide"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-text-muted">
                  Loading…
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-text-muted">
                  No customers found
                </td>
              </tr>
            ) : (
              customers.map((c) => (
                <tr key={c.id} className="hover:bg-surface-2 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-primary-muted border border-primary-border flex items-center justify-center flex-shrink-0">
                        <UserCircle className="w-4 h-4 text-primary" />
                      </div>
                      <span className="text-sm font-medium text-text-primary">{c.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-text-secondary">
                    {c.phone ?? <span className="text-text-muted">—</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-text-secondary">
                    {c.email ?? <span className="text-text-muted">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    {c.preferred_service ? (
                      <span className="badge badge-primary text-[10px]">
                        {c.preferred_service}
                      </span>
                    ) : (
                      <span className="text-text-muted text-xs">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-text-secondary whitespace-nowrap">
                    {c.last_visit
                      ? format(new Date(c.last_visit), "MMM d, yyyy")
                      : <span className="text-text-muted">—</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-text-secondary max-w-[200px] truncate">
                    {c.notes ?? <span className="text-text-muted">—</span>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-text-muted">
            {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total} customers
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="btn-secondary !px-2 !py-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="btn-secondary !px-2 !py-1 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Modal */}
      {showModal && <AddCustomerModal onClose={() => setShowModal(false)} />}
    </div>
  );
}
