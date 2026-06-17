import { parseFrontmatterTags } from '../src/utils/frontmatter-tags';

const withFm = (fm: string, body = '# Body\n\ntext'): string => `---\n${fm}\n---\n${body}`;

describe('parseFrontmatterTags', () => {
  it('parses a comma string', () => {
    expect(parseFrontmatterTags(withFm('tags: Funktion, Methode, Aufsichtsrat'))).toEqual([
      'Funktion',
      'Methode',
      'Aufsichtsrat',
    ]);
  });

  it('parses an inline array', () => {
    expect(parseFrontmatterTags(withFm('tags: [Funktion, Methode]'))).toEqual([
      'Funktion',
      'Methode',
    ]);
  });

  it('parses a YAML block list', () => {
    expect(
      parseFrontmatterTags(withFm('tags:\n  - Funktion\n  - Methode\n  - Aufsichtsrat'))
    ).toEqual(['Funktion', 'Methode', 'Aufsichtsrat']);
  });

  it('trims, strips quotes, drops empties and de-dupes (case-insensitively)', () => {
    expect(parseFrontmatterTags(withFm('tags: "A" , a ,  , B'))).toEqual(['A', 'B']);
  });

  it('returns undefined when there is no tags key (do not touch tags)', () => {
    expect(parseFrontmatterTags(withFm('title: Something\nstatus: final'))).toBeUndefined();
  });

  it('returns undefined when there is no frontmatter at all', () => {
    expect(parseFrontmatterTags('# Just a body\n\nno frontmatter')).toBeUndefined();
  });

  it('returns [] when tags is present but empty (clear tags)', () => {
    expect(parseFrontmatterTags(withFm('tags:\nstatus: final'))).toEqual([]);
    expect(parseFrontmatterTags(withFm('tags: []'))).toEqual([]);
  });

  it('reads tags among other frontmatter fields and stops the block list at the next key', () => {
    const fm = 'title: Doc\ntags:\n  - One\n  - Two\nstatus: final';
    expect(parseFrontmatterTags(withFm(fm))).toEqual(['One', 'Two']);
  });

  it('ignores inline #hashtags in the body', () => {
    expect(parseFrontmatterTags(withFm('title: X', 'Body with #inline and #tags'))).toBeUndefined();
  });
});
