import { parseFrontmatterRaw, parseFrontmatter } from '../src/pipeline';

describe('parseFrontmatterRaw', () => {
  it('returns empty fields for content without frontmatter', () => {
    const { body, fields } = parseFrontmatterRaw('# heading\n\ncontent');
    expect(body).toBe('# heading\n\ncontent');
    expect(fields).toEqual({});
  });

  it('keeps numeric values as strings (no type coercion)', () => {
    const { fields } = parseFrontmatterRaw('---\ntitle: 2025\nyear: 2025\n---\n');
    expect(fields['title']).toBe('2025');
    expect(fields['year']).toBe('2025');
  });

  it('keeps boolean-like strings as raw strings', () => {
    const { fields } = parseFrontmatterRaw('---\nflag: true\nother: false\n---\n');
    expect(fields['flag']).toBe('true');
    expect(fields['other']).toBe('false');
  });

  it('strips matched outer double quotes', () => {
    const { fields } = parseFrontmatterRaw('---\ntitle: "Quoted Title"\n---\n');
    expect(fields['title']).toBe('Quoted Title');
  });

  it('strips matched outer single quotes', () => {
    const { fields } = parseFrontmatterRaw("---\ntitle: 'Apostrophe Title'\n---\n");
    expect(fields['title']).toBe('Apostrophe Title');
  });

  it('ignores lines without a colon', () => {
    const { fields } = parseFrontmatterRaw('---\nkey: value\nbroken\n---\n');
    expect(fields).toEqual({ key: 'value' });
  });

  it('returns body without frontmatter prefix', () => {
    const { body } = parseFrontmatterRaw('---\nkey: v\n---\nactual body');
    expect(body).toBe('actual body');
  });
});

describe('parseFrontmatter (typed) vs parseFrontmatterRaw', () => {
  it('parseFrontmatter coerces "true" but parseFrontmatterRaw does not', () => {
    const typed = parseFrontmatter('---\nflag: true\n---\n').meta;
    const raw = parseFrontmatterRaw('---\nflag: true\n---\n').fields;
    expect(typed['flag']).toBe(true);
    expect(raw['flag']).toBe('true');
  });

  it('parseFrontmatter only coerces strict numeric strings', () => {
    const typed = parseFrontmatter('---\nyear: 2025\nmix: 12abc\n---\n').meta;
    expect(typed['year']).toBe(2025);
    // "12abc" is NOT a strict number — should stay a string.
    expect(typed['mix']).toBe('12abc');
  });
});
