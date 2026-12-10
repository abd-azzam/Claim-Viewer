// A guided tour of the app, and the first-run chooser that starts it. It runs once: skipping or
// finishing stores cv:tour-done, and choosing a language stores cv:lang. Both are offered again from
// Settings.
const CV_TOUR_KEY = 'cv:tour-done';

const CV_TOUR = [
  { sel: '.tabs', en: ['Four workspaces', 'Main reads and edits claims. Graph draws how they connect. Library holds your PDFs and folders. Citations shows whom your readings cite.'],
    id: ['Empat ruang kerja', 'Utama untuk membaca dan menyunting klaim. Grafik menggambar hubungannya. Pustaka menyimpan PDF dan foldernya. Sitasi menunjukkan siapa yang dikutip bacaan Anda.'] },
  { go: 'lib', sel: '#libtbl', en: ['Build your library', 'Add PDFs, sort readings into folders, and edit their details in place. Find details by DOI with the search button beside it. A PDF that is already in the Library is refused, whatever its file name.'],
    id: ['Kelola pustaka', 'Tambahkan PDF, kelompokkan bacaan ke dalam folder, dan sunting detailnya langsung di tabel. Cari detail lewat DOI dengan tombol di sampingnya. PDF yang sudah ada di Pustaka ditolak, apa pun nama berkasnya.'] },
  { go: 'lib', sel: '#libtbl', en: ['Essence and page numbers', 'Essence is one line on what a reading says. The Roles graph and the Word pane show it. Page offset turns PDF pages into printed pages: if PDF page 15 is printed page 1, type -14. PDF page labels fill it for you when they exist.'],
    id: ['Inti dan nomor halaman', 'Inti adalah satu baris tentang isi bacaan. Grafik Peran dan panel Word menampilkannya. Selisih halaman mengubah halaman PDF menjadi halaman cetak: jika halaman PDF 15 adalah halaman cetak 1, ketik -14. Label halaman PDF mengisinya otomatis bila tersedia.'] },
  { go: 'list', sel: '#flt', en: ['Filters', 'Narrow the claim list by collection, reading, role, pathway, determinant, effect and evidence. The graphs follow the same filters.'],
    id: ['Penyaring', 'Persempit daftar klaim menurut koleksi, bacaan, peran, jalur, determinan, efek, dan bukti. Grafik mengikuti penyaring yang sama.'] },
  { click: '.rtabs [data-rt="pdf"]', sel: '#rd', en: ['Read and make claims', 'Select text in the PDF to make a claim. Zoom with Ctrl and the wheel, highlight in four colors, and right-click a passage for more actions.'],
    id: ['Baca dan buat klaim', 'Pilih teks di PDF untuk membuat klaim. Perbesar dengan Ctrl dan roda mouse, sorot dengan empat warna, dan klik kanan bagian teks untuk tindakan lain.'] },
  { sel: '#list', en: ['Claim cards', 'Each card shows the printed page and the PDF page, for example p. 347 · PDF 12. Click a card to open its passage. Copy gives the claim with (author, year, p. 347). To note files it into a note.'],
    id: ['Kartu klaim', 'Setiap kartu menampilkan halaman cetak dan halaman PDF, misalnya p. 347 · PDF 12. Klik kartu untuk membuka bagiannya. Salin memberi klaim dengan (penulis, tahun, p. 347). To note memasukkannya ke catatan.'] },
  { sel: '#list', en: ['Edit a claim', 'Tick one or more roles, and optional sub-roles under a role. In Determinant and Effect, type to filter the list, pick with the arrow keys and Enter, or type a new value. Add connections to other readings and claims.'],
    id: ['Sunting klaim', 'Centang satu peran atau lebih, dan sub-peran opsional di bawahnya. Di Determinan dan Efek, ketik untuk menyaring daftar, pilih dengan tombol panah dan Enter, atau ketik nilai baru. Tambahkan hubungan ke bacaan dan klaim lain.'] },
  { sel: '#reading-tabs', en: ['Move between readings', 'Open several PDFs as tabs. Type a page number to jump there, or use full screen when you want more room to read.'],
    id: ['Beralih antarbacaan', 'Buka beberapa PDF sebagai tab. Ketik nomor halaman untuk melompat, atau gunakan layar penuh agar ruang baca lebih luas.'] },
  { sel: '#rt', en: ['Scan, listen and save', 'Use Scan OCR when PDF text cannot be selected. Scanned text is cleaned, and older scans are read again before the AI uses them. Read aloud plays the text, and Save PDF exports the reading with your highlights.'],
    id: ['Pindai, dengarkan, dan simpan', 'Gunakan Pindai OCR jika teks PDF tidak dapat dipilih. Teks hasil pindai dibersihkan, dan pindaian lama dibaca ulang sebelum dipakai AI. Baca nyaring membacakan teks, dan Simpan PDF mengekspor bacaan beserta sorotan.'] },
  { sel: '#guide-toggle', en: ['Follow a reading plan', 'Open a PDF and click the book icon. Choose an article or chapter plan and a reading goal, then answer the questions as you read.'],
    id: ['Ikuti panduan membaca', 'Buka PDF dan klik ikon buku. Pilih panduan artikel atau bab serta tujuan membaca, lalu jawab pertanyaannya sambil membaca.'] },
  { click: '.rtabs [data-rt="ai"]', sel: '.rtabs', en: ['Ask AI about a reading', 'Save a provider and model in Settings, then ask about the open PDF. Citation numbers show the printed page. Click one to open the passage with a highlight, and click the PDF to clear it. While an answer loads, the send button stops it.'],
    id: ['Tanya AI tentang bacaan', 'Simpan penyedia dan model di Pengaturan, lalu bertanya tentang PDF yang terbuka. Nomor sitasi menampilkan halaman cetak. Klik untuk membuka bagiannya dengan sorotan, dan klik PDF untuk menghapusnya. Saat jawaban dimuat, tombol kirim menghentikannya.'] },
  { click: '.rtabs [data-rt="ai"]', sel: '#aiflowtoggle', en: ['Close Reading', 'Guided close reading maps the PDF or a page range, then reads it by section, paragraph, page or chapter. Autonomous runs all passes at once. A critique comes only from Synthesize and critique. Save notes exports what you read.'],
    id: ['Close Reading', 'Guided close reading memetakan PDF atau rentang halaman, lalu membacanya per bagian, paragraf, halaman, atau bab. Autonomous menjalankan semua tahap sekaligus. Kritik hanya muncul dari Synthesize and critique. Save notes mengekspor hasil bacaan.'] },
  { go: 'graph', sel: '#gc2', en: ['The graphs', 'Layers shows pathway, determinant and effect. Claim network and Connected claims show how claims and readings link. Click a box or a line to list its claims.'],
    id: ['Grafik', 'Lapisan menampilkan jalur, determinan, dan efek. Jaringan klaim dan Klaim terhubung menampilkan hubungan antarklaim dan antarbacaan. Klik kotak atau garis untuk melihat klaimnya.'] },
  { go: 'graph', click: '[data-gc=mR]', sel: '#gout', en: ['Roles', 'Each role has a band, and each sub-role gets its own band under it. Reading pills show the Essence. Click a pill, or press Enter on it, to go to its claims.'],
    id: ['Peran', 'Setiap peran punya pita, dan setiap sub-peran punya pita sendiri di bawahnya. Pil bacaan menampilkan Inti. Klik pil, atau tekan Enter, untuk menuju klaimnya.'] },
  { go: 'graph', sel: '#gc2', en: ['Note graph', 'Note graph draws your notes as an idea map. Group by topic, PDF source or question. The note graph and the claim graphs keep separate grouping. More tools holds the layout controls.'],
    id: ['Grafik catatan', 'Grafik catatan menggambar catatan Anda sebagai peta ide. Kelompokkan menurut topik, sumber PDF, atau pertanyaan. Grafik catatan dan grafik klaim menyimpan pengelompokan masing-masing. Alat lainnya berisi pengaturan tata letak.'] },
  { go: 'notes', sel: '.bar .tabs.ln', en: ['Claims and Notes', 'New note opens the free-form editor. Start from a claim to carry its passage into the note. Enter a PDF page range and click the refresh icon beside Question to draft a question from those pages.'],
    id: ['Klaim dan Catatan', 'Catatan baru membuka penyunting catatan bebas. Mulai dari klaim untuk membawa bagiannya ke catatan. Masukkan rentang halaman PDF dan klik ikon segarkan di samping Pertanyaan untuk membuat draf pertanyaan dari halaman tersebut.'] },
  { go: 'notes', sel: '[data-note-list-draft]', en: ['Draft notes with AI', 'Enter the pages to read, then review each drafted claim, its excerpt and its tags. Add more with AI avoids repeating saved notes. Save to Notes adds each claim as its own note.'],
    id: ['Buat draf catatan dengan AI', 'Masukkan halaman yang ingin dibaca, lalu tinjau setiap klaim, kutipan, dan tagnya. Add more with AI menghindari pengulangan catatan tersimpan. Save to Notes menyimpan setiap klaim sebagai catatan terpisah.'] },
  { go: 'cite', sel: '#cu-ctl', en: ['Whom your readings cite', 'Universe shows an author\u2019s cited works. People lists cited persons. Find texts finds a text across your readings. The Persons map shows each person chapter by chapter, and the AI can sort them by kind.'],
    id: ['Siapa yang dikutip bacaan Anda', 'Universe menampilkan karya yang dikutip seorang penulis. People mendaftar orang yang dikutip. Find texts mencari teks di semua bacaan. Persons map menampilkan setiap orang per bab, dan AI dapat mengelompokkannya menurut jenis.'] },
  { go: 'cite', sel: '#cu-ctl', en: ['Schools and new citations', 'Schools group cited persons and list the texts that cite two or more of them. In Add or edit, select a quote and choose Fill with AI, or push Read with AI on the pages open in the reader. A citation is kept only when its quote is on its page.'],
    id: ['Aliran dan sitasi baru', 'Schools mengelompokkan orang yang dikutip dan mendaftar teks yang mengutip dua orang atau lebih. Di Add or edit, pilih kutipan lalu Fill with AI, atau tekan Read with AI pada halaman yang terbuka. Sitasi hanya disimpan jika kutipannya ada di halamannya.'] },
  { go: 'list', sel: '#cv-settings-button', en: ['Cite in Word', 'Install the add-in from Settings with Word closed. In Word, save the document and open the Claim Viewer pane. Pick a source, tick its claims to fill the printed pages, add more sources to the same citation, then insert. Add a bibliography once.'],
    id: ['Kutip di Word', 'Pasang add-in dari Pengaturan saat Word tertutup. Di Word, simpan dokumen dan buka panel Claim Viewer. Pilih sumber, centang klaimnya untuk mengisi halaman cetak, tambahkan sumber lain ke sitasi yang sama, lalu sisipkan. Tambahkan bibliografi sekali.'] },
  { sel: '#cv-settings-button', en: ['Back up and export', 'Use Backup in Settings to save your research files. Use Reference Managers to export an RIS file for Zotero or another reference manager.'],
    id: ['Cadangkan dan ekspor', 'Gunakan Cadangan di Pengaturan untuk menyimpan berkas riset. Gunakan Pengelola Referensi untuk mengekspor berkas RIS bagi Zotero atau pengelola lain.'] },
  { sel: '#cv-settings-button', en: ['Make Claim Viewer yours', 'Change language, color scheme and interface size in Settings. Check for Updates looks for a new version, and Tutorial opens this tour again.'],
    id: ['Sesuaikan Claim Viewer', 'Ubah bahasa, tema, dan ukuran antarmuka di Pengaturan. Periksa Pembaruan mencari versi baru, dan Panduan membuka tur ini lagi.'] }
];

let cvTourStep = 0;
let cvTourRoot = null;
let cvOnboarding = false;
let cvTourOpener = null;

function cvTourText(entry) {
  const pair = cvLang() === 'id' ? entry.id : entry.en;
  return { title: pair[0], body: pair[1] };
}

function cvTourTarget(sel) {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return null;                 // exists but is not laid out
  if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null;
  return { el, r };
}

function cvTourClose(done) {
  if (cvTourRoot) { cvTourRoot.remove(); cvTourRoot = null; }
  document.removeEventListener('keydown', cvTourKeys, true);
  if (cvTourOpener?.isConnected) cvTourOpener.focus();
  cvTourOpener = null;
  if (done) { try { localStorage.setItem(CV_TOUR_KEY, '1'); } catch (e) {}
    try { if (typeof store !== 'undefined' && store.set) store.set(CV_TOUR_KEY, '1'); } catch (e) {} }
  cvOnboarding = false;
}

function cvTourKeys(e) {
  if (e.key === 'Escape') { e.preventDefault(); cvTourClose(true); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); cvTourGo(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); cvTourGo(-1); }
}

function cvTourGo(delta) {
  const next = cvTourStep + delta;
  if (next < 0) return;
  if (next >= CV_TOUR.length) { cvTourClose(true); return; }
  cvTourStep = next;
  cvTourRender();
}

function cvTourRender() {
  if (!cvTourRoot) return;
  const entry = CV_TOUR[cvTourStep];
  if ((entry.go || entry.click) && typeof show === 'function') {
    try {
      if (entry.go) show(entry.go);
      if (entry.go === 'notes') { const n = document.getElementById('vn'); if (n) n.click(); }
      if (entry.go === 'list') { const c = document.getElementById('vc'); if (c) c.click(); }
      if (entry.click) { const b = document.querySelector(entry.click); if (b) b.click(); }  // a sub-tab such as Ask AI or Roles
    } catch (e) {}
  }
  const hit = cvTourTarget(entry.sel);
  const card = cvTourRoot.querySelector('.cv-tour-card');
  const ring = cvTourRoot.querySelector('.cv-tour-ring');
  const { title, body } = cvTourText(entry);
  card.querySelector('h3').textContent = title;
  card.querySelector('p').textContent = body;
  card.querySelector('.cv-tour-step').textContent = (cvTourStep + 1) + ' / ' + CV_TOUR.length;
  card.querySelector('[data-tour-back]').disabled = cvTourStep === 0;
  card.querySelector('[data-tour-next]').textContent = cvTourStep === CV_TOUR.length - 1
    ? (cvLang() === 'id' ? 'Selesai' : 'Finish') : (cvLang() === 'id' ? 'Lanjut' : 'Next');
  if (!hit) { ring.hidden = true; card.style.left = 'auto'; card.style.right = '24px'; card.style.top = '24px'; return; }
  const pad = 6, r = hit.r;
  ring.hidden = false;
  ring.style.cssText = 'position:fixed;pointer-events:none;border-radius:10px;z-index:10000;box-shadow:0 0 0 9999px rgba(0,0,0,.55),0 0 0 2px var(--acc) inset;';
  ring.style.left = (r.left - pad) + 'px'; ring.style.top = (r.top - pad) + 'px';
  ring.style.width = (r.width + pad * 2) + 'px'; ring.style.height = (r.height + pad * 2) + 'px';
  const below = r.bottom + 14;
  const wide = card.offsetWidth, height = card.offsetHeight;
  card.style.left = Math.max(12, Math.min(innerWidth - wide - 12, r.left)) + 'px';
  card.style.top = (below + height < innerHeight ? below : Math.max(12, r.top - height - 14)) + 'px';
  card.style.right = 'auto';
}

function cvTourStart(step) {
  cvTourClose(false);
  cvTourOpener = document.activeElement;
  cvTourStep = step || 0;
  const root = document.createElement('div');
  root.className = 'cv-tour';
  root.innerHTML =
    '<div class="cv-tour-ring" hidden></div>' +
    '<div class="cv-tour-card" role="dialog" aria-modal="false" aria-labelledby="cv-tour-title" style="position:fixed;z-index:10001;width:min(340px,calc(100vw - 32px));max-height:calc(100vh - 48px);overflow:auto">' +
    '<small class="cv-tour-step"></small>' +
    '<h3 id="cv-tour-title"></h3><p></p>' +
    '<div class="cv-tour-actions">' +
    '<button type="button" data-tour-skip>' + (cvLang() === 'id' ? 'Lewati panduan' : 'Skip tutorial') + '</button>' +
    '<span></span>' +
    '<button type="button" data-tour-back>' + (cvLang() === 'id' ? 'Kembali' : 'Back') + '</button>' +
    '<button type="button" data-tour-next></button>' +
    '</div></div>';
  document.body.append(root);
  cvTourRoot = root;
  root.querySelector('[data-tour-skip]').onclick = () => cvTourClose(true);
  root.querySelector('[data-tour-back]').onclick = () => cvTourGo(-1);
  root.querySelector('[data-tour-next]').onclick = () => cvTourGo(1);
  document.addEventListener('keydown', cvTourKeys, true);
  cvTourRender();
  root.querySelector('[data-tour-next]').focus();
}

// The first-run chooser: language first, then the tour. It appears only while cv:lang is unset, so a
// returning reader is never interrupted.
function cvOnboard() {
  if (cvOnboarding || cvTourRoot) return;
  let lang = null;
  try { lang = localStorage.getItem(CV_LANG_KEY); } catch (e) {}
  if (lang) {
    let done = false;
    try { done = localStorage.getItem(CV_TOUR_KEY) === '1'; } catch (e) {}
    if (!done) cvTourStart(0);
    return;
  }
  cvOnboarding = true;
  const d = document.createElement('dialog');
  d.className = 'cv-welcome';
  d.setAttribute('aria-labelledby', 'cv-welcome-title');
  d.innerHTML =
    '<h2 id="cv-welcome-title">Welcome to Claim Viewer</h2>' +
    '<p>Choose the language of the interface. You can change it later in Settings.</p>' +
    '<div class="cv-welcome-lang">' +
    '<button type="button" data-lang="en"><strong>English</strong><small>Continue in English</small></button>' +
    '<button type="button" data-lang="id"><strong>Bahasa Indonesia</strong><small>Lanjutkan dalam bahasa Indonesia</small></button>' +
    '</div>' +
    '<p class="cv-welcome-hint">A short guided tour starts next. You can skip it at any step.</p>';
  document.body.append(d);
  d.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => {
    cvSetLang(b.dataset.lang);
    d.close(); d.remove();
    cvOnboarding = false;
    setTimeout(() => cvTourStart(0), 150);
  });
  d.addEventListener('close', () => { d.remove(); cvOnboarding = false; });
  d.showModal();
}

window.cvTourStart = cvTourStart;
window.cvOnboard = cvOnboard;
document.getElementById('cv-tour-button')?.addEventListener('click', () => cvTourStart(0));

function cvBoot() {
  try { cvApplyLang(); } catch (e) {}
  try { cvOnboard(); } catch (e) {}
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(cvBoot, 700));
else setTimeout(cvBoot, 700);
window.addEventListener('pywebviewready', () => setTimeout(() => { try { cvApplyLang(); } catch (e) {} }, 900));
