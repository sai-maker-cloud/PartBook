import { env } from '../config/env.js';
import { Product } from '../models/mongo/Product.js';

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildUrlEntry({ loc, lastmod = null, changefreq = 'weekly', priority = '0.5' }) {
  const parts = [
    '  <url>',
    `    <loc>${escapeXml(loc)}</loc>`
  ];
  if (lastmod) {
    parts.push(`    <lastmod>${escapeXml(new Date(lastmod).toISOString())}</lastmod>`);
  }
  if (changefreq) {
    parts.push(`    <changefreq>${escapeXml(changefreq)}</changefreq>`);
  }
  if (priority) {
    parts.push(`    <priority>${escapeXml(priority)}</priority>`);
  }
  parts.push('  </url>');
  return parts.join('\n');
}

export async function getSitemapXml(_req, res) {
  const baseUrl = env.seo.canonicalSiteUrl.replace(/\/+$/, '');
  const nowIso = new Date().toISOString();

  const entries = [
    buildUrlEntry({
      loc: `${baseUrl}/`,
      lastmod: nowIso,
      changefreq: 'daily',
      priority: '1.0'
    }),
    buildUrlEntry({
      loc: `${baseUrl}/request-part`,
      changefreq: 'monthly',
      priority: '0.7'
    })
  ];

  try {
    const products = await Product.find({ isActive: true })
      .select('_id updatedAt')
      .sort({ updatedAt: -1 })
      .limit(5000)
      .lean();

    for (const p of products) {
      entries.push(
        buildUrlEntry({
          loc: `${baseUrl}/parts/${String(p._id)}`,
          lastmod: p.updatedAt || nowIso,
          changefreq: 'daily',
          priority: '0.8'
        })
      );
    }
  } catch (err) {
    console.warn('[Partbook SEO] Dynamic sitemap product lookup skipped:', err.message);
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    ''
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
  return res.status(200).send(xml);
}
