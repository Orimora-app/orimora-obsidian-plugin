import { convertContentToOrimoraMarkdown } from '../src/convert';

const raw = `---
status: final
themen: [Eigenmittel, Governance]
verweise_intern: '[[Target]]'
tags: Funktion, Methode
orimora_id: keep-out
---
# Doc

body text [[Other]]`;

const resolver = () => null;

describe('convertContentToOrimoraMarkdown — metadata block integration', () => {
  it('injects the ## Metadaten block (table + verweise) when enabled', () => {
    const { markdown } = convertContentToOrimoraMarkdown(
      raw,
      { metadataBlock: true },
      'Doc',
      'Doc.md',
      resolver
    );

    expect(markdown).toContain('## Metadaten');
    expect(markdown).toContain('| Status | final |');
    expect(markdown).toContain('| Themen | Eigenmittel, Governance |');
    // tags + orimora_* never appear in the block.
    expect(markdown).not.toContain('keep-out');
    expect(markdown).not.toMatch(/\|\s*Tags\s*\|/);
    // The real body survives after the block.
    expect(markdown).toContain('body text');
  });

  it('does NOT inject the block when disabled (legacy behaviour)', () => {
    const { markdown } = convertContentToOrimoraMarkdown(
      raw,
      { metadataBlock: false },
      'Doc',
      'Doc.md',
      resolver
    );
    expect(markdown).not.toContain('## Metadaten');
    expect(markdown).toContain('body text');
  });

  it('idempotent: a body already carrying a stale block does not double it', () => {
    const withStaleBlock = `---
status: final
---
## Metadaten

| Feld | Wert |
| --- | --- |
| Status | draft |

---

# Doc

body`;
    const { markdown } = convertContentToOrimoraMarkdown(
      withStaleBlock,
      { metadataBlock: true },
      'Doc',
      'Doc.md',
      resolver
    );
    // Exactly one block, and it reflects the CURRENT frontmatter (final, not draft).
    expect((markdown.match(/## Metadaten/g) ?? []).length).toBe(1);
    expect(markdown).toContain('| Status | final |');
    expect(markdown).not.toContain('| Status | draft |');
  });
});
