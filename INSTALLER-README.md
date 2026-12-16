# Claim Viewer

Windows desktop library for PDFs, claims, notes, research chat and Word citations.

## Install

1. Run **ClaimViewer-Setup-2.6.6.exe**. Python is not required.
2. Keep the suggested folder, or choose a writable folder. Upgrades retain the previous installation folder.
3. Setup installs Microsoft Edge WebView2 if missing. That step needs an internet connection.
4. For desktop Word, select **Add Claim Viewer to Microsoft Word's ribbon**. Save documents and close Word before continuing. Approve the Windows administrator prompt for the Word component.
5. Open Claim Viewer from Start and import PDFs in **Library**. Open Word normally to see its **Claim Viewer** tab.

Requirements: Windows 10 x64 (1809 or later) or Windows 11. Word integration is optional and requires desktop Word for Windows, Office 2016 or later, with bibliography styles installed. Both Word bitnesses are packaged. Word for the web and macOS Word are not supported by this installer.

The installer includes an empty library, offline PDF assets, the app and Word component. It excludes the developer's PDFs, claims, conversations, API keys and local Word credentials. This release is unsigned; verify the download source and compare the adjacent SHA256 file before sharing or installing it.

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

- In **Ask AI**, open **Close Reading** above the chat. **Guided close reading** starts with a map, then reads by section, paragraph, or PDF page. PDFs marked **Book** in the Library also support chapter-by-chapter reading. **Autonomous close reading** runs the full analysis. Choose **Save notes** to export completed notes as Markdown.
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

- Adding a claim to an existing note opens the selected note, including the first or only match.
- Scan OCR repairs the selected pages in the PDF file. It preserves their appearance as page images and replaces the broken text with selectable OCR text. Claim Viewer keeps the original PDF beside the repaired file with the suffix `.original.pdf`.
- Ask AI uses saved OCR text on scanned pages and the PDF text layer on other pages. It restores spaces in quotations when the same passage is verified against the source.
- Ask AI automatically writes in plain, direct language and explains each quotation beside its citation. It keeps the saved chat history without a fixed turn limit and continues long replies when the provider reports an output limit. Individual requests still use a limited amount of recent context.
- OCR shows the page being scanned and when it is writing text into the PDF. The scan options wrap to fit the dialog.
- The left pane toggle sits beside the theme button and the right toggle stays in the upper-right corner.
- AI Settings lists OpenAI and Claude (Anthropic). Each provider uses its own API key.
- About shows the installed version. Check for Updates checks GitHub on startup and downloads verified installers for newer stable releases. An in-app notice opens the update page when an installer is ready.
- Claim Viewer has a new Windows app icon.

## Changes in 2.6.1

- Ask AI citation highlights complete the cited sentence without adding surrounding sentences. Citations that span several sentences remain intact.
- A citation click highlights the verified quotations from its answer paragraph as separate passages on the cited page. Gaps stay unhighlighted. Other pages retain their own citation chips. New answers and citation repair can supply several supporting markers for one point.
- AI citation jumps use filled highlights with a visible border.
- Switching tabs or PDFs keeps the active chat available. Questions save immediately, and completed replies save to the reading that started the request.
- Citation highlights are temporary: clicking anywhere outside the chat clears them, pressing Escape clears them, and pressing another citation chip replaces them.
- Ctrl with `+`, `-` or `0`, and Ctrl with the mouse wheel, zoom the PDF page between 50% and 300%. The shortcuts are ignored while typing, and a zoom keeps your place in the reading.
- Provider connections stream returned reasoning and answer text. The writing state remains visible while citations are checked. Providers must support streaming; models can omit reasoning. Long readings processed in parts still use complete-response calls.

Close Claim Viewer after its active request finishes, then install this update and reopen it. Running requests do not resume after closing the app.

Citation sentence boundaries passed 11 regression tests, including the Voltaire example with quotation marks and a footnote marker. Multiple-passage checks cover three separated supporting sentences, excluded gaps, clearing old highlights, citation clicks and retaining multiple repaired markers. Chat persistence, provider protocol handling, PDF lifecycle and the thinking panel passed regression checks. Live WebView2 rendering passed with the actual Sartori PDF: three supporting sentences remained separately highlighted, with visible fill and outlines inside the page. The setup installed into a fresh folder on the development computer, and its packaged executable opened an empty library. Requests with personal provider credentials and installation on a separate clean Windows computer remain unverified; no clean Windows VM was available. Sentence boundaries use punctuation, so unusual PDF formatting can affect them. Older answers can recover separate exact quotations on the cited page; missing or paraphrased support still requires a new answer with explicit citation markers.

## First use

- **Library:** import PDFs and organize folders. Fill title, author and year for citations. The DOI search icon performs an exact DOI lookup; missing result fields do not erase existing metadata.
- **Reading:** zoom with the toolbar buttons, Ctrl `+` / `-` / `0`, or Ctrl with the wheel. The page position is saved per reading, and a citation chip jumps to the cited page and outlines the verified quotation.
- **Notes:** the notes graph draws an idea map, with each topic's notes grouped inside a labelled box; drag a note to arrange it and the arrangement is kept.
- **Claims:** select PDF text to create a claim. Use List, Graph or Library as the starting view.
- **Settings:** the button stays at the bottom of the left pane in every workspace. Configure appearance, AI, Word and backups there.
- **AI:** add a provider and your API key in **Settings > AI**, then open a reading and choose Ask AI. OpenCode connections list the models provided by their endpoint. Provider charges and limits apply.
- **Thinking:** expand the block above an answer for provider-supplied reasoning, when available, or request status. Some models return only an answer. Hidden internal reasoning is not available. Elapsed time measures the request, not the model's reasoning duration. Returned reasoning is retained with the conversation.

Asking AI sends the PDF text and recent conversation to the selected provider. PDF reading and local organization work offline. AI, DOI lookup and online text-to-speech need their respective services. Optional OCR needs Tesseract installed separately.

## Word

Save the document before using its pane. The **Claim Viewer** ribbon loads at Word startup without My Add-ins. It has **Insert citation**, **Add bibliography**, **Refresh** and **Citation style**.

Browse library folders or search, select a source, choose parenthetical/narrative form and optionally enter a printed page or range. Apply **American Political Science Association (APSA)** from Citation style for APSA author-date output. Verified examples include `(Alami 2023, 12)` and `Alami (2023, 12)`. APA and Word's other installed styles remain available.

Citations use native CITATION fields; bibliography uses BIBLIOGRAPHY. Add bibliography once; later citation operations update it. Narrative citations omit titles, while bibliography retains them. Refresh repairs older Claim Viewer narrative fields that included titles. Actions are bound to the saved document hosting the pane and reject mismatched or closed documents.

## Update and back up

Use Settings' backup action before updating. Save and close Word. Run the new installer into the existing app folder. Library, PDFs and local state are preserved. First launch refreshes the interface from the installed template while retaining embedded research data; `index.html.previous` keeps the prior page.

Compare the installer hash from `Get-FileHash .\ClaimViewer-Setup-2.6.6.exe -Algorithm SHA256` with `ClaimViewer-Setup-2.6.6.exe.sha256` supplied alongside it.

Settings' **Open data folder** action locates your data. A legacy Program Files executable can use another folder through `data-root.txt`. Library deletions update counts and retain recovery files in `data/deleted-readings`. Restore manually with the app closed, or restore a backup; copying back only a PDF does not restore its library record.

Backup ZIPs include current library/PDFs, claims, notes and reading positions, but exclude API credentials. Windows-protected keys are account-specific; enter them again on another computer. Uninstall through Windows Installed apps. Word removal can need administrator approval. Library files, PDFs and Word documents are retained. Old manual Program Files installs can have a separate uninstall entry.

## Troubleshooting

- **Blank window:** rerun setup or install [Microsoft WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), then reopen.
- **Word tab missing:** save/close Word; use **Settings > Word Add-in > Install Word add-in**, approve the Windows prompt and restart Word normally. Repair updates the component path and removes only stale Claim Viewer registrations.
- **Word setup canceled:** the main app remains installed. Retry in Settings. Details: `word/installation-error.txt`, `word/ribbon-install-result.json`, `word/service-startup.log` in the app folder.
- **APSA missing:** reinstall Word integration and restart Word. APSA is generated from that computer's Chicago renderer and installed into Word's style folders.
- **Models unavailable:** check provider URL/key/service and refresh models. The saved model remains available if catalog discovery fails. Missing reasoning is not an error.
- **Empty library:** check which installation folder you opened. Installations use separate data unless configured with `data-root.txt`.

## Build a release

Maintainers need Windows x64, Python 3.11, Word's Office/Extensibility interop assemblies, the .NET Framework C# compiler and [Inno Setup 6](https://jrsoftware.org/isinfo.php).

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-build.txt
powershell -ExecutionPolicy Bypass -File tools\build-release.ps1 -Python .venv\Scripts\python.exe
```

Override `-ISCC` if needed. The script builds the component/executable, creates fresh distribution staging, verifies required assets and account-data exclusions, verifies Microsoft's WebView2 bootstrapper signature, compiles setup and writes SHA256. Share the setup EXE and its checksum, never the working app folder. The release package does not redistribute Microsoft's bibliography stylesheet.

Native app/Word checks ran on the development computer. Missing-runtime installation and a separate clean Windows computer still need a fresh-machine check; this README does not guarantee untested environments.
