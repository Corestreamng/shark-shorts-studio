ALTER TABLE users
  MODIFY role ENUM('user','support','admin') NOT NULL DEFAULT 'user',
  ADD approval ENUM('pending','approved','declined') NOT NULL DEFAULT 'pending' AFTER suspended,
  ADD currency CHAR(3) NULL,
  ADD credit_tokens BIGINT NOT NULL DEFAULT 0,
  ADD credit_videos INT NOT NULL DEFAULT 0,
  ADD totp_secret TEXT NULL,
  ADD totp_last BIGINT NOT NULL DEFAULT 0,
  ADD alerted VARCHAR(20) NOT NULL DEFAULT '',
  ADD INDEX (approval);
UPDATE users SET approval = 'approved';

ALTER TABLE sessions ADD is_admin TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE plans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  family ENUM('ours','own') NOT NULL,
  name VARCHAR(40) NOT NULL,
  blurb VARCHAR(200) NOT NULL DEFAULT '',
  sort INT NOT NULL DEFAULT 0,
  is_free TINYINT(1) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 0,
  tokens BIGINT NULL COMMENT 'per month; NULL = no cap',
  videos INT NULL COMMENT 'per month; NULL = no cap',
  max_seconds INT NOT NULL,
  storage_mb INT NOT NULL,
  retention_days INT NOT NULL,
  projects INT NOT NULL,
  priority TINYINT NOT NULL DEFAULT 0,
  watermark TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO plans (code, family, name, blurb, sort, is_free, active, tokens, videos, max_seconds, storage_mb, retention_days, projects, priority, watermark) VALUES
  ('ours-free', 'ours', 'Free', 'Make real videos and see if it suits you.', 1, 1, 1, 200000, 3, 60, 500, 14, 10, 0, 1),
  ('ours-creator', 'ours', 'Creator', 'For a channel that posts every week.', 2, 0, 0, 2000000, 20, 120, 3000, 60, 60, 5, 0),
  ('ours-pro', 'ours', 'Pro', 'For daily posting and longer videos.', 3, 0, 0, 6000000, 60, 300, 10000, 180, 200, 10, 0),
  ('own-free', 'own', 'Free', 'Connect your own AI and try the studio.', 1, 1, 1, NULL, 3, 60, 500, 14, 10, 0, 1),
  ('own-creator', 'own', 'Creator', 'Your AI account, our studio, every week.', 2, 0, 0, NULL, 20, 120, 3000, 60, 60, 5, 0),
  ('own-pro', 'own', 'Pro', 'Your AI account, daily posting, longer videos.', 3, 0, 0, NULL, 60, 300, 10000, 180, 200, 10, 0);
UPDATE plans p JOIN settings s ON s.k = 'free_allowance' SET p.tokens = CAST(s.v AS UNSIGNED) WHERE p.code = 'ours-free' AND s.v REGEXP '^[0-9]+$';

CREATE TABLE packs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  tokens BIGINT NOT NULL DEFAULT 0,
  videos INT NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO packs (name, tokens, videos) VALUES ('10 more videos', 1000000, 10);

CREATE TABLE prices (
  item ENUM('plan','pack') NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  period ENUM('month','year','once') NOT NULL,
  currency CHAR(3) NOT NULL,
  amount INT UNSIGNED NOT NULL COMMENT 'kobo or cents',
  PRIMARY KEY (item, item_id, period, currency)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE store_products (
  store ENUM('google','apple') NOT NULL,
  product_id VARCHAR(120) NOT NULL,
  plan_id INT UNSIGNED NOT NULL,
  period ENUM('month','year') NOT NULL,
  PRIMARY KEY (store, product_id),
  FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE coupons (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  percent_off TINYINT UNSIGNED NOT NULL,
  max_uses INT UNSIGNED NULL,
  expires_at DATETIME NULL,
  active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE subscriptions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  plan_id INT UNSIGNED NOT NULL,
  status ENUM('active','past_due','ended') NOT NULL,
  provider VARCHAR(16) NOT NULL,
  provider_ref TEXT NULL COMMENT 'sealed: what the provider needs to charge again',
  card VARCHAR(60) NULL,
  period ENUM('month','year') NOT NULL,
  currency CHAR(3) NOT NULL,
  amount INT UNSIGNED NOT NULL,
  period_start DATETIME NOT NULL,
  period_end DATETIME NOT NULL,
  cancel_at_end TINYINT(1) NOT NULL DEFAULT 0,
  next_plan_id INT UNSIGNED NULL,
  next_period ENUM('month','year') NULL,
  attempts TINYINT NOT NULL DEFAULT 0,
  next_attempt_at DATETIME NULL,
  reminded_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id, status),
  INDEX (status, period_end),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (plan_id) REFERENCES plans(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  email VARCHAR(190) NOT NULL,
  subscription_id INT UNSIGNED NULL,
  provider VARCHAR(16) NOT NULL,
  reference VARCHAR(120) NOT NULL UNIQUE,
  kind ENUM('subscribe','renew','topup') NOT NULL,
  plan_id INT UNSIGNED NULL,
  pack_id INT UNSIGNED NULL,
  period ENUM('month','year','once') NOT NULL,
  description VARCHAR(120) NOT NULL,
  currency CHAR(3) NOT NULL,
  amount INT UNSIGNED NOT NULL,
  full_amount INT UNSIGNED NOT NULL COMMENT 'price at renewal, before coupon and unused time',
  coupon_id INT UNSIGNED NULL,
  status ENUM('pending','paid','failed','refunding','refunded') NOT NULL DEFAULT 'pending',
  live TINYINT(1) NOT NULL DEFAULT 0,
  error VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at DATETIME NULL,
  refunded_at DATETIME NULL,
  INDEX (user_id, id),
  INDEX (status, paid_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE credits (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  tokens BIGINT NOT NULL DEFAULT 0,
  videos INT NOT NULL DEFAULT 0,
  reason VARCHAR(190) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id, id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE holds (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  tokens BIGINT NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE renders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  slug VARCHAR(110) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE usage_events
  ADD slug VARCHAR(81) NOT NULL DEFAULT '' AFTER action,
  ADD job_id BIGINT UNSIGNED NULL,
  ADD INDEX (job_id),
  ADD plan_code VARCHAR(40) NOT NULL DEFAULT '' AFTER slug,
  ADD counted TINYINT(1) NOT NULL DEFAULT 1,
  ADD charged TINYINT(1) NOT NULL DEFAULT 1,
  ADD cost_micros BIGINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'US dollars x 1,000,000 at the price when it ran';

CREATE TABLE model_prices (
  provider VARCHAR(16) NOT NULL,
  model VARCHAR(80) NOT NULL,
  input_usd DECIMAL(10,4) NOT NULL COMMENT 'per million tokens',
  output_usd DECIMAL(10,4) NOT NULL,
  PRIMARY KEY (provider, model)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE jobs
  ADD priority TINYINT NOT NULL DEFAULT 0 AFTER state,
  ADD hold_id BIGINT UNSIGNED NULL,
  ADD worker VARCHAR(60) NULL,
  ADD worker_token CHAR(64) NULL,
  ADD heartbeat_at DATETIME NULL,
  ADD INDEX (state, priority, id);

ALTER TABLE reports
  ADD kind ENUM('report','support') NOT NULL DEFAULT 'report' AFTER user_id,
  ADD email VARCHAR(190) NULL AFTER kind,
  ADD details TEXT NULL,
  ADD reply TEXT NULL,
  MODIFY body VARCHAR(4000) NOT NULL;

CREATE TABLE notes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  author VARCHAR(190) NOT NULL,
  body VARCHAR(2000) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  who VARCHAR(190) NOT NULL,
  action VARCHAR(60) NOT NULL,
  target VARCHAR(190) NOT NULL DEFAULT '',
  detail VARCHAR(500) NOT NULL DEFAULT '',
  ip VARCHAR(45) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE seen_events (
  id CHAR(64) PRIMARY KEY,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
UPDATE settings SET v = '1' WHERE k = 'signups_open';
