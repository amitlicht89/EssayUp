// Vercel Serverless Function: POST /api/ocr
// Performs verbatim handwriting OCR using Gemini Vision without auto-correcting student mistakes.
// Supports both single image ({ imageBase64, mimeType }) and multi-page essays ({ images: [{ imageBase64, mimeType }, ...] }).

const rateLimitMap = new Map();
const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REQUESTS = 25;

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
    const body = req.body || {};
    let imageList = [];

    if (Array.isArray(body.images) && body.images.length > 0) {
      imageList = body.images.slice(0, 5);
    } else if (body.imageBase64 && typeof body.imageBase64 === 'string') {
      imageList = [{ imageBase64: body.imageBase64, mimeType: body.mimeType }];
    }

    if (imageList.length === 0) {
      return res.status(400).json({ error: 'Missing image payload.' });
    }

    const imageParts = imageList
      .filter(item => item && typeof item.imageBase64 === 'string' && item.imageBase64.length > 0)
      .map(item => {
        const cleanBase64 = item.imageBase64.includes(',') ? item.imageBase64.split(',')[1] : item.imageBase64;
        const safeMime = (item.mimeType && /^image\/(jpeg|jpg|png|webp)$/i.test(item.mimeType)) ? item.mimeType : 'image/jpeg';
        return { inlineData: { mimeType: safeMime, data: cleanBase64 } };
      });

    if (imageParts.length === 0) {
      return res.status(400).json({ error: 'Invalid image payload.' });
    }

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const isMulti = imageParts.length > 1;

    const prompt = `You are a strict verbatim OCR engine for Israeli English Bagrut handwritten essays.
${isMulti
  ? `The images below are ${imageParts.length} consecutive pages of ONE handwritten English essay, in order (page 1, page 2, ...). Transcribe ALL pages in order into a single continuous text.`
  : 'Transcribe the handwritten English essay in the image word-for-word.'}

CRITICAL RULES:
1. DO NOT auto-correct, fix, or improve ANY spelling mistakes, grammar mistakes, missing apostrophes (like "dont"), lowercase "i", or punctuation errors.
2. Preserve paragraph breaks as blank lines (\\n\\n). When joining pages, continue cleanly without adding page headers like "Page 2".
3. Ignore crossed-out words.
4. If a word is completely illegible, write [illegible].
5. Return ONLY valid JSON in the format: {"text": "..."}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: prompt }, ...imageParts]
            }
          ],
          generationConfig: {
            temperature: 0.0,
            responseMimeType: 'application/json'
          }
        })
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      return res.status(502).json({ error: 'Gemini OCR API error', details: errText.slice(0, 300) });
    }

    const data = await response.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { text: raw.trim() };
    }

    return res.status(200).json({
      text: (parsed.text || '').trim(),
      pagesCount: imageParts.length
    });
  } catch (err) {
    return res.status(500).json({ error: 'OCR processing failed', details: String(err?.message || err) });
  }
}
