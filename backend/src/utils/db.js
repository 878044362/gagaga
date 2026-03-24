const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

// 数据库文件路径
const dbPath = path.resolve(__dirname, '../../database.sqlite');

let db;

async function getDb() {
  if (!db) {
    db = await open({
      filename: dbPath,
      driver: sqlite3.Database
    });
  }
  return db;
}

async function ensureSchema() {
  const database = await getDb();

  // 创建 admins 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL
    );
  `);

  // 创建 serial_numbers 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS serial_numbers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      serial_number TEXT NOT NULL UNIQUE,
      holder_name TEXT,
      status INTEGER NOT NULL DEFAULT 1,
      is_valid INTEGER NOT NULL DEFAULT 1,
      activated_at TEXT
    );
  `);

  // 创建 operation_logs 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS operation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER NOT NULL,
      operation_type TEXT NOT NULL,
      serial_number TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 创建 award_levels 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS award_levels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL UNIQUE
    );
  `);

  // 创建 employees 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      is_active INTEGER NOT NULL DEFAULT 1
    );
  `);

  // 创建 group_awards 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS group_awards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level_id INTEGER NOT NULL,
      award_time TEXT NOT NULL,
      award_name TEXT NOT NULL,
      certificate_path TEXT NOT NULL,
      created_by_admin_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    );
  `);

  // 创建 personal_awards 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS personal_awards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL,
      level_id INTEGER NOT NULL,
      award_time TEXT NOT NULL,
      award_name TEXT NOT NULL,
      certificate_path TEXT NOT NULL,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    );
  `);

  // 创建 personal_award_submissions 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS personal_award_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL,
      submission_type TEXT NOT NULL,
      target_award_id INTEGER,
      level_id INTEGER NOT NULL,
      award_time TEXT NOT NULL,
      award_name TEXT NOT NULL,
      certificate_path TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_admin_id INTEGER,
      reviewed_at TEXT,
      rejection_reason TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 创建 meeting_types 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS meeting_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 1
    );
  `);

  // 创建 meetings 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS meetings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_type_id INTEGER NOT NULL,
      theme TEXT NOT NULL,
      meeting_time TEXT NOT NULL,
      location TEXT NOT NULL,
      chairman TEXT NOT NULL,
      agenda TEXT,
      department TEXT NOT NULL,
      meeting_signature_count INTEGER NOT NULL DEFAULT 0,
      attendance_ratio TEXT NOT NULL DEFAULT '',
      created_by_employee_id INTEGER,
      created_by_admin_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    );
  `);

  // 创建 meeting_attachments 表
  await database.exec(`
    CREATE TABLE IF NOT EXISTS meeting_attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER NOT NULL,
      attachment_type TEXT NOT NULL,
      file_path TEXT NOT NULL,
      created_by_employee_id INTEGER,
      created_by_admin_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 初始化会议类型
  const meetingTypes = [
    ['培训会议', 1],
    ['技术交流', 2],
  ];
  for (const [name, sortOrder] of meetingTypes) {
    await database.run(
      `INSERT OR IGNORE INTO meeting_types (name, sort_order) VALUES (?, ?)`,
      [name, sortOrder]
    );
  }

  // 初始化级别枚举
  const levels = [
    ['国际级', 1],
    ['国家级', 2],
    ['省部级', 3],
    ['市级', 4],
    ['公司级', 5],
    ['院级', 6],
  ];
  for (const [name, sortOrder] of levels) {
    await database.run(
      `INSERT OR IGNORE INTO award_levels (name, sort_order) VALUES (?, ?)`,
      [name, sortOrder]
    );
  }
}

async function seedAdminIfNotExists() {
  const database = await getDb();
  const username = 'admin';
  const defaultPassword = '123456';

  const admin = await database.get('SELECT id, password FROM admins WHERE username = ?', [username]);
  if (!admin) {
    const hashed = await bcrypt.hash(defaultPassword, 10);
    await database.run('INSERT INTO admins (username, password) VALUES (?, ?)', [username, hashed]);
  } else {
    const ok = await bcrypt.compare(defaultPassword, admin.password);
    if (!ok) {
      const hashed = await bcrypt.hash(defaultPassword, 10);
      await database.run('UPDATE admins SET password = ? WHERE id = ?', [hashed, admin.id]);
    }
  }
}

async function findAdminByUsername(username) {
  const database = await getDb();
  return await database.get('SELECT id, username, password FROM admins WHERE username = ?', [username]);
}

async function verifyAdminPassword(adminRow, password) {
  if (!adminRow) return false;
  return await bcrypt.compare(password, adminRow.password);
}

// 导出 pool 对象以保持兼容性（尽管它现在是一个带有特定方法的对象）
const pool = {
  query: async (sql, params) => {
    const database = await getDb();
    // 简单的参数替换逻辑（仅为保持与 mysql2 接口的部分兼容）
    const normalizedSql = sql.replace(/\?/g, () => '?');
    if (sql.trim().toUpperCase().startsWith('SELECT')) {
      const rows = await database.all(sql, params);
      return [rows];
    } else {
      const result = await database.run(sql, params);
      return [result];
    }
  },
  execute: async (sql, params) => {
    const database = await getDb();
    if (sql.trim().toUpperCase().startsWith('SELECT')) {
      const rows = await database.all(sql, params);
      return [rows];
    } else {
      const result = await database.run(sql, params);
      return [result];
    }
  }
};

module.exports = {
  pool,
  ensureSchema,
  seedAdminIfNotExists,
  findAdminByUsername,
  verifyAdminPassword,
};
