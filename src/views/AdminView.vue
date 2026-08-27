<script setup>
import { ref, computed, onMounted } from 'vue'
import { useGame } from '../composables/useGame.js'
import { loadQuestions } from '../questions.js'

const { gameState, players, startGame, nextQuestion, resetGame } = useGame()

const questions = ref([])

onMounted(async () => {
  questions.value = await loadQuestions()
})

const sortedPlayers = computed(() => [...players.value].sort((a, b) => b.score - a.score))

const currentQuestion = computed(() => {
  const idx = gameState.question_order?.[gameState.current_index]
  return idx != null ? questions.value[idx] ?? null : null
})

const answeredCount = computed(
  () => players.value.filter((p) => p.last_answered_index === gameState.current_index).length,
)

const isLastQuestion = computed(() => gameState.current_index >= questions.value.length - 1)

async function handleReset() {
  if (confirm('Reset the game? This removes all players and scores.')) {
    await resetGame()
  }
}
</script>

<template>
  <div class="page">
    <h1>Admin</h1>
    <p>Status: <strong>{{ gameState.status }}</strong></p>

    <div class="controls">
      <button
        v-if="gameState.status === 'lobby'"
        :disabled="players.length === 0"
        @click="startGame(questions.length)"
      >
        Start Game
      </button>
      <button v-if="gameState.status === 'active'" @click="nextQuestion(questions.length)">
        {{ isLastQuestion ? 'Finish Game' : 'Next Question' }}
      </button>
      <button @click="handleReset">Reset Game</button>
    </div>

    <div v-if="gameState.status === 'active' && currentQuestion">
      <h3>Question {{ gameState.current_index + 1 }} / {{ questions.length }}</h3>
      <p>{{ currentQuestion.question }}</p>
      <p>Answered: {{ answeredCount }} / {{ players.length }}</p>
    </div>

    <h3>Players ({{ players.length }}/10)</h3>
    <table>
      <thead>
        <tr>
          <th>Name</th>
          <th>Score</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in sortedPlayers" :key="p.id">
          <td>{{ p.name }}</td>
          <td>{{ p.score }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.page {
  max-width: 600px;
  margin: 2rem auto;
  font-family: sans-serif;
}
.controls button {
  margin-right: 0.5rem;
  padding: 0.5rem 1rem;
}
table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 1rem;
}
th,
td {
  text-align: left;
  border-bottom: 1px solid #ddd;
  padding: 0.4rem;
}
</style>
