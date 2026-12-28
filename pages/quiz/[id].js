import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { getDB, getSession, setSession, saveResult } from '../../lib/store';
import { setSnapshot } from '../../lib/supabase-sync';
import { supabase } from '../../lib/supabase';

const box = 'min-h-screen bg-slate-50 flex items-center justify-center p-4';
const plain = 'w-full block text-center px-4 py-3 border border-gray-200 text-gray-700 rounded-xl font-semibold text-sm';

export default function QuizPage() {
  const router = useRouter();
  const { id } = router.query;
  const [status, setStatus] = useState('LOADING');
  const [quiz, setQuiz] = useState(null);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState({});
  const [timeLeft, setTimeLeft] = useState(null);
  const [result, setResult] = useState(null);
  const [review, setReview] = useState(false);

  useEffect(() => {
    if (!id) return;
    let stop = false;
    (async () => {
      if (!supabase) { setStatus('ERROR'); return; }
      const { data: auth } = await supabase.auth.getSession();
      const user = auth && auth.session ? auth.session.user : null;
      if (!user) { setStatus('LOGIN'); return; }

      const { data: check, error } = await supabase.rpc('start_quiz', { p_quiz_id: parseInt(id) });
      if (stop) return;
      if (error) { setStatus('ERROR'); return; }
      if (check !== 'OK') { setStatus(check); return; }

      const res = await supabase.from('questions').select('*').eq('quiz_id', parseInt(id)).order('id');
      if (stop) return;
      const db = getDB();
      const meta = db.quizzes.find(q => q.id === parseInt(id));
      if (res.error || !meta) { setStatus('NOT_FOUND'); return; }

      let s = getSession();
      if (!s || s.id !== user.id) {
        const name = (user.user_metadata && user.user_metadata.name) || user.email.split('@')[0];
        s = { id: user.id, name, email: user.email, role: 'user', avatar: name[0].toUpperCase() };
        setSession(s);
      }

      const questions = res.data.map(q => ({
        id: q.id, quizId: q.quiz_id, topicId: q.topic_id, question: q.question,
        options: q.options, correct: q.correct, explanation: q.explanation,
      }));
      db.questions = db.questions.filter(q => q.quizId !== meta.id).concat(questions);
      setSnapshot(db);

      setQuiz({ ...meta, questions, topic: db.topics.find(t => t.id === meta.topicId) });
      setTimeLeft(meta.duration);
      setStatus('OK');
    })();
    return () => { stop = true; };
  }, [id]);

  const submit = () => {
    if (!quiz || result) return;
    const total = quiz.questions.length;
    const score = quiz.questions.filter(q => answers[q.id] === q.correct).length;
    const timeTaken = quiz.duration - (timeLeft || 0);
    setResult({ score, total, timeTaken, percentage: Math.round((score / total) * 100) });
    saveResult(getSession().id, quiz.id, score, total, timeTaken);
  };

  useEffect(() => {
    if (status !== 'OK' || result || timeLeft === null || !quiz.questions.length) return;
    if (timeLeft <= 0) { submit(); return; }
    const t = setTimeout(() => setTimeLeft(timeLeft - 1), 1000);
    return () => clearTimeout(t);
  }, [status, timeLeft, result]);

  const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const next = encodeURIComponent(`/quiz/${id}`);

  const Message = ({ title, text, children }) => (
    <div className={box}>
      <div className="card max-w-md w-full text-center space-y-3">
        <h1 className="font-display font-bold text-xl text-gray-900">{title}</h1>
        <p className="text-gray-500 text-sm">{text}</p>
        {children}
        <Link href="/" className="block text-sm text-gray-400">← Back to home</Link>
      </div>
    </div>
  );

  if (status === 'LOADING') return <div className={box}><p className="text-gray-500">Loading quiz...</p></div>;
  if (status === 'LOGIN') return (
    <Message title="Quiz shuru karne ke liye signup karein" text="Free account banayein. Aapka score aur rank save hoga.">
      <Link href={`/auth/register?next=${next}`} className="btn-primary block">Sign Up Free</Link>
      <Link href={`/auth/login?next=${next}`} className={plain}>Login</Link>
    </Message>
  );
  if (status === 'PAID' || status === 'LIMIT') return (
    <Message title={status === 'PAID' ? '⭐ Yeh Paid quiz hai' : 'Free quiz ki limit poori ho gayi'}
      text="Premium plan lein, ya dost ko jodkar free din paayein.">
      <Link href="/premium" className="btn-primary block">Plan aur Referral dekhein</Link>
    </Message>
  );
  if (status !== 'OK') return <Message title="Quiz nahi khul paya" text="Page refresh karke dobara try karein." />;
  if (!quiz.questions.length) return <Message title={quiz.title} text="Is quiz mein abhi sawal nahi hain." />;

  if (result) return (
    <div className="min-h-screen bg-slate-50 p-4">
      <div className="card max-w-2xl mx-auto text-center">
        <p className="text-5xl font-display font-bold text-indigo-600">{result.percentage}%</p>
        <p className={`font-bold mt-2 ${result.percentage >= (quiz.passingMarks || 60) ? 'text-green-600' : 'text-red-600'}`}>
          {result.percentage >= (quiz.passingMarks || 60) ? '✓ PASSED' : '✗ FAILED'}
        </p>
        <p className="text-gray-500 text-sm mt-1 mb-4">{result.score} / {result.total} sahi • Time {clock(result.timeTaken)}</p>
        <div className="flex gap-2 flex-wrap justify-center mb-4">
          <button onClick={() => { setResult(null); setAnswers({}); setCurrent(0); setReview(false); setTimeLeft(quiz.duration); }} className="btn-primary text-sm">Reattempt</button>
          <Link href="/history" className="btn-secondary text-sm">History</Link>
          <Link href="/leaderboard" className="btn-secondary text-sm">Leaderboard</Link>
          <Link href="/" className="btn-secondary text-sm">Home</Link>
        </div>
        <button onClick={() => setReview(!review)} className="text-sm font-semibold text-indigo-600">
          {review ? 'Answers chhupayein' : 'Review All Answers'}
        </button>
        {review && quiz.questions.map((q, i) => (
          <div key={q.id} className="text-left border border-gray-100 rounded-xl p-3 mt-3">
            <p className="text-sm font-medium text-gray-900 mb-2">{i + 1}. {q.question}</p>
            {q.options.map((o, oi) => (
              <p key={oi} className={`text-xs px-2 py-1 rounded-lg ${oi === q.correct ? 'bg-green-100 text-green-800' : oi === answers[q.id] ? 'bg-red-100 text-red-800' : 'text-gray-600'}`}>
                {'ABCD'[oi]}. {o}
              </p>
            ))}
            {q.explanation && <p className="text-xs text-gray-500 mt-2">{q.explanation}</p>}
          </div>
        ))}
      </div>
    </div>
  );

  const q = quiz.questions[current];
  const last = current === quiz.questions.length - 1;
  return (
    <div className="min-h-screen bg-slate-50 p-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-4 gap-3">
          <h1 className="font-display font-bold text-gray-900">{quiz.title}</h1>
          <span className={`px-3 py-1.5 rounded-xl text-sm font-semibold ${timeLeft <= 60 ? 'bg-red-100 text-red-700' : 'bg-amber-50 text-amber-700'}`}>{clock(timeLeft || 0)}</span>
        </div>
        <div className="card mb-4">
          <p className="text-xs text-gray-400 mb-2">Sawal {current + 1} / {quiz.questions.length}</p>
          <p className="font-medium text-gray-900 mb-4">{q.question}</p>
          <div className="space-y-2">
            {q.options.map((o, oi) => (
              <button key={oi} onClick={() => setAnswers({ ...answers, [q.id]: oi })}
                className={`w-full text-left px-4 py-3 rounded-xl border-2 text-sm ${answers[q.id] === oi ? 'border-indigo-500 bg-indigo-50 text-indigo-900' : 'border-gray-100 bg-white text-gray-700'}`}>
                {'ABCD'[oi]}. {o}
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-between">
          <button onClick={() => setCurrent(current - 1)} disabled={current === 0} className="btn-secondary text-sm disabled:opacity-40">Previous</button>
          <button onClick={() => (last ? submit() : setCurrent(current + 1))} className="btn-primary text-sm">{last ? 'Submit' : 'Next'}</button>
        </div>
        <button onClick={submit} className="block mx-auto mt-4 text-xs text-gray-400 underline">Submit early</button>
      </div>
    </div>
  );
}
