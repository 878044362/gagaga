const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { config } = require('../config');
const { pool } = require('../utils/db');

const router = express.Router();

router.post('/api/employee/login', async (req, res) => {
  const { username, name, password } = req.body || {};
  if (!password) return res.status(400).json({ error: 'MISSING_PASSWORD' });

  const key = String(username ?? name ?? '').trim();
  if (!key) return res.status(400).json({ error: 'MISSING_USERNAME_OR_NAME' });

  const [rows] = await pool.query(
    `
      SELECT id, name, username, password_hash, is_active
      FROM employees
      WHERE username = ? OR name = ?
      LIMIT 1
    `,
    [key, key]
  );

  if (rows.length === 0) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
  const employee = rows[0];

  if (employee.is_active !== 1) return res.status(403).json({ error: 'EMPLOYEE_DISABLED' });

  const ok = await bcrypt.compare(String(password), employee.password_hash);
  if (!ok) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });

  const token = jwt.sign(
    { employeeId: employee.id, name: employee.name },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );

  return res.json({
    token,
    employee: { id: employee.id, name: employee.name, username: employee.username },
  });
});

module.exports = { employeeAuthRouter: router };

