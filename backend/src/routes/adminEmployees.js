const express = require('express');
const bcrypt = require('bcryptjs');

const { pool } = require('../utils/db');
const { requireAdminAuth } = require('../middleware/authAdmin');

function parseIntStrict(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

const router = express.Router();

router.get('/api/admin/employees', requireAdminAuth, async (req, res) => {
  const [rows] = await pool.query(
    `
      SELECT id, name, username, is_active, created_at
      FROM employees
      ORDER BY created_at DESC
      LIMIT 500
    `
  );
  return res.json({ items: rows });
});

router.post('/api/admin/employees', requireAdminAuth, async (req, res) => {
  const { name, username, password } = req.body || {};
  const n = String(name || '').trim();
  const u = String(username ?? name ?? '').trim();
  const p = String(password || '');

  if (!n) return res.status(400).json({ error: 'MISSING_NAME' });
  if (!u) return res.status(400).json({ error: 'MISSING_USERNAME' });
  if (!p) return res.status(400).json({ error: 'MISSING_PASSWORD' });
  if (p.length < 6) return res.status(400).json({ error: 'PASSWORD_TOO_SHORT' });

  const password_hash = await bcrypt.hash(p, 10);

  try {
    const [ins] = await pool.query(
      `
        INSERT INTO employees (name, username, password_hash, is_active)
        VALUES (?, ?, ?, 1)
      `,
      [n, u, password_hash]
    );
    return res.status(201).json({ id: ins.insertId, name: n, username: u });
  } catch (err) {
    if (String(err?.message || '').toLowerCase().includes('duplicate')) {
      return res.status(409).json({ error: 'EMPLOYEE_ALREADY_EXISTS' });
    }
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  }
});

// 禁用员工（不删除，避免破坏已审核/已敲定的数据关联）
router.delete('/api/admin/employees/:id', requireAdminAuth, async (req, res) => {
  const employeeId = parseIntStrict(req.params.id);
  if (!employeeId) return res.status(400).json({ error: 'INVALID_ID' });

  const [result] = await pool.query('UPDATE employees SET is_active = 0 WHERE id = ?', [employeeId]);
  if (result.affectedRows === 0) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
  return res.json({ disabled: true, id: employeeId });
});

module.exports = { adminEmployeesRouter: router };

