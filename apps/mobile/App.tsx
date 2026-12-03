import { useEffect, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { StatusBar } from "expo-status-bar";

const API_URL = process.env.EXPO_PUBLIC_API_URL || "http://localhost:3001";

type Role = "TEACHER" | "STUDENT";
type User = { id: string; name: string; role: Role; email: string };
type ClassRoom = {
  id: string;
  name: string;
  subject: string;
  joinCode: string;
  documents?: DocumentInfo[];
  teacher?: { name: string };
};
type DocumentInfo = { id: string; filename: string; pageCount: number; status: string };
type QuizQuestion = { question: string; options: string[]; sourcePages: number[] };
type StudentActivity =
  | {
      id: string;
      type: "QUIZ";
      content: { quiz: QuizQuestion[] };
      completed: boolean;
      score: number | null;
      lesson: { date: string; startPage: number; endPage: number; class: { name: string } };
    }
  | {
      id: string;
      type: "FLASHCARDS";
      content: { flashcards: Array<{ front: string; back: string; sourcePages: number[] }> };
      completed: boolean;
      score: number | null;
      lesson: { date: string; startPage: number; endPage: number; class: { name: string } };
    }
  | {
      id: string;
      type: "FACTS";
      content: { facts: Array<{ fact: string; sourcePages: number[] }> };
      completed: boolean;
      score: number | null;
      lesson: { date: string; startPage: number; endPage: number; class: { name: string } };
    };
type GeneratedActivity = { id: string; type: string; status: string; content: unknown };
type StudentProgress = {
  totalPoints: number;
  completedActivities: number;
  currentStreak: number;
  longestStreak: number;
  history: Array<{ activityId: string; type: string; className: string; score: number; date: string }>;
};

async function request<T>(
  path: string,
  token?: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof result.error === "string" ? result.error : `Request failed (${response.status}).`);
  }
  return result as T;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string>();
  const [registering, setRegistering] = useState(false);
  const [role, setRole] = useState<Role>("TEACHER");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [activities, setActivities] = useState<StudentActivity[]>([]);
  const [progress, setProgress] = useState<StudentProgress>();
  const [activeClassId, setActiveClassId] = useState<string>();
  const [className, setClassName] = useState("");
  const [subject, setSubject] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [startPage, setStartPage] = useState("1");
  const [endPage, setEndPage] = useState("1");
  const [lessonId, setLessonId] = useState<string>();
  const [drafts, setDrafts] = useState<GeneratedActivity[]>([]);
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const activeClass = classes.find((item) => item.id === activeClassId) ?? classes[0];
  const documents = activeClass?.documents ?? [];

  async function loadDashboard(currentToken: string, currentRole: Role) {
    const classList = await request<ClassRoom[]>("/classes", currentToken);
    setClasses(classList);
    if (currentRole === "STUDENT") {
      const [studentActivities, studentProgress] = await Promise.all([
        request<StudentActivity[]>("/student/activities", currentToken),
        request<StudentProgress>("/student/progress", currentToken),
      ]);
      setActivities(studentActivities);
      setProgress(studentProgress);
    }
  }

  useEffect(() => {
    if (!token || !user) return;
    let active = true;
    void loadDashboard(token, user.role).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not load your dashboard.");
    });
    return () => {
      active = false;
    };
  }, [token, user]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function authenticate() {
    const path = registering ? "/auth/register" : "/auth/login";
    const body = registering ? { name, email, password, role } : { email, password };
    const result = await request<{ token: string; user: User }>(path, undefined, {
      method: "POST",
      body: JSON.stringify(body),
    });
    setUser(result.user);
    setToken(result.token);
    setMessage("");
  }

  async function createClass() {
    const created = await request<ClassRoom>("/classes", token, {
      method: "POST",
      body: JSON.stringify({ name: className, subject }),
    });
    setClassName("");
    setSubject("");
    setActiveClassId(created.id);
    await loadDashboard(token!, "TEACHER");
  }

  async function uploadPdf() {
    if (!activeClass) throw new Error("Create or select a class first.");
    const picked = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;
    const file = picked.assets[0];
    const body = new FormData();
    body.append("file", {
      uri: file.uri,
      name: file.name,
      type: file.mimeType || "application/pdf",
    } as unknown as Blob);
    await request(`/classes/${activeClass.id}/documents`, token, { method: "POST", body });
    await loadDashboard(token!, "TEACHER");
    setMessage("PDF uploaded and indexed.");
  }

  async function generateLesson() {
    if (!activeClass || !documentId) throw new Error("Select a class and an uploaded document.");
    const start = Number(startPage);
    const end = Number(endPage);
    const lesson = await request<{ id: string }>(`/classes/${activeClass.id}/lessons`, token, {
      method: "POST",
      body: JSON.stringify({ documentId, startPage: start, endPage: end }),
    });
    const generated = await request<{ activities: GeneratedActivity[] }>(
      `/lessons/${lesson.id}/generate`,
      token,
      { method: "POST", body: JSON.stringify({}) },
    );
    setLessonId(lesson.id);
    setDrafts(generated.activities);
    setMessage("Activities generated from the selected pages. Review before publishing.");
  }

  async function publish(activityId: string) {
    await request(`/activities/${activityId}/publish`, token, {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (lessonId) {
      const updated = await request<GeneratedActivity[]>(`/lessons/${lessonId}/activities`, token);
      setDrafts(updated);
    }
  }

  async function joinClass() {
    await request("/classes/join", token, {
      method: "POST",
      body: JSON.stringify({ joinCode }),
    });
    setJoinCode("");
    await loadDashboard(token!, "STUDENT");
    setMessage("You joined the class.");
  }

  async function submitActivity(activity: StudentActivity) {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const body =
      activity.type === "QUIZ"
        ? { timezone, answers: answers[activity.id] }
        : { timezone, completed: true };
    const result = await request<{ pointsAwarded: number; bonusPoints: number; correctCount?: number }>(
      `/student/activities/${activity.id}/submit`,
      token,
      { method: "POST", body: JSON.stringify(body) },
    );
    await loadDashboard(token!, "STUDENT");
    const correctness = result.correctCount === undefined ? "" : ` (${result.correctCount}/5 correct)`;
    const bonus = result.bonusPoints ? ` Includes ${result.bonusPoints} lesson-completion bonus points.` : "";
    setMessage(`Activity completed: ${result.pointsAwarded} points${correctness}.${bonus}`);
  }

  function setAnswer(activityId: string, questionIndex: number, selected: number) {
    setAnswers((current) => {
      const updated = [...(current[activityId] ?? Array(5).fill(-1))];
      updated[questionIndex] = selected;
      return { ...current, [activityId]: updated };
    });
  }

  if (!user || !token) {
    return (
      <Screen>
        <Text style={styles.brand}>Daily Learning</Text>
        <Text style={styles.subtitle}>Small daily lessons, built from your class material.</Text>
        <Card>
          <Text style={styles.heading}>{registering ? "Create your account" : "Welcome back"}</Text>
          {registering && (
            <>
              <Field label="Name" value={name} onChangeText={setName} />
              <View style={styles.row}>
                <Action label="Teacher" selected={role === "TEACHER"} onPress={() => setRole("TEACHER")} />
                <Action label="Student" selected={role === "STUDENT"} onPress={() => setRole("STUDENT")} />
              </View>
            </>
          )}
          <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          <Field label="Password (8+ characters)" value={password} onChangeText={setPassword} secureTextEntry />
          <Button label={registering ? "Create account" : "Log in"} onPress={() => run(authenticate)} disabled={busy} />
          <Pressable onPress={() => setRegistering(!registering)}>
            <Text style={styles.link}>
              {registering ? "Already registered? Log in" : "New here? Create an account"}
            </Text>
          </Pressable>
        </Card>
        <Notice message={message} />
        <Busy busy={busy} />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>Daily Learning</Text>
          <Text style={styles.muted}>Hi, {user.name}</Text>
        </View>
        <Pressable onPress={() => { setToken(undefined); setUser(null); }}>
          <Text style={styles.link}>Log out</Text>
        </Pressable>
      </View>

      {user.role === "TEACHER" ? (
        <>
          <Card>
            <Text style={styles.heading}>Your classes</Text>
            {classes.map((room) => (
              <Pressable
                key={room.id}
                style={[styles.classButton, activeClass?.id === room.id && styles.selected]}
                onPress={() => {
                  setActiveClassId(room.id);
                  setDocumentId("");
                  setDrafts([]);
                }}
              >
                <Text style={styles.cardTitle}>{room.name} · {room.subject}</Text>
                <Text style={styles.muted}>Join code: {room.joinCode}</Text>
              </Pressable>
            ))}
            <Field label="Class name" value={className} onChangeText={setClassName} />
            <Field label="Subject" value={subject} onChangeText={setSubject} />
            <Button label="Create class" onPress={() => run(createClass)} disabled={busy} />
          </Card>

          {activeClass && (
            <Card>
              <Text style={styles.heading}>Lesson preparation</Text>
              <Text style={styles.muted}>Selected class: {activeClass.name}</Text>
              {documents.map((document) => (
                <Action
                  key={document.id}
                  label={`${document.filename} (${document.pageCount} pages) · ${document.status}`}
                  selected={documentId === document.id}
                  onPress={() => setDocumentId(document.id)}
                  disabled={document.status !== "READY"}
                />
              ))}
              <Button label="Upload PDF" onPress={() => run(uploadPdf)} disabled={busy} />
              {documentId && (
                <>
                  <View style={styles.row}>
                    <Field label="Start page" value={startPage} onChangeText={setStartPage} keyboardType="number-pad" />
                    <Field label="End page" value={endPage} onChangeText={setEndPage} keyboardType="number-pad" />
                  </View>
                  <Button label="Generate activities" onPress={() => run(generateLesson)} disabled={busy} />
                </>
              )}
            </Card>
          )}

          {drafts.length > 0 && (
            <Card>
              <Text style={styles.heading}>Preview and publish</Text>
              {drafts.map((activity) => (
                <View key={activity.id} style={styles.preview}>
                  <Text style={styles.cardTitle}>{activity.type} · {activity.status}</Text>
                  <Text style={styles.previewText}>{JSON.stringify(activity.content, null, 2)}</Text>
                  {activity.status !== "PUBLISHED" && (
                    <Button label={`Publish ${activity.type.toLowerCase()}`} onPress={() => run(() => publish(activity.id))} disabled={busy} />
                  )}
                </View>
              ))}
            </Card>
          )}
        </>
      ) : (
        <>
          <Card>
            <Text style={styles.heading}>Join a class</Text>
            <Field label="8-character class code" value={joinCode} onChangeText={setJoinCode} autoCapitalize="characters" />
            <Button label="Join class" onPress={() => run(joinClass)} disabled={busy} />
            {classes.map((room) => (
              <Text key={room.id} style={styles.muted}>{room.name} · {room.subject} · {room.teacher?.name}</Text>
            ))}
          </Card>

          <Card>
            <Text style={styles.heading}>Your progress</Text>
            <Text style={styles.stats}>
              {progress?.totalPoints ?? 0} points  ·  {progress?.currentStreak ?? 0} day streak
            </Text>
            <Text style={styles.muted}>Longest streak: {progress?.longestStreak ?? 0} days</Text>
            <Text style={styles.muted}>Completed activities: {progress?.completedActivities ?? 0}</Text>
            {progress?.history.slice(0, 5).map((entry) => (
              <Text key={`${entry.activityId}-${entry.date}`} style={styles.history}>
                {entry.date} · {entry.className} · {entry.type} · {entry.score} pts
              </Text>
            ))}
          </Card>

          {activities.length === 0 && (
            <Card><Text style={styles.muted}>No published activities yet. Ask your teacher to publish a lesson.</Text></Card>
          )}
          {activities.map((activity) => (
            <Card key={activity.id}>
              <Text style={styles.heading}>{activity.type.replace("_", " ")}</Text>
              <Text style={styles.muted}>
                {activity.lesson.class.name} · pages {activity.lesson.startPage}-{activity.lesson.endPage}
              </Text>
              {activity.completed ? (
                <Text style={styles.success}>Completed · {activity.score ?? 0} points</Text>
              ) : (
                <>
                  {activity.type === "QUIZ" && activity.content.quiz.map((question, questionIndex) => (
                    <View key={`${activity.id}-${questionIndex}`} style={styles.question}>
                      <Text style={styles.cardTitle}>{questionIndex + 1}. {question.question}</Text>
                      {question.options.map((option, optionIndex) => (
                        <Action
                          key={optionIndex}
                          label={option}
                          selected={(answers[activity.id] ?? [])[questionIndex] === optionIndex}
                          onPress={() => setAnswer(activity.id, questionIndex, optionIndex)}
                        />
                      ))}
                    </View>
                  ))}
                  {activity.type === "FLASHCARDS" && activity.content.flashcards.map((card, index) => (
                    <View key={`${activity.id}-${index}`} style={styles.question}>
                      <Text style={styles.cardTitle}>{card.front}</Text>
                      <Text style={styles.muted}>{card.back}</Text>
                    </View>
                  ))}
                  {activity.type === "FACTS" && activity.content.facts.map((item, index) => (
                    <Text key={`${activity.id}-${index}`} style={styles.fact}>• {item.fact}</Text>
                  ))}
                  <Button
                    label={activity.type === "QUIZ" ? "Submit quiz" : "Mark complete"}
                    onPress={() => run(() => submitActivity(activity))}
                    disabled={
                      busy ||
                      (activity.type === "QUIZ" &&
                        ((answers[activity.id] ?? []).length !== 5 ||
                          (answers[activity.id] ?? []).some((answer) => answer < 0)))
                    }
                  />
                </>
              )}
            </Card>
          ))}
        </>
      )}
      <Notice message={message} />
      <Busy busy={busy} />
      <StatusBar style="dark" />
    </Screen>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

function Field(props: ComponentProps<typeof TextInput> & { label: string }) {
  const { label, ...inputProps } = props;
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput {...inputProps} style={styles.input} placeholderTextColor="#8793a3" />
    </View>
  );
}

function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.button, disabled && styles.disabled]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

function Action({
  label,
  onPress,
  selected,
  disabled,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.action, selected && styles.selected, disabled && styles.disabled]}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function Notice({ message }: { message: string }) {
  return message ? <Text style={styles.notice}>{message}</Text> : null;
}

function Busy({ busy }: { busy: boolean }) {
  return busy ? <ActivityIndicator style={styles.busy} color="#3759a6" /> : null;
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, backgroundColor: "#f4f7fb", padding: 18, paddingTop: 54, gap: 14 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { color: "#20355c", fontSize: 28, fontWeight: "800" },
  subtitle: { color: "#64748b", fontSize: 15, marginBottom: 8 },
  heading: { color: "#20355c", fontSize: 19, fontWeight: "700", marginBottom: 8 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: "#e7edf5" },
  field: { flex: 1, gap: 5, marginVertical: 3 },
  fieldLabel: { color: "#526174", fontSize: 13, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: "#d8e0eb", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: "#1d2939", backgroundColor: "#fff" },
  row: { flexDirection: "row", gap: 10 },
  button: { backgroundColor: "#3759a6", borderRadius: 10, padding: 13, alignItems: "center", marginTop: 4 },
  buttonText: { color: "#fff", fontWeight: "700" },
  action: { borderWidth: 1, borderColor: "#d8e0eb", borderRadius: 9, padding: 10, marginVertical: 2 },
  selected: { borderColor: "#3759a6", backgroundColor: "#edf2ff" },
  actionText: { color: "#243348" },
  disabled: { opacity: 0.5 },
  classButton: { borderWidth: 1, borderColor: "#d8e0eb", borderRadius: 10, padding: 12, gap: 4 },
  cardTitle: { color: "#243348", fontWeight: "700", marginBottom: 4 },
  muted: { color: "#64748b", fontSize: 13 },
  link: { color: "#3759a6", fontWeight: "700", paddingVertical: 8 },
  preview: { borderTopWidth: 1, borderTopColor: "#e7edf5", paddingTop: 12, gap: 8 },
  previewText: { color: "#526174", fontSize: 12, lineHeight: 18 },
  stats: { color: "#20355c", fontSize: 17, fontWeight: "700" },
  history: { color: "#526174", fontSize: 13, marginTop: 5 },
  question: { borderTopWidth: 1, borderTopColor: "#e7edf5", paddingTop: 12, gap: 5 },
  fact: { color: "#344054", lineHeight: 21, paddingVertical: 4 },
  success: { color: "#18804a", fontWeight: "700" },
  notice: { color: "#9b3a31", backgroundColor: "#fff2f0", borderRadius: 10, padding: 12, lineHeight: 19 },
  busy: { marginVertical: 8 },
});
