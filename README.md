# Claim Viewer

Read a PDF, save passages as claims, tag them, connect them to other readings, keep Zettelkasten-style notes, ask AI about the text, and see how everything fits together in a graph. Cite any source in Microsoft Word without leaving the app. Your library is stored on your computer. When you use Ask AI or draft a graph, the relevant text is sent to your selected AI provider.

**[Download the installer](https://github.com/abd-azzam/Claim-Viewer/releases/latest)** — Windows 10/11, no Python needed.

![Claim list next to the PDF, with the quotes highlighted in the page](docs/screenshot-list.png)

*Sample data: both papers, their text and their claims are invented. The screenshots show an earlier release; every view they illustrate is still in the app.*

## Why this exists

Zotero keeps your PDFs and highlights, but it does not draw a graph of how the claims across your readings fit together, and it has no place for your own reading notes. Word can produce a citation, but not the sentence the citation rests on. This is a small viewer that does the reading, the tagging, the notes, the graph, the chat and the Word citation in one place. It was built with Claude Code and with Hermes (connected to DeepSeek Flash), under my supervision.

## Changes in 2.6.6

- The suggestion lists for Pathways, Determinant and Effect in the claim form are drawn by the app: under the field, in the app's colors, with arrow keys, Enter and Escape. The old list covered the form.
- Pathways, Determinant, Effect, Tags and Sections each look like one input box, with a placeholder that says how to add a value.
- Typing a new value in Pathways, Determinant or Effect shows Add “…” at the top of the list; pick it to add the value.
- Determinant, Effect and Pathway values you type on a claim get their own box in Layers instead of “(other)”, appear in the filters as soon as you save, and are offered again in the claim form.
- The “Selected claim” box above the graphs is gone; the selected claim stays lit in the graph.
- A column you add in Layers is a full field in the claim Edit form, with chips, suggestions and Add “…”, and the form lists the fields in the Layers order. Values typed there get their own box in Layers.
- Layers draws no lines to or from “(no pathway)”; its box sits apart at the bottom of the column.
- More tools is one panel with short rows (Columns, Show, Link by, Lists, View), and Edit lists shows added columns in the Layers order with Save always in reach. Long hints were cut.
- Deleting a Library folder now deletes its subfolders, the PDFs only in them, and their claims, after it asks. The PDF files go to the recovery folder; a PDF that is also in another folder stays.
- Adding a PDF that is already in the Library (same file, or same file name) asks whether to replace it. Yes keeps claims and details; No skips the same file, or adds a different one as a second copy.
- The Library stays usable while a folder is deleted: the views rebuild once at the end, and a message counts the PDFs.
- You can add another set of PDFs while one is importing. The file picker opens at once, and the sets import one after another.
- Fixed: a PDF you upload that is already in the Library now goes into the folder you uploaded it to, with Yes or No.
- Fixed: each PDF is recorded as soon as it is copied, a save from an older screen cannot drop or unfile a reading, and a reading in the Library is never hidden. The import message names every skipped file.
- In Ask AI, choose a model and its thinking levels open beside it, matching the levels opencode lists. Each model remembers its level.
- Ask AI answers read as normal paragraphs, without “Author claim:” and “Interpretation:” before sentences.
- Ask AI reading answers open with what the source is about, use short topic headings, and add a critique or “My reading” verdict only when you ask.
- A dropped connection to the AI provider is retried once, answers stream so the line stays busy during long thinking, and a part that still fails is split smaller.
- Ask AI reads only what you ask for: a named section or page range, and otherwise the whole PDF. It asks whether “page 77” is the printed page or the PDF page, and it writes more naturally.
- Asked to explain a section or page range, Ask AI explains it in page order in plain words, ties the ideas together and shows which sentences it did not cite.
- Answers can include a flow diagram that follows the order of the argument, and a table for types or comparisons. A diagram needs at least two boxes backed by their cited PDF page, and marks any other box “no quote”.
- The setup now includes the OCR engine, so scanned pages need no separate Tesseract install.
- After a book has been read in full once, later questions about it send only the relevant pages. Ask for the whole book to read all of it again.
- The model list shows model names.
- OpenCode Go and DeepSeek answers get a larger output limit, to reduce empty answers after long thinking.
- The license texts for the OCR engine and its libraries are in the app's ocr\licenses folder.
- A simple argument can be drawn left to right. Explanations keep every important argument and side detail, and say each one once.
- A second try now says “Retrying the process” on the progress line.
- A question about how one thing affects another is answered as one linked chain of causes, drawn from the whole text.
- Ask AI no longer deletes a paragraph that has no matching quote. It stays, marked “no quote”.
- The tutorial has 22 steps in English and Indonesian and covers every workspace, including printed page numbers, sub-roles, the Roles graph, the Citations tab and the Word citation pane.

## Changes in 2.6.5

- A **Citations** tab shows whom your readings cite: an author's Universe, People, Find texts, a **Persons map** (each cited person chapter by chapter), **Schools** (groups of persons and the texts between them), and **Add or edit**.
- Add a citation by hand, or push **Read with AI** on the pages open in the reader. A citation is kept only when its quote is on its page.
- The AI can sort the persons in the Persons map by kind, mark names the text never introduces, and suggest schools and their members.
- Claim cards in **Main** (formerly List) show the citations their quote holds.
- Importing a PDF that is already in the Library is refused by content, whatever its file name.
- While an Ask AI answer loads, the send button stops it.
- Ask AI no longer draws visuals beside its answers.
- Claim cards, **Copy claim with citation**, notes, and Ask AI citations show the page printed in the book or article (p. 347 · PDF 12). Type a **Page offset** in the Library, or let the PDF's page labels fill it.
- Claims can carry optional **sub-roles** under a role, and the Roles graph draws a band for each. Reading pills there show what the reading says (the Library **Essence** column) and open its claims.
- Ask AI adds a critique only when you ask for one with **Synthesize and critique**, and writes in American English.
- The **Word citation pane** has a new layout. Pick a source's claims and their printed pages fill in, cite several sources in one citation, search by what a source says, and find recent sources first.
- OCR text is cleaner: weak words on a readable line are kept, and older scanned pages are read again before the AI uses them.

## Changes in 2.6.4

If you already have 2.6.4, close Claim Viewer and run the refreshed 2.6.4 installer over your existing installation. The app checks for newer versions, so this refresh is a manual download.

- In **Ask AI**, open **Close Reading** above the chat. **Guided close reading** maps the open PDF and starts at its first substantive unit. Read by section, paragraph, or PDF page, or by chapter for PDFs marked **Book** in the Library. **Autonomous close reading** runs all three passes together. Choose **Save notes** to export completed notes as Markdown. The workflow is adapted from [Paper Close Reading by Delores Lin](https://github.com/Delores-Lin/paper-close-reading).
- Ask AI can work on several readings at once. Send a question, switch reading tabs, and ask about the next PDF. Each reading keeps its own draft, progress messages, and answers.
- Click **Map the book** or type it in Guided close reading to build an overview from the table of contents, PDF bookmarks, and selected pages.
- To map a specific span, open **Close Reading** in Guided mode, enter a PDF page or range such as `23–27`, and click **Map pages**. This works with every Guided reading pace.
- Ask AI places visuals beside important source-backed explanations, including explanations of selected passages. It uses diagrams, comparisons, and charts where the PDF supports them and shows verified excerpts as evidence cards for other cited points. Visuals use the same answer request across models and link to the PDF. Click **Visualize** to request a standalone visual for the current page or the page range named in your question.
- Ask AI groups repeated references to the same PDF page under one clickable superscript per paragraph or list item.
- In Guided close reading, choose **By page**, enter a PDF page or a range such as `23–27`, and click **Start reading**. **Next page** advances one page at a time and stops at the end of the selected range.
- Ask AI reads long books in smaller page groups and splits a group further if it times out. When the provider rate limits requests, Ask AI waits before retrying. If a long book request still stalls, click **Resume reading** to continue from the evidence already collected during the current app session.
- Ask AI uses the requested chapter or PDF page range and displays headings, lists, and tables with clickable PDF citations. If a chapter's boundaries are unclear, specify a range such as `PDF pages 15–27`.
- Selecting a PDF on the right brings its reading into focus in Claims, Notes, and Library. Claims save under the PDF you are reading even when the left pane shows a different collection.
- In **Notes**, click **Draft notes with AI** beside **New note** to draft note titles and content with AI. Open a PDF and choose the pages to read. Review the claims, explanations, supporting excerpts, and editable tags. **Add more with AI** sends the current drafts and saved notes from the same PDF to your selected provider to help avoid repeated claims. **Save to Notes** adds each draft as a separate note with a linked claim. Click the supporting excerpt to open the claim and highlight the passage in the PDF.
- In **Library**, click **Date added** to sort PDFs by when you imported them. Readings without a recorded import date have a blank cell.
- Open the book icon in the PDF toolbar to use the **Reading guide**. Choose an article or chapter plan and a reading goal. The guide saves your draft and uses the same questions when preparing a prompt for Ask AI.
- **New note** opens the free-form editor. From a claim, choose **To note > New note** to carry the passage into the editor. Draft an editable question using the refresh icon beside **Question**. For a note with a PDF source, enter a PDF page or range like `1-9`. The draft asks one question about the main argument across those pages. To attach another claim, open **Claims** and use **To note**.
- Open **Note graph** to choose **All notes** to see links between free-form and section notes, or **Section notes** to focus on sections. **Group by > Question** groups items by question, and **All** adds PDF source, tag, and sub-tag. Claims use pathway at the last level.
- Open **More tools** in the graph toolbar to find layout and zoom reset controls. Layers also puts box names, layer controls, list editing, and sets there.

## Changes in 2.6.3

- In Library, select a folder and drag the handle beside a PDF onto another folder. You can also click the handle and choose the destination.
- Notes starts with the collection and reading selected in Claims, or the folder selected in Library. Adjusting the Notes filters keeps your Claims filters in place.
- In a note, choose a collection in **Add Link**, then search for a note in that collection.
- Notes with matching filters stay visible even when their parent note is filtered out. Newly created notes use the active reading or collection.
- OpenCode Go has its own provider preset, model catalog, and session header. The OpenCode preset uses the separate pay-as-you-go catalog. To refresh the list, select the saved provider in **Settings > AI**, click **Load available models**, then save. A model listed in one catalog may be unavailable in the other.
- Ask AI stays focused on the selected passage and uses the requested page when one is specified. It omits paragraphs without verified excerpts. Choose Fast or More complete citation checking in the composer.
- Citation jumps preserve PDF zoom when the viewer was hidden behind Ask AI.
- All five graph views offer AI drafting with review before saving.
- If Start shows two Claim Viewer shortcuts, open the one for the updated installation and check **Settings > About** for version 2.6.3. Older Program Files builds may lack OpenCode Go support. Back up or migrate their library before removing an old installation.

## Changes in 2.6.2

- The Word pane indents child folders, shows examples beside both citation forms, and accepts undated sources.
- The note editor leaves room at both sides and groups passage actions below the source title.
- Read Aloud uses the visible page margins, so cropped PDFs keep the opening paragraph.
- The Word citation service starts with its own runtime. The question mark beside Claim Viewer opens the tutorial.
- The Word pane puts source search first. Word uses the document's citation style and updates an existing bibliography after each insertion.
- Word repair restarts the citation service, and **Settings > Tutorial** opens the expanded guide.
- OCR shows the page being scanned and when it is writing text into the PDF. The scan options wrap to fit the dialog.
- The left pane toggle sits beside the theme button and the right toggle stays in the upper-right corner.
- AI Settings lists OpenAI and Claude (Anthropic). Each provider uses its own API key.
- About shows the installed version. Check for Updates checks GitHub on startup and downloads verified installers for newer stable releases. An in-app notice opens the update page when an installer is ready.
- Claim Viewer has a new Windows app icon.
- Adding a claim to an existing note opens the selected note, including the first or only match.
- Scan OCR repairs the selected pages in the PDF file. It preserves their appearance as page images and replaces the broken text with selectable OCR text. Claim Viewer keeps the original PDF beside the repaired file with the suffix `.original.pdf`.
- Ask AI uses saved OCR text on scanned pages and the PDF text layer on other pages. It restores spaces in quotations when the same passage is verified against the source.
- Ask AI automatically writes in plain, direct language and explains each quotation beside its citation. It keeps the saved chat history without a fixed turn limit and continues long replies when the provider reports an output limit. Individual requests still use a limited amount of recent context.

For future updates, set the same version in `update_service.py` and `ClaimViewer.iss`, then attach `ClaimViewer-Setup-X.Y.Z.exe` to the public, stable GitHub release tagged `vX.Y.Z`.

## Changes in 2.6.1

- AI citation jumps use filled highlights with a visible border.
- Switching tabs or PDFs keeps the active chat available. Questions save immediately, and completed replies save to the reading that started the request.
- Provider connections stream returned reasoning and answer text. The writing state remains visible while citations are checked. Providers must support streaming; models can omit reasoning. Long readings processed in parts still use complete-response calls.

Close Claim Viewer after its active request finishes, then install this update and reopen it. Running requests do not resume after closing the app.

## What it does

### Library

- **Nested folders**, each reading filed in one or more collections. Add folder, rename, and import PDFs per folder. The reading menu, the list and the graph always follow the collection you picked.
- **Two views**: cards or a table. Both answer to the same filters, and the table sorts by any column heading — click again to reverse. Empty cells stay at the bottom.
- **Filter readings** over title, author, year, type, journal, volume, issue, pages, DOI, publisher and URL.
- **+ Add PDF** imports into the folder you picked, then asks for the title, author and year that the citation copies need.
- **DOI lookup** performs an exact lookup. A missing result field does not erase metadata you already typed.
- **Open the data folder** from Settings to see the files this installation uses.

### Reading

- **Read PDFs in the app** with zoom, fit width, and per-page rendering. Switching collection or PDF never reloads the app.
- **Turn pages**: the left and right arrow keys (or PageUp / PageDown) move one page; they are ignored while you type in a field or use the list.
- **Jump to a page**: the page box above the PDF is editable. It shows `8 / 50`; type a page number and press Enter to go there.
- **Resume where you left off.** The page is saved as soon as scrolling stops, and again when the window closes, so reopening a reading lands where you left it, even after a restart.
- **Full-screen reading**: one button in the zoom row hides everything but the PDF; Esc or the same button brings the panes back.
- **Define** a word from the right-click menu to get its English definition from Wiktionary. Results are cached, so repeat lookups work offline.
- **Highlight colours**, and *Save PDF* writes your highlights into the PDF as real highlight annotations.

### Claims

- **Save claims.** Select at least 20 characters, right-click, and choose **Add as claim**. Double-click a quote to fix its wording.
- **Name the roles yourself.** The Role ticks (A, B, TYPOLOGY, OTHER) carry a name you can type over in the claim editor. The new name is per collection, and the claim cards, the *Type of claim* filter and the Roles graph all follow it at once.
- **Renameable axes.** You name the left, middle and right graph columns (default Determinant / Pathway / Effect), per collection, in Edit lists.
- **Pathways work like the other tags.** In the claim editor, Pathways is a chip field exactly like Determinant and Effect: type a name and press Enter, or pick one of the suggestions. **The suggestions are exactly the pathway list of the collection you are in**, so a folder never offers another folder's terms. The **Lists** dialog keeps one plain text row per pathway; renaming a row renames it on every claim that carries it. Pathways are stored by name everywhere, never by an internal number.
- **Extra graph layers**: **+ Add section** in the Lists dialog adds a layer of its own, in the order you dragged the columns in the graph.
- **Links survive a rename.** If you rename a reading after connecting claims to it, the link retargets itself by title.
- **Connect claims across readings.** Link a claim to a specific claim in another reading, including readings outside the current folder. Four connection models, each with its own types and colours: *Stance* (supports / challenges / qualifies), *Causal* (causes / mediates / moderates / prevents), *Argument* (premise / rebuttal / counterexample / extension), *Bibliographic* (cites / extends / replicates / supersedes).
- **Copy with citation.** Each claim card has a **Copy** chip: it copies the sentence ending `(Author, Year, p. N)`, parsed from the reading's title.
- **One card, one shape.** Every card is Copy, the PDF page, the role and the pathway. A claim you wrote also shows its factor, outcome, direction, tags, evidence and section, and its paraphrase if you wrote one.
- **Attach a claim to a note with To note.** Select a claim card and press **To note**: add it to an existing note, or start a new note from it. The claim then reads as one more passage in the note, with its page. A claim belongs to one note at a time, so filing it elsewhere moves it.
- **Child notes** branch out of a note (`1a` under `1`, `1aa` under `1a`). A child is a full note, so it takes claims, tags, sub-tags and links like any other.
- **Filter and group** the list by the axes, pathways, direction, evidence, author, free text, reading, links, and collection.

![Graph of determinants, pathways and effects](docs/screenshot-graph.png)

### Graph

- **Layers** draws your named columns with a line wherever claims carry both tags. **Drag a column header onto another and the two columns swap places**; the order is saved for that collection. Empty-pathway links are blurred so the real structure stands out.
- **Claim network** links claims by similar wording or shared tags.
- **Connected claims** shows the declared cross-reading connections.
- **Roles** puts each role in the middle with the readings that carry it around it, and it uses the role names you set.
- **Zoom** in, out and fit from the graph toolbar, or hold Ctrl and use the wheel. A relayout drops the positions you dragged into place.

![Roles: each role with the readings that carry it](docs/screenshot-roles.png)

### Notes (Zettelkasten)

![Notes: a numbered list on the left, the open note with its tags on the right](docs/screenshot-notes.png)

- The **Notes** tab sits beside Claims in the list. Each note quotes a passage, names its reading and page, and carries **tags and nested sub-tags** (`Mainstream Parties › Core Supporters` — depth is free).
- The **note graph** draws tag → sub-tag → note trees; untagged notes stay visible under "(no tag)".
- **The idea map groups by topic, by PDF source, or by both** (a source hull with the topic hulls inside it). This is the view to use when the question is which readings an idea connects, not which tag it belongs to.
- In the note graph, **Connect with AI** suggests links between visible notes where at least one note has no existing links. Review the suggestions and apply the ones you want.
- **Drag to fix mistakes**: drag a note onto a tag or sub-tag to re-file it; drag a node onto another of the same kind to swap them; drop in the strip just below a node to nest it there.
- **Undo** (this session only) and **Delete** sit in the graph toolbar: the node you clicked last is the one they act on.
- **Keyword index** lists every tag with the notes filed under it, and it answers to the same filters as the list beside it.
- **Delete asks first**, in the app's own dialog. **Closing keeps what you typed**, without pressing Save. A note you never fill in is discarded, so cancelling never uses up a number.
- **Note numbers follow the list you are looking at.** The first note in view is 1 and they run 1..N. The stored id never changes, so links and the graph stay correct.
- **Merged readings**: by default every note gets its own pill; *Merge readings* joins all notes of one reading into a single pill whose click opens a menu of its notes.

### Ask AI

The right pane has two tabs: **PDF** and **Ask AI**. The chat talks to your provider through the app, not the page, so no key ever appears in the HTML.

- **Connect a provider once** in **Settings > AI**: DeepSeek, OpenAI, Anthropic, OpenCode, or a custom OpenAI-compatible endpoint. Paste an API key, load the model list, pick a default. **Keys are encrypted for your Windows account** and never leave the machine except as the authorization header of one request.
- **Choosing a model.** The model list is loaded from the endpoint, and a model ID can be typed directly. Not every advertised model is served to every account: a rejected id says so. If catalog discovery fails, the saved model stays available.
- **Select a sentence in the PDF**, right-click, and choose **Ask AI**: the passage and its page go to the chat. You can also type your own question and send it.
- **Answers stream in.** Reasoning and answer text appear as the provider sends them, and the writing state stays up while citations are checked. Providers must support streaming; long readings processed in parts still use complete-response calls.
- **Every point carries a page chip.** A paragraph, or each bullet on its own, ends with a chip such as `p.3`. Click it and the reader opens that page, with a filled highlight and a visible border around the sentence. The chip's quote is checked against the page text before the chip is made, so a chip never names a page that does not contain its sentence.
- **The chat follows you.** Switching tabs or PDFs keeps the active chat available. A question is saved immediately, and a completed reply is saved to the reading that started it.
- **Thinking.** Expand the block above an answer for provider-supplied reasoning, when the model returns it. Some models return only an answer, and hidden internal reasoning is never available.
- Asking sends the PDF text and recent conversation to the provider you selected. The rest of the app still works offline.

### Word

- **A native ribbon**, installed from **Settings > Word Add-in > Install Word add-in**. No My Add-ins, no catalog share, no Python. Restart Word after installation.
- **Insert citation**, **Add bibliography**, **Refresh** and **Citation style**. Browse library folders or search, then choose parenthetical or narrative form and optionally a printed page.
- **American Political Science Association (APSA)** output is included; APA and Word's other installed styles remain available. Verified examples include `(Alami 2023, 12)` and `Alami (2023, 12)`.
- **Citations use native CITATION fields**; bibliography uses BIBLIOGRAPHY. Narrative citations omit titles, while the bibliography keeps them. Refresh repairs older Claim Viewer fields that included titles.
- **Actions are bound to the saved document** that hosts the pane, and reject mismatched or closed documents. Save the document before using the pane.
- Requires desktop Word for Windows (Office 2016 or later). Both bitnesses are packaged. Word for the web and macOS Word are not supported.

### Settings

One place for everything, from the button at the bottom of the left pane:

- **General**: startup behaviour, library view, and which sidebar sections show.
- **Appearance**: System, Dark or Light. Four dark palettes, four light ones, an accent colour, a font style, and an interface size from 80% to 125%.
- **AI**: providers and models.
- **Reference Managers**: export references as RIS for Zotero, Mendeley or EndNote. Automatic sync is not offered; PDFs and notes stay in this library.
- **Word Add-in**: install, repair, uninstall, and see whether the local service answers.
- **Cloud Sync & Backup**: create a local backup of the library, PDFs, claims, notes and reading positions, with API keys excluded. Automatic cloud sync is not connected.
- **Advanced**: open the data folder, export and import edits, restore the display defaults.
- **Feedback**: copy a diagnostic summary that excludes API keys and document text.

## Light theme

The same views in a light palette; the scheme is chosen in Settings > Appearance.

<details><summary>Show the light-theme screenshots</summary>

![Claim list in the light theme](docs/screenshot-list-light.png)

![Graph in the light theme](docs/screenshot-graph-light.png)

![Notes in the light theme](docs/screenshot-notes-light.png)

![Roles in the light theme](docs/screenshot-roles-light.png)

</details>

## Install

1. Download [`ClaimViewer-Setup-2.6.6.exe`](https://github.com/abd-azzam/Claim-Viewer/releases/latest) and run it. Python is not required.
2. Keep the suggested folder, or choose a writable one. Upgrades retain the previous installation folder.
3. Setup installs Microsoft Edge WebView2 if it is missing. That step needs an internet connection.
4. For desktop Word, select **Add Claim Viewer to Microsoft Word's ribbon**. Save documents and close Word before continuing, and approve the Windows administrator prompt.
5. Open **Claim Viewer** from Start. Open Word normally to see its **Claim Viewer** tab.

Requirements: Windows 10 x64 (1809 or later) or Windows 11. Word integration is optional and requires desktop Word for Windows, Office 2016 or later, with bibliography styles installed.

The installer carries an empty library, the offline PDF assets, the app and the Word component. It excludes the developer's PDFs, claims, conversations, API keys and local Word credentials. Reading and organizing work offline. AI, DOI lookup and online text-to-speech need their services; optional OCR needs Tesseract installed separately. Compare the hash from `Get-FileHash .\ClaimViewer-Setup-2.6.6.exe -Algorithm SHA256` with the `.sha256` file supplied alongside it.

**Windows SmartScreen.** The exe and the installer are unsigned, so the first run stops at *Windows protected your PC*. Only continue if the SHA256 matches: click **More info**, then **Run anyway**. Builds that you make yourself show the same prompt.

## Update and back up

Use Settings' backup action before updating. Save and close Word, and close Claim Viewer after its active request finishes. Run the new installer into the existing app folder. Library, PDFs and local state are preserved; the first launch refreshes the interface from the installed template while keeping the embedded research data, and `index.html.previous` keeps the prior page.

A legacy Program Files executable can point at another folder through `data-root.txt`. Library deletions update counts and keep recovery files in `data/deleted-readings`. Installations use separate data unless configured otherwise, so check which folder you opened when the library looks empty. Backup ZIPs exclude API credentials; Windows-protected keys are account-specific, so enter them again on another computer.

## Build a release

Maintainers need Windows x64, Python 3.11, Word's Office/Extensibility interop assemblies, the .NET Framework C# compiler and [Inno Setup 6](https://jrsoftware.org/isinfo.php).

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-build.txt
powershell -ExecutionPolicy Bypass -File tools\build-release.ps1 -Python .venv\Scripts\python.exe
```

Override `-ISCC` if needed. The script builds the Word component and the executable, stages a fresh distribution, verifies the required assets and the account-data exclusions, checks Microsoft's WebView2 bootstrapper signature, compiles the setup and writes the SHA256. The Inno script refuses to package a `dist/index.html` larger than 1 MB, because a page that big is somebody's claims.

`build.py` fills the template's data payload from `library.json` and `data/claims/*.verified.json`:

```
python -I -X utf8 build.py
```

Installers are published as release assets and are no longer tracked in git. `dist/`, `index.html`, `library.json`, `sources.js` and `state.js` stay out too, because a built page holds somebody's claims.

## Files

| Path | Purpose |
|---|---|
| `template/template.html` | The whole interface. A built `index.html` is this file with its data filled in. |
| `launch.py` | The desktop app: a native WebView2 window around a local server, with the library API, AI chat and Word service. |
| `build.py` | Merges the library and the saved claims into `index.html`. |
| `startup_assets.py` | Refreshes the page from the template on upgrade without discarding embedded data. |
| `settings_service.py` | Settings and Word installation actions. |
| `cv_providers.py` | Provider connections, model catalogs, streaming and encrypted keys. |
| `word_service.py`, `word_citations.py` | Local Word service, citation fields and bibliography. |
| `library_tools.py` | Library files, DOI lookup and deletions. |
| `lib/` | Page scripts and styles, and the offline `pdf.js` / `pdf-lib` bundles. |
| `word/` | Word add-in sources: ribbon, pane, manifest template and install scripts. |
| `tools/` | Release pipeline (`build-release.ps1`, `stage-distribution.py`, `verify-distribution.py`) and the UI tests. |
| `release/` | The PyInstaller spec. Built installers go to the [Releases page](https://github.com/abd-azzam/Claim-Viewer/releases), not into git. |
| `docs/` | Screenshots used in this README, each in the dark and light theme. |

## Known limits

- Reading and saving PDFs works **offline**: `pdf.js` and `pdf-lib` ship in `lib/` next to the page, not from a CDN. The only network request the page makes for reading is a definition lookup, and only for a word that is not already in the local cache.
- Chat, provider protocol handling, PDF lifecycle and the thinking panel passed regression checks. Live requests with personal provider credentials, and installation on a separate clean Windows computer, remain unverified.
- A running request does not resume after the app closes, and it does not survive an update.
- Claim citations are parsed from the reading's title; if a title has no year the citation shows `(Author, p. N)`.
- A graceful close never loses your page. A force kill or a power cut can still lose the last instant, because nothing runs at that moment.
- Undo in the note graph is deliberately not saved: a stored stack once rewound the notes to a days-old state.
- If a reader file goes missing the page says which one and still shows the PDF in a plain frame, so no case leaves a blank pane.
- Models can return no reasoning. That is not an error, and the saved model stays available when catalog discovery fails.
- Word actions need a saved document; an unsaved document cannot host the pane.
- Do not commit copyrighted PDFs. `.gitignore` keeps `pdf/`, `data/`, `library.json`, `state.js`, `sources.js`, `ai.json` and `providers.json` out of the repository.

## License

[MIT](LICENSE)
