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

  it('keep the group of the second pane as an id, and read a null or damaged one as none', () => {
    expect(readPrefs({ group: 'g1', secondGroup: 'g3' })).toEqual({ group: 'g1', secondGroup: 'g3' });
    expect(readPrefs({ secondGroup: null })).toEqual({});
    expect(readPrefs({ secondGroup: '' })).toEqual({});
    expect(readPrefs({ secondGroup: 4 })).toEqual({});
    const prefs = memoryPrefs({ secondGroup: 'g3' });
    prefs.set('secondGroup', null);
    expect(prefs.get('secondGroup')).toBeNull();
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

describe('the split preference', () => {
  it('keeps auto, on and off, and reads anything else as none', () => {
    for (const split of ['auto', 'on', 'off'] as const) expect(readPrefs({ group: 'g1', split })).toEqual({ group: 'g1', split });
    expect(readPrefs({ split: 'always' })).toEqual({});
    expect(readPrefs({ split: true })).toEqual({});
    expect(readPrefs({ split: null })).toEqual({});
    expect(readPrefs({})).toEqual({});
  });

  it('lives in memory beside the others and tells a listener', () => {
    const heard: unknown[] = [];
    const prefs = memoryPrefs({ split: 'on' }, (values) => heard.push(values));
    expect(prefs.get('split')).toBe('on');
    prefs.set('split', 'off');
    expect(prefs.get('split')).toBe('off');
    expect(heard).toEqual([{ split: 'off' }]);
  });
});
