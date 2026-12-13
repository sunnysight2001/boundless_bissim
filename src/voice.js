// Sarvam text-to-speech: one MP3 clip per scene, saved under DATA_DIR/audio and served from /audio.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// The key lives only in the server's environment (Render → Environment), never in the game data.
function sarvamKey() { return process.env.SARVAM_API_KEY || ''; }

async function speak(settings, text, dir) {
  const key = sarvamKey(settings);
  if (!key) throw new Error('No Sarvam API key set.');
  const body = {
    text: text.slice(0, 2400),
    language_code: settings.narrationLanguage === 'hinglish' ? 'hi-IN' : 'en-IN',
    model: settings.sarvamModel || 'bulbul:v3',
    speaker: settings.sarvamSpeaker || 'priya',
    pace: Number(settings.sarvamPace || 1.0),
    output_audio_codec: 'mp3',
    speech_sample_rate: 24000,
  };
  const hash = crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 16);
  const file = path.join(dir, `${hash}.mp3`);
  if (fs.existsSync(file)) return path.basename(file);
  // With a database, clips are kept there too (a free host's disk is wiped on restart): reuse a saved clip.
  const store = require('./store');
  const saved = await store.loadAudio(path.basename(file)).catch(() => null);
  if (saved) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, saved); return path.basename(file); }
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST', headers: { 'api-subscription-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Sarvam error ${res.status}: ${(out.error && out.error.message) || 'request failed'}`);
  const b64 = (out.audios || [])[0];
  if (!b64) throw new Error('Sarvam returned no audio.');
  fs.mkdirSync(dir, { recursive: true });
  const buf = Buffer.from(b64, 'base64');
  fs.writeFileSync(file, buf);
  await require('./store').saveAudio(path.basename(file), buf).catch(e => console.error('Could not keep the clip in the database:', e.message));
  return path.basename(file);
}

// Returns an array of clip file names (or null where a clip failed), plus any error.
async function speakAll(settings, scenes, dir) {
  const clips = []; let error = null;
  for (const s of scenes) {
    try { clips.push(await speak(settings, s, dir)); } catch (e) { clips.push(null); error = error || e.message; }
  }
  return { clips, error };
}

module.exports = { speak, speakAll, sarvamKey };
