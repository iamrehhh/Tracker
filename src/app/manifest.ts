import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Go Tracky — Personal Goal Tracker, Planner & Journal',
    short_name: 'Go Tracky',
    description:
      'Connect your Life Vision, Yearly Goals, Daily Tasks, Habits, and Journal in one calm workspace.',
    start_url: '/today',
    display: 'standalone',
    background_color: '#f8faf9',
    theme_color: '#0f766e',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
