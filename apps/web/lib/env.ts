import "server-only";

function configuredUrl(name: "BETTER_AUTH_URL" | "BACKEND_URL", local: string) {
  const value = process.env[name];
  if (!value && process.env.NODE_ENV === "production") {
    throw new Error(`${name} is required in production.`);
  }
  let url: URL;
  // Render's private-network reference (render.yaml `fromService ... hostport`)
  // is a bare "finverse-api:10000" with no scheme; inside the private network
  // the API is plain HTTP.
  const raw = value && !value.includes("://") ? `http://${value}` : value;
  try {
    url = new URL(raw || local);
  } catch {
    throw new Error(`${name} must be a valid HTTP(S) URL.`);
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials.`);
  }
  if (
    name === "BETTER_AUTH_URL" &&
    process.env.NODE_ENV === "production" &&
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  ) {
    throw new Error("BETTER_AUTH_URL must use HTTPS in production.");
  }
  return url;
}

export function webOrigin() {
  return configuredUrl("BETTER_AUTH_URL", "http://localhost:3000").origin;
}
export function backendUrl() {
  return configuredUrl("BACKEND_URL", "http://localhost:3001");
}

export function backendApiUrl(path: string) {
  const base = configuredUrl("BACKEND_URL", "http://localhost:3001");
  // Join the backend base path (e.g. /.netlify/functions/api) with the API
  // path. new URL("/api/...", base) would DISCARD the base path because the
  // path is absolute, so build the URL by string concatenation instead.
  // With a path-less base (Render) this is identical to new URL(path, base).
  const basePath = base.pathname.replace(/\/+$/, "");
  const apiPath = path.startsWith("/") ? path : `/${path}`;
  return new URL(`${basePath}${apiPath}`, base.origin);
}
