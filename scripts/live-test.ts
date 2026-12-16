// Sets the profile BEFORE any module reads it, then runs the test.
// The live test deletes conditions, settings and run state. The live site now runs on the test database, so it must use its own copy.
process.env.PROFILE = 'test';
process.env.REPORT_TO_OVERRIDE = process.env.SCRIPT_MAIL_TO || process.env.REPORT_CC?.split(',')[0] || 'no-mail@invalid.example'; // test runs never mail the assessors
if (process.env.LIVETEST_DATABASE_URL) process.env.TEST_DATABASE_URL = process.env.LIVETEST_DATABASE_URL;
else if (process.env.ALLOW_DB_WIPE !== 'yes') { console.error('REFUSING: the live test wipes conditions/settings/run state and TEST_DATABASE_URL is the live site database. Set LIVETEST_DATABASE_URL to a separate Neon branch (or ALLOW_DB_WIPE=yes).'); process.exit(2); }
import('./live-test-main');
