'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const temporaryDatabase = path.join(os.tmpdir(), `capturemoments-aws-test-${process.pid}-${Date.now()}.json`);
process.env.DB_FILE = temporaryDatabase;
process.env.ADMIN_EMAIL = '';
process.env.ADMIN_EMAILS = '';
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';
delete process.env.SNS_TOPIC_ARN;

const aws = require('../server/aws');
const { start } = require('../server/server');

const root = path.resolve(__dirname, '..');
let server;
let base;

async function call(pathname, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html */ }
  return { status: response.status, text, json, setCookie: response.headers.get('set-cookie') || '' };
}
const cookieOf = (result) => result.setCookie.split(';')[0];

test.before(async () => {
  await fs.rm(temporaryDatabase, { force: true });
  server = await start();
  if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(temporaryDatabase, { force: true });
});

test('intro home page, dedicated login/signup/admin routes and build marker', async () => {
  const home = await call('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /class="intro"/);
  assert.match(home.text, /aria-label="Capture Moments"/);
  assert.match(home.text, /CAPTUREMOMENTS V7 · AWS \+ intro build · 22 Dec 2026 · photos v2/);
  assert.match(home.text, /href="\/admin"/);
  for (const [route, marker] of [['/login', 'id="login-form"'], ['/signup', 'id="signup-form"'], ['/admin', 'id="admin-root"'], ['/login/', 'id="login-form"']]) {
    const page = await call(route);
    assert.equal(page.status, 200, route);
    assert.match(page.text, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), route);
    assert.match(page.text, /capture<span>moments<\/span>/);
  }
  const health = await call('/api/health');
  assert.equal(health.json.ok, true);
  assert.match(health.json.build, /AWS \+ intro build · 22 Dec 2026 · photos v2/);
  assert.equal(health.json.aws.region, 'ap-south-1');
  assert.equal(health.json.aws.mode, 'simulated');
  const list = await call('/api/photographers');
  assert.equal(list.status, 200);
  const covers = list.json.photographers.map((item) => item.portfolio[0].src);
  assert.equal(covers.length, 12);
  assert.equal(new Set(covers).size, 12, 'all 12 card cover URLs differ');
  for (const item of list.json.photographers) {
    assert.equal(item.portfolio.length, 8);
    for (const photo of item.portfolio) assert.match(photo.src, /\?v=20261222b$/, 'photo URLs are cache-busted (photos v2)');
  }
});

test('auth flow over HTTP: register, me, logout, wrong password, login, duplicate', async () => {
  const registered = await call('/api/auth/register', { method: 'POST', body: { name: 'Admin One', email: 'admin@example.test', password: 'securePass1' } });
  assert.equal(registered.status, 201);
  assert.equal(registered.json.user.role, 'ADMIN', 'empty ADMIN_EMAILS: first account is admin');
  assert.match(registered.setCookie, /HttpOnly/);
  assert.doesNotMatch(registered.setCookie, /Secure/, 'localhost cookie must not be Secure-only');
  const adminCookie = cookieOf(registered);

  const me = await call('/api/auth/me', { cookie: adminCookie });
  assert.equal(me.json.user.email, 'admin@example.test');

  const duplicate = await call('/api/auth/register', { method: 'POST', body: { name: 'Copy Cat', email: 'admin@example.test', password: 'securePass2' } });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.json.error.code, 'EMAIL_EXISTS');

  const invalid = await call('/api/auth/register', { method: 'POST', body: { name: 'X', email: 'not-an-email', password: 'short' } });
  assert.equal(invalid.status, 422);
  assert.ok(invalid.json.error.fields.email);
  assert.ok(invalid.json.error.fields.password);

  await call('/api/auth/logout', { method: 'POST', body: {}, cookie: adminCookie });
  const afterLogout = await call('/api/auth/me', { cookie: adminCookie });
  assert.equal(afterLogout.json.user, null);

  const wrong = await call('/api/auth/login', { method: 'POST', body: { email: 'admin@example.test', password: 'wrongPass9' } });
  assert.equal(wrong.status, 401);
  assert.match(wrong.json.error.message, /incorrect/);

  const login = await call('/api/auth/login', { method: 'POST', body: { email: 'admin@example.test', password: 'securePass1' } });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.role, 'ADMIN');
});

test('admin AWS status: anonymous and customer denied, admin sees services', async () => {
  const anonymous = await call('/api/admin/aws-status');
  assert.equal(anonymous.status, 401);

  const customer = await call('/api/auth/register', { method: 'POST', body: { name: 'Customer One', email: 'customer@example.test', password: 'securePass3' } });
  assert.equal(customer.json.user.role, 'CUSTOMER');
  const denied = await call('/api/admin/aws-status', { cookie: cookieOf(customer) });
  assert.equal(denied.status, 403);
  assert.doesNotMatch(JSON.stringify(denied.json), /CloudFront/, 'no admin data leaked to customers');

  const login = await call('/api/auth/login', { method: 'POST', body: { email: 'admin@example.test', password: 'securePass1' } });
  const status = await call('/api/admin/aws-status', { cookie: cookieOf(login) });
  assert.equal(status.status, 200);
  assert.equal(status.json.region, 'ap-south-1');
  assert.equal(status.json.billingRegion, 'us-east-1');
  const ids = status.json.services.map((service) => service.id);
  for (const id of ['budgets', 'cloudfront-s3', 'ec2', 'iam', 'rds', 'sns-lambda', 'cloudwatch', 'secrets', 'vpc', 'acm-route53']) {
    assert.ok(ids.includes(id), `missing AWS service ${id}`);
  }
  assert.ok(status.json.services.every((service) => service.state === 'simulated'));
  assert.doesNotMatch(JSON.stringify(status.json), /AKIA|secretAccessKey/i);
});

test('AWS adapter: simulated without topic, signed SNS publish with mocked transport', async () => {
  delete process.env.SNS_TOPIC_ARN;
  const simulated = await aws.publishNotification({ event: 'created', timestamp: new Date().toISOString(), payload: { bookingId: 'CM-TEST' } });
  assert.deepEqual({ delivered: simulated.delivered, mode: simulated.mode }, { delivered: false, mode: 'simulated' });

  process.env.SNS_TOPIC_ARN = 'arn:aws:sns:ap-south-1:123456789012:captureMoments-booking-events';
  process.env.AWS_ACCESS_KEY_ID = 'AKIAEXAMPLETESTONLY';
  process.env.AWS_SECRET_ACCESS_KEY = 'example-secret-for-test-only';
  let captured = null;
  aws._setTransport(async (request) => {
    captured = request;
    return { status: 200, body: '<PublishResponse><PublishResult><MessageId>msg-123</MessageId></PublishResult></PublishResponse>' };
  });
  try {
    const published = await aws.publishNotification({ event: 'assigned', timestamp: new Date().toISOString(), payload: { bookingId: 'CM-TEST', status: 'CONFIRMED' } });
    assert.equal(published.delivered, true);
    assert.equal(published.mode, 'sns');
    assert.equal(published.messageId, 'msg-123');
    assert.equal(captured.hostname, 'sns.ap-south-1.amazonaws.com');
    assert.match(captured.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLETESTONLY\/\d{8}\/ap-south-1\/sns\/aws4_request/);
    assert.match(captured.body, /Action=Publish/);
    assert.match(decodeURIComponent(captured.body), /captureMoments-booking-events/);

    aws._setTransport(async () => { throw new Error('network down'); });
    const fallback = await aws.publishNotification({ event: 'created', timestamp: new Date().toISOString(), payload: {} });
    assert.equal(fallback.delivered, false);
    assert.equal(fallback.mode, 'simulated-fallback');
  } finally {
    aws._setTransport(null);
    delete process.env.SNS_TOPIC_ARN;
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.AWS_SECRET_ACCESS_KEY;
  }
});

test('AWS templates and docs are complete and contain no real secrets', async () => {
  const template = await fs.readFile(path.join(root, 'aws/cloudformation.yaml'), 'utf8');
  for (const resource of ['AWS::Budgets::Budget', 'AWS::S3::Bucket', 'AWS::CloudFront::Distribution',
    'AWS::CloudFront::OriginAccessControl', 'AWS::EC2::Instance', 'AWS::IAM::Role', 'AWS::RDS::DBInstance',
    'AWS::SNS::Topic', 'AWS::Lambda::Function', 'AWS::Logs::LogGroup', 'AWS::CloudWatch::Alarm', 'AWS::EC2::VPC']) {
    assert.ok(template.includes(resource), `template missing ${resource}`);
  }
  assert.match(template, /PublicAccessBlockConfiguration/);
  assert.match(template, /PubliclyAccessible: false/);
  assert.match(template, /ManageMasterUserPassword: true/);
  assert.doesNotMatch(template, /AKIA[0-9A-Z]{16}/);

  const policy = JSON.parse(await fs.readFile(path.join(root, 'aws/iam-policy.json'), 'utf8'));
  const actions = policy.Statement.flatMap((statement) => statement.Action);
  assert.deepEqual(actions.sort(), ['logs:CreateLogStream', 'logs:PutLogEvents', 's3:GetObject',
    'secretsmanager:GetSecretValue', 'sns:Publish', 'ssm:GetParameter'].sort());

  const lambda = require(path.join(root, 'aws/lambda/index.js'));
  const result = await lambda.handler({ Records: [{ Sns: { Message: JSON.stringify({ event: 'created', bookingId: 'CM-1' }) } }] });
  assert.deepEqual(result, { ok: true, processed: 1 });

  const guide = await fs.readFile(path.join(root, 'AWS-DEPLOYMENT.md'), 'utf8');
  assert.match(guide, /Budget alarm FIRST/);
  assert.match(guide, /Teardown/);
  assert.match(guide, /simulated/i);

  const envExample = await fs.readFile(path.join(root, '.env.example'), 'utf8');
  for (const key of ['AWS_REGION', 'SNS_TOPIC_ARN', 'S3_ASSET_BUCKET', 'DATABASE_URL']) {
    assert.ok(envExample.includes(`${key}=`), `.env.example missing ${key}`);
  }
});
