<script setup>
import { ref, computed } from 'vue'
import { decodeBase64Url } from '../utils/jwt.js'

const props = defineProps({
  label: { type: String, required: true },
  token: { type: String, default: '' },
})

const showDecoded = ref(false)
const copied = ref(false)

// A JWT is header.payload.signature — anything else (e.g. an opaque access
// token issued when no `audience` is configured) can't be decoded.
const parts = computed(() => {
  const p = props.token.split('.')
  return p.length === 3 ? p : null
})

const isOpaque = computed(() => parts.value === null)

function decodeSegment(segment) {
  const decoded = decodeBase64Url(segment)
  return decoded ? JSON.stringify(decoded, null, 2) : null
}

const header = computed(() => (parts.value ? decodeSegment(parts.value[0]) : null))
const payload = computed(() => (parts.value ? decodeSegment(parts.value[1]) : null))
const signature = computed(() => (parts.value ? parts.value[2] : null))

function highlightJson(json) {
  if (!json) return ''
  const escaped = json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return escaped.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
    (match) => {
      let cls = 'json-number'
      if (/^"/.test(match)) {
        cls = /:$/.test(match) ? 'json-key' : 'json-string'
      } else if (/true|false/.test(match)) {
        cls = 'json-boolean'
      } else if (/null/.test(match)) {
        cls = 'json-null'
      }
      return `<span class="${cls}">${match}</span>`
    },
  )
}

const headerHtml = computed(() => highlightJson(header.value))
const payloadHtml = computed(() => highlightJson(payload.value))

async function copy() {
  await navigator.clipboard.writeText(props.token)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}
</script>

<template>
  <div class="debug-token-block">
    <div class="debug-token-header">
      <strong>{{ label }}</strong>
      <div class="debug-token-actions">
        <button
          class="btn-chip"
          :disabled="isOpaque"
          :title="isOpaque ? 'Opaque token — nothing to decode' : ''"
          @click="showDecoded = !showDecoded"
        >
          {{ showDecoded ? 'Show encoded' : 'Show decoded' }}
        </button>
        <button class="btn-chip" @click="copy">{{ copied ? 'Copied!' : 'Copy' }}</button>
      </div>
    </div>

    <div v-if="isOpaque" class="debug-token-value opaque">{{ token }}</div>

    <div v-else-if="showDecoded" class="jwt-decoded">
      <div class="jwt-segment jwt-header">
        <div class="jwt-segment-label">Header</div>
        <pre v-html="headerHtml"></pre>
      </div>
      <div class="jwt-segment jwt-payload">
        <div class="jwt-segment-label">Payload</div>
        <pre v-html="payloadHtml"></pre>
      </div>
      <div class="jwt-segment jwt-signature">
        <div class="jwt-segment-label">Signature (not decodable)</div>
        <pre>{{ signature }}</pre>
      </div>
    </div>

    <div v-else class="debug-token-value encoded"><span class="jwt-header">{{ parts[0] }}</span><span class="jwt-dot">.</span><span class="jwt-payload">{{ parts[1] }}</span><span class="jwt-dot">.</span><span class="jwt-signature">{{ parts[2] }}</span></div>
  </div>
</template>
