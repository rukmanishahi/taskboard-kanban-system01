# TaskBoard Kanban System

TaskBoard is a team task-management app. Users can create boards, organize work into columns, assign tasks to board members, and track task updates. The interface uses React and Next.js, with application data stored in Neon Postgres.

## Technology

- Next.js App Router and React
- TypeScript and Tailwind CSS
- Neon Postgres and Drizzle ORM
- `bcryptjs` for password hashing and `jsonwebtoken` for signed sessions

## Architecture

```mermaid
flowchart LR
  Person["User in browser"] --> UI["TaskBoard screens\ncomponents/taskboard/"]
  UI --> Client["API client\nlib/taskboard-client.ts"]
  Client --> Route["Next.js API route\napp/api/[...path]/route.ts"]
  Route --> Access["Authentication and\nboard access checks"]
  Route --> DB["Drizzle database client\nlib/neon-db.ts"]
  DB --> Schema["Table definitions\nlib/taskboard-schema.ts"]
  Schema --> Neon[("Neon Postgres")]
```

A browser action calls the API client. The API route checks the session and the user’s board access, then reads or updates records through Drizzle.

## Project structure

```text
app/
├── api/
│   └── [...path]/route.ts     # Authentication and task-board API
├── globals.css                # Global styles
├── layout.tsx                  # Root layout and page metadata
└── page.tsx                    # Main page entry point

components/
├── taskboard/                  # Task-board screens and dialogs
│   ├── auth-screen.tsx
│   ├── board-screen.tsx
│   ├── bottom-nav.tsx
│   ├── dashboard-screen.tsx
│   ├── members-modal.tsx
│   ├── new-task-modal.tsx
│   ├── planner-screen.tsx
│   ├── task-detail-modal.tsx
│   └── taskboard-app.tsx
└── ui/
    └── button.tsx              # Shared button component

lib/
├── neon-db.ts                  # Neon connection and Drizzle client
├── taskboard-client.ts         # Frontend API helpers
├── taskboard-schema.ts         # Database table definitions
├── database.ts                 # Database helper
└── utils.ts                    # Shared utilities

server/
├── schema.sql                  # SQL schema file
└── seed.sql                    # Example starting data

public/                         # Icons and static images
data/                           # Project scope document
package.json                    # Dependencies and scripts
pnpm-lock.yaml                  # Locked dependency versions
```

## Database tables

The app’s schema defines these tables:

- `taskboard_users`
- `taskboard_boards`
- `taskboard_board_members`
- `taskboard_columns`
- `taskboard_tasks`
- `taskboard_comments`
- `taskboard_activity_log`

## Run locally

1. Install Node.js and pnpm.
2. Install dependencies:

   ```bash
   pnpm install
   ```

3. Add these values to `.env.local`:

   ```env
   DATABASE_URL=your_neon_connection_string
   JWT_SECRET=your_unique_random_secret_at_least_32_characters_long
   ```

4. Make sure the Neon database has the tables defined in `lib/taskboard-schema.ts`.
5. Start the development server:

   ```bash
   pnpm dev
   ```

Keep `.env.local` and database credentials out of GitHub. The app requires a `JWT_SECRET` of at least 32 characters; use a unique random value for each deployment.
