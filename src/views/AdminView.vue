<script setup>
import { ref, computed, onMounted, watch, watchEffect } from 'vue'
import { useAuth0 } from '@auth0/auth0-vue'
import { useGame } from '../composables/useGame.js'
import { loadQuestions } from '../questions.js'
import { decodeJwt } from '../utils/jwt.js'
import TokenDebugBlock from '../components/TokenDebugBlock.vue'

const ADMIN_PERMISSION = 'quizz:admin'

const { gameState, players, startGame, nextQuestion, resetGame, removePlayer } = useGame()
const { isAuthenticated, isLoading, loginWithRedirect, logout, getAccessTokenSilently, idTokenClaims } =
  useAuth0()

const questions = ref([])
const showAnswer = ref(false)
const checkingPermission = ref(true)
const isAdmin = ref(false)

onMounted(async () => {
  questions.value = await loadQuestions()
})

watchEffect(async () => {
  if (isLoading.value) return
  if (!isAuthenticated.value) {
    isAdmin.value = false
    checkingPermission.value = false
    return
  }
  checkingPermission.value = true
  try {
    const accessToken = await getAccessTokenSilently()
    const claims = decodeJwt(accessToken)
    isAdmin.value = Array.isArray(claims?.permissions) && claims.permissions.includes(ADMIN_PERMISSION)
  } catch {
    isAdmin.value = false
  } finally {
    checkingPermission.value = false
  }
})

async function handleAdminLogout() {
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

watch(() => gameState.current_index, () => {
  showAnswer.value = false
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

async function handleRemovePlayer(player) {
  if (confirm(`Remove ${player.name} from the game?`)) {
    await removePlayer(player.id)
  }
}
</script>

<template>
  <div class="app-shell">
    <img src="/images/logo.png" alt="Quizz logo" class="logo" />
    <h1 class="app-title">Quizz Admin</h1>

    <div v-if="isLoading || checkingPermission" class="card admin-card">
      <p>Checking access...</p>
    </div>

    <div v-else-if="!isAuthenticated" class="card admin-card">
      <p>You must log in to access the admin panel.</p>
      <button class="btn btn-primary" @click="loginWithRedirect()">Login</button>
    </div>

    <div v-else-if="!isAdmin" class="card admin-card">
      <p>Your account doesn't have admin access.</p>
      <button class="btn btn-secondary" @click="handleAdminLogout">Logout</button>
    </div>

    <div v-else class="card admin-card">
      <p>
        Status: <strong>{{ gameState.status }}</strong>
      </p>

      <div class="controls">
        <button
          v-if="gameState.status === 'lobby'"
          class="btn btn-primary"
          :disabled="players.length === 0"
          @click="startGame(questions.length)"
        >
          Start Game
        </button>
        <button
          v-if="gameState.status === 'active'"
          class="btn btn-primary"
          @click="nextQuestion(questions.length)"
        >
          {{ isLastQuestion ? 'Finish Game' : 'Next Question' }}
        </button>
        <button class="btn btn-danger" @click="handleReset">Reset Game</button>
      </div>

      <div v-if="gameState.status === 'active' && currentQuestion" class="current-question">
        <h3>Question {{ gameState.current_index + 1 }} / {{ questions.length }}</h3>
        <p>{{ currentQuestion.question }}</p>

        <button class="btn btn-primary" @click="showAnswer = !showAnswer">
          {{ showAnswer ? 'Hide Answer' : 'Answer' }}
        </button>
        <div v-if="showAnswer">
          <p class="revealed-answer">
            {{ currentQuestion.answers[currentQuestion.correctIndex] }}
          </p>
          <p v-if="currentQuestion.details" class="revealed-details">
            {{ currentQuestion.details }}
          </p>
        </div>

        <p>Answered: {{ answeredCount }} / {{ players.length }}</p>
      </div>

      <h3>Players ({{ players.length }}/10)</h3>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Score</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in sortedPlayers" :key="p.id">
            <td>{{ p.name }}</td>
            <td>{{ p.score }}</td>
            <td class="remove-cell">
              <button class="btn-remove" @click="handleRemovePlayer(p)">Remove</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="isAdmin" class="account-actions">
      <button class="btn-logout" @click="openDebugPanel">Debug</button>
      <button class="btn-logout" @click="handleAdminLogout">Logout</button>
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

<style scoped>
.admin-card {
  max-width: 620px;
  text-align: left;
}

.controls {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}

.controls .btn {
  width: auto;
  flex: 1 1 auto;
  margin: 0;
}

.current-question {
  background: #f6f0fc;
  border-radius: 12px;
  padding: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.current-question .btn {
  width: auto;
  margin: 0.25rem 0;
}

.revealed-answer {
  font-weight: 700;
  color: var(--color-success);
  margin-bottom: 0.25rem;
}

.revealed-details {
  font-size: 0.9rem;
  color: var(--color-text);
  opacity: 0.8;
  font-style: italic;
}

table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 0.5rem;
}

th,
td {
  text-align: left;
  border-bottom: 1px solid #e6dcf5;
  padding: 0.5rem 0.25rem;
}

.remove-cell {
  text-align: right;
}

.btn-remove {
  background: transparent;
  border: 1px solid var(--color-danger);
  color: var(--color-danger);
  border-radius: 8px;
  padding: 0.25rem 0.6rem;
  font-size: 0.8rem;
  font-family: inherit;
  cursor: pointer;
}

.btn-remove:hover {
  background: var(--color-danger);
  color: #fff;
}
</style>
