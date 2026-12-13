# OrderPilot

**Smart Shop Management & Ordering Platform**

OrderPilot helps small retailers manage products, inventory, and customer orders from one place.

## Tech Stack

- Next.js 16
- React 19
- TypeScript
- Supabase
- Tailwind CSS

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create a `.env.local` file in the project root and add your Supabase project URL and publishable key:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

Use the values from your Supabase project settings. Keep `.env.local` out of version control; do not paste credentials into source files or commit them.

### 3. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Available Commands

```bash
npm run dev
npm run lint
npx tsc --noEmit
node --test lib/*.test.ts lib/supabase/*.test.ts
npm run build
```

The test command uses Node.js's built-in test runner and TypeScript support.

## Project Structure

- `app/` — Next.js routes, pages, and server actions
- `components/` — Shared UI components
- `lib/` — Supabase clients, authorization helpers, and domain utilities
- `docs/` — Product and technical documentation
- `supabase/` — Supabase configuration and database migrations
- `tests/` — Integration tests

## Testing

Unit tests use Node.js's built-in test runner. Integration tests require a separate, isolated Supabase test project and dedicated test accounts. Never run integration tests against the production Supabase project.

## Deployment

OrderPilot can be deployed on [Vercel](https://vercel.com/). Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the Vercel project's environment variable settings for each deployment environment. Do not commit environment files or credentials.
