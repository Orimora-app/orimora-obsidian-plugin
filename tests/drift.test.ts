import { isRemoteNewer, computeBehind } from '../src/sync/drift';

describe('isRemoteNewer (drift detection)', () => {
  const base = '2026-05-29T10:00:00.000Z';
  const plus10s = '2026-05-29T10:00:10.000Z';
  const plus1s = '2026-05-29T10:00:01.000Z'; // within skew tolerance
  const minus10s = '2026-05-29T09:59:50.000Z';

  it('flags behind when the remote is clearly newer than the last sync', () => {
    expect(isRemoteNewer(base, plus10s)).toBe(true);
  });

  it('does NOT flag when remote is older or equal', () => {
    expect(isRemoteNewer(base, base)).toBe(false);
    expect(isRemoteNewer(base, minus10s)).toBe(false);
  });

  it('tolerates small skew (push round-trip) and does not flag', () => {
    expect(isRemoteNewer(base, plus1s)).toBe(false);
  });

  it('never alarms on missing/unparseable timestamps', () => {
    expect(isRemoteNewer(undefined, plus10s)).toBe(false);
    expect(isRemoteNewer(base, undefined)).toBe(false);
    expect(isRemoteNewer('not-a-date', plus10s)).toBe(false);
    expect(isRemoteNewer(base, 'not-a-date')).toBe(false);
  });

  describe('computeBehind — revision-first, timestamp-fallback', () => {
    it('uses revisions exactly when both are present', () => {
      expect(computeBehind(3, 4, undefined, undefined)).toBe(true); // remote ahead
      expect(computeBehind(4, 4, undefined, undefined)).toBe(false); // equal
      expect(computeBehind(5, 4, undefined, undefined)).toBe(false); // local ahead
    });

    it('revision comparison overrides timestamps (no skew false-positives)', () => {
      // Equal revisions but remote timestamp later (clock skew) → still in-sync.
      expect(computeBehind(7, 7, base, plus10s)).toBe(false);
    });

    it('falls back to timestamps when a revision is missing', () => {
      expect(computeBehind(undefined, 4, base, plus10s)).toBe(true);
      expect(computeBehind(3, undefined, base, plus10s)).toBe(true);
      expect(computeBehind(undefined, undefined, base, base)).toBe(false);
    });
  });
});
