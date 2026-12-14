// Vercel Serverless Function: POST /api/grade
// Grades a Module G (16582) essay strictly according to the Israeli Ministry of Education Winter 2020 Rubric (40 points).

const rateLimitMap = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 30;

function checkRateLimit(ip) {
  const now = Date.now();
  const entry = rateLimitMap.get(ip) || { count: 0, start: now };
  if (now - entry.start > WINDOW_MS) {
    entry.count = 0;
    entry.start = now;
  }
  entry.count += 1;
  rateLimitMap.set(ip, entry);
  return entry.count <= MAX_REQUESTS;
}

function countModuleGWords(text, excludeTitle, excludeLetter) {
  let lines = text.split(/\n/).map(l => l.trim()).filter(Boolean);
  const excludedNotes = [];
  if (excludeTitle && lines.length > 1) {
    const firstWords = lines[0].split(/\s+/).filter(Boolean);
    if (firstWords.length <= 7 && !/[.!?]$/.test(lines[0])) {
      excludedNotes.push('כותרת');
      lines = lines.slice(1);
    }
  }
  if (excludeLetter && lines.length > 0) {
    if (/^(dear\s+|hi\s*,?|hello\s*,?)/i.test(lines[0]) && lines[0].split(/\s+/).length <= 5) {
      excludedNotes.push('פנייה');
      lines = lines.slice(1);
    }
    if (lines.length > 0 && /^(yours|love|sincerely|best regards|regards)/i.test(lines[lines.length - 1]) && lines[lines.length - 1].split(/\s+/).length <= 4) {
      excludedNotes.push('חתימה');
      lines = lines.slice(0, -1);
    }
  }
  const body = lines.join(' ');
  const words = body.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || [];
  return { count: words.length, excludedNotes };
}

function getLengthDeductionG(wordCount) {
  if (wordCount >= 120) return 0;
  if (wordCount >= 110) return 2;
  if (wordCount >= 100) return 4;
  if (wordCount >= 90) return 8;
  if (wordCount >= 80) return 12;
  if (wordCount >= 70) return 16;
  if (wordCount >= 60) return 18;
  if (wordCount >= 50) return 20;
  return 40;
}

function clamp(val, min, max) {
  const n = Math.round(Number(val));
  if (Number.isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
}

const SYSTEM_RUBRIC_PROMPT = `You are a strict, calibrated senior Israeli Bagrut examiner grading a 5-unit English Module G (16582) composition according to the official Israeli Ministry of Education Writing Rubric (Winter 2020, 40 points total).

CRITICAL GRADING RULES (FOLLOW STRICTLY):
- Evaluate the essay ON MERIT as if it were the right length (General Comment #5). DO NOT apply length deductions yourself; the server calculates exact word count and length deductions deterministically.
- In-between grades are allowed (e.g. 7 out of 8, 13 out of 16).
- Be realistic and calibrated like a real Ministry of Education marker — do NOT inflate grades out of politeness.

THE 4 CRITERIA (40 POINTS MERIT TOTAL):
1. CONTENT AND ORGANIZATION (0 to 8 points — bands: 8 / 5 / 2 / 0):
   - Full (8): fully on topic (if a prompt is provided; otherwise internally coherent with a clear main idea and supporting details), all elements addressed, well organized and coherent.
   - Partial (5): partially developed, missing opinion when required, wrong tense for task, or contradicts own opinion.
   - Deduct up to 50% (max 4 pts) for organization issues: list form, letter format in non-letter task, irrelevant "Hi, my name is / I am 17 years old" opening, whole ideas repeated, no introduction and/or conclusion, disorganized.
   - Zero (0) for entire task if totally unrelated to provided topic or completely incomprehensible.

2. VOCABULARY (0 to 10 points — bands: 10 / 6 / 3 / 0):
   - Full (10): varied and rich vocabulary including productive Band 3 / low-frequency words, appropriate chunks/phrases (phrasal verbs, collocations), correct connectors, appropriate register.
   - Partial (6): basic appropriate vocabulary, partial connectors, occasional inappropriate register.
   - Deduct up to 3 points for repeated basic vocabulary (e.g., "very", "much", "good" over and over).
   - Deduct up to 3 points for slang or informal abbreviations (e.g., "4U", "BTW", "gonna", "u").

3. LANGUAGE USE (0 to 16 points — bands: 16 / 10 / 5 / 0):
   - Basic tenses (present/past/future simple & progressive), modals, parts of speech, determiners, singular/plural, word order, pronouns & prepositions.
   - ADVANCED LANGUAGE STRUCTURES: passive, conditionals, inversions, verb complements (gerunds/infinitives), relative clauses, reported/indirect speech, indirect questions, perfect tenses, temporal clauses, complex sentence structures.
   - Students MUST correctly use a variety of AT LEAST 3 advanced structures for full marks.
   - If basic language is correct but NO advanced structures are used, deduct up to 6 points (max 10/16).

4. MECHANICS (0 to 6 points — bands: 6 / 4 / 2 / 0):
   - Spelling, punctuation, capitalization, paragraphing, no run-on sentences.
   - STRICT CAP: Maximum deduction for spelling ALONE is 3 points. More than 3 points may only be deducted if spelling errors are accompanied by punctuation, capitalization, paragraphing, or run-on errors.

OUTPUT FORMAT:
Return ONLY valid JSON matching this exact schema (all notes, warnings, titles, and descriptions MUST be in clear, natural Hebrew; exact quotes/snippets/before/after examples in English):
{
  "content": { "score": 0-8, "notes": ["..."], "warnings": ["..."] },
  "vocab": { "score": 0-10, "notes": ["..."], "warnings": ["..."] },
  "lang": { "score": 0-16, "notes": ["..."], "warnings": ["..."] },
  "mech": { "score": 0-6, "notes": ["..."], "warnings": ["..."] },
  "foundBand3": ["word1", "word2"],
  "foundConnectors": ["connector1"],
  "advDetected": [{ "name": "Passive Voice", "snippet": "exact short phrase from essay" }],
  "repeatedWords": [{ "word": "very", "count": 4 }],
  "foundSlang": ["BTW"],
  "foundMisspellings": [{ "wrong": "becouse", "right": "because" }],
  "upgrades": [
    {
      "tag": "Language Use (עד +4 נק')",
      "color": "sky",
      "title": "כותרת קצרה בעברית",
      "desc": "הסבר פרקטי בעברית",
      "before": "Optional exact weak sentence from student essay",
      "after": "Optional upgraded version in English"
    }
  ]
}
Allowed values for upgrades[].color: "rose", "sky", "emerald", "amber", "violet".`;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ip = (req.headers['x-forwarded-for'] || 'unknown').toString().split(',')[0].trim();
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: 'יותר מדי בקשות בזמן קצר. נסה שוב בעוד מספר דקות.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Missing GEMINI_API_KEY in Vercel Environment Variables.' });
  }

  try {
    const { text, optionalPrompt = '', excludeTitle = true, excludeLetter = true } = req.body || {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Missing essay text.' });
    }

    const cleanText = text.trim();
    const { count: wordCount, excludedNotes } = countModuleGWords(cleanText, excludeTitle, excludeLetter);
    const lengthDeduction = getLengthDeductionG(wordCount);
    const isZeroByLength = wordCount < 50;
    const hasCustomTopic = Boolean(optionalPrompt && optionalPrompt.trim().length > 4);

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const userMessage = [
      hasCustomTopic ? `ESSAY PROMPT GIVEN TO STUDENT:\n${optionalPrompt.trim()}\n` : 'ESSAY PROMPT: None provided (evaluate internal coherence, clear thesis/opinion, and structure).\n',
      `STUDENT ESSAY (${wordCount} countable words):\n"""\n${cleanText}\n"""`
    ].join('\n');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_RUBRIC_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: userMessage }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json'
          }
        })
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      return res.status(502).json({ error: 'Gemini Grading API error', details: errText.slice(0, 300) });
    }

    const data = await response.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const ai = JSON.parse(raw);

    const criteria = [
      {
        key: 'content',
        title: 'Content & Organization',
        heTitle: 'תוכן וארגון',
        score: clamp(ai?.content?.score, 0, 8),
        max: 8,
        notes: Array.isArray(ai?.content?.notes) ? ai.content.notes : [],
        warnings: Array.isArray(ai?.content?.warnings) ? ai.content.warnings : []
      },
      {
        key: 'vocab',
        title: 'Vocabulary',
        heTitle: 'אוצר מילים',
        score: clamp(ai?.vocab?.score, 0, 10),
        max: 10,
        notes: Array.isArray(ai?.vocab?.notes) ? ai.vocab.notes : [],
        warnings: Array.isArray(ai?.vocab?.warnings) ? ai.vocab.warnings : []
      },
      {
        key: 'lang',
        title: 'Language Use',
        heTitle: 'שימוש בשפה',
        score: clamp(ai?.lang?.score, 0, 16),
        max: 16,
        notes: Array.isArray(ai?.lang?.notes) ? ai.lang.notes : [],
        warnings: Array.isArray(ai?.lang?.warnings) ? ai.lang.warnings : []
      },
      {
        key: 'mech',
        title: 'Mechanics',
        heTitle: 'איות ומכניקה',
        score: clamp(ai?.mech?.score, 0, 6),
        max: 6,
        notes: Array.isArray(ai?.mech?.notes) ? ai.mech.notes : [],
        warnings: Array.isArray(ai?.mech?.warnings) ? ai.mech.warnings : []
      }
    ];

    const meritTotal = criteria.reduce((sum, c) => sum + c.score, 0);
    const finalScore = isZeroByLength ? 0 : Math.max(0, meritTotal - lengthDeduction);

    const upgrades = Array.isArray(ai?.upgrades) ? [...ai.upgrades] : [];
    if (lengthDeduction > 0) {
      const needed = Math.max(0, 120 - wordCount);
      upgrades.unshift({
        tag: `+${lengthDeduction} נק' מיידית`,
        color: 'rose',
        title: `השלם ל-120 מילים לפחות (חסרות ${needed} מילים)`,
        desc: isZeroByLength
          ? 'מתחת ל-50 מילים החיבור מקבל 0 אוטומטית לפי סעיף 3 במחוון.'
          : `כרגע יורדות ${lengthDeduction} נקודות רק על אורך (${wordCount} מילים). תוספת של 2–3 משפטים מבטלת את הקנס.`
      });
    }

    return res.status(200).json({
      source: 'gemini',
      wordCount,
      excludedNotes,
      lengthDeduction,
      isZeroByLength,
      hasCustomTopic,
      meritTotal,
      finalScore,
      criteria,
      foundBand3: Array.isArray(ai?.foundBand3) ? ai.foundBand3 : [],
      foundConnectors: Array.isArray(ai?.foundConnectors) ? ai.foundConnectors : [],
      advDetected: Array.isArray(ai?.advDetected) ? ai.advDetected : [],
      repeatedWords: Array.isArray(ai?.repeatedWords) ? ai.repeatedWords : [],
      foundSlang: Array.isArray(ai?.foundSlang) ? ai.foundSlang : [],
      foundMisspellings: Array.isArray(ai?.foundMisspellings) ? ai.foundMisspellings : [],
      upgrades,
      rawText: cleanText
    });
  } catch (err) {
    return res.status(500).json({ error: 'Grading failed', details: String(err?.message || err) });
  }
}
