import { supabase } from './supabase';
import { getDB, saveDB } from './store';
import { setSnapshot, syncToSupabase } from './supabase-sync';

const ADMIN = 'amitrathaur2015@gmail.com';
let hooked = false;
let watching = false;

function installSyncHook() {
  if (hooked || typeof window === 'undefined') return;
  hooked = true;
  const original = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    original.apply(this, arguments);
    if (this === window.localStorage && key === 'testfree_db') {
      try { syncToSupabase(JSON.parse(value)); } catch (e) {}
    }
  };
}

// login/logout ke baad data dobara load ho
function watchLogin(loadedId) {
  if (watching || window.location.hash.includes('recovery')) return;
  watching = true;
  supabase.auth.onAuthStateChange((event, session) => {
    const id = session ? session.user.id : null;
    if ((event === 'SIGNED_IN' && id !== loadedId) || (event === 'SIGNED_OUT' && loadedId)) {
      loadedId = id;
      setTimeout(() => {
        if (window.location.pathname !== '/auth/reset-password') window.location.reload();
      }, 800);
    }
  });
}

async function fetchAll(table) {
  let all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select('*').order('id').range(from, from + 999);
    if (error) return { error };
    all = all.concat(data);
    if (data.length < 1000) return { data: all };
  }
}

export async function loadFromSupabase() {
  if (!supabase) return;
  try {
    const { data: auth } = await supabase.auth.getSession();
    const user = auth && auth.session ? auth.session.user : null;
    watchLogin(user ? user.id : null);

    const [jobs, topics, quizzes, questions, profiles, results] = await Promise.all([
      fetchAll('jobs'),
      fetchAll('topics'),
      fetchAll('quizzes'),
      fetchAll('questions'),
      supabase.from('profiles').select('id,name,avatar,created_at'),
      supabase.from('results').select('*').order('id', { ascending: false }).limit(2000),
    ]);
    if (jobs.error || topics.error || quizzes.error || questions.error) return;

    const db = getDB();
    const showPaid = !!user && user.email !== ADMIN;

    db.jobs = jobs.data.map(j => ({
      id: j.id, name: j.name, icon: j.icon, color: j.color,
      description: j.description, tags: j.tags || [],
      createdAt: j.created_at, topicCount: 0, quizCount: 0, attempts: 0,
    }));
    db.topics = topics.data.map(t => ({
      id: t.id, name: t.name, icon: t.icon, color: t.color,
      description: t.description, jobId: t.job_id, quizCount: 0,
    }));
    db.quizzes = quizzes.data.map(q => ({
      id: q.id, title: showPaid && q.is_paid ? `${q.title} ⭐ Paid` : q.title,
      topicId: q.topic_id, duration: q.duration,
      difficulty: q.difficulty, passingMarks: q.passing_marks,
      published: q.published !== false, createdAt: q.created_at,
      questionCount: q.question_count || 0, attempts: 0,
    }));
    db.questions = questions.data.map(q => ({
      id: q.id, quizId: q.quiz_id, topicId: q.topic_id, question: q.question,
      options: q.options, correct: q.correct, explanation: q.explanation,
    }));

    if (!profiles.error && profiles.data) {
      db.users = profiles.data.map(p => ({
        id: p.id, name: p.name, email: '', role: 'user',
        avatar: p.avatar || (p.name ? p.name[0].toUpperCase() : '?'),
        createdAt: p.created_at ? String(p.created_at).slice(0, 10) : '',
      }));
    }
    if (!results.error && results.data) {
      db.results = results.data.slice().reverse().map(r => ({
        id: r.id, userId: r.user_id, quizId: r.quiz_id, score: r.score, total: r.total,
        percentage: r.percentage, timeTaken: r.time_taken, date: r.date,
      }));
    }

    const next = list => Math.max(1, ...list.map(x => x.id + 1));
    db.nextJobId = next(db.jobs);
    db.nextTopicId = next(db.topics);
    db.nextQuizId = next(db.quizzes);
    db.nextQuestionId = next(db.questions);
    db.nextResultId = next(db.results);

    db.quizzes.forEach(q => { q.attempts = db.results.filter(r => r.quizId === q.id).length; });
    db.topics.forEach(t => { t.quizCount = db.quizzes.filter(q => q.topicId === t.id).length; });
    db.jobs.forEach(j => {
      const ids = db.topics.filter(t => t.jobId === j.id).map(t => t.id);
      const qs = db.quizzes.filter(q => ids.includes(q.topicId));
      j.topicCount = ids.length;
      j.quizCount = qs.length;
      j.attempts = db.results.filter(r => qs.some(q => q.id === r.quizId)).length;
    });

    setSnapshot(db);
    saveDB();
    installSyncHook();
  } catch (e) {
    console.error('Supabase load failed', e);
  }
}
