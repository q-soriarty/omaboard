import { describe, expect, it } from 'vitest';
import { SCHEMA, STEPS, migrate, openDatabase } from '../src/index';
import type { Database } from '../src/index';

const version = (db: Database): unknown => db.get('pragma user_version')?.user_version;

const layoutOf = (db: Database): unknown => {
  const row = db.get('select body from library where id = 1');
  return (JSON.parse(row?.body as string) as { settings: { layout: string } }).settings.layout;
};

/** A database as schema 1 left it: the library table, with a library in the old layout names. */
function schema1(layout: string): Database {
  const db = openDatabase(':memory:');
  db.exec(STEPS[0] as string);
  db.exec('pragma user_version = 1');
  const body = JSON.stringify({ schema: 1, groups: [], todos: [], settings: { theme: 'dark', layout, activeGroup: null } });
  db.exec(`insert into library (id, body) values (1, '${body}')`);
  return db;
}

describe('migrate', () => {
  it('builds a new database at the current schema, with an empty library table', () => {
    const db = openDatabase(':memory:');
    migrate(db);
    expect(version(db)).toBe(SCHEMA);
    expect(db.get('select count(*) as n from library')).toEqual({ n: 0 });
    db.close();
  });

  it('is schema 2 now, one step after the library table', () => {
    expect(SCHEMA).toBe(2);
    expect(STEPS).toHaveLength(2);
  });

  it.each([
    ['classic', 'grid'],
    ['simple', 'list'],
    ['compact', 'compact'],
  ])('migrates a stored schema 1 library: %s becomes %s', (before, after) => {
    const db = schema1(before);
    migrate(db);
    expect(layoutOf(db)).toBe(after);
    expect(version(db)).toBe(SCHEMA);
    db.close();
  });

  it('keeps the rest of the stored library as it was', () => {
    const db = schema1('classic');
    migrate(db);
    const row = db.get('select body from library where id = 1');
    expect(JSON.parse(row?.body as string)).toEqual({
      schema: 1,
      groups: [],
      todos: [],
      settings: { theme: 'dark', layout: 'grid', activeGroup: null },
    });
    db.close();
  });

  it('leaves a library that is not JSON for the repair to find, and still raises the schema', () => {
    const db = openDatabase(':memory:');
    db.exec(STEPS[0] as string);
    db.exec('pragma user_version = 1');
    db.exec("insert into library (id, body) values (1, 'not json')");
    migrate(db);
    expect(db.get('select body from library where id = 1')).toEqual({ body: 'not json' });
    expect(version(db)).toBe(SCHEMA);
    db.close();
  });

  it('does nothing the second time', () => {
    const db = schema1('simple');
    migrate(db);
    migrate(db);
    expect(layoutOf(db)).toBe('list');
    expect(version(db)).toBe(SCHEMA);
    db.close();
  });

  it('refuses a database from a newer version and leaves it as it is', () => {
    const db = schema1('classic');
    db.exec(`pragma user_version = ${SCHEMA + 1}`);
    expect(() => migrate(db)).toThrow(`schema ${SCHEMA + 1}`);
    expect(layoutOf(db)).toBe('classic');
    expect(version(db)).toBe(SCHEMA + 1);
    db.close();
  });

  it('undoes all of a step that fails, and keeps the old schema', () => {
    const db = schema1('classic');
    const broken = [STEPS[0] as string, "update library set body = 'changed'; insert into nowhere values (1)"];
    expect(() => migrate(db, broken)).toThrow();
    expect(version(db)).toBe(1);
    expect(db.get('select body from library where id = 1')?.body).toContain('"classic"');
    db.close();
  });
});
