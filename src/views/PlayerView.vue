<script setup>
import { ref, computed, onMounted } from 'vue'
import { useGame } from '../composables/useGame.js'
import { loadQuestions } from '../questions.js'

const { gameState, players, join, submitAnswer, getStoredPlayer } = useGame()

const name = ref('')
const joinError = ref('')
const storedId = ref(getStoredPlayer()?.id ?? null)
const questions = ref([])
const lastResult = ref(null) // { correct: boolean } for the question just answered

onMounted(async () => {
  questions.value = await loadQuestions()
})

const player = computed(() => players.value.find((p) => p.id === storedId.value) ?? null)

const currentQuestion = computed(() => {
  const idx = gameState.question_order?.[gameState.current_index]
  return idx != null ? questions.value[idx] ?? null : null
})

const hasAnswered = computed(
  () => player.value && player.value.last_answered_index === gameState.current_index,
)

const sortedPlayers = computed(() => [...players.value].sort((a, b) => b.score - a.score))

async function handleJoin() {
  joinError.value = ''
  if (!name.value.trim()) return
  try {
    const p = await join(name.value.trim())
    storedId.value = p.id
  } catch (e) {
    joinError.value = e.message
  }
}

async function handleAnswer(answerIndex) {
  if (!player.value || hasAnswered.value) return
  const correct = await submitAnswer(
    player.value,
    gameState.current_index,
    answerIndex,
    currentQuestion.value.correctIndex,
  )
  lastResult.value = { correct }
}
</script>

<template>
  <div class="page">
    <h1>Quiz</h1>

    <!-- Not joined yet -->
    <div v-if="!player">
      <p v-if="gameState.status === 'finished'">
        This game has finished. Ask the admin to reset before joining.
      </p>
      <form v-else @submit.prevent="handleJoin">
        <input v-model="name" placeholder="Your name" maxlength="30" />
        <button type="submit">Join</button>
      </form>
      <p v-if="joinError" class="error">{{ joinError }}</p>
    </div>

    <!-- Joined, waiting in lobby -->
    <div v-else-if="gameState.status === 'lobby'">
      <p>Waiting for the admin to start the game...</p>
      <h3>Players ({{ players.length }}/10)</h3>
      <ul>
        <li v-for="p in players" :key="p.id">{{ p.name }}</li>
      </ul>
    </div>

    <!-- Active question -->
    <div v-else-if="gameState.status === 'active' && currentQuestion">
      <p>Question {{ gameState.current_index + 1 }} / {{ questions.length }}</p>

      <div v-if="!hasAnswered">
        <h2>{{ currentQuestion.question }}</h2>
        <button
          v-for="(answer, i) in currentQuestion.answers"
          :key="i"
          @click="handleAnswer(i)"
        >
          {{ answer }}
        </button>
      </div>

      <div v-else>
        <p v-if="lastResult?.correct">Correct!</p>
        <p v-else>Not quite. Correct answer: {{ currentQuestion.answers[currentQuestion.correctIndex] }}</p>
        <p>Your score: {{ player.score }}</p>
        <p>Waiting for the next question...</p>
      </div>
    </div>

    <!-- Finished -->
    <div v-else-if="gameState.status === 'finished'">
      <h2>Final scores</h2>
      <ol>
        <li v-for="p in sortedPlayers" :key="p.id">{{ p.name }} — {{ p.score }}</li>
      </ol>
    </div>
  </div>
</template>

<style scoped>
.page {
  max-width: 480px;
  margin: 2rem auto;
  font-family: sans-serif;
  text-align: center;
}
button {
  display: block;
  width: 100%;
  margin: 0.5rem 0;
  padding: 0.75rem;
  font-size: 1rem;
}
.error {
  color: red;
}
</style>
