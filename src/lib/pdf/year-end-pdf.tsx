import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { YearEndReportData } from '@/lib/services/year-end-service';

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontSize: 10,
    fontFamily: 'Helvetica',
    color: '#111816',
    backgroundColor: '#ffffff',
  },
  header: {
    marginBottom: 18,
    borderBottomWidth: 1.5,
    borderBottomColor: '#0f766e',
    paddingBottom: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0f766e',
  },
  subtitle: {
    fontSize: 10,
    color: '#5c6b66',
    marginTop: 4,
  },
  section: {
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#0f3f35',
    marginBottom: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: '#dce4e0',
    paddingBottom: 3,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statBox: {
    width: '31%',
    borderWidth: 1,
    borderColor: '#dce4e0',
    borderRadius: 6,
    padding: 8,
  },
  statLabel: {
    fontSize: 8,
    color: '#5c6b66',
  },
  statValue: {
    fontSize: 13,
    fontWeight: 'bold',
    marginTop: 2,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: '#eef2f0',
  },
  goalTitle: {
    fontWeight: 'bold',
    width: '48%',
  },
  goalMeta: {
    width: '28%',
    color: '#5c6b66',
  },
  goalOutcome: {
    width: '24%',
    textAlign: 'right',
    fontWeight: 'bold',
  },
  paragraph: {
    lineHeight: 1.45,
    marginBottom: 4,
  },
});

export function YearEndReportPdfDocument({
  report,
  userName,
}: {
  report: YearEndReportData;
  userName: string;
}) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.title}>
            Go Tracky — {report.year} Year-End Report
          </Text>
          <Text style={styles.subtitle}>
            Prepared for {userName} · Generated {report.todayDate} ·{' '}
            {report.isYearSoFar ? 'Year So Far Snapshot' : 'Final Annual Report'}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Execution & Focus Summary</Text>
          <View style={styles.statsGrid}>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Tasks Completed</Text>
              <Text style={styles.statValue}>
                {report.summary.totalTasksCompleted} / {report.summary.totalTasks}
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Completion Rate</Text>
              <Text style={styles.statValue}>{report.summary.completionRate}%</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Total Focus Hours</Text>
              <Text style={styles.statValue}>{report.summary.totalFocusHours}h</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Longest Execution Streak</Text>
              <Text style={styles.statValue}>{report.summary.longestExecutionStreak} days</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Best / Worst Month</Text>
              <Text style={styles.statValue}>
                {report.summary.bestMonth ? report.summary.bestMonth.month : '—'} /{' '}
                {report.summary.worstMonth ? report.summary.worstMonth.month : '—'}
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Peak Weekday & Time</Text>
              <Text style={styles.statValue}>
                {report.summary.mostProductiveWeekday?.weekday ?? '—'} ·{' '}
                {report.summary.mostProductiveTimeOfDay?.bucket.split(' ')[0] ?? '—'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Yearly Goals Outcomes</Text>
          {report.goals.length === 0 ? (
            <Text style={styles.paragraph}>No yearly goals recorded for {report.year}.</Text>
          ) : (
            report.goals.map((g) => (
              <View key={g.id} style={styles.row}>
                <Text style={styles.goalTitle}>{g.title}</Text>
                <Text style={styles.goalMeta}>
                  {g.actualValue}/{g.targetValue} {g.unit ?? ''} ({g.progressPercent}%)
                </Text>
                <Text style={styles.goalOutcome}>{g.outcome}</Text>
              </View>
            ))
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Category Breakdown & Miss Reasons</Text>
          {report.categoryBreakdown.map((c) => (
            <View key={c.category} style={styles.row}>
              <Text style={styles.goalTitle}>{c.category}</Text>
              <Text style={styles.goalMeta}>{c.totalTasks} tasks</Text>
              <Text style={styles.goalOutcome}>{c.completionPercent}% done</Text>
            </View>
          ))}
          {report.missReasons.length > 0 && (
            <Text style={[styles.paragraph, { marginTop: 6 }]}>
              Top miss reasons:{' '}
              {report.missReasons.map((m) => `${m.reason} (${m.count})`).join(', ')}
            </Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Annual Reflections</Text>
          <Text style={styles.paragraph}>
            Biggest wins: {report.annualReflection.biggestWins || '—'}
          </Text>
          <Text style={styles.paragraph}>
            Hardest lessons: {report.annualReflection.hardestLessons || '—'}
          </Text>
          <Text style={styles.paragraph}>
            Theme for {report.year + 1}: {report.annualReflection.nextYearTheme || '—'}
          </Text>
        </View>
      </Page>
    </Document>
  );
}
