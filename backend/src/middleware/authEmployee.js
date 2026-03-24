const jwt = require('jsonwebtoken');
const { config } = require('../config');

function requireEmployeeAuth(req, res, next) {
  try {
    const auth = req.headers.authorization || '';
    const m = auth.match(/^Bearer\s+(.+)$/i);
    if (!m) return res.status(401).json({ error: 'UNAUTHORIZED' });

    const token = m[1];
    const payload = jwt.verify(token, config.jwt.secret);
    req.employee = { id: payload.employeeId, name: payload.name };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }
}

module.exports = { requireEmployeeAuth };

