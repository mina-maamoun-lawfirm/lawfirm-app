// Only the Firestore rules tests (need the emulator; see .github/workflows/rules.yml).
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['test/rules/**/*.test.js'], environment: 'node', testTimeout: 30000, hookTimeout: 60000, fileParallelism: false } });
