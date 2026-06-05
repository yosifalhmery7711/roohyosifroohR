import config from '../../firebase-applet-config.json' assert { type: 'json' };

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

  const { url } = req.body || {};
  if (!url) return res.status(400).json({ error: 'Missing url' });

  const logs = [];
  const ts = () => new Date().toISOString().split('T')[1].slice(0, -1);
  const log = (type, msg) => logs.push(`[${ts()}] [${type.toUpperCase()}] ${msg}`);

  let cleanUrl = url.trim();
  if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) cleanUrl = 'https://' + cleanUrl;

  log('info', `فحص الرابط المستهدف: ${cleanUrl}`);

  try {
    const startTime = Date.now();
    const response = await fetch(cleanUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'RoohDiagDriver/2.0' },
      signal: AbortSignal.timeout(10000)
    });
    const duration = Date.now() - startTime;
    log('success', `تم الوصول إلى الرابط خلال ${duration}ms — الحالة: ${response.status} ${response.statusText}`);

    const acao = response.headers.get('access-control-allow-origin');
    if (acao) {
      log('success', `Access-Control-Allow-Origin: ${acao}`);
    } else {
      log('info', `لا توجد CORS headers على الصفحة الرئيسية (هذا طبيعي للـ HTML pages).`);
    }

    const contentType = response.headers.get('content-type') || '';
    log('info', `Content-Type: ${contentType}`);

    if (contentType.includes('text/html')) {
      const html = await response.text();
      const hasFirebase = html.includes('firebase') || html.includes('firestore');
      const hasScript = (html.match(/<script/g) || []).length;
      log('info', `عدد سكريبتات JavaScript في الصفحة: ${hasScript}`);
      if (hasFirebase) log('info', `تم رصد Firebase/Firestore SDK في الصفحة`);

      const hasCrossOriginErrors = html.includes('CORS') || html.includes('cross-origin');
      if (hasCrossOriginErrors) log('warn', `قد توجد مشاكل CORS مضمنة في الـ HTML`);
    }
  } catch (pingErr) {
    log('error', `فشل الاتصال بالرابط: ${pingErr.message}`);
    return res.json({ success: false, logs });
  }

  log('info', `اختبار نقاط API الرئيسية في ${cleanUrl}...`);

  const apiEndpoints = [
    `${cleanUrl}/api/firebase-proxy`,
    `${cleanUrl}/api/chat/auto-touch`,
    `${cleanUrl}/api/control/settings`
  ];

  for (const endpoint of apiEndpoints) {
    const epName = endpoint.split('/api/')[1];
    try {
      const optRes = await fetch(endpoint, {
        method: 'OPTIONS',
        headers: {
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type,remixed-database-id',
          'Origin': cleanUrl
        },
        signal: AbortSignal.timeout(8000)
      });

      const acao = optRes.headers.get('access-control-allow-origin');
      if (acao === '*' || acao === cleanUrl || acao?.includes('vercel.app') || acao?.includes('localhost')) {
        log('success', `[CORS OK] /api/${epName} — Origin قُبِل: ${acao}`);
      } else if (optRes.status === 200 || optRes.status === 204) {
        log('success', `[API OK] /api/${epName} — يستجيب (status ${optRes.status})`);
      } else {
        log('warn', `[API] /api/${epName} — استجابة: ${optRes.status}, CORS Origin: ${acao || 'غير موجود'}`);
      }
    } catch (optErr) {
      if (optErr.name === 'TimeoutError') {
        log('warn', `[TIMEOUT] /api/${epName} — انتهى وقت الاستجابة (8 ثوانٍ)`);
      } else {
        log('error', `[ERROR] /api/${epName} — ${optErr.message}`);
      }
    }
  }

  log('info', `فحص إعدادات Firebase المحلية...`);
  const dbId = config.firestoreDatabaseId || '(default)';
  log('info', `Firebase Project ID: ${config.projectId}`);
  log('info', `Firestore Database ID: ${dbId || '(default)'}`);

  if (!dbId || dbId === '' || dbId === '(default)') {
    log('success', `إعدادات قاعدة البيانات صحيحة — تستخدم قاعدة بيانات (default) القياسية.`);
  } else if (dbId === 'remixed-firestore-database-id') {
    log('error', `[تحذير حرج] firestoreDatabaseId يحتوي على قيمة وهمية "${dbId}" — هذا يسبب خطأ 404. يجب تغييره إلى "" في firebase-applet-config.json`);
  } else {
    log('success', `قاعدة البيانات المُعيَّنة: "${dbId}"`);
  }

  log('success', `انتهى الفحص الشامل. انسخ هذه النتائج وأرسلها للدعم إذا احتجت مساعدة.`);

  return res.json({ success: true, logs });
}
