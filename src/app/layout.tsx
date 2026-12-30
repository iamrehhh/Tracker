import type { Metadata } from 'next';
import { Fraunces, Geist, Geist_Mono } from 'next/font/google';
import { Providers } from '@/components/providers';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['SOFT', 'WONK'],
});

export const metadata: Metadata = {
  title: {
    default: 'Go Tracky — Personal Goal Tracker, Planner & Journal',
    template: '%s · Go Tracky',
  },
  applicationName: 'Go Tracky',
  description:
    'Connect your Life Vision, Yearly Resolutions, Milestones, and Daily Tasks with accurate auto-calculated progress.',
  appleWebApp: {
    capable: true,
    title: 'Go Tracky',
    statusBarStyle: 'default',
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-dvh bg-background text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
