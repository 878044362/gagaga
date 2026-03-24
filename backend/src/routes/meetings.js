const express = require('express');
const path = require('path');
const fs = require('fs');

const { pool } = require('../utils/db');
const { requireAdminAuth } = require('../middleware/authAdmin');
const { requireAuthAny } = require('../middleware/authAny');
const { uploadMeetingFields } = require('../utils/meetingUpload');
const { uploadsDir } = require('../utils/certificateUpload');

const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  ImageRun,
  AlignmentType,
  HeadingLevel,
} = require('docx');

/** 与响应头、/health 一致，用于确认是否连上当前代码的后端 */
const MEETING_WORD_EXPORT_BUILD_ID = 'embedded-images-v2';

function parseDateOnly(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 00:00:00`;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return s.replace('T', ' ').replace('Z', '');
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/** mysql2 对 DATETIME 常返回 JS Date，不能 String().slice(0,10)（会变成 “Sun Mar 22”） */
function formatSqlDateAsYMD(value) {
  if (value == null || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(value);
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  return '';
}

function normalizeLevelId(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return null;
  return Math.trunc(v);
}

function buildMeetingWhere({ from, to, dept, q, meetingTypeId }) {
  const where = [];
  const params = [];

  if (from) {
    where.push('m.meeting_time >= ?');
    params.push(from);
  }
  if (to) {
    where.push('m.meeting_time <= ?');
    params.push(to);
  }
  if (dept) {
    where.push('m.department = ?');
    params.push(dept);
  }
  if (meetingTypeId) {
    where.push('m.meeting_type_id = ?');
    params.push(meetingTypeId);
  }
  if (q) {
    where.push('(m.theme LIKE ? OR m.location LIKE ? OR m.chairman LIKE ? OR m.department LIKE ? OR mt.name LIKE ?)'); // 关键词搜索
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  return {
    whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
    params,
  };
}

/** 与 files 路由一致：证书等在 uploads 根目录，会议附件多在 uploads/meetings */
function resolveMeetingUploadDiskPath(storedPath) {
  let base = String(storedPath || '').trim();
  if (!base) return null;
  // DB 里若误存了相对路径，只取文件名再解析（与 /api/files/:name 一致）
  base = path.basename(base.replace(/\\/g, '/'));
  if (!base || base === '.' || base === '..') return null;
  const rootPath = path.join(uploadsDir, base);
  if (fs.existsSync(rootPath)) return rootPath;
  const meetingPath = path.join(uploadsDir, 'meetings', base);
  if (fs.existsSync(meetingPath)) return meetingPath;
  return null;
}

/** from/to 为 YYYY-MM-DD 时，判断是否整季度 */
function getQuarterInfoForRange(fYMD, tYMD) {
  if (!fYMD || !tYMD) return null;
  const [fy, fm, fd] = String(fYMD).split('-').map(Number);
  const [ty, tm, td] = String(tYMD).split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return null;
  if (fy !== ty) return null;
  if (fd !== 1) return null;

  const quarter = Math.floor((fm - 1) / 3) + 1;
  const qStartMonth = (quarter - 1) * 3 + 1;
  const qEndMonth = qStartMonth + 2;

  if (fm !== qStartMonth) return null;
  const expectedToDay = new Date(Date.UTC(fy, qEndMonth, 0)).getUTCDate();
  if (tm !== qEndMonth) return null;
  if (td !== expectedToDay) return null;

  return { year: fy, quarter };
}

function lastDayOfMonthUtc(year, month1to12) {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

/** 根据导出区间生成标题用文案（年度 / 月度 / 季度 / 自定义） */
function getPeriodLabel(fYMD, tYMD) {
  if (!fYMD || !tYMD) return '全部';
  const [fy, fm, fd] = String(fYMD).split('-').map(Number);
  const [ty, tm, td] = String(tYMD).split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return `${fYMD} 至 ${tYMD}`;

  const qi = getQuarterInfoForRange(fYMD, tYMD);
  if (qi) return `${qi.year}年第${qi.quarter}季度`;

  if (fy === ty && fm === 1 && fd === 1 && tm === 12 && td === 31) {
    return `${fy}年度`;
  }

  const last = lastDayOfMonthUtc(fy, fm);
  if (fy === ty && fm === tm && fd === 1 && td === last) {
    return `${fy}年${fm}月`;
  }

  return `${fYMD} 至 ${tYMD}`;
}

function getExportDocxFilename(fYMD, tYMD) {
  const qi = fYMD && tYMD ? getQuarterInfoForRange(fYMD, tYMD) : null;
  if (qi) return `meeting_ledger_${qi.year}_Q${qi.quarter}.docx`;
  if (fYMD && tYMD) {
    const [fy, fm, fd] = String(fYMD).split('-').map(Number);
    const [ty, tm, td] = String(tYMD).split('-').map(Number);
    if (fy === ty && fm === 1 && fd === 1 && tm === 12 && td === 31) {
      return `meeting_ledger_${fy}_year.docx`;
    }
    const last = lastDayOfMonthUtc(fy, fm);
    if (fy === ty && fm === tm && fd === 1 && td === last) {
      return `meeting_ledger_${fy}_${String(fm).padStart(2, '0')}.docx`;
    }
  }
  return `meeting_ledger_${Date.now()}.docx`;
}

/** Word 封面正式标题（按年 / 月 / 季度 / 自定义区间） */
const TRAINING_REPORT_SUFFIX =
  '勘察设计质量安全红线、质量负面清单等技术质量相关宣贯培训报告';
const QUARTER_CN = ['第一', '第二', '第三', '第四'];

function getFormalReportTitle(fYMD, tYMD) {
  const head = '通号分院';
  if (!fYMD || !tYMD) {
    return `${head}${TRAINING_REPORT_SUFFIX}（统计范围：全部数据）`;
  }
  const [fy, fm, fd] = String(fYMD).split('-').map(Number);
  const [ty, tm, td] = String(tYMD).split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) {
    return `${head}${fYMD}至${tYMD}${TRAINING_REPORT_SUFFIX}`;
  }
  const qi = getQuarterInfoForRange(fYMD, tYMD);
  if (qi) {
    const qcn = QUARTER_CN[qi.quarter - 1] || `第${qi.quarter}`;
    return `${head}${qi.year}年${qcn}季度${TRAINING_REPORT_SUFFIX}`;
  }
  if (fy === ty && fm === 1 && fd === 1 && tm === 12 && td === 31) {
    return `${head}${fy}年度${TRAINING_REPORT_SUFFIX}`;
  }
  const last = lastDayOfMonthUtc(fy, fm);
  if (fy === ty && fm === tm && fd === 1 && td === last) {
    return `${head}${fy}年${fm}月${TRAINING_REPORT_SUFFIX}`;
  }
  return `${head}${fy}年${fm}月${fd}日至${ty}年${tm}月${td}日${TRAINING_REPORT_SUFFIX}`;
}

const OVERVIEW_TAIL =
  '培训以现场会议结合视频会议的方式进行，培训会议围绕红线条款和负面清单、标准宣贯等进行，并邀请供货商对弱电各系统在智慧化、智能化、信息化等方面的技术进展进行了交流。';

/** 「一、宣贯培训情况概述」正文：时间段 + 会议总数 + 各类型次数 + 固定结语 */
function buildOverviewNarrative(rows, periodLabel, fromYMD, toYMD) {
  const total = rows.length;
  const typeCount = {};
  for (const r of rows) {
    const name = String(r.meeting_type_name || '').trim() || '未分类';
    typeCount[name] = (typeCount[name] || 0) + 1;
  }
  const sorted = Object.entries(typeCount).sort((a, b) => b[1] - a[1]);
  const typeParts = sorted.map(([name, n]) => `${name}会议${n}次`);
  const typeStr = typeParts.length ? typeParts.join('，') : '（暂无按类型统计）';

  let periodPhrase;
  if (!fromYMD || !toYMD) {
    periodPhrase = '在本次统计范围内';
  } else {
    periodPhrase = `${periodLabel}（${fromYMD} 至 ${toYMD}）`;
  }

  return `${periodPhrase}，通号分院共组织${total}次会议，其中${typeStr}。${OVERVIEW_TAIL}`;
}

/** （一）（二）… 会议类别序号 */
const CN_1_10 = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
function chineseParenOrdinal(n) {
  const v = Math.trunc(Number(n));
  if (v >= 1 && v <= 10) return CN_1_10[v - 1];
  if (v > 10 && v < 20) return `十${CN_1_10[v - 11] || ''}`;
  if (v === 20) return '二十';
  if (v > 20 && v < 30) return `二十${CN_1_10[v - 21] || ''}`;
  return String(v);
}

/** 按表格行顺序（rows）首次出现会议类型的顺序 */
function meetingTypeOrderFromRows(rows) {
  const order = [];
  const seen = new Set();
  for (const r of rows) {
    const t = String(r.meeting_type_name || '').trim() || '未分类';
    if (!seen.has(t)) {
      seen.add(t);
      order.push(t);
    }
  }
  return order;
}

/**
 * 将附件行按会议聚合，顺序与表格 rows 一致（仅包含有附件的会议）
 * attachRows: { file_path, meeting_id, theme, meeting_type_name }
 */
function groupAttachmentsByMeetingTableOrder(rows, attachRows) {
  const byId = new Map();
  for (const ar of attachRows) {
    const id = ar.meeting_id;
    if (!byId.has(id)) {
      byId.set(id, {
        meeting_id: id,
        theme: String(ar.theme || '').trim() || '（无会议主题）',
        meeting_type_name: String(ar.meeting_type_name || '').trim() || '未分类',
        files: [],
      });
    }
    byId.get(id).files.push(ar.file_path);
  }
  const ordered = [];
  const seen = new Set();
  for (const r of rows) {
    const id = r.id;
    if (byId.has(id) && !seen.has(id)) {
      seen.add(id);
      ordered.push(byId.get(id));
    }
  }
  return ordered;
}

/** 向 blocks 追加一张图（或占位说明） */
function appendMeetingImageBlocks(blocks, storedPath, captionTheme) {
  const theme = String(captionTheme || '').trim() || '（无会议主题）';
  const diskPath = resolveMeetingUploadDiskPath(storedPath);
  if (!diskPath) {
    blocks.push(
      new Paragraph({ text: `[图片文件不存在] ${storedPath}` }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: theme, size: 22 })],
      }),
      new Paragraph({ text: '' })
    );
    return;
  }
  const imgType = extToDocxImageType(diskPath);
  if (!imgType) {
    blocks.push(
      new Paragraph({
        text: `[Word 暂不嵌入该格式，请从系统内查看原图] ${path.basename(diskPath)}`,
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: theme, size: 22 })],
      }),
      new Paragraph({ text: '' })
    );
    return;
  }
  try {
    const data = fs.readFileSync(diskPath);
    blocks.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            type: imgType,
            data,
            transformation: { width: 480, height: 360 },
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: theme, size: 22 })],
      }),
      new Paragraph({ text: '' })
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[export meeting image]', storedPath, err);
    blocks.push(
      new Paragraph({ text: `[读取图片失败] ${storedPath}` }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: theme, size: 22 })],
      }),
      new Paragraph({ text: '' })
    );
  }
}

/** 三、培训证明影像资料：按类别（一）（二）… + 会议 1)2)… + 图片 */
function buildGroupedAttachmentBlocks(rows, attachRows, emptyHint) {
  const blocks = [];
  if (!attachRows.length) {
    blocks.push(new Paragraph({ text: emptyHint }));
    return blocks;
  }

  const meetingsOrdered = groupAttachmentsByMeetingTableOrder(rows, attachRows);
  const typeOrder = meetingTypeOrderFromRows(rows);
  let typeIndex = 0;

  for (const typeName of typeOrder) {
    const inType = meetingsOrdered.filter((m) => m.meeting_type_name === typeName);
    if (!inType.length) continue;
    typeIndex += 1;
    blocks.push(
      new Paragraph({
        text: `（${chineseParenOrdinal(typeIndex)}）${typeName}`,
        heading: HeadingLevel.HEADING_2,
      }),
      new Paragraph({ text: '' })
    );
    let subIdx = 1;
    for (const m of inType) {
      blocks.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${subIdx}) ${m.theme}`,
              bold: true,
              size: 24,
            }),
          ],
        })
      );
      for (const fp of m.files) {
        appendMeetingImageBlocks(blocks, fp, m.theme);
      }
      subIdx += 1;
    }
  }

  return blocks;
}

function extToDocxImageType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'jpg';
  if (ext === '.png') return 'png';
  if (ext === '.gif') return 'gif';
  if (ext === '.bmp') return 'bmp';
  return null;
}

const router = express.Router();

// 会议列表（员工/领导都可查看）
router.get('/api/meetings', requireAuthAny, async (req, res) => {
  const from = parseDateOnly(req.query.from);
  const to = parseDateOnly(req.query.to);
  const dept = req.query.dept ? String(req.query.dept).trim() : null;
  const q = req.query.q ? String(req.query.q).trim() : null;
  const meetingTypeId = req.query.typeId ? normalizeLevelId(req.query.typeId) : null;

  const { whereSql, params } = buildMeetingWhere({ from, to, dept, q, meetingTypeId });

  const [rows] = await pool.query(
    `
      SELECT m.id,
             m.meeting_type_id,
             mt.name AS meeting_type_name,
             m.theme,
             m.meeting_time,
             m.location,
             m.chairman,
             m.agenda,
             m.department,
             m.meeting_signature_count,
             m.attendance_ratio,
             m.created_at
      FROM meetings m
      JOIN meeting_types mt ON mt.id = m.meeting_type_id
      ${whereSql}
      ORDER BY m.meeting_time DESC, m.id DESC
      LIMIT 500
    `,
    params
  );
  return res.json({ items: rows });
});

// 会议年份列表（用于前端“按年/按月/按季度”选择）
router.get('/api/meeting-years', requireAuthAny, async (_req, res) => {
  const [rows] = await pool.query(
    `
      SELECT DISTINCT YEAR(meeting_time) AS year
      FROM meetings
      WHERE meeting_time IS NOT NULL
      ORDER BY year DESC
    `
  );
  const items = (rows || [])
    .map((r) => Number(r.year))
    .filter((y) => Number.isFinite(y));
  return res.json({ items });
});

// 会议新增（员工/领导都可新增；但只做创建，不做审核）
router.post('/api/meetings', requireAuthAny, uploadMeetingFields, async (req, res) => {
  const actor = req.actor || {};
  const isAdminActor = actor.type === 'admin';

  // 会议新增：两种来源都允许
  const {
    meeting_type_id,
    theme,
    meeting_time,
    location,
    chairman,
    agenda,
    department,
    meeting_signature_count,
    attendance_ratio,
  } = req.body || {};

  const meetingTypeId = normalizeLevelId(meeting_type_id);
  const themeStr = String(theme || '').trim();
  const meetingTime = parseDateOnly(meeting_time);
  const locationStr = String(location || '').trim();
  const chairmanStr = String(chairman || '').trim();
  const departmentStr = String(department || '').trim();
  const agendaText = agenda ? String(agenda) : null;
  const signatureCount = meeting_signature_count === undefined ? 0 : Number(meeting_signature_count);
  const ratioText = attendance_ratio ? String(attendance_ratio).trim() : '';

  if (!meetingTypeId) return res.status(400).json({ error: 'INVALID_MEETING_TYPE_ID' });
  if (!themeStr) return res.status(400).json({ error: 'MISSING_THEME' });
  if (!meetingTime) return res.status(400).json({ error: 'INVALID_MEETING_TIME' });
  if (!locationStr) return res.status(400).json({ error: 'MISSING_LOCATION' });
  if (!chairmanStr) return res.status(400).json({ error: 'MISSING_CHAIRMAN' });
  if (!departmentStr) return res.status(400).json({ error: 'MISSING_DEPARTMENT' });
  if (!Number.isFinite(signatureCount) || signatureCount < 0) return res.status(400).json({ error: 'INVALID_SIGNATURE_COUNT' });

  const photos = (req.files && req.files.photos ? req.files.photos : []).map((f) => f.filename);
  const signinSheets = (req.files && req.files.signin_sheet ? req.files.signin_sheet : []);
  const signinFile = signinSheets[0] ? signinSheets[0].filename : null;

  if (!photos.length && !signinFile) {
    return res.status(400).json({ error: 'MISSING_ATTACHMENTS' });
  }

  const createdByEmployeeId = actor.type === 'employee' ? actor.id : null;
  const createdByAdminId = actor.type === 'admin' ? actor.id : null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [ins] = await conn.query(
      `
        INSERT INTO meetings
          (meeting_type_id, theme, meeting_time, location, chairman, agenda, department,
           meeting_signature_count, attendance_ratio,
           created_by_employee_id, created_by_admin_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        meetingTypeId,
        themeStr,
        meetingTime,
        locationStr,
        chairmanStr,
        agendaText,
        departmentStr,
        Math.trunc(signatureCount),
        ratioText,
        createdByEmployeeId,
        createdByAdminId,
      ]
    );

    const meetingId = ins.insertId;

    const photoInserts = photos.map((filePath) =>
      conn.query(
        `
          INSERT INTO meeting_attachments
            (meeting_id, attachment_type, file_path, created_by_employee_id, created_by_admin_id)
          VALUES (?, 'photo', ?, ?, ?)
        `,
        [meetingId, filePath, createdByEmployeeId, createdByAdminId]
      )
    );
    await Promise.all(photoInserts);

    if (signinFile) {
      await conn.query(
        `
          INSERT INTO meeting_attachments
            (meeting_id, attachment_type, file_path, created_by_employee_id, created_by_admin_id)
          VALUES (?, 'signin', ?, ?, ?)
        `,
        [meetingId, signinFile, createdByEmployeeId, createdByAdminId]
      );
    }

    await conn.commit();
    return res.status(201).json({ id: meetingId });
  } catch (err) {
    await conn.rollback();
    // eslint-disable-next-line no-console
    console.error('[POST /api/meetings]', err);
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  } finally {
    conn.release();
  }
});

// 会议详情附件（用于预览）
router.get('/api/meetings/:id/attachments', requireAuthAny, async (req, res) => {
  const id = normalizeLevelId(req.params.id);
  if (!id) return res.status(400).json({ error: 'INVALID_ID' });

  const [rows] = await pool.query(
    `
      SELECT attachment_type, file_path
      FROM meeting_attachments
      WHERE meeting_id = ?
      ORDER BY created_at ASC, id ASC
    `,
    [id]
  );

  const photos = [];
  let signin = null;
  for (const r of rows) {
    if (r.attachment_type === 'photo') photos.push(r.file_path);
    if (r.attachment_type === 'signin') signin = r.file_path;
  }

  return res.json({ photos, signinSheet: signin });
});

// 会议导出（Word）
router.get('/api/meetings/export', requireAuthAny, async (req, res) => {
  const from = parseDateOnly(req.query.from);
  const to = parseDateOnly(req.query.to);
  const dept = req.query.dept ? String(req.query.dept).trim() : null;
  const q = req.query.q ? String(req.query.q).trim() : null;
  const meetingTypeId = req.query.typeId ? normalizeLevelId(req.query.typeId) : null;

  const { whereSql, params } = buildMeetingWhere({ from, to, dept, q, meetingTypeId });

  const [rows] = await pool.query(
    `
      SELECT m.id,
             mt.name AS meeting_type_name,
             m.theme,
             m.meeting_time,
             m.location,
             m.chairman,
             m.agenda,
             m.department,
             m.meeting_signature_count,
             m.attendance_ratio
      FROM meetings m
      JOIN meeting_types mt ON mt.id = m.meeting_type_id
      ${whereSql}
      ORDER BY m.meeting_time DESC, m.id DESC
      LIMIT 2000
    `,
    params
  );

  const fromYMD = from ? String(from).slice(0, 10) : null;
  const toYMD = to ? String(to).slice(0, 10) : null;
  const periodLabel = getPeriodLabel(fromYMD, toYMD);
  const formalTitle = getFormalReportTitle(fromYMD, toYMD);
  const overviewNarrative = buildOverviewNarrative(rows, periodLabel, fromYMD, toYMD);
  const exportFilename = getExportDocxFilename(fromYMD, toYMD);

  const photoWhereSql = whereSql
    ? whereSql.replace(/^WHERE\s+/i, "WHERE ma.attachment_type = 'photo' AND ")
    : "WHERE ma.attachment_type = 'photo'";

  const [photoRows] = await pool.query(
    `
      SELECT ma.file_path,
             m.id AS meeting_id,
             m.theme,
             mt.name AS meeting_type_name
      FROM meeting_attachments ma
      INNER JOIN meetings m ON m.id = ma.meeting_id
      JOIN meeting_types mt ON mt.id = m.meeting_type_id
      ${photoWhereSql}
      ORDER BY m.meeting_time DESC, m.id DESC, ma.created_at ASC, ma.id ASC
    `,
    params
  );

  const signinWhereSql = whereSql
    ? whereSql.replace(/^WHERE\s+/i, "WHERE ma.attachment_type = 'signin' AND ")
    : "WHERE ma.attachment_type = 'signin'";

  const [signinRows] = await pool.query(
    `
      SELECT ma.file_path,
             m.id AS meeting_id,
             m.theme,
             mt.name AS meeting_type_name
      FROM meeting_attachments ma
      INNER JOIN meetings m ON m.id = ma.meeting_id
      JOIN meeting_types mt ON mt.id = m.meeting_type_id
      ${signinWhereSql}
      ORDER BY m.meeting_time DESC, m.id DESC, ma.created_at ASC, ma.id ASC
    `,
    params
  );

  const exportDateStr = new Date().toISOString().slice(0, 10);

  const headerRow = new TableRow({
    children: [
      new TableCell({ children: [new Paragraph('序号')] }),
      new TableCell({ children: [new Paragraph('会议主题')] }),
      new TableCell({ children: [new Paragraph('时间')] }),
      new TableCell({ children: [new Paragraph('地点')] }),
      new TableCell({ children: [new Paragraph('部门')] }),
      new TableCell({ children: [new Paragraph('主持人')] }),
      new TableCell({ children: [new Paragraph('会议类型')] }),
      new TableCell({ children: [new Paragraph('签到人数')] }),
      new TableCell({ children: [new Paragraph('参会人员比例')] }),
    ],
  });

  const tableRows = rows.map((r, idx) => {
    const dt = formatSqlDateAsYMD(r.meeting_time);
    return new TableRow({
      children: [
        new TableCell({ children: [new Paragraph(String(idx + 1))] }),
        new TableCell({ children: [new Paragraph(String(r.theme || ''))] }),
        new TableCell({ children: [new Paragraph(dt)] }),
        new TableCell({ children: [new Paragraph(String(r.location || ''))] }),
        new TableCell({ children: [new Paragraph(String(r.department || ''))] }),
        new TableCell({ children: [new Paragraph(String(r.chairman || ''))] }),
        new TableCell({ children: [new Paragraph(String(r.meeting_type_name || ''))] }),
        new TableCell({ children: [new Paragraph(String(r.meeting_signature_count || 0))] }),
        new TableCell({ children: [new Paragraph(String(r.attendance_ratio || ''))] }),
      ],
    });
  });

  const photoBlocks = buildGroupedAttachmentBlocks(
    rows,
    photoRows,
    '（本期无培训证明影像资料）'
  );

  const signinBlocks = buildGroupedAttachmentBlocks(
    rows,
    signinRows,
    '（本期无签到表扫描件）'
  );

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: formalTitle,
                bold: true,
                size: 32,
              }),
            ],
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [new TextRun({ text: `导出日期：${exportDateStr}`, size: 20 })],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: `统计区间：${periodLabel}（共 ${rows.length} 场会议）`,
                size: 20,
              }),
            ],
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            text: '一、宣贯培训情况概述',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({
            text: overviewNarrative,
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            text: '二、宣贯培训统计表',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({ text: '' }),
          new Table({
            width: { size: 100, type: 'pct' },
            rows: [headerRow, ...tableRows],
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            text: '三、培训证明影像资料',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({ text: '' }),
          ...photoBlocks,
          new Paragraph({ text: '' }),
          new Paragraph({
            text: '四、培训签到表',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({ text: '' }),
          ...signinBlocks,
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  res.setHeader('Content-Disposition', `attachment; filename=${exportFilename}`);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  // 便于排查「是否已重启到新后端」：在浏览器 F12 → 网络 → 该请求 → 响应标头中查看
  res.setHeader('X-Meeting-Export-Version', MEETING_WORD_EXPORT_BUILD_ID);
  return res.send(buffer);
});

// 管理员：删除会议
router.delete('/api/admin/meetings/:id', requireAdminAuth, async (req, res) => {
  const id = normalizeLevelId(req.params.id);
  if (!id) return res.status(400).json({ error: 'INVALID_ID' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM meeting_attachments WHERE meeting_id = ?', [id]);
    const [del] = await conn.query('DELETE FROM meetings WHERE id = ?', [id]);
    await conn.commit();
    if (del.affectedRows === 0) return res.status(404).json({ error: 'MEETING_NOT_FOUND' });
    return res.json({ deleted: true, id });
  } catch (err) {
    await conn.rollback();
    // eslint-disable-next-line no-console
    console.error('[DELETE /api/admin/meetings]', err);
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  } finally {
    conn.release();
  }
});

module.exports = { meetingsRouter: router, MEETING_WORD_EXPORT_BUILD_ID };

