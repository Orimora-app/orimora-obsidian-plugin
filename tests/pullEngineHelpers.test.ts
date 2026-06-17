import { safeJoinVaultPath, stripLeadingTitle, mapLimit } from '../src/utils/pull-helpers';

describe('safeJoinVaultPath (ZIP-slip prevention)', () => {
  it('joins a clean entry path under the target folder', () => {
    expect(safeJoinVaultPath('Orimora', 'Notes/index.md')).toBe('Orimora/Notes/index.md');
  });

  it('strips redundant leading slashes', () => {
    expect(safeJoinVaultPath('Orimora', '/Notes/file.md')).toBe('Orimora/Notes/file.md');
  });

  it('normalises duplicate slashes', () => {
    expect(safeJoinVaultPath('Orimora', 'a//b///c.md')).toBe('Orimora/a/b/c.md');
  });

  it('rejects path-traversal segments at the start', () => {
    expect(safeJoinVaultPath('Orimora', '../escape.md')).toBeNull();
  });

  it('rejects path-traversal segments in the middle', () => {
    expect(safeJoinVaultPath('Orimora', 'sub/../../escape.md')).toBeNull();
  });

  it('rejects bare ".."', () => {
    expect(safeJoinVaultPath('Orimora', '..')).toBeNull();
  });

  it('rejects "." segments', () => {
    expect(safeJoinVaultPath('Orimora', './foo.md')).toBeNull();
  });

  it('rejects Windows drive letters', () => {
    expect(safeJoinVaultPath('Orimora', 'C:/Windows/system32.md')).toBeNull();
  });

  it('rejects null bytes', () => {
    expect(safeJoinVaultPath('Orimora', 'safe\0.md')).toBeNull();
  });

  it('treats backslashes as forward slashes for cross-platform safety', () => {
    expect(safeJoinVaultPath('Orimora', 'sub\\file.md')).toBe('Orimora/sub/file.md');
  });

  it('returns the entry path unchanged when folder is empty', () => {
    expect(safeJoinVaultPath('', 'foo.md')).toBe('foo.md');
  });

  it('rejects empty entry paths', () => {
    expect(safeJoinVaultPath('Orimora', '')).toBeNull();
  });
});

describe('stripLeadingTitle (H1 dedup)', () => {
  it('removes a matching H1 prefix', () => {
    expect(stripLeadingTitle('# Hello\n\nWorld', 'Hello')).toBe('World');
  });

  it('keeps the body when titles differ', () => {
    expect(stripLeadingTitle('# Other\n\nWorld', 'Hello')).toBe('# Other\n\nWorld');
  });

  it('handles regex meta-characters in title', () => {
    expect(stripLeadingTitle('# Q&A (2025)\n\nbody', 'Q&A (2025)')).toBe('body');
  });

  it('keeps body when there is no leading H1', () => {
    expect(stripLeadingTitle('No header here', 'Hello')).toBe('No header here');
  });

  it('strips leading whitespace before H1 check', () => {
    expect(stripLeadingTitle('\n\n# Hello\n\nWorld', 'Hello')).toBe('World');
  });
});

describe('mapLimit (bounded concurrency)', () => {
  it('runs all items even when concurrency exceeds list length', async () => {
    const seen: number[] = [];
    await mapLimit([1, 2, 3], 10, async (n) => {
      seen.push(n);
    });
    expect(seen.sort()).toEqual([1, 2, 3]);
  });

  it('never runs more than `concurrency` operations in parallel', async () => {
    let active = 0;
    let peak = 0;

    await mapLimit([1, 2, 3, 4, 5, 6, 7, 8], 3, async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
    });

    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBeGreaterThan(0);
  });

  it('handles empty input arrays gracefully', async () => {
    await expect(mapLimit([], 5, async () => undefined)).resolves.toBeUndefined();
  });
});
