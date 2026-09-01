<script setup>
import { ref, computed, onMounted, watchEffect } from 'vue'
import { useAuth0 } from '@auth0/auth0-vue'
import { useGame } from '../composables/useGame.js'
import { loadQuestions } from '../questions.js'
import TokenDebugBlock from '../components/TokenDebugBlock.vue'

const { gameState, players, ready, join, leaveGame, submitAnswer, getStoredPlayer, clearStoredPlayer } =
  useGame()
const { loginWithRedirect, logout, isAuthenticated, isLoading, user, idTokenClaims, getAccessTokenSilently } =
  useAuth0()

const name = ref('')
const joinError = ref('')
const storedId = ref(getStoredPlayer()?.id ?? null)
const questions = ref([])
const autoJoining = ref(false)
const loggingOut = ref(false)
const awaitingConfirmation = ref(false)

const ANONYMOUS_SESSION_KEY = 'quiz_anonymous_session'
const anonymousSessionToken = ref('')
const anonymousAccessToken = ref('')

function getStoredAnonymousSession() {
  try {
    const raw = localStorage.getItem(ANONYMOUS_SESSION_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function clearStoredAnonymousSession() {
  localStorage.removeItem(ANONYMOUS_SESSION_KEY)
  anonymousSessionToken.value = ''
  anonymousAccessToken.value = ''
}

// Beta feature — requires Anonymous Sessions enabled on the tenant, the SPA
// application, and the API (resource server), plus a client grant with
// subject_type "anonymous_user". See:
// https://auth0.com/docs/manage-users/sessions/anonymous-sessions
async function createAnonymousSession(playerName) {
  try {
    const res = await fetch(`https://${import.meta.env.VITE_AUTH0_DOMAIN}/anonymous/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Needed so the browser keeps the anonymous session cookie Auth0 sets
      // in the response — that cookie is what /authorize picks up later to
      // transfer this session's data when the guest saves their profile.
      credentials: 'include',
      body: JSON.stringify({
        client_id: import.meta.env.VITE_AUTH0_CLIENT_ID,
        audience: import.meta.env.VITE_AUTH0_AUDIENCE,
        scope: import.meta.env.VITE_AUTH0_SCOPE,
        metadata: { name: playerName },
      }),
    })
    if (!res.ok) throw new Error(`anonymous session request failed (${res.status})`)
    const data = await res.json()
    anonymousSessionToken.value = data.session_token
    anonymousAccessToken.value = data.access_token
    localStorage.setItem(
      ANONYMOUS_SESSION_KEY,
      JSON.stringify({ session_token: data.session_token, access_token: data.access_token }),
    )
  } catch (e) {
    // Best-effort only — a guest can still play without an anonymous session.
    console.warn('Could not create an anonymous session:', e.message)
  }
}

onMounted(async () => {
  questions.value = await loadQuestions()

  if (storedId.value && !isAuthenticated.value) {
    const stored = getStoredAnonymousSession()
    if (stored) {
      anonymousSessionToken.value = stored.session_token
      anonymousAccessToken.value = stored.access_token
    }
  }
})

const player = computed(() => players.value.find((p) => p.id === storedId.value) ?? null)

watchEffect(async () => {
  if (isLoading.value || !isAuthenticated.value || storedId.value || autoJoining.value || loggingOut.value)
    return
  if (gameState.status === 'finished') return
  autoJoining.value = true
  try {
    const p = await join(user.value.name)
    awaitingConfirmation.value = true
    storedId.value = p.id
  } catch (e) {
    joinError.value = e.message
  } finally {
    autoJoining.value = false
  }
})

function forgetLocalPlayer() {
  storedId.value = null
  awaitingConfirmation.value = false
  clearStoredPlayer()
  clearStoredAnonymousSession()
}

// Once our own join is echoed back via realtime, stop treating "not found
// yet" as a signal that the player was removed.
watchEffect(() => {
  if (player.value) awaitingConfirmation.value = false
})

// If a previously-confirmed player disappears from the shared list (removed
// by the admin, or the game was reset while we were away), the stored id is
// now stale — forget it locally so the join screen shows again instead of
// getting stuck on "Signing you in...".
watchEffect(() => {
  if (!ready.value || !storedId.value || player.value || awaitingConfirmation.value) return
  forgetLocalPlayer()
})

async function endAnonymousSession() {
  try {
    await fetch(`https://${import.meta.env.VITE_AUTH0_DOMAIN}/anonymous/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ client_id: import.meta.env.VITE_AUTH0_CLIENT_ID }),
    })
  } catch (e) {
    console.warn('Could not end anonymous session:', e.message)
  }
}

// Kick off Universal Login while the anonymous session cookie is still set —
// Auth0 reads it on the /authorize request and (via a pre-user-registration /
// post-login Action configured on the tenant) transfers the anonymous
// session's metadata onto the new/existing account. See:
// https://auth0.com/docs/manage-users/sessions/anonymous-sessions#transfer-anonymous-sessions-data-to-user%E2%80%99s-metadata
function saveProfile() {
  loginWithRedirect({ authorizationParams: { screen_hint: 'signup' } })
}

// Once the guest has authenticated (e.g. via "Save my profile"), the
// anonymous session is redundant — Auth0 doesn't invalidate it on its own.
watchEffect(async () => {
  if (!isAuthenticated.value || !anonymousAccessToken.value) return
  await endAnonymousSession()
  clearStoredAnonymousSession()
})

async function handleLogout() {
  loggingOut.value = true
  await leaveGame(storedId.value)
  storedId.value = null

  if (isAuthenticated.value) {
    clearStoredAnonymousSession()
    await logout({ logoutParams: { returnTo: window.location.origin } })
    return
  }

  if (anonymousSessionToken.value) {
    await endAnonymousSession()
  }
  clearStoredAnonymousSession()
}

const debugOpen = ref(false)
const idTokenRaw = ref('')
const accessTokenRaw = ref('')

async function openDebugPanel() {
  if (isAuthenticated.value) {
    idTokenRaw.value = idTokenClaims.value?.__raw ?? ''
    try {
      accessTokenRaw.value = await getAccessTokenSilently()
    } catch (e) {
      accessTokenRaw.value = `error: ${e.message}`
    }
  } else {
    idTokenRaw.value = anonymousSessionToken.value
    accessTokenRaw.value = anonymousAccessToken.value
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
  const trimmedName = name.value.trim()
  try {
    const p = await join(trimmedName)
    awaitingConfirmation.value = true
    storedId.value = p.id
  } catch (e) {
    joinError.value = e.message
    return
  }
  await createAnonymousSession(trimmedName)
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

    <div v-if="player && (isAuthenticated || anonymousAccessToken)" class="account-actions">
      <button v-if="!isAuthenticated && anonymousAccessToken" class="btn-logout" @click="saveProfile">
        Save my profile
      </button>
      <button class="btn-logout" @click="openDebugPanel">Debug</button>
      <button class="btn-logout" @click="handleLogout">
        {{ isAuthenticated ? 'Logout' : 'Leave game' }}
      </button>
    </div>

    <div v-if="debugOpen" class="debug-overlay" @click.self="debugOpen = false">
      <aside class="debug-panel">
        <div class="debug-panel-header">
          <h3>Token debug</h3>
          <button class="btn-close" @click="debugOpen = false">✕</button>
        </div>

        <TokenDebugBlock :label="isAuthenticated ? 'ID Token' : 'Session Token'" :token="idTokenRaw" />
        <TokenDebugBlock label="Access Token" :token="accessTokenRaw" />
      </aside>
    </div>
  </div>
</template>
