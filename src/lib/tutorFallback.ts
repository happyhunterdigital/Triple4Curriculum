/**
 * Offline study-guide answers for the AI tutor.
 *
 * These are used when the `aiTutor` callable is unavailable (no
 * GEMINI_API_KEY, quota exhausted, offline). They intentionally contain no
 * fabricated citations - a fallback should read like a study guide, not a
 * source.
 */

const QUIZ_PATTERN = /\b(quiz|practice (test|exam|questions?)|test me|mcq)\b/i;

export function isQuizIntent(query: string): boolean {
  return QUIZ_PATTERN.test(query);
}

/** Strip the "quiz me on ..." phrasing so the topic can be sent to generateQuiz. */
export function quizTopic(query: string): string {
  const topic = query
    .replace(QUIZ_PATTERN, '')
    .replace(/\b(on|about|for|please|generate|give me|me|my|a|an|the|topic|practice|test|exam|questions?)\b/gi, ' ')
    .replace(/[?:.!]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return topic.slice(0, 200) || 'Distributed Consensus';
}

export function localTutorAnswer(query: string): string {
  const lower = query.toLowerCase();

  if (lower.includes('raft') || lower.includes('consensus') || lower.includes('distributed')) {
    return `**Distributed consensus and Raft**

1. **Leader election** - a follower that misses heartbeats for a randomised timeout (typically 150-300 ms) becomes a candidate, increments the term and requests votes. A majority elects the leader.
2. **Log replication** - the leader appends client entries and ships them to followers with \`AppendEntries\`; an entry is committed once a majority has stored it.
3. **Safety** - committed entries are never overwritten, because a candidate can only win if its log is at least as up to date as a majority of voters.

_Study tip:_ be able to explain why randomised timeouts reduce split votes, and what "committed" means versus "applied".`;
  }

  if (lower.includes('popia') || lower.includes('privacy') || lower.includes('ethics')) {
    return `**POPIA in a learning platform**

- **Lawfulness and consent** - collect the minimum learner data you need, and say plainly what it is for.
- **Purpose limitation** - progress and telemetry stay academic; they are not sold or reused for advertising.
- **Retention** - keep records only while there is an academic or statutory need, then purge.
- **Rights** - a learner can ask what is held, request a copy, or ask for erasure (subject to record-keeping duties).
- **Security** - role-based access, server-side decisions for grades and payments, and audit trails for staff actions.

For an assignment, cite the Act's conditions and apply each one to a concrete system rather than listing them.`;
  }

  if (
    lower.includes('matrix') ||
    lower.includes('444') ||
    lower.includes('4-4-4') ||
    lower.includes('curriculum')
  ) {
    return `**The 4-4-4 curriculum matrix**

- **4 character pillars** - integrity, digital citizenship, social accountability, resilience.
- **4 core competencies** - systems modelling, distributed reasoning, statistical inference, applied ethics.
- **4 industry modules per term** - core theory, simulation labs, peer review and a capstone.

Every module exercises a character pillar and a competency at the same time, so assessment covers both what you know and how you use it.`;
  }

  if (lower.includes('rubric') || lower.includes('grade') || lower.includes('score')) {
    return `**Getting the most from rubric feedback**

1. Read the rubric *before* you start and map each criterion to a section of your answer.
2. Give evidence per criterion - a worked step, a citation, a test result.
3. For code, state what you tested and what the output proved.
4. If a mark is unclear, ask faculty a specific question: quote the criterion and what you tried.`;
  }

  return `Here is how I would approach that in the 444 framework:

1. **Define the problem** - restate it in your own words and name your assumptions.
2. **Break it into parts** - identify the system, the evidence and the ethical constraint it touches.
3. **Reason, then verify** - work the derivation or trace the data, then check the result against a known case.
4. **Reflect** - note what would change your answer.

Ask me for a practice quiz on this topic when you are ready to test yourself.`;
}
