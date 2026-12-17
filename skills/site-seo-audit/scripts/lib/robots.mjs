// robots.txt: who may read what (RFC 9309, with the * and $ that Google supports).

import { strictKey, upperEscapes } from './fetch.mjs';

// The names AI companies document for robots.txt: training, search and fetches asked for by a user.
const AI_CRAWLERS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User',
  'Google-Extended', 'Applebot-Extended', 'meta-externalagent', 'FacebookBot', 'CCBot', 'Amazonbot', 'Bytespider', 'Cohere-ai',
];

/** Percent-encodes a rule path, so `Disallow: /zażółć` matches the encoded address. */
const encodePath = (path) => upperEscapes(path.replace(/[^\x21-\x7e]+/g, encodeURIComponent));

/**
 * Only User-agent, Allow and Disallow lines form groups: a Sitemap or Crawl-delay line between two
 * User-agent lines does not split them.
 * @returns {{userAgents: string[], disallowRules: object[], allowRules: object[], sitemaps: string[]}}
 *   a rule is { agent, path }. The result is saved in site.json, and --resume reads it back.
 */
export function readRobots(text) {
  const robots = { userAgents: [], disallowRules: [], allowRules: [], sitemaps: [] };
  let agents = ['*']; // rules above the first User-agent line count for everyone
  let isNaming = false; // between the User-agent lines of one group
  for (const line of text.split(/\r\n?|\n/)) {
    const [, name, value] = line.replace(/#.*/s, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/s) ?? [];
    const field = name?.toLowerCase();
    if (field === 'user-agent') {
      if (!isNaming) agents = [];
      isNaming = true;
      if (!value) continue;
      const agent = value.toLowerCase();
      agents.push(agent);
      robots.userAgents.push(agent); // also without rules: such a crawler may read everything
    } else if (field === 'allow' || field === 'disallow') {
      isNaming = false;
      // An empty Disallow forbids nothing.
      if (!value) continue;
      const path = encodePath(value);
      // A group whose User-agent lines are all empty counts for everyone.
      for (const agent of agents.length ? agents : ['*']) robots[`${field}Rules`].push({ agent, path }); // no spread: a huge file overflows the stack
    } else if (field === 'sitemap' && value) robots.sitemaps.push(value);
  }
  return robots;
}

/** The rules of the crawler's own groups; the * group counts only for a crawler that has none. */
function rulesFor(robots, agent) {
  const token = agent.toLowerCase(); // a site.json of version 1.6.0 holds names as the site wrote them
  const isNamed = robots.userAgents.some((name) => name.toLowerCase() === token);
  const pathsOf = (rules) => rules.filter((rule) => rule.agent.toLowerCase() === (isNamed ? token : '*')).map((rule) => rule.path);
  return { isNamed, disallowed: pathsOf(robots.disallowRules), allowed: pathsOf(robots.allowRules) };
}

function matches(rule, path) {
  const isAnchored = rule.endsWith('$');
  if (!isAnchored && !rule.includes('*')) return path.startsWith(rule);
  const parts = (isAnchored ? rule.slice(0, -1) : rule).split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${parts.join('.*')}${isAnchored ? '$' : ''}`).test(path);
}

/** The longest matching rule decides, and Allow wins a tie. */
export function isAllowed(robots, agent, url) {
  if (!robots) return true;
  const { pathname, search } = new URL(strictKey(url));
  const { disallowed, allowed } = rulesFor(robots, agent);
  const longest = (rules) => rules.reduce((length, rule) => (rule.length > length && matches(rule, pathname + search) ? rule.length : length), -1);
  return longest(allowed) >= longest(disallowed);
}

/** AI crawlers shut out of the whole site, and those whose own group closes a part of it. */
export function aiCrawlerAccess(robots) {
  const isRoot = (path) => path === '/' || path === '/*';
  const access = { blocked: [], partly: [] };
  for (const crawler of AI_CRAWLERS) {
    const { isNamed, disallowed, allowed } = rulesFor(robots, crawler);
    if (disallowed.some(isRoot)) {
      if (!allowed.some(isRoot)) access.blocked.push(crawler);
    } else if (isNamed && disallowed.length) access.partly.push(crawler);
  }
  return access;
}
