# POC Implementation Plan --- AI-Powered Daily Learning App

## 1. Objective

Build a simple mobile application where teachers upload a class syllabus
or learning material once. They then indicate what was taught each day
by selecting a chapter, topic, or page range.

The backend uses RAG to retrieve relevant syllabus content and an LLM to
generate:

-   Daily quizzes
-   Flashcards
-   Interesting facts related to the lesson

Students complete these activities to earn points and maintain a daily
learning streak.

**The POC should prove one thing:** a teacher can upload learning
material once, mark what was taught, and students can use AI-generated
learning activities based on that material.

Avoid building a full-fledged school management platform.

## 2. User roles and workflows

### Teacher

1.  Register and log in.
2.  Create a class with a name and subject.
3.  Upload syllabus material (PDF).
4.  Backend extracts and chunks the document, creates embeddings, and
    stores them.
5.  Teacher selects the chapter or page range covered that day.
6.  Teacher clicks **Generate Activities**.
7.  AI generates quizzes, flashcards, and fun facts.
8.  Teacher previews and publishes the activities.

### Student

1.  Register and log in.
2.  Join a class using a class code.
3.  View the latest daily learning activities.
4.  Complete quizzes and flashcards.
5.  Earn points for completing activities.
6.  Maintain a daily streak.
7.  View their points and streak history.

For the POC, students only need to complete activities. Do not build
social features, leaderboards, or chat functionality yet.

## 3. RAG architecture

``` mermaid
flowchart TD
    A[Teacher uploads PDF] --> B[PDF Text Extraction]
    B --> C[Text Chunking]
    C --> D[Embedding Generation]
    D --> E[(Vector Database)]

    F[Teacher selects chapter/page range] --> G[Retrieve Relevant Chunks]
    E --> G
    G --> H[LLM Content Generation]
    H --> I[Validate Structured Output]
    I --> J[(Activities Database)]
    J --> K[Student Mobile App]

    K --> L[Student completes activity]
    L --> M[(Progress and Streaks)]
```

### Document ingestion

When a teacher uploads a PDF:

1.  Extract text and page numbers.
2.  Split content into meaningful chunks.
3.  Preserve metadata:
    -   Document ID
    -   Class ID
    -   Subject
    -   Chapter, when available
    -   Page number or page range
4.  Generate embeddings for each chunk.
5.  Store chunks and embeddings in the vector database.

Use page-aware chunking so the teacher can select a page range and the
system can retrieve the corresponding content.

### Daily content generation

When the teacher selects a chapter or page range:

1.  Retrieve relevant chunks using the selected page range and
    class/document filters.
2.  Pass the retrieved content to the LLM.
3.  Ask the LLM to generate structured JSON containing:
    -   5 multiple-choice questions
    -   5 flashcards
    -   2 interesting facts
4.  Validate the JSON against a schema.
5.  Store generated activities in the database.
6.  Make them available to students after teacher approval.

**Important:** Page-range filtering should be a hard metadata filter,
not merely part of the semantic search query. This ensures generated
activities are based on the lesson the teacher selected.

For the POC, do not implement a complex agentic system. This is a
straightforward RAG pipeline.

## 4. Tech stack

Keep the stack simple and use technologies that allow fast
implementation.

  Layer                Technology
  -------------------- --------------------------
  Mobile application   React Native + Expo
  Language             TypeScript
  Backend              Node.js + Express
  Database             PostgreSQL
  Vector search        pgvector
  ORM                  Prisma
  Authentication       JWT
  PDF extraction       PyMuPDF or pdf-parse
  Embeddings           OpenAI embedding API
  LLM                  OpenAI API
  File storage         Local filesystem for POC
  API validation       Zod

**Why PostgreSQL + pgvector?**

You do not need a separate vector database for this POC. PostgreSQL can
store users, classes, activities, progress, chunks, and embeddings.
pgvector handles similarity search.

## 5. Suggested database entities

  -----------------------------------------------------------------------
  Entity                              Important fields
  ----------------------------------- -----------------------------------
  User                                id, name, email, passwordHash, role

  Class                               id, name, subject, teacherId,
                                      joinCode

  ClassStudent                        classId, studentId

  Document                            id, classId, filename, status

  DocumentChunk                       id, documentId, content,
                                      pageNumber, embedding

  Lesson                              id, classId, documentId, startPage,
                                      endPage, date

  Activity                            id, lessonId, type, content

  StudentProgress                     id, studentId, activityId, score,
                                      completedAt

  StudentStreak                       studentId, currentStreak,
                                      longestStreak, lastActivityDate
  -----------------------------------------------------------------------

Use JSONB for activity content so quizzes, flashcards, and facts can
have different structures without requiring separate tables.

## 6. API endpoints

### Authentication

-   `POST /auth/register`
-   `POST /auth/login`

### Classes

-   `POST /classes`
-   `GET /classes`
-   `POST /classes/join`

### Documents

-   `POST /classes/:classId/documents`
-   `GET /classes/:classId/documents`

### Lessons and activities

-   `POST /classes/:classId/lessons` --- teacher selects pages/topics
    taught.
-   `POST /lessons/:lessonId/generate` --- trigger RAG generation.
-   `GET /lessons/:lessonId/activities`
-   `POST /activities/:activityId/publish`

### Student

-   `GET /student/activities`
-   `POST /activities/:activityId/submit`
-   `GET /student/progress`
-   `GET /student/streak`

## 7. Points and streak logic

Keep this deterministic. Do not use an LLM for scoring or streak
calculations.

Example rules:

-   Completing a daily quiz: 10 points.
-   Completing flashcards: 5 points.
-   Completing all daily activities: 5 bonus points.
-   Completing at least one activity on a calendar day maintains the
    streak.
-   A student can earn points only once per activity.

Calculate streaks using the student's local calendar date. Prevent
duplicate submissions from awarding duplicate points.

## 8. POC screens

### Teacher dashboard

-   Classes
-   Uploaded documents
-   Recent lessons

### Lesson creation

-   Select document
-   Select chapter or page range
-   Generate activities

### Student learning screen

-   Daily quiz
-   Flashcards
-   Interesting facts
-   Completion status

### Student progress

-   Points
-   Current streak
-   Completed activities

## 9. Implementation order

1.  **Project setup:** Expo app, Express backend, PostgreSQL, Prisma,
    authentication.
2.  **Class management:** Teacher creates classes; students join using
    class codes.
3.  **Document ingestion:** Upload PDF, extract text, chunk, embed,
    store in pgvector.
4.  **RAG pipeline:** Select page range, retrieve chunks, generate
    structured activities.
5.  **Teacher workflow:** Preview, publish, and view generated
    activities.
6.  **Student workflow:** Fetch activities, complete quizzes and
    flashcards.
7.  **Gamification:** Points, streaks, and progress tracking.
8.  **End-to-end testing:** Run a complete teacher-to-student workflow
    with sample PDFs.

## 10. POC acceptance criteria

The coding agent should consider the POC complete only when this
scenario works:

1.  Teacher creates a class.
2.  Student joins that class.
3.  Teacher uploads a sample textbook PDF.
4.  System extracts, chunks, embeds, and stores its content.
5.  Teacher selects pages 10--15 as the lesson taught today.
6.  System retrieves content from those pages and generates quizzes,
    flashcards, and fun facts.
7.  Teacher previews and publishes the activities.
8.  Student logs in and completes the activities.
9.  Student receives points and their streak updates.
10. A subsequent lesson using different pages generates different
    activities grounded in the corresponding content.

**Critical validation:** Generated questions and answers must be
supported by the retrieved source content. Do not simply ask the LLM to
generate generic questions about the subject.

## 11. Explicitly out of scope

-   AI doubt assistant / conversational tutor
-   Parent login
-   School administration and multi-school management
-   Payments and subscriptions
-   Push notifications
-   Leaderboards and social features
-   Advanced spaced repetition
-   Multiple languages
-   Complex analytics
-   Agentic AI or multi-agent architecture

The POC should be a small modular application, not a microservices
project.

------------------------------------------------------------------------

## Instruction to the coding agent

Prioritize a working end-to-end flow over UI polish or architectural
complexity. Use sample PDFs and seed data to demonstrate the complete
workflow. Do not hardcode generated questions or create special-case
logic to pass the acceptance test. All activities must be generated
dynamically from retrieved document content.
