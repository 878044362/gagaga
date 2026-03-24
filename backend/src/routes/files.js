const express = require('express');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');

const { config } = require('../config');
const { pool } = require('../utils/db');
const { uploadsDir, ensureUploadsDir } = require('../utils/certificateUpload');

const router = express.Router();

/** 证书等奖项文件在 uploads 根目录；会议附件在 uploads/meetings（DB 仅存文件名） */
function resolveUploadDiskPath(basenameOnly) {
  const rootPath = path.join(uploadsDir, basenameOnly);
  if (fs.existsSync(rootPath)) return rootPath;
  const meetingPath = path.join(uploadsDir, 'meetings', basenameOnly);
  if (fs.existsSync(meetingPath)) return meetingPath;
  return null;
}

function getBearerToken(req) {
  const auth = req.headers.authorization || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}

async function canEmployeeAccessCertificate(employeeId, certificatePath) {
  // 1) 允许：已敲定个人奖项证书（personal_awards）
  const [personalRows] = await pool.query(
    `
      SELECT id
      FROM personal_awards
      WHERE employee_id = ?
        AND certificate_path = ?
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [employeeId, certificatePath]
  );
  if (personalRows.length) return true;

  // 2) 允许：个人奖项提交（personal_award_submissions，pending/rejected）
  const [subRows] = await pool.query(
    `
      SELECT id
      FROM personal_award_submissions
      WHERE employee_id = ?
        AND certificate_path = ?
      LIMIT 1
    `,
    [employeeId, certificatePath]
  );
  if (subRows.length) return true;

  // 3) 允许：团体奖项证书（group_awards）
  const [groupRows] = await pool.query(
    `
      SELECT id
      FROM group_awards
      WHERE certificate_path = ?
      LIMIT 1
    `,
    [certificatePath]
  );
  if (groupRows.length) return true;

  // 4) 允许：会议台账附件（会议照片/签到表）
  const [meetingRows] = await pool.query(
    `
      SELECT id
      FROM meeting_attachments
      WHERE file_path = ?
      LIMIT 1
    `,
    [certificatePath]
  );
  if (meetingRows.length) return true;

  return false;
}

router.get('/api/files/:certificatePath', async (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'UNAUTHORIZED' });

  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret);
  } catch {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }

  const certificatePath = String(req.params.certificatePath || '').trim();
  // 只允许文件名，不允许路径穿越（避免包含 / 或 \）
  if (!certificatePath || certificatePath.includes('/') || certificatePath.includes('\\')) {
    return res.status(400).json({ error: 'INVALID_CERTIFICATE_PATH' });
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(certificatePath)) {
    return res.status(400).json({ error: 'INVALID_CERTIFICATE_PATH' });
  }

  ensureUploadsDir();

  if (payload.adminId) {
    const filePath = resolveUploadDiskPath(certificatePath);
    if (!filePath) return res.status(404).json({ error: 'FILE_NOT_FOUND' });
    return res.sendFile(filePath);
  }

  if (!payload.employeeId) return res.status(403).json({ error: 'FORBIDDEN' });

  const ok = await canEmployeeAccessCertificate(payload.employeeId, certificatePath);
  if (!ok) return res.status(403).json({ error: 'FORBIDDEN' });

  const filePath = resolveUploadDiskPath(certificatePath);
  if (!filePath) return res.status(404).json({ error: 'FILE_NOT_FOUND' });
  return res.sendFile(filePath);
});

module.exports = { filesRouter: router };

