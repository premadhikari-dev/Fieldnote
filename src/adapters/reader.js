function fetchWithTimeout(url, options, ms) {
  const ctrl = new AbortController()
  const timer = window.setTimeout(function () {
    ctrl.abort()
  }, ms)
  return fetch(url, Object.assign({}, options, { signal: ctrl.signal })).finally(function () {
    window.clearTimeout(timer)
  })
}

export async function fetchSiteDocument(url, allowMicrolink) {
  const readerHeaders = { 'X-Return-Format': 'html' }
  const cacheBust = 'gmb_reader=' + Date.now() + Math.random().toString(36).slice(2, 6)
  const bustUrl = url + (url.indexOf('?') === -1 ? '?' : '&') + cacheBust
  const readerAttempt = {
    via: 'reader',
    fetchUrl: 'https://r.jina.ai/' + url,
    headers: readerHeaders,
    direct: false,
    timeout: 24000,
  }
  // A unique query string clears a cached bot challenge at the reader.
  const readerBustAttempt = {
    via: 'reader',
    fetchUrl: 'https://r.jina.ai/' + bustUrl,
    headers: readerHeaders,
    direct: false,
    timeout: 28000,
  }
  const microlinkAttempt = {
    via: 'microlink',
    direct: false,
    timeout: 36000,
    microlink: true,
    fetchUrl:
      'https://api.microlink.io/?url=' +
      encodeURIComponent(url) +
      '&meta=true&data.html.selector=body&data.html.type=html',
  }
  const directAttempt = { via: 'direct', fetchUrl: url, headers: {}, direct: true, timeout: 12000 }
  // Local files have a null origin, so direct cross site requests would fail with a browser error. Stay with CORS friendly readers there.
  let attempts =
    window.location.protocol === 'file:'
      ? [readerAttempt, readerBustAttempt, microlinkAttempt]
      : [directAttempt, readerAttempt, readerBustAttempt, microlinkAttempt]
  if (allowMicrolink === false)
    attempts = attempts.filter(function (a) {
      return !a.microlink
    })
  let lastError = 'Request failed'
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i]
    try {
      const res = await fetchWithTimeout(
        attempt.fetchUrl,
        { method: 'GET', headers: attempt.headers, redirect: 'follow' },
        attempt.timeout,
      )
      if (!res.ok) {
        lastError = 'HTTP ' + res.status
        continue
      }
      const text = await res.text()
      if (!text || text.length < 250) {
        lastError = 'Empty response'
        continue
      }
      if (attempt.microlink) {
        let payload = null
        try {
          payload = JSON.parse(text)
        } catch (e) {
          lastError = 'Reader returned an invalid response'
          continue
        }
        const data = payload && payload.data ? payload.data : null
        const bodyHtml = data && (data.html || data.text) ? String(data.html || data.text) : ''
        if (!payload || payload.status !== 'success' || !data || bodyHtml.length < 150) {
          lastError = 'Reader could not load the page'
          continue
        }
        const attr = function (v) {
          return String(v || '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
        }
        const wrapped =
          '<!doctype html><html><head><title>' +
          attr(data.title || '') +
          '</title><meta name="description" content="' +
          attr(data.description || '') +
          '"></head><body>' +
          bodyHtml +
          '</body></html>'
        return { html: wrapped, via: 'microlink' }
      }
      const head = text.slice(0, 5000)
      const titleMatch = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
      const titleText = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : ''
      if (attempt.direct && !/<html|<head|<body|<!doctype/i.test(head)) {
        lastError = 'Response was not a web page'
        continue
      }
      if (
        /just a moment|one moment, please|attention required|checking your browser|access denied/i.test(
          titleText,
        )
      ) {
        lastError = 'Page was blocked by a browser check'
        continue
      }
      if (
        /cf-chl|enable javascript and cookies|checking your browser|just a moment/i.test(
          head.slice(0, 900),
        ) &&
        text.length < 18000
      ) {
        lastError = 'Page was blocked by a browser check'
        continue
      }
      if (/error code:\s*\d+|too many requests/i.test(text.slice(0, 160)) && text.length < 600) {
        lastError = 'Proxy rate limit or error'
        continue
      }
      if (
        !attempt.direct &&
        /^(Title:\s*)?(Error|Failed|Blocked|Too Many Requests)/i.test(text.slice(0, 200))
      ) {
        lastError = 'Reader could not load the page'
        continue
      }
      return { html: text, via: attempt.via }
    } catch (e) {
      if (e && e.name === 'AbortError') lastError = 'Request timed out'
      else if (e && e.message) lastError = e.message
    }
  }
  throw new Error('Could not read ' + url + '. ' + lastError + '. Check the link and try again.')
}
