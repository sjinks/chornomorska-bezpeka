# Verified publication author credits

On 1 January 2027 the archive owner provided an editorial spreadsheet with
Ukrainian navigation names (column D) and names in the publication's language
(column E). The review matched 295 nonempty article rows by year, issue
number, cumulative issue number, title and page, including all 169
Russian- and English-language publications with credited authors.

All 169 Ukrainian navigation names and their order already agreed with the
catalogue. On 159 articles the publication-language names also agreed.
For ten articles column E expands or corrects the existing byline. The
overrides in `publication-author-credits.json` retain the source import
unchanged and apply the verified bibliographic credit by stable article ID
during generation. The Ukrainian author entities, search associations,
article URLs, author IDs and other metadata remain unchanged. No names are
translated automatically.

When updating this file, verify each article against the editorial source.
The generator rejects an unknown or duplicate ID, a changed or mismatching
Ukrainian byline, or a mismatching number of credited names. If the catalogue
is revised, reconcile the affected entry before rebuilding.
