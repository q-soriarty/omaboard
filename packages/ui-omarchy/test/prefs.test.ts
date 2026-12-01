import { describe, expect, it } from 'vitest';
import { memoryPrefs, readPrefs } from '../src/index';

describe('the page-local preferences', () => {
  it('keep only the preferences they know, each of its type', () => {
    expect(readPrefs({ group: 'g2' })).toEqual({ group: 'g2' });
    expect(readPrefs({ group: 'g2', palette: 7, other: 'x' })).toEqual({ group: 'g2' });
    expect(readPrefs({ group: 3 })).toEqual({});
    expect(readPrefs({ group: '' })).toEqual({});
    expect(readPrefs(null)).toEqual({});
    expect(readPrefs('g2')).toEqual({});
  });

  it('live in memory, and tell a listener every change with all the values', () => {
    const heard: unknown[] = [];
    const prefs = memoryPrefs({ group: 'g1' }, (values) => heard.push(values));
    expect(prefs.get('group')).toBe('g1');
    prefs.set('group', 'g2');
    expect(prefs.get('group')).toBe('g2');
    expect(heard).toEqual([{ group: 'g2' }]);
    expect(memoryPrefs().get('group')).toBeUndefined();
  });
});
