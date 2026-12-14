import { copyFileSync } from 'node:fs';
import { assertRepositoryVersionPolicy } from './version-policy.mjs';

assertRepositoryVersionPolicy();
for (const file of ['continuity-store.mjs', 'bridge.mjs', 'versions.json']) {
  copyFileSync('integrations/continuity/' + file, 'dsh/runtime/build/' + file);
}
