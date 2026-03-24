const dotenv = require('dotenv');

dotenv.config();

function required(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing env var: ${name}`);
  }
  return v;
}

const config = {
  port: Number(process.env.PORT || 3001),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',

  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '123456',
    database: required('DB_NAME', 'rk'),
  },

  jwt: {
    secret: required('JWT_SECRET', 'change_me_to_a_strong_secret'),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
};

module.exports = { config };

