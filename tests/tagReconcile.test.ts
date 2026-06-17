import { reconcileTags } from '../src/utils/tag-reconcile';

describe('reconcileTags (pull writeback guardrails)', () => {
  it('returns undefined when the sets are equal (no change)', () => {
    expect(reconcileTags(['a', 'b'], ['a', 'b'])).toBeUndefined();
    expect(reconcileTags(['b', 'a'], ['a', 'b'])).toBeUndefined();
  });

  it('returns undefined when sets match case-insensitively (preserve casing, no churn)', () => {
    expect(
      reconcileTags(['Aufsichtsrat', 'Funktion'], ['aufsichtsrat', 'funktion'])
    ).toBeUndefined();
  });

  it('preserves existing casing while adding a new remote tag', () => {
    expect(reconcileTags(['Aufsichtsrat'], ['aufsichtsrat', 'neu'])).toEqual([
      'Aufsichtsrat',
      'neu',
    ]);
  });

  it('removes a tag dropped remotely, keeping the rest in user casing', () => {
    expect(reconcileTags(['Alpha', 'Beta'], ['alpha'])).toEqual(['Alpha']);
  });

  it('adds tags to a note that had none', () => {
    expect(reconcileTags(undefined, ['x', 'y'])).toEqual(['x', 'y']);
  });

  it('clears tags when remote has none but the note had some', () => {
    expect(reconcileTags(['x'], [])).toEqual([]);
  });

  it('returns undefined when both are empty (do not add an empty tags field)', () => {
    expect(reconcileTags(undefined, [])).toBeUndefined();
    expect(reconcileTags([], [])).toBeUndefined();
  });

  it('parses a comma-string existing value', () => {
    expect(reconcileTags('a, b', ['a', 'b'])).toBeUndefined();
    expect(reconcileTags('A, B', ['a', 'c'])).toEqual(['A', 'c']);
  });
});
