// Sets the profile BEFORE any module reads it, then runs the test.
process.env.PROFILE = 'test';
import('./live-test-main');
