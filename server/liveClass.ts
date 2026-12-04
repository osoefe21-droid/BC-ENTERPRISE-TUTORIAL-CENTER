import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { AnswerOption, DifficultyLevel } from './seed/types.ts';
import {
  loadDb,
  saveDb,
  type ClassRecord,
  type ClassRecordQuestion,
} from './store.ts';

export interface BoardStroke {
  id: string;
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

export interface ClassNote {
  id: string;
  title: string;
  text: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  senderRole: 'teacher' | 'student' | 'system';
  senderName: string;
  text: string;
  createdAt: string;
}

export interface LiveQuizState {
  quizId: string;
  prompt: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: AnswerOption;
  explanation: string;
  startedAt: number;
  endsAt: number;
  revealed: boolean;
  responses: Record<
    string,
    {
      studentId: string;
      studentName: string;
      answer: AnswerOption;
      isCorrect: boolean;
      answeredAt: number;
    }
  >;
}

interface StudentParticipant {
  studentId: string;
  name: string;
  status: 'active' | 'left';
  handRaised: boolean;
  raisedQuestion: string;
  score: number;
  answeredCount: number;
  joinedAt: string;
  lastSeenAt: string;
  socket: WebSocket | null;
}

interface ActiveLiveRoom {
  classId: string;
  classCode: string;
  topic: string;
  subject: string;
  level: DifficultyLevel;
  startedAt: string;
  teacherSocket: WebSocket | null;
  students: Map<string, StudentParticipant>;
  strokes: BoardStroke[];
  notes: ClassNote[];
  chats: ChatMessage[];
  activeQuiz: LiveQuizState | null;
  quizTimer: NodeJS.Timeout | null;
  askedQuestions: ClassRecordQuestion[];
}

interface SocketMeta {
  role: 'teacher' | 'student' | null;
  classCode: string | null;
  studentId: string | null;
}

const activeRooms = new Map<string, ActiveLiveRoom>();

function generateClassCode(): string {
  for (let i = 0; i < 20; i++) {
    const num = crypto.randomInt(1000, 9999);
    const code = `BC-${num}`;
    if (!activeRooms.has(code)) return code;
  }
  return `BC-${crypto.randomInt(10000, 99999)}`;
}

function sendJson(ws: WebSocket | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function serializeRoster(room: ActiveLiveRoom) {
  return Array.from(room.students.values()).map((s) => ({
    studentId: s.studentId,
    name: s.name,
    status: s.status,
    handRaised: s.handRaised,
    raisedQuestion: s.raisedQuestion,
    score: s.score,
    answeredCount: s.answeredCount,
    joinedAt: s.joinedAt,
  }));
}

function serializeQuizForRole(
  quiz: LiveQuizState | null,
  role: 'teacher' | 'student',
  studentId: string | null
) {
  if (!quiz) return null;
  const studentResponse = studentId ? quiz.responses[studentId] ?? null : null;
  const tally = { A: 0, B: 0, C: 0, D: 0 };
  for (const r of Object.values(quiz.responses)) {
    tally[r.answer]++;
  }
  const canSeeCorrect = role === 'teacher' || quiz.revealed;
  return {
    quizId: quiz.quizId,
    prompt: quiz.prompt,
    optionA: quiz.optionA,
    optionB: quiz.optionB,
    optionC: quiz.optionC,
    optionD: quiz.optionD,
    startedAt: quiz.startedAt,
    endsAt: quiz.endsAt,
    revealed: quiz.revealed,
    correctAnswer: canSeeCorrect ? quiz.correctAnswer : undefined,
    explanation: canSeeCorrect ? quiz.explanation : undefined,
    tally: role === 'teacher' || quiz.revealed ? tally : undefined,
    responses:
      role === 'teacher'
        ? Object.values(quiz.responses)
        : undefined,
    myAnswer: studentResponse?.answer ?? null,
    myIsCorrect: quiz.revealed && studentResponse ? studentResponse.isCorrect : null,
  };
}

function serializeRoomState(
  room: ActiveLiveRoom,
  role: 'teacher' | 'student',
  studentId: string | null
) {
  const me = studentId ? room.students.get(studentId) : null;
  return {
    classId: room.classId,
    classCode: room.classCode,
    topic: room.topic,
    subject: room.subject,
    level: room.level,
    startedAt: room.startedAt,
    roster: serializeRoster(room),
    strokes: room.strokes,
    notes: room.notes,
    chats: room.chats.slice(-60),
    activeQuiz: serializeQuizForRole(room.activeQuiz, role, studentId),
    myScore: me?.score ?? 0,
    myAnsweredCount: me?.answeredCount ?? 0,
  };
}

function broadcastRoom(
  room: ActiveLiveRoom,
  buildPayload: (role: 'teacher' | 'student', studentId: string | null) => unknown
): void {
  if (room.teacherSocket) {
    sendJson(room.teacherSocket, buildPayload('teacher', null));
  }
  for (const student of room.students.values()) {
    if (student.socket) {
      sendJson(student.socket, buildPayload('student', student.studentId));
    }
  }
}

function pushChat(room: ActiveLiveRoom, msg: ChatMessage): void {
  room.chats.push(msg);
  if (room.chats.length > 100) {
    room.chats.shift();
  }
  broadcastRoom(room, () => ({ type: 'chat:message', message: msg }));
}

function revealActiveQuiz(room: ActiveLiveRoom): void {
  const quiz = room.activeQuiz;
  if (!quiz || quiz.revealed) return;
  if (room.quizTimer) {
    clearTimeout(room.quizTimer);
    room.quizTimer = null;
  }
  quiz.revealed = true;

  let correctCount = 0;
  const responsesList = Object.values(quiz.responses);
  for (const resp of responsesList) {
    const student = room.students.get(resp.studentId);
    if (student) {
      student.answeredCount += 1;
      if (resp.isCorrect) {
        student.score += 1;
        correctCount += 1;
      }
    }
  }

  room.askedQuestions.push({
    id: quiz.quizId,
    prompt: quiz.prompt,
    optionA: quiz.optionA,
    optionB: quiz.optionB,
    optionC: quiz.optionC,
    optionD: quiz.optionD,
    correctAnswer: quiz.correctAnswer,
    explanation: quiz.explanation,
    totalAnswers: responsesList.length,
    correctCount,
  });

  broadcastRoom(room, (role, sid) => ({
    type: 'quiz:revealed',
    quiz: serializeQuizForRole(quiz, role, sid),
    roster: serializeRoster(room),
    myScore: sid ? room.students.get(sid)?.score ?? 0 : undefined,
  }));
}

export function getActiveClassSummary(classCode: string) {
  const room = activeRooms.get(classCode.trim().toUpperCase());
  if (!room) return null;
  return {
    classId: room.classId,
    classCode: room.classCode,
    topic: room.topic,
    subject: room.subject,
    level: room.level,
    startedAt: room.startedAt,
    studentCount: Array.from(room.students.values()).filter((s) => s.status === 'active').length,
  };
}

export function listActiveClassesForTeacher() {
  return Array.from(activeRooms.values()).map((room) => ({
    classId: room.classId,
    classCode: room.classCode,
    topic: room.topic,
    subject: room.subject,
    level: room.level,
    startedAt: room.startedAt,
    studentCount: Array.from(room.students.values()).filter((s) => s.status === 'active').length,
  }));
}

export function pushNoteToActiveClass(
  classCode: string,
  title: string,
  text: string
): boolean {
  const room = activeRooms.get(classCode.trim().toUpperCase());
  if (!room) return false;
  const note: ClassNote = {
    id: `note-${crypto.randomUUID()}`,
    title: title.trim().slice(0, 140),
    text: text.trim().slice(0, 2000),
    createdAt: new Date().toISOString(),
  };
  room.notes.push(note);
  broadcastRoom(room, () => ({ type: 'note:added', note }));
  return true;
}

export function setupLiveClassWebSocket(
  httpServer: HttpServer,
  verifyAdminToken: (token: string | undefined) => { username: string } | null
): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/class' });
  const metaMap = new WeakMap<WebSocket, SocketMeta>();

  wss.on('connection', (ws) => {
    metaMap.set(ws, { role: null, classCode: null, studentId: null });

    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'error', error: 'Invalid message format.' });
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      const meta = metaMap.get(ws) ?? { role: null, classCode: null, studentId: null };

      // 1. Teacher creates a live class
      if (type === 'teacher:create_class') {
        const token = typeof msg.token === 'string' ? msg.token : undefined;
        if (!verifyAdminToken(token)) {
          sendJson(ws, { type: 'error', error: 'Unauthorized teacher token. Please log in again.' });
          return;
        }
        const topic = typeof msg.topic === 'string' ? msg.topic.trim().slice(0, 140) : '';
        const subject = typeof msg.subject === 'string' ? msg.subject.trim().slice(0, 80) : '';
        const level = (typeof msg.level === 'string' ? msg.level : 'Amateur') as DifficultyLevel;
        if (!topic || !subject) {
          sendJson(ws, { type: 'error', error: 'Topic and Subject are required to start class.' });
          return;
        }

        const classCode = generateClassCode();
        const room: ActiveLiveRoom = {
          classId: `cls-${crypto.randomUUID()}`,
          classCode,
          topic,
          subject,
          level,
          startedAt: new Date().toISOString(),
          teacherSocket: ws,
          students: new Map(),
          strokes: [],
          notes: [],
          chats: [
            {
              id: `sys-${crypto.randomUUID()}`,
              senderRole: 'system',
              senderName: 'System',
              text: `Live class started for ${subject} (${level} Level) — Code: ${classCode}`,
              createdAt: new Date().toISOString(),
            },
          ],
          activeQuiz: null,
          quizTimer: null,
          askedQuestions: [],
        };
        activeRooms.set(classCode, room);
        meta.role = 'teacher';
        meta.classCode = classCode;
        meta.studentId = null;
        metaMap.set(ws, meta);

        sendJson(ws, {
          type: 'room:state',
          role: 'teacher',
          room: serializeRoomState(room, 'teacher', null),
        });
        return;
      }

      // 2. Teacher resumes an active class
      if (type === 'teacher:resume_class') {
        const token = typeof msg.token === 'string' ? msg.token : undefined;
        if (!verifyAdminToken(token)) {
          sendJson(ws, { type: 'error', error: 'Unauthorized teacher token.' });
          return;
        }
        const classCode =
          typeof msg.classCode === 'string' ? msg.classCode.trim().toUpperCase() : '';
        const room = activeRooms.get(classCode);
        if (!room) {
          sendJson(ws, { type: 'error', error: 'Class session not found or already ended.' });
          return;
        }
        room.teacherSocket = ws;
        meta.role = 'teacher';
        meta.classCode = classCode;
        meta.studentId = null;
        metaMap.set(ws, meta);

        sendJson(ws, {
          type: 'room:state',
          role: 'teacher',
          room: serializeRoomState(room, 'teacher', null),
        });
        return;
      }

      // 3. Student joins live class (Name + Class Code, no password)
      if (type === 'student:join') {
        const name = typeof msg.name === 'string' ? msg.name.trim().slice(0, 80) : '';
        const classCode =
          typeof msg.classCode === 'string' ? msg.classCode.trim().toUpperCase() : '';
        if (name.length < 2) {
          sendJson(ws, { type: 'error', error: 'Please enter your full name.' });
          return;
        }
        const room = activeRooms.get(classCode);
        if (!room) {
          sendJson(ws, {
            type: 'error',
            error: `No active class found with code ${classCode || '(empty)'}. Check the code with your teacher.`,
          });
          return;
        }

        const normalizedKey = name.toLowerCase();
        let participant = Array.from(room.students.values()).find(
          (s) => s.name.toLowerCase() === normalizedKey
        );

        const nowIso = new Date().toISOString();
        if (participant) {
          participant.status = 'active';
          participant.socket = ws;
          participant.lastSeenAt = nowIso;
        } else {
          participant = {
            studentId: `stu-${crypto.randomUUID()}`,
            name,
            status: 'active',
            handRaised: false,
            raisedQuestion: '',
            score: 0,
            answeredCount: 0,
            joinedAt: nowIso,
            lastSeenAt: nowIso,
            socket: ws,
          };
          room.students.set(participant.studentId, participant);
        }

        meta.role = 'student';
        meta.classCode = classCode;
        meta.studentId = participant.studentId;
        metaMap.set(ws, meta);

        sendJson(ws, {
          type: 'room:state',
          role: 'student',
          studentId: participant.studentId,
          room: serializeRoomState(room, 'student', participant.studentId),
        });

        broadcastRoom(room, () => ({
          type: 'room:roster',
          roster: serializeRoster(room),
        }));
        pushChat(room, {
          id: `sys-${crypto.randomUUID()}`,
          senderRole: 'system',
          senderName: 'System',
          text: `${participant.name} joined the live class.`,
          createdAt: nowIso,
        });
        return;
      }

      // Remaining actions require joining a room
      const room = meta.classCode ? activeRooms.get(meta.classCode) : undefined;
      if (!room) {
        sendJson(ws, { type: 'error', error: 'Not connected to an active live class.' });
        return;
      }

      // Teacher-only mutations
      if (meta.role === 'teacher') {
        if (type === 'board:stroke') {
          const stroke = msg.stroke as BoardStroke | undefined;
          if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
          const cleanStroke: BoardStroke = {
            id: typeof stroke.id === 'string' ? stroke.id : crypto.randomUUID(),
            color: typeof stroke.color === 'string' ? stroke.color.slice(0, 20) : '#065f46',
            width: typeof stroke.width === 'number' ? Math.min(24, Math.max(1, stroke.width)) : 3,
            points: stroke.points.slice(0, 500).map((p) => ({
              x: Number(p.x) || 0,
              y: Number(p.y) || 0,
            })),
          };
          room.strokes.push(cleanStroke);
          if (room.strokes.length > 400) {
            room.strokes.shift();
          }
          broadcastRoom(room, () => ({ type: 'board:stroke', stroke: cleanStroke }));
          return;
        }

        if (type === 'board:clear') {
          room.strokes = [];
          broadcastRoom(room, () => ({ type: 'board:clear' }));
          return;
        }

        if (type === 'note:add') {
          const title = typeof msg.title === 'string' ? msg.title.trim().slice(0, 140) : 'Class Note';
          const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 2000) : '';
          if (!text) return;
          const note: ClassNote = {
            id: `note-${crypto.randomUUID()}`,
            title: title || 'Class Note',
            text,
            createdAt: new Date().toISOString(),
          };
          room.notes.push(note);
          broadcastRoom(room, () => ({ type: 'note:added', note }));
          return;
        }

        if (type === 'quiz:start') {
          const prompt = typeof msg.prompt === 'string' ? msg.prompt.trim().slice(0, 1500) : '';
          const optionA = typeof msg.optionA === 'string' ? msg.optionA.trim().slice(0, 400) : '';
          const optionB = typeof msg.optionB === 'string' ? msg.optionB.trim().slice(0, 400) : '';
          const optionC = typeof msg.optionC === 'string' ? msg.optionC.trim().slice(0, 400) : '';
          const optionD = typeof msg.optionD === 'string' ? msg.optionD.trim().slice(0, 400) : '';
          const correctAnswer = msg.correctAnswer;
          const explanation =
            typeof msg.explanation === 'string' ? msg.explanation.trim().slice(0, 1500) : '';
          if (
            !prompt ||
            !optionA ||
            !optionB ||
            !optionC ||
            !optionD ||
            (correctAnswer !== 'A' &&
              correctAnswer !== 'B' &&
              correctAnswer !== 'C' &&
              correctAnswer !== 'D')
          ) {
            sendJson(ws, {
              type: 'error',
              error: 'Live question needs prompt, options A-D, and a correct answer.',
            });
            return;
          }

          if (room.activeQuiz && !room.activeQuiz.revealed) {
            revealActiveQuiz(room);
          }

          const now = Date.now();
          const quiz: LiveQuizState = {
            quizId: `lq-${crypto.randomUUID()}`,
            prompt,
            optionA,
            optionB,
            optionC,
            optionD,
            correctAnswer,
            explanation: explanation || `The correct option is ${correctAnswer}.`,
            startedAt: now,
            endsAt: now + 30_000,
            revealed: false,
            responses: {},
          };
          room.activeQuiz = quiz;
          room.quizTimer = setTimeout(() => {
            revealActiveQuiz(room);
          }, 30_000);

          broadcastRoom(room, (role, sid) => ({
            type: 'quiz:started',
            quiz: serializeQuizForRole(quiz, role, sid),
          }));
          return;
        }

        if (type === 'quiz:reveal_now') {
          revealActiveQuiz(room);
          return;
        }

        if (type === 'hand:acknowledge') {
          const targetId = typeof msg.studentId === 'string' ? msg.studentId : '';
          const target = room.students.get(targetId);
          if (target) {
            target.handRaised = false;
            target.raisedQuestion = '';
            broadcastRoom(room, () => ({
              type: 'room:roster',
              roster: serializeRoster(room),
            }));
          }
          return;
        }

        if (type === 'chat:send') {
          const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 600) : '';
          if (!text) return;
          pushChat(room, {
            id: `chat-${crypto.randomUUID()}`,
            senderRole: 'teacher',
            senderName: 'Teacher (BC Enterprise)',
            text,
            createdAt: new Date().toISOString(),
          });
          return;
        }

        if (type === 'class:end') {
          if (room.activeQuiz && !room.activeQuiz.revealed) {
            revealActiveQuiz(room);
          }
          if (room.quizTimer) {
            clearTimeout(room.quizTimer);
            room.quizTimer = null;
          }

          const record: ClassRecord = {
            classId: room.classId,
            classCode: room.classCode,
            topic: room.topic,
            subject: room.subject,
            level: room.level,
            startedAt: room.startedAt,
            endedAt: new Date().toISOString(),
            attendees: Array.from(room.students.values()).map((s) => ({
              name: s.name,
              score: s.score,
              answeredCount: s.answeredCount,
              status: s.status,
            })),
            questionsAsked: room.askedQuestions,
            notesCount: room.notes.length,
          };

          const db = loadDb();
          db.classRecords.unshift(record);
          await saveDb(db);

          broadcastRoom(room, () => ({
            type: 'class:ended',
            record,
          }));

          activeRooms.delete(room.classCode);
          return;
        }
      }

      // Student actions
      if (meta.role === 'student' && meta.studentId) {
        const student = room.students.get(meta.studentId);
        if (!student) return;

        if (type === 'quiz:answer') {
          const quiz = room.activeQuiz;
          const answer = msg.answer;
          if (
            !quiz ||
            quiz.revealed ||
            Date.now() > quiz.endsAt ||
            (answer !== 'A' && answer !== 'B' && answer !== 'C' && answer !== 'D')
          ) {
            return;
          }
          if (quiz.responses[student.studentId]) {
            return; // Locked once answered
          }
          const isCorrect = answer === quiz.correctAnswer;
          quiz.responses[student.studentId] = {
            studentId: student.studentId,
            studentName: student.name,
            answer,
            isCorrect,
            answeredAt: Date.now(),
          };

          sendJson(ws, {
            type: 'quiz:ack',
            quiz: serializeQuizForRole(quiz, 'student', student.studentId),
          });
          if (room.teacherSocket) {
            sendJson(room.teacherSocket, {
              type: 'quiz:tally',
              quiz: serializeQuizForRole(quiz, 'teacher', null),
            });
          }
          return;
        }

        if (type === 'hand:raise') {
          const questionText =
            typeof msg.questionText === 'string' ? msg.questionText.trim().slice(0, 300) : '';
          student.handRaised = true;
          student.raisedQuestion = questionText;
          broadcastRoom(room, () => ({
            type: 'room:roster',
            roster: serializeRoster(room),
          }));
          if (questionText) {
            pushChat(room, {
              id: `hand-${crypto.randomUUID()}`,
              senderRole: 'student',
              senderName: `${student.name} (Raised Hand)`,
              text: questionText,
              createdAt: new Date().toISOString(),
            });
          }
          return;
        }

        if (type === 'hand:lower') {
          student.handRaised = false;
          student.raisedQuestion = '';
          broadcastRoom(room, () => ({
            type: 'room:roster',
            roster: serializeRoster(room),
          }));
          return;
        }

        if (type === 'chat:send') {
          const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 600) : '';
          if (!text) return;
          pushChat(room, {
            id: `chat-${crypto.randomUUID()}`,
            senderRole: 'student',
            senderName: student.name,
            text,
            createdAt: new Date().toISOString(),
          });
        }
      }
    });

    ws.on('close', () => {
      const meta = metaMap.get(ws);
      if (!meta || !meta.classCode) return;
      const room = activeRooms.get(meta.classCode);
      if (!room) return;

      if (meta.role === 'teacher' && room.teacherSocket === ws) {
        room.teacherSocket = null;
        return;
      }

      if (meta.role === 'student' && meta.studentId) {
        const student = room.students.get(meta.studentId);
        if (student && student.socket === ws) {
          student.status = 'left';
          student.handRaised = false;
          student.socket = null;
          student.lastSeenAt = new Date().toISOString();
          broadcastRoom(room, () => ({
            type: 'room:roster',
            roster: serializeRoster(room),
          }));
          pushChat(room, {
            id: `sys-${crypto.randomUUID()}`,
            senderRole: 'system',
            senderName: 'System',
            text: `${student.name} left the class (Student left).`,
            createdAt: new Date().toISOString(),
          });
        }
      }
    });
  });

  return wss;
}
