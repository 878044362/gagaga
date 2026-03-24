const express = require('express');

const { pool } = require('../utils/db');
const { requireAdminAuth } = require('../middleware/authAdmin');
const { requireEmployeeAuth } = require('../middleware/authEmployee');
const { upload } = require('../utils/certificateUpload');

function parseIntStrict(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parseAwardTime(v) {
  const s = String(v || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return s;
}

function normalizeLevelId(levelId) {
  const id = parseIntStrict(levelId);
  if (!id) return null;
  // level_id 对应：1-国际级 ... 6-院级（前端也会用这个枚举）
  if (id < 1 || id > 6) return null;
  return id;
}

const router = express.Router();

// 员工：只读查看团体奖项
router.get('/api/group-awards', requireEmployeeAuth, async (req, res) => {
  const levelId = normalizeLevelId(req.query.levelId);
  const params = [];
  const where = [];
  if (levelId) {
    where.push('ga.level_id = ?');
    params.push(levelId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [rows] = await pool.query(
    `
      SELECT ga.id,
             ga.level_id,
             al.name AS level_name,
             ga.award_time,
             ga.award_name,
             ga.certificate_path
      FROM group_awards ga
      JOIN award_levels al ON al.id = ga.level_id
      ${whereSql}
      ORDER BY al.sort_order ASC, ga.award_time DESC, ga.id DESC
      LIMIT 500
    `,
    params
  );

  return res.json({ items: rows });
});

// 领导：管理团体奖项
router.get('/api/admin/group-awards', requireAdminAuth, async (req, res) => {
  const levelId = normalizeLevelId(req.query.levelId);
  const params = [];
  const where = [];
  if (levelId) {
    where.push('ga.level_id = ?');
    params.push(levelId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [rows] = await pool.query(
    `
      SELECT ga.id,
             ga.level_id,
             al.name AS level_name,
             ga.award_time,
             ga.award_name,
             ga.certificate_path,
             ga.created_at,
             ga.created_by_admin_id
      FROM group_awards ga
      JOIN award_levels al ON al.id = ga.level_id
      ${whereSql}
      ORDER BY al.sort_order ASC, ga.award_time DESC, ga.id DESC
      LIMIT 500
    `,
    params
  );

  return res.json({ items: rows });
});

router.post('/api/admin/group-awards', requireAdminAuth, upload.single('certificate'), async (req, res) => {
  const { level_id, award_time, award_name } = req.body || {};
  const levelId = normalizeLevelId(level_id);
  const at = parseAwardTime(award_time);
  const an = String(award_name || '').trim();

  if (!levelId) return res.status(400).json({ error: 'INVALID_LEVEL_ID' });
  if (!at) return res.status(400).json({ error: 'INVALID_AWARD_TIME' });
  if (!an) return res.status(400).json({ error: 'MISSING_AWARD_NAME' });
  if (!req.file) return res.status(400).json({ error: 'MISSING_CERTIFICATE_FILE' });

  const certificatePath = req.file.filename;

  const [result] = await pool.query(
    `
      INSERT INTO group_awards (level_id, award_time, award_name, certificate_path, created_by_admin_id)
      VALUES (?, ?, ?, ?, ?)
    `,
    [levelId, at, an, certificatePath, req.admin.id]
  );

  return res.status(201).json({ id: result.insertId });
});

router.put('/api/admin/group-awards/:id', requireAdminAuth, upload.single('certificate'), async (req, res) => {
  const awardId = parseIntStrict(req.params.id);
  if (!awardId) return res.status(400).json({ error: 'INVALID_ID' });

  const { level_id, award_time, award_name } = req.body || {};
  const levelId = normalizeLevelId(level_id);
  const at = parseAwardTime(award_time);
  const an = String(award_name || '').trim();

  if (!levelId) return res.status(400).json({ error: 'INVALID_LEVEL_ID' });
  if (!at) return res.status(400).json({ error: 'INVALID_AWARD_TIME' });
  if (!an) return res.status(400).json({ error: 'MISSING_AWARD_NAME' });
  if (!req.file) return res.status(400).json({ error: 'MISSING_CERTIFICATE_FILE' });

  const certificatePath = req.file.filename;

  const [updateResult] = await pool.query(
    `
      UPDATE group_awards
      SET level_id = ?,
          award_time = ?,
          award_name = ?,
          certificate_path = ?
      WHERE id = ?
    `,
    [levelId, at, an, certificatePath, awardId]
  );

  if (updateResult.affectedRows === 0) return res.status(404).json({ error: 'GROUP_AWARD_NOT_FOUND' });
  return res.json({ updated: true, id: awardId });
});

router.delete('/api/admin/group-awards/:id', requireAdminAuth, async (req, res) => {
  const awardId = parseIntStrict(req.params.id);
  if (!awardId) return res.status(400).json({ error: 'INVALID_ID' });

  const [deleteResult] = await pool.query('DELETE FROM group_awards WHERE id = ?', [awardId]);
  if (deleteResult.affectedRows === 0) return res.status(404).json({ error: 'GROUP_AWARD_NOT_FOUND' });
  return res.json({ deleted: true, id: awardId });
});

module.exports = { groupAwardsRouter: router };

