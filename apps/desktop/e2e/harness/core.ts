// A stand-in for the native core in end-to-end tests: answers each command from fixed,
// typed data. Responses still pass the app's own Zod validation, so a fixture that drifts
// from the contracts fails the tests.
import type {
  ActiveSession,
  DataChange,
  DataChangePreview,
  DataChangeResult,
  PendingChange,
  PlannedChange,
  AppInfo,
  AppSettings,
  CatalogSnapshot,
  ConnectionDetails,
  ContextPreview,
  CsvImportDraft,
  CsvImportPreview,
  DiagnosticsInfo,
  HistoryEntry,
  MigrationPreview,
  MigrationResult,
  ObjectDetails,
  ProviderDetails,
  QueryPlan,
  QueryRun,
  SavedQuery,
  SchemaDiff,
  SqlAnalysis,
  StorageSummary,
  TaskEvent,
  TaskOutcome,
  TablePage,
} from '@aidb/contracts'

/**
 * What state the app starts in. `connected` is a read-only production connection; `writable`
 * a development connection with writes on; `production-writes` production with writes on (its
 * changes need the database name typed); `proposal` adds a change the assistant proposed;
 * `large` is connected to a big database (performance tests).
 */
export type Scenario =
  'connected' | 'disconnected' | 'writable' | 'production-writes' | 'proposal' | 'large'

const CONNECTION = '6f1c2a40-0000-4000-8000-00000000c001'
const PROVIDER = '6f1c2a40-0000-4000-8000-00000000a001'
const NOW = '2026-11-20T10:00:00Z'

const connection: ConnectionDetails = {
  id: CONNECTION,
  engine: 'postgres',
  password: 'os_store',
  unencryptedRemote: false,
  createdAt: NOW,
  updatedAt: NOW,
  name: 'Shop production',
  host: 'db.internal.example',
  port: 5432,
  database: 'shop',
  username: 'analyst',
  sslMode: 'verify-full',
  caCertPath: null,
  connectTimeoutSecs: 10,
  environment: 'production',
  readOnly: true,
}

const session: ActiveSession = {
  connectionId: CONNECTION,
  capabilities: {
    engine: 'postgres',
    cancelStatements: true,
    statementTimeout: true,
    lockTimeout: true,
    readOnlySessions: true,
    transactionalDdl: true,
    tls: true,
  },
  server: {
    engine: 'postgres',
    version: '17.2',
    versionNumber: 170002,
    supportedVersion: true,
    user: 'analyst',
    database: 'shop',
    encrypted: true,
    tlsVersion: 'TLSv1.3',
    readOnly: true,
    inRecovery: false,
  },
  connectedAt: NOW,
}

const appSettings: AppSettings = {
  appearance: { theme: 'light' },
  safety: {
    maxRowsPerPage: 500,
    maxResultMegabytes: 16,
    statementTimeoutSecs: 30,
    lockTimeoutSecs: 5,
  },
  ai: { enabled: true, providerId: PROVIDER },
}

const provider: ProviderDetails = {
  id: PROVIDER,
  endpointUrl: 'http://127.0.0.1:11434/v1',
  key: 'not_saved',
  keyRequired: false,
  insecureRemote: false,
  features: { toolCalls: true, structuredOutput: 'json_schema' },
  checkedAt: NOW,
  createdAt: NOW,
  updatedAt: NOW,
  name: 'Local model',
  kind: 'ollama',
  endpoint: null,
  model: 'qwen2.5',
  requestTimeoutSecs: 120,
  contextBudgetTokens: null,
  allowInsecureHttp: false,
}

const catalog: CatalogSnapshot = {
  connectionId: CONNECTION,
  loadedAt: NOW,
  database: 'shop',
  fingerprint: 'f1',
  schemas: [
    { name: 'public', comment: null, accessible: true },
    { name: 'staging', comment: 'Copies for testing changes', accessible: true },
  ],
  objects: [
    {
      schema: 'public',
      name: 'customers',
      kind: 'table',
      rowEstimate: 12400,
      comment: 'People who ordered',
      readable: true,
    },
    {
      schema: 'public',
      name: 'order_items_with_a_rather_long_name',
      kind: 'table',
      rowEstimate: 1_204_330,
      comment: null,
      readable: true,
    },
    {
      schema: 'public',
      name: 'orders',
      kind: 'table',
      rowEstimate: 200000,
      comment: null,
      readable: true,
    },
    {
      schema: 'public',
      name: 'big_orders',
      kind: 'view',
      rowEstimate: null,
      comment: null,
      readable: true,
    },
    {
      schema: 'staging',
      name: 'orders',
      kind: 'table',
      rowEstimate: 50,
      comment: null,
      readable: true,
    },
  ],
  truncated: false,
}

const orders: ObjectDetails = {
  summary: {
    schema: 'public',
    name: 'orders',
    kind: 'table',
    rowEstimate: 200000,
    comment: null,
    readable: true,
  },
  columns: [
    {
      name: 'id',
      position: 1,
      dataType: 'integer',
      nullable: false,
      default: null,
      identity: 'by_default',
      generated: null,
      comment: null,
    },
    {
      name: 'customer_id',
      position: 2,
      dataType: 'integer',
      nullable: false,
      default: null,
      identity: null,
      generated: null,
      comment: 'Who placed it',
    },
    {
      name: 'total',
      position: 3,
      dataType: 'numeric(10,2)',
      nullable: false,
      default: null,
      identity: null,
      generated: null,
      comment: null,
    },
    {
      name: 'placed_at',
      position: 4,
      dataType: 'timestamp with time zone',
      nullable: false,
      default: 'now()',
      identity: null,
      generated: null,
      comment: null,
    },
    {
      name: 'note',
      position: 5,
      dataType: 'text',
      nullable: true,
      default: null,
      identity: null,
      generated: null,
      comment: null,
    },
  ],
  primaryKey: { name: 'orders_pkey', columns: ['id'] },
  uniqueConstraints: [],
  foreignKeys: [],
  referencedBy: [],
  indexes: [
    {
      name: 'orders_pkey',
      definition: 'CREATE UNIQUE INDEX orders_pkey ON public.orders USING btree (id)',
      unique: true,
      primary: true,
      method: 'btree',
    },
  ],
  definition: null,
}

function page(): TablePage {
  return {
    object: { schema: 'public', name: 'orders' },
    columns: [
      { name: 'id', dataType: 'integer', kind: 'number' },
      { name: 'customer_id', dataType: 'integer', kind: 'number' },
      { name: 'total', dataType: 'numeric(10,2)', kind: 'number' },
      { name: 'placed_at', dataType: 'timestamp with time zone', kind: 'date_time' },
      { name: 'note', dataType: 'text', kind: 'text' },
    ],
    omittedColumns: [],
    rows: Array.from({ length: 30 }, (_, i) => [
      String(i + 1),
      String((i * 7) % 50),
      (i * 3.25).toFixed(2),
      '2026-11-19 10:00:00+00',
      i % 4 === 0 ? null : `Gift wrap, deliver after ${i + 8}:00 to the side door please`,
    ]),
    truncatedCells: [],
    offset: 0,
    hasMore: true,
    byteLimitReached: false,
    order: [{ column: 'id', direction: 'asc' }],
    stableOrder: true,
    cellCharLimit: 2000,
  }
}

const history: HistoryEntry[] = [
  {
    id: 2,
    executedAt: NOW,
    connectionId: CONNECTION,
    sql: 'SELECT count(*) FROM orders',
    status: 'completed',
    rowCount: 1,
    elapsedMs: 12,
    errorCode: null,
  },
  {
    id: 1,
    executedAt: NOW,
    connectionId: CONNECTION,
    sql: 'DELETE FROM orders',
    status: 'refused',
    rowCount: null,
    elapsedMs: null,
    errorCode: null,
  },
]

const saved: SavedQuery[] = [
  {
    id: '6f1c2a40-0000-4000-8000-0000000000b1',
    name: 'Big orders this week',
    sql: 'SELECT * FROM orders WHERE total > 100',
    connectionId: CONNECTION,
    createdAt: NOW,
    updatedAt: NOW,
  },
]

function analysis(sql: string): SqlAnalysis {
  const end = { line: 1, column: sql.length + 1, offset: sql.length }
  return {
    statements: sql.trim()
      ? [
          {
            span: { start: { line: 1, column: 1, offset: 0 }, end },
            kind: 'read',
            reason: null,
            problemAt: null,
          },
        ]
      : [],
    problem: null,
  }
}

function result(sql: string): QueryRun {
  return {
    status: 'completed',
    statement: {
      start: { line: 1, column: 1, offset: 0 },
      end: { line: 1, column: sql.length + 1, offset: sql.length },
    },
    columns: [{ name: 'count', dataType: 'bigint', kind: 'number' }],
    rows: [['200000']],
    truncatedCells: [],
    offset: 0,
    hasMore: false,
    byteLimitReached: false,
    cellCharLimit: 2000,
    elapsedMs: 12,
  }
}

const plan: QueryPlan = {
  analyzed: false,
  planningMs: 0.1,
  executionMs: null,
  truncated: false,
  nodes: [
    {
      id: 0,
      parent: null,
      depth: 0,
      nodeType: 'Seq Scan',
      label: 'Seq Scan on public.orders',
      details: ['Filter: (orders.customer_id = 42)'],
      totalCost: 3340.6,
      planRows: 40,
      actualRows: null,
      loops: null,
      actualMs: null,
      selfMs: null,
    },
  ],
  suggestions: [
    {
      kind: 'missing_index',
      severity: 'warning',
      title: 'An index on public.orders (customer_id) may help',
      detail: 'The query reads the whole table to keep a few rows.',
      evidence: ['Seq Scan on public.orders is expected to read 200,000 rows and keep 40 (0.02%).'],
      node: 0,
      sql: 'CREATE INDEX CONCURRENTLY ON public.orders (customer_id);',
    },
  ],
}

const storage: StorageSummary = {
  connections: 1,
  savedQueries: 1,
  queryHistory: 2,
  agentTasks: 0,
  auditRecords: 4,
  schemaCacheEntries: 1,
}

const diagnostics: DiagnosticsInfo = {
  dataDir: '/home/me/.local/share/com.orbitratech.aidb',
  logDir: '/home/me/.local/share/com.orbitratech.aidb/logs',
  localStore: { state: 'ready', schemaVersion: 3, message: null },
  credentialStore: { backend: 'os_store', reason: null },
}

/** 10,000 tables and views over five schemas: half the catalog overview's cap. */
const largeCatalog: CatalogSnapshot = {
  ...catalog,
  schemas: ['public', 'sales', 'billing', 'ops', 'archive'].map((name) => ({
    name,
    comment: null,
    accessible: true,
  })),
  objects: Array.from({ length: 10_000 }, (_, i) => ({
    schema: ['public', 'sales', 'billing', 'ops', 'archive'][i % 5]!,
    name: `${i % 10 === 0 ? 'v' : 't'}${String(i).padStart(5, '0')}`,
    kind: i % 10 === 0 ? ('view' as const) : ('table' as const),
    rowEstimate: i * 37,
    comment: null,
    readable: true,
  })),
}

/** A full page: the Safety setting's 500 rows, twelve columns. */
function largePage(): TablePage {
  const base = page()
  const columns = Array.from({ length: 12 }, (_, i) => ({
    name: `column_${i}`,
    dataType: i % 3 === 0 ? 'integer' : 'text',
    kind: i % 3 === 0 ? ('number' as const) : ('text' as const),
  }))
  return {
    ...base,
    columns,
    rows: Array.from({ length: 500 }, (_, r) =>
      columns.map((_, c) => (c % 3 === 0 ? String(r * 12 + c) : `value ${r}-${c} with some text`)),
    ),
    order: [{ column: 'column_0', direction: 'asc' }],
  }
}

/** An approval id as the core issues them. */
const APPROVAL = '6f1c2a40-0000-4000-8000-0000000000e1'

function statement(change: DataChange): string {
  const table = `${change.table.schema}.${change.table.name}`
  if (change.kind === 'insert')
    return `INSERT INTO ${table} (${change.columns.join(', ')}) VALUES ($1)`
  if (change.kind === 'update')
    return `UPDATE ${table} SET ${change.set.map((s, i) => `${s.column} = $${i + 1}`).join(', ')} WHERE id = $${change.set.length + 1}`
  return `DELETE FROM ${table} WHERE id = $1`
}

/** The rows a change matches now: the first row of the orders page. */
function before(): PlannedChange['before'] {
  const all = page()
  return { ...all, rows: all.rows.slice(0, 1), hasMore: false }
}

/** The core's plan for `changes`: one row each, as grid edits address. */
function preview(changes: DataChange[], production: boolean): DataChangePreview {
  const planned: PlannedChange[] = changes.map((change) => ({
    kind: change.kind,
    table: change.table,
    statement: statement(change),
    rows: change.kind === 'insert' ? change.rows.length : 1,
    before: change.kind === 'insert' ? null : before(),
    after:
      change.kind === 'delete'
        ? null
        : change.kind === 'insert'
          ? {
              columns: change.columns,
              rows: change.rows,
              truncatedCells: [],
              totalRows: change.rows.length,
            }
          : {
              columns: change.set.map((s) => s.column),
              rows: [change.set.map((s) => s.value)],
              truncatedCells: [],
              totalRows: 1,
            },
  }))
  const deletes = changes.some((change) => change.kind === 'delete')
  return {
    approvalId: APPROVAL,
    changes: planned,
    rows: planned.reduce((sum, change) => sum + change.rows, 0),
    risk: production || deletes ? 'R3' : 'R2',
    approval: production ? 'elevated' : 'apply',
    reasons: production
      ? ['The connection is labelled production.']
      : ['Changes rows that match an exact primary key.'],
    confirmation: production ? 'shop' : null,
    expiresAt: '2099-01-01T00:00:00Z',
  }
}

/** A file picked for import into orders: three new orders. */
const csvDraft: CsvImportDraft = {
  importId: '6f1c2a40-0000-4000-8000-0000000000f1',
  fileName: 'new-orders.csv',
  options: { encoding: 'utf-8', delimiter: ',', hasHeader: true },
  columns: ['customer_id', 'total', 'note'],
  suggested: ['customer_id', 'total', 'note'],
  sample: [
    ['11', '19.90', 'First order'],
    ['12', '5.00', ''],
    ['13', '42.10', 'Gift'],
  ],
  totalRows: 3,
  warnings: [],
}

/** The import checked against the table and held for approval. */
function csvChecked(production: boolean): CsvImportPreview {
  return {
    problems: [],
    ready: {
      approvalId: '6f1c2a40-0000-4000-8000-0000000000e3',
      rows: 3,
      batches: 1,
      after: {
        columns: ['customer_id', 'total', 'note'],
        rows: [
          ['11', '19.90', 'First order'],
          ['12', '5.00', null],
          ['13', '42.10', 'Gift'],
        ],
        truncatedCells: [],
        totalRows: 3,
      },
      statement: 'INSERT INTO public.orders (customer_id, total, note) VALUES ($1, $2, $3), …',
      risk: production ? 'R3' : 'R2',
      approval: production ? 'elevated' : 'apply',
      reasons: production
        ? ['The connection is labelled production.']
        : ['Adds rows; existing rows are not changed.'],
      confirmation: production ? 'shop' : null,
      expiresAt: '2099-01-01T00:00:00Z',
    },
  }
}

/** Comparing `public` with `staging`: staging has a new column, and lost an old table. */
const schemaDiff: SchemaDiff = {
  diffId: '6f1c2a40-0000-4000-8000-0000000000d1',
  source: 'schema staging',
  target: 'schema public',
  targetSchema: 'public',
  summary: {
    tablesAdded: 0,
    tablesRemoved: 1,
    tablesChanged: 1,
    viewsAdded: 0,
    viewsRemoved: 0,
    viewsChanged: 0,
  },
  steps: [
    {
      summary: 'Add column orders.gift_note',
      action: 'add',
      object: 'public.orders',
      sql: 'ALTER TABLE orders ADD COLUMN gift_note text;',
      transactional: true,
      risk: 'R2',
      notes: [],
    },
    {
      summary: 'Remove table old_orders',
      action: 'remove',
      object: 'public.old_orders',
      sql: 'DROP TABLE old_orders;',
      transactional: true,
      risk: 'R4',
      notes: [{ kind: 'data_loss', text: 'Deletes the table and all its rows.' }],
    },
  ],
  script:
    'BEGIN;\nSET LOCAL search_path = public;\nALTER TABLE orders ADD COLUMN gift_note text;\nDROP TABLE old_orders;\nCOMMIT;\n',
  notes: [],
  risk: 'R4',
}

function migrationPreview(production: boolean): MigrationPreview {
  return {
    approvalId: '6f1c2a40-0000-4000-8000-0000000000e4',
    diffId: schemaDiff.diffId,
    steps: 2,
    dataLoss: ['Remove table old_orders: deletes the table and all its rows.'],
    outsideTransaction: 0,
    risk: 'R4',
    approval: 'elevated',
    reasons: [
      'Step 2 drops a table.',
      ...(production ? ['The connection is labelled production.'] : []),
    ],
    confirmation: 'shop',
    expiresAt: '2099-01-01T00:00:00Z',
  }
}

const migrationResult: MigrationResult = {
  recordId: '6f1c2a40-0000-4000-8000-0000000000c9',
  status: 'succeeded',
  appliedSteps: 2,
  totalSteps: 2,
  failedStep: null,
  verification: 'passed',
  remaining: 0,
  message: 'Applied 2 steps. Comparing again found no differences.',
}

const TASK = '6f1c2a40-0000-4000-8000-0000000000a9'
const QUESTION_SQL = 'SELECT count(*) AS orders FROM public.orders'
const ANSWER = `There are 200,000 orders.\n\n\`\`\`sql\n${QUESTION_SQL}\n\`\`\``

const contextPreview: ContextPreview = {
  provider: { name: 'Local model', model: 'qwen2.5', hosted: false },
  items: [
    {
      kind: 'question',
      label: 'Your question',
      includedChars: 26,
      totalChars: 26,
      truncated: false,
      containsDataValues: false,
    },
    {
      kind: 'schema_overview',
      label: 'Schema overview: 5 tables and views',
      includedChars: 640,
      totalChars: 640,
      truncated: false,
      containsDataValues: false,
    },
  ],
  estimatedTokens: 420,
  budgetTokens: 32000,
  dataAllowed: true,
}

const countStep = {
  tool: 'run_read_query' as const,
  summary: 'Count the orders',
  input: { sql: QUESTION_SQL },
  risk: 'R1' as const,
}

/** What the assistant reports while it works, in order: one query, then the answer. */
export const taskEvents: TaskEvent[] = [
  { event: 'started', taskId: TASK, items: contextPreview.items },
  { event: 'round_started', round: 1 },
  { event: 'step_started', index: 0, step: { ...countStep, status: 'running', outcome: null } },
  {
    event: 'step_finished',
    index: 0,
    step: { ...countStep, status: 'succeeded', outcome: '1 row' },
  },
  { event: 'round_started', round: 2 },
  { event: 'text', text: ANSWER },
]

export const taskOutcome: TaskOutcome = {
  taskId: TASK,
  status: 'succeeded',
  answer: ANSWER,
  notice: null,
  plan: {
    risk: 'R1',
    requiredApproval: 'none',
    version: 1,
    toolsVersion: 1,
    taskId: TASK,
    target: {
      connectionId: CONNECTION,
      database: 'shop',
      environment: 'production',
      readOnly: true,
    },
    intent: 'Count the orders',
    assumptions: ['“Orders” means the rows of public.orders.'],
    steps: [{ ...countStep, status: 'succeeded', outcome: '1 row' }],
    // The checks the core runs on what succeeded.
    verification: [
      { description: 'The assistant gave an answer.', status: 'passed', summary: null },
      {
        description: 'The last query it relied on ran successfully.',
        status: 'passed',
        summary: '1 row',
      },
      { description: 'Every result it saw was complete.', status: 'passed', summary: null },
    ],
  },
  proposal: null,
}

/** Delivers messages through a Tauri channel the app passed, as the core does. */
export function send(channel: unknown, messages: unknown[], from = 0): number {
  const id = (channel as { id: number }).id
  const internals = (
    window as unknown as {
      __TAURI_INTERNALS__: { runCallback: (id: number, data: unknown) => void }
    }
  ).__TAURI_INTERNALS__
  messages.forEach((message, offset) =>
    internals.runCallback(id, { index: from + offset, message }),
  )
  return from + messages.length
}

/** A change the assistant proposed: a note on order 1. */
const proposedChanges: DataChange[] = [
  {
    kind: 'update',
    table: { schema: 'public', name: 'orders' },
    set: [{ column: 'note', value: 'Call before delivery' }],
    filters: [{ column: 'id', operator: 'equals', value: '1' }],
  },
]

const appInfo: AppInfo = { name: 'aidb', version: '0.1.0', platform: 'linux' }

type Args = Record<string, unknown> | undefined

/** Answers a command, or rejects as the core would for one it does not know. */
export function handler(
  scenario: Scenario,
  theme: 'light' | 'dark',
): (command: string, args: Args) => unknown {
  const connected = scenario !== 'disconnected'
  const large = scenario === 'large'
  const production = scenario !== 'writable'
  const writes = ['writable', 'production-writes', 'proposal'].includes(scenario)
  const profile: ConnectionDetails = {
    ...connection,
    environment: production ? 'production' : 'development',
    readOnly: !writes,
  }
  const active: ActiveSession = { ...session, server: { ...session.server, readOnly: !writes } }
  // Changes held for approval, as the core keeps them until applied or declined.
  let pending: PendingChange[] =
    scenario === 'proposal'
      ? [
          {
            connectionId: CONNECTION,
            actor: 'agent',
            preview: preview(proposedChanges, true),
            changes: proposedChanges,
          },
        ]
      : []
  // Rows the last plan would write: what applying it reports.
  let planned = 0
  const settings: AppSettings = { ...appSettings, appearance: { theme } }
  const answers: Record<string, (args: Args) => unknown> = {
    app_info: () => appInfo,
    diagnostics: () => diagnostics,
    get_settings: () => settings,
    storage_summary: () => storage,
    list_connections: () => [profile],
    active_sessions: () => (connected ? [active] : []),
    list_providers: () => [provider],
    catalog_overview: () => (large ? largeCatalog : catalog),
    refresh_catalog: () => (large ? largeCatalog : catalog),
    describe_object: () => orders,
    read_table_page: () => (large ? largePage() : page()),
    analyze_sql: (args) => analysis(String(args?.sql ?? '')),
    run_query: (args) => result(String((args?.request as { sql?: string } | undefined)?.sql ?? '')),
    explain_query: () => plan,
    list_query_history: () => history,
    list_saved_queries: () => saved,
    list_pending_changes: () => pending,
    preview_data_change: (args) => {
      const latest = preview((args?.changes ?? []) as DataChange[], production)
      planned = latest.rows
      return latest
    },
    apply_data_change: (args): DataChangeResult => {
      const held = pending.find((change) => change.preview.approvalId === args?.approvalId)
      pending = pending.filter((change) => change !== held)
      const rows = held?.preview.rows ?? planned
      return { status: 'applied', rowsAffected: rows, message: null }
    },
    preview_assistant_context: () => contextPreview,
    ask_assistant: (args) => {
      send(args?.onEvent, taskEvents)
      return taskOutcome
    },
    cancel_assistant_task: () => true,
    compare_schemas: () => schemaDiff,
    prepare_migration: () => migrationPreview(production),
    apply_migration: () => migrationResult,
    cancel_migration: () => null,
    open_csv_import: () => csvDraft,
    reread_csv_import: () => csvDraft,
    preview_csv_import: () => {
      const checked = csvChecked(production)
      planned = checked.ready?.rows ?? 0
      return checked
    },
    close_csv_import: () => null,
    cancel_data_change: (args) => {
      pending = pending.filter((change) => change.preview.approvalId !== args?.approvalId)
      return null
    },
    list_audit_events: () => [],
    list_migration_records: () => [],
    cancel_operation: () => true,
  }
  return (command, args) => {
    const answer = answers[command]
    if (!answer) {
      ;(window as unknown as { __unhandled: string[] }).__unhandled.push(command)
      throw { code: 'unavailable', message: `No fixture for ${command}.`, retryable: false }
    }
    return answer(args)
  }
}
