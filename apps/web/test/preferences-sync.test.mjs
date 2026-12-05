import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

await register("./tsx-loader.mjs", import.meta.url);

const { serverPrefsToLocal, localPrefsToServer } =
  await import("../lib/preferences-sync.ts");

test("server prefs map to local display prefs (12/24h clock via clock24h)", () => {
  assert.deepEqual(
    serverPrefsToLocal({
      density: "compact",
      theme: "dark",
      currencyFormat: "compact",
      clock24h: true,
    }),
    {
      density: "compact",
      themePreference: "dark",
      moneyFormat: "compact",
      clock: "24h",
    },
  );
  assert.deepEqual(serverPrefsToLocal({ clock24h: false }), { clock: "12h" });
});

test("a partial server object only overrides the keys it holds", () => {
  assert.deepEqual(serverPrefsToLocal({ density: "compact" }), {
    density: "compact",
  });
  assert.deepEqual(serverPrefsToLocal(null), null);
  assert.deepEqual(serverPrefsToLocal({}), {});
});

test("invalid server values are dropped instead of applied", () => {
  assert.deepEqual(
    serverPrefsToLocal({
      density: "wide",
      theme: "sepia",
      currencyFormat: "short",
      clock24h: "yes",
    }),
    {},
  );
});

test("local prefs map to the server shape, with the notification toggles", () => {
  assert.deepEqual(
    localPrefsToServer(
      {
        density: "compact",
        themePreference: "system",
        moneyFormat: "full",
        clock: "24h",
      },
      { bills: true, alerts: false, weekly: true },
    ),
    {
      density: "compact",
      theme: "system",
      currencyFormat: "full",
      clock24h: true,
      notifications: { bills: true, alerts: false, weekly: true },
    },
  );
  // Without notification toggles the key is omitted (the server copy
  // keeps whatever it already holds).
  assert.deepEqual(
    localPrefsToServer({
      density: "comfortable",
      themePreference: "light",
      moneyFormat: "full",
      clock: "12h",
    }),
    {
      density: "comfortable",
      theme: "light",
      currencyFormat: "full",
      clock24h: false,
    },
  );
});
