import React, { useState, useEffect } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// REPLACE WITH YOUR CODESPACES PORT 5000 URL + /api
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
export default function App() {
  const [token, setToken] = useState(localStorage.getItem('bill_token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('bill_user') || 'null'));
  const [isRegister, setIsRegister] = useState(false);
  const [authForm, setAuthForm] = useState({ business_name: '', email: '', password: '', gstin: '' });
  const [error, setError] = useState('');

  // App Data
  const [activeTab, setActiveTab] = useState('invoices');
  const [report, setReport] = useState({ total_invoices: 0, total_billed: 0, total_collected: 0, total_pending: 0 });
  const [customers, setCustomers] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);

  // Forms & Modals
  const [custForm, setCustForm] = useState({ name: '', email: '', phone: '', address: '', gstin: '' });
  const [invForm, setInvForm] = useState({
    customer_id: '',
    invoice_number: `INV-${Math.floor(1000 + Math.random() * 9000)}`,
    due_date: '',
    tax_rate: 18,
    items: [{ description: '', quantity: 1, unit_price: '' }],
  });
  const [payModal, setPayModal] = useState({ open: false, invoice: null, amount_paid: '', payment_method: 'UPI', notes: '' });

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const fetchAll = async () => {
    if (!token) return;
    try {
      const [repRes, custRes, invRes, payRes] = await Promise.all([
        fetch(`${API_URL}/reports/sales`, { headers }),
        fetch(`${API_URL}/customers`, { headers }),
        fetch(`${API_URL}/invoices`, { headers }),
        fetch(`${API_URL}/payments`, { headers }),
      ]);
      if (repRes.status === 401) return handleLogout();
      setReport(await repRes.json());
      setCustomers(await custRes.json());
      setInvoices(await invRes.json());
      setPayments(await payRes.json());
    } catch (err) {
      setError('Cannot connect to backend. Ensure Port 5000 is Public.');
    }
  };

  useEffect(() => {
    fetchAll();
  }, [token]);

  const handleAuth = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`${API_URL}${isRegister ? '/auth/register' : '/auth/login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auth failed');
      if (isRegister) {
        setIsRegister(false);
        alert('Account created! Please log in.');
      } else {
        localStorage.setItem('bill_token', data.token);
        localStorage.setItem('bill_user', JSON.stringify(data.user));
        setToken(data.token);
        setUser(data.user);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('bill_token');
    localStorage.removeItem('bill_user');
    setToken('');
    setUser(null);
  };

  const handleAddCustomer = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`${API_URL}/customers`, { method: 'POST', headers, body: JSON.stringify(custForm) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setCustForm({ name: '', email: '', phone: '', address: '', gstin: '' });
      fetchAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const updateItem = (idx, field, val) => {
    const updated = [...invForm.items];
    updated[idx][field] = val;
    setInvForm({ ...invForm, items: updated });
  };

  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`${API_URL}/invoices`, { method: 'POST', headers, body: JSON.stringify(invForm) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setInvForm({
        customer_id: '',
        invoice_number: `INV-${Math.floor(1000 + Math.random() * 9000)}`,
        due_date: '',
        tax_rate: 18,
        items: [{ description: '', quantity: 1, unit_price: '' }],
      });
      fetchAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`${API_URL}/payments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          invoice_id: payModal.invoice.id,
          amount_paid: payModal.amount_paid,
          payment_method: payModal.payment_method,
          notes: payModal.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setPayModal({ open: false, invoice: null, amount_paid: '', payment_method: 'UPI', notes: '' });
      fetchAll();
    } catch (err) {
      setError(err.message);
    }
  };

  // --- PDF GENERATION ---
  const downloadPDF = (inv) => {
    const doc = new jsPDF();
    doc.setFontSize(20);
    doc.text(user?.business_name || 'TAX INVOICE', 14, 22);
    doc.setFontSize(10);
    if (user?.gstin) doc.text(`GSTIN: ${user.gstin}`, 14, 28);

    doc.setFontSize(12);
    doc.text(`Invoice #: ${inv.invoice_number}`, 140, 22);
    doc.setFontSize(10);
    doc.text(`Date: ${new Date(inv.issue_date).toLocaleDateString()}`, 140, 28);
    doc.text(`Status: ${inv.status.toUpperCase()}`, 140, 34);

    doc.text('Bill To:', 14, 42);
    doc.setFont(undefined, 'bold');
    doc.text(inv.customer_name, 14, 48);
    doc.setFont(undefined, 'normal');
    if (inv.customer_address) doc.text(inv.customer_address, 14, 54);
    if (inv.customer_phone) doc.text(`Phone: ${inv.customer_phone}`, 14, 60);
    if (inv.customer_gstin) doc.text(`GSTIN: ${inv.customer_gstin}`, 14, 66);

    autoTable(doc, {
      startY: 74,
      head: [['Description', 'Qty', 'Unit Price (INR)', 'Line Total (INR)']],
      body: (inv.items || []).map((it) => [
        it.description,
        it.quantity,
        Number(it.unit_price).toFixed(2),
        Number(it.line_total).toFixed(2),
      ]),
    });

    const finalY = doc.lastAutoTable.finalY + 10;
    doc.text(`Subtotal: INR ${Number(inv.subtotal).toFixed(2)}`, 140, finalY);
    doc.text(`GST (${inv.tax_rate}%): INR ${Number(inv.tax_amount).toFixed(2)}`, 140, finalY + 6);
    doc.setFont(undefined, 'bold');
    doc.text(`Grand Total: INR ${Number(inv.total_amount).toFixed(2)}`, 140, finalY + 13);
    doc.setFont(undefined, 'normal');
    doc.text(`Amount Paid: INR ${Number(inv.amount_paid).toFixed(2)}`, 140, finalY + 20);
    doc.text(`Balance Due: INR ${(Number(inv.total_amount) - Number(inv.amount_paid)).toFixed(2)}`, 140, finalY + 26);

    doc.save(`${inv.invoice_number}.pdf`);
  };

  if (!token) {
    return (
      <div style={styles.authWrap}>
        <div style={styles.authCard}>
          <h2 style={{ margin: '0 0 6px' }}>🧾 BillFlow Pro</h2>
          <p style={{ color: '#64748b', marginBottom: 18 }}>{isRegister ? 'Register your business' : 'Sign in to manage invoices'}</p>
          {error && <div style={styles.errBox}>{error}</div>}
          <form onSubmit={handleAuth} style={styles.stack}>
            {isRegister && (
              <>
                <input style={styles.input} placeholder="Business Name" required value={authForm.business_name} onChange={(e) => setAuthForm({ ...authForm, business_name: e.target.value })} />
                <input style={styles.input} placeholder="Business GSTIN (Optional)" value={authForm.gstin} onChange={(e) => setAuthForm({ ...authForm, gstin: e.target.value })} />
              </>
            )}
            <input style={styles.input} type="email" placeholder="Email" required value={authForm.email} onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} />
            <input style={styles.input} type="password" placeholder="Password" required value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
            <button style={styles.primaryBtn} type="submit">{isRegister ? 'Create Account' : 'Login'}</button>
          </form>
          <p style={{ marginTop: 14, fontSize: 14, textAlign: 'center' }}>
            {isRegister ? 'Already registered? ' : 'New business? '}
            <span style={styles.link} onClick={() => setIsRegister(!isRegister)}>{isRegister ? 'Login' : 'Register'}</span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <header style={styles.navbar}>
        <h2 style={{ margin: 0 }}>🧾 {user?.business_name} — Billing & Invoices</h2>
        <button style={styles.secBtn} onClick={handleLogout}>Logout</button>
      </header>

      <main style={styles.container}>
        {error && <div style={styles.errBox}>{error}</div>}

        {/* Sales KPIs */}
        <div style={styles.kpiGrid}>
          <div style={styles.kpiCard}>
            <span style={styles.kpiLabel}>Total Invoices</span>
            <h2 style={styles.kpiVal}>{report.total_invoices}</h2>
          </div>
          <div style={styles.kpiCard}>
            <span style={styles.kpiLabel}>Total Billed</span>
            <h2 style={styles.kpiVal}>₹{Number(report.total_billed).toLocaleString()}</h2>
          </div>
          <div style={{ ...styles.kpiCard, borderLeft: '4px solid #16a34a' }}>
            <span style={styles.kpiLabel}>Collected Revenue</span>
            <h2 style={{ ...styles.kpiVal, color: '#16a34a' }}>₹{Number(report.total_collected).toLocaleString()}</h2>
          </div>
          <div style={{ ...styles.kpiCard, borderLeft: '4px solid #ea580c' }}>
            <span style={styles.kpiLabel}>Pending Receivables</span>
            <h2 style={{ ...styles.kpiVal, color: '#ea580c' }}>₹{Number(report.total_pending).toLocaleString()}</h2>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div style={styles.tabs}>
          <button style={activeTab === 'invoices' ? styles.activeTab : styles.tab} onClick={() => setActiveTab('invoices')}>Invoices ({invoices.length})</button>
          <button style={activeTab === 'customers' ? styles.activeTab : styles.tab} onClick={() => setActiveTab('customers')}>Customers ({customers.length})</button>
          <button style={activeTab === 'payments' ? styles.activeTab : styles.tab} onClick={() => setActiveTab('payments')}>Payment Records ({payments.length})</button>
        </div>

        {/* TAB 1: INVOICES */}
        {activeTab === 'invoices' && (
          <>
            <form onSubmit={handleCreateInvoice} style={styles.card}>
              <h3 style={{ marginTop: 0 }}>+ Create New Invoice</h3>
              <div style={styles.rowGrid}>
                <select style={styles.input} required value={invForm.customer_id} onChange={(e) => setInvForm({ ...invForm, customer_id: e.target.value })}>
                  <option value="">-- Select Customer --</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input style={styles.input} placeholder="Invoice #" required value={invForm.invoice_number} onChange={(e) => setInvForm({ ...invForm, invoice_number: e.target.value })} />
                <input style={styles.input} type="date" value={invForm.due_date} onChange={(e) => setInvForm({ ...invForm, due_date: e.target.value })} />
                <input style={styles.input} type="number" placeholder="GST %" value={invForm.tax_rate} onChange={(e) => setInvForm({ ...invForm, tax_rate: e.target.value })} />
              </div>

              {invForm.items.map((item, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 8, marginTop: 10 }}>
                  <input style={styles.input} placeholder="Item / Service Description" required value={item.description} onChange={(e) => updateItem(idx, 'description', e.target.value)} />
                  <input style={styles.input} type="number" min="1" placeholder="Qty" required value={item.quantity} onChange={(e) => updateItem(idx, 'quantity', e.target.value)} />
                  <input style={styles.input} type="number" step="0.01" placeholder="Unit Price" required value={item.unit_price} onChange={(e) => updateItem(idx, 'unit_price', e.target.value)} />
                  {invForm.items.length > 1 && (
                    <button type="button" style={styles.delBtn} onClick={() => setInvForm({ ...invForm, items: invForm.items.filter((_, i) => i !== idx) })}>X</button>
                  )}
                </div>
              ))}

              <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                <button type="button" style={styles.secBtn} onClick={() => setInvForm({ ...invForm, items: [...invForm.items, { description: '', quantity: 1, unit_price: '' }] })}>+ Add Line Item</button>
                <button type="submit" style={styles.primaryBtn}>Generate Invoice</button>
              </div>
            </form>

            <div style={styles.tableWrap}>
              <table style={styles.table}>
                <thead>
                  <tr style={styles.thRow}>
                    <th style={styles.th}>Invoice #</th>
                    <th style={styles.th}>Customer</th>
                    <th style={styles.th}>Total (incl. GST)</th>
                    <th style={styles.th}>Paid</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id} style={styles.tr}>
                      <td style={styles.td}><strong>{inv.invoice_number}</strong></td>
                      <td style={styles.td}>{inv.customer_name}</td>
                      <td style={styles.td}>₹{Number(inv.total_amount).toLocaleString()}</td>
                      <td style={styles.td}>₹{Number(inv.amount_paid).toLocaleString()}</td>
                      <td style={styles.td}>
                        <span style={inv.status === 'Paid' ? styles.badgePaid : styles.badgeUnpaid}>{inv.status}</span>
                      </td>
                      <td style={styles.td}>
                        <button style={styles.pdfBtn} onClick={() => downloadPDF(inv)}>📄 PDF</button>
                        {inv.status !== 'Paid' && (
                          <button
                            style={styles.payBtn}
                            onClick={() => setPayModal({ open: true, invoice: inv, amount_paid: (Number(inv.total_amount) - Number(inv.amount_paid)).toFixed(2), payment_method: 'UPI', notes: '' })}
                          >
                            + Record Payment
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* TAB 2: CUSTOMERS */}
        {activeTab === 'customers' && (
          <>
            <form onSubmit={handleAddCustomer} style={styles.card}>
              <h3 style={{ marginTop: 0 }}>+ Add Customer</h3>
              <div style={styles.rowGrid}>
                <input style={styles.input} placeholder="Client / Company Name" required value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} />
                <input style={styles.input} type="email" placeholder="Email" value={custForm.email} onChange={(e) => setCustForm({ ...custForm, email: e.target.value })} />
                <input style={styles.input} placeholder="Phone" value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} />
                <input style={styles.input} placeholder="GSTIN (Optional)" value={custForm.gstin} onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value })} />
                <input style={styles.input} placeholder="Address" value={custForm.address} onChange={(e) => setCustForm({ ...custForm, address: e.target.value })} />
                <button style={styles.primaryBtn} type="submit">Save Customer</button>
              </div>
            </form>

            <div style={styles.tableWrap}>
              <table style={styles.table}>
                <thead>
                  <tr style={styles.thRow}>
                    <th style={styles.th}>Name</th>
                    <th style={styles.th}>Email</th>
                    <th style={styles.th}>Phone</th>
                    <th style={styles.th}>GSTIN</th>
                    <th style={styles.th}>Address</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id} style={styles.tr}>
                      <td style={styles.td}><strong>{c.name}</strong></td>
                      <td style={styles.td}>{c.email || '-'}</td>
                      <td style={styles.td}>{c.phone || '-'}</td>
                      <td style={styles.td}>{c.gstin || '-'}</td>
                      <td style={styles.td}>{c.address || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* TAB 3: PAYMENTS */}
        {activeTab === 'payments' && (
          <div style={styles.tableWrap}>
            <table style={styles.table}>
              <thead>
                <tr style={styles.thRow}>
                  <th style={styles.th}>Date</th>
                  <th style={styles.th}>Invoice #</th>
                  <th style={styles.th}>Customer</th>
                  <th style={styles.th}>Amount Paid</th>
                  <th style={styles.th}>Method</th>
                  <th style={styles.th}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} style={styles.tr}>
                    <td style={styles.td}>{new Date(p.payment_date).toLocaleString()}</td>
                    <td style={styles.td}><strong>{p.invoice_number}</strong></td>
                    <td style={styles.td}>{p.customer_name}</td>
                    <td style={styles.td}>₹{Number(p.amount_paid).toLocaleString()}</td>
                    <td style={styles.td}>{p.payment_method}</td>
                    <td style={styles.td}>{p.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
<footer style={{
  textAlign: 'center',
  padding: '24px 16px',
  marginTop: '40px',
  borderTop: '1px solid #e2e8f0',
  color: '#64748b',
  fontSize: '13px',
}}>
  Built by <strong style={{ color: '#0f172a' }}>Krishna Kumar Patel</strong> •{' '}
  <a
    href="https://github.com"
    target="_blank"
    rel="noopener noreferrer"
    style={{ color: '#4f46e5', textDecoration: 'none', fontWeight: 500 }}
  >
    GitHub (@krishnapatelkp)
  </a>
</footer>


      {/* Payment Modal */}
      {payModal.open && (
        <div style={styles.overlay}>
          <div style={styles.modal}>
            <h3>Record Payment — {payModal.invoice?.invoice_number}</h3>
            <p style={{ color: '#64748b' }}>Balance Due: ₹{(Number(payModal.invoice?.total_amount) - Number(payModal.invoice?.amount_paid)).toFixed(2)}</p>
            <form onSubmit={handleRecordPayment} style={styles.stack}>
              <input style={styles.input} type="number" step="0.01" required value={payModal.amount_paid} onChange={(e) => setPayModal({ ...payModal, amount_paid: e.target.value })} placeholder="Amount Paid" />
              <select style={styles.input} value={payModal.payment_method} onChange={(e) => setPayModal({ ...payModal, payment_method: e.target.value })}>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer / NEFT">Bank Transfer / NEFT</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
              </select>
              <input style={styles.input} placeholder="Reference / Notes" value={payModal.notes} onChange={(e) => setPayModal({ ...payModal, notes: e.target.value })} />
              <div style={{ display: 'flex', gap: 10 }}>
                <button style={styles.primaryBtn} type="submit">Save Payment</button>
                <button style={styles.secBtn} type="button" onClick={() => setPayModal({ ...payModal, open: false })}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  page: { fontFamily: 'system-ui, sans-serif', background: '#f8fafc', minHeight: '100vh', color: '#0f172a' },
  navbar: { background: '#0f172a', color: '#fff', padding: '16px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  container: { maxWidth: 1100, margin: '0 auto', padding: '24px 16px' },
  authWrap: { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', background: '#f1f5f9', fontFamily: 'system-ui, sans-serif' },
  authCard: { background: '#fff', padding: 32, borderRadius: 12, boxShadow: '0 4px 12px rgba(0,0,0,0.08)', width: 360 },
  stack: { display: 'flex', flexDirection: 'column', gap: 12 },
  rowGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 },
  input: { padding: '10px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 14 },
  primaryBtn: { background: '#4f46e5', color: '#fff', border: 'none', padding: '10px 16px', borderRadius: 6, cursor: 'pointer', fontWeight: 600 },
  secBtn: { background: '#475569', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: 6, cursor: 'pointer' },
  link: { color: '#4f46e5', cursor: 'pointer', fontWeight: 600 },
  errBox: { background: '#fee2e2', color: '#b91c1c', padding: 12, borderRadius: 6, marginBottom: 16, fontSize: 14 },
  kpiGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16, marginBottom: 20 },
  kpiCard: { background: '#fff', padding: 20, borderRadius: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' },
  kpiLabel: { fontSize: 12, color: '#64748b', textTransform: 'uppercase', fontWeight: 600 },
  kpiVal: { margin: '8px 0 0', fontSize: 26 },
  tabs: { display: 'flex', gap: 8, marginBottom: 16 },
  tab: { padding: '8px 16px', border: '1px solid #cbd5e1', background: '#fff', borderRadius: 6, cursor: 'pointer' },
  activeTab: { padding: '8px 16px', border: '1px solid #4f46e5', background: '#4f46e5', color: '#fff', borderRadius: 6, cursor: 'pointer', fontWeight: 600 },
  card: { background: '#fff', padding: 20, borderRadius: 10, marginBottom: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' },
  tableWrap: { background: '#fff', borderRadius: 10, overflowX: 'auto', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' },
  table: { width: '100%', borderCollapse: 'collapse', textAlign: 'left' },
  thRow: { background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' },
  th: { padding: '12px 16px', fontSize: 13, color: '#475569' },
  tr: { borderBottom: '1px solid #f1f5f9' },
  td: { padding: '12px 16px', fontSize: 14 },
  badgePaid: { background: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: 99, fontSize: 12, fontWeight: 600 },
  badgeUnpaid: { background: '#fef3c7', color: '#92400e', padding: '4px 10px', borderRadius: 99, fontSize: 12, fontWeight: 600 },
  pdfBtn: { background: '#0284c7', color: '#fff', border: 'none', padding: '6px 10px', borderRadius: 4, cursor: 'pointer', marginRight: 6, fontSize: 12 },
  payBtn: { background: '#16a34a', color: '#fff', border: 'none', padding: '6px 10px', borderRadius: 4, cursor: 'pointer', fontSize: 12 },
  delBtn: { background: '#ef4444', color: '#fff', border: 'none', padding: '6px 10px', borderRadius: 4, cursor: 'pointer' },
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center' },
  modal: { background: '#fff', padding: 24, borderRadius: 12, width: 380 },
};
