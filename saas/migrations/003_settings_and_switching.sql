ALTER TABLE users
  ADD view ENUM('simple','pro') NOT NULL DEFAULT 'simple',
  ADD notify_video TINYINT(1) NOT NULL DEFAULT 1,
  ADD notify_usage TINYINT(1) NOT NULL DEFAULT 1,
  ADD next_ai ENUM('ours','own') NULL COMMENT 'switch waiting for the paid period to end',
  ADD ai_key_error VARCHAR(300) NULL COMMENT 'why their own AI last refused; NULL = fine',
  ADD ai_key_at DATETIME NULL;

ALTER TABLE sessions
  ADD device VARCHAR(80) NOT NULL DEFAULT '',
  ADD created_at DATETIME NULL,
  ADD last_seen_at DATETIME NULL;

ALTER TABLE jobs
  ADD ai TEXT NULL COMMENT 'sealed: the AI this job started with';

ALTER TABLE reports
  ADD replied_at DATETIME NULL,
  ADD seen TINYINT(1) NOT NULL DEFAULT 1 COMMENT '0 = an answer the customer has not read';

CREATE TABLE ai_switches (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  from_ai ENUM('ours','own') NOT NULL,
  to_ai ENUM('ours','own') NOT NULL,
  plan_code VARCHAR(40) NOT NULL DEFAULT '',
  how VARCHAR(190) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id, id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

UPDATE users u JOIN subscriptions s ON s.user_id = u.id AND s.status IN ('active','past_due') JOIN plans p ON p.id = s.plan_id
  SET u.ai_mode = p.family WHERE u.ai_mode <> p.family;

UPDATE users SET ai_provider = NULL, ai_model = NULL, ai_key = NULL WHERE ai_mode = 'ours';
