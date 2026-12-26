# Platform research for weekly multi-platform posts

**Research date:** December 26, 2026

**Purpose:** Record the platform formats, limits and policies used to plan Phase 4 (weekly multi-platform content) and later phases. This is a product research record, not legal advice and not a promise that a platform will accept or rank a post.

**Method:** Public official help pages and policy pages were read directly on the research date. Web search was unavailable in this environment, so no keyword volume, ranking or traffic estimates are included. Platform rules and upload availability change often. Re-check the linked sources before each release and periodically after release.

**How to read the limits:** Values stated in an official source are marked as verified. Product editorial targets are marked separately. Unverified limits stay soft counters in the app until checked against the live platform.

## 1. Platform summary

| Platform | Role in a weekly packet | Copy-ready fields | Verified constraints and status | Product approach |
|---|---|---|---|---|
| Google Business Profile | Existing local update planner | Existing brief, caption, photo and Excel workflow | Already implemented in Phases 1 to 3 | Keep the existing planner, calendar, caption editor, photo review and Excel history. Weekly packets link to that work instead of creating a second GMB caption flow. |
| Blogger | Owned long-form article | Title, body, labels, search description | Creating, editing, previewing, saving, publishing and scheduling posts is documented. Labels are comma separated. Backup and import use Google Takeout `feed.atom` or legacy `.xml` files, with an option to publish imported content automatically. Content policy applies. Body and title limits were not stated on the retrieved help pages. | Treat Blogger as the primary owned article. Generate a full article draft, labels and short search description. Use product targets and soft counters. |
| Medium | Adapted story or canonical import | Title, subtitle, body, topics | Up to five topics per post is stated in official help. Importing a story from a URL is web only, backdates the post and automatically applies a canonical URL to the original source. Only import content you have the right to use. | Generate a platform-native adaptation with a distinct opening and angle, or tell the user to use Medium's import tool for a syndicated copy. Enforce a maximum of five topics. Never promise ranking benefit. |
| Substack | Email-first newsletter post | Title, subtitle, body, tags | The importer supports Medium, Ghost, WordPress, Mailchimp, Beehiiv, SeekingAlpha, Tumblr, Blogspot and RSS feeds. Some sources expose only the latest posts, such as the latest 20 through RSS. Manual copy and paste is documented as a fallback. Custom post tags are documented and can be edited after publishing. Tag limits and canonical handling for manual copy were not stated on the retrieved pages. | Generate a shorter newsletter-native letter with one useful message and a link. Do not duplicate a full Blogger or Medium article. Mention the import path where relevant and keep duplicate checks active. |
| SlideShare | Presentation or document metadata and outline | Title, description, category, tags, slide outline | Supported formats are PPT, PPTX, PPSX, POTX, PDF, DOC and DOCX. A file cannot exceed 300 MB. PowerPoint uploads are classified as a Presentation and limited to 300 slides. Multi-page PDF or Word files become a Document. A single page taller than twice its width becomes an Infographic. Upload help said presentation uploads were unavailable at its October 6, 2026 update. | Output copy-ready metadata plus a slide-by-slide outline. Do not generate a binary PPTX or PDF in Phase 4. Show the file and upload availability note. Plan a printable deck option in Phase 5 and re-check upload status before release. |
| Flipboard | Curation or magazine flip | Magazine idea, caption, link | Creating a Magazine and adding a link, image or text Note is documented. A caption is optional for a Flip. Re-flips keep the flip but comments do not follow it to another Magazine. Bookmarklet and mobile sharing exist. Community guidelines apply. Caption limits were not stated. | Generate a short caption, a magazine name idea and the link to flip. Link first, not a full article body. |
| Diigo | Social bookmark and research tag | Title, description, tags, link | Diigo's site describes saving online resources, tagging, annotating, organizing and sharing. Field limits were not stated on the retrieved page. | Generate a bookmark title, short description and tags. This is a link-saving channel, not a long article channel. |
| Mix | Curated link discovery | Title, description, tags, link | The public homepage describes Mix as discovery and curation. Exact submit fields and limits were not verified. | Available but off by default. Use generic bookmark fields and re-check current format before enabling broadly. |
| Digg | Link sharing and commentary | Title, commentary, link | The public homepage was reachable but specific submission limits were not verified. | Available but off by default. Use a short commentary field and the target link. Re-check current format before enabling broadly. |
| Tumblr | Short-form blog post | Title, body, tags | Tumblr appears in Substack's list of import sources. Exact post limits were not verified on this pass. | Available but off by default. Generate a short-form post and tags. |
| Pinterest | Visual bookmarking | Pin title, description, alt text, link, image | Pinterest Community Guidelines were reviewed. Create-pin help URLs tested returned 404, so current field limits were not verified. | Defer to Phase 5 so an approved original photo export or shot list is part of the workflow. No synthetic concept image. |
| Reddit | Community discussion or link post | Community, title, body or link | Reddit's content policy was reviewed. Subreddit rules vary and self-promotion restrictions are common. Exact posting rules must be read per community. | Defer to Phase 5. Off by default. Require a chosen community and explicit rules confirmation. No automation and no posting on the user's behalf. |
| Pocket | Read-later and saving | Not applicable | Mozilla's official farewell page says Pocket's web, Android, iOS and macOS apps and browser extensions shut down. | Exclude from the catalog. Do not build on read-later services without checking they still operate. |

## 2. What the official sources say

### Blogger

- The official help page **Create, edit, manage, or delete a post** documents writing a post, previewing, saving as a draft and publishing. It also documents labels: a post can have multiple labels separated by commas, and readers can filter posts by labels. Scheduling, post by email and post templates are on the same page.
- The official help page **Back up or import your blog** documents Google Takeout as the backup path. Restoring posts and comments uses the `feed.atom` file from the Takeout archive or a historical Blogger `.xml` backup. There is a daily limit on import files, and the import screen has an option to publish imported content automatically.
- Based on the retrieved pages, Blogger has no stated body length limit. The product will use soft editorial targets and a search description counter, not invented platform maximums.
- Blogger content is public web content. Google's helpful content, spam and canonical guidance therefore applies to articles published there, especially when the same article is syndicated elsewhere.

Source links: [create and manage posts](https://support.google.com/blogger/answer/154172?hl=en), [back up or import](https://support.google.com/blogger/answer/41387?hl=en).

### Medium

- **Importing a post to Medium** says the import tool is available on the web from Stories, then Import a story. It backdates the post to the original date and automatically applies a canonical URL pointing to the source. The user must have rights to the imported content.
- **Using topics** says a post can have up to five topics. Topics can be added to a draft, a published story or from the mobile app.
- Medium's import path is the safest way to syndicate a full article when the user wants a canonical link. A manually pasted copy needs a different angle, opening and structure, or it risks becoming a duplicate. The product should present both choices rather than assuming every long-form post should be copied everywhere.

Source links: [importing a post to Medium](https://help.medium.com/hc/en-us/articles/214550207-Importing-a-Post-to-Medium), [using topics](https://help.medium.com/hc/en-us/articles/214741038-Using-topics).

### Substack

- **How do I import my posts from another platform** lists Medium, Ghost, WordPress, Mailchimp, Beehiiv, SeekingAlpha, Tumblr and Blogspot, with RSS support for other sites. It notes some platforms include only recent posts, such as the latest 20. Importing can include paid-post options and an update-existing-posts option. Manual copy and paste is documented as a fallback, with a reminder to backdate if needed.
- **How do I add tags to Substack posts** documents custom tags on draft posts and editing tags on published posts. Tag pages can be added to navigation. It does not state a maximum number of tags.

Product implication: a Substack weekly variant should be a newsletter-style letter, not a copy of a blog article. Import is a reference path, not an action this planner performs. Search result pages did not confirm canonical behavior for pasted copies, so treat manual cross-posting of identical long text as a duplicate risk.

Source links: [importing posts](https://support.substack.com/hc/en-us/articles/360037830351-How-do-I-import-my-posts-from-another-platform-such-as-Mailchimp-WordPress-Medium-or-Ghost), [adding tags](https://support.substack.com/hc/en-us/articles/15325400348948-How-do-I-add-tags-to-Substack-posts).

### SlideShare

- **Supported Slideshare file formats and sizes** lists PPT, PPTX, PPSX, POTX, PDF, DOC and DOCX. The total file size cannot exceed 300 MB. PowerPoint uploads are limited to 300 slides. Multi-page PDF or Word files are classified as Documents. A single page with height more than twice its width is classified as an Infographic.
- **Uploading content to Slideshare** documents entering a title, description, category and tags before publishing. At the page's October 6, 2026 update, it displayed a notice that presentation uploads were unavailable and pointed readers to the site status page.
- Because upload availability can change, the app should not bake in a permanent "upload works" or "upload never works" promise. It should show the last-reviewed note and keep the file preparation as a separate step. Phase 4 creates metadata and a slide outline. A printable deck or exported document is a later-phase asset task.

Source links: [supported formats and sizes](https://support.scribd.com/hc/en-us/articles/360055259612-Supported-Slideshare-file-formats-and-sizes), [uploading content](https://support.scribd.com/hc/en-us/articles/360055667671-Uploading-content-to-Slideshare).

### Flipboard

- **Create a Magazine** describes a Magazine as a collection of content a user saves or shares. Magazines can contain articles, videos, Notes, photos or URLs.
- **Add an article, link, image, or Note to your Magazine** documents an optional caption for a Flip and adding a link, image or Note from a profile. It notes that comments do not follow a re-flipped item to a new Magazine. Sharing on Android, iOS and a bookmarklet is documented.
- Product implication: Flipboard is a link-and-caption channel. It does not need a full article variant. A short caption and a useful Magazine name are enough.

Source links: [create a magazine](https://flipboard.helpshift.com/hc/en/1-flipboard/faq/696-create-a-magazine-1670887759/), [add content to a magazine](https://flipboard.helpshift.com/hc/en/1-flipboard/faq/987-add-an-article-link-image-or-note-to-your-magazine-1679361509/), [community guidelines](https://about.flipboard.com/community-guidelines/).

### Bookmarking and community channels

- **Diigo** describes saving online resources, tagging, annotating pages and PDFs, organizing in an outliner and sharing. This supports a bookmark title, description, tags and link.
- **Mix** describes discovery and curation. Exact submission fields were not available on the retrieved public page.
- **Digg** was reachable but a detailed submission format was not verified on this pass.
- **Tumblr** appears in Substack's supported import list. Exact post field limits were not verified.
- **Pinterest Community Guidelines** cover content safety, intellectual property, site security, spam and more. Current pin field limits and create-pin help were not retrieved.
- **Reddit Content Policy** was reviewed. Each subreddit also has its own rules. Reddit should stay off by default and require explicit rules review if it is added in a later phase.
- **Pocket** is excluded. Its official farewell page says the web, Android, iOS and macOS apps and browser extensions were phased out. Building a workflow on a discontinued service would waste user time.

Source links: [Diigo](https://www.diigo.com/), [Mix](https://mix.com/), [Pinterest Community Guidelines](https://policy.pinterest.com/en/community-guidelines), [Reddit Content Policy](https://redditinc.com/policies/content-policy), [Pocket farewell](https://getpocket.com/farewell).

### Google Search guidance for cross-posting

- **Creating helpful, reliable, people-first content** asks whether content provides original information, research or analysis, a substantial or complete description, and something a reader could not get elsewhere. Thin copies made only to fill a channel do not meet that standard.
- **Spam policies for Google web search** describes behavior that manipulates search results, including scaled or thin content patterns. Publishing identical auto-generated pages across many sites can be seen as spammy, and Google may take action against sites rather than pages.
- **How to specify a canonical URL** says `rel="canonical"` is a strong canonical signal, with redirects stronger and sitemap inclusion weaker. This supports using a single owned source article and linking or importing to it instead of posting the same long text everywhere.

Product implication: one core weekly topic becomes one primary owned article and channel-native derivatives. Blogger can hold the full article. Medium can either be an adapted story or an official URL import. Substack should be a shorter newsletter letter or an import where the user confirms canonical behavior. Flipboard and bookmarking sites carry a short comment and a link. SlideShare is a separate outline and metadata task. The app should warn when the same text appears in multiple long-form cards.

Source links: [helpful content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content), [spam policies](https://developers.google.com/search/docs/essentials/spam-policies), [canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).

## 3. Gaps to verify before release

| Gap | Why it matters | Handling in the plan |
|---|---|---|
| Exact field limits for Blogger, Medium title/subtitle, Substack title/subtitle, Flipboard caption, Diigo, Mix, Digg and Tumblr | Hard limits could cause clipping or rejected pastes | Use product editorial targets with soft counters. Only enforce limits confirmed by an official source, such as Medium's five topics. Re-check live editors before calling anything a hard limit. |
| SlideShare upload availability | Official help showed uploads unavailable in October 2026 | Show a last-reviewed note. Do not promise that uploads work. Keep file preparation separate and re-check status before each release. |
| Substack canonical behavior for manual copies | Could leave duplicate content without a canonical signal | Generate a shorter newsletter variant, keep duplicate checks and remind users to use the import path where appropriate. Do not claim canonical support for manual copy. |
| Pinterest and Reddit current formats | Pin help was not retrieved and community rules vary | Defer to Phase 5. Use approved original photos only for visual pins. Require community rules confirmation for Reddit. |
| Platform terms on automation and AI content | Direct posting or automated accounts could violate terms and expose credentials | No platform accounts, APIs, automated posting or bundled keys. Copy and paste stays manual in all planned phases unless a later phase explicitly adds user-approved integrations with official API access. |
| Search performance | No ranking or traffic data was collected | Treat the tool as a drafting and consistency aid. Never promise rankings, reach or traffic. |

## 4. Product editorial targets

These are product writing targets for copy-ready drafts, not platform limits. They may be adjusted during implementation without pretending the platform changed. They also guide the deterministic writer so every channel gets a distinct shape.

| Channel | Copy-ready output | Product length and field target | Link and canonical approach |
|---|---|---|---|
| Blogger | Title, article body, labels, search description | 300 to 600 words when approved facts support it. Shorter honest drafts are acceptable. 3 to 8 labels. Search description around 150 characters. | Primary owned article. Link to the targeted page once, naturally. Do not stuff keywords. |
| Medium | Title, subtitle, body, topics | 250 to 500 words with a different opening and angle from Blogger. 1 to 5 topics. | Use a distinct adaptation or an import that applies a canonical link. Link to the targeted page in the closing section. |
| Substack | Title, subtitle, body, tags | 180 to 350 words, written like a short newsletter letter. 2 to 5 tags. | Summarize one useful point and link to the targeted page or the owned article. Do not copy the full Blogger body. |
| SlideShare | Title, description, category, tags, slide outline | 6 to 8 slide outline lines. Description 80 to 200 words. 3 to 8 tags. Category entered as plain text. | Point readers to the targeted page for the full checklist or service details. Deck file is prepared separately. |
| Flipboard | Magazine idea, caption, link | 25 to 70 word caption. Short magazine name idea. | Flip the targeted page or owned article with a short comment. No article body. |
| Diigo, Mix, Digg | Title, description, tags, link | 20 to 80 word description. 2 to 6 tags. | Bookmark or share the targeted page. Do not paste an article. |
| Tumblr | Title, body, tags | 60 to 180 words. 3 to 8 tags. | Short post with a link to the targeted page or owned article. |
| Pinterest (Phase 5) | Pin title, description, alt text, link, image | Product targets to be set after field verification. | Use an approved exported original photo or show a shot list. Never synthetic concept output. |
| Reddit (Phase 5) | Community, title, body or link | Set per community after reading its rules. | Explicit rules confirmation. Off by default. No automated posting. |

## 5. Sources accessed December 26, 2026

1. Blogger Help, [Create, edit, manage, or delete a post](https://support.google.com/blogger/answer/154172?hl=en).
2. Blogger Help, [Back up or import your blog](https://support.google.com/blogger/answer/41387?hl=en).
3. Medium Help, [Importing a post to Medium](https://help.medium.com/hc/en-us/articles/214550207-Importing-a-Post-to-Medium), updated November 11, 2026.
4. Medium Help, [Using topics](https://help.medium.com/hc/en-us/articles/214741038-Using-Topics), updated November 11, 2026.
5. Substack Help, [How do I import my posts from another platform, such as Mailchimp, WordPress, Medium, or Ghost?](https://support.substack.com/hc/en-us/articles/360037830351-How-do-I-import-my-posts-from-another-platform-such-as-Mailchimp-WordPress-Medium-or-Ghost), updated July 13, 2026.
6. Substack Help, [How do I add tags to Substack posts?](https://support.substack.com/hc/en-us/articles/15325400348948-How-do-I-add-tags-to-Substack-posts), updated November 12, 2026.
7. SlideShare Help, [Supported Slideshare file formats and sizes](https://support.scribd.com/hc/en-us/articles/360055259612-Supported-Slideshare-file-formats-and-sizes), updated September 23, 2025.
8. SlideShare Help, [Uploading content to Slideshare](https://support.scribd.com/hc/en-us/articles/360055667671-Uploading-content-to-Slideshare), updated October 6, 2026.
9. Flipboard Support, [Create a Magazine](https://flipboard.helpshift.com/hc/en/1-flipboard/faq/696-create-a-magazine-1670887759/).
10. Flipboard Support, [Add an article, link, image, or Note to your Magazine](https://flipboard.helpshift.com/hc/en/1-flipboard/faq/987-add-an-article-link-image-or-note-to-your-magazine-1679361509/).
11. Flipboard, [Community Guidelines](https://about.flipboard.com/community-guidelines/).
12. Diigo, [homepage and feature overview](https://www.diigo.com/).
13. Mix, [homepage](https://mix.com/).
14. Pinterest, [Community Guidelines](https://policy.pinterest.com/en/community-guidelines).
15. Reddit, [Content Policy](https://redditinc.com/policies/content-policy).
16. Pocket, [So long, farewell](https://getpocket.com/farewell).
17. Google Search Central, [Creating helpful, reliable, people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content).
18. Google Search Central, [Spam policies for Google web search](https://developers.google.com/search/docs/essentials/spam-policies).
19. Google Search Central, [How to specify a canonical URL](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).
