-- ============================================================================
-- CaptureMoments – AWS RDS MySQL Schema
-- ============================================================================
-- Run this schema automatically via db/mysqlAdapter.js or manually in MySQL
-- when migrating from local JSON storage (DB_DRIVER=json) to Amazon RDS
-- for MySQL (DB_DRIVER=mysql).
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(30) DEFAULT '',
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
  created_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS photographers (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  city VARCHAR(80) NOT NULL,
  specialization VARCHAR(160) NOT NULL,
  events_json JSON NOT NULL,
  rating DECIMAL(3,2) NOT NULL DEFAULT 4.80,
  reviews_count INT NOT NULL DEFAULT 0,
  verified TINYINT(1) NOT NULL DEFAULT 1,
  price_per_day INT NOT NULL,
  experience_years INT NOT NULL DEFAULT 5,
  photo VARCHAR(255) NOT NULL,
  bio TEXT NOT NULL,
  languages_json JSON NOT NULL,
  packages_json JSON NOT NULL,
  portfolio_json JSON NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id VARCHAR(64) PRIMARY KEY,
  photographer_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) DEFAULT NULL,
  author_name VARCHAR(120) NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  rating INT NOT NULL,
  comment TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  INDEX idx_reviews_photographer (photographer_id)
);

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(64) PRIMARY KEY,
  booking_code VARCHAR(40) NOT NULL UNIQUE,
  user_id VARCHAR(64) NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_email VARCHAR(160) NOT NULL,
  customer_phone VARCHAR(30) NOT NULL,
  photographer_id VARCHAR(64) NOT NULL,
  photographer_name VARCHAR(120) NOT NULL,
  city VARCHAR(80) NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  package_tier ENUM('Basic', 'Standard', 'Premium') NOT NULL,
  event_date DATE NOT NULL,
  days INT NOT NULL DEFAULT 1,
  venue VARCHAR(255) DEFAULT '',
  notes TEXT,
  package_price_per_day INT NOT NULL,
  total_price INT NOT NULL,
  advance_amount INT NOT NULL,
  balance_amount INT NOT NULL,
  status ENUM('WAITING_LIST', 'CONFIRMED', 'CANCELLED') NOT NULL DEFAULT 'WAITING_LIST',
  assigned_cameraman VARCHAR(120) DEFAULT '',
  photographer_informed TINYINT(1) NOT NULL DEFAULT 0,
  cancel_reason VARCHAR(255) DEFAULT '',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  INDEX idx_bookings_user (user_id),
  INDEX idx_bookings_photographer_date (photographer_id, event_date)
);

CREATE TABLE IF NOT EXISTS favourites (
  user_id VARCHAR(64) NOT NULL,
  photographer_id VARCHAR(64) NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, photographer_id)
);

CREATE TABLE IF NOT EXISTS notifications_log (
  id VARCHAR(64) PRIMARY KEY,
  event_type VARCHAR(64) NOT NULL,
  booking_code VARCHAR(40) NOT NULL,
  recipient_email VARCHAR(160) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  channel VARCHAR(64) NOT NULL,
  aws_targets_json JSON NOT NULL,
  created_at DATETIME NOT NULL
);
