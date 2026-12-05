\set ON_ERROR_STOP on
BEGIN;
GRANT USAGE ON SCHEMA public TO :"sync_role";
GRANT SELECT, INSERT ON users, devices, streams, events, exercises TO :"sync_role";
GRANT SELECT ON stream_shares TO :"sync_role";
GRANT SELECT (owner_id, settings), INSERT (owner_id), UPDATE (settings) ON user_preferences TO :"sync_role";
COMMIT;
