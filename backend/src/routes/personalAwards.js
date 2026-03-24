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
  if (id < 1 || id > 6) return null;
  return id;
}

const router = express.Router();

// 员工：个人奖项查看/提交
router.use('/api/employee', requireEmployeeAuth);

router.get('/api/employee/personal-awards', async (req, res) => {
  const employeeId = req.employee.id;
  const [rows] = await pool.query(
    `
      SELECT pa.id,
             pa.employee_id,
             pa.level_id,
             al.name AS level_name,
             pa.award_time,
             pa.award_name,
             pa.certificate_path,
             pa.created_at
      FROM personal_awards pa
      JOIN award_levels al ON al.id = pa.level_id
      WHERE pa.employee_id = ?
        AND pa.deleted_at IS NULL
      ORDER BY al.sort_order ASC, pa.award_time DESC, pa.id DESC
    `,
    [employeeId]
  );

  return res.json({ items: rows });
});

router.get('/api/employee/personal-award-submissions', async (req, res) => {
  const employeeId = req.employee.id;
  const status = String(req.query.status || 'pending').trim();
  if (!['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'INVALID_STATUS' });

  const [rows] = await pool.query(
    `
      SELECT s.id,
             s.employee_id,
             s.submission_type,
             s.target_award_id,
             s.level_id,
             al.name AS level_name,
             s.award_time,
             s.award_name,
             s.certificate_path,
             s.status,
             s.rejection_reason,
             s.reviewed_at,
             s.created_at
      FROM personal_award_submissions s
      JOIN award_levels al ON al.id = s.level_id
      WHERE s.employee_id = ?
        AND s.status = ?
      ORDER BY s.created_at DESC
      LIMIT 200
    `,
    [employeeId, status]
  );

  return res.json({ items: rows });
});

router.post(
  '/api/employee/personal-award-submissions',
  upload.single('certificate'),
  async (req, res) => {
    const employeeId = req.employee.id;
    const {
      submission_type,
      level_id,
      award_time,
      award_name,
      target_award_id,
    } = req.body || {};

    const st = String(submission_type || '').trim();
    if (!['create', 'update', 'delete'].includes(st)) return res.status(400).json({ error: 'INVALID_SUBMISSION_TYPE' });

    if (st === 'delete') {
      const targetId = parseIntStrict(target_award_id);
      if (!targetId) return res.status(400).json({ error: 'MISSING_TARGET_AWARD_ID' });

      // 规则升级：允许同一员工并行存在多条 pending，但避免对“同一目标奖项”重复提交
      const [pendingRows] = await pool.query(
        `
          SELECT id
          FROM personal_award_submissions
          WHERE employee_id = ?
            AND status = 'pending'
            AND target_award_id = ?
          LIMIT 1
        `,
        [employeeId, targetId]
      );
      if (pendingRows.length) return res.status(409).json({ error: 'PENDING_SUBMISSION_EXISTS_FOR_TARGET', id: pendingRows[0].id });

      const [awardRows] = await pool.query(
        `
          SELECT id, level_id, award_time, award_name
          FROM personal_awards
          WHERE id = ?
            AND employee_id = ?
            AND deleted_at IS NULL
          LIMIT 1
        `,
        [targetId, employeeId]
      );
      if (awardRows.length === 0) return res.status(404).json({ error: 'TARGET_AWARD_NOT_FOUND' });

      const a = awardRows[0];

      const [ins] = await pool.query(
        `
          INSERT INTO personal_award_submissions
            (employee_id, submission_type, target_award_id, level_id, award_time, award_name, certificate_path, status)
          VALUES (?, 'delete', ?, ?, ?, ?, NULL, 'pending')
        `,
        [employeeId, targetId, a.level_id, a.award_time, a.award_name]
      );

      return res.status(201).json({ submissionId: ins.insertId, status: 'pending' });
    }

    const levelId = normalizeLevelId(level_id);
    const at = parseAwardTime(award_time);
    const an = String(award_name || '').trim();
    if (!levelId) return res.status(400).json({ error: 'INVALID_LEVEL_ID' });
    if (!at) return res.status(400).json({ error: 'INVALID_AWARD_TIME' });
    if (!an) return res.status(400).json({ error: 'MISSING_AWARD_NAME' });

    if (!req.file) return res.status(400).json({ error: 'MISSING_CERTIFICATE_FILE' });
    const certificatePath = req.file.filename;

    let targetId = null;
    if (st === 'update') {
      targetId = parseIntStrict(target_award_id);
      if (!targetId) return res.status(400).json({ error: 'MISSING_TARGET_AWARD_ID' });

      // update 同样避免对同一目标奖项重复提交
      const [pendingRows] = await pool.query(
        `
          SELECT id
          FROM personal_award_submissions
          WHERE employee_id = ?
            AND status = 'pending'
            AND target_award_id = ?
          LIMIT 1
        `,
        [employeeId, targetId]
      );
      if (pendingRows.length) return res.status(409).json({ error: 'PENDING_SUBMISSION_EXISTS_FOR_TARGET', id: pendingRows[0].id });

      const [awardRows] = await pool.query(
        `
          SELECT id
          FROM personal_awards
          WHERE id = ?
            AND employee_id = ?
            AND deleted_at IS NULL
          LIMIT 1
        `,
        [targetId, employeeId]
      );
      if (awardRows.length === 0) return res.status(404).json({ error: 'TARGET_AWARD_NOT_FOUND' });
    }

    const [ins] = await pool.query(
      `
        INSERT INTO personal_award_submissions
          (employee_id, submission_type, target_award_id, level_id, award_time, award_name, certificate_path, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
      `,
      [employeeId, st, targetId, levelId, at, an, certificatePath]
    );

    return res.status(201).json({ submissionId: ins.insertId, status: 'pending' });
  }
);

// 领导：全员个人奖项列表已迁移到 routes/adminPersonalAwardsList.js（app.use('/api/admin', ...)）

// 领导：审核个人奖项提交
router.get('/api/admin/personal-award-submissions', requireAdminAuth, async (req, res) => {
  const status = String(req.query.status || 'pending').trim();
  if (!['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'INVALID_STATUS' });

  const [rows] = await pool.query(
    `
      SELECT s.id,
             s.employee_id,
             e.name AS employee_name,
             s.submission_type,
             s.target_award_id,
             s.level_id,
             al.name AS level_name,
             s.award_time,
             s.award_name,
             s.certificate_path,
             s.status,
             s.rejection_reason,
             s.reviewed_at,
             s.created_at
      FROM personal_award_submissions s
      JOIN employees e ON e.id = s.employee_id
      JOIN award_levels al ON al.id = s.level_id
      WHERE s.status = ?
      ORDER BY s.created_at DESC
      LIMIT 500
    `,
    [status]
  );

  return res.json({ items: rows });
});

router.post('/api/admin/personal-award-submissions/:id/approve', requireAdminAuth, async (req, res) => {
  const submissionId = parseIntStrict(req.params.id);
  if (!submissionId) return res.status(400).json({ error: 'INVALID_ID' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `
        SELECT *
        FROM personal_award_submissions
        WHERE id = ?
          AND status = 'pending'
        LIMIT 1
      `,
      [submissionId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'SUBMISSION_NOT_FOUND' });
    }

    const s = rows[0];

    if (s.submission_type === 'create') {
      await conn.query(
        `
          INSERT INTO personal_awards (employee_id, level_id, award_time, award_name, certificate_path)
          VALUES (?, ?, ?, ?, ?)
        `,
        [s.employee_id, s.level_id, s.award_time, s.award_name, s.certificate_path]
      );
    } else if (s.submission_type === 'update') {
      const [upd] = await conn.query(
        `
          UPDATE personal_awards
          SET level_id = ?,
              award_time = ?,
              award_name = ?,
              certificate_path = ?,
              deleted_at = NULL
          WHERE id = ?
            AND employee_id = ?
            AND deleted_at IS NULL
        `,
        [s.level_id, s.award_time, s.award_name, s.certificate_path, s.target_award_id, s.employee_id]
      );
      if (upd.affectedRows === 0) {
        await conn.rollback();
        return res.status(404).json({ error: 'TARGET_AWARD_NOT_FOUND' });
      }
    } else if (s.submission_type === 'delete') {
      const [upd] = await conn.query(
        `
          UPDATE personal_awards
          SET deleted_at = NOW()
          WHERE id = ?
            AND employee_id = ?
            AND deleted_at IS NULL
        `,
        [s.target_award_id, s.employee_id]
      );
      if (upd.affectedRows === 0) {
        await conn.rollback();
        return res.status(404).json({ error: 'TARGET_AWARD_NOT_FOUND' });
      }
    } else {
      await conn.rollback();
      return res.status(400).json({ error: 'INVALID_SUBMISSION_TYPE' });
    }

    await conn.query(
      `
        UPDATE personal_award_submissions
        SET status = 'approved',
            reviewed_by_admin_id = ?,
            reviewed_at = NOW(),
            rejection_reason = NULL
        WHERE id = ?
      `,
      [req.admin.id, submissionId]
    );

    await conn.commit();
    return res.json({ approved: true, submissionId });
  } catch (err) {
    await conn.rollback();
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  } finally {
    conn.release();
  }
});

router.post('/api/admin/personal-award-submissions/:id/reject', requireAdminAuth, async (req, res) => {
  const submissionId = parseIntStrict(req.params.id);
  if (!submissionId) return res.status(400).json({ error: 'INVALID_ID' });

  const { rejection_reason } = req.body || {};
  const reason = rejection_reason ? String(rejection_reason).slice(0, 500) : null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `
        SELECT id
        FROM personal_award_submissions
        WHERE id = ?
          AND status = 'pending'
        LIMIT 1
      `,
      [submissionId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: 'SUBMISSION_NOT_FOUND' });
    }

    await conn.query(
      `
        UPDATE personal_award_submissions
        SET status = 'rejected',
            reviewed_by_admin_id = ?,
            reviewed_at = NOW(),
            rejection_reason = ?
        WHERE id = ?
      `,
      [req.admin.id, reason, submissionId]
    );

    await conn.commit();
    return res.json({ rejected: true, submissionId });
  } catch (err) {
    await conn.rollback();
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  } finally {
    conn.release();
  }
});

module.exports = { personalAwardsRouter: router };

