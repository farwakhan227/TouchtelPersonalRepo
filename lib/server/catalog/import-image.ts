import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { MAX_IMAGE_BYTES, sniffImage } from '@/lib/catalog/image-rules';
import { imageUrlAllowed } from '@/lib/catalog/product-import';

const blocked = new BlockList();
for (const [address, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) blocked.addSubnet(address, prefix, 'ipv4');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) blocked.addSubnet(address, prefix, 'ipv6');

export function isPublicImageAddress(address: string) {
  const family = isIP(address);
  return family === 4 ? !blocked.check(address, 'ipv4') : family === 6 && globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

/** Node's HTTP client requests `{all: true}` and reads `address` from each result. A bare string makes that field undefined. */
export function imageRequestLookup(address: string, family: number) {
  return (_hostname: string, options: object | ((error: null, address: string | {address: string; family: number}[], family?: number) => void), callback?: (error: null, address: string | {address: string; family: number}[], family?: number) => void) => {
    const done = typeof options === 'function' ? options : callback;
    if (!done) return;
    const all = typeof options === 'object' && options !== null && 'all' in options && options.all === true;
    if (all) done(null, [{address, family}]);
    else done(null, address, family);
  };
}

async function download(url: URL, signal: AbortSignal, redirects = 0): Promise<Uint8Array> {
  if (!imageUrlAllowed(url.toString())) throw new Error('Only public HTTP(S) image URLs on standard ports are supported.');
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = await lookup(hostname, {all: true});
  if (!addresses.length || addresses.some(entry => !isPublicImageAddress(entry.address))) throw new Error('Image URL must resolve to a public internet address.');
  signal.throwIfAborted();
  const target = addresses[0];
  // Pin the validated DNS answer while retaining the original host for TLS.
  // Node calls lookup with {all: true} and expects an address list, not a bare string.
  const result = await new Promise<{bytes?: Uint8Array; redirect?: string}>((resolve, reject) => {
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      signal,
      agent: false,
      lookup: imageRequestLookup(target.address, target.family),
      headers: {Accept: 'image/jpeg,image/png,image/webp', 'Accept-Encoding': 'identity'},
    }, response => {
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        const location = response.headers.location;
        response.destroy(); resolve({redirect: location}); return;
      }
      if (status !== 200) { response.destroy(); reject(new Error(`Image server returned HTTP ${status}.`)); return; }
      if (Number(response.headers['content-length'] ?? 0) > MAX_IMAGE_BYTES) {
        response.destroy(); reject(new Error('Image exceeds 5 MB.')); return;
      }
      const chunks: Buffer[] = []; let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_IMAGE_BYTES) { response.destroy(new Error('Image exceeds 5 MB.')); return; }
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve({bytes: Buffer.concat(chunks)}));
    });
    request.on('error', reject);
    request.end();
  });
  if (result.redirect) {
    if (redirects >= 3) throw new Error('Too many image redirects.');
    return download(new URL(result.redirect, url), signal, redirects + 1);
  }
  return result.bytes!;
}

export async function downloadImportImage(value: string) {
  const bytes = await download(new URL(value), AbortSignal.timeout(10000));
  const extension = sniffImage(bytes);
  if (!extension) throw new Error('Image must be JPEG, PNG or WebP.');
  const type = extension === 'jpg' ? 'image/jpeg' : `image/${extension}`;
  return new File([new Uint8Array(bytes)], `import.${extension}`, {type});
}
