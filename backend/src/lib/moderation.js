import { chatCompletion } from './llm.js';

const BAD_WORDS = [
  'fuck',
  'fucker',
  'fuckers',
  'fucking',
  'fucked',
  'fucks',
  'fuckwit',
  'fuckhead',
  'fuckface',
  'motherfucker',
  'motherfuckers',
  'motherfucking',
  'mofo',
  'fck',
  'fuk',
  'fuking',
  'bitch',
  'bitches',
  'bitching',
  'bitchy',
  'btch',
  'bastard',
  'bastards',
  'bstrd',
  'asshole',
  'assholes',
  'arsehole',
  'arseholes',
  'dumbass',
  'jackass',
  'dipshit',
  'shit',
  'shits',
  'shitty',
  'bullshit',
  'dick',
  'dicks',
  'dickhead',
  'dickheads',
  'cocksucker',
  'prick',
  'pussy',
  'pussies',
  'cunt',
  'cunts',
  'slut',
  'sluts',
  'slutty',
  'whore',
  'whores',
  'skank',
  'twat',
  'wanker',
  'tosser',
  'bollocks',
  'idiot',
  'idiots',
  'idiotic',
  'moron',
  'morons',
  'retard',
  'retards',
  'retarded',
  'loser',
  'scumbag',
  'douche',
  'douchebag',
  'nigger',
  'niggers',
  'nigga',
  'niggas',
  'faggot',
  'faggots',
  'fag',
  'fags',
  'kike',
  'chink',
  'spic',
  'paki',
  'nazi',
  'nazis',
  'rape',
  'rapist',
  'terrorist',
  'stfu',
  'gtfo',
  'kys',
  'madarchod',
  'behenchod',
  'bhenchod',
  'chutiya',
  'gandu',
  'harami',
  'kamina',
  'randi',
  'bhosdike',
  'lodu',
];

const BAD_PHRASES = [
  'fuck off',
  'fuck you',
  'fuck u',
  'f off',
  'f you',
  'shut the fuck up',
  'kill yourself',
  'kill urself',
  'go kill yourself',
  'go die',
  'you should die',
  'hate you',
  'piece of shit',
  'son of a bitch',
  'eat shit',
  'suck my dick',
  'blow me',
  'a hole',
  'a-hole',
  'ass hole',
  'mother fucker',
  'mother fucking',
  'bull shit',
  'dip shit',
  'dick head',
  'dumb ass',
  'jack ass',
];

// Explicit masked-token patterns (e.g. f*ck, f**k, b*tch, sh*t, c*nt, a**hole, d*ck, p*ssy)
const MASKED_PATTERNS = [
  /\bf+[\s*._\-+#]+(?:[\s*._\-+#u]+)?c+[\s*._\-+#]*k+\w*\b/i,
  /\bf+[\s*._\-+#]+[\s*._\-+#][\s*._\-+#]*k+\w*\b/i,
  /\bb+[\s*._\-+#]*[i1!*._\-+#]+[\s*._\-+#]*t+[\s*._\-+#]*c+[\s*._\-+#]*h+\w*\b/i,
  /\bs+[\s*._\-+#]*h+[\s*._\-+#]*[i1!*._\-+#]+[\s*._\-+#]*t+\w*\b/i,
  /\bc+[\s*._\-+#]*[u*._\-+#]+[\s*._\-+#]*n+[\s*._\-+#]*t+\w*\b/i,
  /\ba+[\s*._\-+#]*[s$*._\-+#][\s*._\-+#]*[s$*._\-+#][\s*._\-+#]*h+[\s*._\-+#]*o+[\s*._\-+#]*l+[\s*._\-+#]*e+\w*\b/i,
  /\bd+[\s*._\-+#]*[i1!*._\-+#]+[\s*._\-+#]*c+[\s*._\-+#]*k+(?:head|s)?\b/i,
  /\bp+[\s*._\-+#]*[u*._\-+#]+[\s*._\-+#]*s+[\s*._\-+#]*s+[\s*._\-+#]*y+\b/i,
  /\bw+[\s*._\-+#]*h+[\s*._\-+#]*[o0*._\-+#]+[\s*._\-+#]*r+[\s*._\-+#]*e+\w*\b/i,
  /\bs+[\s*._\-+#]*l+[\s*._\-+#]*[u*._\-+#]+[\s*._\-+#]*t+\w*\b/i,
  /\ba[\s\-]*hole\b/i,
];

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const WORD_REGEX = new RegExp(`\\b(?:${BAD_WORDS.map(escapeRegex).join('|')})\\b`, 'i');
const PHRASE_REGEXES = BAD_PHRASES.map(
  (p) => new RegExp(`\\b${p.split(/[\s-]+/).map(escapeRegex).join('[\\s._\\-*]+')}\\b`, 'i')
);

const LEET_MAP = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
  '!': 'i',
  '+': 't',
};

function normalizeLeet(text) {
  return text.toLowerCase().replace(/[013457@$!+]/g, (ch) => LEET_MAP[ch] || ch);
}

// Collapse sequences of 3+ single letters separated by spaces/dots/stars/hyphens
// e.g. "f u c k" -> "fuck", "b.i.t.c.h" -> "bitch", "s t f u" -> "stfu"
function collapseSpacedLetters(text) {
  return text.replace(/(?:^|\b)([a-z](?:[\s._\-*]+[a-z]){2,})(?=\b|$)/gi, (match) =>
    match.replace(/[\s._\-*]+/g, '')
  );
}

// Replace obfuscation symbols inside words (like f*ck, b*tch) when checking exact words
function collapseRepeats(text, maxRepeat = 1) {
  const re = maxRepeat === 1 ? /(.)\1+/g : /(.)\1{2,}/g;
  return text.replace(re, (_, ch) => ch.repeat(maxRepeat));
}

function testWordAndPhrase(candidate) {
  if (!candidate) return false;
  if (WORD_REGEX.test(candidate)) return true;
  if (PHRASE_REGEXES.some((re) => re.test(candidate))) return true;
  return false;
}

function localModerationHit(text) {
  const raw = text.toLowerCase();

  // 1. Direct word & phrase check
  if (testWordAndPhrase(raw)) return 'keyword';

  // 2. Masked profanity regexes (f*ck, b*tch, a**hole, etc.)
  if (MASKED_PATTERNS.some((re) => re.test(raw))) return 'masked_profanity';

  // 3. Leet-speak normalization (b1tch, a$$hole, sh!t, etc.)
  const leet = normalizeLeet(raw);
  if (testWordAndPhrase(leet)) return 'obfuscated_profanity';
  if (MASKED_PATTERNS.some((re) => re.test(leet))) return 'masked_profanity';

  // 4. Spaced-letter obfuscation (f u c k, b i t c h, s t f u, k y s)
  const despacedRaw = collapseSpacedLetters(raw);
  const despacedLeet = collapseSpacedLetters(leet);
  if (testWordAndPhrase(despacedRaw) || testWordAndPhrase(despacedLeet)) {
    return 'spaced_profanity';
  }

  // 5. Punctuation stripped between word chars (f.u.c.k -> fuck)
  const dePunctLeet = leet.replace(/([a-z])[*._\-]+(?=[a-z])/g, '$1');
  if (testWordAndPhrase(dePunctLeet)) return 'obfuscated_profanity';

  // 6. Repeated-character stretching (fuuuuck, biiiitch, asssshole)
  const squeezed2 = collapseRepeats(despacedLeet, 2);
  const squeezed1 = collapseRepeats(despacedLeet, 1);
  if (testWordAndPhrase(squeezed2) || testWordAndPhrase(squeezed1)) {
    return 'stretched_profanity';
  }

  // 7. Standalone "ass" abuse check (word boundary avoids pass/class/grass/assistant)
  if (/\bass\b/i.test(leet)) return 'keyword';

  return null;
}

/**
 * Moderate chat text.
 * Returns { allowed: boolean, reason?: string }.
 */
export async function moderateText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { allowed: false, reason: 'empty' };
  }

  // Always enforce local profanity/slur/abuse check first — never fail open on obvious profanity.
  const localHit = localModerationHit(text);
  if (localHit) {
    return { allowed: false, reason: localHit };
  }

  // Run LLM moderation if configured
  if (process.env.LLM_API_KEY) {
    const verdict = await chatCompletion(
      [
        {
          role: 'system',
          content:
            'You are a strict chat moderator for a cricket fan app. Reply with ONLY JSON: {"abusive":true} or {"abusive":false}. Treat profanity, slurs, hate speech, threats, harassment, self-harm encouragement, and severe insults as abusive. Friendly cricket banter is allowed.',
        },
        { role: 'user', content: text.slice(0, 500) },
      ],
      { timeoutMs: 1500, maxTokens: 40, temperature: 0 }
    );

    if (verdict) {
      try {
        const start = verdict.indexOf('{');
        const end = verdict.lastIndexOf('}');
        if (start >= 0 && end > start) {
          const parsed = JSON.parse(verdict.slice(start, end + 1));
          if (parsed.abusive) return { allowed: false, reason: 'llm_moderation' };
          return { allowed: true };
        }
      } catch {
        /* fall through to regex check */
      }
      if (/\babusive["']?\s*:\s*true\b/i.test(verdict)) {
        return { allowed: false, reason: 'llm_moderation' };
      }
    }
  }

  return { allowed: true };
}

export async function isAbusive(text) {
  const result = await moderateText(text);
  return !result.allowed;
}
