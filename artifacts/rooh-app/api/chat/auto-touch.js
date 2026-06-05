function setCors(res, origin) {
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, remixed-database-id');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}

export default async function handler(req, res) {
  const origin = req.headers.origin || '*';
  setCors(res, origin);
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }

  try {
    const { deviceId, phone, name } = req.body || {};
    if (!deviceId) return res.status(400).json({ error: 'Missing deviceId' });

    return res.json({
      success: true,
      message: 'Touch recorded',
      timestamp: new Date().toISOString(),
      deviceId,
      phone: phone || null,
      name: name || null
    });
  } catch (err) {
    console.error('[auto-touch] error:', err.message);
    return res.status(500).json({ error: err.message || 'Failed to process touch' });
  }
}
