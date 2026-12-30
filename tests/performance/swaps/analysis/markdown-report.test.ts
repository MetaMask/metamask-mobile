import { createArtifact } from './artifact.fixture';
import { formatArtifactMarkdown } from './markdown-report';

describe('Swaps performance Markdown report', () => {
  it('renders quote-stream milestones relative to request start without adding calls', () => {
    const request = {
      method: 'GET',
      host: 'example.test',
      path: '/getQuoteStream',
    };
    const artifact = createArtifact({
      capture: {
        network: [
          {
            ...request,
            timestamp: 120,
            quoteStream: {
              headersAt: 125,
              firstQuoteAt: 150,
              matchesScenarioRequest: true,
            },
          },
          {
            ...request,
            timestamp: 140,
            quoteStream: { headersAt: 140, matchesScenarioRequest: false },
          },
        ],
      },
    });

    const report = formatArtifactMarkdown(artifact);

    expect(report).toContain(
      '| GET example.test/getQuoteStream | Yes | 5 ms | 30 ms |',
    );
    expect(report).toContain(
      '| GET example.test/getQuoteStream | No | 0 ms | — |',
    );
    expect(report).toContain('| GET example.test/getQuoteStream | — | 2 |');
  });
});
