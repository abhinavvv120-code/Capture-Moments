/**
 * ============================================================================
 * AWS CLOUDWATCH MONITORING MIDDLEWARE
 * ============================================================================
 * Emits structured single-line JSON logs for every API request and error.
 * On Amazon EC2, the CloudWatch Logs Agent collects stdout/stderr directly
 * into a CloudWatch Log Group for metrics, dashboards, and latency alarms.
 * ============================================================================
 */

function cloudWatchLogger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    if (!req.path.startsWith('/api')) return;
    const entry = {
      timestamp: new Date().toISOString(),
      service: 'capturemoments-api',
      level: res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARN' : 'INFO',
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Date.now() - start,
    };
    if (process.env.NODE_ENV !== 'test') {
      console.log(JSON.stringify(entry));
    }
  });
  next();
}

module.exports = { cloudWatchLogger };
