import { NextResponse } from "next/server";
import {
  getVerifiedRouteBankExport,
  verifiedRouteBankExportToGpx,
} from "../../../../lib/verifiedRouteBankExports";
import {
  curatedRunToGpx,
  getCuratedRun,
} from "../../../../lib/curatedManhattanRuns";
import { getDrawGalleryRun } from "../../../../lib/drawGallery";
import { getRun } from "../../../../lib/allRuns";
import { gpxWithCues, tcxCourse } from "../../../../lib/turnCues";

/** a course needs made-up times; an easy 6:00 per km (as in lib/runnerProfile.ts, which only a browser can load) */
const DEFAULT_PACE_SEC_PER_KM = 360;

/**
 * Download a gallery route: GPX with a waypoint at every turn, or with
 * ?for=garmin a course file (TCX), because Garmin watches take turn alerts
 * from course points and a GPX has none.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (new URL(req.url).searchParams.get("for") === "garmin") {
    const any = getRun(id);
    if (!any) return NextResponse.json({ error: "unknown curated run" }, { status: 404 });
    return new NextResponse(tcxCourse(any.coords, any.title, DEFAULT_PACE_SEC_PER_KM), {
      headers: {
        "Content-Type": "application/vnd.garmin.tcx+xml",
        "Content-Disposition": `attachment; filename="pacecasso-${id.replace("draw-", "")}-garmin.tcx"`,
        "Cache-Control": "public, max-age=86400",
      },
    });
  }
  const drawn = getDrawGalleryRun(id);
  if (drawn) {
    return new NextResponse(gpxWithCues(drawn.coords, `PaceCasso ${drawn.title}`), {
      headers: {
        "Content-Type": "application/gpx+xml",
        "Content-Disposition": `attachment; filename="pacecasso-${drawn.id.replace("draw-", "")}.gpx"`,
        "Cache-Control": "public, max-age=86400",
      },
    });
  }
  const run = getCuratedRun(id);
  if (!run) {
    const verified = getVerifiedRouteBankExport(id);
    if (!verified) {
      return NextResponse.json({ error: "unknown curated run" }, { status: 404 });
    }
    return new NextResponse(verifiedRouteBankExportToGpx(verified), {
      headers: {
        "Content-Type": "application/gpx+xml",
        "Content-Disposition": `attachment; filename="${verified.id}.gpx"`,
        "Cache-Control": "public, max-age=86400",
      },
    });
  }
  return new NextResponse(curatedRunToGpx(run), {
    headers: {
      "Content-Type": "application/gpx+xml",
      "Content-Disposition": `attachment; filename="${run.id}.gpx"`,
      "Cache-Control": "public, max-age=86400",
    },
  });
}
