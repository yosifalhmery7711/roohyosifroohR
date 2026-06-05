import config from '../firebase-applet-config.json' assert { type: 'json' };

function setCors(res, origin) {
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, remixed-database-id, x-groq-api-key');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}

function toFV(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFV) } };
  if (typeof v === 'object') {
    const fields = {};
    for (const [k, val] of Object.entries(v)) fields[k] = toFV(val);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

function fromFV(v) {
  if (!v) return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return parseInt(v.integerValue, 10);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFV);
  if ('mapValue' in v) {
    const obj = {};
    for (const [k, val] of Object.entries(v.mapValue.fields || {})) obj[k] = fromFV(val);
    return obj;
  }
  return null;
}

async function firestoreREST(action, pathStr, data, projectId, apiKey, dbId) {
  const activeDb = (!dbId || dbId === '' || dbId === 'default') ? '(default)' : dbId;
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${activeDb}/documents/${pathStr}`;
  const url = `${baseUrl}?key=${apiKey}`;

  if (action === 'setDoc') {
    const fields = {};
    if (data) for (const [k, v] of Object.entries(data)) fields[k] = toFV(v);
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields })
    });
    if (!res.ok) throw new Error(`setDoc ${res.status}: ${await res.text()}`);
    return { success: true };
  }

  if (action === 'getDoc') {
    const res = await fetch(url);
    if (res.status === 404) return { success: true, exists: false };
    if (!res.ok) throw new Error(`getDoc ${res.status}: ${await res.text()}`);
    const doc = await res.json();
    const normalized = {};
    for (const [k, v] of Object.entries(doc.fields || {})) normalized[k] = fromFV(v);
    return { success: true, exists: true, data: normalized };
  }

  if (action === 'getDocs') {
    const res = await fetch(url);
    if (res.status === 404) return { success: true, list: [] };
    if (!res.ok) throw new Error(`getDocs ${res.status}: ${await res.text()}`);
    const col = await res.json();
    const list = (col.documents || []).map(doc => {
      const parts = doc.name.split('/');
      const id = parts[parts.length - 1];
      const normalized = { id };
      for (const [k, v] of Object.entries(doc.fields || {})) normalized[k] = fromFV(v);
      return normalized;
    });
    return { success: true, list };
  }

  if (action === 'deleteDoc') {
    const res = await fetch(url, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`deleteDoc ${res.status}: ${await res.text()}`);
    return { success: true };
  }

  if (action === 'testConnection') {
    const testPath = 'a/aa/diagnostic_checks/server_connection_check';
    const testUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${activeDb}/documents/${testPath}?key=${apiKey}`;
    const setRes = await fetch(testUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { lastServerCheck: { timestampValue: new Date().toISOString() } } })
    });
    const ok = setRes.ok;
    return { success: ok, liveServerConnected: ok };
  }

  throw new Error(`Unsupported action: ${action}`);
}

export default async function handler(req, res) {
  const origin = req.headers.origin || '*';
  setCors(res, origin);
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }

  try {
    const { action, pathStr, data, clientConfig } = req.body;

    const projectId = clientConfig?.projectId || config.projectId;
    const apiKey = clientConfig?.apiKey || config.apiKey;
    const rawDbId = clientConfig?.firestoreDatabaseId ?? config.firestoreDatabaseId ?? '';
    const dbId = (rawDbId === 'remixed-firestore-database-id' || rawDbId === 'default' || rawDbId === 'undefined' || rawDbId === 'null') ? '' : rawDbId;

    if (!projectId || !apiKey) {
      return res.json({ success: false, error: 'Missing Firebase credentials' });
    }

    if (!pathStr && action !== 'testConnection') {
      return res.json({ success: false, error: 'Missing document path' });
    }

    const payloadData = action === 'setDoc' ? { ...data, updatedAtServer: new Date().toISOString() } : data;

    try {
      const result = await firestoreREST(action, pathStr, payloadData, projectId, apiKey, dbId);
      return res.json(result);
    } catch (err) {
      if (dbId && dbId !== '(default)') {
        const result = await firestoreREST(action, pathStr, payloadData, projectId, apiKey, '');
        return res.json(result);
      }
      throw err;
    }
  } catch (err) {
    console.error('[firebase-proxy] error:', err.message);
    return res.json({ success: false, error: err.message || 'Firebase proxy error' });
  }
}
