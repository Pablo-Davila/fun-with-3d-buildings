// Voice input: the mic button fills the story box from speech. The browser's own speech recognition, where
// there is one, drafts the words live. With an OpenAI key on the server (/api/status `voice`), the recording
// is also sent to /api/transcribe on stop, and that transcript replaces the draft.
const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
const MAX_MS = 120000; // a page of speech; stops on its own after this
const canRecord = Boolean(globalThis.MediaRecorder && globalThis.navigator?.mediaDevices?.getUserMedia);

export function setupVoice({ button, input, onError }) {
  let server = false,
    state = 'idle',
    run = 0;
  let recognition = null,
    recorder = null,
    stream = null,
    timer = 0,
    prefix = '';

  function show(next) {
    state = next;
    button.dataset.state = next;
    const label = { idle: 'Speak this page', listening: 'Stop listening', transcribing: 'Writing down what you said…' }[
      next
    ];
    button.setAttribute('aria-label', label);
    button.title = label;
    button.setAttribute('aria-pressed', next === 'listening');
  }
  function write(text) {
    input.value = (prefix + text).slice(0, Number(input.maxLength) > 0 ? input.maxLength : undefined);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.scrollTop = input.scrollHeight;
  }
  function release() {
    clearTimeout(timer);
    recognition?.abort();
    recognition = null;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
  }

  async function start() {
    const id = ++run;
    prefix = input.value.trim() ? input.value.trimEnd() + ' ' : '';
    show('listening');
    if (server) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        if (id !== run) return;
        if (!Recognition) {
          show('idle');
          return onError('the microphone is blocked: allow it in the browser to speak a page');
        }
      }
      if (id !== run) return release();
      if (stream) {
        const chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = event => event.data.size && chunks.push(event.data);
        recorder.onstop = () =>
          finish(id, new Blob(chunks, { type: recorder?.mimeType || chunks[0]?.type || 'audio/webm' }));
        recorder.start();
      }
    }
    if (Recognition) {
      recognition = new Recognition();
      Object.assign(recognition, { continuous: true, interimResults: true, lang: navigator.language || 'en-US' });
      recognition.onresult = event => {
        if (id === run && state === 'listening')
          write(
            [...event.results]
              .map(result => result[0].transcript)
              .join('')
              .trim(),
          );
      };
      recognition.onerror = event => {
        if (id !== run || recorder || event.error === 'no-speech' || event.error === 'aborted') return;
        cancel();
        onError(
          event.error === 'not-allowed'
            ? 'the microphone is blocked: allow it in the browser to speak a page'
            : 'could not hear that, try again',
        );
      };
      // Without a recording to wait for, the browser ending recognition (e.g. after a silence) ends listening.
      recognition.onend = () => {
        if (id === run && state === 'listening' && !recorder) {
          release();
          show('idle');
        }
      };
      try {
        recognition.start();
      } catch {
        recognition = null;
      }
    }
    if (!recorder && !recognition) {
      show('idle');
      return onError(
        server || !canRecord
          ? 'voice input is not available in this browser'
          : 'voice input needs OPENAI_KEY on the server for this browser',
      );
    }
    timer = setTimeout(stop, MAX_MS);
  }

  // Stops listening; with a recording, waits for the server's transcript.
  function stop() {
    if (state !== 'listening') return;
    recognition?.stop();
    recognition = null;
    if (recorder?.state === 'recording') {
      show('transcribing');
      recorder.stop();
    } else {
      release();
      show('idle');
    }
  }

  async function finish(id, audio) {
    recorder = null;
    release();
    if (id !== run) return;
    try {
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': audio.type },
        body: audio,
      });
      const body = await response.json().catch(() => ({}));
      if (id !== run) return;
      if (!response.ok) throw Error(body.error);
      if (body.text) write(body.text);
    } catch (error) {
      // The live draft (if any) stays in the box.
      if (id === run)
        onError(
          (error.message || 'could not write down what you said') + (Recognition ? ' (kept the live draft)' : ''),
        );
    }
    if (id === run) {
      show('idle');
      input.focus();
    }
  }

  // Ends listening and drops any transcript on its way, keeping the box as it is.
  function cancel() {
    run++;
    if (recorder?.state === 'recording') {
      recorder.onstop = null;
      recorder.stop();
    }
    recorder = null;
    release();
    show('idle');
  }

  button.addEventListener('click', () => (state === 'idle' ? start() : state === 'listening' ? stop() : cancel()));
  // Typing takes the box back from the voice.
  input.addEventListener('input', event => {
    if (event.isTrusted && state !== 'idle') cancel();
  });
  // The button follows the box: off while the box is.
  new MutationObserver(() => {
    button.disabled = input.disabled;
    if (input.disabled) cancel();
  }).observe(input, { attributes: true, attributeFilter: ['disabled'] });
  button.disabled = input.disabled;
  // Shown wherever the browser can listen or record; whether the server can transcribe arrives later.
  button.hidden = !Recognition && !canRecord;
  show('idle');

  return {
    // `serverVoice`: whether /api/status says the server can transcribe.
    configure(serverVoice) {
      server = Boolean(serverVoice) && canRecord;
    },
    cancel,
    get active() {
      return state !== 'idle';
    },
  };
}
