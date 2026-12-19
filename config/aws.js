/**
 * ============================================================================
 * AWS ARCHITECTURE CONFIGURATION & SERVICE MAPPING
 * ============================================================================
 * CaptureMoments is built so it runs 100% locally with zero AWS setup, while
 * every layer maps cleanly to production AWS services via environment variables:
 *
 * 1. S3 + CloudFront (Frontend):
 *    The static HTML/CSS/JS files inside /public can be uploaded directly to
 *    an Amazon S3 bucket (Static Website Hosting) and served globally over HTTPS
 *    via Amazon CloudFront CDN for low-latency delivery across India.
 *
 * 2. EC2 (Backend):
 *    This Node.js + Express server runs on an Amazon EC2 instance (e.g., t3.small
 *    in ap-south-1 Mumbai) behind an Application Load Balancer or Nginx reverse proxy.
 *
 * 3. RDS (Database):
 *    Local development uses data/db.json (DB_DRIVER=json). Setting DB_DRIVER=mysql
 *    switches the app to Amazon RDS for MySQL without changing application logic.
 *
 * 4. S3 (Photos & Portfolio Media):
 *    Photographer portraits and portfolio galleries currently load from /images.
 *    In production, S3_BUCKET_NAME + CLOUDFRONT_URL serve high-res photos from S3.
 *
 * 5. SNS (Email Alerts):
 *    Booking submissions, cameraman assignments, and cancellations publish
 *    events to an Amazon SNS Topic (SNS_TOPIC_ARN) to notify customers & admins.
 *
 * 6. Lambda (Notification Worker):
 *    An AWS Lambda function (LAMBDA_NOTIFY_FUNCTION) formats rich HTML emails
 *    and WhatsApp/SMS alerts whenever a booking changes status.
 *
 * 7. IAM (Security):
 *    On EC2/Lambda, permissions are granted via IAM Instance Roles (least privilege
 *    access to S3, RDS, SNS, CloudWatch) — NEVER hardcode AWS keys or passwords.
 *
 * 8. CloudWatch (Monitoring):
 *    Structured JSON logs emitted by middleware/logger.js stream to Amazon
 *    CloudWatch Logs for latency tracking, 5xx alarms, and audit trails.
 *
 * 9. Billing Alarm (Cost Control):
 *    Configured in AWS Budgets / CloudWatch Billing Alarms (e.g., ₹1,500 / $20
 *    monthly threshold in us-east-1) to email the owner before unexpected spend.
 * ============================================================================
 */

const awsConfig = {
  region: process.env.AWS_REGION || 'ap-south-1',
  s3Bucket: process.env.S3_BUCKET_NAME || '',
  cloudFrontUrl: process.env.CLOUDFRONT_URL || '',
  snsTopicArn: process.env.SNS_TOPIC_ARN || '',
  lambdaNotifyFunction: process.env.LAMBDA_NOTIFY_FUNCTION || '',
  // IAM note: On EC2, AWS SDK automatically uses IAM Role credentials.
  // Only check presence; never hardcode credentials in source code.
  hasCredentialsEnv: Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY),
};

function getAwsArchitectureStatus() {
  return {
    region: awsConfig.region,
    frontendHosting: awsConfig.cloudFrontUrl ? 'Amazon S3 + CloudFront' : 'Local Express Static (/public -> ready for S3 + CloudFront)',
    backendCompute: process.env.AWS_EXECUTION_ENV || process.env.EC2_INSTANCE_ID ? 'Amazon EC2' : 'Local Node.js Express (EC2-ready)',
    databaseEngine: (process.env.DB_DRIVER || 'json').toLowerCase() === 'mysql' ? 'Amazon RDS MySQL' : 'Local JSON Store (switchable to RDS MySQL)',
    mediaStorage: awsConfig.s3Bucket ? `Amazon S3 (${awsConfig.s3Bucket})` : 'Local /public/images (S3-ready)',
    notifications: awsConfig.snsTopicArn || awsConfig.lambdaNotifyFunction ? 'AWS SNS + Lambda Live' : 'Simulated SNS + Lambda Event Log',
    iamSecurity: awsConfig.hasCredentialsEnv ? 'Env Credentials Configured' : 'Local Dev / EC2 IAM Role Ready',
    monitoring: 'CloudWatch-compatible JSON Logs',
    costControl: 'AWS Billing Alarm Recommended (see README)',
  };
}

module.exports = {
  awsConfig,
  getAwsArchitectureStatus,
};
