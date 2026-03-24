const express = require('express');
const { pool } = require('../utils/db');
const { requireAdminAuth } = require('../middleware/authAdmin');

function mapStatus(statusValue) {
  // 1=生效, 0=失效
  if (statusValue === 1) return { value: 1, label: '生效' };
  if (statusValue === 0) return { value: 0, label: '失效' };
  return { value: statusValue, label: null };
}

function normalizeSerialNumber(v) {
  return String(v || '').trim();
}

const router = express.Router();
// 只拦截“序列号”相关的接口，避免把其它 `/api/admin/*` 路由拦截导致 404
router.use('/api/admin/serials', requireAdminAuth);

// 管理员新增序列号
router.post('/api/admin/serials', async (req, res) => {
  const { serial_number, holder_name, status, is_valid } = req.body || {};
  const serialNumber = normalizeSerialNumber(serial_number);

  if (!serialNumber) return res.status(400).json({ error: 'MISSING_SERIAL_NUMBER' });

  const statusValue = status === undefined || status === null ? 1 : Number(status);
  if (![0, 1].includes(statusValue)) return res.status(400).json({ error: 'INVALID_STATUS' });

  const isValidValue = is_valid === undefined || is_valid === null ? 1 : Number(is_valid);
  if (![0, 1].includes(isValidValue)) return res.status(400).json({ error: 'INVALID_IS_VALID' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [insertResult] = await conn.query(
      `
        INSERT INTO serial_numbers (serial_number, holder_name, status, is_valid)
        VALUES (?, ?, ?, ?)
      `,
      [serialNumber, holder_name ?? null, statusValue, isValidValue]
    );

    await conn.query(
      `
        INSERT INTO operation_logs (admin_id, operation_type, serial_number)
        VALUES (?, 'ADD', ?)
      `,
      [req.admin.id, serialNumber]
    );

    await conn.commit();
    return res.status(201).json({
      id: insertResult.insertId,
      serialNumber,
      statusValue,
      statusLabel: mapStatus(statusValue).label,
      isValid: isValidValue === 1,
    });
  } catch (err) {
    await conn.rollback();
    // 常见是重复序列号（unique constraint）
    if (String(err?.message || '').toLowerCase().includes('duplicate')) {
      return res.status(409).json({ error: 'SERIAL_NUMBER_ALREADY_EXISTS' });
    }
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  } finally {
    conn.release();
  }
});

// 管理员获取序列号列表（用于后台管理页面）
router.get('/api/admin/serials', async (req, res) => {
  const serialNumber = normalizeSerialNumber(req.query.serialNumber);
  const status = req.query.status === undefined ? undefined : Number(req.query.status);

  const params = [];
  const where = [];
  if (serialNumber) {
    where.push('serial_number = ?');
    params.push(serialNumber);
  }
  if (status !== undefined && !Number.isNaN(status) && [0, 1].includes(status)) {
    where.push('status = ?');
    params.push(status);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [rows] = await pool.query(
    `
      SELECT serial_number, holder_name, is_valid, status, activated_at
      FROM serial_numbers
      ${whereSql}
      ORDER BY id DESC
      LIMIT 200
    `,
    params
  );

  return res.json({
    items: rows.map((r) => ({
      serialNumber: r.serial_number,
      holderName: r.holder_name,
      isValid: r.is_valid === 1,
      statusValue: Number(r.status),
      statusLabel: mapStatus(r.status).label,
      status: mapStatus(r.status), // 兼容：保留原结构
      activatedAt: r.activated_at,
    })),
  });
});

// 管理员修改序列号状态
router.put('/api/admin/serials/:serialNumber/status', async (req, res) => {
  const serialNumber = normalizeSerialNumber(req.params.serialNumber);
  if (!serialNumber) return res.status(400).json({ error: 'INVALID_SERIAL_NUMBER' });

  const { status } = req.body || {};
  const statusValue = status === undefined || status === null ? undefined : Number(status);
  if (![0, 1].includes(statusValue)) return res.status(400).json({ error: 'INVALID_STATUS' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [updateResult] = await conn.query(
      `
        UPDATE serial_numbers
        SET status = ?
        WHERE serial_number = ?
      `,
      [statusValue, serialNumber]
    );

    if (updateResult.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'SERIAL_NUMBER_NOT_FOUND' });
    }

    await conn.query(
      `
        INSERT INTO operation_logs (admin_id, operation_type, serial_number)
        VALUES (?, 'UPDATE', ?)
      `,
      [req.admin.id, serialNumber]
    );

    await conn.commit();
    const st = mapStatus(statusValue);
    return res.json({ serialNumber, statusValue: st.value, statusLabel: st.label, status: st });
  } catch (err) {
    await conn.rollback();
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  } finally {
    conn.release();
  }
});

// 管理员删除序列号
router.delete('/api/admin/serials/:serialNumber', async (req, res) => {
  const serialNumber = normalizeSerialNumber(req.params.serialNumber);
  if (!serialNumber) return res.status(400).json({ error: 'INVALID_SERIAL_NUMBER' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [deleteResult] = await conn.query(
      'DELETE FROM serial_numbers WHERE serial_number = ?',
      [serialNumber]
    );

    if (deleteResult.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'SERIAL_NUMBER_NOT_FOUND' });
    }

    await conn.query(
      `
        INSERT INTO operation_logs (admin_id, operation_type, serial_number)
        VALUES (?, 'DELETE', ?)
      `,
      [req.admin.id, serialNumber]
    );

    await conn.commit();
    return res.json({ deleted: true, serialNumber });
  } catch (err) {
    await conn.rollback();
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  } finally {
    conn.release();
  }
});

module.exports = { adminSerialsRouter: router };

