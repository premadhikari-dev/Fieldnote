// NVIDIA's API sends no CORS headers, so a browser cannot call it. This forwards
// Fieldnote's requests from this computer only. It stores and logs nothing.
import { createServer } from 'node:http'

const target = 'https://integrate.api.nvidia.com'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST',
  'Access-Control-Allow-Private-Network': 'true',
}
createServer(async (req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { ...cors, 'Content-Type': 'application/json' })
    res.end(body)
  }
  if (req.method === 'OPTIONS') return send(204)
  if (!['/v1/models', '/v1/chat/completions'].includes(req.url)) return send(404, '{}')
  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const abort = new AbortController()
    res.on('close', () => abort.abort())
    const reply = await fetch(target + req.url, {
      method: req.method,
      signal: abort.signal,
      redirect: 'error',
      headers: {
        Authorization: req.headers.authorization || '',
        'Content-Type': 'application/json',
      },
      body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
    })
    send(reply.status, Buffer.from(await reply.arrayBuffer()))
  } catch {
    if (!res.destroyed) send(502, '{}')
  }
}).listen(8787, '127.0.0.1', () =>
  console.log('NVIDIA relay ready on http://localhost:8787. Keep this window open.'),
)
