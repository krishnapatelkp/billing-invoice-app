const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
require('dotenv').config();
const pool = require('./db');
const auth = require('./authMiddleware');

const app = express();
app.use(cors());
app.use(express.json());

// 1. Auth: Register & Login
app.post('/api/auth/register', async (req, res) => {
  const { business_name, email, password, gstin } = req.body;
  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO users (business_name, email, password_hash, gstin) VALUES ($1, $2, $3, $4) RETURNING id, business_name, email, gstin',
      [business_name, email, hash, gstin || '']
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const token = jwt.sign({ id: user.id, business_name: user.business_name }, process.env.JWT_SECRET, { expiresIn: '1d' });
    res.json({
      token,
      user: { id: user.id, business_name: user.business_name, email: user.email, gstin: user.gstin },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Customer Management
app.get('/api/customers', auth, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM customers WHERE user_id = $1 ORDER BY id DESC', [req.user.id]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/customers', auth, async (req, res) => {
  const { name, email, phone, address, gstin } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO customers (user_id, name, email, phone, address, gstin) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [req.user.id, name, email || '', phone || '', address || '', gstin || '']
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3. Create Invoice with Line Items (Atomic Transaction)
app.post('/api/invoices', auth, async (req, res) => {
  const { customer_id, invoice_number, due_date, tax_rate, items } = req.body;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const subtotal = items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price), 0);
    const rate = Number(tax_rate || 0);
    const tax_amount = Number(((subtotal * rate) / 100).toFixed(2));
    const total_amount = Number((subtotal + tax_amount).toFixed(2));

    const invRes = await client.query(
      `INSERT INTO invoices (user_id, customer_id, invoice_number, due_date, subtotal, tax_rate, tax_amount, total_amount, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Unpaid') RETURNING *`,
      [req.user.id, customer_id, invoice_number, due_date || null, subtotal, rate, tax_amount, total_amount]
    );
    const invoice = invRes.rows[0];

    for (const item of items) {
      const lineTotal = Number((Number(item.quantity) * Number(item.unit_price)).toFixed(2));
      await client.query(
        'INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, line_total) VALUES ($1, $2, $3, $4, $5)',
        [invoice.id, item.description, item.quantity, item.unit_price, lineTotal]
      );
    }

    await client.query('COMMIT');
    res.status(201).json(invoice);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Get All Invoices + Items
app.get('/api/invoices', auth, async (req, res) => {
  try {
    const invRes = await pool.query(
      `SELECT i.*, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.address AS customer_address, c.gstin AS customer_gstin
       FROM invoices i
       JOIN customers c ON i.customer_id = c.id
       WHERE i.user_id = $1
       ORDER BY i.id DESC`,
      [req.user.id]
    );

    const invoices = invRes.rows;
    for (const inv of invoices) {
      const itemsRes = await pool.query('SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY id ASC', [inv.id]);
      inv.items = itemsRes.rows;
    }

    res.json(invoices);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Record Payment & Auto-Update Invoice Status
app.post('/api/payments', auth, async (req, res) => {
  const { invoice_id, amount_paid, payment_method, notes } = req.body;
  const payAmt = Number(amount_paid);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const invRes = await client.query('SELECT total_amount, amount_paid FROM invoices WHERE id = $1 AND user_id = $2 FOR UPDATE', [invoice_id, req.user.id]);
    if (invRes.rows.length === 0) throw new Error('Invoice not found');

    const totalAmount = Number(invRes.rows[0].total_amount);
    const currentPaid = Number(invRes.rows[0].amount_paid);
    const newPaid = Number((currentPaid + payAmt).toFixed(2));

    if (newPaid > totalAmount) {
      throw new Error(`Payment exceeds remaining balance of ₹${(totalAmount - currentPaid).toFixed(2)}`);
    }

    const newStatus = newPaid >= totalAmount ? 'Paid' : 'Partial';

    await client.query(
      'INSERT INTO payments (invoice_id, amount_paid, payment_method, notes) VALUES ($1, $2, $3, $4)',
      [invoice_id, payAmt, payment_method || 'UPI / Bank Transfer', notes || '']
    );

    await client.query('UPDATE invoices SET amount_paid = $1, status = $2 WHERE id = $3', [newPaid, newStatus, invoice_id]);

    await client.query('COMMIT');
    res.status(201).json({ message: 'Payment recorded', status: newStatus, amount_paid: newPaid });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.get('/api/payments', auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT p.*, i.invoice_number, c.name AS customer_name
       FROM payments p
       JOIN invoices i ON p.invoice_id = i.id
       JOIN customers c ON i.customer_id = c.id
       WHERE i.user_id = $1
       ORDER BY p.payment_date DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Sales Reports & KPIs
app.get('/api/reports/sales', auth, async (req, res) => {
  try {
    const summaryRes = await pool.query(
      `SELECT
        COUNT(*) AS total_invoices,
        COALESCE(SUM(total_amount), 0) AS total_billed,
        COALESCE(SUM(amount_paid), 0) AS total_collected,
        COALESCE(SUM(total_amount - amount_paid), 0) AS total_pending
       FROM invoices WHERE user_id = $1`,
      [req.user.id]
    );
    res.json(summaryRes.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Billing Server running on port ${PORT}`));
