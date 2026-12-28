import { copyFileSync, mkdirSync } from 'node:fs';
import { assertRepositoryVersionPolicy } from './version-policy.mjs';

assertRepositoryVersionPolicy();
for (const file of ['continuity-store.mjs', 'bridge.mjs', 'versions.json']) {
  copyFileSync('integrations/continuity/' + file, 'dsh/runtime/build/' + file);
}
// Ship a separate, opt-in subpath. Loading the DSH adapter never imports it.
const target = 'dsh/runtime/build/orchestration';
mkdirSync(target, { recursive: true });
for (const file of ['dispatch.mjs', 'flow.mjs', 'schedule.mjs', 'waves.mjs']) {
  copyFileSync('integrations/orchestration/' + file, target + '/' + file);
}
