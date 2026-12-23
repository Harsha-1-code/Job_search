/**
 * Teak Job Board — Real Greenhouse & Lever Automated Scraper
 *
 * Fetches live job postings from the public Greenhouse Boards API
 * (https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true)
 * and optionally Lever Postings API for every company in `companies.json`.
 *
 * Saves real postings (including direct `absolute_url` Greenhouse apply links)
 * to `data/greenhouse_jobs.json`, and optionally upserts to Supabase if configured.
 *
 * Usage:
 *   node scripts/scrape.js
 *
 * Optional env vars:
 *   DAYS_CUTOFF=30              (0 = no date cutoff)
 *   LOCATION_FILTER=default     (default | remote | bengaluru | india | all)
 *   ATS_FILTER=greenhouse       (greenhouse | lever | all)
 *   LIMIT_PER_COMPANY=8
 *   SUPABASE_URL=...
 *   SUPABASE_SERVICE_ROLE_KEY=...
 */

const fs = require('fs');
const path = require('path');
const companies = require('../companies.json');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAYS_CUTOFF = Number.isFinite(Number(process.env.DAYS_CUTOFF))
  ? Number(process.env.DAYS_CUTOFF)
  : 30;
const LOCATION_FILTER = (process.env.LOCATION_FILTER || 'default').toLowerCase();
const ATS_FILTER = (process.env.ATS_FILTER || 'greenhouse').toLowerCase();
const LIMIT_PER_COMPANY = Number(process.env.LIMIT_PER_COMPANY || 8);
const OUTPUT_FILE = path.join(__dirname, '..', 'data', 'greenhouse_jobs.json');

const TECH_KEYWORDS = [
  'javascript', 'typescript', 'python', 'java', 'c++', 'go', 'golang', 'rust',
  'react', 'next.js', 'vue', 'angular', 'node.js', 'node', 'express', 'django',
  'flask', 'sql', 'postgres', 'postgresql', 'mongodb', 'redis', 'graphql',
  'rest', 'api', 'aws', 'gcp', 'azure', 'docker', 'kubernetes', 'git',
  'tailwind', 'html', 'css', 'kafka', 'ci/cd', 'terraform', 'linux', 'spark',
];

const DEFAULT_CANDIDATE_SKILLS = [
  'javascript', 'python', 'c++', 'sql', 'react', 'node.js',
  'express', 'mongodb', 'git', 'tailwind', 'rest', 'api',
];

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function htmlToLines(rawHtml) {
  if (!rawHtml) return [];
  // Double-decode because Greenhouse often entity-encodes HTML tags
  const decoded = decodeHtmlEntities(decodeHtmlEntities(rawHtml));
  const withBreaks = decoded
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\s*(br|\/p|\/div|\/h[1-6]|\/li|\/tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n{2,}/g, '\n');

  return withBreaks
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
}

function extractQualifications(rawHtml) {
  const lines = htmlToLines(rawHtml);
  const required = [];
  const desired = [];
  const summaryParts = [];
  let mode = 'none';

  const reqRe = /(what you['’]ll bring|what we['’]re looking for|requirements|qualifications|must have|minimum|who you are|you have|skills)/i;
  const desRe = /(nice to have|preferred|bonus|plus|desired|extra credit|even better|stand out)/i;
  const stopRe = /^(benefits|perks|compensation|salary|about us|our mission|equal opportunity|diversity|eeo|why join|location|pay range)/i;

  for (const line of lines) {
    const isBullet = line.startsWith('•');
    const clean = line.replace(/^[•\-–—*\s]+/, '').trim();
    if (!clean) continue;

    if (!isBullet && clean.length < 80) {
      if (desRe.test(clean)) { mode = 'desired'; continue; }
      if (reqRe.test(clean)) { mode = 'required'; continue; }
      if (stopRe.test(clean)) { mode = 'stop'; continue; }
    }

    if (isBullet && clean.length >= 15 && clean.length <= 260) {
      if (mode === 'desired' && desired.length < 5) desired.push(clean);
      else if (mode === 'required' && required.length < 6) required.push(clean);
      else if (mode === 'none' && required.length < 5) required.push(clean);
    } else if (!isBullet && summaryParts.length < 3 && clean.length >= 40) {
      summaryParts.push(clean);
    }
  }

  if (required.length === 0) {
    required.push(
      ...lines
        .map(l => l.replace(/^•\s*/, '').trim())
        .filter(l => l.length >= 25 && l.length <= 220)
        .slice(0, 4)
    );
  }
  if (required.length === 0) {
    required.push('Review the full job description directly on the ATS application page.');
  }
  if (desired.length === 0) {
    desired.push('See full posting for preferred qualifications and bonus skills.');
  }

  return { required, desired, summary: summaryParts.join(' ').slice(0, 360) };
}

function computeMatchScore(title, text) {
  const lower = `${title} ${text}`.toLowerCase();
  const jdSkills = TECH_KEYWORDS.filter(kw => lower.includes(kw));
  if (jdSkills.length === 0) {
    return /(engineer|developer|intern|data)/i.test(title) ? 74 : 62;
  }
  const overlap = jdSkills.filter(kw => DEFAULT_CANDIDATE_SKILLS.includes(kw)).length;
  const ratio = overlap / Math.max(1, Math.min(jdSkills.length, 8));
  let score = 58 + Math.round(ratio * 36);
  if (/(intern|new grad|junior)/i.test(title)) score += 4;
  return Math.max(50, Math.min(97, score));
}

function matchesLocation(location) {
  const loc = (location || '').toLowerCase();
  if (LOCATION_FILTER === 'all') return true;
  if (LOCATION_FILTER === 'remote') return /(remote|anywhere|distributed)/.test(loc);
  if (LOCATION_FILTER === 'bengaluru') return /(bengaluru|bangalore)/.test(loc);
  if (LOCATION_FILTER === 'india') {
    return /(india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|gurgaon|gurugram|noida|chennai)/.test(loc);
  }
  return /(bengaluru|bangalore|remote|india|anywhere)/.test(loc);
}

function inferJobType(title) {
  return /(intern|co-op|coop|apprentice|student|fellowship)/i.test(title || '') ? 'intern' : 'fulltime';
}

async function fetchJsonWithTimeout(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'TeakJobBoard/1.0' },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function scrapeGreenhouse(company, cutoffMs) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${company.slug}/jobs?content=true`;
  const data = await fetchJsonWithTimeout(url);
  const rawJobs = Array.isArray(data.jobs) ? data.jobs : [];
  const matched = [];

  for (const job of rawJobs) {
    const title = (job.title || '').trim();
    const location = (job.location?.name || '').trim();
    const applyUrl = (job.absolute_url || '').trim();
    if (!title || !applyUrl) continue;

    const dateStr = job.updated_at || job.first_published || '';
    const jobMs = dateStr ? Date.parse(dateStr) : NaN;
    if (cutoffMs && Number.isFinite(jobMs) && jobMs < cutoffMs) continue;
    if (!matchesLocation(location)) continue;

    const { required, desired, summary } = extractQualifications(job.content || '');
    matched.push({
      id: `gh-${company.slug}-${job.id}`,
      externalId: job.id,
      title,
      company: company.name,
      slug: company.slug,
      location: location || 'See posting',
      department: job.departments?.[0]?.name || '',
      ats: 'greenhouse',
      type: inferJobType(title),
      matchScore: computeMatchScore(title, required.concat(desired).join(' ')),
      qualifications: required,
      desired,
      summary,
      url: applyUrl,
      careersUrl: company.careersUrl || `https://boards.greenhouse.io/${company.slug}`,
      posted_at: Number.isFinite(jobMs) ? new Date(jobMs).toISOString() : '',
      source: 'live-greenhouse',
    });
  }

  matched.sort((a, b) => (b.posted_at || '').localeCompare(a.posted_at || '') || b.matchScore - a.matchScore);
  return { total: rawJobs.length, jobs: matched.slice(0, LIMIT_PER_COMPANY) };
}

async function scrapeLever(company, cutoffMs) {
  const url = `https://api.lever.co/v0/postings/${company.slug}?mode=json`;
  const rawJobs = await fetchJsonWithTimeout(url);
  if (!Array.isArray(rawJobs)) return { total: 0, jobs: [] };

  const matched = [];
  for (const job of rawJobs) {
    const title = (job.text || '').trim();
    const location = (job.categories?.location || '').trim();
    const applyUrl = (job.hostedUrl || '').trim();
    if (!title || !applyUrl) continue;

    const jobMs = typeof job.createdAt === 'number' ? job.createdAt : NaN;
    if (cutoffMs && Number.isFinite(jobMs) && jobMs < cutoffMs) continue;
    if (!matchesLocation(location)) continue;

    const required = [];
    const desired = [];
    for (const lst of job.lists || []) {
      const header = (lst.text || '').toLowerCase();
      const items = htmlToLines(lst.content || '')
        .map(it => it.replace(/^•\s*/, '').trim())
        .filter(it => it.length > 12)
        .slice(0, 5);
      if (/(nice|bonus|plus|preferred)/.test(header)) desired.push(...items);
      else if (required.length < 5) required.push(...items);
    }

    if (required.length === 0) {
      required.push((job.descriptionPlain || 'See full posting on Lever.').slice(0, 200));
    }
    if (desired.length === 0) {
      desired.push('See full posting for preferred qualifications.');
    }

    matched.push({
      id: `lv-${company.slug}-${job.id}`,
      externalId: job.id,
      title,
      company: company.name,
      slug: company.slug,
      location: location || 'See posting',
      department: job.categories?.team || '',
      ats: 'lever',
      type: inferJobType(title),
      matchScore: computeMatchScore(title, required.concat(desired).join(' ')),
      qualifications: required.slice(0, 6),
      desired: desired.slice(0, 5),
      summary: (job.descriptionPlain || '').slice(0, 360),
      url: applyUrl,
      careersUrl: company.careersUrl || `https://jobs.lever.co/${company.slug}`,
      posted_at: Number.isFinite(jobMs) ? new Date(jobMs).toISOString() : '',
      source: 'live-lever',
    });
  }

  matched.sort((a, b) => (b.posted_at || '').localeCompare(a.posted_at || '') || b.matchScore - a.matchScore);
  return { total: rawJobs.length, jobs: matched.slice(0, LIMIT_PER_COMPANY) };
}

async function upsertToSupabase(jobs) {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceKey || jobs.length === 0) {
    return false;
  }

  const rows = jobs.map(j => ({
    id: j.id,
    company: j.company,
    title: j.title,
    location: j.location,
    url: j.url,
    careers_url: j.careersUrl,
    posted_at: j.posted_at || null,
    ats: j.ats,
    match_score: j.matchScore,
  }));

  const resp = await fetch(`${supabaseUrl}/rest/v1/jobs?on_conflict=url`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify(rows),
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Supabase upsert failed (${resp.status}): ${body.slice(0, 200)}`);
  }
  return true;
}

async function runScraper() {
  console.log('=== Starting Teak Live ATS Scraper ===');
  const now = new Date();
  const cutoffMs = DAYS_CUTOFF > 0 ? now.getTime() - DAYS_CUTOFF * MS_PER_DAY : null;
  console.log(`Date: ${now.toISOString().split('T')[0]} | Cutoff: ${DAYS_CUTOFF > 0 ? `${DAYS_CUTOFF} days` : 'none'} | Location: ${LOCATION_FILTER} | ATS: ${ATS_FILTER}`);

  const targets = companies.filter(c => ATS_FILTER === 'all' || c.ats === ATS_FILTER);
  console.log(`Scanning ${targets.length} companies...\n`);

  const allJobs = [];
  let succeeded = 0;
  let failed = 0;

  // Run in batches of 6 to stay polite & fast
  const batchSize = 6;
  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async company => {
        try {
          const res = company.ats === 'lever'
            ? await scrapeLever(company, cutoffMs)
            : await scrapeGreenhouse(company, cutoffMs);
          return { company, ok: true, ...res };
        } catch (err) {
          return { company, ok: false, error: err.message, total: 0, jobs: [] };
        }
      })
    );

    for (const r of results) {
      if (r.ok) {
        succeeded++;
        console.log(`✅ ${r.company.name} (${r.company.ats}): ${r.jobs.length}/${r.total} matched`);
        allJobs.push(...r.jobs);
      } else {
        failed++;
        console.log(`⚠️  ${r.company.name} (${r.company.ats}): skipped (${r.error})`);
      }
    }
  }

  // Deduplicate by exact application URL
  const seen = new Set();
  const uniqueJobs = allJobs
    .sort((a, b) => (b.posted_at || '').localeCompare(a.posted_at || '') || b.matchScore - a.matchScore)
    .filter(j => {
      if (seen.has(j.url)) return false;
      seen.add(j.url);
      return true;
    });

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  const payload = {
    updated_at: now.toISOString(),
    meta: {
      ats: ATS_FILTER,
      location: LOCATION_FILTER,
      days: DAYS_CUTOFF,
      scanned: targets.length,
      succeeded,
      failed,
      totalMatched: uniqueJobs.length,
    },
    jobs: uniqueJobs,
  };
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(payload, null, 2), 'utf-8');

  console.log(`\n=== Scraper Summary ===`);
  console.log(`Companies OK: ${succeeded}/${targets.length} (failed/missing slug: ${failed})`);
  console.log(`Saved ${uniqueJobs.length} real jobs with direct apply links -> data/greenhouse_jobs.json`);

  try {
    const pushed = await upsertToSupabase(uniqueJobs);
    if (pushed) console.log(`Synced ${uniqueJobs.length} jobs to Supabase.`);
  } catch (err) {
    console.error(`Supabase sync skipped: ${err.message}`);
  }
}

runScraper().catch(err => {
  console.error('Fatal scraper error:', err);
  process.exit(1);
});
