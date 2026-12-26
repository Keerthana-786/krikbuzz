/** Text helpers for spoken questions and answers. No browser APIs here, so they run under Node tests. */

const LIMIT = 300 // the same limit as the question box and the server

/** Adds what was heard to anything already typed. */
export function joinSpoken(typed, heard) {
  return [typed.trim(), heard.trim()].filter(Boolean).join(' ').slice(0, LIMIT)
}

/** Rewrites an answer the way a commentator would say it. The words and numbers stay the same. */
export function speakable(text) {
  return text
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\b(\d{1,3})\/(10|\d)\b/g, '$1 for $2') // 148/3 would be read as a fraction or a date
    .replace(/\n+/g, '. ')
    .replace(/([.!?:])\s*\./g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Chrome stops long speech after about 15 seconds, so an answer is spoken sentence by sentence. */
export function sentences(text) {
  return (speakable(text).match(/.+?(?:[.!?](?=\s|$)|$)/g) || []).map((s) => s.trim()).filter(Boolean)
}

/** What to tell someone when speech recognition stops, by the error code the browser gives. */
export function dictationError(code) {
  return (
    {
      'not-allowed': 'Microphone access is blocked. Allow it in your browser’s site settings, or type your question.',
      'service-not-allowed': 'This browser has speech recognition switched off. You can type your question.',
      'audio-capture': 'No microphone was found. Connect one, or type your question.',
      'no-speech': 'Nothing was heard. Press the microphone and try again.',
      network: 'The browser’s speech service could not be reached. You can type your question.',
      'language-not-supported': 'Speech recognition does not support this browser’s language. You can type your question.',
    }[code] || 'Speech recognition stopped working. You can type your question.'
  )
}
