import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Video,
  Hand,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  BookOpen,
  Users,
  LogOut,
  AlertCircle,
} from 'lucide-react';
import type { AnswerOption, BoardStroke, ClassRecord, LiveRoomState } from '../types';

interface LiveClassStudentProps {
  initialName?: string;
  initialClassCode?: string;
  onExit: () => void;
}

function drawStrokesOnCanvas(canvas: HTMLCanvasElement | null, strokes: BoardStroke[]) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Faint school notebook grid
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

  for (const stroke of strokes) {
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

export function LiveClassStudent({
  initialName = '',
  initialClassCode = '',
  onExit,
}: LiveClassStudentProps) {
  const [nameInput, setNameInput] = useState(initialName);
  const [codeInput, setCodeInput] = useState(initialClassCode);
  const [room, setRoom] = useState<LiveRoomState | null>(null);
  const [myStudentId, setMyStudentId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [endedRecord, setEndedRecord] = useState<ClassRecord | null>(null);

  const [handRaised, setHandRaised] = useState(false);
  const [handQuestion, setHandQuestion] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [quizSecondsLeft, setQuizSecondsLeft] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shouldReconnectRef = useRef(false);
  const credentialsRef = useRef({ name: initialName, classCode: initialClassCode });

  const connectToRoom = useCallback((studentName: string, code: string) => {
    const cleanName = studentName.trim();
    const cleanCode = code.trim().toUpperCase();
    if (cleanName.length < 2 || !cleanCode) return;

    credentialsRef.current = { name: cleanName, classCode: cleanCode };
    shouldReconnectRef.current = true;
    setError(null);
    setConnecting(true);
    setEndedRecord(null);

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/class`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'student:join',
          name: cleanName,
          classCode: cleanCode,
        })
      );
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data as string) as Record<string, unknown>;
        const type = msg.type as string;

        if (type === 'error') {
          setError(String(msg.error || 'Could not join class.'));
          setConnecting(false);
          shouldReconnectRef.current = false;
          return;
        }

        if (type === 'room:state') {
          const nextRoom = msg.room as LiveRoomState;
          setRoom(nextRoom);
          setMyStudentId(String(msg.studentId || ''));
          setConnecting(false);
          setError(null);
          return;
        }

        if (type === 'room:roster') {
          const roster = msg.roster as LiveRoomState['roster'];
          setRoom((prev) => {
            if (!prev) return prev;
            const me = roster.find((m) => m.name.toLowerCase() === cleanName.toLowerCase());
            if (me) setHandRaised(me.handRaised);
            return { ...prev, roster };
          });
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

        if (type === 'quiz:started' || type === 'quiz:ack') {
          const quiz = msg.quiz as LiveRoomState['activeQuiz'];
          setRoom((prev) => (prev ? { ...prev, activeQuiz: quiz } : prev));
          return;
        }

        if (type === 'quiz:revealed') {
          const quiz = msg.quiz as LiveRoomState['activeQuiz'];
          const roster = msg.roster as LiveRoomState['roster'];
          const myScore = typeof msg.myScore === 'number' ? msg.myScore : undefined;
          setRoom((prev) =>
            prev
              ? {
                  ...prev,
                  activeQuiz: quiz,
                  roster,
                  myScore: myScore ?? prev.myScore,
                }
              : prev
          );
          return;
        }

        if (type === 'class:ended') {
          shouldReconnectRef.current = false;
          setEndedRecord(msg.record as ClassRecord);
          setRoom(null);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      setConnecting(false);
      if (shouldReconnectRef.current) {
        window.setTimeout(() => {
          if (shouldReconnectRef.current) {
            connectToRoom(credentialsRef.current.name, credentialsRef.current.classCode);
          }
        }, 2000);
      }
    };
  }, []);

  useEffect(() => {
    if (initialName && initialClassCode) {
      connectToRoom(initialName, initialClassCode);
    }
    return () => {
      shouldReconnectRef.current = false;
      wsRef.current?.close();
    };
  }, [initialName, initialClassCode, connectToRoom]);

  // Repaint whiteboard whenever strokes update
  useEffect(() => {
    drawStrokesOnCanvas(canvasRef.current, room?.strokes ?? []);
  }, [room?.strokes]);

  // Quiz countdown tick
  useEffect(() => {
    if (!room?.activeQuiz || room.activeQuiz.revealed) {
      setQuizSecondsLeft(0);
      return;
    }
    const update = () => {
      const secs = Math.max(0, Math.ceil((room.activeQuiz!.endsAt - Date.now()) / 1000));
      setQuizSecondsLeft(secs);
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [room?.activeQuiz]);

  const handleJoinForm = (e: FormEvent) => {
    e.preventDefault();
    if (nameInput.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!codeInput.trim()) {
      setError('Please enter the Class Code (e.g. BC-1234).');
      return;
    }
    connectToRoom(nameInput, codeInput);
  };

  const handleQuizAnswer = (opt: AnswerOption) => {
    if (!wsRef.current || !room?.activeQuiz || room.activeQuiz.revealed || room.activeQuiz.myAnswer) {
      return;
    }
    wsRef.current.send(
      JSON.stringify({
        type: 'quiz:answer',
        quizId: room.activeQuiz.quizId,
        answer: opt,
      })
    );
  };

  const handleToggleHand = () => {
    if (!wsRef.current) return;
    if (handRaised) {
      wsRef.current.send(JSON.stringify({ type: 'hand:lower' }));
      setHandRaised(false);
    } else {
      wsRef.current.send(
        JSON.stringify({ type: 'hand:raise', questionText: handQuestion.trim() })
      );
      setHandRaised(true);
      setHandQuestion('');
    }
  };

  const handleSendChat = (e: FormEvent) => {
    e.preventDefault();
    if (!wsRef.current || !chatInput.trim()) return;
    wsRef.current.send(JSON.stringify({ type: 'chat:send', text: chatInput.trim() }));
    setChatInput('');
  };

  const handleLeaveClass = () => {
    shouldReconnectRef.current = false;
    wsRef.current?.close();
    onExit();
  };

  if (endedRecord) {
    return (
      <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40 flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white rounded-2xl border-2 border-emerald-700 p-6 sm:p-8 text-center space-y-4 shadow-lg">
          <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-emerald-950">Live Class Ended</h1>
          <p className="text-sm text-slate-600">
            <strong>{endedRecord.topic}</strong> ({endedRecord.subject} · {endedRecord.level} Level)
            has been concluded and saved by your teacher.
          </p>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm font-bold text-emerald-900">
            Questions Asked in Class: {endedRecord.questionsAsked.length} · Attendees:{' '}
            {endedRecord.attendees.length}
          </div>
          <button
            type="button"
            onClick={onExit}
            className="w-full min-h-[50px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
          >
            Return to Home
          </button>
        </div>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40 flex items-center justify-center p-4">
        <form
          onSubmit={handleJoinForm}
          className="max-w-md w-full bg-white rounded-2xl border-2 border-emerald-700 p-6 sm:p-8 space-y-5 shadow-lg"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <Video className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-emerald-950">Join Live Class</h1>
              <p className="text-xs text-slate-600">
                Enter your full name and the Class Code from your teacher.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="live-stu-name" className="block text-sm font-bold text-slate-800 mb-1">
              Full Name
            </label>
            <input
              id="live-stu-name"
              type="text"
              required
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. Amina Bello"
              className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 text-base"
            />
          </div>

          <div>
            <label htmlFor="live-stu-code" className="block text-sm font-bold text-slate-800 mb-1">
              Class Code
            </label>
            <input
              id="live-stu-code"
              type="text"
              required
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="e.g. BC-1234"
              className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 font-mono font-bold uppercase text-base"
            />
          </div>

          <button
            type="submit"
            disabled={connecting}
            className="w-full min-h-[52px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-base cursor-pointer"
          >
            {connecting ? 'Connecting to Class...' : 'JOIN LIVE CLASS'}
          </button>
        </form>
      </main>
    );
  }

  const activeQuiz = room.activeQuiz;
  const activeCount = room.roster.filter((m) => m.status === 'active').length;
  const myMember = room.roster.find((m) => m.studentId === myStudentId);

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-emerald-50/40 pb-10">
      {/* Live Class Sticky Header */}
      <div className="bg-emerald-900 text-white border-b border-emerald-950">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-emerald-300">
              LIVE CLASS · {room.classCode} · {room.subject} ({room.level} Level)
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold">{room.topic}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="px-3 py-1.5 rounded-lg bg-emerald-800 border border-emerald-600 text-xs font-bold flex items-center gap-1.5">
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>{activeCount} in class</span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-extrabold font-mono tabular-nums">
              My Quiz Score: {myMember?.score ?? room.myScore}
            </div>
            <button
              type="button"
              onClick={handleLeaveClass}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Leave Class</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Active Quiz + Live Whiteboard + Notes */}
        <div className="lg:col-span-8 space-y-5">
          {/* Active Live Quiz Panel */}
          {activeQuiz && (
            <section className="bg-white rounded-2xl border-2 border-amber-500 shadow-md p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="font-extrabold text-emerald-950 text-base sm:text-lg">
                  Live Teacher Question
                </div>
                {activeQuiz.revealed ? (
                  <span className="px-3 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-bold text-xs">
                    Answer Revealed
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-lg bg-red-600 text-white font-mono font-bold text-xs flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{quizSecondsLeft}s left</span>
                  </span>
                )}
              </div>

              <p className="text-base sm:text-lg font-bold text-slate-900 whitespace-pre-line">
                {activeQuiz.prompt}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                  const text = activeQuiz[`option${opt}` as const];
                  const isMine = activeQuiz.myAnswer === opt;
                  const isRight = activeQuiz.revealed && activeQuiz.correctAnswer === opt;
                  const isWrongMine =
                    activeQuiz.revealed && isMine && activeQuiz.correctAnswer !== opt;

                  let cls =
                    'border-slate-200 bg-white hover:border-emerald-500 text-slate-900 cursor-pointer';
                  if (activeQuiz.revealed) {
                    if (isRight) {
                      cls = 'border-emerald-600 bg-emerald-50 text-emerald-950 font-bold cursor-default';
                    } else if (isWrongMine) {
                      cls = 'border-red-600 bg-red-50 text-red-950 cursor-default';
                    } else {
                      cls = 'border-slate-200 bg-slate-50 text-slate-500 cursor-default';
                    }
                  } else if (isMine) {
                    cls = 'border-emerald-700 bg-emerald-50 text-emerald-950 font-bold cursor-default';
                  }

                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={activeQuiz.revealed || Boolean(activeQuiz.myAnswer)}
                      onClick={() => handleQuizAnswer(opt)}
                      className={`min-h-[52px] p-3 rounded-xl border-2 text-left flex items-center gap-3 transition-colors ${cls}`}
                    >
                      <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-300 font-mono font-bold flex items-center justify-center shrink-0">
                        {opt}
                      </span>
                      <span className="flex-1 text-sm sm:text-base">{text}</span>
                      {isRight && <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />}
                      {isWrongMine && <XCircle className="w-5 h-5 text-red-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {!activeQuiz.revealed && activeQuiz.myAnswer && (
                <p className="text-xs font-bold text-emerald-800">
                  Your answer ({activeQuiz.myAnswer}) is locked! Waiting for countdown or teacher
                  reveal...
                </p>
              )}

              {activeQuiz.revealed && (
                <div
                  className={`p-3.5 rounded-xl border text-sm ${
                    activeQuiz.myIsCorrect
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <div className="font-extrabold">
                    Correct Answer: Option {activeQuiz.correctAnswer}
                    {activeQuiz.myAnswer
                      ? activeQuiz.myIsCorrect
                        ? ' — You got it right! (+1)'
                        : ` — You picked ${activeQuiz.myAnswer}`
                      : ' — No answer submitted'}
                  </div>
                  {activeQuiz.explanation && (
                    <p className="mt-1 text-slate-800">{activeQuiz.explanation}</p>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Teacher's Live Whiteboard */}
          <section className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
            <div className="bg-emerald-50 border-b border-emerald-100 px-4 py-3 flex items-center justify-between">
              <span className="font-extrabold text-sm text-emerald-950">
                Teacher Live Whiteboard
              </span>
              <span className="text-xs font-semibold text-emerald-700">Synced live</span>
            </div>
            <div className="p-2 sm:p-3 bg-slate-50">
              <canvas
                ref={canvasRef}
                width={800}
                height={440}
                className="w-full aspect-[800/440] bg-white rounded-xl border border-emerald-200 block"
              />
            </div>
          </section>

          {/* Teacher Worked Notes */}
          <section className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 font-extrabold text-emerald-950">
              <BookOpen className="w-5 h-5 text-emerald-700" aria-hidden="true" />
              <span>Teacher Notes &amp; Worked Solutions ({room.notes.length})</span>
            </div>
            {room.notes.length === 0 ? (
              <p className="text-sm text-slate-500">
                Notes and corrections posted by your teacher will appear here immediately.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {room.notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1"
                  >
                    <div className="font-bold text-sm text-emerald-950">{n.title}</div>
                    <p className="text-sm text-slate-800 whitespace-pre-line">{n.text}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: Raise Hand + Live Class Chat */}
        <div className="lg:col-span-4 space-y-5">
          {/* Raise Hand / Ask Question */}
          <section className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-4 space-y-3">
            <h2 className="font-extrabold text-emerald-950 text-sm flex items-center gap-2">
              <Hand className="w-4 h-4 text-amber-600" aria-hidden="true" />
              <span>Raise Hand / Ask Teacher</span>
            </h2>
            {!handRaised && (
              <input
                type="text"
                value={handQuestion}
                onChange={(e) => setHandQuestion(e.target.value)}
                placeholder="Optional: type your question..."
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
              />
            )}
            <button
              type="button"
              onClick={handleToggleHand}
              className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                handRaised
                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'bg-emerald-700 text-white hover:bg-emerald-800'
              }`}
            >
              <Hand className="w-4 h-4" aria-hidden="true" />
              <span>{handRaised ? 'Hand Raised (Tap to Lower)' : 'Raise Hand to Ask'}</span>
            </button>
          </section>

          {/* Live Class Chat */}
          <section className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-4 flex flex-col h-[420px]">
            <h2 className="font-extrabold text-emerald-950 text-sm pb-2 border-b border-slate-100">
              Live Classroom Chat
            </h2>
            <div className="flex-1 overflow-y-auto py-3 space-y-2.5 text-sm">
              {room.chats.map((c) => (
                <div
                  key={c.id}
                  className={`p-2.5 rounded-xl ${
                    c.senderRole === 'system'
                      ? 'bg-slate-100 text-slate-600 text-xs text-center'
                      : c.senderRole === 'teacher'
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-950'
                        : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  {c.senderRole !== 'system' && (
                    <div className="text-[11px] font-bold text-emerald-800 mb-0.5">
                      {c.senderName}
                    </div>
                  )}
                  <div>{c.text}</div>
                </div>
              ))}
            </div>
            <form onSubmit={handleSendChat} className="pt-2 border-t border-slate-100 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type message to class..."
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center justify-center cursor-pointer"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
