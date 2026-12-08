# 🧾 BillFlow Pro — Full-Stack Billing & Invoice Management System

🔗 **Live Demo:** [https://vercel.app](https://billing-invoice-icuuqk8cs-krishnapatelkp.vercel.app/)  
*(Note: Hosted on Render's free tier—please allow ~30 seconds for the backend server to wake up on the initial login request.)*

A full-stack Billing and Invoice Management System built with **React**, **Node.js**, **Express**, and **PostgreSQL**. Enables businesses and freelancers to manage clients, generate multi-item GST invoices, export branded PDFs, and track partial or full payments in real time.

---

## 🚀 Key Features

* **Multi-Item Invoice Builder with Tax Calculation:** Supports dynamic line items, automated subtotal/GST calculation, and atomic database persistence (`BEGIN` / `COMMIT` / `ROLLBACK`).
* **Instant PDF Invoice Generation:** Client-side PDF export (`jsPDF` + `jspdf-autotable`) generating itemized invoices with business GSTIN, client billing details, tax breakdowns, and payment status.
* **Payment Tracking & Auto-Status Updates:** Records full or partial payments with row-level locking (`SELECT ... FOR UPDATE`) and automatically transitions invoice status (`Unpaid` → `Partial` → `Paid`).
* **Real-Time Sales Dashboard:** Live KPI tracking for Total Billed, Collected Revenue, and Pending Receivables alongside a complete customer directory.

---

## 🛠️ Tech Stack

* **Frontend:** React (Vite), jsPDF, jspdf-autotable, REST API Integration
* **Backend:** Node.js, Express.js, `pg` (node-postgres), JWT, bcrypt
* **Database:** PostgreSQL (Hosted on Neon Serverless Postgres)

---

## ⚙️ Local Setup

1. Clone the repository: `git clone https://github.com is missing /krishnapatelkp/billing-invoice-app.git`
2. Install backend dependencies (`cd backend && npm install`), configure `PORT`, `DATABASE_URL`, and `JWT_SECRET` in `backend/.env`, and run `node server.js`.
3. Install frontend dependencies (`cd frontend && npm install`) and run `npm run dev`.
