import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod/v4';
import { inspectBlockers, maxDepth } from '../src/blockers.mjs';
import { readConfig } from '../src/config.mjs';
import { createTask } from '../src/create.mjs';
import { errorText, fail } from '../src/errors.mjs';
import { inputBytes, maxLimit } from '../src/limits.mjs';
import { selectProject } from '../src/projects.mjs';
import { jsonBytes } from '../src/response.mjs';
import { searchTasks } from '../src/search.mjs';
import { countTasks, getTask, getTasks, listTasks } from '../src/tasks.mjs';
import { deleteTask, transitionTask } from '../src/transition.mjs';
import { updateTask } from '../src/update.mjs';
import { validateProject } from '../src/validation.mjs';
import { inspectSchema, materialiseSchema } from '../src/schema.mjs';
import { distributionVersion } from '../src/version.mjs';

const version = distributionVersion(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
const text = z.string().min(1);
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const limit = z.number().int().min(1).max(maxLimit).optional()
  .describe(`Integer limit from 1 to ${maxLimit}; default 10. For more paged results, use the returned continuation.`);
const selection = {
  project_path: text.optional().describe('Project directory; defaults to server working directory.'),
  config: text.optional().describe('Program configuration path for slow_query_ms; otherwise OUTASK_CONFIG or the Outask default config.'),
  schema_path: text.optional().describe('Project-relative task schema; overrides selection of tasks/task-schema.json.'),
};
const reading = {
  stores: z.array(text).optional().describe('Store names; ["all"] includes retained history. Exclusive with group.'),
  group: z.enum(['Active', 'Done', 'Archive']).optional(),
  fields: z.array(text).optional().describe('Exact field names. Discover them with get_task(fields: ["all"]).'),
  no_cache: z.boolean().optional().describe('Default false; omit for normal reads, which can use a freshness-checked cache when enabled and otherwise fall back to authoritative JSON. Set true only for explicit JSON-only reads or cache diagnostics; true never opens or refreshes the cache.'),
};
const writing = {
  store: text.optional().describe('Destination store, when ambiguous.'),
  if_updated_at: text.optional().describe('Exact last-read updated_at; rejects stale writes.'),
};
// Explicitly allow object keys so Zod preserves anyOf instead of emitting a type array.
const jsonValue = z.unknown().meta({
  anyOf: [
    { type: 'array' },
    { type: 'boolean' },
    { type: 'null' },
    { type: 'number' },
    { type: 'object', additionalProperties: true },
    { type: 'string' },
  ],
});
const object = z.record(z.string(), jsonValue);
const writes = ({ store, if_updated_at }) => ({ store, ifUpdatedAt: if_updated_at });
const reads = ({ no_cache, ...args }) => ({ ...args, noCache: no_cache ?? false });

export function createServer() {
  const server = new McpServer({ name: 'outask', version });
  function register(name, description, shape, operation, cacheRead = false) {
    server.registerTool(name, {
      description,
      inputSchema: z.strictObject({ ...selection, ...shape }),
    }, async (args) => {
      try {
        if (jsonBytes(args, 0, inputBytes) > inputBytes) fail('INPUT_TOO_LARGE', 'tool arguments exceed 8 MiB');
        const { project_path, config, schema_path, ...input } = args;
        const path = selectProject({ path: project_path });
        const advisories = [];
        const result = operation(path, {
          ...input, schemaPath: schema_path,
          ...(cacheRead ? { onAdvisory: (advisory) => advisories.push(advisory) } : {}),
        }, { config });
        // Core operations bound their complete result before committing any write.
        // Avoid duplicating the payload in text, which would double the wire budget.
        return {
          content: [
            { type: 'text', text: 'Task operation completed; see structuredContent.' },
            ...advisories.map((advisory) => ({ type: 'text', text: `Advisory ${advisory.code}: ${advisory.message}` })),
          ],
          structuredContent: result,
        };
      } catch (error) {
        const result = { code: error.code ?? 'INTERNAL_ERROR', message: errorText(error.message) };
        return { isError: true, content: [{ type: 'text', text: `${result.code}: ${result.message}` }], structuredContent: { error: result } };
      }
    });
  }
  register('list_tasks', `List or filter tasks (Active by default); use search_tasks for text search. Default fields: id,title,status; limit 10; offset 0; sort id. Maximum limit ${maxLimit}; follow nextOffset.`, {
    ...reading, limit, offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    filters: z.array(z.strictObject({ field: text, value: z.string() })).optional(),
    status: text.optional().describe('Exact case-sensitive status filter.'),
    ids: z.array(id).optional(), sort: text.optional(), desc: z.boolean().optional(),
    count: z.boolean().optional().describe('Return only the matching count; omit pagination and projection arguments.'),
  }, (path, { desc, count, status, filters = [], ...args }) => {
    const query = { ...reads(args), descending: desc, filters: [...filters, ...(status === undefined ? [] : [{ field: 'status', value: status }])] };
    return count ? { count: countTasks(path, query) } : listTasks(path, query);
  }, true);
  register('get_task', 'Get one known ID, including all fields by default. Active only unless stores or group select history.', {
    ...reading, id,
  }, (path, { id, ...args }) => getTask(path, id, reads(args)), true);
  register('get_tasks', 'Get multiple known IDs in caller order; missing IDs are reported. Follow next_cursor for more.', {
    ...reading, ids: z.array(id).min(1), limit, cursor: text.optional(),
  }, (path, { ids, ...args }) => getTasks(path, ids, reads(args)), true);
  register('search_tasks', 'Search task text, returning snippets; use list_tasks for filters. Follow next_cursor for more.', {
    ...reading, query: text, search_fields: z.array(text).optional().describe('Fields searched; fields selects what results return.'), limit, cursor: text.optional(),
  }, (path, { query, search_fields, ...args }, { config }) => searchTasks(path, query, {
    ...reads(args), searchFields: search_fields, slowQueryMs: readConfig(config).slowQueryMs, refreshMode: 'detached',
  }), true);
  register('create_task', 'Create a task with a safe project-wide ID. Returns the persisted record; check before retrying a lost response to avoid duplicates.', {
    task: object.describe('Task fields; title required, status defaults from project. Extensions preserved.'), store: writing.store,
  }, (path, { task, store, schemaPath }) => createTask(path, task, { store, schemaPath }));
  register('update_task', 'Change task fields atomically, including status with other fields; use transition_task for status alone. Returns the complete record.', {
    ...writing, id, patch: z.strictObject({
      set: object.optional().describe('Replace whole field values.'),
      add: z.record(z.string(), z.array(jsonValue)).optional().describe('Append distinct array items; duplicates are no-ops.'),
      remove: z.record(z.string(), z.array(jsonValue)).optional().describe('Remove matching array items.'),
      unset: z.array(text).optional().describe('Remove optional fields.'),
    }),
  }, (path, args) => updateTask(path, args.id, args.patch, { ...writes(args), schemaPath: args.schemaPath }));
  register('transition_task', 'Move a retained task to an exact configured status; Active blockers prevent starting. Returns the complete record.', {
    ...writing, id, status: text,
  }, (path, args) => transitionTask(path, args.id, args.status, { ...writes(args), schemaPath: args.schemaPath }));
  register('delete_task', 'Archive a task, retaining its ID and fields. History needs explicit selection; restore with transition_task. Returns the complete record.', {
    ...writing, id, status: text.optional(),
  }, (path, args) => deleteTask(path, args.id, { ...writes(args), status: args.status, schemaPath: args.schemaPath }));
  register('inspect_blockers', 'Inspect blockers for a task: only current Active IDs block starting. Returns eligibility and a bounded graph; cycles are diagnostics. Defaults: depth 1, limit 10.', {
    id, limit: limit.describe(`Integer limit from 1 to ${maxLimit} graph edges; default 10. Additional edges are omitted and reported by graph.truncated.limit.`),
    depth: z.number().int().min(1).max(maxDepth).optional(),
    no_cache: reading.no_cache,
  }, (path, { id, ...args }) => inspectBlockers(path, id, reads(args)), true);
  register('validate_project', 'Validate retained stores after manual edits and refresh service metadata without rewriting task records.', {}, validateProject);
  register('inspect_schema', 'Inspect the complete effective project task schema as editable JSON; no task stores required.', {}, inspectSchema);
  register('materialise_schema', 'Write the effective schema at the selected project schema path without changing task records. Existing schema requires replace.', {
    replace: z.boolean().optional().describe('Explicitly allow replacement of the existing schema; custom fields are preserved.'),
  }, materialiseSchema);
  return server;
}

export async function main() {
  process.title = 'outask';
  const server = createServer();
  const transport = new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: inputBytes });
  server.server.onerror = (error) => process.stderr.write(`${errorText(error.message)}\n`);
  process.stdin.once('end', () => { void server.close(); });
  await server.connect(transport);
}
