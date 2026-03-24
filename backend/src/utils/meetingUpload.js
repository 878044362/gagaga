// 会议上传（多图 + 签到表）
const path = require('path');
const multer = require('multer');

const { uploadsDir, ensureUploadsDir } = require('./certificateUpload');

function randomFilename() {
  return `${Date.now().toString(36)}_${Math.random().toString(16).slice(2)}`;
}

function safeExtension(originalName) {
  const ext = path.extname(originalName || '').toLowerCase();
  const allowed = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf'];
  if (allowed.includes(ext)) return ext;
  return '.bin';
}

// 复用 certificateUpload 的存储根目录 uploads，但使用会议专用子目录，便于管理
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const dir = path.join(uploadsDir, 'meetings');
      ensureUploadsDir();
      // ensureUploadsDir 只保证 uploadsDir 本身存在，这里确保子目录
      // eslint-disable-next-line no-undef
      const fs = require('fs');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    } catch (e) {
      cb(e);
    }
  },
  filename: (req, file, cb) => {
    const ext = safeExtension(file.originalname);
    cb(null, `${randomFilename()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB 单文件
  fileFilter: (req, file, cb) => {
    const ok =
      file.mimetype === 'application/pdf' ||
      (typeof file.mimetype === 'string' && file.mimetype.toLowerCase().startsWith('image/'));
    if (!ok) return cb(new Error('INVALID_FILE_TYPE'));
    return cb(null, true);
  },
});

// 多图字段名：photos；签到表字段名：signin_sheet（图片或PDF）
const uploadMeetingFields = upload.fields([
  { name: 'photos', maxCount: 20 },
  { name: 'signin_sheet', maxCount: 1 },
]);

module.exports = { uploadMeetingFields, uploadsMeetingDirName: 'meetings' };

