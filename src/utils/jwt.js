export function decodeBase64Url(segment) {
  try {
    return JSON.parse(atob(segment.replace(/-/g, '+').replace(/_/g, '/')))
  } catch {
    return null
  }
}

// Decodes the payload of a JWT (header.payload.signature).
export function decodeJwt(token) {
  const payload = token?.split('.')[1]
  return payload ? decodeBase64Url(payload) : null
}
