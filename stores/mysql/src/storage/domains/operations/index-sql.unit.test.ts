import type { Pool } from 'mysql2/promise';
import { describe, expect, it, vi } from 'vitest';

import { formatIndexColumnSQL, generateIndexSQL, StoreOperationsMySQL } from './index';

const STATUS_EXPR = "(CAST(snapshot->>'$.status' AS CHAR(32)) COLLATE utf8mb4_bin)";

describe('MySQL index SQL', () => {
  it('quotes regular columns and keeps DESC modifiers', () => {
    expect(
      generateIndexSQL({
        name: 'mastra_threads_resourceid_createdat_idx',
        table: 'mastra_threads',
        columns: ['resourceId', 'createdAt DESC'],
      }),
    ).toBe(
      'CREATE INDEX `mastra_threads_resourceid_createdat_idx` ON `mastra_threads` (`resourceId`, `createdAt` DESC);',
    );
  });

  it('emits a functional status expression without backtick-wrapping it as a column', () => {
    const sql = generateIndexSQL({
      name: 'mastra_workflow_snapshot_name_status_createdat_idx',
      table: 'mastra_workflow_snapshot',
      columns: ['workflow_name', STATUS_EXPR, 'createdAt'],
    });

    expect(sql).toBe(
      "CREATE INDEX `mastra_workflow_snapshot_name_status_createdat_idx` ON `mastra_workflow_snapshot` (`workflow_name`, (CAST(snapshot->>'$.status' AS CHAR(32)) COLLATE utf8mb4_bin), `createdAt`);",
    );
    expect(sql).not.toContain('`(CAST');
  });

  it('keeps a trailing DESC on a functional expression', () => {
    expect(formatIndexColumnSQL(`${STATUS_EXPR} DESC`)).toBe(`${STATUS_EXPR} DESC`);
  });

  it('rejects a functional expression that tries to break out of CREATE INDEX', () => {
    expect(() => formatIndexColumnSQL('(1); DROP TABLE mastra_workflow_snapshot; --)')).toThrow(
      'Invalid functional index expression',
    );
  });
});

describe('StoreOperationsMySQL.createIndex', () => {
  function createPoolStub(options?: {
    existingIndex?: boolean;
    columns?: Array<{ COLUMN_NAME: string; DATA_TYPE: string }>;
  }) {
    const executed: string[] = [];
    const pool = {
      execute: async (sql: string) => {
        executed.push(sql);
        if (sql.includes('information_schema.STATISTICS')) {
          return [options?.existingIndex ? [{ '1': 1 }] : [], []];
        }
        if (sql.includes('information_schema.COLUMNS')) {
          return [options?.columns ?? [], []];
        }
        return [[], []];
      },
      query: async () => [[{ db: 'mastra' }], []],
    } as unknown as Pool;
    return { pool, executed };
  }

  it('creates a functional index without quoting the expression as an identifier', async () => {
    const { pool, executed } = createPoolStub({
      columns: [
        { COLUMN_NAME: 'workflow_name', DATA_TYPE: 'varchar' },
        { COLUMN_NAME: 'snapshot', DATA_TYPE: 'json' },
        { COLUMN_NAME: 'createdAt', DATA_TYPE: 'datetime' },
      ],
    });
    const ops = new StoreOperationsMySQL({ pool, database: 'mastra' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await ops.createIndex({
      name: 'mastra_workflow_snapshot_name_status_createdat_idx',
      table: 'mastra_workflow_snapshot' as any,
      columns: ['workflow_name', STATUS_EXPR, 'createdAt'],
    });

    expect(warn).not.toHaveBeenCalled();
    expect(executed).toContain(
      "CREATE INDEX `mastra_workflow_snapshot_name_status_createdat_idx` ON `mastra`.`mastra_workflow_snapshot` (`workflow_name`, (CAST(snapshot->>'$.status' AS CHAR(32)) COLLATE utf8mb4_bin), `createdAt`)",
    );
    warn.mockRestore();
  });

  it('still quotes regular columns and prefixes TEXT keys', async () => {
    const { pool, executed } = createPoolStub({
      columns: [{ COLUMN_NAME: 'resourceId', DATA_TYPE: 'text' }],
    });
    const ops = new StoreOperationsMySQL({ pool, database: 'mastra' });

    await ops.createIndex({
      name: 'mastra_workflow_snapshot_resourceid_idx',
      table: 'mastra_workflow_snapshot' as any,
      columns: ['resourceId'],
    });

    expect(executed).toContain(
      'CREATE INDEX `mastra_workflow_snapshot_resourceid_idx` ON `mastra`.`mastra_workflow_snapshot` (`resourceId`(191))',
    );
  });

  it('skips CREATE INDEX when the named index already exists', async () => {
    const { pool, executed } = createPoolStub({ existingIndex: true });
    const ops = new StoreOperationsMySQL({ pool, database: 'mastra' });

    await ops.createIndex({
      name: 'mastra_workflow_snapshot_name_status_createdat_idx',
      table: 'mastra_workflow_snapshot' as any,
      columns: ['workflow_name', STATUS_EXPR, 'createdAt'],
    });

    expect(executed.some(sql => sql.startsWith('CREATE INDEX'))).toBe(false);
  });
});
