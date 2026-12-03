# Source metadata from a DOI or arXiv id

Research for [issue #28](https://github.com/dr-tacomancer/fan-plugins/issues/28), checked
2026-12-03.

Three kinds of statement appear below:

- **Documented**: stated on the service's own page, linked next to the statement.
- **Observed**: seen in a live, unauthenticated `curl` request on 2026-12-03. No contact details
  were sent. Observed behaviour is not a promise by the service.
- **Not confirmed**: neither of the above settles it.

## Answer

All of these services can be called without a key, an account or contact details.

- **For a DOI**, ask doi.org for CSL-JSON (a common JSON format for citations). One request shape
  covers Crossref, DataCite and mEDRA DOIs.
- **For an arXiv id**, ask the arXiv API. Of the services checked, only it returned the author's
  journal reference. DataCite also holds arXiv records and is a possible fallback.
- **Obsidian's `requestUrl`** has what is needed for these GET requests: a URL, custom headers
  (for `Accept`), the status code and the body as text. This is from the type definitions, not
  from a run inside Obsidian.

These are suggestions drawn from the findings, not a decision.

## Fields for a source note

[Implementation plan §4.1](../implementation-plan.md) gives a source note `citekey`,
`source-type`, `authors`, `year`, `doi`, `quality`, `findings` and `evidence`. It has no title or
venue property, so storing either one needs a new property.

| Field   | Crossref REST (`message`)         | DataCite REST (`data.attributes`) | CSL-JSON via doi.org      | arXiv API (`entry`)                     |
| ------- | --------------------------------- | --------------------------------- | ------------------------- | --------------------------------------- |
| Title   | `title[]`, `subtitle[]`           | `titles[].title`                  | `title`                   | `title`                                 |
| Authors | `author[]` with `given`, `family` | `creators[]`                      | `author[]`                | `author/name` (one string per author)   |
| Year    | `issued.date-parts[0][0]`         | `publicationYear`                 | `issued.date-parts[0][0]` | year of `published` (version 1)         |
| Venue   | `container-title[]`               | `container` (empty for arXiv)     | `container-title`         | `arxiv:journal_ref` (free text, if any) |
| DOI     | `DOI`                             | `doi`                             | `DOI`                     | `arxiv:doi` (published version, if any) |
| Type    | `type`                            | `types.resourceTypeGeneral`       | `type`                    | none; always an arXiv e-print           |

## Crossref REST API

Request: `GET https://api.crossref.org/works/{doi}`

**Fields (documented).** The
[work format](https://github.com/CrossRef/rest-api-doc/blob/master/api_format.md) marks `title`,
`issued`, `DOI`, `type` and `publisher` as required, and `subtitle`, `author` and
`container-title` as optional. That page is in Crossref's older documentation repository; the
current schema is in the [Swagger page](https://api.crossref.org/). A real record can still lack
or leave empty a "required" value, so treat every field as optional (our advice).

**Types (observed).** [`/types`](https://api.crossref.org/types) lists 30, including
`journal-article`, `proceedings-article`, `book`, `book-chapter`, `report`, `dissertation`,
`dataset`, `standard`, `posted-content` (preprints and similar) and `peer-review`.

**Key and contact details (documented).** None needed:
[no sign-up](https://www.crossref.org/documentation/retrieve-metadata/rest-api/). Sending an email
address (`mailto` or in the agent header) moves a client to the "polite" pool. A paid Plus service
uses a key. See
[access and authentication](https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/).

**Rate limits (documented, same page).**

| Pool   | Single DOI lookups       | List and search queries |
| ------ | ------------------------ | ----------------------- |
| Public | 5 per second, 1 at once  | 1 per second, 1 at once |
| Polite | 10 per second, 3 at once | 3 per second, 3 at once |

Going over returns 429. Rare manual blocks return 403. Responses carry `x-rate-limit-limit`,
`x-rate-limit-interval` and `x-concurrency-limit` headers.

**Reuse (documented).** Crossref says
[almost none of the metadata is subject to copyright](https://www.crossref.org/documentation/retrieve-metadata/rest-api/);
some abstracts may be.

**Unknown id.** Documented as 404 in the
[Swagger description](https://api.crossref.org/swagger-docs). Observed: 404 with the plain-text
body `Resource not found.`, not JSON. A DataCite DOI (an arXiv one) gets the same 404, so a 404
here does not mean the DOI does not exist.

## DataCite REST API

Request: [`GET https://api.datacite.org/dois/{doi}`](https://support.datacite.org/docs/api-get-doi)

**Fields (documented).** The metadata schema makes identifier, creator, title, publisher,
publication year and resource type
[mandatory](https://datacite-metadata-schema.readthedocs.io/en/4.6/properties/overview/). The
[type values](https://datacite-metadata-schema.readthedocs.io/en/4.6/appendices/appendix-1/resourceTypeGeneral/)
include `JournalArticle`, `ConferencePaper`, `Preprint`, `Book`, `BookChapter`, `Dissertation`,
`Report`, `Dataset`, `Software`, `Text` and `Other`. `publisher` is not a venue: for arXiv records
it is `arXiv`.

**Key and contact details (documented).** The
[public API needs no authentication](https://support.datacite.org/docs/api).

**Rate limits (documented).** Per IP address,
[per 5 minutes](https://support.datacite.org/docs/rate-limit): 500 requests unidentified, 1000
with an email address in `User-Agent` or `mailto`, 3000 authenticated. Going over returns 429, and
DataCite asks clients to back off between retries.

**Reuse (documented).** DataCite releases its metadata under
[CC0](https://support.datacite.org/docs/datacite-data-file-use-policy) and asks for credit as the
source.

**Unknown id.** [Documented](https://support.datacite.org/docs/api-error-codes) as 404 "The
resource you are looking for doesn't exist." Observed: 404 with that message in a JSON `errors`
array. A Crossref DOI gets the same 404.

## doi.org content negotiation

Request: `GET https://doi.org/{doi}` with `Accept: application/vnd.citationstyles.csl+json`

**How it works (documented).**
[Content negotiation](https://citation.doi.org/docs.html) means asking for a format in the
`Accept` header. doi.org redirects the request to the DOI's registration agency (the organisation
that issued it). CSL-JSON is supported by Crossref, DataCite and mEDRA. The page says "most"
agencies support content negotiation, so some DOIs may not return metadata.

Observed redirects: Crossref DOIs go to
`api.crossref.org/v1/works/{doi}/transform`, DataCite DOIs to `data.crosscite.org/{doi}`.

**Fields.** The documented sample has `title`, `author` (`family`, `given`), `issued`,
`container-title`, `publisher`, `DOI`, `URL`, `type`, `volume`, `issue` and `page`.

**Type values differ by agency (observed).** The documented sample uses `article-journal`, which
is the CSL name. A Crossref DOI returned `journal-article`, which is Crossref's name. DataCite
returned CSL names (`article` for one arXiv record). Any mapping to `source-type` has to accept
both vocabularies.

**Key and contact details.** The documentation asks for none.

**Rate limits.** The doi.org page gives none. DataCite states
[1000 requests per 5 minutes per IP](https://support.datacite.org/docs/rate-limit) for content
negotiation on its DOIs. Observed: a Crossref redirect target returned the public-pool headers
(5 per second, 1 at once). A doi.org proxy limit is **not confirmed**.

**Errors (documented).** 200 OK, 204 no metadata available, 404 DOI does not exist, 406 format not
available. Observed: an unknown DOI gives 404 with an HTML error page.

**Which agency (documented).**
[`GET https://doi.org/doiRA/{doi}`](https://www.doi.org/the-identifier/resources/factsheets/doi-resolution-documentation)
returns the registration agency as JSON, if a client wants to call an agency's own API instead.

## arXiv API

Request: `GET https://export.arxiv.org/api/query?id_list={id}`

The [user manual](https://info.arxiv.org/help/api/user-manual.html) gives the base URL with
`http`; `https` worked when observed.

**Fields (documented).** The response is Atom XML. Each entry has `title`, `id`, `published`
(submission of version 1), `updated`, `summary`, `author` with `name` and optional
`arxiv:affiliation`, `category`, `arxiv:primary_category`, `link`, and optionally
`arxiv:comment`, `arxiv:journal_ref` and `arxiv:doi`. The last two appear only if the author
supplied them. There is no publication type. `arxiv:doi` is the DOI of an external version, not
the `10.48550` arXiv DOI.

**Ids (documented).** Two [formats](https://info.arxiv.org/help/arxiv_identifier.html):
`YYMM.NNNN` or `YYMM.NNNNN` since April 2007, and `archive/YYMMNNN` (optionally
`archive.XX/YYMMNNN`) before. A `v2` suffix picks a version; without it the latest is returned.

**Key and contact details.** The manual and
[terms of use](https://info.arxiv.org/help/api/tou.html) ask for neither.

**Usage rules (documented, terms of use).**

- At most one request every three seconds, over one connection at a time, counted across all of
  your machines.
- Descriptive metadata is CC0. Do not serve e-prints (PDFs, source) from your own servers without
  permission or a licence that allows it.
- Link to the abstract page when directing users to a paper.
- Do not present the project as endorsed by arXiv.

The manual also asks clients to cache results; they do not need to repeat a query more than once a
day.

**Unknown or bad id.** The manual says errors are an Atom feed with one error entry, and shows
`1234.12345` as an "incorrect id format" example. It does not describe a well-formed id that does
not exist. Observed:

| `id_list`       | Status | Body                                                                |
| --------------- | ------ | ------------------------------------------------------------------- |
| `2501.99999`    | 200    | feed with no entry, `totalResults` 0                                |
| `1234.12345`    | 200    | the same, despite the manual's example                              |
| `1706.03762v99` | 200    | the same                                                            |
| `notanid`       | 400    | one entry titled `Error`, summary `incorrect id format for notanid` |

So a client must treat "no entry" as not found, and must check for the error entry rather than
read it as a paper.

**Rate-limit response.** The status code arXiv returns when a client goes too fast is **not
confirmed**.

## arXiv DOIs (`10.48550/arXiv.*`)

**Documented** ([arXiv DOI help](https://info.arxiv.org/help/doi.html)):

- arXiv id `2202.01037` has DOI `10.48550/arXiv.2202.01037`.
- arXiv registers these with DataCite, not Crossref.
- The DOI resolves to the abstract page and always points to the latest version.
- A new version updates the same record; it gets no new DOI.

**Observed:**

- `doiRA` reports `DataCite`; Crossref REST returns 404.
- Old-style ids work: `10.48550/arXiv.hep-th/9901001` redirects to the abstract page. The help
  page does not mention old-style ids.
- A version suffix does not work: `10.48550/arXiv.1706.03762v2` returns 404. Strip `vN` before
  building the DOI.
- DataCite returns the DOI in lower case and CSL-JSON in upper case. Compare DOIs without regard
  to case.
- The DataCite record has no journal name. Where a journal version exists, the record can link to
  its DOI: `10.48550/arXiv.1207.7214` has a `relatedIdentifiers` entry `IsVersionOf`
  `10.1016/j.physletb.2012.08.020`.
- The type is not consistent: one record is `Preprint` (CSL `article`), another `Text` (CSL
  `article-journal`).

## Obsidian `requestUrl`

From `obsidian.d.ts`, package version 1.14.4 (also in the
[API repository](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts)):

- "Similar to `fetch`, request a URL using HTTP/HTTPS, without any CORS restrictions."
- Parameters: `url`, `method`, `contentType`, `body`, `headers`, `throw`.
- Response: `status`, `headers`, `arrayBuffer`, `json`, `text`.
- `throw` defaults to `true` for status 400 and above. Set it to `false` to read 404 and 429
  responses as ordinary results.

What this means for these services:

- The `Accept` header for content negotiation can be set through `headers`.
- arXiv returns XML, so read `text` and parse it. Do not use `json` for arXiv, nor for the
  plain-text and HTML error bodies above.
- There is no timeout or cancel parameter, so the plugin would have to give up waiting itself.
- The API does not queue or rate-limit. The plugin must space arXiv requests three seconds apart.

**Not confirmed** (the type definitions do not say, and nothing was run in Obsidian):

- whether redirects are followed, which doi.org content negotiation depends on;
- what `User-Agent` is sent and whether it can be overridden;
- how response header names are capitalised.

The redirect point should be tried in Obsidian before relying on doi.org. If it fails, call
`doiRA` and then the Crossref or DataCite REST API directly.

## Obsidian directory policy

The [developer policies](https://docs.obsidian.md/Community+directory/Developer+policies) allow
network use only if the README clearly explains which remote services are used and why. They also
forbid client-side telemetry.
