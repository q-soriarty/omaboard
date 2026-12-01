import type { Database } from './db';

/**
 * The steps of the database schema, in order: `STEPS[0]` builds schema 1 from an empty database,
 * `STEPS[1]` turns schema 1 into 2, and so on. The version is kept in SQLite's `user_version`.
 */
export const STEPS: readonly string[] = [
  // 1: the library, as the JSON of `@omaboard/core`'s `Library`, one row.
  'create table library (id integer primary key check (id = 1), body text not null)',
  // 2: the layout values were renamed, classic to grid and simple to list; compact is unchanged.
  // A body that is not JSON is left for the repair to find.
  `update library
     set body = json_set(
       body,
       '$.settings.layout',
       case json_extract(body, '$.settings.layout') when 'classic' then 'grid' else 'list' end
     )
   where json_valid(body) and json_extract(body, '$.settings.layout') in ('classic', 'simple')`,
];

/** The schema this server writes. */
export const SCHEMA = STEPS.length;

/**
 * Brings the database to the current schema, one step at a time and each step all or nothing.
 * A database from a newer server is refused and left as it is.
 */
export function migrate(db: Database, steps: readonly string[] = STEPS): void {
  const stored = Number(db.get('pragma user_version')?.user_version ?? 0);
  if (!Number.isSafeInteger(stored) || stored < 0 || stored > steps.length) {
    throw new Error(`The database has schema ${String(stored)}, newer than this omaboard server knows (${steps.length}). Update the server.`);
  }
  for (let version = stored; version < steps.length; version += 1) {
    db.exec('begin');
    try {
      db.exec(steps[version] as string);
      db.exec(`pragma user_version = ${version + 1}`);
      db.exec('commit');
    } catch (error) {
      db.exec('rollback');
      throw error;
    }
  }
}
