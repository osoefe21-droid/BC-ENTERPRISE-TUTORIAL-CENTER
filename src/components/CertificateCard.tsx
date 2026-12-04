import { useState } from 'react';
import { Award, Download, Printer, Share2 } from 'lucide-react';
import type { ExamResult } from '../types';

interface CertificateCardProps {
  result: ExamResult;
}

function renderCertificateCanvas(result: ExamResult): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1130;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Background paper
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle corner watermarks / emerald bands
  ctx.fillStyle = '#065f46';
  ctx.fillRect(36, 36, canvas.width - 72, 18);
  ctx.fillRect(36, canvas.height - 54, canvas.width - 72, 18);

  // Ornate Outer & Inner Gold Borders
  ctx.strokeStyle = '#c59b27';
  ctx.lineWidth = 10;
  ctx.strokeRect(46, 46, canvas.width - 92, canvas.height - 92);

  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 3;
  ctx.strokeRect(68, 68, canvas.width - 136, canvas.height - 136);

  // Corner Gold Medallions
  const corners = [
    [68, 68],
    [canvas.width - 68, 68],
    [68, canvas.height - 68],
    [canvas.width - 68, canvas.height - 68],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#c59b27';
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crest Circle at Top
  ctx.fillStyle = '#065f46';
  ctx.beginPath();
  ctx.arc(800, 155, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('BC', 800, 167);

  // School Name
  ctx.fillStyle = '#065f46';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('BC ENTERPRISE TUTORIAL CENTER', 800, 250);

  // Certificate Title
  ctx.fillStyle = '#b45309';
  ctx.font = 'bold 62px Georgia, serif';
  ctx.fillText('CERTIFICATE OF ACHIEVEMENT', 800, 330);

  ctx.fillStyle = '#475569';
  ctx.font = '26px sans-serif';
  ctx.fillText('THIS OFFICIAL CERTIFICATE IS PROUDLY PRESENTED TO', 800, 395);

  // Student Full Name
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 60px Georgia, serif';
  ctx.fillText(result.studentName.toUpperCase(), 800, 475);

  // Underline under name
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(380, 500);
  ctx.lineTo(1220, 500);
  ctx.stroke();

  // Body statement
  ctx.fillStyle = '#334155';
  ctx.font = '26px sans-serif';
  ctx.fillText(
    `For successfully completing the ${result.examType} CBT Examination (${result.level} Level)`,
    800,
    560
  );

  ctx.fillStyle = '#065f46';
  ctx.font = 'bold 24px sans-serif';
  const subjectLine = result.subjects.join('  •  ');
  ctx.fillText(subjectLine, 800, 608);

  // Score Summary Box
  ctx.fillStyle = '#ecfdf5';
  ctx.fillRect(210, 650, 1180, 160);
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(210, 650, 1180, 160);

  const cols = [
    { label: 'SCORE', val: `${result.rawCorrect} / ${result.totalQuestions}` },
    { label: 'PERCENTAGE', val: `${result.percentage}%` },
    { label: 'GRADE', val: result.grade.toUpperCase() },
    { label: 'JAMB SCALE', val: `${result.totalScore} / 400` },
  ];
  cols.forEach((col, i) => {
    const x = 355 + i * 295;
    ctx.fillStyle = '#047857';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(col.label, x, 700);
    ctx.fillStyle = '#064e3b';
    ctx.font = 'bold 36px monospace';
    ctx.fillText(col.val, x, 760);
  });

  // Footer: Date & Director Signature
  const dateText = new Date(result.createdAt).toLocaleDateString('en-NG', {
    dateStyle: 'long',
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(dateText, 180, 960);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(180, 975);
  ctx.lineTo(520, 975);
  ctx.stroke();
  ctx.fillStyle = '#475569';
  ctx.font = '20px sans-serif';
  ctx.fillText('Date Issued', 180, 1008);

  // Gold Seal in bottom center
  ctx.fillStyle = '#d4af37';
  ctx.beginPath();
  ctx.arc(800, 955, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78350f';
  ctx.textAlign = 'center';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('VERIFIED', 800, 950);
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(result.resultId.slice(0, 8).toUpperCase(), 800, 976);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#065f46';
  ctx.font = 'italic bold 30px Georgia, serif';
  ctx.fillText('Director, BC Enterprise', 1420, 958);
  ctx.strokeStyle = '#64748b';
  ctx.beginPath();
  ctx.moveTo(1060, 975);
  ctx.lineTo(1420, 975);
  ctx.stroke();
  ctx.fillStyle = '#475569';
  ctx.font = '20px sans-serif';
  ctx.fillText('Authorized Signature', 1420, 1008);

  return canvas;
}

export function CertificateCard({ result }: CertificateCardProps) {
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const formattedDate = new Date(result.createdAt).toLocaleDateString('en-NG', {
    dateStyle: 'long',
  });

  const whatsappMessage = `I just scored ${result.percentage}% in BC Enterprise Exam - ${result.level} Level! Try yours`;

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const canvas = renderCertificateCanvas(result);
      await new Promise<void>((resolve) => {
        canvas.toBlob((blob) => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const safeName = result.studentName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
            a.download = `BC_Enterprise_Certificate_${safeName}.png`;
            a.click();
            URL.revokeObjectURL(url);
          }
          resolve();
        }, 'image/png');
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleShareWhatsApp = async () => {
    setSharing(true);
    setShareNote(null);
    try {
      const canvas = renderCertificateCanvas(result);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );

      // Try native share sheet with the certificate PNG file when available on phones
      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], 'bc-enterprise-certificate.png', {
          type: 'image/png',
        });
        const shareData = {
          title: 'BC Enterprise Certificate',
          text: whatsappMessage,
          files: [file],
        };
        if (navigator.canShare && navigator.canShare(shareData)) {
          await navigator.share(shareData);
          setSharing(false);
          return;
        }
      }

      // Download PNG + provide direct WhatsApp link without window.open
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `BC_Enterprise_Certificate.png`;
        a.click();
        URL.revokeObjectURL(url);
      }

      const waLink = document.createElement('a');
      waLink.href = `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;
      waLink.target = '_blank';
      waLink.rel = 'noopener noreferrer';
      waLink.click();

      setShareNote('Certificate image saved — attach it to your WhatsApp message!');
    } catch {
      const waLink = document.createElement('a');
      waLink.href = `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;
      waLink.target = '_blank';
      waLink.rel = 'noopener noreferrer';
      waLink.click();
    } finally {
      setSharing(false);
    }
  };

  return (
    <section aria-label="Certificate of Achievement" className="space-y-4">
      {/* Visible Ornate Gold-Bordered Certificate */}
      <div className="bg-[#fffdf7] rounded-2xl p-2 sm:p-4 border-4 border-amber-500 shadow-xl">
        <div className="border-2 border-amber-400 rounded-xl p-5 sm:p-10 text-center space-y-5 relative overflow-hidden">
          <div className="h-2 bg-emerald-800 rounded-full -mx-2 sm:-mx-4" />

          {/* Crest */}
          <div className="w-16 h-16 rounded-full bg-emerald-800 border-4 border-amber-400 text-amber-100 flex items-center justify-center mx-auto shadow-md">
            <Award className="w-8 h-8" aria-hidden="true" />
          </div>

          <div className="space-y-1">
            <p className="text-xs sm:text-sm font-extrabold tracking-widest text-emerald-800 uppercase">
              BC ENTERPRISE TUTORIAL CENTER
            </p>
            <h2 className="font-serif text-2xl sm:text-4xl font-bold text-amber-800 tracking-wide">
              Certificate of Achievement
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 uppercase tracking-wider pt-1">
              This is proudly awarded to
            </p>
          </div>

          <div className="py-1">
            <div className="font-serif text-2xl sm:text-4xl font-bold text-slate-900 border-b-2 border-amber-400 inline-block px-6 pb-2">
              {result.studentName}
            </div>
          </div>

          <div className="space-y-1 text-sm sm:text-base text-slate-700">
            <p>
              For passing the <strong>{result.examType} Examination</strong> at{' '}
              <strong>{result.level} Level</strong>
            </p>
            <p className="text-xs sm:text-sm font-bold text-emerald-800">
              {result.subjects.join(' · ')}
            </p>
          </div>

          {/* Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-emerald-50 border border-emerald-300 rounded-xl p-4">
            <div>
              <div className="text-[11px] font-bold text-emerald-700 uppercase">Score</div>
              <div className="font-mono font-extrabold text-lg sm:text-xl text-emerald-950 tabular-nums">
                {result.rawCorrect} / {result.totalQuestions}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-emerald-700 uppercase">Percentage</div>
              <div className="font-mono font-extrabold text-lg sm:text-xl text-emerald-950 tabular-nums">
                {result.percentage}%
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-emerald-700 uppercase">Grade</div>
              <div className="font-extrabold text-lg sm:text-xl text-amber-800">
                {result.grade}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold text-emerald-700 uppercase">Scale</div>
              <div className="font-mono font-extrabold text-lg sm:text-xl text-emerald-950 tabular-nums">
                {result.totalScore} / 400
              </div>
            </div>
          </div>

          {/* Date & Signature Row */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-3 text-xs sm:text-sm">
            <div className="text-center sm:text-left">
              <div className="font-bold text-slate-900 tabular-nums">{formattedDate}</div>
              <div className="border-t border-slate-400 mt-1 pt-1 text-slate-500">
                Date Issued
              </div>
            </div>

            <div className="w-16 h-16 rounded-full bg-amber-400 border-2 border-amber-600 flex flex-col items-center justify-center text-amber-950 font-extrabold text-[10px] leading-tight shrink-0">
              <span>VERIFIED</span>
              <span className="font-mono">{result.resultId.slice(0, 6).toUpperCase()}</span>
            </div>

            <div className="text-center sm:text-right">
              <div className="font-serif italic font-bold text-emerald-900 text-base">
                Director, BC Enterprise
              </div>
              <div className="border-t border-slate-400 mt-1 pt-1 text-slate-500">
                Official Signature
              </div>
            </div>
          </div>

          <div className="h-2 bg-emerald-800 rounded-full -mx-2 sm:-mx-4" />
        </div>
      </div>

      {/* Certificate Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
        <button
          type="button"
          onClick={handleDownloadPng}
          disabled={downloading}
          className="min-h-[54px] px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm cursor-pointer"
        >
          <Download className="w-5 h-5" aria-hidden="true" />
          <span>{downloading ? 'Generating PNG...' : 'DOWNLOAD CERTIFICATE'}</span>
        </button>

        <button
          type="button"
          onClick={handleShareWhatsApp}
          disabled={sharing}
          className="min-h-[54px] px-5 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm cursor-pointer"
        >
          <Share2 className="w-5 h-5" aria-hidden="true" />
          <span>{sharing ? 'Preparing Share...' : 'SHARE ON WHATSAPP'}</span>
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[54px] px-5 py-3.5 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer"
        >
          <Printer className="w-5 h-5" aria-hidden="true" />
          <span>Save / Print PDF</span>
        </button>
      </div>

      {shareNote && (
        <p className="text-center text-xs font-semibold text-emerald-800 no-print">{shareNote}</p>
      )}
    </section>
  );
}
