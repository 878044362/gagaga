const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { config } = require('../config');
const { findAdminByUsername, verifyAdminPassword } = require('../utils/db');

const router = express.Router();

router.post('/api/admin/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'MISSING_USERNAME_OR_PASSWORD' });

  const admin = await findAdminByUsername(String(username).trim());
  if (!admin) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });

  const ok = await verifyAdminPassword(admin, String(password));
  if (!ok) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });

  const token = jwt.sign(
    { adminId: admin.id, username: admin.username },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );

  return res.json({ token, admin: { id: admin.id, username: admin.username } });
});

module.exports = { adminAuthRouter: router };

