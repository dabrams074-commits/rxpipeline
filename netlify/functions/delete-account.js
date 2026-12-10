// netlify/functions/delete-account.js
// Lets a signed-in user permanently delete their own Supabase account.
//
// Required env vars:
//   SUPABASE_SERVICE_ROLE_KEY — service_role JWT (NOT the anon key)

exports.handler = async (event) => {
  const CORS = {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST')   return { statusCode: 405, headers: CORS, body: 'Method Not Allowed' };

  const SB_URL         = 'https://ubfysqhdvqognxqjdhov.supabase.co';
  const SB_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!SB_SERVICE_KEY) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'Missing env var: SUPABASE_SERVICE_ROLE_KEY' }) };
  }

  // 1. Verify the caller's own token and get their user id — this endpoint
  //    only ever deletes the account that the token itself belongs to.
  const authHeader = event.headers?.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'No token' }) };

  const userRes = await fetch(`${SB_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: SB_SERVICE_KEY },
  });
  if (!userRes.ok) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'Invalid token' }) };
  const { id: userId } = await userRes.json();
  if (!userId) return { statusCode: 401, headers: CORS, body: JSON.stringify({ error: 'Invalid token' }) };

  // 2. Delete the account
  const deleteRes = await fetch(`${SB_URL}/auth/v1/admin/users/${userId}`, {
    method:  'DELETE',
    headers: { Authorization: `Bearer ${SB_SERVICE_KEY}`, apikey: SB_SERVICE_KEY },
  });

  if (!deleteRes.ok) {
    const body = await deleteRes.json().catch(() => ({}));
    return { statusCode: deleteRes.status, headers: CORS, body: JSON.stringify({ error: body.msg || 'Failed to delete account' }) };
  }

  return { statusCode: 200, headers: { ...CORS, 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true }) };
};
