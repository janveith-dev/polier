import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig({
  resolve: { alias: { '#': src } },
  test: {
    projects: [
      {
        resolve: { alias: { '#': src } },
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        resolve: { alias: { '#': src } },
        test: {
          // Integrationstests gegen die lokale Supabase (pnpm db:start).
          name: 'db',
          include: ['tests/db/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
          hookTimeout: 60_000,
          fileParallelism: false,
        },
      },
      {
        resolve: { alias: { '#': src } },
        test: {
          // Durchlauf mit Serverfunktionen und Mailpit: pnpm db:start und pnpm funktionen müssen laufen.
          name: 'funktionen',
          include: ['tests/funktionen/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
          hookTimeout: 60_000,
          fileParallelism: false,
        },
      },
    ],
  },
})
