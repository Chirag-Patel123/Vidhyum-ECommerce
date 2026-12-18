import { api } from "@/lib/api";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function downloadInvoice(orderId) {
  const { invoice } = await api(`/orders/${encodeURIComponent(orderId)}/invoice`, { auth: true });
  const { order, seller, invoiceNumber, issuedAt } = invoice;

  const rows = order.items
    .map(
      (item, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(item.name)}<br/><small style="color:#666">SKU: ${escapeHtml(item.sku)} · ${escapeHtml(item.brand)}</small></td>
        <td style="text-align:right">₹${Number(item.unitPrice).toLocaleString("en-IN")}</td>
        <td style="text-align:center">${item.quantity}</td>
        <td style="text-align:right">₹${Number(item.lineTotal).toLocaleString("en-IN")}</td>
      </tr>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(invoiceNumber)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111; margin: 32px; max-width: 820px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 16px; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 24px; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px; }
    th, td { border-bottom: 1px solid #ddd; padding: 10px 8px; text-align: left; }
    th { background: #f5f5f5; }
    .totals { width: 300px; margin-left: auto; font-size: 14px; }
    .totals div { display: flex; justify-content: space-between; padding: 6px 0; }
    .totals .grand { font-weight: bold; font-size: 16px; border-top: 2px solid #111; margin-top: 6px; padding-top: 10px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:16px">
    <button onclick="window.print()" style="padding:8px 16px;cursor:pointer">Print / Save as PDF</button>
  </div>
  <div class="header">
    <div>
      <h1 style="margin:0">${escapeHtml(seller.name)}</h1>
      <p style="margin:4px 0;font-size:13px">${escapeHtml(seller.address)}</p>
      <p style="margin:4px 0;font-size:13px">GSTIN: ${escapeHtml(seller.gstin)} · ${escapeHtml(seller.email)}</p>
    </div>
    <div style="text-align:right">
      <h2 style="margin:0">TAX INVOICE</h2>
      <p style="margin:4px 0;font-size:13px">Invoice #: <b>${escapeHtml(invoiceNumber)}</b></p>
      <p style="margin:4px 0;font-size:13px">Order ID: <b>${escapeHtml(order.id)}</b></p>
      <p style="margin:4px 0;font-size:13px">Date: ${new Date(issuedAt).toLocaleDateString("en-IN")}</p>
    </div>
  </div>
  <div class="grid">
    <div>
      <h3 style="margin:0 0 6px">Billed To</h3>
      <p style="margin:2px 0"><b>${escapeHtml(order.billing.firstName)} ${escapeHtml(order.billing.lastName)}</b></p>
      ${order.billing.company ? `<p style="margin:2px 0">${escapeHtml(order.billing.company)}</p>` : ""}
      <p style="margin:2px 0">${escapeHtml(order.billing.address)}</p>
      <p style="margin:2px 0">${escapeHtml(order.billing.city)}, ${escapeHtml(order.billing.state)} ${escapeHtml(order.billing.pinCode)}</p>
      <p style="margin:2px 0">Phone: ${escapeHtml(order.billing.phone)}</p>
      ${order.billing.gstin ? `<p style="margin:2px 0">GSTIN: <b>${escapeHtml(order.billing.gstin)}</b></p>` : ""}
    </div>
    <div>
      <h3 style="margin:0 0 6px">Shipped To & Payment</h3>
      <p style="margin:2px 0"><b>${escapeHtml(order.shipping.firstName)} ${escapeHtml(order.shipping.lastName)}</b></p>
      <p style="margin:2px 0">${escapeHtml(order.shipping.address)}, ${escapeHtml(order.shipping.city)}, ${escapeHtml(order.shipping.state)} ${escapeHtml(order.shipping.pinCode)}</p>
      <p style="margin:8px 0 2px">Payment: <b>${escapeHtml(order.paymentSummary || order.paymentMethod)}</b></p>
      <p style="margin:2px 0">Payment Status: <b>${escapeHtml(order.paymentStatus.toUpperCase())}</b></p>
      ${order.paymentId ? `<p style="margin:2px 0">Transaction ID: ${escapeHtml(order.paymentId)}</p>` : ""}
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Item</th>
        <th style="text-align:right">Unit Price</th>
        <th style="text-align:center">Qty</th>
        <th style="text-align:right">Total</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>Subtotal</span><span>₹${Number(order.subtotal).toLocaleString("en-IN")}</span></div>
    <div><span>Shipping</span><span>${order.shippingFee === 0 ? "FREE" : `₹${Number(order.shippingFee).toLocaleString("en-IN")}`}</span></div>
    <div class="grand"><span>Grand Total</span><span>₹${Number(order.total).toLocaleString("en-IN")}</span></div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Vidhyum-Invoice-${order.id}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
