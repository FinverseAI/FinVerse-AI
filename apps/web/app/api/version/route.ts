import { backendApiUrl } from "../../../lib/env";

/**
 * Which commit is live? Render sets RENDER_GIT_COMMIT for every deploy.
 * Web and API deploy separately since the 20 Dec 2026 split, so this
 * reports both, and a mismatch shows one of them has not finished
 * deploying yet. Public on purpose: a commit hash is already public on
 * GitHub, and it makes "is my change live?" a certain check.
 */
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 3000;
const short = (sha: string | undefined) => (sha ? sha.slice(0, 7) : "unknown");

export async function GET() {
  let api: { commit: string; startedAt: string | null } = {
    commit: "unreachable",
    startedAt: null,
  };
  try {
    const response = await fetch(backendApiUrl("/api/version"), {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) {
      const body = (await response.json()) as {
        commit?: string;
        startedAt?: string;
      };
      api = {
        commit: body.commit ?? "unknown",
        startedAt: body.startedAt ?? null,
      };
    }
  } catch {
    // keep "unreachable"
  }
  const web = short(process.env.RENDER_GIT_COMMIT);
  return Response.json(
    {
      web,
      api: api.commit,
      apiStartedAt: api.startedAt,
      inSync: web === api.commit,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
