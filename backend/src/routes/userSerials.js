const express = require('express');
const { pool } = require('../utils/db');

function mapStatus(statusValue) {
  // 1=生效, 0=失效
  if (statusValue === 1) return { value: 1, label: '生效' };
  if (statusValue === 0) return { value: 0, label: '失效' };
  return { value: statusValue, label: null };
}

const router = express.Router();

// 用户查询：查得到则 found=true；查不到则 found=false
router.get('/api/user/serials/:serialNumber', async (req, res) => {
  const serialNumber = String(req.params.serialNumber || '').trim();
  if (!serialNumber) return res.status(400).json({ error: 'INVALID_SERIAL_NUMBER' });

  const [rows] = await pool.query(
    `
      SELECT serial_number, is_valid, status, holder_name, activated_at
      FROM serial_numbers
      WHERE serial_number = ?
      LIMIT 1
    `,
    [serialNumber]
  );

  if (rows.length === 0) {
    return res.json({
      serialNumber,
      found: false,
      authenticity: false,
      activatedAt: null,
      statusValue: null,
      statusLabel: null,
      holderName: null,
    });
  }

  const r = rows[0];
  const authenticity = r.is_valid === 1;
  const st = mapStatus(r.status);

  return res.json({
    serialNumber: r.serial_number,
    found: true,
    authenticity,
    activatedAt: r.activated_at,
    statusValue: st.value,
    statusLabel: st.label,
    status: st, // 兼容：保留原结构，前端若已按对象使用也不会影响
    holderName: r.holder_name,
  });
});

module.exports = { userSerialsRouter: router };

