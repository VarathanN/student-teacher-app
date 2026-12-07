const state = {
  user: null,
  token: null,
  classes: [],
  activities: [],
  progress: null,
  activeClassId: null,
  lessonId: null,
  drafts: [],
  answers: {},
};

const authView = document.querySelector("#auth-view");
const dashboardView = document.querySelector("#dashboard-view");
const dashboardContent = document.querySelector("#dashboard-content");
const notice = document.querySelector("#notice");
const authForm = document.querySelector("#auth-form");
let registering = false;
let busy = false;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

async function request(path, init = {}) {
  const headers = new Headers(init.headers);
  if (state.token) headers.set("Authorization", `Bearer ${state.token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof result.error === "string" ? result.error : `Request failed (${response.status}).`);
  }
  return result;
}

function showNotice(message = "", kind = "error") {
  notice.textContent = message;
  notice.className = `notice ${kind}`;
  notice.hidden = !message;
}

function setBusy(value) {
  busy = value;
  document.querySelectorAll("button[type=submit], [data-busy]").forEach((button) => {
    button.disabled = value;
  });
}

async function perform(action) {
  if (busy) return;
  setBusy(true);
  showNotice("Working...", "info");
  try {
    await action();
  } catch (error) {
    showNotice(error instanceof Error ? error.message : "Something went wrong.");
  } finally {
    setBusy(false);
  }
}

function toggleAuthMode() {
  registering = !registering;
  document.querySelector("#register-fields").hidden = !registering;
  document.querySelector("#auth-title").textContent = registering ? "Create your account" : "Welcome back";
  document.querySelector("#auth-description").textContent = registering
    ? "Choose your role and set up your learning space."
    : "Log in to continue to your classroom.";
  document.querySelector("#auth-submit").textContent = registering ? "Create account" : "Log in";
  document.querySelector("#auth-toggle").textContent = registering
    ? "Already registered? Log in"
    : "New here? Create an account";
  authForm.elements.password.autocomplete = registering ? "new-password" : "current-password";
  authForm.elements.name.required = registering;
}

function showDashboard() {
  authView.hidden = true;
  dashboardView.hidden = false;
  document.querySelector("#greeting").textContent = `Hello, ${state.user.name}`;
  document.querySelector("#role-description").textContent = state.user.role === "TEACHER"
    ? "Prepare a lesson and share it with your class."
    : "Pick up where you left off and keep your streak going.";
  renderDashboard();
}

function showAuth() {
  state.user = null;
  state.token = null;
  state.classes = [];
  state.activities = [];
  state.progress = null;
  state.activeClassId = null;
  state.lessonId = null;
  state.drafts = [];
  state.answers = {};
  dashboardView.hidden = true;
  authView.hidden = false;
  authForm.reset();
  showNotice();
}

async function loadDashboard() {
  state.classes = await request("/classes");
  if (state.user.role === "STUDENT") {
    [state.activities, state.progress] = await Promise.all([
      request("/student/activities"),
      request("/student/progress"),
    ]);
  }
  if (!state.activeClassId && state.classes.length) state.activeClassId = state.classes[0].id;
  renderDashboard();
}

function activeClass() {
  return state.classes.find((room) => room.id === state.activeClassId) ?? null;
}

function renderDashboard() {
  if (!state.user) return;
  if (state.user.role === "TEACHER") renderTeacher();
  else renderStudent();
}

function renderTeacher() {
  const room = activeClass();
  const classes = state.classes.map((item) => `
    <button class="class-item ${item.id === state.activeClassId ? "selected" : ""}" type="button"
      data-action="select-class" data-id="${escapeHtml(item.id)}">
      <strong>${escapeHtml(item.name)} · ${escapeHtml(item.subject)}</strong>
      <span>Join code: ${escapeHtml(item.joinCode)}</span>
    </button>
  `).join("");
  const documents = (room?.documents ?? []).map((document) => `
    <option value="${escapeHtml(document.id)}" ${document.status !== "READY" ? "disabled" : ""}>
      ${escapeHtml(document.filename)} · ${escapeHtml(document.pageCount)} pages · ${escapeHtml(document.status)}
    </option>
  `).join("");
  const drafts = state.drafts.map((activity) => `
    <article class="draft">
      <div class="draft-top">
        <h3>${escapeHtml(activity.type)}</h3>
        <span class="pill">${escapeHtml(activity.status)}</span>
      </div>
      <pre>${escapeHtml(JSON.stringify(activity.content, null, 2))}</pre>
      ${activity.status === "PUBLISHED" ? "" : `
        <button class="button secondary" type="button" data-action="publish" data-id="${escapeHtml(activity.id)}">
          Publish ${escapeHtml(activity.type.toLowerCase())}
        </button>
      `}
    </article>
  `).join("");

  dashboardContent.innerHTML = `
    <div class="teacher-layout">
      <section class="card">
        <h2>Your classes</h2>
        <p class="muted">Choose a class or create a new one.</p>
        ${state.classes.length ? `<div class="class-list">${classes}</div>` : `<div class="empty">No classes yet. Create one to get started.</div>`}
        <div class="separator"></div>
        <form id="create-class-form" class="stack">
          <label>Class name<input name="name" maxlength="100" placeholder="e.g. Room 12" required /></label>
          <label>Subject<input name="subject" maxlength="100" placeholder="e.g. Science" required /></label>
          <button class="button primary" type="submit">Create class</button>
        </form>
      </section>

      <div class="column">
        ${room ? `
          <section class="card">
            <h2>Prepare a lesson</h2>
            <p class="muted">Selected class: <strong>${escapeHtml(room.name)}</strong></p>
            <form id="upload-form" class="stack">
              <label>Upload a text-based PDF
                <input name="file" type="file" accept="application/pdf,.pdf" required />
              </label>
              <button class="button secondary" type="submit">Upload and index PDF</button>
            </form>
            <div class="separator"></div>
            ${(room.documents ?? []).length ? `
              <form id="generate-form" class="stack">
                <label class="document-select">Choose a processed document
                  <select name="documentId" required>
                    <option value="">Select a PDF</option>${documents}
                  </select>
                </label>
                <div class="form-grid">
                  <label>Start page<input name="startPage" type="number" min="1" value="1" required /></label>
                  <label>End page<input name="endPage" type="number" min="1" value="2" required /></label>
                </div>
                <button class="button primary" type="submit">Generate activities</button>
              </form>
            ` : `<div class="empty">Upload a PDF first. Scanned PDFs need OCR before they can be used.</div>`}
          </section>
        ` : `
          <section class="card">
            <h2>Start with a class</h2>
            <p class="muted">Create a class to upload lesson material and generate activities.</p>
            <div class="empty">Your class materials and lesson activities will appear here.</div>
          </section>
        `}
        ${state.drafts.length ? `
          <section class="card">
            <h2>Review and publish</h2>
            <p class="muted">Check the generated activities before sharing them with students.</p>
            ${drafts}
          </section>
        ` : ""}
      </div>
    </div>
    <p class="footer-note">Your PDFs stay on this server and are used to prepare lesson activities.</p>
  `;
}

function renderStudent() {
  const progress = state.progress ?? {};
  const classes = state.classes.map((room) => `
    <div class="class-item">
      <strong>${escapeHtml(room.name)} · ${escapeHtml(room.subject)}</strong>
      <span>Teacher: ${escapeHtml(room.teacher?.name ?? "Your teacher")}</span>
    </div>
  `).join("");
  const activities = state.activities.map((activity) => renderActivity(activity)).join("");
  dashboardContent.innerHTML = `
    <section class="student-stats">
      <div class="stat"><strong>${escapeHtml(progress.totalPoints ?? 0)}</strong><span>points</span></div>
      <div class="stat"><strong>${escapeHtml(progress.currentStreak ?? 0)}</strong><span>day streak</span></div>
      <div class="stat"><strong>${escapeHtml(progress.completedActivities ?? 0)}</strong><span>completed</span></div>
    </section>
    <div class="teacher-layout">
      <section class="card">
        <h2>Join a class</h2>
        <p class="muted">Enter the 8-character code from your teacher.</p>
        <form id="join-class-form" class="stack">
          <label>Class code<input name="joinCode" maxlength="8" minlength="8" autocomplete="off" required /></label>
          <button class="button primary" type="submit">Join class</button>
        </form>
        <div class="separator"></div>
        <h2>Your classes</h2>
        ${classes || `<div class="empty">Classes you join will show up here.</div>`}
        <p class="muted">Longest streak: ${escapeHtml(progress.longestStreak ?? 0)} days</p>
      </section>
      <section class="card">
        <h2>Your activities</h2>
        <p class="muted">Complete a little learning each day to build your streak.</p>
        ${activities || `<div class="empty">No activities yet. Join a class or ask your teacher to publish a lesson.</div>`}
      </section>
    </div>
  `;
}

function renderActivity(activity) {
  const title = activity.type.replace("_", " ");
  const lesson = activity.lesson;
  const meta = `${lesson.class.name} · pages ${lesson.startPage}-${lesson.endPage}`;
  if (activity.completed) {
    return `<article class="draft activity">
      <div class="draft-top"><h3>${escapeHtml(title)}</h3><span class="pill">Completed · ${escapeHtml(activity.score ?? 0)} pts</span></div>
      <p class="activity-meta">${escapeHtml(meta)}</p>
    </article>`;
  }

  let content = "";
  if (activity.type === "QUIZ") {
    content = activity.content.quiz.map((question, questionIndex) => `
      <div class="question">
        <p>${questionIndex + 1}. ${escapeHtml(question.question)}</p>
        ${question.options.map((option, optionIndex) => `
          <label class="option">
            <input type="radio" name="answer-${escapeHtml(activity.id)}-${questionIndex}"
              data-answer="${escapeHtml(activity.id)}" data-question="${questionIndex}" value="${optionIndex}"
              ${state.answers[activity.id]?.[questionIndex] === optionIndex ? "checked" : ""} />
            ${escapeHtml(option)}
          </label>
        `).join("")}
      </div>
    `).join("");
  } else if (activity.type === "FLASHCARDS") {
    content = activity.content.flashcards.map((card) => `
      <div class="content-line"><strong>${escapeHtml(card.front)}</strong><p>${escapeHtml(card.back)}</p></div>
    `).join("");
  } else {
    content = activity.content.facts.map((item) => `
      <div class="content-line"><p>${escapeHtml(item.fact)}</p></div>
    `).join("");
  }

  return `<article class="draft activity">
    <div class="draft-top"><h3>${escapeHtml(title)}</h3><span class="pill">Ready</span></div>
    <p class="activity-meta">${escapeHtml(meta)}</p>
    ${content}
    <button class="button primary" type="button" data-action="submit-activity" data-id="${escapeHtml(activity.id)}">
      ${activity.type === "QUIZ" ? "Submit quiz" : "Mark complete"}
    </button>
  </article>`;
}

authForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = new FormData(authForm);
  void perform(async () => {
    const path = registering ? "/auth/register" : "/auth/login";
    const body = registering
      ? { name: form.get("name"), role: form.get("role"), email: form.get("email"), password: form.get("password") }
      : { email: form.get("email"), password: form.get("password") };
    const result = await request(path, { method: "POST", body: JSON.stringify(body) });
    state.user = result.user;
    state.token = result.token;
    await loadDashboard();
    showDashboard();
    showNotice();
  });
});

document.querySelector("#auth-toggle").addEventListener("click", toggleAuthMode);
document.querySelector("#logout").addEventListener("click", showAuth);

dashboardContent.addEventListener("change", (event) => {
  const input = event.target.closest("[data-answer]");
  if (!input) return;
  const answers = [...(state.answers[input.dataset.answer] ?? Array(5).fill(-1))];
  answers[Number(input.dataset.question)] = Number(input.value);
  state.answers[input.dataset.answer] = answers;
});

dashboardContent.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const fields = new FormData(form);

  if (form.id === "create-class-form") {
    void perform(async () => {
      const created = await request("/classes", {
        method: "POST",
        body: JSON.stringify({ name: fields.get("name"), subject: fields.get("subject") }),
      });
      state.activeClassId = created.id;
      state.drafts = [];
      state.lessonId = null;
      await loadDashboard();
      showNotice("Class created. Share the join code with your students.", "success");
    });
  } else if (form.id === "upload-form") {
    void perform(async () => {
      const file = fields.get("file");
      if (!(file instanceof File) || !file.size) throw new Error("Choose a PDF file to upload.");
      const body = new FormData();
      body.append("file", file, file.name);
      await request(`/classes/${encodeURIComponent(state.activeClassId)}/documents`, { method: "POST", body });
      await loadDashboard();
      showNotice("PDF uploaded and indexed. Choose it below to generate a lesson.", "success");
    });
  } else if (form.id === "generate-form") {
    void perform(async () => {
      const documentId = fields.get("documentId");
      const startPage = Number(fields.get("startPage"));
      const endPage = Number(fields.get("endPage"));
      if (!documentId) throw new Error("Choose a processed PDF first.");
      if (!Number.isInteger(startPage) || !Number.isInteger(endPage) || startPage < 1 || endPage < startPage) {
        throw new Error("Enter a valid page range.");
      }
      const lesson = await request(`/classes/${encodeURIComponent(state.activeClassId)}/lessons`, {
        method: "POST",
        body: JSON.stringify({ documentId, startPage, endPage }),
      });
      const generated = await request(`/lessons/${encodeURIComponent(lesson.id)}/generate`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      state.lessonId = lesson.id;
      state.drafts = generated.activities;
      renderDashboard();
      showNotice("Activities generated from the selected pages. Review before publishing.", "success");
    });
  } else if (form.id === "join-class-form") {
    void perform(async () => {
      await request("/classes/join", {
        method: "POST",
        body: JSON.stringify({ joinCode: String(fields.get("joinCode")).trim().toUpperCase() }),
      });
      await loadDashboard();
      showNotice("You joined the class.", "success");
    });
  }
});

dashboardContent.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button || busy) return;
  const { action, id } = button.dataset;

  if (action === "select-class") {
    state.activeClassId = id;
    state.drafts = [];
    state.lessonId = null;
    renderDashboard();
  } else if (action === "publish") {
    void perform(async () => {
      await request(`/activities/${encodeURIComponent(id)}/publish`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      state.drafts = await request(`/lessons/${encodeURIComponent(state.lessonId)}/activities`);
      renderDashboard();
      showNotice("Activity published to your class.", "success");
    });
  } else if (action === "submit-activity") {
    void perform(async () => {
      const activity = state.activities.find((item) => item.id === id);
      if (!activity) throw new Error("That activity is no longer available. Refresh and try again.");
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      if (activity.type === "QUIZ" && (
        state.answers[id]?.length !== 5 || state.answers[id].some((answer) => answer < 0)
      )) {
        throw new Error("Answer all five questions before submitting the quiz.");
      }
      const body = activity.type === "QUIZ"
        ? { timezone, answers: state.answers[id] }
        : { timezone, completed: true };
      const result = await request(`/student/activities/${encodeURIComponent(id)}/submit`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      await loadDashboard();
      const correct = result.correctCount === undefined ? "" : ` (${result.correctCount}/5 correct)`;
      const bonus = result.bonusPoints ? ` Includes ${result.bonusPoints} lesson-completion bonus points.` : "";
      showNotice(`Activity completed: ${result.pointsAwarded} points${correct}.${bonus}`, "success");
    });
  }
});

async function start() {
  try {
    const response = await fetch("/health");
    if (!response.ok) throw new Error("The API is not ready yet.");
  } catch {
    showNotice("Could not reach the API. Start the server and refresh this page.");
  }
}

void start();
