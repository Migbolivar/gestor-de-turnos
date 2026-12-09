// Jest mock for the ESM-only `cookie` package (v2+ is ESM-only).
// light-my-request only uses `stringifySetCookie` for cookie handling in tests.
function stringifySetCookie(name, value, options) {
  const attrs = [];
  if (options && typeof options === 'object') {
    if (options.path) attrs.push(`Path=${options.path}`);
    if (options.domain) attrs.push(`Domain=${options.domain}`);
    if (typeof options.maxAge === 'number') attrs.push(`Max-Age=${Math.floor(options.maxAge)}`);
  }
  const pairs = [`${name}=${encodeURIComponent(value ?? '')}`];
  for (const a of attrs) pairs.push(a);
  return `${pairs.join('; ')};`;
}

module.exports = {
  stringifySetCookie,
  parse: () => ({}),
  serialize: stringifySetCookie,
};
