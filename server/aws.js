'use strict';

/* Amazon AWS adapter for CaptureMoments (CAPTUREMOMENTS V7 · AWS + intro build).
 *
 * Honest by design:
 * - With no AWS environment configured, everything runs in SIMULATED mode:
 *   notifications are recorded in the local log exactly as before, and the
 *   admin AWS status page says "Simulated locally" for every service.
 * - When SNS_TOPIC_ARN is set AND credentials are available (EC2 instance
 *   profile via IMDSv2 — the recommended way, no keys in code — or standard
 *   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY environment variables supplied
 *   by the deployment, never committed), booking notifications are really
 *   published to Amazon SNS using only Node.js built-ins (SigV4 signing).
 * - A publish failure never breaks a booking: it falls back to the local
 *   simulated log and records the reason.
 */

const crypto = require('node:crypto');
const https = require('node:https');
const http = require('node:http');

const BUILD_MARKER = 'CAPTUREMOMENTS V7 · AWS + intro build · 22 Dec 2026 · photos v2';

function env(name) { return String(process.env[name] || '').trim(); }
function region() { return env('AWS_REGION') || env('AWS_DEFAULT_REGION') || 'ap-south-1'; }
function snsTopicArn() { return env('SNS_TOPIC_ARN'); }
function s3Bucket() { return env('S3_ASSET_BUCKET') || env('AWS_S3_BUCKET'); }
function databaseConfigured() { return Boolean(env('DATABASE_URL') || env('RDS_ENDPOINT')); }
function cloudfrontConfigured() { return Boolean(env('CLOUDFRONT_DOMAIN')); }
function secretsConfigured() { return Boolean(env('AWS_SECRETS_MANAGER_SECRET_ID') || env('SSM_PARAMETER_PREFIX')); }

/* Service catalogue shown on the admin page and used in docs/viva.
   `state` is computed from the environment only — never from secrets. */
function serviceStatus() {
  const sns = Boolean(snsTopicArn());
  const s3 = Boolean(s3Bucket());
  const rds = databaseConfigured();
  const onEc2 = env('RUNNING_ON_EC2') === 'true' || Boolean(env('EC2_INSTANCE_ID'));
  return {
    build: BUILD_MARKER,
    region: region(),
    billingRegion: 'us-east-1',
    mode: sns || s3 || rds || onEc2 ? 'partially-configured' : 'simulated',
    services: [
      { id: 'budgets', name: 'AWS Budgets + Billing Alarm', role: 'Cost control first: budget alerts at 50/80/100% before any resource is created (billing metrics live in us-east-1).',
        state: env('AWS_BUDGET_NAME') ? 'configured' : 'simulated', detail: env('AWS_BUDGET_NAME') ? 'Budget name is set in the environment.' : 'Create the budget in the AWS console first — see AWS-DEPLOYMENT.md step 2.' },
      { id: 'cloudfront-s3', name: 'CloudFront + private S3 (OAC)', role: 'Serves the frontend and all 114 photos from a private S3 bucket through CloudFront Origin Access Control over HTTPS.',
        state: s3 && cloudfrontConfigured() ? 'configured' : 'simulated', detail: s3 ? 'S3 bucket is set; add CLOUDFRONT_DOMAIN when the distribution exists.' : 'Photos are served locally from public/ until S3_ASSET_BUCKET + CLOUDFRONT_DOMAIN are set.' },
      { id: 'ec2', name: 'EC2 (Node.js backend)', role: 'Runs this Node server with an IAM instance profile — no access keys in code or .env.',
        state: onEc2 ? 'configured' : 'simulated', detail: onEc2 ? 'Running on EC2 with an instance role.' : 'Running on the laptop (localhost:3000) until deployed to EC2.' },
      { id: 'iam', name: 'IAM (least-privilege role)', role: 'EC2 instance role may only publish to the one SNS topic, read the one photo bucket prefix and write its own log group (aws/iam-policy.json).',
        state: onEc2 ? 'configured' : 'simulated', detail: 'Policy template is in aws/iam-policy.json; attach it as the EC2 instance profile.' },
      { id: 'rds', name: 'RDS for MySQL', role: 'Production database (schema.sql). Local demo uses data/database.json; RDS sits in private subnets, reachable only from EC2.',
        state: rds ? 'configured' : 'simulated', detail: rds ? 'Database endpoint is set in the environment.' : 'Set DATABASE_URL after creating RDS and applying schema.sql.' },
      { id: 'sns-lambda', name: 'SNS + Lambda (notifications)', role: 'Booking events (created, assigned, advance-missed, cancelled, completed…) publish to an SNS topic; a Lambda subscriber sends the email/workflow message.',
        state: sns ? 'configured' : 'simulated', detail: sns ? 'SNS_TOPIC_ARN is set — notifications publish to SNS (instance role or env credentials).' : 'Notifications are recorded in the local log until SNS_TOPIC_ARN is set.' },
      { id: 'cloudwatch', name: 'CloudWatch Logs + Alarms', role: 'Application logs (no passwords/tokens), error/CPU/disk alarms, log retention limits.',
        state: env('CLOUDWATCH_LOG_GROUP') ? 'configured' : 'simulated', detail: env('CLOUDWATCH_LOG_GROUP') ? 'Log group is set in the environment.' : 'Logs go to the server console locally; the CloudFormation template creates the log group + alarm.' },
      { id: 'secrets', name: 'Secrets Manager / SSM Parameter Store', role: 'JWT secret and database password in production — never in Git, never in chat.',
        state: secretsConfigured() ? 'configured' : 'simulated', detail: 'Locally the JWT secret is generated into data/.runtime-secret (git-ignored).' },
      { id: 'vpc', name: 'VPC + Security Groups', role: 'EC2 in a public subnet, RDS in private subnets; security groups allow only HTTPS in and EC2→RDS MySQL inside. No NAT gateway (cost trap) for the demo.',
        state: onEc2 ? 'configured' : 'simulated', detail: 'Defined in aws/cloudformation.yaml.' },
      { id: 'acm-route53', name: 'ACM + Route 53 (optional domain)', role: 'Optional custom domain with a free ACM TLS certificate for CloudFront/ALB.',
        state: env('CUSTOM_DOMAIN') ? 'configured' : 'simulated', detail: 'Optional — the CloudFront/EC2 default addresses work for the demo.' }
    ]
  };
}

/* ---- credentials: env first, then EC2 instance profile (IMDSv2) ---- */
let cachedCredentials = null;
let transport = null; // injectable for tests
function _setTransport(fn) { transport = fn; }

function requestRaw({ protocol = 'https:', hostname, port, path: reqPath, method = 'GET', headers = {}, body = '', timeoutMs = 4000 }) {
  if (transport) return transport({ protocol, hostname, port, path: reqPath, method, headers, body });
  return new Promise((resolve, reject) => {
    const lib = protocol === 'http:' ? http : https;
    const req = lib.request({ hostname, port, path: reqPath, method, headers, timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error('request timed out')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function instanceCredentials() {
  if (cachedCredentials && cachedCredentials.expiresAt > Date.now() + 60_000) return cachedCredentials;
  const tokenRes = await requestRaw({ protocol: 'http:', hostname: '169.254.169.254', path: '/latest/api/token', method: 'PUT',
    headers: { 'x-aws-ec2-metadata-token-ttl-seconds': '21600' }, timeoutMs: 1500 });
  const token = tokenRes.body.trim();
  const headers = token ? { 'x-aws-ec2-metadata-token': token } : {};
  const roleRes = await requestRaw({ protocol: 'http:', hostname: '169.254.169.254', path: '/latest/meta-data/iam/security-credentials/', headers, timeoutMs: 1500 });
  const role = roleRes.body.trim().split('\n')[0];
  if (!role) throw new Error('no IAM role attached to this instance');
  const credRes = await requestRaw({ protocol: 'http:', hostname: '169.254.169.254', path: `/latest/meta-data/iam/security-credentials/${encodeURIComponent(role)}`, headers, timeoutMs: 1500 });
  const parsed = JSON.parse(credRes.body);
  cachedCredentials = {
    accessKeyId: parsed.AccessKeyId, secretAccessKey: parsed.SecretAccessKey,
    sessionToken: parsed.Token || '', expiresAt: Date.parse(parsed.Expiration) || Date.now() + 3_600_000
  };
  return cachedCredentials;
}

async function credentials() {
  if (env('AWS_ACCESS_KEY_ID') && env('AWS_SECRET_ACCESS_KEY')) {
    return { accessKeyId: env('AWS_ACCESS_KEY_ID'), secretAccessKey: env('AWS_SECRET_ACCESS_KEY'), sessionToken: env('AWS_SESSION_TOKEN') };
  }
  return instanceCredentials();
}

/* ---- SNS Publish with SigV4, Node built-ins only ---- */
function sha256Hex(value) { return crypto.createHash('sha256').update(value, 'utf8').digest('hex'); }
function hmac(key, value) { return crypto.createHmac('sha256', key).update(value, 'utf8').digest(); }

async function publishToSns({ subject, message }) {
  const topicArn = snsTopicArn();
  if (!topicArn) return { delivered: false, mode: 'simulated', reason: 'SNS_TOPIC_ARN is not set' };
  const creds = await credentials();
  const host = `sns.${region()}.amazonaws.com`;
  const body = new URLSearchParams({
    Action: 'Publish', Version: '2010-03-31', TopicArn: topicArn,
    Subject: String(subject).slice(0, 100), Message: String(message)
  }).toString();
  const nowDate = new Date();
  const amzDate = nowDate.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const headers = { host, 'content-type': 'application/x-www-form-urlencoded', 'x-amz-date': amzDate };
  if (creds.sessionToken) headers['x-amz-security-token'] = creds.sessionToken;
  const signedHeaderNames = Object.keys(headers).sort();
  const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headers[name].trim()}\n`).join('');
  const signedHeaders = signedHeaderNames.join(';');
  const canonicalRequest = ['POST', '/', '', canonicalHeaders, signedHeaders, sha256Hex(body)].join('\n');
  const scope = `${dateStamp}/${region()}/sns/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const kDate = hmac(`AWS4${creds.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region());
  const kService = hmac(kRegion, 'sns');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');
  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const response = await requestRaw({ hostname: host, path: '/', method: 'POST', headers, body, timeoutMs: 6000 });
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`SNS publish failed with HTTP ${response.status}`);
  }
  const messageId = (response.body.match(/<MessageId>([^<]+)<\/MessageId>/) || [])[1] || null;
  return { delivered: true, mode: 'sns', messageId };
}

/* Publish a booking notification; never throws — falls back to simulated. */
async function publishNotification(notification) {
  if (!snsTopicArn()) return { delivered: false, mode: 'simulated', reason: 'SNS_TOPIC_ARN is not set' };
  try {
    return await publishToSns({
      subject: `CaptureMoments booking ${notification.event}`,
      message: JSON.stringify({ event: notification.event, timestamp: notification.timestamp, ...notification.payload })
    });
  } catch (error) {
    return { delivered: false, mode: 'simulated-fallback', reason: error.message };
  }
}

module.exports = { BUILD_MARKER, region, snsTopicArn, serviceStatus, publishToSns, publishNotification, _setTransport };
