#!/usr/bin/env node
// Human management only. Trusted adapters import observe directly.
import { manage } from './continuity-store.mjs';

const [action, key] = process.argv.slice(2);
try {
  console.log(JSON.stringify(manage(process.cwd(), action, key), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Bridge error');
  process.exitCode = 1;
}
