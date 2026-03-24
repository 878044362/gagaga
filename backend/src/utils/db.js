const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { config } = require('../config');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
});

function isLikelyBcryptHash(value) {
  // bcrypt hashes look like: $2a$, $2b$, $2y$
  return typeof value === 'string' && /^\$2[aby]\$/.test(value);
}

async function ensureSchema() {
  // 用 CREATE TABLE IF NOT EXISTS，避免你已有表结构时被覆盖
  // 注意：本项目使用的是 mysql2/promise，因此这里直接串行执行 DDL 即可。
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admins (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(100) NOT NULL UNIQUE,
      password VARCHAR(255) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS serial_numbers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      serial_number VARCHAR(100) NOT NULL UNIQUE,
      holder_name VARCHAR(200) NULL,
      status INT NOT NULL DEFAULT 1,
      is_valid TINYINT NOT NULL DEFAULT 1,
      activated_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS operation_logs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      admin_id INT NOT NULL,
      operation_type VARCHAR(20) NOT NULL,
      serial_number VARCHAR(100) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS award_levels (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(50) NOT NULL UNIQUE,
      sort_order INT NOT NULL UNIQUE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS employees (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      username VARCHAR(100) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      is_active TINYINT NOT NULL DEFAULT 1
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS group_awards (
      id INT AUTO_INCREMENT PRIMARY KEY,
      level_id INT NOT NULL,
      award_time DATE NOT NULL,
      award_name VARCHAR(200) NOT NULL,
      certificate_path VARCHAR(255) NOT NULL,
      created_by_admin_id INT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NULL DEFAULT NULL,
      INDEX idx_group_awards_level_id (level_id),
      INDEX idx_group_awards_created_at (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS personal_awards (
      id INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      level_id INT NOT NULL,
      award_time DATE NOT NULL,
      award_name VARCHAR(200) NOT NULL,
      certificate_path VARCHAR(255) NOT NULL,
      deleted_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NULL DEFAULT NULL,
      INDEX idx_personal_awards_employee_id (employee_id),
      INDEX idx_personal_awards_level_id (level_id),
      INDEX idx_personal_awards_deleted_at (deleted_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 旧库若在建表后未包含 deleted_at，CREATE TABLE IF NOT EXISTS 不会补列，全员查询会报错
  try {
    await pool.query('ALTER TABLE personal_awards ADD COLUMN deleted_at DATETIME NULL');
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    if (!/duplicate column/i.test(msg) && !/Duplicate column name/i.test(msg)) {
      // eslint-disable-next-line no-console
      console.warn('[ensureSchema] ALTER personal_awards.deleted_at skipped:', msg);
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS personal_award_submissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      submission_type ENUM('create','update','delete') NOT NULL,
      target_award_id INT NULL,
      level_id INT NOT NULL,
      award_time DATE NOT NULL,
      award_name VARCHAR(200) NOT NULL,
      certificate_path VARCHAR(255) NULL,
      status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      reviewed_by_admin_id INT NULL,
      reviewed_at DATETIME NULL,
      rejection_reason VARCHAR(500) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_submissions_employee_id (employee_id),
      INDEX idx_submissions_status (status),
      INDEX idx_submissions_created_at (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // ===== 会议台账模块 =====
  await pool.query(`
    CREATE TABLE IF NOT EXISTS meeting_types (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      sort_order INT NOT NULL DEFAULT 1
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS meetings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      meeting_type_id INT NOT NULL,
      theme VARCHAR(200) NOT NULL,
      meeting_time DATETIME NOT NULL,
      location VARCHAR(200) NOT NULL,
      chairman VARCHAR(100) NOT NULL,
      agenda TEXT NULL,
      department VARCHAR(100) NOT NULL,
      meeting_signature_count INT NOT NULL DEFAULT 0,
      attendance_ratio VARCHAR(20) NOT NULL DEFAULT '',
      created_by_employee_id INT NULL,
      created_by_admin_id INT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NULL DEFAULT NULL,
      INDEX idx_meetings_time (meeting_time),
      INDEX idx_meetings_department (department),
      INDEX idx_meetings_type_id (meeting_type_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS meeting_attachments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      meeting_id INT NOT NULL,
      attachment_type ENUM('photo','signin') NOT NULL,
      file_path VARCHAR(255) NOT NULL,
      created_by_employee_id INT NULL,
      created_by_admin_id INT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_meeting_attachments_meeting_id (meeting_id),
      INDEX idx_meeting_attachments_type (attachment_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 初始化会议类型（如果已存在不重复）
  const meetingTypes = [
    ['培训会议', 1],
    ['技术交流', 2],
  ];
  // eslint-disable-next-line no-restricted-syntax
  for (const [name, sortOrder] of meetingTypes) {
    // eslint-disable-next-line no-await-in-loop
    await pool.query(
      `
        INSERT INTO meeting_types (name, sort_order)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE sort_order = VALUES(sort_order)
      `,
      [name, sortOrder]
    );
  }

  // 初始化级别枚举（如果你已经插入过，会自动覆盖 sort_order）
  const levels = [
    ['国际级', 1],
    ['国家级', 2],
    ['省部级', 3],
    ['市级', 4],
    ['公司级', 5],
    ['院级', 6],
  ];

  // eslint-disable-next-line no-restricted-syntax
  for (const [name, sortOrder] of levels) {
    // eslint-disable-next-line no-await-in-loop
    await pool.query(
      `
        INSERT INTO award_levels (name, sort_order)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE sort_order = VALUES(sort_order)
      `,
      [name, sortOrder]
    );
  }
}

async function seedAdminIfNotExists() {
  const username = 'admin';
  const defaultPassword = '123456';

  const [rows] = await pool.query('SELECT id, password FROM admins WHERE username = ? LIMIT 1', [username]);
  if (rows.length === 0) {
    const hashed = await bcrypt.hash(defaultPassword, 10);
    await pool.query('INSERT INTO admins (username, password) VALUES (?, ?)', [username, hashed]);
    return;
  }

  // 为了保证“默认 admin/123456”能直接登录：
  // 如果库里已有 admin 但默认密码不匹配，则更新为默认密码的 bcrypt 哈希。
  const adminRow = rows[0];
  const ok = await verifyAdminPassword(adminRow, defaultPassword);
  if (!ok) {
    const hashed = await bcrypt.hash(defaultPassword, 10);
    await pool.query('UPDATE admins SET password = ? WHERE id = ?', [hashed, adminRow.id]);
  }
}

async function findAdminByUsername(username) {
  const [rows] = await pool.query('SELECT id, username, password FROM admins WHERE username = ? LIMIT 1', [
    username,
  ]);
  return rows[0] || null;
}

async function verifyAdminPassword(adminRow, password) {
  if (!adminRow) return false;

  const stored = adminRow.password;
  if (isLikelyBcryptHash(stored)) {
    try {
      return await bcrypt.compare(password, stored);
    } catch {
      // stored 可能是你示例里的占位文本，导致 bcrypt 校验失败
      return false;
    }
  }
  // 兼容：如果你库里暂时保存的是明文密码（与“加密存储”表述相反）
  return stored === password;
}

module.exports = {
  pool,
  ensureSchema,
  seedAdminIfNotExists,
  findAdminByUsername,
  verifyAdminPassword,
};

