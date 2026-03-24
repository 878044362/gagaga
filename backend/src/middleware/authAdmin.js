const jwt = require('jsonwebtoken');
const { config } = require('../config');

function requireAdminAuth(req, res, next) {
  try {
    const auth = req.headers.authorization || '';
    const m = auth.match(/^Bearer\s+(.+)$/i);
    if (!m) return res.status(401).json({ error: 'UNAUTHORIZED' });

    const token = m[1];
    const payload = jwt.verify(token, config.jwt.secret);
    req.admin = { id: payload.adminId, username: payload.username };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }
}

module.exports = { requireAdminAuth };

