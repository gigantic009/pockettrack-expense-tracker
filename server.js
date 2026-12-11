
require("dotenv").config?.();

const express = require("express");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const app = express();
// Trust Railway's reverse proxy so secure cookies and origin checks see HTTPS.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error("Set JWT_SECRET in .env to a random string of at least 32 characters.");
  process.exit(1);
}

// Database setup
const dataDir = path.join(__dirname, "data");
const databasePath = process.env.POCKETTRACK_DB_PATH || path.join(dataDir, "pockettrack.sqlite");
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma("foreign_keys = ON");
db.pragma("journal_mode = WAL");

db.exec(
  fs.readFileSync(
    path.join(__dirname, "database", "schema.sql"),
    "utf8"
  )
);

// Middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      styleSrcAttr: ["'none'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"]
    }
  }
}));
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

// Reject cross-origin state-changing API requests to reduce cookie-based CSRF risk.
function sameOriginApiGuard(req, res, next) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return next();
  }

  const origin = req.get("origin");
  const fetchSite = req.get("sec-fetch-site");

  if (fetchSite === "cross-site" || !origin) {
    return res.status(403).json({
      error: "Cross-origin or origin-less requests are not allowed."
    });
  }

  try {
    const parsedOrigin = new URL(origin);
    const requestHost = req.get("host");

    if (
      parsedOrigin.origin === "null" ||
      parsedOrigin.host !== requestHost ||
      parsedOrigin.protocol !== (req.secure ? "https:" : "http:")
    ) {
      return res.status(403).json({
        error: "Request origin is not allowed."
      });
    }
  } catch {
    return res.status(403).json({
      error: "Invalid request origin."
    });
  }

  next();
}

app.use("/api", sameOriginApiGuard);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please try again later." }
});

const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many registration attempts. Please try again later." }
});

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000
};

const publicUser = u => ({
  id: u.id,
  name: u.name,
  email: u.email
});

const {
  isValidTransactionDate,
  isValidAmount,
  isValidDescription,
  isValidTransactionType
} = require("./lib/validation");

// Authentication middleware
function auth(req, res, next) {
  const token = req.cookies.pt_session;

  if (!token) {
    return res.status(401).json({
      error: "Please log in."
    });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: "pockettrack",
      audience: "pockettrack-web"
    });

    const user = db
      .prepare("SELECT id, name, email FROM users WHERE id = ?")
      .get(payload.userId);

    if (!user) {
      return res.status(401).json({
        error: "Account not found."
      });
    }

    req.user = user;
    next();

  } catch {
    return res.status(401).json({
      error: "Session expired. Please log in again."
    });
  }
}

// Default categories
const defaults = {
  expense: [
    "Food",
    "Transport",
    "Shopping",
    "Bills",
    "Education",
    "Health",
    "Entertainment",
    "Other"
  ],

  income: [
    "Salary",
    "Allowance",
    "Freelance",
    "Scholarship",
    "Gift",
    "Other"
  ]
};

function seedCategories(userId) {
  const insert = db.prepare(
    "INSERT OR IGNORE INTO categories(user_id, name, type) VALUES (?, ?, ?)"
  );

  const seed = db.transaction(() => {
    for (const [type, names] of Object.entries(defaults)) {
      for (const name of names) {
        insert.run(userId, name, type);
      }
    }
  });

  seed();
}

// Create login session

// Calculate the user's available balance. An optional transaction ID is excluded
// when validating an edit, so the transaction's old value is not counted.
function getAvailableBalance(userId, excludedTransactionId = null) {
  const row = excludedTransactionId === null
    ? db.prepare(`
        SELECT COALESCE(SUM(
          CASE WHEN type = 'income' THEN amount ELSE -amount END
        ), 0) AS balance
        FROM transactions
        WHERE user_id = ?
      `).get(userId)
    : db.prepare(`
        SELECT COALESCE(SUM(
          CASE WHEN type = 'income' THEN amount ELSE -amount END
        ), 0) AS balance
        FROM transactions
        WHERE user_id = ? AND id != ?
      `).get(userId, excludedTransactionId);

  return row.balance;
}

function issueSession(user, res) {
  const token = jwt.sign(
    { userId: user.id },
    JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "7d",
      issuer: "pockettrack",
      audience: "pockettrack-web"
    }
  );

  res.cookie("pt_session", token, cookieOptions);
}

// REGISTER
app.post("/api/auth/register", registrationLimiter, (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (name.length < 2 || name.length > 60) {
    return res.status(400).json({
      error: "Name must be 2–60 characters."
    });
  }

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254
  ) {
    return res.status(400).json({
      error: "Enter a valid email address."
    });
  }

  if (password.length < 8 || password.length > 72) {
    return res.status(400).json({
      error: "Password must be 8–72 characters."
    });
  }

  try {
    const hash = bcrypt.hashSync(password, 12);

    const result = db
      .prepare(
        "INSERT INTO users(name, email, password_hash) VALUES (?, ?, ?)"
      )
      .run(name, email, hash);

    const user = db
      .prepare("SELECT id, name, email FROM users WHERE id = ?")
      .get(result.lastInsertRowid);

    seedCategories(user.id);
    issueSession(user, res);

    res.status(201).json({
      user: publicUser(user)
    });

  } catch (e) {
    if (String(e.code).includes("SQLITE_CONSTRAINT_UNIQUE")) {
      return res.status(409).json({
        error: "An account with this email already exists."
      });
    }

    console.error(e);

    res.status(500).json({
      error: "Could not create account."
    });
  }
});

// LOGIN
app.post("/api/auth/login", loginLimiter, (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  const user = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(email);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({
      error: "Incorrect email or password."
    });
  }

  issueSession(user, res);

  res.json({
    user: publicUser(user)
  });
});

// LOGOUT
app.post("/api/auth/logout", (req, res) => {
  res.clearCookie("pt_session", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/"
  });

  res.json({ ok: true });
});

// CURRENT USER
app.get("/api/auth/me", auth, (req, res) => {
  res.json({
    user: publicUser(req.user)
  });
});

// GET CATEGORIES
app.get("/api/categories", auth, (req, res) => {
  const rows = db
    .prepare(
      "SELECT id, name, type FROM categories WHERE user_id = ? ORDER BY type, name"
    )
    .all(req.user.id);

  res.json({
    categories: rows
  });
});

// GET TRANSACTIONS
app.get("/api/transactions", auth, (req, res) => {
  const month = String(req.query.month || "");

  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({
      error: "Invalid month."
    });
  }

  const rows = month
    ? db.prepare(`
        SELECT id, description, amount, type, category,
               transaction_date AS date
        FROM transactions
        WHERE user_id = ?
          AND substr(transaction_date, 1, 7) = ?
        ORDER BY transaction_date DESC, id DESC
      `).all(req.user.id, month)

    : db.prepare(`
        SELECT id, description, amount, type, category,
               transaction_date AS date
        FROM transactions
        WHERE user_id = ?
        ORDER BY transaction_date DESC, id DESC
      `).all(req.user.id);

  res.json({
    transactions: rows
  });
});

// ADD TRANSACTION
app.post("/api/transactions", auth, (req, res) => {
  const {
    description,
    amount,
    type,
    category,
    date
  } = req.body;

  const cleanDescription = String(description || "").trim();
  const cleanCategory = String(category || "").trim();
  const value = Number(amount);

  if (!isValidDescription(cleanDescription)) {
    return res.status(400).json({
      error: "Description is required (maximum 100 characters)."
    });
  }

  if (!isValidAmount(value)) {
    return res.status(400).json({
      error: "Enter a valid positive amount."
    });
  }

  if (!isValidTransactionType(type)) {
    return res.status(400).json({
      error: "Invalid transaction type."
    });
  }

  if (!isValidTransactionDate(date)) {
    return res.status(400).json({
      error: "Enter a valid date. Future dates are not allowed."
    });
  }

  const allowed = db
    .prepare(
      "SELECT 1 FROM categories WHERE user_id = ? AND name = ? AND type = ?"
    )
    .get(req.user.id, cleanCategory, type);

  if (!allowed) {
    return res.status(400).json({
      error: "Choose a category belonging to your account."
    });
  }

  if (type === "expense" && value > getAvailableBalance(req.user.id)) {
    return res.status(400).json({
      error: "Insufficient balance. You cannot spend more than your available balance."
    });
  }

  const result = db.prepare(`
    INSERT INTO transactions(
      user_id,
      description,
      amount,
      type,
      category,
      transaction_date
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    cleanDescription,
    value,
    type,
    cleanCategory,
    date
  );

  const transaction = db.prepare(`
    SELECT id, description, amount, type, category,
           transaction_date AS date
    FROM transactions
    WHERE id = ? AND user_id = ?
  `).get(result.lastInsertRowid, req.user.id);

  res.status(201).json({
    transaction
  });
});

// EDIT TRANSACTION
app.put("/api/transactions/:id", auth, (req, res) => {
  const id = Number(req.params.id);

  const {
    description,
    amount,
    type,
    category,
    date
  } = req.body;

  const cleanDescription = String(description || "").trim();
  const cleanCategory = String(category || "").trim();
  const value = Number(amount);

  if (
    !Number.isInteger(id) ||
    !isValidDescription(cleanDescription) ||
    !isValidAmount(value) ||
    !isValidTransactionType(type) ||
    !isValidTransactionDate(date)
  ) {
    return res.status(400).json({
      error: "Please check the transaction details. Future dates are not allowed."
    });
  }

  const allowed = db
    .prepare(
      "SELECT 1 FROM categories WHERE user_id = ? AND name = ? AND type = ?"
    )
    .get(req.user.id, cleanCategory, type);

  if (!allowed) {
    return res.status(400).json({
      error: "Choose a category belonging to your account."
    });
  }

  if (type === "expense" && value > getAvailableBalance(req.user.id, id)) {
    return res.status(400).json({
      error: "Insufficient balance. You cannot spend more than your available balance."
    });
  }

  const result = db.prepare(`
    UPDATE transactions
    SET description = ?,
        amount = ?,
        type = ?,
        category = ?,
        transaction_date = ?
    WHERE id = ? AND user_id = ?
  `).run(
    cleanDescription,
    value,
    type,
    cleanCategory,
    date,
    id,
    req.user.id
  );

  if (!result.changes) {
    return res.status(404).json({
      error: "Transaction not found."
    });
  }

  res.json({
    ok: true
  });
});

// DELETE TRANSACTION
app.delete("/api/transactions/:id", auth, (req, res) => {
  const result = db
    .prepare(
      "DELETE FROM transactions WHERE id = ? AND user_id = ?"
    )
    .run(Number(req.params.id), req.user.id);

  if (!result.changes) {
    return res.status(404).json({
      error: "Transaction not found."
    });
  }

  res.json({
    ok: true
  });
});

// DASHBOARD SUMMARY
app.get("/api/summary", auth, (req, res) => {
  const month = String(req.query.month || "");

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({
      error: "Invalid month."
    });
  }

  const all = db.prepare(`
    SELECT type, COALESCE(SUM(amount), 0) AS total
    FROM transactions
    WHERE user_id = ?
    GROUP BY type
  `).all(req.user.id);

  const current = db.prepare(`
    SELECT type, COALESCE(SUM(amount), 0) AS total
    FROM transactions
    WHERE user_id = ?
      AND substr(transaction_date, 1, 7) = ?
    GROUP BY type
  `).all(req.user.id, month);

  const byCategory = db.prepare(`
    SELECT category, SUM(amount) AS total
    FROM transactions
    WHERE user_id = ?
      AND substr(transaction_date, 1, 7) = ?
      AND type = 'expense'
    GROUP BY category
    ORDER BY total DESC
  `).all(req.user.id, month);

  const value = (rows, type) =>
    rows.find(x => x.type === type)?.total || 0;

  const totalIncome = value(all, "income");
  const totalExpense = value(all, "expense");

  const income = value(current, "income");
  const expense = value(current, "expense");

  res.json({
    balance: totalIncome - totalExpense,
    income,
    expense,
    savingsRate: income
      ? Math.round(((income - expense) / income) * 100)
      : 0,
    byCategory
  });
});


// PRIVACY: authenticated account data export. Never include password hashes or session tokens.
app.get("/api/privacy/export", auth, (req, res) => {
  const transactions = db.prepare(
    "SELECT description, amount, type, category, transaction_date AS date, created_at FROM transactions WHERE user_id = ? ORDER BY transaction_date, id"
  ).all(req.user.id);
  const categories = db.prepare(
    "SELECT name, type FROM categories WHERE user_id = ? ORDER BY type, name"
  ).all(req.user.id);
  res.set("Cache-Control", "no-store, private");
  res.set("Content-Disposition", 'attachment; filename="pockettrack-data-export.json"');
  res.json({
    exportedAt: new Date().toISOString(),
    account: { name: req.user.name, email: req.user.email },
    categories,
    transactions
  });
});

// PRIVACY: delete an account and its financial records after password re-authentication.
// The schema's ON DELETE CASCADE removes linked transactions and categories in one operation.
app.delete("/api/privacy/account", auth, (req, res) => {
  const confirmation = String(req.body.confirmEmail || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const user = db.prepare("SELECT email, password_hash FROM users WHERE id = ?").get(req.user.id);

  if (!user || confirmation !== user.email.toLowerCase() || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(403).json({ error: "Account deletion requires your matching email and current password." });
  }

  const removeAccount = db.transaction(() => {
    db.prepare("DELETE FROM users WHERE id = ?").run(req.user.id);
  });
  removeAccount();

  res.clearCookie("pt_session", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/"
  });
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, message: "Account and associated transaction/category records deleted." });
});


/**
 * Advance a recurring transaction date without drifting monthly rules.
 * anchorDay is the original preferred day (e.g. 31), clamped to the target
 * month's final day; the next month is recalculated from that anchor.
 */
function advanceDate(dateString, frequency, anchorDay) {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(dateString));
  if (!match) throw new TypeError("Expected a YYYY-MM-DD date.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const current = new Date(Date.UTC(year, month - 1, day));
  if (current.getUTCFullYear() !== year || current.getUTCMonth() !== month - 1 || current.getUTCDate() !== day) {
    throw new RangeError("Invalid calendar date.");
  }
  if (frequency === "weekly") {
    current.setUTCDate(current.getUTCDate() + 7);
  } else if (frequency === "monthly") {
    const preferred = Number.isInteger(anchorDay) && anchorDay >= 1 && anchorDay <= 31 ? anchorDay : day;
    const targetMonth = current.getUTCMonth() + 1;
    const targetYear = current.getUTCFullYear() + Math.floor(targetMonth / 12);
    const normalizedMonth = targetMonth % 12;
    const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
    current.setUTCFullYear(targetYear, normalizedMonth, Math.min(preferred, lastDay));
  } else {
    throw new TypeError("Frequency must be weekly or monthly.");
  }
  return current.toISOString().slice(0, 10);
}

// FRONTEND
app.get("*", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

// START SERVER when run directly. Exporting the app allows isolated API tests.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(
      `PocketTrack running at http://localhost:${PORT}`
    );
  });
}

module.exports = { app, db, advanceDate };