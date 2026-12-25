// Refuses a deploy from this PC when the folder is behind GitHub main, so a local deploy never takes a change made through GitHub
// (Local Nest jobs commit there) off the live site. Run `git pull` first. When GitHub cannot be reached, it warns and lets the deploy go on.
import { execSync } from 'node:child_process';
const run = (c) => execSync(c, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
try {
  run('git fetch --quiet origin main');
} catch (e) {
  console.warn('behind_check: could not reach GitHub, deploy goes on without the check');
  process.exit(0);
}
const behind = Number(run('git rev-list --count HEAD..origin/main'));
if (behind > 0) {
  console.error('behind_check: this folder is ' + behind + ' commit(s) behind GitHub main. Run "git pull" first, then deploy again.');
  process.exit(1);
}
console.log('behind_check: up to date with GitHub main');
