/**
 * ============================================================================
 * AWS S3 + CLOUDFRONT PHOTO STORAGE SERVICE
 * ============================================================================
 * Resolves photographer portraits and portfolio gallery URLs.
 * - Locally: serves from /images/... inside Express static /public
 * - On AWS: prefixes with CLOUDFRONT_URL or S3 bucket URL when configured
 * ============================================================================
 */

const { awsConfig } = require('../config/aws');

function resolvePhotoUrl(relativePath) {
  if (!relativePath) return '/images/hero-wedding.png';
  if (/^https?:\/\//i.test(relativePath)) return relativePath;

  const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;

  if (awsConfig.cloudFrontUrl) {
    return `${awsConfig.cloudFrontUrl.replace(/\/$/, '')}${cleanPath}`;
  }
  if (awsConfig.s3Bucket) {
    return `https://${awsConfig.s3Bucket}.s3.${awsConfig.region}.amazonaws.com${cleanPath}`;
  }
  return cleanPath;
}

module.exports = { resolvePhotoUrl };
