import { TABLE_WORKFLOW_SNAPSHOT } from '@mastra/core/storage';
import type { Pool } from 'mysql2/promise';
import { describe, expect, it, vi } from 'vitest';

import type { StoreOperationsMySQL } from '../operations';
import { WORKFLOW_SNAPSHOT_STATUS_INDEX, WORKFLOW_SNAPSHOT_STATUS_INDEX_EXPR, WorkflowsMySQL } from './index';

describe('WorkflowsMySQL status index', () => {
  it('defines a functional index for the recovery status filter', () => {
    expect(WorkflowsMySQL.getDefaultIndexDefs()).toEqual([
      {
        name: WORKFLOW_SNAPSHOT_STATUS_INDEX,
        table: TABLE_WORKFLOW_SNAPSHOT,
        columns: ['workflow_name', WORKFLOW_SNAPSHOT_STATUS_INDEX_EXPR, 'createdAt'],
      },
    ]);
  });

  it('exports CREATE INDEX DDL that leaves the JSON expression unquoted', () => {
    const ddl = WorkflowsMySQL.getExportDDL().join('\n');

    expect(ddl).toContain(
      `CREATE INDEX \`${WORKFLOW_SNAPSHOT_STATUS_INDEX}\` ON \`${TABLE_WORKFLOW_SNAPSHOT}\` (\`workflow_name\`, ${WORKFLOW_SNAPSHOT_STATUS_INDEX_EXPR}, \`createdAt\`);`,
    );
    expect(ddl).not.toContain(`\`${WORKFLOW_SNAPSHOT_STATUS_INDEX_EXPR}\``);
  });

  it('creates the default status index during init unless skipDefaultIndexes is set', async () => {
    const createIndex = vi.fn().mockResolvedValue(undefined);
    const operations = { createIndex } as unknown as StoreOperationsMySQL;
    const pool = {} as Pool;

    await new WorkflowsMySQL({ operations, pool }).createDefaultIndexes();
    expect(createIndex).toHaveBeenCalledWith(WorkflowsMySQL.getDefaultIndexDefs()[0]);

    createIndex.mockClear();
    await new WorkflowsMySQL({ operations, pool, skipDefaultIndexes: true }).createDefaultIndexes();
    expect(createIndex).not.toHaveBeenCalled();
  });
});
