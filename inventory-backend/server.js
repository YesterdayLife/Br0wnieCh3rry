const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const initSqlJs = require("sql.js");
const crypto = require("crypto");

const PORT = process.env.PORT ? Number(process.env.PORT) : 3001;
const DB_PATH = path.join(__dirname, "records.db");

const ALLOWED_STATUS = new Set(["waiting", "paid", "cancel"]);
const ALLOWED_SHIPPING = new Set(["waiting", "shipped", "hold", "re-sale"]);

function sendJson(res, httpStatus, success, data, message) {
  return res.status(httpStatus).json({
    success,
    data: data ?? null,
    message: message ?? "",
  });
}

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

function isValidDateYYYYMMDD(v) {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function toNumber(v) {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
}

function validateRecordPayload(body) {
  const errors = [];

  const name = body?.name;
  const date = body?.date;
  const code = body?.code;
  const priceRaw = body?.price;
  const status = body?.status;
  const shipping = body?.shipping;

  if (!isNonEmptyString(name)) errors.push("name is required");
  if (!isValidDateYYYYMMDD(date)) errors.push("date is required (YYYY-MM-DD)");
  if (!isNonEmptyString(code)) errors.push("code is required");

  const price = toNumber(priceRaw);
  if (!Number.isFinite(price)) errors.push("price is required (number)");

  if (!isNonEmptyString(status) || !ALLOWED_STATUS.has(status)) {
    errors.push('status is required ("waiting" | "paid" | "cancel")');
  }
  if (!isNonEmptyString(shipping) || !ALLOWED_SHIPPING.has(shipping)) {
    errors.push('shipping is required ("waiting" | "shipped" | "hold" | "re-sale")');
  }

  return {
    ok: errors.length === 0,
    errors,
    record: {
      name: isNonEmptyString(name) ? name.trim() : name,
      date,
      code: isNonEmptyString(code) ? code.trim() : code,
      price,
      status,
      shipping,
    },
  };
}

function ensureSchema(db) {
  db.run(`
    CREATE TABLE IF NOT EXISTS records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      date TEXT NOT NULL,
      code TEXT NOT NULL,
      price REAL NOT NULL,
      status TEXT NOT NULL,
      shipping TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.run(`CREATE INDEX IF NOT EXISTS idx_records_name ON records(name);`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_records_date ON records(date);`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_records_code ON records(code);`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_records_status ON records(status);`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_records_shipping ON records(shipping);`);

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      password_iters INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  db.run(`CREATE INDEX IF NOT EXISTS idx_users_user_id ON users(user_id);`);

  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
  db.run(`CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);`);
}

function loadDatabase(SQL) {
  let db;
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(new Uint8Array(fileBuffer));
  } else {
    db = new SQL.Database();
  }
  ensureSchema(db);
  saveDatabase(db);
  return db;
}

function saveDatabase(db) {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

function rowsFromStmt(stmt) {
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  return rows;
}

function getSingleRow(db, sql, params = {}) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = rowsFromStmt(stmt);
  stmt.free();
  return rows[0] ?? null;
}

function getManyRows(db, sql, params = {}) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = rowsFromStmt(stmt);
  stmt.free();
  return rows;
}

function hashPassword(password, saltBase64, iters) {
  const salt = Buffer.from(saltBase64, "base64");
  const hash = crypto.pbkdf2Sync(password, salt, iters, 32, "sha256");
  return hash.toString("base64");
}

function makePasswordRecord(password) {
  const salt = crypto.randomBytes(16).toString("base64");
  const iters = 120000;
  const hash = hashPassword(password, salt, iters);
  return { salt, iters, hash };
}

function safeEqualBase64(a, b) {
  try {
    const ba = Buffer.from(String(a), "base64");
    const bb = Buffer.from(String(b), "base64");
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

function newToken() {
  return crypto.randomBytes(32).toString("hex");
}

function addDaysIso(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

(async () => {
  const SQL = await initSqlJs({
    locateFile: (file) => path.join(__dirname, "node_modules", "sql.js", "dist", file),
  });
  const db = loadDatabase(SQL);

  const app = express();
  app.use(cors({ origin: "*" }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (req, res) => {
    return sendJson(res, 200, true, { ok: true }, "OK");
  });

  function getAuthToken(req) {
    const h = req.headers.authorization || "";
    const m = /^Bearer\s+(.+)$/i.exec(h);
    return m ? m[1] : null;
  }

  function getAuthedUser(req) {
    const token = getAuthToken(req);
    if (!token) return null;
    const row = getSingleRow(
      db,
      `
      SELECT u.id as id, u.user_id as userId, u.email as email
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = $token
        AND s.expires_at > datetime('now');
      `,
      { $token: token }
    );
    return row || null;
  }

  app.post("/api/auth/signup", (req, res) => {
    try {
      const userId = String(req.body?.userId ?? "").trim();
      const email = String(req.body?.email ?? "").trim();
      const password = String(req.body?.password ?? "");

      if (!userId || !email || !password) {
        return sendJson(res, 400, false, null, "userId, email, password are required");
      }
      if (password.length < 6) {
        return sendJson(res, 400, false, null, "Password must be at least 6 characters");
      }
      if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(userId)) {
        return sendJson(res, 400, false, null, "userId must be 3-32 chars (a-z A-Z 0-9 _ . -)");
      }
      if (!/^\S+@\S+\.\S+$/.test(email)) {
        return sendJson(res, 400, false, null, "Invalid email");
      }

      const existing = getSingleRow(db, `SELECT id FROM users WHERE user_id = $u;`, { $u: userId });
      if (existing) return sendJson(res, 409, false, null, "User ID already exists");

      const pw = makePasswordRecord(password);
      const stmt = db.prepare(
        `INSERT INTO users (user_id, email, password_salt, password_hash, password_iters)
         VALUES ($u, $e, $s, $h, $i);`
      );
      stmt.bind({ $u: userId, $e: email, $s: pw.salt, $h: pw.hash, $i: pw.iters });
      stmt.step();
      stmt.free();

      saveDatabase(db);
      return sendJson(res, 201, true, { userId, email }, "Created");
    } catch (err) {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.post("/api/auth/login", (req, res) => {
    try {
      const userId = String(req.body?.userId ?? "").trim();
      const password = String(req.body?.password ?? "");
      if (!userId || !password) {
        return sendJson(res, 400, false, null, "userId and password are required");
      }

      const user = getSingleRow(
        db,
        `SELECT id, user_id as userId, email, password_salt as salt, password_hash as hash, password_iters as iters
         FROM users WHERE user_id = $u;`,
        { $u: userId }
      );
      if (!user) return sendJson(res, 401, false, null, "Invalid credentials");

      const computed = hashPassword(password, user.salt, Number(user.iters));
      if (!safeEqualBase64(computed, user.hash)) {
        return sendJson(res, 401, false, null, "Invalid credentials");
      }

      const token = newToken();
      const expiresAt = addDaysIso(30);
      const stmt = db.prepare(
        `INSERT INTO sessions (token, user_id, expires_at)
         VALUES ($t, $uid, $exp);`
      );
      stmt.bind({ $t: token, $uid: user.id, $exp: expiresAt });
      stmt.step();
      stmt.free();

      saveDatabase(db);
      return sendJson(
        res,
        200,
        true,
        { token, user: { id: user.id, userId: user.userId, email: user.email } },
        "OK"
      );
    } catch (err) {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.get("/api/auth/me", (req, res) => {
    try {
      const user = getAuthedUser(req);
      if (!user) return sendJson(res, 401, false, null, "Unauthorized");
      return sendJson(res, 200, true, user, "OK");
    } catch {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    try {
      const token = getAuthToken(req);
      if (!token) return sendJson(res, 200, true, { ok: true }, "OK");
      const stmt = db.prepare(`DELETE FROM sessions WHERE token = $t;`);
      stmt.bind({ $t: token });
      stmt.step();
      stmt.free();
      saveDatabase(db);
      return sendJson(res, 200, true, { ok: true }, "OK");
    } catch {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.get("/api/records", (req, res) => {
    try {
      const where = [];
      const params = {};

      if (isNonEmptyString(req.query.name)) {
        where.push("name LIKE $name");
        params.$name = `%${String(req.query.name).trim()}%`;
      }
      if (isNonEmptyString(req.query.status)) {
        const status = String(req.query.status).trim();
        if (!ALLOWED_STATUS.has(status)) {
          return sendJson(res, 400, false, null, "Invalid status filter");
        }
        where.push("status = $status");
        params.$status = status;
      }
      if (isNonEmptyString(req.query.shipping)) {
        const shipping = String(req.query.shipping).trim();
        if (!ALLOWED_SHIPPING.has(shipping)) {
          return sendJson(res, 400, false, null, "Invalid shipping filter");
        }
        where.push("shipping = $shipping");
        params.$shipping = shipping;
      }
      if (isNonEmptyString(req.query.date)) {
        const date = String(req.query.date).trim();
        if (!isValidDateYYYYMMDD(date)) {
          return sendJson(res, 400, false, null, "Invalid date filter (YYYY-MM-DD)");
        }
        where.push("date = $date");
        params.$date = date;
      }
      if (isNonEmptyString(req.query.code)) {
        where.push("code LIKE $code");
        params.$code = `%${String(req.query.code).trim()}%`;
      }

      const sql = `
        SELECT id, name, date, code, price, status, shipping, created_at
        FROM records
        ${where.length ? "WHERE " + where.join(" AND ") : ""}
        ORDER BY id DESC;
      `;

      const data = getManyRows(db, sql, params);
      return sendJson(res, 200, true, data, "OK");
    } catch (err) {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.get("/api/records/:id", (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return sendJson(res, 400, false, null, "Invalid id");
      }

      const row = getSingleRow(
        db,
        `SELECT id, name, date, code, price, status, shipping, created_at FROM records WHERE id = $id;`,
        { $id: id }
      );
      if (!row) return sendJson(res, 404, false, null, "Record not found");
      return sendJson(res, 200, true, row, "OK");
    } catch (err) {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.post("/api/records", (req, res) => {
    try {
      const validation = validateRecordPayload(req.body);
      if (!validation.ok) {
        return sendJson(res, 400, false, { errors: validation.errors }, "Validation failed");
      }

      const { name, date, code, price, status, shipping } = validation.record;

      const stmt = db.prepare(
        `INSERT INTO records (name, date, code, price, status, shipping)
         VALUES ($name, $date, $code, $price, $status, $shipping);`
      );
      stmt.bind({
        $name: name,
        $date: date,
        $code: code,
        $price: price,
        $status: status,
        $shipping: shipping,
      });
      stmt.step();
      stmt.free();

      const inserted = getSingleRow(db, `SELECT last_insert_rowid() as id;`);
      const row = getSingleRow(
        db,
        `SELECT id, name, date, code, price, status, shipping, created_at FROM records WHERE id = $id;`,
        { $id: inserted.id }
      );

      saveDatabase(db);
      return sendJson(res, 201, true, row, "Created");
    } catch (err) {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.put("/api/records/:id", (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return sendJson(res, 400, false, null, "Invalid id");
      }

      const exists = getSingleRow(db, `SELECT id FROM records WHERE id = $id;`, { $id: id });
      if (!exists) return sendJson(res, 404, false, null, "Record not found");

      const validation = validateRecordPayload(req.body);
      if (!validation.ok) {
        return sendJson(res, 400, false, { errors: validation.errors }, "Validation failed");
      }

      const { name, date, code, price, status, shipping } = validation.record;

      const stmt = db.prepare(
        `UPDATE records
         SET name = $name, date = $date, code = $code, price = $price, status = $status, shipping = $shipping
         WHERE id = $id;`
      );
      stmt.bind({
        $id: id,
        $name: name,
        $date: date,
        $code: code,
        $price: price,
        $status: status,
        $shipping: shipping,
      });
      stmt.step();
      stmt.free();

      const row = getSingleRow(
        db,
        `SELECT id, name, date, code, price, status, shipping, created_at FROM records WHERE id = $id;`,
        { $id: id }
      );

      saveDatabase(db);
      return sendJson(res, 200, true, row, "Updated");
    } catch (err) {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.delete("/api/records/:id", (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return sendJson(res, 400, false, null, "Invalid id");
      }

      const exists = getSingleRow(db, `SELECT id FROM records WHERE id = $id;`, { $id: id });
      if (!exists) return sendJson(res, 404, false, null, "Record not found");

      const stmt = db.prepare(`DELETE FROM records WHERE id = $id;`);
      stmt.bind({ $id: id });
      stmt.step();
      stmt.free();

      saveDatabase(db);
      return sendJson(res, 200, true, { id }, "Deleted");
    } catch (err) {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.get("/api/summary", (req, res) => {
    try {
      const total = getSingleRow(db, `SELECT COUNT(*) as c FROM records;`)?.c ?? 0;
      const paid = getSingleRow(db, `SELECT COUNT(*) as c FROM records WHERE status = 'paid';`)?.c ?? 0;
      const waiting = getSingleRow(db, `SELECT COUNT(*) as c FROM records WHERE status = 'waiting';`)?.c ?? 0;
      const cancelled =
        getSingleRow(db, `SELECT COUNT(*) as c FROM records WHERE status = 'cancel';`)?.c ?? 0;
      const shipped =
        getSingleRow(db, `SELECT COUNT(*) as c FROM records WHERE shipping = 'shipped';`)?.c ?? 0;

      return sendJson(
        res,
        200,
        true,
        { total, paid, waiting, cancelled, shipped },
        "OK"
      );
    } catch (err) {
      return sendJson(res, 500, false, null, "Server error");
    }
  });

  app.use((req, res) => sendJson(res, 404, false, null, "Not found"));

  app.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`Browniech3rry API running on http://localhost:${PORT}`);
  });
})();

