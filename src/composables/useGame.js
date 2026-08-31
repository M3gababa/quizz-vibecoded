import { reactive, ref } from 'vue'
import { supabase } from '../supabase'

const MAX_PLAYERS = 10
const STORAGE_KEY = 'quiz_player'

const gameState = reactive({ status: 'lobby', current_index: -1, question_order: null })
const players = ref([])
const ready = ref(false)

let initialized = false

function shuffle(array) {
  const arr = [...array]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

async function init() {
  if (initialized) return
  initialized = true

  const { data: gs } = await supabase.from('game_state').select('*').eq('id', 1).single()
  if (gs) Object.assign(gameState, gs)

  const { data: ps } = await supabase.from('players').select('*').order('created_at')
  if (ps) players.value = ps

  supabase
    .channel('game-changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'game_state' },
      (payload) => {
        if (payload.new) Object.assign(gameState, payload.new)
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'players' },
      (payload) => {
        if (payload.eventType === 'INSERT') {
          players.value = [...players.value, payload.new]
        } else if (payload.eventType === 'UPDATE') {
          players.value = players.value.map((p) => (p.id === payload.new.id ? payload.new : p))
        } else if (payload.eventType === 'DELETE') {
          players.value = players.value.filter((p) => p.id !== payload.old.id)
        }
      },
    )
    .subscribe()

  ready.value = true
}

function getStoredPlayer() {
  const raw = localStorage.getItem(STORAGE_KEY)
  return raw ? JSON.parse(raw) : null
}

function clearStoredPlayer() {
  localStorage.removeItem(STORAGE_KEY)
}

async function join(name) {
  if (players.value.length >= MAX_PLAYERS) {
    throw new Error('Game is full (10 players max).')
  }

  const { data, error } = await supabase
    .from('players')
    .insert({ name })
    .select()
    .single()

  if (error) throw error

  localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: data.id, name: data.name }))
  return data
}

async function removePlayer(playerId) {
  await supabase.from('players').delete().eq('id', playerId)
}

async function leaveGame(playerId) {
  await removePlayer(playerId)
  clearStoredPlayer()
}

async function submitAnswer(player, currentIndex, answerIndex, correctIndex) {
  const current = players.value.find((p) => p.id === player.id)
  if (!current || current.last_answered_index === currentIndex) return

  const isCorrect = answerIndex === correctIndex
  const newScore = current.score + (isCorrect ? 1 : 0)

  // Optimistic local update so the player sees feedback instantly; the
  // realtime echo will arrive shortly after and confirm the same values.
  players.value = players.value.map((p) =>
    p.id === player.id
      ? {
          ...p,
          score: newScore,
          last_answered_index: currentIndex,
          last_answer_choice: answerIndex,
        }
      : p,
  )

  await supabase
    .from('players')
    .update({
      score: newScore,
      last_answered_index: currentIndex,
      last_answer_choice: answerIndex,
    })
    .eq('id', player.id)

  return isCorrect
}

async function startGame(totalQuestions) {
  const question_order = shuffle(Array.from({ length: totalQuestions }, (_, i) => i))
  await supabase
    .from('game_state')
    .update({ status: 'active', current_index: 0, question_order })
    .eq('id', 1)
}

async function nextQuestion(totalQuestions) {
  const next = gameState.current_index + 1
  if (next >= totalQuestions) {
    await supabase.from('game_state').update({ status: 'finished' }).eq('id', 1)
  } else {
    await supabase
      .from('game_state')
      .update({ status: 'active', current_index: next })
      .eq('id', 1)
  }
}

async function resetGame() {
  await supabase.from('players').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  await supabase
    .from('game_state')
    .update({ status: 'lobby', current_index: -1, question_order: null })
    .eq('id', 1)
  clearStoredPlayer()
}

export function useGame() {
  init()
  return {
    gameState,
    players,
    ready,
    join,
    leaveGame,
    removePlayer,
    submitAnswer,
    startGame,
    nextQuestion,
    resetGame,
    getStoredPlayer,
    clearStoredPlayer,
  }
}
