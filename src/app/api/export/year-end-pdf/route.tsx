import { renderToBuffer } from '@react-pdf/renderer';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { YearEndReportPdfDocument } from '@/lib/pdf/year-end-pdf';
import { getYearEndReportData } from '@/lib/services/year-end-service';

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const todayStr = getPlannerDateInTimezone(
    new Date(),
    ctx.profile.timezone,
    ctx.profile.dayStartsAt,
  );
  const yearParam = Number(request.nextUrl.searchParams.get('year') ?? todayStr.slice(0, 4));
  const year =
    Number.isInteger(yearParam) && yearParam >= 2020 && yearParam <= 2100
      ? yearParam
      : Number(todayStr.slice(0, 4));

  const report = await getYearEndReportData(ctx.userId, year, ctx.profile);
  const buffer = await renderToBuffer(
    <YearEndReportPdfDocument report={report} userName={ctx.profile.name ?? ctx.email} />,
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="gotracky-year-end-report-${year}.pdf"`,
    },
  });
}
