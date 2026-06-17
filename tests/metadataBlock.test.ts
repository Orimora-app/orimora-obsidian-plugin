import {
  buildMetadataBlock,
  stripMetadataBlock,
  METADATA_HEADING,
} from '../src/pipeline/metadata-block';

describe('buildMetadataBlock', () => {
  it('builds a table from scalar + array fields and a Verweise line', () => {
    const raw = `---
status: final
themen: [Eigenmittel, Governance]
betrifft_rollen:
  - Vorstand
  - Risikomanagement
celex: 32009L0138
verweise_intern: ['[[HGB-006]]', '[[HGB-001]]']
tags: Funktion, Methode
orimora_id: abc-123
aliases: [Alt1]
cssclasses: wide
---
# Body

real text`;
    const block = buildMetadataBlock(raw);

    expect(block.startsWith(METADATA_HEADING)).toBe(true);
    expect(block).toContain('| Status | final |');
    expect(block).toContain('| Themen | Eigenmittel, Governance |');
    expect(block).toContain('| Betrifft_rollen | Vorstand, Risikomanagement |');
    expect(block).toContain('| Celex | 32009L0138 |');
    expect(block).toContain('**Verweise:** [[HGB-006]] · [[HGB-001]]');
    // Excluded keys never appear.
    expect(block).not.toContain('tags');
    expect(block).not.toContain('orimora_id');
    expect(block).not.toContain('aliases');
    expect(block).not.toContain('cssclasses');
    // Ends with a separator.
    expect(block.trimEnd().endsWith('---')).toBe(true);
  });

  it('returns empty string when there is nothing display-worthy', () => {
    const raw = `---
tags: a, b
aliases: [x]
orimora_id: abc
---
# Body`;
    expect(buildMetadataBlock(raw)).toBe('');
  });

  it('returns empty string when there is no frontmatter at all', () => {
    expect(buildMetadataBlock('# Just a body')).toBe('');
  });

  it('escapes pipe characters in values', () => {
    const raw = `---
note: a | b
---
x`;
    expect(buildMetadataBlock(raw)).toContain('| Note | a \\| b |');
  });
});

describe('stripMetadataBlock', () => {
  it('removes a leading generated block, leaving the real body', () => {
    const raw = `---
status: final
verweise_intern: '[[A]]'
---
# Title

real body`;
    const block = buildMetadataBlock(raw);
    const body = '# Title\n\nreal body';
    const combined = block + body;

    expect(stripMetadataBlock(combined)).toBe(body);
  });

  it('is idempotent — stripping a body without a block is a no-op', () => {
    const body =
      '# Title\n\nNo metadata here.\n\n## Metadaten is mentioned mid-text but not a block';
    expect(stripMetadataBlock(body)).toBe(body);
  });

  it('round-trips: strip(block + body) === body for repeated pushes', () => {
    const raw = `---
status: draft
themen: [A, B]
---
# Doc

content`;
    const body = '# Doc\n\ncontent';
    // Simulate two push cycles: each time we strip any old block then re-add.
    let current = body;
    for (let i = 0; i < 3; i++) {
      current = buildMetadataBlock(raw) + stripMetadataBlock(current);
    }
    // Exactly one block, body intact.
    expect(stripMetadataBlock(current)).toBe(body);
    expect((current.match(/## Metadaten/g) ?? []).length).toBe(1);
  });
});
