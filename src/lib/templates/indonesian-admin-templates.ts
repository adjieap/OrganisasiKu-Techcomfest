import type { AdminTemplateItem } from "@/types/document";

/**
 * Curated MVP library of Indonesian student-organization administrative
 * templates (`Proposal`, `Surat`, `Notulen`, `LPJ`) aligned with PRODUCT.md.
 * Provides reusable outlines, checklists, and copyable text structures
 * without AI drafting or binary file generation.
 */
export const INDONESIAN_ADMIN_TEMPLATES: readonly AdminTemplateItem[] = [
  {
    id: "proposal-kegiatan-standar",
    title: "Proposal Kegiatan & RAB Standar",
    category: "proposal",
    summary:
      "Kerangka lengkap proposal program kerja organisasi mahasiswa untuk pengajuan persetujuan pimpinan dan kemahasiswaan.",
    recommendedVisibility: "internal_only",
    checklist: [
      "Nomor proposal dan tanggal pengajuan telah disesuaikan dengan agenda sekretaris.",
      "Latar belakang memuat dasar program kerja, tujuan terukur, dan sasaran peserta.",
      "Rencana Anggaran Biaya (RAB) mencantumkan sumber dana dan rincian satuan.",
      "Lembar pengesahan memuat tanda tangan Ketua Panitia, Ketua Organisasi, dan Pembina/Dekanat.",
      "Tautan Google Docs final sudah ditautkan ke Cloud Document kegiatan.",
    ],
    content: `PROPOSAL KEGIATAN
[NAMA PROGRAM KERJA / KEGIATAN]
[NAMA ORGANISASI] · PERIODE [TAHUN/PERIODE]

A. LATAR BELAKANG
[Jelaskan urgensi kegiatan, relevansi dengan program kerja organisasi, dan manfaat bagi mahasiswa.]

B. NAMA & TEMA KEGIATAN
- Nama Kegiatan : [Nama Kegiatan]
- Tema          : "[Tema Kegiatan]"

C. TUJUAN & INDIKATOR KEBERHASILAN
1. [Tujuan utama 1 — sertakan target kuantitatif/kualitatif]
2. [Tujuan utama 2]

D. WAKTU & TEMPAT PELAKSANAAN
- Hari, Tanggal : [Hari, DD Bulan YYYY]
- Waktu         : [08.00 – 16.00 WIB]
- Tempat        : [Lokasi / Auditorium / Platform Daring]

E. SASARAN PESERTA
- Target Peserta: [Jumlah] peserta ([Mahasiswa aktif / Umum])

F. SUSUNAN KEPANITIAAN
- Penanggung Jawab : [Ketua Organisasi]
- Ketua Panitia    : [Nama Ketua Panitia]
- Sekretaris       : [Nama]
- Bendahara        : [Nama]
- Divisi-Divisi    : [Acara, Humas, Publikasi, Perlengkapan, dll.]

G. RENCANA ANGGARAN BIAYA (RAB)
1. Pemasukan (Dana Kemahasiswaan / Kas / Sponsor): Rp [Nominal]
2. Pengeluaran per Divisi                        : Rp [Nominal]
   Total Kebutuhan Dana                          : Rp [Nominal]

H. PENUTUP & LEMBAR PENGESAHAN
Semarang, [DD Bulan YYYY]
Ketua Panitia,                    Ketua Organisasi,

[Nama & NIM]                      [Nama & NIM]`,
  },
  {
    id: "proposal-sponsorship",
    title: "Proposal Sponsorship & Media Partner",
    category: "proposal",
    summary:
      "Struktur penawaran kerja sama sponsor dan media partner untuk kegiatan skala fakultas maupun universitas.",
    recommendedVisibility: "all_committee",
    checklist: [
      "Profil audiens dan estimasi jangkauan publikasi ditulis secara realistis.",
      "Benefit paket Gold / Silver / Bronze dibedakan dengan jelas (logo, booth, ad-libs, publikasi).",
      "Narahubung Humas dan nomor rekening resmi organisasi telah diverifikasi Bendahara.",
      "Syarat ketentuan pembatalan dan tenggat pengiriman materi logo tercantum.",
    ],
    content: `PENAWARAN KERJA SAMA SPONSORSHIP
[NAMA KEGIATAN] — [NAMA ORGANISASI]

1. RINGKASAN KEGIATAN
- Nama Acara     : [Nama Kegiatan]
- Tanggal        : [DD–DD Bulan YYYY]
- Target Audiens : [Jumlah] peserta & [Estimasi] jangkauan media sosial kampus

2. MANFAAT BAGI MITRA (VALUE PROPOSITION)
- Eksposur merek langsung kepada mahasiswa dan civitas akademika.
- Peluang rekrutmen talenta, product sampling, atau sesi berbagi industri.

3. PAKET SPONSORSHIP
[A] Paket Gold — Rp [Nominal]
    - Logo ukuran utama pada backdrop, sertifikat, & seluruh publikasi
    - Sesi presentasi 15 menit + 1 booth pameran
[B] Paket Silver — Rp [Nominal]
    - Logo ukuran sedang pada backdrop & publikasi digital
    - Penyebutan ad-libs oleh MC
[C] Media Partner / In-Kind
    - Barter publikasi media sosial atau dukungan konsumsi/perlengkapan

4. PROSEDUR KONFIRMASI & NARAHUBUNG
- Batas Konfirmasi : [DD Bulan YYYY]
- Narahubung Humas : [Nama] · [Email / WhatsApp]`,
  },
  {
    id: "surat-peminjaman-ruangan",
    title: "Surat Peminjaman Ruangan & Sarpras",
    category: "surat",
    summary:
      "Format surat resmi permohonan izin penggunaan ruangan, auditorium, atau sarana prasarana kampus.",
    recommendedVisibility: "internal_only",
    checklist: [
      "Nomor surat mengikuti buku agenda sekretaris organisasi.",
      "Jadwal peminjaman sudah mencakup waktu persiapan (loading/gladi) dan pembongkaran.",
      "Daftar peralatan (sound system, proyektor, meja, kursi) dirinci dengan jumlah jelas.",
      "Surat diajukan minimal H-7 sebelum hari pelaksanaan sesuai prosedur birokrasi kampus.",
    ],
    content: `Nomor    : [001/B/PAN-KEGIATAN/ORGANISASI/BLN/TAHUN]
Lampiran : 1 (satu) berkas jadwal penggunaan
Hal      : Permohonan Peminjaman Ruangan dan Sarana Prasarana

Yth. [Wakil Dekan II / Kepala Subbagian Umum & Sarpras]
[Nama Fakultas / Universitas]
di Tempat

Dengan hormat,
Sehubungan dengan akan dilaksanakannya kegiatan [Nama Kegiatan] oleh [Nama Organisasi], kami bermaksud mengajukan permohonan peminjaman ruangan serta sarana prasarana dengan rincian sebagai berikut:

- Hari, Tanggal : [Hari, DD Bulan YYYY]
- Waktu         : [07.00 – 17.00 WIB] (termasuk persiapan)
- Lokasi        : [Nama Ruangan / Auditorium]
- Perlengkapan  : [Sound system, 2 mikrofon nirkabel, proyektor, 100 kursi]

Kami berkomitmen menjaga kebersihan, keamanan, dan ketertiban fasilitas selama kegiatan berlangsung.

Demikian surat permohonan ini kami sampaikan. Atas perhatian dan izin yang diberikan, kami ucapkan terima kasih.

Hormat kami,
Ketua Panitia,                    Sekretaris Panitia,

[Nama & NIM]                      [Nama & NIM]
Mengetahui, Ketua [Nama Organisasi]: [Nama & NIM]`,
  },
  {
    id: "surat-undangan-pembicara",
    title: "Surat Undangan Pembicara / Tamu Resmi",
    category: "surat",
    summary:
      "Template surat resmi untuk mengundang narasumber, dosen pembina, atau perwakilan organisasi lain.",
    recommendedVisibility: "all_committee",
    checklist: [
      "Nama lengkap beserta gelar akademik/jabatan penerima telah diperiksa ulang.",
      "Topik materi, durasi sesi, dan format acara (luring/daring) tertulis jelas.",
      "Term of Reference (ToR) dilampirkan bersama surat undangan.",
      "Narahubung LO (Liaison Officer) dicantumkan untuk konfirmasi kehadiran.",
    ],
    content: `Nomor    : [002/B/PAN-KEGIATAN/ORGANISASI/BLN/TAHUN]
Lampiran : 1 (satu) berkas Term of Reference (ToR)
Hal      : Undangan Narasumber [Nama Kegiatan]

Yth. [Nama Lengkap & Gelar]
[Jabatan / Instansi]
di Tempat

Dengan hormat,
Dalam rangka penyelenggaraan [Nama Kegiatan] bertema "[Tema Kegiatan]", kami dari [Nama Organisasi] mengundang Bapak/Ibu untuk berkenan hadir sebagai narasumber pada:

- Hari, Tanggal : [Hari, DD Bulan YYYY]
- Waktu Sesi    : [09.30 – 11.00 WIB] (materi & tanya jawab)
- Topik Materi  : [Judul / Fokus Materi]
- Tempat        : [Lokasi / Tautan Rapat]

Sebagai bahan pertimbangan, kami lampirkan Term of Reference (ToR) kegiatan. Untuk konfirmasi kehadiran dan koordinasi teknis, silakan menghubungi [Nama LO] melalui [Email / Nomor Kontak].

Demikian undangan ini kami sampaikan. Atas kesediaan Bapak/Ibu, kami ucapkan terima kasih.

Hormat kami,
Ketua Panitia [Nama Kegiatan],

[Nama & NIM]`,
  },
  {
    id: "notulen-rapat-pleno",
    title: "Notulen Rapat Pleno & Tindak Lanjut",
    category: "notulen",
    summary:
      "Format notulen rapat koordinasi kepanitiaan yang menekankan keputusan konkret, PIC, dan tenggat action items.",
    recommendedVisibility: "all_committee",
    checklist: [
      "Seluruh keputusan rapat disertai penanggung jawab (PIC) dan tenggat jelas.",
      "Action items langsung dipindahkan ke modul Task and Monitoring kegiatan.",
      "Kendala lintas divisi dicatat agar terpantau sebelum hari-H.",
      "Tautan notulen dibagikan maksimal H+1 setelah rapat selesai.",
    ],
    content: `NOTULEN RAPAT KOORDINASI KEPANITIAAN
Kegiatan : [Nama Program Kerja / Kegiatan]
Rapat ke : [Rapat Pleno #1 / Evaluasi Mingguan]
Hari/Tgl : [Hari, DD Bulan YYYY] · [Waktu WIB]
Lokasi   : [Ruang Rapat / Google Meet]
Pimpinan : [Ketua Panitia] · Notulis: [Nama]
Hadir    : [Jumlah] orang ([Daftar Divisi Hadir])

1. RINGKASAN PROGRES PER DIVISI (EVENT HEALTH)
- Divisi Acara        : [Status & kendala utama]
- Divisi Humas        : [Status & kendala utama]
- Divisi Publikasi    : [Status & kendala utama]
- Divisi Perlengkapan : [Status & kendala utama]

2. KEPUTUSAN RAPAT
1) [Keputusan 1]
2) [Keputusan 2]

3. DAFTAR TINDAK LANJUT (ACTION ITEMS)
- [ ] [Nama Tugas 1] — Divisi: [Divisi] — PIC: [Nama] — Tenggat: [YYYY-MM-DD]
- [ ] [Nama Tugas 2] — Divisi: [Divisi] — PIC: [Nama] — Tenggat: [YYYY-MM-DD]

4. JADWAL RAPAT BERIKUTNYA
- Hari/Tgl: [DD Bulan YYYY] · Fokus: [Agenda Rapat Berikutnya]`,
  },
  {
    id: "notulen-rapat-divisi",
    title: "Notulen Rapat Internal Divisi",
    category: "notulen",
    summary:
      "Catatan rapat singkat untuk koordinasi teknis harian oleh Koordinator Divisi dan anggota divisi.",
    recommendedVisibility: "all_committee",
    checklist: [
      "Pembagian tugas tiap anggota divisi seimbang dan disepakati bersama.",
      "Kebutuhan koordinasi dengan divisi lain (misal desain, anggaran, surat) dicatat eksplisit.",
      "Tenggat internal ditetapkan lebih awal dari tenggat pleno.",
    ],
    content: `NOTULEN RAPAT DIVISI [NAMA DIVISI]
Kegiatan    : [Nama Kegiatan]
Tanggal     : [DD Bulan YYYY] · Koordinator: [Nama]

1. FOKUS PEMBAHASAN
- [Agenda 1]
- [Agenda 2]

2. PEMBAGIAN TUGAS ANGGOTA
- [Nama Anggota 1]: [Deliverable] (Tenggat: [DD Bulan])
- [Nama Anggota 2]: [Deliverable] (Tenggat: [DD Bulan])

3. KEBUTUHAN LINTAS DIVISI / BENDHARA
- [Contoh: Pengajuan dana cetak banner Rp150.000 ke Bendahara sebelum Jumat]`,
  },
  {
    id: "lpj-kegiatan-standar",
    title: "Laporan Pertanggungjawaban (LPJ) Kegiatan",
    category: "lpj",
    summary:
      "Format LPJ resmi pasca-kegiatan lengkap dengan evaluasi indikator capaian, kendala, dan rekomendasi estafet.",
    recommendedVisibility: "internal_only",
    checklist: [
      "Realisasi peserta, waktu, dan capaian dibandingkan jujur terhadap target di Proposal.",
      "Rekap pemasukan, pengeluaran, dan saldo akhir cocok dengan bukti nota/kuitansi.",
      "Kendala lapangan dan saran perbaikan ditulis spesifik untuk pengurus periode berikutnya.",
      "Seluruh tautan dokumentasi dan LPJ final tersimpan di Cloud Document sebelum kegiatan diarsipkan.",
    ],
    content: `LAPORAN PERTANGGUNGJAWABAN (LPJ)
[NAMA PROGRAM KERJA / KEGIATAN]
[NAMA ORGANISASI] · PERIODE [TAHUN/PERIODE]

A. RINGKASAN PELAKSANAAN
- Hari, Tanggal : [DD Bulan YYYY]
- Lokasi        : [Lokasi Aktual]
- Peserta Hadir : [Jumlah Aktual] dari target [Target Proposal] peserta

B. EVALUASI CAPAIAN INDIKATOR
1. [Indikator 1]: [Tercapai / Sebagian — jelaskan data pendukung]
2. [Indikator 2]: [Tercapai / Sebagian]

C. REKAPITULASI KEUANGAN
- Total Pemasukan   : Rp [Nominal]
- Total Pengeluaran : Rp [Nominal]
- Saldo Akhir       : Rp [Nominal] (dikembalikan ke kas / sesuai ketentuan)
- Tautan Bukti Nota : [Tautan folder Google Drive kuitansi]

D. KENDALA & REKOMENDASI ESTAFET KEPENGURUSAN
- Kendala Utama     : [Ringkasan kendala lapangan/administrasi]
- Rekomendasi       : [Saran konkret bagi panitia tahun depan]

E. PENGESAHAN
Ketua Panitia,        Bendahara,            Ketua Organisasi,
[Nama & NIM]          [Nama & NIM]          [Nama & NIM]`,
  },
  {
    id: "lpj-rekap-realisasi-anggaran",
    title: "Checklist Rekap Realisasi Anggaran & Nota",
    category: "lpj",
    summary:
      "Struktur verifikasi keuangan Bendahara untuk memadankan RAB Proposal dengan realisasi bukti transaksi.",
    recommendedVisibility: "admin_only",
    checklist: [
      "Setiap transaksi pengeluaran memiliki foto/scan nota bernomor urut di folder Drive.",
      "Selisih antara anggaran RAB dan realisasi dijelaskan per pos pengeluaran.",
      "Bukti pengembalian sisa dana (jika ada) dilampirkan.",
      "Akses dokumen keuangan sensitif disetel ke visibilitas Pengurus Inti / Admin.",
    ],
    content: `REKAPITULASI REALISASI ANGGARAN
Kegiatan  : [Nama Kegiatan]
Bendahara : [Nama] · Tanggal Tutup Buku: [DD Bulan YYYY]

1. PEMASUKAN
- [Sumber 1 — misal Dana Kemahasiswaan] : Rp [Nominal]
- [Sumber 2 — misal Sponsorship/HTM]     : Rp [Nominal]
  Total Pemasukan                        : Rp [Nominal]

2. PENGELUARAN PER DIVISI (RAB vs REALISASI)
- Divisi Acara        : RAB Rp [...] | Realisasi Rp [...] | Bukti #01–#05
- Divisi Perlengkapan : RAB Rp [...] | Realisasi Rp [...] | Bukti #06–#10
- Divisi Konsumsi     : RAB Rp [...] | Realisasi Rp [...] | Bukti #11–#14
  Total Pengeluaran   : Rp [Nominal]

3. SALDO & SERAH TERIMA
- Sisa Dana / Defisit : Rp [Nominal]
- Folder Nota Digital : [Tautan Google Drive]`,
  },
];
