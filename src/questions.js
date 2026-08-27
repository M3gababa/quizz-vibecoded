import Papa from 'papaparse'

let cache = null

export async function loadQuestions() {
  if (cache) return cache

  const res = await fetch('/questions.csv')
  const csvText = await res.text()

  const { data } = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: true,
    delimiter: ';',
  })

  cache = data
    .map((row) => ({
      question: row.question,
      answers: [row.answer1, row.answer2, row.answer3, row.answer4],
      correctIndex: Number(row.response) - 1,
      details: row.details?.trim() ?? '',
    }))
    .filter(
      (q) =>
        q.question?.trim() &&
        Number.isInteger(q.correctIndex) &&
        q.correctIndex >= 0 &&
        q.correctIndex <= 3,
    )

  return cache
}
