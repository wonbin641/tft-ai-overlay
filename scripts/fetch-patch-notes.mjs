import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'data', 'patch-notes');
const PATCHES_DIR = path.join(OUTPUT_DIR, 'patches');

const SITEMAP_URL = 'https://teamfighttactics.leagueoflegends.com/ko-kr/sitemap_loc.xml';
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8',
};

const CONCURRENCY = 6;
const FORCE_REFRESH = process.argv.includes('--force');

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    });
}

function stripTags(html) {
  if (!html) return '';
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function htmlToMarkdown(html) {
  if (!html) return '';
  let md = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  // 인라인 링크/강조를 블록 태그보다 먼저 처리하되, 블록 태그를 가로질러 삼키지 않도록 제한
  md = md.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
    const clean = stripTags(text);
    return clean ? `[${clean}](${href})` : '';
  });
  md = md.replace(
    /<(?:strong|b)[^>]*>((?:(?!<\/?(?:div|p|h[1-6]|ul|ol|li|blockquote|table|section|article)\b)[\s\S])*?)<\/(?:strong|b)>/gi,
    (_, c) => {
      const clean = stripTags(c);
      return clean ? `**${clean}**` : '';
    }
  );
  // 중첩 블록을 감싼 비정상 strong/b 태그는 태그만 벗겨내어 내부 제목·리스트 구조 보존
  md = md.replace(/<\/?(?:strong|b)(?:\s[^>]*)?>/gi, '');

  // 제목 태그 변환 (항상 독립된 줄에 배치)
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, c) => {
    const t = stripTags(c);
    return t ? `\n\n# ${t}\n\n` : '\n';
  });
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, c) => {
    const t = stripTags(c);
    return t ? `\n\n## ${t}\n\n` : '\n';
  });
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, c) => {
    const t = stripTags(c);
    return t ? `\n\n### ${t}\n\n` : '\n';
  });
  md = md.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_, c) => {
    const t = stripTags(c);
    return t ? `\n\n#### ${t}\n\n` : '\n';
  });

  // 줄바꿈/리스트/인용구 변환 (blockquote도 내부 제목/리스트가 있을 수 있어 태그만 줄바꿈 처리)
  md = md.replace(/<br\s*\/?>/gi, '\n');
  md = md.replace(/<hr\s*\/?>/gi, '\n---\n');
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, c) => {
    const t = stripTags(c);
    return t ? `\n- ${t}` : '';
  });
  md = md.replace(/<blockquote[^>]*>/gi, '\n\n');
  md = md.replace(/<\/blockquote>/gi, '\n\n');
  md = md.replace(/<\/(?:p|div|tr|section|article|ul|ol|table)>/gi, '\n');
  md = md.replace(/<(?:p|div|section|article|ul|ol|table)(?:\s[^>]*)?>/gi, '\n');
  md = md.replace(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi, (_, c) => ` | ${stripTags(c)} `);
  md = md.replace(/<img[^>]*>/gi, '');
  md = md.replace(/<[^>]+>/g, '');

  md = decodeHtmlEntities(md);

  const lines = md
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, idx, arr) => {
      if (line === '') return idx > 0 && arr[idx - 1] !== '';
      return true;
    });

  return lines.join('\n').trim();
}

function markdownToPlainText(md) {
  return md
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/\*\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isTargetPatchSlug(slug) {
  // 2020년(10.1) 이후 공식 패치 노트 URL 패턴 (9.x 2019년 패치 및 비패치 공지 제외)
  return /^(?:teamfight-tactics-patch-|tft-patch-)(1[0-9]|2[0-9])-\d+(?:-notes)?(?:-2025)?$/i.test(
    slug
  );
}

function parseVersionFromSlug(slug, publishDate) {
  const m = slug.match(/(?:teamfight-tactics-patch-|tft-patch-)(\d+)-(\d+)/i);
  const major = m ? Number(m[1]) : 0;
  const minor = m ? Number(m[2]) : 0;
  const year = publishDate ? Number(publishDate.slice(0, 4)) : 0;
  const baseVersion = `${major}.${minor}`;
  const isSetAlignedEra = year >= 2025 || major >= 15;
  return {
    version: baseVersion,
    major,
    minor,
    isSetAlignedEra,
    displayVersion:
      year === 2025 && (major === 13 || major === 14) ? `${baseVersion} (2025)` : baseVersion,
  };
}

function extractSectionsAndMidPatches(markdown, title) {
  const lines = markdown.split('\n');
  const sectionHeadings = [];
  const midPatchEvents = [];

  let inMidPatchSection = false;

  for (const line of lines) {
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const heading = hMatch[2].trim();
      if (heading) {
        sectionHeadings.push({ level, heading });
      }

      if (
        /추가\s*패치|긴급\s*패치|핫픽스|mid-?patch|b\s*패치|패치\s*후\s*수정|밸런스\s*긴급/i.test(
          heading
        )
      ) {
        inMidPatchSection = true;
      } else if (level <= 2 && !/\d+월\s*\d+일/.test(heading)) {
        inMidPatchSection = false;
      }

      if (inMidPatchSection && /\d{1,2}월\s*\d{1,2}일|\d+\.\d+[bc]\b/i.test(heading)) {
        midPatchEvents.push(heading);
      }
    } else if (inMidPatchSection) {
      // 본문 내 굵은 날짜 헤더 패턴 (예: **7월 23일 추가 패치**, **10.14b 패치**)
      const boldDate = line.match(/^\*\*(.+?(?:\d{1,2}월\s*\d{1,2}일|\d+\.\d+[bc]).*?)\*\*$/i);
      if (boldDate) {
        midPatchEvents.push(boldDate[1].trim());
      }
    }
  }

  // 본문 전체에서 추가 패치 날짜 패턴 보조 탐지
  const inlineMidMatches = [
    ...markdown.matchAll(/(?:^|\n)(?:#{2,4}\s*|\*\*)(\d{1,2}월\s*\d{1,2}일[^\n*]{0,40})/g),
  ].map((m) => m[1].replace(/\*\*/g, '').trim());

  const bPatchMatches = [
    ...markdown.matchAll(/\b((?:1[0-9]|2[0-9])\.\d+[bc])\s*(?:패치|업데이트|추가|밸런스)/gi),
  ].map((m) => m[1].toLowerCase());

  const uniqueMidEvents = [...new Set([...midPatchEvents, ...inlineMidMatches])].filter(
    (item) =>
      !/출시|시작|종료|예정|까지|이벤트|상점|보물|패스|배틀패스|사전/.test(item) ||
      /추가|패치|밸런스|수정|핫픽스|버그/i.test(item)
  );

  const hasMidPatchHeading = sectionHeadings.some((h) =>
    /추가\s*패치|긴급\s*패치|핫픽스|mid-?patch|b\s*패치/i.test(h.heading)
  );
  const titleIndicatesRevision = /수정|\bb\s*패치|\d+\.\d+b/i.test(title);
  const hasMidPatchUpdate =
    hasMidPatchHeading || uniqueMidEvents.length > 0 || bPatchMatches.length > 0 || titleIndicatesRevision;

  return {
    sectionHeadings,
    hasMidPatchUpdate,
    midPatchEvents: uniqueMidEvents,
    bPatchVersions: [...new Set(bPatchMatches)],
  };
}

function extractPatchFromNextData(nextData, url, slug) {
  const page = nextData?.props?.pageProps?.page;
  if (!page || !Array.isArray(page.blades)) {
    throw new Error(`유효한 __NEXT_DATA__ blades가 없습니다: ${url}`);
  }

  const masthead = page.blades.find((b) => b.type === 'articleMasthead') || {};
  const title = stripTags(masthead.title || page.title || slug);
  const description = stripTags(masthead.description?.body || '');
  const publishDate = masthead.publishDate || page.publishedAt || '';
  const authors = Array.isArray(masthead.authors)
    ? masthead.authors.map((a) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean)
    : [];
  const tags = Array.isArray(masthead.tags)
    ? masthead.tags.map((t) => (typeof t === 'string' ? t : t?.title || '')).filter(Boolean)
    : [];
  const bannerUrl = masthead.banner?.url || '';

  const mdBlocks = [];
  const bladeTypes = [];

  for (const blade of page.blades) {
    if (
      blade.type === 'riotbar' ||
      blade.type === 'articleMasthead' ||
      blade.type === 'articleCardCarousel'
    ) {
      continue;
    }
    bladeTypes.push(blade.type);

    if (blade.type === 'patchNotesRichText' && blade.richText?.body) {
      const converted = htmlToMarkdown(blade.richText.body);
      if (converted) mdBlocks.push(converted);
    } else if (blade.type === 'characterChanges') {
      const sectionLines = [];
      if (blade.title) {
        sectionLines.push(`## ${stripTags(blade.title)}`);
      }
      for (const ch of blade.characters || []) {
        if (ch.name) {
          sectionLines.push(`### ${stripTags(ch.name)}`);
        }
        for (const change of ch.changes || []) {
          if (change.title) {
            sectionLines.push(`### ${stripTags(change.title)}`);
          }
          if (change.description?.body) {
            const converted = htmlToMarkdown(change.description.body);
            if (converted) sectionLines.push(converted);
          }
        }
      }
      if (sectionLines.length > 0) {
        mdBlocks.push(sectionLines.join('\n\n'));
      }
    } else if (blade.richText?.body) {
      const converted = htmlToMarkdown(blade.richText.body);
      if (converted) mdBlocks.push(converted);
    }
  }

  const markdown = mdBlocks.join('\n\n').trim();
  const plainText = markdownToPlainText(markdown);
  const versionInfo = parseVersionFromSlug(slug, publishDate);
  const { sectionHeadings, hasMidPatchUpdate, midPatchEvents, bPatchVersions } =
    extractSectionsAndMidPatches(markdown, title);

  const lines = plainText ? plainText.split('\n') : [];
  const bulletCount = (markdown.match(/^- /gm) || []).length;
  const changeArrowCount = (plainText.match(/>>>|⇒|→|->/g) || []).length;

  return {
    slug,
    url,
    title,
    description,
    publishDate,
    date: publishDate ? publishDate.slice(0, 10) : 'unknown',
    year: publishDate ? Number(publishDate.slice(0, 4)) : 0,
    month: publishDate ? Number(publishDate.slice(5, 7)) : 0,
    ...versionInfo,
    authors,
    tags,
    bannerUrl,
    bladeTypes: [...new Set(bladeTypes)],
    hasMidPatchUpdate,
    midPatchEvents,
    bPatchVersions,
    sectionHeadings,
    stats: {
      charCount: plainText.length,
      lineCount: lines.length,
      bulletCount,
      changeArrowCount,
      headingCount: sectionHeadings.length,
      midPatchEventCount: Math.max(midPatchEvents.length, bPatchVersions.length),
    },
    markdown,
    plainText,
  };
}

async function fetchWithRetry(url, retries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * attempt));
      }
    }
  }
  throw lastErr;
}

function buildMarkdownDocument(patch) {
  const metaHeader = [
    `# ${patch.title}`,
    '',
    `- **버전**: ${patch.displayVersion}`,
    `- **발행일**: ${patch.date} (${patch.publishDate})`,
    `- **원문 URL**: ${patch.url}`,
    `- **작성자**: ${patch.authors.length ? patch.authors.join(', ') : 'Riot Games'}`,
    `- **추가 패치(B패치/수정) 포함 여부**: ${patch.hasMidPatchUpdate ? '예' : '아니오'}`,
    `- **정량 요약**: 본문 ${patch.stats.charCount.toLocaleString()}자 · 항목 ${patch.stats.bulletCount}개 · 수치 변경 화살표 ${patch.stats.changeArrowCount}건`,
    '',
    '---',
    '',
  ].join('\n');

  return `${metaHeader}${patch.markdown}\n`;
}

async function main() {
  fs.mkdirSync(PATCHES_DIR, { recursive: true });

  console.log(`[1/3] 공식 한국어 사이트맵 조회 중: ${SITEMAP_URL}`);
  const sitemapXml = await fetchWithRetry(SITEMAP_URL);
  const allUrls = [...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);

  const targetEntries = allUrls
    .filter((u) => u.includes('/ko-kr/news/game-updates/'))
    .map((url) => {
      const slug = url
        .replace('https://teamfighttactics.leagueoflegends.com/ko-kr/news/game-updates/', '')
        .replace(/\/$/, '');
      return { url, slug };
    })
    .filter(({ slug }) => isTargetPatchSlug(slug));

  console.log(`[2/3] 2020년~현재 패치노트 대상 ${targetEntries.length}건 발견. 수집 시작 (동시성=${CONCURRENCY})...`);

  // 기존 캐시 인덱스 로드 (중단 재개 지원)
  const existingBySlug = new Map();
  if (!FORCE_REFRESH && fs.existsSync(path.join(OUTPUT_DIR, 'all-patches.jsonl'))) {
    const rawLines = fs
      .readFileSync(path.join(OUTPUT_DIR, 'all-patches.jsonl'), 'utf-8')
      .split('\n')
      .filter(Boolean);
    for (const line of rawLines) {
      try {
        const obj = JSON.parse(line);
        if (obj.slug && obj.plainText && obj.plainText.length > 200) {
          existingBySlug.set(obj.slug, obj);
        }
      } catch {
        // ignore corrupt line
      }
    }
  }

  const results = [];
  const failures = [];
  let completed = 0;

  let cursor = 0;
  async function worker() {
    while (cursor < targetEntries.length) {
      const idx = cursor++;
      const { url, slug } = targetEntries[idx];

      try {
        let patch;
        if (existingBySlug.has(slug)) {
          patch = existingBySlug.get(slug);
        } else {
          const html = await fetchWithRetry(url);
          const nextMatch = html.match(
            /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
          );
          if (!nextMatch) {
            throw new Error(`__NEXT_DATA__ 없음: ${url}`);
          }
          const nextData = JSON.parse(nextMatch[1]);
          patch = extractPatchFromNextData(nextData, url, slug);
        }

        if (patch.year >= 2020) {
          results.push(patch);
        }
      } catch (err) {
        failures.push({ url, slug, error: err instanceof Error ? err.message : String(err) });
      } finally {
        completed++;
        if (completed % 20 === 0 || completed === targetEntries.length) {
          console.log(`  진행률: ${completed}/${targetEntries.length} (성공 ${results.length}, 실패 ${failures.length})`);
        }
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // 발행일 오름차순 정렬 (같은 날이면 버전 순)
  results.sort((a, b) => {
    if (a.publishDate !== b.publishDate) {
      return a.publishDate.localeCompare(b.publishDate);
    }
    if (a.major !== b.major) return a.major - b.major;
    return a.minor - b.minor;
  });

  console.log(`[3/3] 총 ${results.length}건 패치노트 파일 저장 중...`);

  const indexEntries = [];
  const jsonlLines = [];

  for (const patch of results) {
    const yearDir = path.join(PATCHES_DIR, String(patch.year));
    fs.mkdirSync(yearDir, { recursive: true });

    const safeFileBase = `${patch.date}_${patch.slug}`;
    const jsonRelPath = path.join('patches', String(patch.year), `${safeFileBase}.json`);
    const mdRelPath = path.join('patches', String(patch.year), `${safeFileBase}.md`);

    fs.writeFileSync(
      path.join(OUTPUT_DIR, jsonRelPath),
      JSON.stringify(patch, null, 2),
      'utf-8'
    );
    fs.writeFileSync(
      path.join(OUTPUT_DIR, mdRelPath),
      buildMarkdownDocument(patch),
      'utf-8'
    );

    const { markdown: _md, plainText: _pt, ...summary } = patch;
    indexEntries.push({
      ...summary,
      files: {
        json: jsonRelPath.replace(/\\/g, '/'),
        markdown: mdRelPath.replace(/\\/g, '/'),
      },
    });

    jsonlLines.push(JSON.stringify(patch));
  }

  const indexPayload = {
    generatedAt: new Date().toISOString(),
    source: SITEMAP_URL,
    totalCount: results.length,
    dateRange: {
      from: results[0]?.date || null,
      to: results[results.length - 1]?.date || null,
    },
    failureCount: failures.length,
    failures,
    patches: indexEntries,
  };

  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'index.json'),
    JSON.stringify(indexPayload, null, 2),
    'utf-8'
  );
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'all-patches.jsonl'),
    jsonlLines.join('\n') + '\n',
    'utf-8'
  );

  console.log('\n=== 수집 완료 ===');
  console.log(`총 저장 패치 수: ${results.length}건 (실패: ${failures.length}건)`);
  console.log(`기간: ${indexPayload.dateRange.from} ~ ${indexPayload.dateRange.to}`);
  console.log(`저장 경로: ${OUTPUT_DIR}`);
  if (failures.length > 0) {
    console.log('실패 목록:', failures);
  }
}

await main();
