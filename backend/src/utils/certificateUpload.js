const fs = require('fs');
const path = require('path');
const multer = require('multer');

const uploadsDir = path.join(__dirname, '..', '..', 'uploads');

function ensureUploadsDir() {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
}

function safeExtension(originalName) {
  const ext = path.extname(originalName || '').toLowerCase();
  const allowed = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf'];
  if (allowed.includes(ext)) return ext;
  return '.bin';
}

function randomFilename() {
  return `${Date.now().toString(36)}_${Math.random().toString(16).slice(2)}`;
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      ensureUploadsDir();
      cb(null, uploadsDir);
    } catch (e) {
      cb(e);
    }
  },
  filename: (req, file, cb) => {
    try {
      const ext = safeExtension(file.originalname);
      cb(null, `${randomFilename()}${ext}`);
    } catch (e) {
      cb(e);
    }
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
  },
  fileFilter: (req, file, cb) => {
    const ok =
      file.mimetype === 'application/pdf' ||
      (typeof file.mimetype === 'string' && file.mimetype.toLowerCase().startsWith('image/'));
    if (!ok) return cb(new Error('INVALID_FILE_TYPE'));
    return cb(null, true);
  },
});

module.exports = { upload, uploadsDir, ensureUploadsDir };

