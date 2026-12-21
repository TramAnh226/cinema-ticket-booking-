#!/bin/sh
# Khởi tạo 3 database độc lập cho 3 dịch vụ Express (Database-per-Service)
# Chạy tự động khi PostgreSQL container khởi tạo lần đầu (volume trống).
# Bọc trong subshell để an toàn kể cả khi docker-entrypoint.sh source tệp này.
(
  set -eu
  psql -v ON_ERROR_STOP=1 \
    --username "${POSTGRES_USER:-postgres}" \
    --dbname "${POSTGRES_DB:-postgres}" \
    -v core_db_password="${CORE_DB_PASSWORD:-core_dev_pass}" \
    -v payment_db_password="${PAYMENT_DB_PASSWORD:-payment_dev_pass}" \
    -v notification_db_password="${NOTIFICATION_DB_PASSWORD:-notification_dev_pass}" <<'EOSQL'
CREATE USER core_user WITH PASSWORD :'core_db_password';
CREATE USER payment_user WITH PASSWORD :'payment_db_password';
CREATE USER notification_user WITH PASSWORD :'notification_db_password';

CREATE DATABASE cinema_core OWNER core_user;
CREATE DATABASE cinema_payment OWNER payment_user;
CREATE DATABASE cinema_notification OWNER notification_user;

GRANT ALL PRIVILEGES ON DATABASE cinema_core TO core_user;
GRANT ALL PRIVILEGES ON DATABASE cinema_payment TO payment_user;
GRANT ALL PRIVILEGES ON DATABASE cinema_notification TO notification_user;
EOSQL
)
