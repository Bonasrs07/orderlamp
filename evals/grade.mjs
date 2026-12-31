/** Right means: the outcome matches, the expected section was cited, and the facts are in the text. */
export function grade(question, answer) {
  if (question.kind === 'no_answer') return answer.outcome === 'not_found';
  // The live answer cites the whole menu, the closest section cites one dish of it.
  const accepted = question.kind === 'menu' ? ['Menu', question.source] : [question.source];
  const text = answer.answer.toLowerCase().replaceAll(',', '');
  return answer.outcome === 'answered'
    && answer.sources.some((s) => accepted.includes(s.title))
    && question.must_include.every((options) => options.toLowerCase().split('|').some((option) => text.includes(option)));
}

export function summary(results) {
  const groups = {};
  for (const { question, right } of results) {
    for (const key of ['all', question.set, `${question.set} ${question.kind}`]) {
      groups[key] ??= { right: 0, total: 0 };
      groups[key].total++;
      if (right) groups[key].right++;
    }
  }
  return groups;
}
