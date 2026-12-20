import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Week 3 (20 Dec 2026), privacy notice promise: the AI provider receives
 * figures, categories and the user's own words, never the user's name or
 * email. The AI code paths must therefore never read them. This is a
 * source check: it fails the moment code in these folders selects the
 * user's email or name, or reads them from a session.
 */
const FOLDERS = ['ai', 'companion', 'rag'];

const sources = FOLDERS.flatMap((folder) =>
  readdirSync(join(__dirname, '..', folder))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))
    .map((f) => ({
      file: `${folder}/${f}`,
      text: readFileSync(join(__dirname, '..', folder, f), 'utf8'),
    })),
);

describe('AI code never reads the user name or email (week 3)', () => {
  it('found the AI source files', () => {
    expect(sources.length).toBeGreaterThan(10);
  });

  it.each(sources.map((s) => [s.file, s.text]))('%s', (_file, text) => {
    expect(text).not.toMatch(/\bemail\b/i);
    expect(text).not.toMatch(/session\.user\.name|user\.name\b/);
    // A user query may select only ids, never identity fields.
    expect(text).not.toMatch(
      /prisma\.user\.[\s\S]{0,200}?select:\s*\{[^}]*\b(name|email|image)\b/,
    );
  });
});
