# Daily Learning POC

A small Expo app and Express API for turning a teacher's PDF lesson pages into
AI-generated quizzes, flashcards, and facts. It uses PostgreSQL with pgvector
for page-aware retrieval and OpenAI for embeddings and activity generation.

## Requirements

- Node.js 20.19+ and npm
- Docker Desktop (or a PostgreSQL 16 server with the `vector` extension)
- An OpenAI API key
- Expo Go on a device, or an Android/iOS simulator

## Setup

1. Copy `.env.example` to `.env`. Set a private `JWT_SECRET` of at least 32
   characters and add your `OPENAI_API_KEY`.
2. Install project dependencies:

   ```sh
   npm install
   ```

3. Start PostgreSQL with pgvector and apply the database migration:

   ```sh
   npm run db:up
   npm run db:generate
   npm run db:migrate
   ```

   If Docker was just installed and `docker` is not recognized, restart VS Code
   or open a new terminal so the updated system `PATH` is loaded.

   Optionally set `DEMO_PASSWORD` in `.env` (8+ characters) and run
   `npm run db:seed` to create demo teacher/student accounts and a class.
   The class code is `LEARN123`; both demo accounts use `DEMO_PASSWORD`.

   To create the included, original 16-page sample textbook for testing page
   ranges 10-15, run `npm run sample:pdf` and upload
   `examples/sample-science-textbook.pdf` in the teacher workflow.

4. Start the API and Expo app in separate terminals:

   ```sh
   npm run dev:api
   npm run dev:mobile
   ```

The API listens on port 3001. `EXPO_PUBLIC_API_URL` defaults to
`http://localhost:3001`; when testing Expo Go on a physical device, change it
to the host computer's LAN IP (for example `http://192.168.1.20:3001`).

## POC workflow

1. Register a teacher, create a class, and note the class join code.
2. Upload a text-based PDF. The API extracts text per page, chunks it, stores
   page metadata, and creates 1536-dimensional embeddings.
3. Select the document and page range, create the lesson, and generate
   activities. Page limits are enforced in the vector-search SQL before
   similarity ranking.
4. Review and publish each draft activity.
5. Register a student, join with the class code, complete the published
   activities, and review points and streak history.

Quizzes award 10 points, flashcards award 5, and facts award no base points.
Completing all published activity types for a lesson awards a 5-point bonus.
Each activity can be submitted only once. Streak dates use the timezone sent
with the student's submission.

## Checks

```sh
npm test
npm run build
```

The API health check is available at `GET /health`. PDF processing and
generation require a reachable OpenAI API; the application reports a clear
error if the key is not configured.
