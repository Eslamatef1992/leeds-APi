-- Leeds Ceramic schema (MySQL 8 / MariaDB 10.5+)
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS admins (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'editor',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  model VARCHAR(120) NOT NULL,
  slug VARCHAR(190) NOT NULL UNIQUE,
  size VARCHAR(40) NULL,
  color VARCHAR(60) NULL,
  color_family VARCHAR(40) NULL,
  finish VARCHAR(40) NULL,
  body_type VARCHAR(60) NULL,
  cut VARCHAR(40) NULL,
  effect VARCHAR(60) NULL,
  thickness VARCHAR(20) NULL,
  roughness VARCHAR(20) NULL,
  faces VARCHAR(20) NULL,
  factory VARCHAR(120) NULL,
  reference_code VARCHAR(60) NULL,
  description TEXT NULL,
  description_ar TEXT NULL,
  cover_image VARCHAR(500) NULL,
  featured TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('published','draft') NOT NULL DEFAULT 'published',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_products_model (model),
  INDEX idx_products_size (size),
  INDEX idx_products_effect (effect),
  INDEX idx_products_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS product_images (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  url VARCHAR(500) NOT NULL,
  kind ENUM('gallery','ambience','texture') NOT NULL DEFAULT 'gallery',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS downloads (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(190) NOT NULL,
  title_ar VARCHAR(190) NULL,
  category ENUM('catalogue','technical','certificate','installation','other') NOT NULL DEFAULT 'catalogue',
  file_url VARCHAR(500) NOT NULL,
  cover_image VARCHAR(500) NULL,
  product_id INT UNSIGNED NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NULL,
  phone VARCHAR(40) NULL,
  subject VARCHAR(190) NULL,
  message TEXT NOT NULL,
  product_id INT UNSIGNED NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS settings (
  `key` VARCHAR(80) PRIMARY KEY,
  `value` TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Dropdown lists managed by super admins (sizes, colours, finishes…). Products store the `value`.
CREATE TABLE IF NOT EXISTS attributes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(30) NOT NULL,
  value VARCHAR(100) NOT NULL,
  label_en VARCHAR(120) NULL,
  label_ar VARCHAR(120) NULL,
  parent VARCHAR(100) NULL,
  hex VARCHAR(9) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE KEY uniq_type_value (type, value),
  KEY idx_type (type, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
