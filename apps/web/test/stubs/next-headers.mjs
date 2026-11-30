// API calls that require incoming headers use a separate request harness.
export async function headers() {
  throw new Error("next/headers is not available in render tests");
}

// The cookie store is a plain in-memory map: get() returns undefined for
// a cookie that was never set (the previous behaviour), and set()/delete()
// let tests exercise the guest login's set/clear cookie round-trip
// through the real lib/guest helpers.
const cookieStore = new Map();

export async function cookies() {
  return {
    get: (name) => {
      const value = cookieStore.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name, value) => {
      cookieStore.set(name, value);
    },
    delete: (name) => {
      cookieStore.delete(name);
    },
  };
}
