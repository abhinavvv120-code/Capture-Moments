-- ============================================================================
-- CaptureMoments V4 — Amazon RDS MySQL schema (AWS phase)
-- ----------------------------------------------------------------------------
-- Locally the app stores user data in data/db.json and the catalogue in
-- seed.js. On AWS both move into RDS MySQL (db.t3.micro, MySQL 8.0,
-- ap-south-1 Mumbai) and this schema is the contract between them:
-- every table below mirrors a JSON collection / seed structure 1:1, so the
-- migration is mechanical, not a redesign.
--
-- Money is stored in whole rupees (INT) — the app never deals in paise.
-- Dates that are pure calendar days use DATE; timestamps use DATETIME(3)
-- in UTC. Passwords are scrypt hashes ("salt:hash"), never plain text.
--
-- SWITCH-OVER (read before the AWS phase — honest status):
--   The shipped V4 server reads/writes data/db.json ONLY. Setting the
--   DB_* variables in .env.example does not switch it to RDS; a MySQL
--   data layer still has to be written once the AWS account exists
--   (that needs a driver dependency, breaking zero-dependency local
--   mode, so it lands as an AWS-only layer, not a local change).
--   Migration order when that day comes:
--     1. Create the RDS MySQL 8 instance (private subnets, ap-south-1),
--        run this file, then load photographers/packages/portfolio/
--        booked-dates/reviews from seed.js.
--     2. Create a least-privilege app user (example at the bottom) and
--        put its password in Secrets Manager — never in source or .env
--        committed to git. The app never uses the RDS master user.
--     3. Copy users/bookings/reviews/notifications from db.json in FK
--        order (users -> bookings -> timeline/reviews/notifications),
--        preserving ids, then set sequences.next_value past the highest
--        existing CM-2026-#### number.
--     4. Point the EC2 environment at DB_HOST etc., restart, and verify
--        /api/health, a login, a waiting-list booking and an assignment
--        before switching DNS/CloudFront over.
-- ============================================================================

CREATE DATABASE IF NOT EXISTS capturemoments
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE capturemoments;

-- ----------------------------------------------------------------------------
-- users — registered accounts. First account created becomes ADMIN.
-- IAM parallel: least-privilege roles; the app DB user gets only the
-- privileges it needs on this database, never RDS master credentials.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            VARCHAR(40)  NOT NULL PRIMARY KEY,          -- 'u-<ts>-<rand>'
  name          VARCHAR(80)  NOT NULL,
  email         VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,                      -- scrypt salt:hash
  role          ENUM('ADMIN', 'CUSTOMER') NOT NULL DEFAULT 'CUSTOMER',
  token_version INT          NOT NULL DEFAULT 0,            -- bumped on password
                                                            -- change; revokes
                                                            -- older tokens
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_users_email (email),
  CONSTRAINT chk_users_name CHECK (CHAR_LENGTH(name) BETWEEN 2 AND 80),
  CONSTRAINT chk_users_email CHECK (email LIKE '%_@_%._%' AND email = LOWER(email)),
  CONSTRAINT chk_users_token_version CHECK (token_version >= 0)
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- photographers — the catalogue (seed.js PHOTOGRAPHERS).
-- specialties / languages / equipment / rating_distribution are JSON
-- columns locally; in a stricter normalisation they become join tables,
-- but JSON keeps the V4 API shape identical after migration.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS photographers (
  id                  VARCHAR(20)   NOT NULL PRIMARY KEY,   -- 'ph1' .. 'ph12'
  name                VARCHAR(80)   NOT NULL,
  city                VARCHAR(60)   NOT NULL,
  state               VARCHAR(60)   NOT NULL,
  base_price          INT           NOT NULL,               -- Basic ₹/day
  rating              DECIMAL(3,2)  NOT NULL,
  reviews_count       INT           NOT NULL DEFAULT 0,
  years_experience    INT           NOT NULL,
  events_shot         INT           NOT NULL DEFAULT 0,
  weddings_shot       INT           NOT NULL DEFAULT 0,
  specialties         JSON          NOT NULL,               -- ["Wedding", ...]
  languages           JSON          NOT NULL,
  equipment           JSON          NOT NULL,
  response_time       VARCHAR(40)   NOT NULL,
  verified            BOOLEAN       NOT NULL DEFAULT FALSE,
  badge               VARCHAR(40)   NOT NULL DEFAULT 'Verified',
  image_url           VARCHAR(500)  NOT NULL,               -- S3/CloudFront URL on AWS
  bio                 TEXT          NOT NULL,
  rating_distribution JSON          NOT NULL,               -- {"5":n,"4":n,...}
  created_at          DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at          DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                    ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_photographers_city (city),
  KEY idx_photographers_rating (rating),
  KEY idx_photographers_price (base_price),
  CONSTRAINT chk_photographers_price CHECK (base_price > 0),
  CONSTRAINT chk_photographers_rating CHECK (rating BETWEEN 0 AND 5),
  CONSTRAINT chk_photographers_counts CHECK (
    reviews_count >= 0 AND events_shot >= 0 AND weddings_shot >= 0
    AND years_experience BETWEEN 0 AND 60)
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- packages — Basic / Standard / Premium per photographer.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS packages (
  id             BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  photographer_id VARCHAR(20) NOT NULL,
  tier           ENUM('Basic', 'Standard', 'Premium') NOT NULL,
  price_per_day  INT          NOT NULL,
  hours          INT          NOT NULL,
  edited_photos  INT          NOT NULL,
  delivery_days  INT          NOT NULL,
  photographers  INT          NOT NULL DEFAULT 1,
  features       JSON         NOT NULL,                     -- ["4 hours...", ...]
  is_popular     BOOLEAN      NOT NULL DEFAULT FALSE,
  UNIQUE KEY uq_packages_photographer_tier (photographer_id, tier),
  CONSTRAINT chk_packages_positive CHECK (
    price_per_day > 0 AND hours BETWEEN 1 AND 24
    AND edited_photos >= 0 AND delivery_days >= 0 AND photographers >= 1),
  CONSTRAINT fk_packages_photographer
    FOREIGN KEY (photographer_id) REFERENCES photographers (id)
    ON DELETE CASCADE
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- portfolio_images — gallery frames with event + city captions.
-- On AWS the files live in S3 behind CloudFront; only URLs live here.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS portfolio_images (
  id              BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  photographer_id VARCHAR(20)  NOT NULL,
  url             VARCHAR(500) NOT NULL,
  caption         VARCHAR(255) NOT NULL,
  event_type      VARCHAR(60)  NOT NULL,
  city            VARCHAR(60)  NOT NULL,
  sort_order      INT          NOT NULL DEFAULT 0,
  KEY idx_portfolio_photographer (photographer_id, sort_order),
  CONSTRAINT fk_portfolio_photographer
    FOREIGN KEY (photographer_id) REFERENCES photographers (id)
    ON DELETE CASCADE
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- photographer_booked_dates — pre-booked seed calendar.
-- Live availability = these dates UNION non-cancelled booking ranges.
-- The double-booking check runs inside a transaction with
-- SELECT ... FOR UPDATE on the photographer row, so two simultaneous
-- requests for the same date cannot both succeed.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS photographer_booked_dates (
  photographer_id VARCHAR(20) NOT NULL,
  booked_date     DATE        NOT NULL,
  PRIMARY KEY (photographer_id, booked_date),
  CONSTRAINT fk_booked_dates_photographer
    FOREIGN KEY (photographer_id) REFERENCES photographers (id)
    ON DELETE CASCADE
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- photographer_blocked_dates — admin-set unavailable dates (leave,
-- illness). Distinct from photographer_booked_dates (seed calendar)
-- because these are runtime data with an author and a reason; the API
-- merges both into the public bookedDates. Blocking a date that holds
-- a live booking is rejected in the API (409); the check below only
-- guards shape, the cross-table rule lives in the transaction.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS photographer_blocked_dates (
  photographer_id VARCHAR(20)  NOT NULL,
  blocked_date    DATE         NOT NULL,
  reason          VARCHAR(200) NULL,
  created_by      VARCHAR(40)  NULL,                        -- admin user id
  created_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (photographer_id, blocked_date),
  CONSTRAINT fk_blocked_dates_photographer
    FOREIGN KEY (photographer_id) REFERENCES photographers (id)
    ON DELETE CASCADE,
  CONSTRAINT fk_blocked_dates_creator
    FOREIGN KEY (created_by) REFERENCES users (id)
    ON DELETE SET NULL
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- bookings — the heart of the system.
-- Lifecycle: WAITING_LIST -> CONFIRMED -> COMPLETED, or -> CANCELLED
-- (only after the photographer has been informed).
-- advance_amount is 20% of total_price, due only once CONFIRMED;
-- advance_due_now is derived in the API, never stored, so it can never
-- disagree with the status.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bookings (
  id                     VARCHAR(20)  NOT NULL PRIMARY KEY, -- 'CM-2026-1001'
  user_id                VARCHAR(40)  NOT NULL,
  photographer_id        VARCHAR(20)  NOT NULL,
  assigned_photographer  VARCHAR(80)  NULL,                 -- display name, set on assignment
  assigned_photographer_id VARCHAR(20) NULL,                -- catalogue id, set on assignment
  package_tier           ENUM('Basic', 'Standard', 'Premium') NOT NULL,
  package_price_per_day  INT          NOT NULL,
  event_type             VARCHAR(60)  NOT NULL,
  city                   VARCHAR(60)  NOT NULL,
  start_date             DATE         NOT NULL,
  days                   INT          NOT NULL DEFAULT 1,
  venue                  VARCHAR(160) NOT NULL DEFAULT '',
  notes                  VARCHAR(600) NOT NULL DEFAULT '',
  customer_name          VARCHAR(80)  NOT NULL,
  mobile                 VARCHAR(15)  NOT NULL DEFAULT '',
  total_price            INT          NOT NULL,
  advance_amount         INT          NOT NULL,               -- 20% of total
  balance_amount         INT          NOT NULL,               -- 80% of total
  status                 ENUM('WAITING_LIST', 'CONFIRMED', 'COMPLETED', 'CANCELLED')
                         NOT NULL DEFAULT 'WAITING_LIST',
  photographer_informed  BOOLEAN      NOT NULL DEFAULT FALSE,
  cancel_reason          VARCHAR(300) NULL,
  reschedule_count       INT          NOT NULL DEFAULT 0,
  created_at             DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at             DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                      ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_bookings_user (user_id, created_at),
  KEY idx_bookings_photographer_dates (photographer_id, start_date, status),
  KEY idx_bookings_status (status),
  KEY idx_bookings_city (city),
  CONSTRAINT fk_bookings_user
    FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_bookings_photographer
    FOREIGN KEY (photographer_id) REFERENCES photographers (id),
  CONSTRAINT fk_bookings_assigned_photographer
    FOREIGN KEY (assigned_photographer_id) REFERENCES photographers (id),
  CONSTRAINT chk_bookings_days CHECK (days BETWEEN 1 AND 7),
  CONSTRAINT chk_bookings_money CHECK (
    total_price = package_price_per_day * days
    AND advance_amount = ROUND(total_price * 0.2)
    AND advance_amount + balance_amount = total_price
  ),
  CONSTRAINT chk_bookings_assigned CHECK (
    status IN ('WAITING_LIST', 'CANCELLED')
    OR assigned_photographer_id IS NOT NULL
  ),
  CONSTRAINT chk_bookings_cancel_informed CHECK (
    status <> 'CANCELLED' OR photographer_informed = TRUE
  ),
  CONSTRAINT chk_bookings_reschedules CHECK (reschedule_count >= 0),
  CONSTRAINT chk_bookings_mobile CHECK (mobile REGEXP '^[6-9][0-9]{9}$'),
  CONSTRAINT chk_bookings_prices_positive CHECK (
    package_price_per_day > 0 AND total_price > 0
    AND advance_amount >= 0 AND balance_amount >= 0)
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- booking_timeline — append-only status history shown to the customer.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_timeline (
  id         BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  booking_id VARCHAR(20)  NOT NULL,
  status     ENUM('WAITING_LIST', 'CONFIRMED', 'COMPLETED', 'CANCELLED') NOT NULL,
  note       VARCHAR(600) NOT NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_timeline_booking (booking_id, created_at),
  CONSTRAINT fk_timeline_booking
    FOREIGN KEY (booking_id) REFERENCES bookings (id)
    ON DELETE CASCADE
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- reviews — verified-booking reviews only.
-- UNIQUE (booking_id) enforces "one review per booking" in the database
-- itself, not just in application code. Seed reviews have booking_id NULL
-- and user_id NULL (MySQL allows multiple NULLs in a unique key).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reviews (
  id               VARCHAR(40)  NOT NULL PRIMARY KEY,
  photographer_id  VARCHAR(20)  NOT NULL,
  booking_id       VARCHAR(20)  NULL,
  user_id          VARCHAR(40)  NULL,
  author_name      VARCHAR(80)  NOT NULL,
  rating           INT          NOT NULL,
  event_type       VARCHAR(60)  NOT NULL,
  comment          VARCHAR(800) NOT NULL,
  verified_booking BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_reviews_booking (booking_id),
  KEY idx_reviews_photographer (photographer_id, created_at),
  CONSTRAINT fk_reviews_photographer
    FOREIGN KEY (photographer_id) REFERENCES photographers (id),
  CONSTRAINT fk_reviews_booking
    FOREIGN KEY (booking_id) REFERENCES bookings (id),
  CONSTRAINT fk_reviews_user
    FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- notifications — the SNS outbox.
-- The API inserts a row here in the same transaction as the booking
-- change; a Lambda (triggered via SNS / scheduled poll) delivers the
-- email/SMS and stamps sent_at. Locally this table is db.notifications
-- and the admin dashboard reads it directly.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id         VARCHAR(60)  NOT NULL PRIMARY KEY,
  type       ENUM('BOOKING_CREATED', 'BOOKING_CONFIRMED',
                  'BOOKING_COMPLETED', 'BOOKING_CANCELLED',
                  'BOOKING_RESCHEDULED') NOT NULL,
  message    VARCHAR(600) NOT NULL,
  channel    VARCHAR(40)  NOT NULL DEFAULT 'SNS',
  booking_id VARCHAR(20)  NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  sent_at    DATETIME(3)  NULL,
  KEY idx_notifications_created (created_at),
  CONSTRAINT fk_notifications_booking
    FOREIGN KEY (booking_id) REFERENCES bookings (id)
    ON DELETE SET NULL
) ENGINE = InnoDB;

-- ----------------------------------------------------------------------------
-- sequences — booking id generator (CM-2026-1001, 1002, ...).
-- UPDATE sequences SET next_value = next_value + 1 ... inside the booking
-- transaction guarantees unique, gapless-enough ids.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sequences (
  name       VARCHAR(40) NOT NULL PRIMARY KEY,
  next_value BIGINT      NOT NULL
) ENGINE = InnoDB;

INSERT INTO sequences (name, next_value)
VALUES ('booking', 1001)
ON DUPLICATE KEY UPDATE name = name;

-- ----------------------------------------------------------------------------
-- Example admin queries (the dashboard, in SQL):
--   Revenue:        SELECT COALESCE(SUM(total_price),0) FROM bookings
--                   WHERE status IN ('CONFIRMED','COMPLETED');
--   Advance due:    SELECT COALESCE(SUM(advance_amount),0) FROM bookings
--                   WHERE status = 'CONFIRMED';
--   By city:        SELECT city, COUNT(*) FROM bookings GROUP BY city;
--   Revenue/month:  SELECT DATE_FORMAT(start_date,'%Y-%m') AS month,
--                          SUM(total_price) FROM bookings
--                   WHERE status IN ('CONFIRMED','COMPLETED')
--                   GROUP BY month ORDER BY month;
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- Least-privilege app user (run once as the RDS master user, with a real
-- password from Secrets Manager — never commit that password):
--   CREATE USER 'capturemoments_app'@'%' IDENTIFIED BY '<from Secrets Manager>';
--   GRANT SELECT, INSERT, UPDATE, DELETE ON capturemoments.* TO 'capturemoments_app'@'%';
-- No DDL, no GRANT OPTION, no access to other databases: if the EC2 box
-- is compromised, the attacker still cannot drop tables or read mysql.*.
-- Restrict the RDS security group to the EC2 security group on 3306 only.
-- Further hardening for the AWS phase:
--   * Enable RDS storage encryption (KMS) + automated backups / PITR;
--     snapshots inherit the same least-privilege rule.
--   * Require TLS for app connections (rds.force_ssl=1 in the parameter
--     group) so credentials/hashes never cross the VPC in clear text.
--   * Rotate the app password via Secrets Manager rotation; the app
--     reads it at boot, never from a committed .env.
--   * The catalogue tables (photographers/packages/portfolio) are
--     read-only at runtime: a second DB user with SELECT-only on those
--     tables is an easy extra boundary if the API is ever split.
--   * Booking creation / assignment / reschedule run in one transaction
--     with SELECT ... FOR UPDATE on the photographer row (see
--     photographer_booked_dates note) — the RDS equivalent of the JSON
--     store's single-process synchronous check-and-insert.
-- ----------------------------------------------------------------------------
