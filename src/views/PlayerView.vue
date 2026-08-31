<script setup>
import { ref, computed, onMounted, watchEffect } from 'vue'
import { useAuth0 } from '@auth0/auth0-vue'
import { useGame } from '../composables/useGame.js'
import { loadQuestions } from '../questions.js'
import TokenDebugBlock from '../components/TokenDebugBlock.vue'

const { gameState, players, join, submitAnswer, getStoredPlayer, clearStoredPlayer } = useGame()
const { loginWithRedirect, logout, isAuthenticated, isLoading, user, idTokenClaims, getAccessTokenSilently } =
  useAuth0()

const name = ref('')
const joinError = ref('')
const storedId = ref(getStoredPlayer()?.id ?? null)
const questions = ref([])
const autoJoining = ref(false)
const loggingOut = ref(false)

onMounted(async () => {
  questions.value = await loadQuestions()
})

const player = computed(() => players.value.find((p) => p.id === storedId.value) ?? null)

watchEffect(async () => {
  if (isLoading.value || !isAuthenticated.value || storedId.value || autoJoining.value || loggingOut.value)
    return
  if (gameState.status === 'finished') return
  autoJoining.value = true
  try {
    const p = await join(user.value.name)
    storedId.value = p.id
  } catch (e) {
    joinError.value = e.message
  } finally {
    autoJoining.value = false
  }
})

async function handleLogout() {
  loggingOut.value = true
  clearStoredPlayer()
  storedId.value = null
  await logout({ logoutParams: { returnTo: window.location.origin } })
}

const debugOpen = ref(false)
const idTokenRaw = ref('')
const accessTokenRaw = ref('')

async function openDebugPanel() {
  idTokenRaw.value = idTokenClaims.value?.__raw ?? ''
  try {
    accessTokenRaw.value = await getAccessTokenSilently()
  } catch (e) {
    accessTokenRaw.value = `error: ${e.message}`
  }
  debugOpen.value = true
}

const currentQuestion = computed(() => {
  const idx = gameState.question_order?.[gameState.current_index]
  return idx != null ? questions.value[idx] ?? null : null
})

const hasAnswered = computed(
  () => player.value && player.value.last_answered_index === gameState.current_index,
)

const selectedIndex = computed(() => player.value?.last_answer_choice ?? -1)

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
  await submitAnswer(
    player.value,
    gameState.current_index,
    answerIndex,
    currentQuestion.value.correctIndex,
  )
}

function answerClass(i) {
  if (!hasAnswered.value) return ''
  if (i === currentQuestion.value.correctIndex) return 'correct'
  if (i === selectedIndex.value) return 'wrong'
  return ''
}
</script>

<template>
  <div class="app-shell">
    <img src="/images/logo.png" alt="Quizz logo" class="logo" />
    <h1 class="app-title">Quizz Time!</h1>

    <!-- Not joined yet -->
    <div v-if="!player" class="card">
      <p v-if="gameState.status === 'finished'">
        This game has finished. Ask the admin to reset before joining.
      </p>
      <template v-else-if="isLoading || autoJoining || storedId">
        <p>Signing you in...</p>
      </template>
      <template v-else>
        <button class="btn btn-primary" @click="loginWithRedirect()">
          Login to join the game
        </button>
        <p class="join-divider">or</p>
        <form @submit.prevent="handleJoin">
          <input v-model="name" type="text" placeholder="Your name" maxlength="30" />
          <button type="submit" class="btn btn-secondary">Join as guest</button>
        </form>
      </template>
      <p v-if="joinError" class="error">{{ joinError }}</p>
    </div>

    <!-- Joined, waiting in lobby -->
    <div v-else-if="gameState.status === 'lobby'" class="card">
      <p>Waiting for the host to start the game...</p>
      <h3>Players ({{ players.length }}/10)</h3>
      <ul class="player-list">
        <li v-for="p in players" :key="p.id">{{ p.name }}</li>
      </ul>
    </div>

    <!-- Active question -->
    <div v-else-if="gameState.status === 'active' && currentQuestion" class="card">
      <p>Question {{ gameState.current_index + 1 }} / {{ questions.length }}</p>
      <h2>{{ currentQuestion.question }}</h2>

      <button
        v-for="(answer, i) in currentQuestion.answers"
        :key="i"
        class="btn btn-answer"
        :class="answerClass(i)"
        :disabled="hasAnswered"
        @click="handleAnswer(i)"
      >
        {{ answer }}
      </button>

      <div v-if="hasAnswered">
        <p v-if="selectedIndex === currentQuestion.correctIndex">Correct! 🎉</p>
        <p v-else>Not quite this time.</p>
        <p>Your score: {{ player.score }}</p>
        <p>Waiting for the next question...</p>
      </div>
    </div>

    <!-- Finished -->
    <div v-else-if="gameState.status === 'finished'" class="card">
      <h2>Final scores 🏆</h2>
      <ol class="leaderboard">
        <li v-for="p in sortedPlayers" :key="p.id">
          <span>{{ p.name }}</span>
          <span>{{ p.score }}</span>
        </li>
      </ol>
    </div>

    <div v-if="player && isAuthenticated" class="account-actions">
      <button class="btn-logout" @click="openDebugPanel">Debug</button>
      <button class="btn-logout" @click="handleLogout">Logout</button>
    </div>

    <div v-if="debugOpen" class="debug-overlay" @click.self="debugOpen = false">
      <aside class="debug-panel">
        <div class="debug-panel-header">
          <h3>Token debug</h3>
          <button class="btn-close" @click="debugOpen = false">✕</button>
        </div>

        <TokenDebugBlock label="ID Token" :token="idTokenRaw" />
        <TokenDebugBlock label="Access Token" :token="accessTokenRaw" />
      </aside>
    </div>
  </div>
</template>
