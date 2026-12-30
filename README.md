# Go Tracky — Personal Goal Tracker, Planner & Journal

A single connected personal system linking **Life Vision → Yearly Resolutions → Monthly Milestones → Weekly Targets → Daily Tasks**, with all progress derived strictly from recorded logs.

## Tech Stack

- **Framework**: Next.js 16 (App Router) + TypeScript
- **Styling**: Tailwind CSS
- **Database & Auth**: PostgreSQL + Drizzle ORM + Supabase Auth (**Google Sign-In only**)
- **Validation & State**: Zod + TanStack Query
- **Dates & Timezones**: `date-fns` + `@date-fns/tz` (`Asia/Kolkata` default, configurable)
- **Testing**: Vitest + PGlite + Playwright

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and fill in your Supabase project details:
   ```bash
   cp .env.example .env.local
   ```
   In your Supabase dashboard:
   - Enable **Google** under **Authentication → Providers** and add `http://localhost:3000/auth/callback` to **Redirect URLs**.

3. **Run database migrations & RLS policies**:
   ```bash
   npm run db:migrate
   ```
   Then run `drizzle/supabase_rls.sql` in your Supabase SQL Editor to enable Row Level Security (`auth.uid() = user_id`), GIN full-text indexes, and `updated_at` triggers.

4. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Testing & Verification

- Unit & PostgreSQL schema tests (Vitest + PGlite):
  ```bash
  npm test
  ```
- Typecheck & Lint:
  ```bash
  npm run typecheck && npm run lint
  ```
- End-to-end tests (Playwright):
  ```bash
  npm run test:e2e
  ```
