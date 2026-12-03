-- Khởi tạo 3 database độc lập cho 3 dịch vụ Express (Database-per-Service)
-- Chạy tự động khi PostgreSQL container khởi tạo lần đầu

CREATE USER core_user WITH PASSWORD 'core_dev_pass';
CREATE USER payment_user WITH PASSWORD 'payment_dev_pass';
CREATE USER notification_user WITH PASSWORD 'notification_dev_pass';

CREATE DATABASE cinema_core OWNER core_user;
CREATE DATABASE cinema_payment OWNER payment_user;
CREATE DATABASE cinema_notification OWNER notification_user;

GRANT ALL PRIVILEGES ON DATABASE cinema_core TO core_user;
GRANT ALL PRIVILEGES ON DATABASE cinema_payment TO payment_user;
GRANT ALL PRIVILEGES ON DATABASE cinema_notification TO notification_user;
