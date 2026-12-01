import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'data-pipeline',
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
