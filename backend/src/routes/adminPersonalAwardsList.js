const express = require('express');

const { pool } = require('../utils/db');
const { requireAdminAuth } = require('../middleware/authAdmin');

function parseIntStrict(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function normalizeLevelId(levelId) {
  const id = parseIntStrict(levelId);
  if (!id) return null;
  if (id < 1 || id > 6) return null;
  return id;
}

const router = express.Router();

// 挂载在 app.use('/api/admin', router) 下，完整路径为 GET /api/admin/personal-awards
router.get('/personal-awards', requireAdminAuth, async (req, res) => {
  try {
    const levelId = normalizeLevelId(req.query.levelId);
    const q = String(req.query.q || req.query.keyword || '').trim();

    const params = [];
    const where = ['pa.deleted_at IS NULL'];
    if (levelId) {
      where.push('pa.level_id = ?');
      params.push(levelId);
    }
    if (q) {
      where.push('(e.name LIKE ? OR e.username LIKE ? OR pa.award_name LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [rows] = await pool.query(
      `
        SELECT pa.id,
               pa.employee_id,
               e.name AS employee_name,
               e.username AS employee_username,
               pa.level_id,
               al.name AS level_name,
               pa.award_time,
               pa.award_name,
               pa.certificate_path,
               pa.created_at
        FROM personal_awards pa
        JOIN employees e ON e.id = pa.employee_id
        JOIN award_levels al ON al.id = pa.level_id
        ${whereSql}
        ORDER BY e.name ASC, al.sort_order ASC, pa.award_time DESC, pa.id DESC
        LIMIT 2000
      `,
      params
    );

    return res.json({ items: rows });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[GET /api/admin/personal-awards]', err);
    return res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR',
      message: err && err.message ? String(err.message) : 'unknown',
    });
  }
});

module.exports = { adminPersonalAwardsListRouter: router };
