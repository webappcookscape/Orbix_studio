// ═══════════════════════════════════════════════════════════════════════════════
// ORBIX STUDIO — Global Error Handler Middleware
// ═══════════════════════════════════════════════════════════════════════════════

function errorHandler(err, req, res, next) {
  console.error(`[Error] ${req.method} ${req.url}:`, err.message || err);

  const statusCode = err.status || err.statusCode || 500;
  const isDev = process.env.NODE_ENV === 'development';
  const safeMessage = statusCode >= 500 && !isDev
    ? 'Internal Server Error'
    : (err.message || 'Internal Server Error');
  res.status(statusCode).json({
    success: false,
    error: safeMessage,
    ...(isDev ? { stack: err.stack } : {})
  });
}

module.exports = errorHandler;

