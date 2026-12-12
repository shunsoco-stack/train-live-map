import { NextResponse } from "next/server";
import { getVenue } from "@/data/venues";
import { sharedCacheHeaders } from "@/server/responseCache";
import { getVenueAccess } from "@/server/venues/access";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const venue = getVenue(id);
  const headers = sharedCacheHeaders(30, 60);
  if (!venue) {
    return NextResponse.json({ error: "会場が見つかりません" }, { status: 404, headers });
  }
  return NextResponse.json(await getVenueAccess(venue), { headers });
}
