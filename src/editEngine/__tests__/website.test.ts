import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseChangelog } from '../../../website/src/utils/changelog';
import { formatBytes } from '../../../website/src/utils/release';

describe('website utilities & static guarantees', () => {
  it('parses CHANGELOG.md into structured releases', () => {
    const changelogPath = path.resolve(__dirname, '../../../CHANGELOG.md');
    const raw = fs.readFileSync(changelogPath, 'utf8');
    const releases = parseChangelog(raw);
    expect(releases.length).toBeGreaterThanOrEqual(1);
    expect(releases[0].version).toBe('1.0.0');
    expect(releases[0].sections[0].items.length).toBeGreaterThanOrEqual(4);
  });

  it('formats asset byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('—');
    expect(formatBytes(197 * 1024 * 1024)).toBe('197 MB');
  });

  it('has no third-party tracker or external font URLs in website HTML', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../../../website/index.html'), 'utf8');
    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|googletagmanager|google-analytics|mixpanel|plausible/i);
  });
});
