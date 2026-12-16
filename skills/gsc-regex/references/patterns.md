# Ready patterns

Each heading is the name used by `scripts/gsc-regex.mjs --preset <name>`. Paste the pattern as it is into
Custom (regex) → Matches regex.

## Length

### long-tail

At least five runs of characters separated by spaces. These are usually words, but a lone dash counts as one and
`how-to-check` is a single run. `{4,}` is five or more, `{7,}` is eight or more. The popular `^(\w+\s){4,}\w+$` lost 13% to
85% of these queries on 23 tested sites.

```text
^\S+(\s\S+){4,}$
```

### short-head

One or two words.

```text
^\S+(\s\S+)?$
```

## Questions

### questions-en

```text
^(who|what|where|when|why|how|which|can|do|does|is|are)\b
```

### questions-pl

```text
^(jak|jaki|jaka|jakie|co|czy|kiedy|gdzie|dlaczego|ile|kto|kt[óo]r[yae])(\s|$)
```

### questions-de

```text
^(wie|was|wo|wann|warum|welche|welcher|welches|wer|kann)(\s|$)
```

### questions-no

```text
^(hva|hvor|hvordan|hvilken|hvilket|hvilke|hvorfor|når|kan|er)(\s|$)
```

## AI Mode follow-ups

Short replies that make sense only inside a conversation. Google counts every follow-up in AI Mode as a new query
([Search Console Help](https://support.google.com/webmasters/answer/7042828?hl=en)) but does not label it. The patterns
are a clue, not proof that a query came from AI Mode: some come from voice search.

### ai-follow-ups-en

```text
^(yes|no|ok|sure|more)(\s+please)?$|^(can you\s+)?(show|give|send) me(\s|$)|^what about\s
```

### ai-follow-ups-pl

```text
^(tak|nie|ok|wi[ęe]cej)(\s+prosz[ęe])?$|^(poka[żz]|podaj|znajd[źz]|wyja[śs]nij)(\s|$)
```

## Comparisons

### comparisons-en

Add `top`, `best` or `reviews?` only inside the boundaries: a loose `top` matches `stop`.

```text
(^|\s)(vs|versus|alternatives?|compare|comparison)(\s|$)
```

### comparisons-pl

```text
(^|\s)(vs|por[óo]wnanie|ranking|opinie|zamienniki?|r[óo][żz]nic[ae]|czym (si[ęe] )?r[óo][żz]ni[ąa]?|najleps\S+|lepsz\S+)(\s|$)
```

## Buying intent

### buying-en

`for sale` is missing from most published lists and can hold most of the clicks in this group.

```text
(^|\s)(buy|prices?|pricing|costs?|cheap|discount|deals?|quotes?|for sale)(\s|$)
```

### buying-pl

```text
(^|\s)(cen[ay]|cennik|koszt|kosztuje|tani[oae]?|sklep|kupi[ćcęe]|allegro|olx)(\s|$)
```

### store-en

For a shop with its own premises.

```text
(^|\s)(stores?|shops?|outlet|warehouse)(\s|$)
```

## Local

### near-me

Works in English-speaking markets. Elsewhere people usually type the town.

```text
near me
```

### towns-example

Replace with the towns served. Cut the ending to cover inflected forms.

```text
krak[óo]w|wroc[łl]aw|katowic
```

## Problems

### problems-en

```text
(^|\s)(problems?|issues?|errors?|fix|broken|not working|why)(\s|$)
```

### problems-pl

Not every inflected form is covered (`naprawiony`, `naprawiają`). Add the ones present in the queries. Some matches ask
about the price of a repair, not its cause.

```text
(^|\s)(problem(y|em|u|[óo]w)?|usterk[aię]|awari[aięe]|b[łl][ąaęe]d(y|em|[óo]w)?|objawy|napraw[aęy]|naprawi[ćc]|nie (dzia[łl]a|w[łl][ąa]cza|odpala))(\s|$)
```

## Codes and numbers

### year

`\d{4}` also matches product codes.

```text
(^|\s)20\d\d(\s|$)
```

### part-number-vag

Volkswagen Group part numbers, as an example of describing a format. Other manufacturers need their own pattern.

```text
^[0-9a-z]{3}\s?[0-9]{3}\s?[0-9]{3}(\s?[a-z]{1,2})?(\s?[0-9a-z]{3})?$
```

## Pages (filter: Page)

### language-folder

```text
^https://[^/]+/pl/
```

### anchor-links

Links straight to a section of a page. They collect impressions with hardly any clicks, so exclude them before judging
CTR by page.

```text
#
```

## Broken patterns in circulation

| Published as | Problem | Use |
|---|---|---|
| `^(\w+\s){4,}\w+$` | drops accents, hyphens, apostrophes | `long-tail` |
| `([^" "]*s){7,}?` | lost backslash before `s` | `long-tail` with `{7,}` |
| `b(clean\|fix)b` | lost backslashes: looks for the letter "b" | `\b(clean\|fix)\b` |
| `^(who\|what)\\b` | doubled backslash, copied from code | `questions-en` |
| `geo \| aeo` | the spaces are part of the pattern | `geo\|aeo` |
| `1.4` | an unescaped dot matches any character, so also `104` | `1\.4` |
| `^/blog/` on pages | addresses start with `https://`, so no rows | `/blog/` or the full address |
| `near me\|in [cityname]` | placeholder read as a set of letters | a list of real towns |
| `^(?!.*brand).*$` | lookahead, not in RE2 | the brand name with "Doesn't match regex" |
| `\b(usa\|uk)\b` on Polish or German queries | `\b` fires before an accented letter | `(^\|\s)(usa\|uk)(\s\|$)` |
