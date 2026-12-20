-- Reference schema for the AWS RDS MySQL migration. Local development uses data/database.json.
-- Store money as integer INR and dates as DATE. Never store card data in this application.
CREATE TABLE users (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  role ENUM('CUSTOMER','ADMIN') NOT NULL DEFAULT 'CUSTOMER',
  password_salt CHAR(32) NOT NULL,
  password_hash CHAR(128) NOT NULL,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE photographers (
  id VARCHAR(80) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  city VARCHAR(80) NOT NULL,
  bio TEXT NOT NULL,
  specialties JSON NOT NULL,
  languages JSON NOT NULL,
  equipment VARCHAR(240) NOT NULL,
  response_time VARCHAR(100) NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE packages (
  id VARCHAR(80) PRIMARY KEY,
  photographer_id VARCHAR(80) NOT NULL,
  name VARCHAR(40) NOT NULL,
  hours TINYINT UNSIGNED NOT NULL,
  price_inr INT UNSIGNED NOT NULL,
  deliverables JSON NOT NULL,
  teaser_hours SMALLINT UNSIGNED NOT NULL,
  gallery_weeks TINYINT UNSIGNED NOT NULL,
  album_weeks TINYINT UNSIGNED NULL,
  FOREIGN KEY (photographer_id) REFERENCES photographers(id)
);

CREATE TABLE bookings (
  id VARCHAR(32) PRIMARY KEY,
  customer_id CHAR(36) NOT NULL,
  preferred_photographer_id VARCHAR(80) NOT NULL,
  assigned_photographer_id VARCHAR(80) NULL,
  event_type VARCHAR(80) NOT NULL,
  event_date DATE NOT NULL,
  days TINYINT UNSIGNED NOT NULL,
  package_id VARCHAR(80) NOT NULL,
  total_inr INT UNSIGNED NOT NULL,
  advance_inr INT UNSIGNED NOT NULL DEFAULT 0,
  advance_due_by TIMESTAMP NULL,
  advance_received BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('WAITING_LIST','CONFIRMED','COMPLETED','CANCELLED') NOT NULL,
  notes VARCHAR(1000) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES users(id),
  FOREIGN KEY (preferred_photographer_id) REFERENCES photographers(id),
  FOREIGN KEY (assigned_photographer_id) REFERENCES photographers(id),
  FOREIGN KEY (package_id) REFERENCES packages(id),
  INDEX booking_customer_date (customer_id, event_date),
  INDEX booking_photographer_date (assigned_photographer_id, event_date)
);

CREATE TABLE booking_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id VARCHAR(32) NOT NULL,
  status VARCHAR(24) NOT NULL,
  actor_id VARCHAR(80) NOT NULL,
  note VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id)
);

CREATE TABLE reviews (
  id CHAR(36) PRIMARY KEY,
  booking_id VARCHAR(32) NOT NULL UNIQUE,
  customer_id CHAR(36) NOT NULL,
  photographer_id VARCHAR(80) NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  review_text VARCHAR(1200) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  FOREIGN KEY (customer_id) REFERENCES users(id),
  FOREIGN KEY (photographer_id) REFERENCES photographers(id)
);

CREATE TABLE blocked_dates (
  id CHAR(36) PRIMARY KEY,
  photographer_id VARCHAR(80) NOT NULL,
  blocked_date DATE NOT NULL,
  reason VARCHAR(200) NOT NULL DEFAULT '',
  created_by CHAR(36) NOT NULL,
  UNIQUE KEY photographer_blocked_date (photographer_id, blocked_date),
  FOREIGN KEY (photographer_id) REFERENCES photographers(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE notifications (
  id CHAR(36) PRIMARY KEY,
  event_name VARCHAR(40) NOT NULL,
  topic_arn VARCHAR(255) NOT NULL,
  payload JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE revoked_tokens (
  jti CHAR(36) PRIMARY KEY,
  expires_at TIMESTAMP NOT NULL,
  INDEX revoked_expiry (expires_at)
);
