import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const helper = read("lib/personal-storage.ts");

// Every localStorage key that holds one person's data must be listed in
// lib/personal-storage.ts, or sign-out would leave it for the next user.
const sources = {
  "app/(module-one)/onboarding/onboarding-form.tsx": /DRAFT_KEY = "([^"]+)"/,
  "app/(module-two)/market/optimizer.tsx": /NOTES_KEY = "([^"]+)"/,
  "app/(module-two)/market/screener.tsx": /SAVED_SCREENS_KEY = "([^"]+)"/,
  "app/(module-two)/market/watchlist.tsx": /GROUPS_KEY = "([^"]+)"/,
  "lib/category-rules.ts": /RULES_STORAGE_KEY = "([^"]+)"/,
  "components/command-palette.tsx": /RECENT_KEY = "([^"]+)"/,
};

for (const [file, pattern] of Object.entries(sources)) {
  test(`${file} storage key is cleared on sign-out`, () => {
    const key = read(file).match(pattern)?.[1];
    assert.ok(key, `key constant not found in ${file}`);
    assert.ok(helper.includes(`"${key}"`), `${key} missing from PERSONAL_KEYS`);
  });
}

test("goal milestone keys are covered by a prefix", () => {
  assert.match(
    read("app/goals/[id]/goal-view.tsx"),
    /`finverse-milestone-seen-/,
  );
  assert.ok(helper.includes('"finverse-milestone-seen-"'));
});

test("sign-out, account deletion and app load all use the helper", () => {
  const shell = read("components/app-shell.tsx");
  assert.match(shell, /clearPersonalStorage\(\)/);
  assert.match(shell, /claimPersonalStorage\(owner\)/);
  assert.match(
    read("app/(module-one)/settings/settings-form.tsx"),
    /clearPersonalStorage\(\)/,
  );
});

test("theme and density stay: they are device settings", () => {
  assert.doesNotMatch(helper, /"finverse-theme"|"finverse-density"/);
});
