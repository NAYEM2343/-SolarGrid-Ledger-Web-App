-- =============================================================================
-- SolarGrid Ledger | 00_create_database.sql
-- Creates the (empty) application database if it does not exist yet.
--
-- SAFE TO RE-RUN: uses IF NOT EXISTS and never drops, truncates or alters
-- anything. Contains no user accounts and no passwords (account creation and
-- privileges belong to the later database-security task).
--
-- Run as an administrative MySQL account, for example:
--   mysql -u <admin_user> -p < database/tables/00_create_database.sql
--
-- The name `solargrid_ledger` matches DB_NAME in backend/.env.example.
-- If you use another name (for example a scratch test database), change it
-- here and in the `USE` line of every other script.
-- =============================================================================

CREATE DATABASE IF NOT EXISTS solargrid_ledger
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;
