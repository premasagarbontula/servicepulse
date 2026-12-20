import { NextResponse } from "next/server";
import dataset from "../../../data/service-usage.json";
import { cleanUsage, validDate } from "../../../lib/usage";

const data = cleanUsage(dataset);

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const service = params.get("service")?.trim().toLowerCase();
  const from = params.get("from") ?? data.minDate;
  const to = params.get("to") ?? data.maxDate;
  const search = params.get("search")?.trim().toLowerCase() ?? "";
  if (
    !validDate(from) ||
    !validDate(to) ||
    from > to ||
    from < data.minDate ||
    to > data.maxDate
  )
    return NextResponse.json(
      { error: "Choose a valid date range within the dataset." },
      { status: 400 },
    );
  if (service && !data.services.includes(service))
    return NextResponse.json({ error: "Unknown service." }, { status: 400 });
  return NextResponse.json({
    ...data,
    rows: data.rows.filter(
      (r) =>
        r.date >= from &&
        r.date <= to &&
        (!service || r.service === service) &&
        (!search || r.service.includes(search) || r.region.includes(search)),
    ),
  });
}
