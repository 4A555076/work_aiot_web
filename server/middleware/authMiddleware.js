const jwt = require('jsonwebtoken');

const ALLOWED_ROLES = new Set(['ERP', 'AIOT']);
const MAX_ID_LENGTH = 50;

function verifyToken(req, res, next) {
  const secret = process.env.JWT_TOKEN;

  if (!secret || secret.length < 32) {
    console.error('JWT_TOKEN is missing or too weak');
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }

  const authorization = req.get('Authorization');
  const match = /^Bearer ([^\s]+)$/i.exec(authorization || '');

  if (!match) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  }

  try {
    const decoded = jwt.verify(
      match[1],
      secret,
      {
        algorithms: ['HS256'],
        issuer: 'aiot-api',
        audience: 'aiot-web',
      },
    );

    const userId = typeof decoded.ID === 'string' ? decoded.ID.trim() : '';
    const hasValidId = userId.length > 0 && userId.length <= MAX_ID_LENGTH;
    const hasValidRole = typeof decoded.role === 'string' && ALLOWED_ROLES.has(decoded.role);

    // 檢查使用者資訊及角色是否合法
    if (!hasValidId || !hasValidRole) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized',
      });
    }

    req.user = {
      ID: decoded.ID,
      name: typeof decoded.name === 'string' ? decoded.name : '',
      role: decoded.role,
    };

    return next();
  } catch (error) {
    const message =
      error.name === 'TokenExpiredError' ? 'Token expired' : 'Unauthorized';

    return res.status(401).json({
      success: false,
      message,
    });
  }
}

module.exports = { verifyToken };