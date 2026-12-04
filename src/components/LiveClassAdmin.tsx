import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import {
  Video,
  Copy,
  Check,
  Eraser,
  Send,
  Users,
  Hand,
  Clock,
  StopCircle,
  BookOpen,
  History,
  AlertCircle,
} from 'lucide-react';
import {
  ALL_SUBJECTS,
  DIFFICULTY_LEVELS,
  type AnswerOption,
  type BoardStroke,
  type ClassRecord,
  type DifficultyLevel,
  type LiveRoomState,
} from '../types';
import { fetchAdminClasses } from '../api';

interface LiveClassAdminProps {
  token: string;
  onActiveCodeChange?: (classCode: string | null) => void;
}

const PEN_COLORS = [
  { label: 'Green', hex: '#065f46' },
  { label: 'Black', hex: '#0f172a' },
  { label: 'Red', hex: '#dc2626' },
  { label: 'Blue', hex: '#1d4ed8' },
];

function paintCanvas(
  canvas: HTMLCanvasElement | null,
  strokes: BoardStroke[],
  inProgress: BoardStroke | null
) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#ecfdf5';
  ctx.lineWidth = 1;
  for (let x = 0; x < canvas.width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y < canvas.height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  const all = inProgress ? [...strokes, inProgress] : strokes;
  for (const stroke of all) {
    if (stroke.points.length === 0) continue;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    }
    if (stroke.points.length === 1) {
      ctx.lineTo(stroke.points[0].x + 0.5, stroke.points[0].y + 0.5);
    }
    ctx.stroke();
  }
}

export function LiveClassAdmin({ token, onActiveCodeChange }: LiveClassAdminProps) {
  // Create class form
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState<string>('Mathematics');
  const [level, setLevel] = useState<DifficultyLevel>('Amateur');
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  // Active room & past records
  const [room, setRoom] = useState<LiveRoomState | null>(null);
  const [activeClasses, setActiveClasses] = useState<
    Array<{
      classId: string;
      classCode: string;
      topic: string;
      subject: string;
      level: DifficultyLevel;
      startedAt: string;
      studentCount: number;
    }>
  >([]);
  const [pastClasses, setPastClasses] = useState<ClassRecord[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  // Whiteboard drawing
  const [penColor, setPenColor] = useState('#065f46');
  const [penWidth, setPenWidth] = useState(4);
  const drawingRef = useRef(false);
  const currentStrokeRef = useRef<BoardStroke | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Teacher Note Composer
  const [noteTitle, setNoteTitle] = useState('');
  const [noteText, setNoteText] = useState('');

  // Teacher Live Quiz Composer
  const [quizPrompt, setQuizPrompt] = useState('');
  const [quizA, setQuizA] = useState('');
  const [quizB, setQuizB] = useState('');
  const [quizC, setQuizC] = useState('');
  const [quizD, setQuizD] = useState('');
  const [quizCorrect, setQuizCorrect] = useState<AnswerOption>('A');
  const [quizExp, setQuizExp] = useState('');
  const [quizSecondsLeft, setQuizSecondsLeft] = useState(0);

  // Chat
  const [chatInput, setChatInput] = useState('');

  const wsRef = useRef<WebSocket | null>(null);

  const loadClasses = useCallback(async () => {
    try {
      const data = await fetchAdminClasses(token);
      setActiveClasses(data.activeClasses);
      setPastClasses(data.pastClasses);
    } catch {
      // Ignore
    }
  }, [token]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  const attachSocketHandlers = useCallback(
    (ws: WebSocket) => {
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as Record<string, unknown>;
          const type = msg.type as string;

          if (type === 'error') {
            setError(String(msg.error || 'Class error.'));
            setConnecting(false);
            return;
          }

          if (type === 'room:state') {
            const r = msg.room as LiveRoomState;
            setRoom(r);
            onActiveCodeChange?.(r.classCode);
            setConnecting(false);
            setError(null);
            return;
          }

          if (type === 'room:roster') {
            const roster = msg.roster as LiveRoomState['roster'];
            setRoom((prev) => (prev ? { ...prev, roster } : prev));
            return;
          }

          if (type === 'board:stroke') {
            const stroke = msg.stroke as BoardStroke;
            setRoom((prev) =>
              prev ? { ...prev, strokes: [...prev.strokes, stroke] } : prev
            );
            return;
          }

          if (type === 'board:clear') {
            setRoom((prev) => (prev ? { ...prev, strokes: [] } : prev));
            return;
          }

          if (type === 'note:added') {
            const note = msg.note as LiveRoomState['notes'][number];
            setRoom((prev) => (prev ? { ...prev, notes: [...prev.notes, note] } : prev));
            return;
          }

          if (type === 'chat:message') {
            const chat = msg.message as LiveRoomState['chats'][number];
            setRoom((prev) =>
              prev ? { ...prev, chats: [...prev.chats.slice(-80), chat] } : prev
            );
            return;
          }

          if (type === 'quiz:started' || type === 'quiz:tally') {
            const quiz = msg.quiz as LiveRoomState['activeQuiz'];
            setRoom((prev) => (prev ? { ...prev, activeQuiz: quiz } : prev));
            return;
          }

          if (type === 'quiz:revealed') {
            const quiz = msg.quiz as LiveRoomState['activeQuiz'];
            const roster = msg.roster as LiveRoomState['roster'];
            setRoom((prev) => (prev ? { ...prev, activeQuiz: quiz, roster } : prev));
            return;
          }

          if (type === 'class:ended') {
            setRoom(null);
            onActiveCodeChange?.(null);
            void loadClasses();
          }
        } catch {
          // Ignore
        }
      };

      ws.onclose = () => {
        setConnecting(false);
      };
    },
    [loadClasses, onActiveCodeChange]
  );

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    paintCanvas(canvasRef.current, room?.strokes ?? [], currentStrokeRef.current);
  }, [room?.strokes]);

  useEffect(() => {
    if (!room?.activeQuiz || room.activeQuiz.revealed) {
      setQuizSecondsLeft(0);
      return;
    }
    const tick = () => {
      setQuizSecondsLeft(
        Math.max(0, Math.ceil((room.activeQuiz!.endsAt - Date.now()) / 1000))
      );
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [room?.activeQuiz]);

  const openWsAndSend = (payload: Record<string, unknown>) => {
    setError(null);
    setConnecting(true);
    if (wsRef.current) {
      wsRef.current.close();
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/class`);
    wsRef.current = ws;
    attachSocketHandlers(ws);
    ws.onopen = () => {
      ws.send(JSON.stringify(payload));
    };
  };

  const handleStartClass = (e: FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) {
      setError('Enter a lesson topic first.');
      return;
    }
    openWsAndSend({
      type: 'teacher:create_class',
      token,
      topic: topic.trim(),
      subject,
      level,
    });
  };

  const handleResumeClass = (code: string) => {
    openWsAndSend({
      type: 'teacher:resume_class',
      token,
      classCode: code,
    });
  };

  // Whiteboard Pointer Events
  const getCanvasPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * canvas.width),
      y: Math.round(((e.clientY - rect.top) / rect.height) * canvas.height),
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    currentStrokeRef.current = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      color: penColor,
      width: penWidth,
      points: [pt],
    };
    paintCanvas(canvasRef.current, room?.strokes ?? [], currentStrokeRef.current);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !currentStrokeRef.current) return;
    const pt = getCanvasPoint(e);
    currentStrokeRef.current.points.push(pt);
    paintCanvas(canvasRef.current, room?.strokes ?? [], currentStrokeRef.current);
  };

  const finishStroke = () => {
    if (!drawingRef.current || !currentStrokeRef.current) return;
    drawingRef.current = false;
    const finished = currentStrokeRef.current;
    currentStrokeRef.current = null;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'board:stroke', stroke: finished }));
    }
  };

  const handleClearBoard = () => {
    wsRef.current?.send(JSON.stringify({ type: 'board:clear' }));
  };

  const handlePostNote = (e: FormEvent) => {
    e.preventDefault();
    if (!noteText.trim() || !wsRef.current) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'note:add',
        title: noteTitle.trim() || 'Worked Example / Note',
        text: noteText.trim(),
      })
    );
    setNoteTitle('');
    setNoteText('');
  };

  const handleSendQuiz = (e: FormEvent) => {
    e.preventDefault();
    if (!quizPrompt.trim() || !quizA.trim() || !quizB.trim() || !quizC.trim() || !quizD.trim()) {
      setError('Fill out question prompt and all options A, B, C, D.');
      return;
    }
    wsRef.current?.send(
      JSON.stringify({
        type: 'quiz:start',
        prompt: quizPrompt.trim(),
        optionA: quizA.trim(),
        optionB: quizB.trim(),
        optionC: quizC.trim(),
        optionD: quizD.trim(),
        correctAnswer: quizCorrect,
        explanation: quizExp.trim(),
      })
    );
    setQuizPrompt('');
    setQuizA('');
    setQuizB('');
    setQuizC('');
    setQuizD('');
    setQuizExp('');
    setError(null);
  };

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !wsRef.current) return;
    wsRef.current.send(JSON.stringify({ type: 'chat:send', text: chatInput.trim() }));
    setChatInput('');
  };

  const handleEndClass = () => {
    wsRef.current?.send(JSON.stringify({ type: 'class:end' }));
  };

  const copyClassCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  if (!room) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Start New Live Class Form */}
          <form
            onSubmit={handleStartClass}
            className="lg:col-span-7 bg-white rounded-2xl border border-emerald-200 p-5 sm:p-7 space-y-5 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <Video className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-emerald-950">
                  Start New Teaching Class
                </h2>
                <p className="text-xs text-slate-600">
                  Generates a unique Class Code (e.g. BC-1234) so students can join live.
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1.5">
                Lesson Topic
              </label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Quadratic Equations & Simultaneous Graphs"
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 text-base"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1.5">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white font-medium"
                >
                  {ALL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1.5">Level</label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as DifficultyLevel)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white font-medium"
                >
                  {DIFFICULTY_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l} Level
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={connecting}
              className="w-full min-h-[54px] px-6 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <Video className="w-5 h-5" aria-hidden="true" />
              <span>{connecting ? 'Starting Live Room...' : 'START CLASS & GENERATE CODE'}</span>
            </button>
          </form>

          {/* Active Classes to Resume */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-emerald-200 p-5 sm:p-6 space-y-4">
            <h3 className="font-extrabold text-emerald-950 text-base">
              Active Live Classes ({activeClasses.length})
            </h3>
            {activeClasses.length === 0 ? (
              <p className="text-sm text-slate-500">
                No active class is currently open. Start a class on the left to get a Class Code.
              </p>
            ) : (
              <div className="space-y-3">
                {activeClasses.map((cls) => (
                  <div
                    key={cls.classId}
                    className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-mono font-extrabold text-emerald-800 text-sm">
                        {cls.classCode}
                      </div>
                      <div className="font-bold text-slate-900 text-sm">{cls.topic}</div>
                      <div className="text-xs text-slate-600">
                        {cls.subject} · {cls.level} · {cls.studentCount} online
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleResumeClass(cls.classCode)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      Re-enter
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Saved Past Class Records */}
        <section className="bg-white rounded-2xl border border-emerald-200 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 font-extrabold text-emerald-950 text-lg">
            <History className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            <span>Saved Class Records ({pastClasses.length})</span>
          </div>
          {pastClasses.length === 0 ? (
            <p className="text-sm text-slate-500">
              When you end a live class, its topic, attendee list, scores, and live quiz questions
              are permanently archived here.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {pastClasses.map((rec) => (
                <div key={rec.classId} className="py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-xs text-emerald-700 mr-2">
                        {rec.classCode}
                      </span>
                      <span className="font-extrabold text-slate-900">{rec.topic}</span>
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {new Date(rec.endedAt).toLocaleString('en-NG', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    {rec.subject} ({rec.level}) · {rec.attendees.length} attendees ·{' '}
                    {rec.questionsAsked.length} live questions asked · {rec.notesCount} notes
                  </div>
                  {rec.attendees.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {rec.attendees.map((att, idx) => (
                        <span
                          key={`${att.name}-${idx}`}
                          className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 px-2.5 py-1 rounded-lg font-medium"
                        >
                          {att.name} ({att.score} pts)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  const activeStudents = room.roster.filter((s) => s.status === 'active').length;
  const raisedHands = room.roster.filter((s) => s.handRaised);

  return (
    <div className="space-y-5">
      {/* Live Teaching Room Banner */}
      <div className="bg-emerald-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-bold text-emerald-300 uppercase">
            Live Teaching Session · {room.subject} · {room.level} Level
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold">{room.topic}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => copyClassCode(room.classCode)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-mono font-extrabold text-base flex items-center gap-2 cursor-pointer"
          >
            <span>Code: {room.classCode}</span>
            {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleEndClass}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer"
          >
            <StopCircle className="w-4 h-4" aria-hidden="true" />
            <span>End Class &amp; Save</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Whiteboard + Notes + Live Quiz Sender */}
        <div className="lg:col-span-8 space-y-5">
          {/* Interactive Teacher Whiteboard */}
          <section className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
            <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-sm text-emerald-950">
                Interactive Whiteboard (Draw &amp; Teach Live)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {PEN_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setPenColor(c.hex)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      penColor === c.hex ? 'border-slate-900 scale-110' : 'border-white'
                    }`}
                    style={{ backgroundColor: c.hex }}
                    aria-label={`${c.label} marker`}
                  />
                ))}
                <select
                  aria-label="Pen size"
                  value={penWidth}
                  onChange={(e) => setPenWidth(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                >
                  <option value={3}>Thin</option>
                  <option value={5}>Medium</option>
                  <option value={9}>Thick</option>
                </select>
                <button
                  type="button"
                  onClick={handleClearBoard}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-red-50 text-xs font-bold text-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
            <div className="p-2 sm:p-3 bg-slate-50">
              <canvas
                ref={canvasRef}
                width={800}
                height={440}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                className="w-full aspect-[800/440] bg-white rounded-xl border border-emerald-300 touch-none cursor-crosshair block"
              />
            </div>
          </section>

          {/* Post Live Teaching Note / Explanation */}
          <form
            onSubmit={handlePostNote}
            className="bg-white rounded-2xl border border-emerald-200 p-4 sm:p-5 space-y-3"
          >
            <div className="font-extrabold text-emerald-950 text-sm flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>Write Note / Solution on Class Board</span>
            </div>
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note Title (e.g. Step 1: Quadratic Formula)"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-300 text-sm"
            />
            <textarea
              rows={2}
              required
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Type worked solution, formula, or correction for all students to see..."
              className="w-full p-3 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer"
            >
              Send Note to Class
            </button>
          </form>

          {/* Active Live Quiz Monitor OR Ask New 30s Live Question */}
          <section className="bg-white rounded-2xl border border-emerald-200 p-4 sm:p-5 space-y-4">
            <h3 className="font-extrabold text-emerald-950 text-base">
              Ask Live Question (30-Second Timer)
            </h3>

            {room.activeQuiz && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-sm text-emerald-950">
                    Current Question: {room.activeQuiz.prompt}
                  </span>
                  {room.activeQuiz.revealed ? (
                    <span className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs font-bold">
                      Revealed: Option {room.activeQuiz.correctAnswer}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded bg-red-600 text-white font-mono font-bold text-xs flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{quizSecondsLeft}s</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => wsRef.current?.send(JSON.stringify({ type: 'quiz:reveal_now' }))}
                        className="px-3 py-1 rounded bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                      >
                        Reveal Now
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Tally */}
                {room.activeQuiz.tally && (
                  <div className="grid grid-cols-4 gap-2 text-center text-xs font-mono font-bold">
                    {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                      <div
                        key={opt}
                        className={`p-2 rounded-lg border ${
                          room.activeQuiz?.correctAnswer === opt
                            ? 'bg-emerald-100 border-emerald-500 text-emerald-950'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt}: {room.activeQuiz?.tally?.[opt] ?? 0}
                      </div>
                    ))}
                  </div>
                )}

                {/* Individual Student Responses */}
                {room.activeQuiz.responses && room.activeQuiz.responses.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {room.activeQuiz.responses.map((r) => (
                      <span
                        key={r.studentId}
                        className={`px-2.5 py-1 rounded-lg font-semibold border ${
                          r.isCorrect
                            ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                            : 'bg-red-50 border-red-300 text-red-900'
                        }`}
                      >
                        {r.studentName}: {r.answer} {r.isCorrect ? '✓' : '✗'}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSendQuiz} className="space-y-3">
              <textarea
                rows={2}
                required
                value={quizPrompt}
                onChange={(e) => setQuizPrompt(e.target.value)}
                placeholder="Type live question for students..."
                className="w-full p-3 rounded-xl border border-slate-300 text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={quizA}
                  onChange={(e) => setQuizA(e.target.value)}
                  placeholder="Option A"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm"
                />
                <input
                  type="text"
                  required
                  value={quizB}
                  onChange={(e) => setQuizB(e.target.value)}
                  placeholder="Option B"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm"
                />
                <input
                  type="text"
                  required
                  value={quizC}
                  onChange={(e) => setQuizC(e.target.value)}
                  placeholder="Option C"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm"
                />
                <input
                  type="text"
                  required
                  value={quizD}
                  onChange={(e) => setQuizD(e.target.value)}
                  placeholder="Option D"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={quizCorrect}
                  onChange={(e) => setQuizCorrect(e.target.value as AnswerOption)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 font-bold text-sm bg-white"
                >
                  <option value="A">Correct: Option A</option>
                  <option value="B">Correct: Option B</option>
                  <option value="C">Correct: Option C</option>
                  <option value="D">Correct: Option D</option>
                </select>
                <input
                  type="text"
                  value={quizExp}
                  onChange={(e) => setQuizExp(e.target.value)}
                  placeholder="Short explanation (optional)"
                  className="sm:col-span-2 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                className="min-h-[48px] px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm cursor-pointer"
              >
                Send Live Quiz (30 Seconds)
              </button>
            </form>
          </section>
        </div>

        {/* Right: Live Student Roster + Raised Hands + Class Chat */}
        <div className="lg:col-span-4 space-y-5">
          {/* Raised Hands */}
          {raisedHands.length > 0 && (
            <section className="bg-amber-50 rounded-2xl border-2 border-amber-400 p-4 space-y-2.5">
              <div className="font-extrabold text-amber-950 text-sm flex items-center gap-2">
                <Hand className="w-4 h-4 text-amber-700" />
                <span>Raised Hands ({raisedHands.length})</span>
              </div>
              {raisedHands.map((s) => (
                <div
                  key={s.studentId}
                  className="bg-white rounded-xl border border-amber-300 p-3 flex items-start justify-between gap-2 text-sm"
                >
                  <div>
                    <div className="font-bold text-slate-900">{s.name}</div>
                    {s.raisedQuestion && (
                      <p className="text-xs text-slate-700 mt-0.5">{s.raisedQuestion}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      wsRef.current?.send(
                        JSON.stringify({ type: 'hand:acknowledge', studentId: s.studentId })
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    Done
                  </button>
                </div>
              ))}
            </section>
          )}

          {/* Student List (Active vs Left) */}
          <section className="bg-white rounded-2xl border border-emerald-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-emerald-950 text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>Students Joined ({room.roster.length})</span>
              </h3>
              <span className="text-xs font-bold text-emerald-700">{activeStudents} online</span>
            </div>

            {room.roster.length === 0 ? (
              <p className="text-xs text-slate-500">
                Waiting for students to join with code <strong>{room.classCode}</strong>...
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {room.roster.map((s) => (
                  <div
                    key={s.studentId}
                    className="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <span>{s.name}</span>
                        {s.handRaised && <Hand className="w-3.5 h-3.5 text-amber-600" />}
                      </div>
                      <div
                        className={`font-semibold ${
                          s.status === 'active' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {s.status === 'active' ? 'In class' : 'Student left'}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-emerald-900 bg-emerald-50 px-2 py-1 rounded border border-emerald-200">
                      {s.score} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Live Class Chat */}
          <section className="bg-white rounded-2xl border border-emerald-200 p-4 flex flex-col h-[360px]">
            <h3 className="font-extrabold text-emerald-950 text-sm pb-2 border-b border-slate-100">
              Classroom Chat
            </h3>
            <div className="flex-1 overflow-y-auto py-3 space-y-2 text-xs">
              {room.chats.map((c) => (
                <div
                  key={c.id}
                  className={`p-2.5 rounded-xl ${
                    c.senderRole === 'system'
                      ? 'bg-slate-100 text-slate-600 text-center'
                      : c.senderRole === 'teacher'
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-950'
                        : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  {c.senderRole !== 'system' && (
                    <div className="font-bold text-emerald-800 mb-0.5">{c.senderName}</div>
                  )}
                  <div className="text-sm">{c.text}</div>
                </div>
              ))}
            </div>
            <form onSubmit={handleSendChat} className="pt-2 border-t border-slate-100 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Send message to students..."
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="min-h-[42px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
