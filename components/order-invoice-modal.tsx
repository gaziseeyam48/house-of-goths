"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { money } from "@/lib/money";
import {
  paymentStatusBadgeClass,
  paymentStatusLabel,
  summarizePayments,
} from "@/lib/payments";

type InvoiceData = {
  order_number: string;
  order_date: string;
  status: string;
  kind: string;
  subtotal: number;
  delivery_charge: number;
  total: number;
  payment_method: string | null;
  delivery_address: string | null;
  customer_notes: string | null;
  customers: {
    full_name: string;
    phone: string;
    address: string | null;
  } | null;
  order_items: {
    id: string;
    quantity: number;
    selling_price: number;
    products: { name: string; sku: string } | null;
  }[];
  payments: { amount: number; kind?: string | null }[];
};

type BusinessSettings = {
  business_name: string;
  contact_details: string | null;
  logo_url: string | null;
};

export function OrderInvoiceModal({
  orderId,
  onClose,
}: {
  orderId: string;
  onClose: () => void;
}) {
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [biz, setBiz] = useState<BusinessSettings>({
    business_name: "House of Goths",
    contact_details: null,
    logo_url: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [oRes, bRes] = await Promise.all([
        supabase
          .from("orders")
          .select(
            "order_number,order_date,status,kind,subtotal,delivery_charge,total,payment_method,delivery_address,customer_notes,customers(full_name,phone,address),order_items(id,quantity,selling_price,products(name,sku)),payments(amount,kind)",
          )
          .eq("id", orderId)
          .single(),
        supabase
          .from("business_settings")
          .select("business_name,contact_details,logo_url")
          .eq("id", true)
          .maybeSingle(),
      ]);

      if (oRes.error) {
        setError(oRes.error.message);
      } else {
        setInvoice(oRes.data as unknown as InvoiceData);
      }
      if (bRes.data) {
        setBiz(bRes.data as BusinessSettings);
      }
      setLoading(false);
    }
    load();
  }, [orderId]);

  const pay = invoice
    ? summarizePayments(invoice.total, invoice.payments ?? [])
    : null;

  return (
    <div className="modal-backdrop print-root" role="dialog" aria-modal="true">
      <div className="modal card invoice-sheet" style={{ maxWidth: 780 }}>
        <div className="topline no-print">
          <h2 className="section-title" style={{ margin: 0 }}>
            Invoice Preview
          </h2>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="primary"
              type="button"
              onClick={() => window.print()}
              disabled={loading || !invoice}
            >
              Print / Save PDF
            </button>
            <button className="secondary" type="button" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {loading && <p className="hint">Loading invoice...</p>}
        {error && <p className="error">{error}</p>}

        {invoice && pay && (
          <div className="invoice-body">
            <div className="invoice-header">
              <div>
                {biz.logo_url && (
                  <img
                    src={biz.logo_url}
                    alt={biz.business_name}
                    style={{ maxHeight: 48, marginBottom: 8 }}
                  />
                )}
                <h1 style={{ margin: 0, fontSize: 24 }}>{biz.business_name}</h1>
                {biz.contact_details && (
                  <p style={{ margin: "4px 0 0", whiteSpace: "pre-line", fontSize: 12, opacity: 0.8 }}>
                    {biz.contact_details}
                  </p>
                )}
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 18, fontWeight: 700 }}>INVOICE</div>
                <div>{invoice.order_number}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  Date: {invoice.order_date}
                </div>
                <div style={{ marginTop: 6 }}>
                  <span className={paymentStatusBadgeClass(pay.status)}>
                    {paymentStatusLabel(pay.status)}
                  </span>
                </div>
              </div>
            </div>

            <div className="invoice-meta">
              <div>
                <strong>Bill To</strong>
                <div>{invoice.customers?.full_name ?? "—"}</div>
                <div>{invoice.customers?.phone ?? "—"}</div>
                <div>
                  {invoice.delivery_address ||
                    invoice.customers?.address ||
                    "—"}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <strong>Order Details</strong>
                <div>Type: {invoice.kind === "preorder" ? "Pre-order" : "Regular"}</div>
                <div>Status: {invoice.status.replaceAll("_", " ")}</div>
                <div>Method: {invoice.payment_method || "—"}</div>
              </div>
            </div>

            <table className="invoice-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>SKU</th>
                  <th>Qty</th>
                  <th>Unit Price</th>
                  <th style={{ textAlign: "right" }}>Line Total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.order_items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.products?.name ?? "Product"}</td>
                    <td>{item.products?.sku ?? "—"}</td>
                    <td>{item.quantity}</td>
                    <td>{money(item.selling_price)}</td>
                    <td style={{ textAlign: "right" }}>
                      {money(item.quantity * item.selling_price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="invoice-totals">
              <div>
                <span>Subtotal</span>
                <span>{money(invoice.subtotal)}</span>
              </div>
              <div>
                <span>Delivery charge</span>
                <span>{money(invoice.delivery_charge)}</span>
              </div>
              <div className="invoice-grand">
                <span>Total</span>
                <span>{money(invoice.total)}</span>
              </div>
              <div>
                <span>Paid</span>
                <span>{money(pay.netPaid)}</span>
              </div>
              <div>
                <span>Outstanding</span>
                <span>{money(pay.outstanding)}</span>
              </div>
            </div>

            {invoice.customer_notes && (
              <p style={{ marginTop: 16, fontSize: 12 }}>
                <strong>Notes:</strong> {invoice.customer_notes}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

