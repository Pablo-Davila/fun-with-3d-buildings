// Speech to text for the mic button (client/scene/voice.js): the recorded audio goes to OpenAI's
// transcription endpoint with OPENAI_API_KEY, which stays on the server (.env or Vercel settings).
// TRANSCRIBE_MODEL picks the model (default gpt-4o-transcribe).
export const MAX_AUDIO_BYTES = 4_000_000;  // under Vercel's 4.5 MB request limit; minutes of speech
const AUDIO = /^audio\/(webm|ogg|mp4|mpeg|mp3|wav|x-wav|m4a|x-m4a|aac)$/;
const EXTENSION = { webm: 'webm', ogg: 'ogg', mp4: 'mp4', mpeg: 'mp3', mp3: 'mp3', wav: 'wav', 'x-wav': 'wav', m4a: 'm4a', 'x-m4a': 'm4a', aac: 'm4a' };

// Returns [status, body] like decideScene. `audio` is the raw bytes, `type` the request's content type.
export async function transcribe(audio, type, { key = process.env.OPENAI_API_KEY, model = process.env.TRANSCRIBE_MODEL || 'gpt-4o-transcribe', request = fetch } = {}) {
  if (!key) return [503, { error: 'Voice input needs OPENAI_API_KEY on the server.' }];
  const mime = String(type ?? '').split(';')[0].trim().toLowerCase();
  if (!AUDIO.test(mime)) return [415, { error: 'Expected audio.' }];
  if (!audio?.length) return [400, { error: 'No audio.' }];
  if (audio.length > MAX_AUDIO_BYTES) return [413, { error: 'Recording too long.' }];
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mime }), 'speech.' + EXTENSION[mime.slice(6)]);
  form.append('model', model);
  form.append('response_format', 'json');
  form.append('prompt', "A page of a children's story, read aloud.");
  const response = await request('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: form, signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) return [502, { error: 'Transcription failed (HTTP ' + response.status + ').' }];
  const { text } = await response.json();
  return [200, { text: String(text ?? '').trim() }];
}
