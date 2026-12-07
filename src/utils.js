const slugify = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const productSlug = (p) => slugify(`${p.code}-${p.model}-${p.size || ''}-${p.color || ''}`);

const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const httpError = (status, message) => Object.assign(new Error(message), { status });

module.exports = { slugify, productSlug, asyncH, httpError };
