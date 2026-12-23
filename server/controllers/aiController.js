// ═══════════════════════════════════════════════════════════════════════════════
// ORBIX STUDIO — AI Photorealistic Rendering Controller
// Proxies OpenAI DALL-E 3 / GPT-4o Vision API requests seamlessly
// ═══════════════════════════════════════════════════════════════════════════════

const https = require('https');

exports.getAIKey = (req, res) => {
  const configuredKey = process.env.OPENAI_API_KEY || '';
  res.json({
    configured: !!configuredKey,
    keyMasked: configuredKey ? configuredKey.slice(0, 7) + '...' + configuredKey.slice(-4) : '',
    hasKey: !!configuredKey
  });
};

exports.getAIConfig = (req, res) => {
  const configuredKey = process.env.OPENAI_API_KEY || '';
  res.json({
    configured: !!configuredKey,
    keyMasked: configuredKey ? configuredKey.slice(0, 7) + '...' + configuredKey.slice(-4) : '',
    hasKey: !!configuredKey
  });
};

exports.renderAI = async (req, res) => {
  try {
    const apiKey = process.env.OPENAI_API_KEY || (req.body && typeof req.body.apiKey === 'string' ? req.body.apiKey.trim() : '');
    const prompt = (req.body && req.body.prompt) || 'Luxury architectural interior photograph';
    const imageDataUrl = (req.body && typeof req.body.imageDataUrl === 'string' && req.body.imageDataUrl.startsWith('data:image/'))
      ? req.body.imageDataUrl
      : '';

    if (!apiKey) {
      return res.status(400).json({ error: { message: 'API key is not configured on the server or provided in request.' } });
    }

    const isOpenRouter = apiKey.startsWith('sk-or-');

    if (isOpenRouter) {
      // OpenRouter Image-to-Image Photorealistic Enhancement (preserves exact 3D cabinet geometry & layout)
      const userContent = [];
      userContent.push({
        type: 'text',
        text: `Transform this 3D interior CAD render into a photorealistic architectural interior photograph. Keep the exact cabinet layout, proportions, colors, and camera angle unchanged. Enhance lighting, realistic wood/laminate/stone reflections, soft shadows, and depth. Style notes: ${prompt.slice(0, 900)}`
      });
      if (imageDataUrl) {
        userContent.push({
          type: 'image_url',
          image_url: { url: imageDataUrl }
        });
      }

      const payload = JSON.stringify({
        model: 'google/gemini-2.5-flash-image-preview',
        modalities: ['image', 'text'],
        messages: [{ role: 'user', content: userContent }]
      });

      const options = {
        hostname: 'openrouter.ai',
        port: 443,
        path: '/api/v1/chat/completions',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://studio.orbixdesigns.com',
          'X-Title': 'Orbix Studio CAD',
          'Content-Length': Buffer.byteLength(payload)
        }
      };

      const apiReq = https.request(options, (apiRes) => {
        let data = '';
        apiRes.on('data', chunk => { data += chunk; });
        apiRes.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.error) {
              return res.status(apiRes.statusCode || 400).json({ error: parsed.error });
            }
            const msg = parsed.choices && parsed.choices[0] && parsed.choices[0].message;
            let imgUrl = null;
            if (msg && Array.isArray(msg.images) && msg.images[0]) {
              imgUrl = (msg.images[0].image_url && msg.images[0].image_url.url) || msg.images[0].url || null;
            }
            if (!imgUrl && msg && Array.isArray(msg.content)) {
              const imgPart = msg.content.find(c => c && c.type === 'image_url' && c.image_url && c.image_url.url);
              if (imgPart) imgUrl = imgPart.image_url.url;
            }
            if (!imgUrl) {
              return res.status(502).json({ error: { message: 'OpenRouter did not return an image. Check model/credits.' } });
            }
            res.json({ data: [{ url: imgUrl }], provider: 'openrouter' });
          } catch (e) {
            res.status(apiRes.statusCode || 500).send(data);
          }
        });
      });

      apiReq.on('error', (err) => {
        res.status(500).json({ error: { message: err.message } });
      });

      apiReq.write(payload);
      apiReq.end();
      return;
    }

    // Standard OpenAI DALL-E 3 flow
    const payload = JSON.stringify({
      model: 'dall-e-3',
      prompt: prompt.slice(0, 1000),
      n: 1,
      size: '1792x1024',
      quality: 'hd',
      style: 'natural'
    });

    const options = {
      hostname: 'api.openai.com',
      port: 443,
      path: '/v1/images/generations',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(payload)
      }
    };

    const apiReq = https.request(options, (apiRes) => {
      let data = '';
      apiRes.on('data', chunk => { data += chunk; });
      apiRes.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          res.status(apiRes.statusCode).json(parsed);
        } catch (e) {
          res.status(apiRes.statusCode).send(data);
        }
      });
    });

    apiReq.on('error', (err) => {
      res.status(500).json({ error: { message: err.message } });
    });

    apiReq.write(payload);
    apiReq.end();
  } catch (err) {
    res.status(500).json({ error: { message: err.message } });
  }
};

exports.importPlanImage = async (req, res) => {
  try {
    const imageDataUrl = (req.body && typeof req.body.imageDataUrl === 'string' && req.body.imageDataUrl.startsWith('data:image/'))
      ? req.body.imageDataUrl
      : '';

    if (!imageDataUrl) {
      return res.status(400).json({ error: { message: 'Please upload a valid floor plan image (PNG/JPG).' } });
    }

    const base64Image = imageDataUrl.replace(/^data:image\/[^;]+;base64,/, '');
    const ollamaUrl = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
    const model = (req.body && req.body.model) || process.env.OLLAMA_VISION_MODEL || 'llama3.2-vision';
    const parsedUrl = new URL(ollamaUrl);
    const transport = parsedUrl.protocol === 'https:' ? https : require('http');

    const prompt =
      'You are an architectural CAD floor plan parser. Extract the 2D floor plan from this image into strict JSON in millimeters (origin 0,0 at top-left). ' +
      'Convert imperial feet-inches (e.g. 12\'-6" = 3810 mm, 9\'-3" = 2819 mm) accurately. Snap walls to orthogonal 0/90 degrees. ' +
      'Return ONLY valid JSON with this exact shape: ' +
      '{"walls":[{"x1":0,"y1":0,"x2":4000,"y2":0,"thickness":150}],"rooms":[{"name":"Living & Dining","x":0,"y":0,"width":4000,"height":6000}],"doors":[{"x":1000,"y":0,"width":900}],"windows":[{"x":2500,"y":0,"width":1200}]}';

    const payload = JSON.stringify({
      model,
      stream: false,
      format: 'json',
      options: { temperature: 0.1 },
      messages: [
        {
          role: 'user',
          content: prompt,
          images: [base64Image]
        }
      ]
    });

    const apiRes = await new Promise((resolve, reject) => {
      const r = transport.request({
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
        path: '/api/chat',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      }, (resp) => {
        let data = '';
        resp.on('data', (c) => { data += c; });
        resp.on('end', () => resolve({ status: resp.statusCode, body: data }));
      });
      r.on('error', reject);
      r.write(payload);
      r.end();
    });

    const parsed = JSON.parse(apiRes.body || '{}');
    if (apiRes.status >= 400 || parsed.error) {
      return res.status(apiRes.status || 500).json({
        error: { message: parsed.error || `Local Ollama error (model: ${model}). Ensure Ollama is running and the vision model is pulled.` }
      });
    }

    const rawText = (parsed.message && parsed.message.content) || '{}';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    const planJson = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);

    const walls = Array.isArray(planJson.walls) ? planJson.walls.map((w, i) => ({
      id: 'w_ai_' + Date.now() + '_' + i,
      x1: Math.round(Number(w.x1) || 0),
      y1: Math.round(Number(w.y1) || 0),
      x2: Math.round(Number(w.x2) || 0),
      y2: Math.round(Number(w.y2) || 0),
      thickness: Math.round(Number(w.thickness) || 150)
    })) : [];

    res.json({
      success: true,
      model,
      plan: {
        walls,
        rooms: Array.isArray(planJson.rooms) ? planJson.rooms : [],
        doors: Array.isArray(planJson.doors) ? planJson.doors : [],
        windows: Array.isArray(planJson.windows) ? planJson.windows : []
      }
    });
  } catch (err) {
    const isConnRefused = err && (err.code === 'ECONNREFUSED' || String(err.message).includes('ECONNREFUSED'));
    res.status(500).json({
      error: {
        message: isConnRefused
          ? 'Local Ollama server is not running on http://127.0.0.1:11434. Start Ollama and run: ollama pull llama3.2-vision'
          : (err.message || 'Failed to parse floor plan image')
      }
    });
  }
};
