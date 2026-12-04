const express = require('express');
const { chat, chatJSON, AIError } = require('../services/openrouter');
const router = express.Router();

const LIMITS = { request: 4000, text: 12000 };
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function opts(body) {
  return {
    type: str(body.type, 40) || 'email',
    tone: str(body.tone, 40) || 'professional',
    language: str(body.language, 40) || 'English',
    length: str(body.length, 20) || 'medium',
    answers: str(body.answers, 2000)
  };
}

function writingPrompt(request, o, extra = '') {
  return `Write a ${o.type} for this situation:
"""${request}"""
${o.answers ? `Extra details from the user:\n${o.answers}\n` : ''}
Tone: ${o.tone}
Language: ${o.language}
Length: ${o.length} (short = ~80 words, medium = ~150, long = ~300)
Include a subject line if it is an email. Use [placeholders] for any missing names, dates or facts.
${extra}`;
}

const wrap = (fn) => async (req, res) => {
  try { res.json(await fn(req.body || {})); }
  catch (e) {
    const known = e instanceof AIError;
    if (!known) console.error('Unexpected error:', e.message);
    res.status(known ? e.status : 500).json({ error: known ? e.message : 'Something went wrong. Please try again.' });
  }
};
const bad = (msg) => { throw new AIError(msg, 400); };

router.post('/generate', wrap(async (b) => {
  const request = str(b.topic, LIMITS.request);
  if (!request) bad('Please describe what you want to write.');
  return { text: await chat(writingPrompt(request, opts(b))) };
}));

router.post('/versions', wrap(async (b) => {
  const request = str(b.topic, LIMITS.request);
  if (!request) bad('Please describe what you want to write.');
  const o = opts(b);
  const count = Math.min(Math.max(parseInt(b.count) || 3, 2), 3);
  const prompt = writingPrompt(request, o,
    `Produce ${count} clearly different versions (different structure, wording and approach).
Return a JSON array of ${count} strings, one complete ${o.type} per string.`);
  const arr = await chatJSON(prompt);
  const versions = (Array.isArray(arr) ? arr : arr.versions || []).filter((v) => typeof v === 'string' && v.trim());
  if (!versions.length) throw new AIError('The AI returned no versions. Please try again.', 502);
  return { versions };
}));

router.post('/questions', wrap(async (b) => {
  const request = str(b.topic, LIMITS.request);
  if (!request) bad('Please describe what you want to write.');
  const arr = await chatJSON(`A user wants help writing: """${request}"""
Ask clarification questions ONLY if essential information is missing (max 4, short).
If the request already has enough detail, return an empty array.
Return a JSON array of question strings.`);
  const questions = (Array.isArray(arr) ? arr : arr.questions || []).filter((q) => typeof q === 'string').slice(0, 4);
  return { questions };
}));

router.post('/improve', wrap(async (b) => {
  const text = str(b.text, LIMITS.text);
  if (!text) bad('Please provide some text first.');
  const o = opts(b);
  const action = str(b.action, 20);
  const tasks = {
    grammar: 'Correct grammar, spelling and punctuation only. Keep wording, meaning and tone as they are.',
    rewrite: `Rewrite and improve the text so it is clearer and more ${o.tone}. Keep the original meaning and facts.`,
    translate: `Translate the text into ${o.language}. Keep the formatting and tone.`
  };
  if (!tasks[action]) bad('Unknown action.');
  return { text: await chat(`${tasks[action]}\nReturn only the resulting text.\n\nTEXT:\n"""${text}"""`, { temperature: 0.3 }) };
}));

module.exports = router;
