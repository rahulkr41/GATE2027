
let _cachedHtml = null;
let _cachedVer = null;

async function decodeGzB64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ds = new DecompressionStream("gzip");
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  return new Response(ds.readable).text();
}

export async function renderApp(db) {
  if (db) {
    const row = await db.prepare("SELECT version, content_b64 FROM app_assets WHERE key='ui_html_gz'").first().catch(() => null);
    if (row && row.content_b64) {
      if (_cachedHtml && _cachedVer === row.version) return _cachedHtml;
      _cachedHtml = await decodeGzB64(row.content_b64);
      _cachedVer = row.version;
      return _cachedHtml;
    }
  }
  return "<h1>Loading UI asset...</h1>";
}
