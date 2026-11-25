import changelogRaw from '../../../CHANGELOG.md?raw';

export interface ChangelogRelease {
  version: string;
  date: string;
  sections: Array<{ heading: string; items: string[] }>;
}

export function parseChangelog(raw: string = changelogRaw): ChangelogRelease[] {
  const releases: ChangelogRelease[] = [];
  let current: ChangelogRelease | null = null;
  let currentSection: { heading: string; items: string[] } | null = null;

  for (const line of raw.split('\n')) {
    const verMatch = /^##\s+\[([^\]]+)\](?:\s*-\s*(.+))?/.exec(line.trim());
    if (verMatch) {
      current = {
        version: verMatch[1],
        date: verMatch[2]?.trim() ?? '',
        sections: [],
      };
      releases.push(current);
      currentSection = null;
      continue;
    }

    const secMatch = /^###\s+(.+)/.exec(line.trim());
    if (secMatch && current) {
      currentSection = { heading: secMatch[1], items: [] };
      current.sections.push(currentSection);
      continue;
    }

    const itemMatch = /^-\s+(.+)/.exec(line.trim());
    if (itemMatch && current) {
      if (!currentSection) {
        currentSection = { heading: 'Changes', items: [] };
        current.sections.push(currentSection);
      }
      currentSection.items.push(itemMatch[1]);
    }
  }

  return releases;
}
