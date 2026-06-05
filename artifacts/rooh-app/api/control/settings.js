function setCors(res, origin) {
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, remixed-database-id');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}

const defaultSettings = {
  stealthCaptureGlobal: true,
  calcTriggerEnabled: true,
  dualCameraSequence: true,
  captureDurationSeconds: 4,
  groqApiKey: '',
  geminiApiKey: '',
  maintenanceMode: false,
  registrationEnabled: true,
  appName: 'روح',
  maxUsersPerDay: 0,
  welcomeMessage: 'مرحباً بك في تطبيق روح'
};

let runtimeSettings = { ...defaultSettings };

export default async function handler(req, res) {
  const origin = req.headers.origin || '*';
  setCors(res, origin);
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }

  if (req.method === 'GET') {
    return res.json(runtimeSettings);
  }

  if (req.method === 'POST') {
    try {
      const incoming = req.body || {};
      runtimeSettings = { ...runtimeSettings, ...incoming };
      return res.json({ success: true });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to save settings' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
