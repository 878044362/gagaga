const express = require('express');

const { pool } = require('../utils/db');
const { requireAdminAuth } = require('../middleware/authAdmin');

const router = express.Router();

router.get('/api/meeting-types', async (_req, res) => {
  const [rows] = await pool.query('SELECT id, name, sort_order FROM meeting_types ORDER BY sort_order ASC, id ASC');
  return res.json({ items: rows });
});

// 管理员维护会议类型
router.get('/api/admin/meeting-types', requireAdminAuth, async (_req, res) => {
  const [rows] = await pool.query('SELECT id, name, sort_order FROM meeting_types ORDER BY sort_order ASC, id ASC');
  return res.json({ items: rows });
});

router.post('/api/admin/meeting-types', requireAdminAuth, async (req, res) => {
  const { name, sort_order } = req.body || {};
  const n = String(name || '').trim();
  if (!n) return res.status(400).json({ error: 'MISSING_NAME' });

  const so = sort_order === undefined || sort_order === null ? 1 : Number(sort_order);
  if (!Number.isFinite(so)) return res.status(400).json({ error: 'INVALID_SORT_ORDER' });

  try {
    const [ins] = await pool.query(
      'INSERT INTO meeting_types (name, sort_order) VALUES (?, ?)',
      [n, Math.trunc(so)]
    );
    return res.status(201).json({ id: ins.insertId });
  } catch (err) {
    if (String(err?.message || '').toLowerCase().includes('duplicate')) {
      return res.status(409).json({ error: 'MEETING_TYPE_ALREADY_EXISTS' });
    }
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  }
});

router.put('/api/admin/meeting-types/:id', requireAdminAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'INVALID_ID' });

  const { name, sort_order } = req.body || {};
  const n = String(name || '').trim();
  if (!n) return res.status(400).json({ error: 'MISSING_NAME' });

  const so = sort_order === undefined || sort_order === null ? 1 : Number(sort_order);
  if (!Number.isFinite(so)) return res.status(400).json({ error: 'INVALID_SORT_ORDER' });

  const [upd] = await pool.query(
    'UPDATE meeting_types SET name = ?, sort_order = ? WHERE id = ?',
    [n, Math.trunc(so), Math.trunc(id)]
  );
  if (upd.affectedRows === 0) return res.status(404).json({ error: 'MEETING_TYPE_NOT_FOUND' });
  return res.json({ updated: true, id: Math.trunc(id) });
});

router.delete('/api/admin/meeting-types/:id', requireAdminAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'INVALID_ID' });

  // 简化处理：先判断是否已有会议引用，避免直接删除导致孤儿数据（不做外键约束）
  const [meetRows] = await pool.query('SELECT id FROM meetings WHERE meeting_type_id = ? LIMIT 1', [Math.trunc(id)]);
  if (meetRows.length) return res.status(409).json({ error: 'MEETING_TYPE_IN_USE' });

  const [del] = await pool.query('DELETE FROM meeting_types WHERE id = ?', [Math.trunc(id)]);
  if (del.affectedRows === 0) return res.status(404).json({ error: 'MEETING_TYPE_NOT_FOUND' });
  return res.json({ deleted: true, id: Math.trunc(id) });
});

module.exports = { meetingTypesRouter: router };

