// Feed URLs come from the reviewed directory. Validate every redirect and only
// connect to public addresses, including when a feed changes its DNS records.
import { policy, httpError, RefreshError } from './refresh.mjs'
import { get } from 'node:https'
import { lookup } from 'node:dns'
import { BlockList, isIP } from 'node:net'

const reserved = new BlockList()
for (const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8',
  '169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24',
  '192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']) {
  const [address, bits] = subnet.split('/')
  reserved.addSubnet(address, Number(bits))
}

export function publicURL(url) {
  return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    !isIP(url.hostname) && !url.hostname.includes(':') && url.hostname.includes('.') &&
    !/\.(localhost|internal|local)$/.test(url.hostname)
}

export async function download(raw, headers = {}, signal = AbortSignal.timeout(policy.feedTimeout), redirects = policy.redirects) {
  const url = new URL(raw)
  if (!publicURL(url)) throw new RefreshError('Invalid public HTTPS URL')
  const response = await new Promise((resolve, reject) => {
    get(url, {
      family:4, signal, headers:{'User-Agent':'FieldNotes/1.0 (+https://nafisk.github.io/field-notes/)', ...headers},
      lookup(host, options, done) {
        lookup(host, 4, (err, address) => {
          if (err) return done(err)
          if (reserved.check(address)) return done(new RefreshError('Private address'))
          done(null, address, 4)
        })
      }
    }, resolve).on('error', reject)
  })
  const {statusCode:status, headers:meta} = response
  if (status !== 200) {
    response.destroy()
    if (status === 304) return {unchanged:true}
    if (redirects && [301,302,303,307,308].includes(status) && meta.location) {
      return download(new URL(meta.location, url), {}, signal, redirects - 1)
    }
    throw httpError(status, meta['retry-after'])
  }
  let size = 0
  const chunks = []
  for await (const chunk of response) {
    size += chunk.length
    if (size > policy.maxBytes) throw new RefreshError('Feed too large')
    chunks.push(chunk)
  }
  const validators = {}
  if (meta.etag) validators['If-None-Match'] = meta.etag
  if (meta['last-modified']) validators['If-Modified-Since'] = meta['last-modified']
  const bytes = Buffer.concat(chunks)
  const encoding = bytes.toString('ascii', 0, 150).match(/<\?xml[^>]*encoding=["']([\w-]+)/i)?.[1]
  return {text:new TextDecoder(encoding || 'utf-8').decode(bytes), url:url.href, validators}
}
