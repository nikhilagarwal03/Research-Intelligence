import { ChunkerService } from './chunker.service';

describe('ChunkerService', () => {
  const chunker = new ChunkerService();

  it('preserves pageNumber and sectionTitle on short segments', () => {
    const chunks = chunker.chunkSegments([
      { text: 'Page one text.', pageNumber: 1, sectionTitle: 'Abstract' },
      { text: 'Page two text.', pageNumber: 2, sectionTitle: 'Results' },
    ]);

    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toMatchObject({
      chunkOrder: 0,
      pageNumber: 1,
      sectionTitle: 'Abstract',
    });
    expect(chunks[1]).toMatchObject({
      chunkOrder: 1,
      pageNumber: 2,
      sectionTitle: 'Results',
    });
  });

  it('splits long text into overlapping chunks with monotonic offsets', () => {
    const longText = Array.from({ length: 40 }, (_, i) => `Sentence number ${i + 1}.`).join(' ');
    const chunks = chunker.chunkSegments(
      [{ text: longText, pageNumber: 3, sectionTitle: 'Discussion' }],
      { maxChars: 200, overlapChars: 40 },
    );

    expect(chunks.length).toBeGreaterThan(2);
    for (let i = 0; i < chunks.length; i++) {
      expect(chunks[i].chunkOrder).toBe(i);
      expect(chunks[i].pageNumber).toBe(3);
      expect(chunks[i].sectionTitle).toBe('Discussion');
      expect(chunks[i].charEnd).toBeGreaterThan(chunks[i].charStart);
    }
  });
});
