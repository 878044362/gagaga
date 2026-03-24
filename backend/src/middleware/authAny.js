const jwt = require('jsonwebtoken');
const { config } = require('../config');

function requireAuthAny(req, res, next) {
  try {
    const auth = req.headers.authorization || '';
    const m = auth.match(/^Bearer\s+(.+)$/i);
    if (!m) return res.status(401).json({ error: 'UNAUTHORIZED' });

    const token = m[1];
    const payload = jwt.verify(token, config.jwt.secret);

    if (payload && payload.adminId) {
      req.actor = { type: 'admin', id: payload.adminId, username: payload.username };
      return next();
    }
    if (payload && payload.employeeId) {
      req.actor = { type: 'employee', id: payload.employeeId, name: payload.name };
      return next();
    }

    return res.status(401).json({ error: 'UNAUTHORIZED' });
  } catch {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }
}

module.exports = { requireAuthAny };

