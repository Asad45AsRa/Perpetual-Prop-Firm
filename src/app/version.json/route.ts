// Build the server is running: open tabs compare it with their own build and offer a reload when it differs.
// UPDATE_MANDATORY=true on a release marks it critical: older tabs get a notice they cannot dismiss.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { buildId: process.env.NEXT_PUBLIC_BUILD_ID ?? null, mandatory: process.env.UPDATE_MANDATORY === "true" },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
