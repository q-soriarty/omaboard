import { emptyLibrary } from '@omaboard/core';
import type { Group, IconMode, Library, Site } from '@omaboard/core';

// A small library of the tests' own, so they do not hang on the sample library's data.

export const site = (id: string, name: string, url: string, glyph = 'globe', icon: IconMode | null = null): Site => ({
  id,
  name,
  url,
  description: `${name} description`,
  glyph,
  brand: null,
  icon,
});

/** `count` sites `Site 1` to `Site <count>` at https://site<n>.example.com. */
const many = (count: number, from: number): Site[] =>
  Array.from({ length: count }, (_, i) => site(`s${from + i}`, `Site ${i + 1}`, `https://site${i + 1}.example.com/`));

/**
 * Three groups: Start (mail, news, a note that is no web address), Work (30 sites: more than the code letters,
 * so two-letter codes) and Empty. Work is the active group.
 */
export function library(iconMode: IconMode = 'phosphor'): Library {
  const groups: Group[] = [
    {
      id: 'g1',
      name: 'Start',
      iconMode,
      sites: [
        site('s1', 'Mail', 'https://mail.example.com/', 'envelope-simple'),
        site('s2', 'News', 'https://news.example.org/', 'newspaper'),
        site('s3', 'Note', 'javascript:alert(1)', 'note'),
      ],
    },
    { id: 'g2', name: 'Work', iconMode, sites: many(30, 10) },
    { id: 'g3', name: 'Empty', iconMode, sites: [] },
  ];
  return { ...emptyLibrary(), groups, settings: { ...emptyLibrary().settings, activeGroup: 'g2' } };
}
