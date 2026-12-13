"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  ArrowRightIcon,
  BrandMarkIcon,
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FolderIcon,
  LockIcon,
  MenuIcon,
  RefreshIcon,
  UsersIcon,
} from "@/components/icons";
import "./landing.css";

interface HeroSampleTask {
  readonly id: string;
  readonly title: string;
  readonly division: string;
  readonly assignee: string;
  readonly dueLabel: string;
  readonly overdueWhenOpen: boolean;
  readonly done: boolean;
}

const INITIAL_HERO_TASKS: readonly HeroSampleTask[] = [
  {
    id: "hero-t1",
    title: "Finalisasi MoU Media Partner & Sponsor",
    division: "Humas",
    assignee: "Sinta Dewi",
    dueLabel: "Terlambat 1 hari",
    overdueWhenOpen: true,
    done: false,
  },
  {
    id: "hero-t2",
    title: "Konfirmasi jadwal pembicara kunci",
    division: "Acara",
    assignee: "Dina Rahmawati",
    dueLabel: "Selesai",
    overdueWhenOpen: false,
    done: true,
  },
  {
    id: "hero-t3",
    title: "Surat peminjaman Auditorium FSM",
    division: "Sekretaris",
    assignee: "Bagas Mahendra",
    dueLabel: "Selesai",
    overdueWhenOpen: false,
    done: true,
  },
  {
    id: "hero-t4",
    title: "Cek tata letak panggung & sound system",
    division: "Perlengkapan",
    assignee: "Rafi Pratama",
    dueLabel: "3 hari lagi",
    overdueWhenOpen: false,
    done: false,
  },
];

interface ModuleItem {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly description: string;
  readonly demoHref: string;
  readonly demoLabel: string;
  readonly bullets: readonly string[];
  readonly previewTitle: string;
  readonly previewRows: ReadonlyArray<{
    readonly left: string;
    readonly right: string;
    readonly tone?: "ok" | "warn" | "archive";
  }>;
}

const LANDING_MODULES: readonly ModuleItem[] = [
  {
    id: "program",
    label: "Program & Kegiatan",
    title: "Satu Unit Operasional untuk Program Kerja & Kepanitiaan",
    description:
      "Kelola banyak kegiatan sekaligus dalam satu ruang kerja organisasi dengan metadata periode opsional, jadwal tervalidasi, dan status siklus hidup yang jelas.",
    demoHref: "/demo/kegiatan",
    demoLabel: "Lihat Program di Demo",
    bullets: [
      "Mendukung banyak kegiatan aktif, direncanakan, selesai, hingga arsip.",
      "Metadata periode opsional untuk filter lintas kepengurusan.",
      "Ringkasan jumlah divisi, dokumen, dan Event Health di setiap baris.",
    ],
    previewTitle: "Daftar Program · HMIF UNDIP",
    previewRows: [
      { left: "Seminar Nasional Informatika 2026", right: "Aktif · 67%", tone: "ok" },
      { left: "LKMM-TD Mahasiswa Baru", right: "Direncanakan", tone: "archive" },
      { left: "Rapat Kerja Pengurus 2025", right: "Arsip · Hanya Baca", tone: "archive" },
    ],
  },
  {
    id: "tasks",
    label: "Divisi & Tugas",
    title: "Task and Monitoring per Divisi Kustom",
    description:
      "Setiap kegiatan bebas membentuk struktur divisi sendiri tanpa kaku mengikuti bagan organisasi induk. Setiap tugas memiliki PIC, tenggat, dan status yang jelas.",
    demoHref: "/demo/kegiatan",
    demoLabel: "Coba Divisi & Tugas",
    bullets: [
      "Divisi kustom fleksibel (Acara, Humas, PDD, Perlengkapan, dll.).",
      "Indikator tenggat dan tugas terlambat langsung muncul di Dashboard.",
      "Tugas dibatalkan otomatis dikecualikan dari kalkulasi Event Health.",
    ],
    previewTitle: "Progres per Divisi · INFEST 2026",
    previewRows: [
      { left: "Divisi Acara (4/5 tugas)", right: "80% · Sesuai Jadwal", tone: "ok" },
      { left: "Divisi Humas (2/4 tugas)", right: "50% · Perlu Perhatian", tone: "warn" },
      { left: "Divisi Perlengkapan (3/3 tugas)", right: "100% · Selesai", tone: "ok" },
    ],
  },
  {
    id: "documents",
    label: "Cloud Document",
    title: "Tautan Google Drive Terpusat dengan Visibilitas Peran",
    description:
      "Simpan metadata, kategori, dan tautan eksternal dokumen tanpa memaksa tim meninggalkan Google Drive. Akses dokumen sensitif difilter langsung oleh server.",
    demoHref: "/demo/dokumen",
    demoLabel: "Buka Cloud Document",
    bullets: [
      "Kategori baku organisasi: Proposal, Surat, Notulen, dan LPJ.",
      "Kontrol visibilitas: Seluruh Panitia, Internal Organisasi, atau Khusus Admin.",
      "Pencarian cepat lintas kegiatan tanpa menggali ulang riwayat chat.",
    ],
    previewTitle: "Cloud Document · Filter Peran Aktif",
    previewRows: [
      { left: "Proposal Utama INFEST 2026", right: "Internal Organisasi", tone: "ok" },
      { left: "Notulen Pleno Panitia #3", right: "Seluruh Panitia", tone: "ok" },
      { left: "Rekap Nota Keuangan Bendahara", right: "Khusus Admin", tone: "warn" },
    ],
  },
  {
    id: "templates",
    label: "Template Indonesia",
    title: "Pustaka 8 Template Administrasi Mahasiswa Indonesia",
    description:
      "Mulai penyusunan dokumen lebih cepat dengan kerangka teks siap salin dan checklist verifikasi untuk Proposal, Surat Peminjaman, Notulen Rapat, dan LPJ.",
    demoHref: "/demo/template",
    demoLabel: "Jelajahi 8 Template",
    bullets: [
      "Mencakup Proposal Kegiatan & RAB, Sponsorship, Surat Sarpras, hingga LPJ.",
      "Checklist interaktif sebelum dokumen diajukan ke Dekanat/Pembina.",
      "Salin struktur teks dalam satu klik langsung ke Google Docs.",
    ],
    previewTitle: "Pustaka Template Administrasi",
    previewRows: [
      { left: "Proposal Kegiatan & RAB Standar", right: "5 poin checklist", tone: "ok" },
      { left: "Surat Peminjaman Ruangan & Sarpras", right: "Siap salin", tone: "ok" },
      { left: "LPJ Kegiatan & Rekap Anggaran", right: "Estafet pengurus", tone: "archive" },
    ],
  },
  {
    id: "archive",
    label: "Arsip Permanen",
    title: "Arsip In-App Hanya Baca untuk Estafet Kepengurusan",
    description:
      "Saat kegiatan selesai, arsipkan secara permanen. Riwayat tugas, struktur divisi, dan seluruh tautan dokumen tetap terbaca untuk pengurus periode berikutnya.",
    demoHref: "/demo/kegiatan?status=archived",
    demoLabel: "Lihat Arsip Demo",
    bullets: [
      "Kunci hanya-baca di tingkat basis data — mencegah perubahan tidak sengaja.",
      "Rekam jejak Proposal & LPJ tidak ikut hilang saat pergantian pengurus.",
      "Tetap terpisah dari tenggat tugas aktif di Dashboard.",
    ],
    previewTitle: "Status Kunci Arsip In-App",
    previewRows: [
      { left: "Mutasi kegiatan, divisi, & tugas", right: "Terkunci Permanen", tone: "archive" },
      { left: "Tautan Proposal, Notulen, & LPJ", right: "Tetap Dapat Dibaca", tone: "ok" },
      { left: "Riwayat aktor & waktu arsip", right: "Tercatat Otomatis", tone: "ok" },
    ],
  },
  {
    id: "independent",
    label: "Mode Independen",
    title: "Ruang Kerja Khusus Kepanitiaan Independen",
    description:
      "Menggelar acara kolaborasi lintas fakultas atau kepanitiaan ad-hoc tanpa organisasi induk? Buat ruang kerja mandiri dengan isolasi data penuh.",
    demoHref: "/demo",
    demoLabel: "Coba Pindah Workspace",
    bullets: [
      "Satu akun dapat mengelola workspace Organisasi dan Panitia Independen.",
      "Ketua Panitia Independen mendapat kendali penuh atas divisi & dokumen.",
      "Nol kebocoran data antar ruang kerja (isolasi multi-tenant ketat).",
    ],
    previewTitle: "Perbandingan Mode Ruang Kerja",
    previewRows: [
      { left: "Mode Organisasi (BEM/Himpunan/UKM)", right: "Multi Program & Periode", tone: "ok" },
      { left: "Mode Kepanitiaan Independen", right: "Mandiri Tanpa Induk", tone: "ok" },
      { left: "Isolasi Anggota & Dokumen", right: "Terpisah per Workspace", tone: "archive" },
    ],
  },
];

interface RoleScenario {
  readonly id: string;
  readonly shortLabel: string;
  readonly roleTitle: string;
  readonly scopeLabel: string;
  readonly story: string;
  readonly boundaryNote: string;
}

const ROLE_SCENARIOS: readonly RoleScenario[] = [
  {
    id: "admin",
    shortLabel: "Admin / Ketua Organisasi",
    roleTitle: "Admin / Ketua Organisasi",
    scopeLabel: "Otoritas Penuh Ruang Kerja",
    story:
      "Memantau seluruh program kerja lintas periode dari satu Dashboard, mengundang pengurus melalui tautan sekali pakai, meninjau Event Health sebelum rapat pleno, dan mengarsipkan kegiatan selesai agar estafet kepengurusan berjalan mulus.",
    boundaryNote:
      "Mendukung lebih dari satu Admin terotorisasi dan penguncian otomatis agar organisasi tidak pernah kehilangan admin terakhir.",
  },
  {
    id: "koordinator",
    shortLabel: "Koordinator Divisi",
    roleTitle: "Koordinator Divisi & Pengurus Harian",
    scopeLabel: "Fokus Eksekusi per Divisi",
    story:
      "Melihat daftar tugas divisi, penanggung jawab (PIC), dan tenggat paling dekat tanpa harus menanyakan progres satu per satu di grup chat. Dokumen surat dan notulen selalu tertaut rapi pada kegiatan terkait.",
    boundaryNote:
      "Akses dokumen mengikuti aturan visibilitas peran sehingga dokumen sensitif pengurus inti tetap terlindungi.",
  },
  {
    id: "independen",
    shortLabel: "Ketua Panitia Independen",
    roleTitle: "Ketua Panitia Independen",
    scopeLabel: "Ruang Kerja Acara Mandiri",
    story:
      "Menjalankan kepanitiaan tunggal seperti Dies Natalis, seminar nasional, atau proyek kolaborasi lintas jurusan tanpa perlu terikat struktur organisasi induk—lengkap dengan divisi kustom, tugas, dan arsip LPJ.",
    boundaryNote:
      "Data kepanitiaan berdiri sendiri sepenuhnya dan tidak bercampur dengan ruang kerja organisasi lain milik akun yang sama.",
  },
  {
    id: "eksternal",
    shortLabel: "Panitia Eksternal",
    roleTitle: "Panitia Eksternal (Model Isolasi 6-Peran)",
    scopeLabel: "Akses Terbatas per Kegiatan",
    story:
      "Saat organisasi mengundang relawan atau kolaborator dari luar himpunan untuk satu acara tertentu, mereka hanya melihat tugas dan tautan dokumen berstatus Seluruh Panitia pada acara yang diundang.",
    boundaryNote:
      "Diblokir secara ketat dari arsip internal, dokumen khusus admin, dan kegiatan lain milik organisasi induk.",
  },
];

interface FaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
}

const LANDING_FAQS: readonly FaqItem[] = [
  {
    id: "faq-demo-vs-real",
    question: "Apa perbedaan Mode Demo dengan akun OrganisasiKu asli?",
    answer:
      "Mode Demo berjalan sepenuhnya di browser Anda menggunakan data simulasi HMIF dan Panitia Independen—tanpa perlu login, tanpa menyentuh data asli, dan bisa di-reset kapan saja. Saat siap digunakan bersama pengurus, Anda dapat membuat akun untuk menyimpan ruang kerja secara permanen.",
  },
  {
    id: "faq-drive",
    question: "Apakah organisasi harus memindahkan semua file dari Google Drive?",
    answer:
      "Tidak perlu. Modul Cloud Document menyimpan metadata, kategori baku (Proposal, Surat, Notulen, LPJ), serta tautan eksternal Google Drive atau Notion dengan kontrol visibilitas berbasis peran—jadi tim tetap memakai alat yang sudah akrab.",
  },
  {
    id: "faq-security",
    question: "Bagaimana keamanan data saat pergantian pengurus atau mengundang panitia luar?",
    answer:
      "Setiap anggota masuk melalui tautan undangan terotorisasi sesuai perannya. Panitia eksternal hanya melihat acara tempat mereka diundang, sedangkan program kerja yang sudah selesai dapat diarsipkan secara permanen dalam mode baca-saja agar tetap utuh untuk periode berikutnya.",
  },
];

interface VideoChapter {
  readonly id: string;
  readonly timeLabel: string;
  readonly seconds: number;
  readonly label: string;
}

interface PlanTier {
  readonly id: "free" | "big" | "max";
  readonly name: string;
  readonly tagline: string;
  readonly capacityLabel: string;
  readonly monthlyPrice: string;
  readonly yearlyPrice: string;
  readonly yearlyHint: string;
  readonly featured?: boolean;
  readonly badgeLabel?: string;
  readonly features: readonly string[];
  readonly ctaLabel: string;
  readonly ctaHref: string;
}

const LANDING_PLANS: readonly PlanTier[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Untuk kepanitiaan kecil, divisi proyek, atau tim inti baru mulai.",
    capacityLabel: "1–10 anggota",
    monthlyPrice: "Rp0",
    yearlyPrice: "Rp0",
    yearlyHint: "Gratis selamanya untuk tim kecil",
    features: [
      "Ruang kerja Organisasi atau Kepanitiaan Independen",
      "Task and Monitoring & perhitungan Event Health",
      "Cloud Document (tautan Google Drive / Docs / Notion)",
      "Pustaka 8 Template Administrasi Mahasiswa Indonesia",
      "Arsip In-App hanya-baca untuk estafet pengurus",
    ],
    ctaLabel: "Mulai Gratis",
    ctaHref: "/register",
  },
  {
    id: "big",
    name: "Big",
    tagline:
      "Ideal untuk Himpunan Mahasiswa, UKM, dan BEM fakultas dengan multi program kerja.",
    capacityLabel: "11–80 anggota",
    monthlyPrice: "Rp39.000",
    yearlyPrice: "Rp390.000",
    yearlyHint: "Hemat 2 bulan dibanding tagihan bulanan",
    featured: true,
    badgeLabel: "Rekomendasi Ormawa",
    features: [
      "Seluruh fitur paket Free tanpa batas program kerja",
      "Kapasitas hingga 80 anggota aktif & multi-Admin",
      "Isolasi peran panitia eksternal per kegiatan",
      "Kontrol visibilitas Cloud Document per tingkat peran",
      "Prioritas onboarding & pendampingan estafet periode",
    ],
    ctaLabel: "Coba Akses Awal Gratis",
    ctaHref: "/register",
  },
  {
    id: "max",
    name: "Max",
    tagline:
      "Untuk BEM universitas, Senat Mahasiswa, dan rangkaian acara besar lintas fakultas.",
    capacityLabel: "81+ anggota",
    monthlyPrice: "Rp79.000",
    yearlyPrice: "Rp790.000",
    yearlyHint: "Hemat 2 bulan untuk kepengurusan setahun penuh",
    features: [
      "Seluruh fitur paket Big untuk organisasi skala kampus",
      "Kapasitas 81+ anggota lintas departemen & panitia",
      "Multi-workspace terisolasi untuk tiap kepanitiaan besar",
      "Kesiapan ekspor laporan kegiatan & ringkasan periode (tahap lanjut)",
      "Dukungan penuh transisi kepengurusan tahunan",
    ],
    ctaLabel: "Jelajahi Mode Demo",
    ctaHref: "/demo",
  },
];

const DEMO_VIDEO_CHAPTERS: readonly VideoChapter[] = [
  { id: "ch-login", timeLabel: "0:04", seconds: 4, label: "Masuk & Sesi Aman" },
  { id: "ch-dash", timeLabel: "0:12", seconds: 12, label: "Dashboard & Workspace" },
  { id: "ch-keg", timeLabel: "0:21", seconds: 21, label: "Program & Kegiatan" },
  { id: "ch-health", timeLabel: "0:29", seconds: 29, label: "Divisi & Event Health" },
  { id: "ch-member", timeLabel: "0:40", seconds: 40, label: "Anggota & Undangan" },
  { id: "ch-doc", timeLabel: "0:49", seconds: 49, label: "Cloud Document" },
];

function SunburstSeal({
  strong,
  sub,
  variant = "sand",
  className = "",
}: {
  strong: string;
  sub: string;
  variant?: "sand" | "apricot";
  className?: string;
}) {
  const fill = variant === "apricot" ? "#c85116" : "#f4cd73";
  return (
    <div
      className={`lp-seal-badge ${variant} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" className="lp-seal-svg" fill="none">
        <path
          d="M50 2 L57 12 L68 5 L71 17 L83 14 L82 26 L94 27 L89 39 L99 44 L91 54 L99 63 L88 70 L92 81 L80 84 L80 95 L68 93 L63 100 L53 94 L44 100 L38 92 L26 95 L24 83 L12 82 L15 70 L4 64 L11 54 L3 45 L13 38 L8 26 L20 24 L19 13 L31 15 L35 4 L45 11 Z"
          fill={fill}
        />
      </svg>
      <div className="lp-seal-content">
        <span className="lp-seal-strong">{strong}</span>
        <span className="lp-seal-sub">{sub}</span>
      </div>
    </div>
  );
}

export default function LandingView({
  isAuthenticated = false,
}: {
  isAuthenticated?: boolean;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroTasks, setHeroTasks] = useState<readonly HeroSampleTask[]>(
    INITIAL_HERO_TASKS
  );
  const [activeModuleId, setActiveModuleId] = useState<string>(
    LANDING_MODULES[0]!.id
  );
  const [activeRoleId, setActiveRoleId] = useState<string>(
    ROLE_SCENARIOS[0]!.id
  );
  const [openFaqId, setOpenFaqId] = useState<string | null>(
    LANDING_FAQS[0]!.id
  );
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(
    "monthly"
  );
  const [motionReady, setMotionReady] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState<string>(
    DEMO_VIDEO_CHAPTERS[1]!.id
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const headerProgressRef = useRef<HTMLDivElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);
  const heroRafRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Smooth GPU-composited scroll progress hairline on sticky header
  useEffect(() => {
    if (typeof window === "undefined") return;
    let rafId: number | null = null;

    const updateProgress = () => {
      rafId = null;
      const bar = headerProgressRef.current;
      if (!bar) return;
      const maxScroll =
        document.documentElement.scrollHeight - window.innerHeight;
      const ratio =
        maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 0;
      bar.style.setProperty("--scroll-progress", ratio.toFixed(4));
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Progressive scroll-triggered reveal with safe default visibility & reduced-motion support
  useEffect(() => {
    const rootEl = rootRef.current;
    if (!rootEl || typeof window === "undefined") return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reducedMotion || typeof IntersectionObserver === "undefined") {
      return;
    }

    const targets = Array.from(
      rootEl.querySelectorAll<HTMLElement>("[data-reveal]")
    );
    const vh = window.innerHeight;
    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.94) {
        el.dataset.reveal = "visible";
      }
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMotionReady(true);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).dataset.reveal = "visible";
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -36px 0px" }
    );

    for (const el of targets) {
      if (el.dataset.reveal !== "visible") {
        observer.observe(el);
      }
    }

    return () => {
      observer.disconnect();
      if (heroRafRef.current !== null) {
        window.cancelAnimationFrame(heroRafRef.current);
      }
    };
  }, []);

  const handleHeroMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const stage = heroStageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const normX = ((event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
    const normY = ((event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
    const mx = Math.max(-7, Math.min(7, normX * 7));
    const my = Math.max(-7, Math.min(7, normY * 7));

    if (heroRafRef.current !== null) {
      window.cancelAnimationFrame(heroRafRef.current);
    }
    heroRafRef.current = window.requestAnimationFrame(() => {
      stage.style.setProperty("--mx", `${mx.toFixed(1)}px`);
      stage.style.setProperty("--my", `${my.toFixed(1)}px`);
    });
  };

  const handleHeroMouseLeave = () => {
    const stage = heroStageRef.current;
    if (!stage) return;
    if (heroRafRef.current !== null) {
      window.cancelAnimationFrame(heroRafRef.current);
    }
    stage.style.setProperty("--mx", "0px");
    stage.style.setProperty("--my", "0px");
  };

  const handlePlanMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const card = event.currentTarget.querySelector<HTMLElement>(".lp-plan-card");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    const y = ((event.clientY - rect.top) / Math.max(rect.height, 1)) * 100;
    card.style.setProperty("--px", `${Math.max(0, Math.min(100, x)).toFixed(1)}%`);
    card.style.setProperty("--py", `${Math.max(0, Math.min(100, y)).toFixed(1)}%`);
  };

  const handlePlanMouseLeave = (event: MouseEvent<HTMLDivElement>) => {
    const card = event.currentTarget.querySelector<HTMLElement>(".lp-plan-card");
    if (!card) return;
    card.style.setProperty("--px", "50%");
    card.style.setProperty("--py", "0%");
  };

  const handlePlayDemoVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    void video.play().catch(() => undefined);
  };

  const handleSeekChapter = (chapter: VideoChapter) => {
    const video = videoRef.current;
    setActiveChapterId(chapter.id);
    if (!video) return;
    video.currentTime = chapter.seconds;
    void video.play().catch(() => undefined);
  };

  const handleVideoTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const t = video.currentTime;
    let current = DEMO_VIDEO_CHAPTERS[0]!;
    for (const ch of DEMO_VIDEO_CHAPTERS) {
      if (t >= ch.seconds) {
        current = ch;
      }
    }
    setActiveChapterId((prev) => (prev === current.id ? prev : current.id));
  };

  const activeChapter =
    DEMO_VIDEO_CHAPTERS.find((c) => c.id === activeChapterId) ??
    DEMO_VIDEO_CHAPTERS[0]!;

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const heroHealth = useMemo(() => {
    const total = heroTasks.length;
    const completed = heroTasks.filter((t) => t.done).length;
    const overdue = heroTasks.filter((t) => !t.done && t.overdueWhenOpen).length;
    const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
    return {
      total,
      completed,
      overdue,
      percentage,
      needsAttention: overdue > 0,
    };
  }, [heroTasks]);

  const activeModule =
    LANDING_MODULES.find((item) => item.id === activeModuleId) ??
    LANDING_MODULES[0]!;

  const activeRole =
    ROLE_SCENARIOS.find((item) => item.id === activeRoleId) ??
    ROLE_SCENARIOS[0]!;

  const isHeroModified = useMemo(
    () =>
      heroTasks.some(
        (task, idx) => task.done !== INITIAL_HERO_TASKS[idx]?.done
      ),
    [heroTasks]
  );

  const toggleHeroTask = (taskId: string) => {
    setHeroTasks((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, done: !task.done } : task
      )
    );
  };

  const resetHeroTasks = () => {
    setHeroTasks(INITIAL_HERO_TASKS);
  };

  return (
    <div
      ref={rootRef}
      className={`lp-root ${motionReady ? "lp-motion-ready" : ""}`}
    >
      {/* ---------- Editorial Top Header ---------- */}
      <header className="lp-header">
        <div className="lp-container lp-header-inner">
          <nav className="lp-nav-links" aria-label="Navigasi landing page">
            <a href="#demo-video" className="lp-nav-link">
              Video Demo
            </a>
            <a href="#fitur" className="lp-nav-link">
              Fitur
            </a>
            <a href="#modul" className="lp-nav-link">
              Modul
            </a>
            <a href="#peran" className="lp-nav-link">
              Peran
            </a>
            <a href="#paket" className="lp-nav-link">
              Paket
            </a>
          </nav>

          <Link
            href={isAuthenticated ? "/" : "/landing"}
            className="lp-brand"
            aria-label="Beranda OrganisasiKu"
          >
            <span className="lp-brand-top">
              <span className="lp-brand-emblem" aria-hidden="true">
                <BrandMarkIcon size={30} />
              </span>
              <span className="lp-brand-wordmark">OrganisasiKu</span>
            </span>
            <span className="lp-brand-sub">Ruang Kerja Organisasi</span>
          </Link>

          <div className="lp-header-actions">
            <div className="lp-header-desktop-cta">
              {isAuthenticated ? (
                <>
                  <Link href="/demo" className="lp-btn-text">
                    Mode Demo
                  </Link>
                  <Link href="/" className="lp-btn-sand compact">
                    <span>Buka Dashboard</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/login" className="lp-btn-text">
                    Masuk
                  </Link>
                  <Link href="/demo" className="lp-btn-sand compact">
                    <span>Coba Demo</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </>
              )}
            </div>

            <button
              type="button"
              className="lp-mobile-toggle"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Tutup menu" : "Buka menu navigasi"}
            >
              {mobileMenuOpen ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
            </button>
          </div>
        </div>
        <div
          ref={headerProgressRef}
          className="lp-scroll-progress"
          aria-hidden="true"
        />

        {mobileMenuOpen ? (
          <nav className="lp-mobile-drawer" aria-label="Menu navigasi seluler">
            <a
              href="#demo-video"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              Video Tur Fitur
            </a>
            <a
              href="#fitur"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              Fitur Utama
            </a>
            <a
              href="#modul"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              Modul Operasional
            </a>
            <a
              href="#peran"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              Skenario Peran
            </a>
            <a
              href="#paket"
              className="lp-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              Rancangan Paket
            </a>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 6 }}>
              <Link
                href="/demo"
                className="lp-btn-sand compact"
                onClick={() => setMobileMenuOpen(false)}
              >
                <span>Coba Mode Demo Tanpa Login</span>
                <ArrowRightIcon size={14} />
              </Link>
              {isAuthenticated ? (
                <Link
                  href="/"
                  className="lp-btn-outline"
                  style={{ minHeight: 44 }}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Buka Dashboard
                </Link>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <Link
                    href="/login"
                    className="lp-btn-outline"
                    style={{ minHeight: 44 }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Masuk
                  </Link>
                  <Link
                    href="/register"
                    className="lp-btn-outline"
                    style={{ minHeight: 44 }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Daftar
                  </Link>
                </div>
              )}
            </div>
          </nav>
        ) : null}
      </header>

      <main>
        {/* ---------- Section 1: First-Viewport Editorial Hero ---------- */}
        <section className="lp-hero" aria-labelledby="lp-hero-heading">
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <h1 id="lp-hero-heading" className="lp-hero-title">
                <span className="lp-draft-frame">
                  <span className="lp-draft-handle tl" aria-hidden="true" />
                  <span className="lp-draft-handle tr" aria-hidden="true" />
                  <span className="lp-draft-handle bl" aria-hidden="true" />
                  <span className="lp-draft-handle br" aria-hidden="true" />
                  Kelola
                </span>
                <br />
                Program Kerja
                <br />
                &amp; Panitia
                <br />
                Lebih Rapi
              </h1>

              <p className="lp-hero-desc">
                Satu ruang kerja operasional untuk BEM, Himpunan, UKM, dan
                panitia independen—menyatukan divisi kustom, tenggat tugas,{" "}
                <strong>Event Health</strong>, serta tautan{" "}
                <strong>Cloud Document</strong> Google Drive dalam satu tempat.
              </p>

              <div className="lp-hero-cta-row">
                <Link href="/demo" className="lp-btn-sand">
                  <span>Coba Mode Demo Tanpa Login</span>
                  <ArrowRightIcon size={15} />
                </Link>
                {isAuthenticated ? (
                  <Link href="/" className="lp-btn-outline">
                    Buka Dashboard Anda
                  </Link>
                ) : (
                  <Link href="/register" className="lp-btn-outline">
                    Daftar Akun Baru
                  </Link>
                )}
              </div>

              <p className="lp-hero-reassurance">
                <span>
                  <CheckIcon size={14} style={{ color: "var(--lp-forest)" }} />
                  Langsung jelajahi di browser
                </span>
                <span>
                  <CheckIcon size={14} style={{ color: "var(--lp-forest)" }} />
                  Tetap kompatibel dengan Google Drive
                </span>
              </p>
            </div>

            {/* Right Organic Forest Stage with Live Interactive Workspace Preview */}
            <div
              ref={heroStageRef}
              className="lp-hero-stage"
              onMouseMove={handleHeroMouseMove}
              onMouseLeave={handleHeroMouseLeave}
            >
              <svg
                className="lp-hero-contour"
                viewBox="0 0 600 480"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M78 395 C 24 315, 58 175, 182 115 C 310 54, 495 32, 558 148 C 608 242, 565 398, 435 442 C 295 488, 138 484, 78 395 Z"
                  stroke="rgba(33, 69, 40, 0.14)"
                  strokeWidth="1.25"
                />
              </svg>

              <div className="lp-hero-blob" aria-hidden="true" />

              <div className="lp-speech-callout">
                <span className="lp-speech-avatar" aria-hidden="true">
                  NK
                </span>
                <span className="lp-speech-text">
                  &ldquo;Progres divisi &amp; tautan LPJ tak lagi tenggelam di
                  grup chat.&rdquo;
                </span>
              </div>

              <SunburstSeal
                strong="Gratis"
                sub="Tanpa Login"
                variant="sand"
                className="ambient-float"
              />

              <div
                className="lp-preview-card"
                aria-label="Pratinjau interaktif Event Health dan Task Monitoring"
              >
                <div className="lp-preview-topbar">
                  <div className="lp-preview-ws">
                    <span className="lp-preview-ws-name">
                      INFEST 2026 · HMIF UNDIP
                    </span>
                    <span className="lp-preview-ws-meta">
                      Simulasi langsung · klik tugas di bawah untuk uji Event Health
                    </span>
                  </div>
                  <span className="lp-preview-pill">Pratinjau Interaktif</span>
                </div>

                <div className="lp-preview-body">
                  <div
                    className={`lp-health-box ${
                      heroHealth.percentage === 100 ? "complete" : ""
                    }`}
                  >
                    <div className="lp-health-head">
                      <span className="lp-health-title">
                        Event Health (Deterministik)
                      </span>
                      <span
                        key={heroHealth.needsAttention ? "warn" : "ok"}
                        className={`badge lp-health-badge-animated ${
                          heroHealth.needsAttention ? "badge-warn" : "badge-ok"
                        }`}
                      >
                        {heroHealth.needsAttention
                          ? `Perlu Perhatian · ${heroHealth.overdue} terlambat`
                          : heroHealth.percentage === 100
                            ? "100% Tuntas · Siap Hari-H"
                            : "Sesuai Jadwal"}
                      </span>
                    </div>
                    <div
                      className="lp-health-track"
                      role="progressbar"
                      aria-valuenow={heroHealth.percentage}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Persentase penyelesaian tugas simulasi"
                    >
                      <div
                        className="lp-health-fill"
                        style={{ width: `${heroHealth.percentage}%` }}
                      />
                    </div>
                    <div className="lp-health-foot tabular-nums">
                      <span>
                        <strong>{heroHealth.percentage}%</strong> selesai (
                        {heroHealth.completed}/{heroHealth.total} tugas aktif)
                      </span>
                      {isHeroModified ? (
                        <button
                          type="button"
                          className="lp-preview-reset-btn"
                          onClick={resetHeroTasks}
                        >
                          <RefreshIcon size={12} />
                          <span>Ulangi Simulasi</span>
                        </button>
                      ) : (
                        <span>
                          {heroHealth.needsAttention
                            ? "Centang tugas terlambat →"
                            : "Siap menuju hari-H"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="lp-preview-task-list">
                    {heroTasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        className={`lp-preview-task-btn ${task.done ? "is-done" : ""}`}
                        aria-pressed={task.done}
                        onClick={() => toggleHeroTask(task.id)}
                      >
                        <span className="lp-preview-task-left">
                          <span
                            className={`lp-check-circle ${task.done ? "done" : ""}`}
                            aria-hidden="true"
                          >
                            {task.done ? <CheckIcon size={12} /> : null}
                          </span>
                          <span className="lp-preview-task-title-wrap">
                            <span
                              className={`lp-preview-task-title ${
                                task.done ? "done" : ""
                              }`}
                            >
                              {task.title}
                            </span>
                            <span className="lp-preview-task-meta">
                              Divisi {task.division} · {task.assignee}
                            </span>
                          </span>
                        </span>
                        <span
                          key={`${task.id}-${task.done ? "done" : "open"}`}
                          className={`badge lp-health-badge-animated ${
                            task.done
                              ? "badge-ok"
                              : task.overdueWhenOpen
                                ? "badge-warn"
                                : "badge-archive"
                          }`}
                        >
                          {task.done ? "Selesai" : task.dueLabel}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="lp-preview-doc-strip">
                    <div className="lp-preview-doc-pills">
                      <span className="lp-mini-tag">Proposal · Drive</span>
                      <span className="lp-mini-tag">Notulen Pleno</span>
                      <span className="lp-mini-tag">LPJ · Admin Only</span>
                    </div>
                    <Link
                      href="/demo"
                      style={{
                        color: "var(--lp-forest)",
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <span>Buka Penuh</span>
                      <ExternalLinkIcon size={12} />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Section 1b: Interactive Feature Demo Video Showcase ---------- */}
        <section
          id="demo-video"
          className="lp-video-section"
          aria-labelledby="lp-video-heading"
        >
          <div className="lp-container">
            <div className="lp-video-head" data-reveal="">
              <h2
                id="lp-video-heading"
                className="lp-section-heading"
                style={{ marginBottom: 0 }}
              >
                Lihat Tur Fitur OrganisasiKu dalam 90 Detik
              </h2>
              <p className="lp-modules-intro">
                Simak alur lengkap dari login, perpindahan multi-workspace,
                pemantauan Event Health, undangan anggota, hingga Cloud Document
                &amp; template administrasi.
              </p>
            </div>

            <div className="lp-video-stage" data-reveal="">
              <div className="lp-video-chrome">
                <div className="lp-video-chrome-left">
                  <span className="lp-video-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="lp-video-chrome-title">
                    OrganisasiKu · Demo Alur Fitur Lengkap (01:34)
                  </span>
                </div>
                <span className="lp-preview-pill tabular-nums">
                  {activeChapter.timeLabel} · {activeChapter.label}
                </span>
              </div>

              <div className="lp-video-viewport">
                <video
                  ref={videoRef}
                  className="lp-video-el"
                  src="/demo/organisasiku-feature-demo.mp4"
                  poster="/demo/organisasiku-demo-poster.png"
                  controls
                  playsInline
                  preload="metadata"
                  suppressHydrationWarning
                  aria-label="Video demonstrasi fitur lengkap aplikasi OrganisasiKu"
                  onPlay={() => setIsVideoPlaying(true)}
                  onPause={() => setIsVideoPlaying(false)}
                  onEnded={() => setIsVideoPlaying(false)}
                  onTimeUpdate={handleVideoTimeUpdate}
                />

                {!isVideoPlaying ? (
                  <button
                    type="button"
                    className="lp-video-play-overlay"
                    onClick={handlePlayDemoVideo}
                    aria-label="Putar video demo fitur OrganisasiKu"
                  >
                    <span className="lp-video-play-circle" aria-hidden="true">
                      <svg
                        width="28"
                        height="28"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M7.5 5.25L18.75 12L7.5 18.75V5.25Z" />
                      </svg>
                    </span>
                    <span className="lp-video-play-label">
                      Putar Video Demo Fitur (1 menit 34 detik)
                    </span>
                  </button>
                ) : null}
              </div>

              <div
                className="lp-video-chapters"
                role="group"
                aria-label="Lompat ke bagian video demo"
              >
                {DEMO_VIDEO_CHAPTERS.map((chapter) => {
                  const isCurrent = chapter.id === activeChapterId;
                  return (
                    <button
                      key={chapter.id}
                      type="button"
                      className={`lp-video-chapter-btn ${
                        isCurrent ? "active" : ""
                      }`}
                      onClick={() => handleSeekChapter(chapter)}
                    >
                      <span className="lp-video-chapter-time tabular-nums">
                        {chapter.timeLabel}
                      </span>
                      <span>{chapter.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lp-video-foot" data-reveal="">
              <span>
                Video tur menampilkan seluruh modul MVP aktif beserta cuplikan
                peta jalan pengembangan lanjutan.
              </span>
              <Link href="/demo" className="lp-btn-text">
                <span>Coba Sendiri di Mode Demo Interaktif</span>
                <ArrowRightIcon size={14} />
              </Link>
            </div>
          </div>
        </section>

        {/* ---------- Section 2: Staggered Deep-Forest Featured Showcase ---------- */}
        <section
          id="fitur"
          className="lp-featured-section"
          aria-labelledby="lp-featured-heading"
        >
          <div className="lp-container">
            <h2
              id="lp-featured-heading"
              className="lp-section-heading"
              data-reveal=""
            >
              Dirancang Khusus untuk Ritme Organisasi Mahasiswa
            </h2>

            <div className="lp-featured-stack">
              {/* Forest Band 1 */}
              <article className="lp-forest-band stagger-left" data-reveal="">
                <div className="lp-band-copy">
                  <h3 className="lp-band-title">
                    Event Health &amp; Task Monitoring Tanpa Tebak-Tebakan
                  </h3>
                  <p className="lp-band-desc">
                    Hentikan kebiasaan baru sadar ada divisi yang macet saat
                    mendekati hari-H. Setiap tugas dihitung deterministik dari
                    total tugas non-dibatalkan dan langsung memicu indikator{" "}
                    <strong>Perlu Perhatian</strong> bila ada tenggat terlewat.
                  </p>
                  <ul className="lp-band-points">
                    <li>
                      <CheckIcon size={15} className="lp-band-point-icon" />
                      <span>
                        Divisi kustom per acara dengan PIC dan tanggal tenggat
                        eksplisit.
                      </span>
                    </li>
                    <li>
                      <CheckIcon size={15} className="lp-band-point-icon" />
                      <span>
                        Tenggat tugas lintas kegiatan teragregasi otomatis di
                        Dashboard.
                      </span>
                    </li>
                  </ul>
                  <Link href="/demo/kegiatan" className="lp-btn-sand compact">
                    <span>Uji Event Health di Demo</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </div>

                <div className="lp-band-visual">
                  <SunburstSeal
                    strong="Real-Time"
                    sub="Deterministik"
                    variant="apricot"
                    className="lp-band-seal"
                  />
                  <div className="lp-band-frame">
                    <div className="lp-band-inner-card">
                      <div className="lp-division-meta">
                        <span>Ringkasan Divisi · INFEST 2026</span>
                        <span className="badge badge-warn">1 Perlu Perhatian</span>
                      </div>
                      <div className="lp-division-row">
                        <div className="lp-division-meta tabular-nums">
                          <span>Divisi Acara</span>
                          <span>80% (4/5)</span>
                        </div>
                        <div className="lp-health-track">
                          <div
                            className="lp-health-fill lp-division-fill delay-1"
                            style={{ width: "80%" }}
                          />
                        </div>
                      </div>
                      <div className="lp-division-row">
                        <div className="lp-division-meta tabular-nums">
                          <span>Divisi Humas &amp; Sponsorship</span>
                          <span>50% (2/4)</span>
                        </div>
                        <div className="lp-health-track">
                          <div
                            className="lp-health-fill lp-division-fill delay-2"
                            style={{ width: "50%", backgroundColor: "#c85116" }}
                          />
                        </div>
                      </div>
                      <div className="lp-division-row">
                        <div className="lp-division-meta tabular-nums">
                          <span>Divisi Perlengkapan</span>
                          <span>100% (3/3)</span>
                        </div>
                        <div className="lp-health-track">
                          <div
                            className="lp-health-fill lp-division-fill delay-3"
                            style={{ width: "100%" }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </article>

              {/* Forest Band 2 (Staggered Opposite Side) */}
              <article className="lp-forest-band stagger-right" data-reveal="">
                <div className="lp-band-visual">
                  <SunburstSeal
                    strong="Terisolasi"
                    sub="Per Peran"
                    variant="apricot"
                    className="lp-band-seal left"
                  />
                  <div className="lp-band-frame">
                    <div className="lp-band-inner-card">
                      <div className="lp-division-meta">
                        <span>Cloud Document · Tautan Google Drive</span>
                        <span className="badge badge-ok">4 Kategori</span>
                      </div>
                      <div className="lp-doc-item-card">
                        <div>
                          <span className="lp-doc-item-title">
                            Proposal Kegiatan &amp; RAB Final
                          </span>
                          <span className="lp-doc-item-sub">
                            Proposal · Google Docs · Internal Organisasi
                          </span>
                        </div>
                        <span className="badge badge-archive">Internal</span>
                      </div>
                      <div className="lp-doc-item-card">
                        <div>
                          <span className="lp-doc-item-title">
                            Notulen Rapat Pleno Panitia #3
                          </span>
                          <span className="lp-doc-item-sub">
                            Notulen · Notion · Seluruh Panitia
                          </span>
                        </div>
                        <span className="badge badge-ok">Publik Panitia</span>
                      </div>
                      <div className="lp-doc-item-card">
                        <div>
                          <span className="lp-doc-item-title">
                            Rekap Nota &amp; Realisasi Anggaran LPJ
                          </span>
                          <span className="lp-doc-item-sub">
                            LPJ · Google Drive · Tersembunyi dari non-admin
                          </span>
                        </div>
                        <span className="badge badge-warn">Khusus Admin</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lp-band-copy">
                  <h3 className="lp-band-title">
                    Cloud Document Tanpa Memaksa Pindah dari Google Drive
                  </h3>
                  <p className="lp-band-desc">
                    Tim tetap menulis Proposal di Docs dan menyimpan nota di
                    Drive—OrganisasiKu menyatukan seluruh tautannya berdasarkan
                    kegiatan, kategori, dan kontrol visibilitas peran yang
                    ditegakkan langsung di server.
                  </p>
                  <ul className="lp-band-points">
                    <li>
                      <CheckIcon size={15} className="lp-band-point-icon" />
                      <span>
                        Kategori Proposal, Surat, Notulen, dan LPJ siap dicari
                        dalam hitungan detik.
                      </span>
                    </li>
                    <li>
                      <CheckIcon size={15} className="lp-band-point-icon" />
                      <span>
                        Dokumen khusus pengurus inti otomatis tidak terlihat oleh
                        anggota internal maupun panitia eksternal.
                      </span>
                    </li>
                  </ul>
                  <Link href="/demo/dokumen" className="lp-btn-sand compact">
                    <span>Jelajahi Cloud Document</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* ---------- Section 3: Interactive Module Explorer ---------- */}
        <section
          id="modul"
          className="lp-modules-section"
          aria-labelledby="lp-modules-heading"
        >
          <div className="lp-container">
            <div className="lp-modules-head" data-reveal="">
              <h2
                id="lp-modules-heading"
                className="lp-section-heading"
                style={{ marginBottom: 0 }}
              >
                Modul Operasional Siap Pakai
              </h2>
              <p className="lp-modules-intro">
                Pilih modul di samping untuk melihat bagaimana setiap bagian
                saling terhubung dari perencanaan awal hingga arsip akhir periode.
              </p>
            </div>

            <div className="lp-modules-layout" data-reveal="">
              <div
                className="lp-category-rail"
                role="tablist"
                aria-label="Pilih modul OrganisasiKu"
              >
                {LANDING_MODULES.map((mod) => {
                  const isActive = mod.id === activeModule.id;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`lp-cat-btn ${isActive ? "active" : ""}`}
                      onClick={() => setActiveModuleId(mod.id)}
                    >
                      <span>{mod.label}</span>
                      {isActive ? <ArrowRightIcon size={14} /> : null}
                    </button>
                  );
                })}

                <div className="lp-rail-cta">
                  <Link
                    href="/demo"
                    className="lp-btn-sand compact"
                    style={{ width: "100%" }}
                  >
                    <span>Buka Semua di Demo</span>
                  </Link>
                </div>
              </div>

              <div
                key={activeModule.id}
                className="lp-module-spotlight"
                role="tabpanel"
              >
                <div>
                  <h3 className="lp-module-title">{activeModule.title}</h3>
                  <p className="lp-module-desc">{activeModule.description}</p>
                  <ul className="lp-module-bullets">
                    {activeModule.bullets.map((bullet) => (
                      <li key={bullet}>
                        <CheckIcon
                          size={15}
                          style={{
                            color: "var(--lp-forest)",
                            flexShrink: 0,
                            marginTop: 2,
                          }}
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href={activeModule.demoHref} className="lp-btn-sand compact">
                    <span>{activeModule.demoLabel}</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </div>

                <div className="lp-module-visual">
                  <span
                    style={{
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      color: "var(--lp-forest)",
                    }}
                  >
                    {activeModule.previewTitle}
                  </span>
                  {activeModule.previewRows.map((row) => (
                    <div key={row.left} className="lp-module-stat-row">
                      <span style={{ fontWeight: 600 }}>{row.left}</span>
                      <span
                        className={`badge ${
                          row.tone === "warn"
                            ? "badge-warn"
                            : row.tone === "archive"
                              ? "badge-archive"
                              : "badge-ok"
                        }`}
                      >
                        {row.right}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Section 4: Split Forest Collage Band ---------- */}
        <section className="lp-collage-section" aria-labelledby="lp-collage-heading">
          <div className="lp-container">
            <div className="lp-collage-box" data-reveal="">
              <div className="lp-mosaic-grid">
                <div className="lp-mosaic-tile" data-reveal="">
                  <div className="lp-mosaic-tile-inner">
                    <CalendarIcon size={20} style={{ color: "var(--lp-forest)" }} />
                    <div>
                      <h3 className="lp-mosaic-tile-title">Mode Organisasi</h3>
                      <p className="lp-mosaic-tile-desc">
                        Kelola puluhan program kerja BEM, Himpunan, &amp; UKM dalam
                        satu ruang kerja berkelanjutan.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="lp-mosaic-tile tinted" data-reveal="" data-stagger="1">
                  <div className="lp-mosaic-tile-inner">
                    <UsersIcon size={20} style={{ color: "var(--lp-sand)" }} />
                    <div>
                      <h3 className="lp-mosaic-tile-title">Panitia Independen</h3>
                      <p className="lp-mosaic-tile-desc">
                        Ruang kerja mandiri untuk acara lintas fakultas tanpa
                        organisasi induk.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="lp-mosaic-tile tinted" data-reveal="" data-stagger="2">
                  <div className="lp-mosaic-tile-inner">
                    <FileTextIcon size={20} style={{ color: "var(--lp-sand)" }} />
                    <div>
                      <h3 className="lp-mosaic-tile-title">8 Template Indonesia</h3>
                      <p className="lp-mosaic-tile-desc">
                        Kerangka Proposal, Surat Sarpras, Notulen Pleno, &amp; LPJ
                        siap salin ke Google Docs.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="lp-mosaic-tile" data-reveal="" data-stagger="3">
                  <div className="lp-mosaic-tile-inner">
                    <FolderIcon size={20} style={{ color: "var(--lp-forest)" }} />
                    <div>
                      <h3 className="lp-mosaic-tile-title">Arsip Estafet Pengurus</h3>
                      <p className="lp-mosaic-tile-desc">
                        Seluruh catatan kegiatan &amp; tautan LPJ tetap utuh dalam
                        mode baca-saja lintas periode.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lp-band-copy">
                <h2 id="lp-collage-heading" className="lp-band-title">
                  Satu Ruang Kerja, Estafet Kepengurusan Tanpa Kehilangan Arsip
                </h2>
                <p className="lp-band-desc">
                  Setiap pergantian periode tidak lagi dimulai dari nol. Seluruh
                  struktur divisi, rekap capaian, dan tautan administrasi tersimpan
                  rapi dalam arsip organisasi yang dapat dipelajari pengurus baru.
                </p>
                <div className="lp-hero-cta-row">
                  <Link href="/demo" className="lp-btn-sand">
                    <span>Coba Mode Demo</span>
                    <ArrowRightIcon size={15} />
                  </Link>
                  <Link
                    href={isAuthenticated ? "/" : "/register"}
                    className="lp-btn-outline on-forest"
                  >
                    {isAuthenticated ? "Kembali ke Dashboard" : "Buat Workspace Gratis"}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Section 5: Role-Based Scenarios (Replacing Reviews) ---------- */}
        <section
          id="peran"
          className="lp-roles-section"
          aria-labelledby="lp-roles-heading"
        >
          <div className="lp-container lp-roles-grid" data-reveal="">
            <div className="lp-roles-left">
              <span className="lp-quote-ornament" aria-hidden="true">
                &ldquo;
              </span>
              <h2
                id="lp-roles-heading"
                className="lp-section-heading"
                style={{ marginBottom: 4 }}
              >
                Manfaat Nyata untuk Setiap Peran di Kepanitiaan
              </h2>
              <p className="lp-modules-intro">
                Hak akses ditetapkan lewat undangan terotorisasi—bukan pilihan
                bebas saat mendaftar—agar batas kerja tiap peran tetap aman dan
                jelas.
              </p>
            </div>

            <div className="lp-roles-right">
              <div
                className="lp-role-tabs"
                role="tablist"
                aria-label="Pilih skenario peran pengguna"
              >
                {ROLE_SCENARIOS.map((item) => {
                  const selected = item.id === activeRole.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className={`lp-role-tab ${selected ? "active" : ""}`}
                      onClick={() => setActiveRoleId(item.id)}
                    >
                      {item.shortLabel}
                    </button>
                  );
                })}
              </div>

              <article
                key={activeRole.id}
                className="lp-role-card"
                role="tabpanel"
              >
                <div className="lp-role-header">
                  <h3 className="lp-role-name">{activeRole.roleTitle}</h3>
                  <span className="lp-role-scope">{activeRole.scopeLabel}</span>
                </div>
                <p className="lp-role-story">{activeRole.story}</p>
                <p className="lp-role-guard">
                  <LockIcon
                    size={15}
                    style={{ color: "var(--lp-forest)", flexShrink: 0 }}
                  />
                  <span>{activeRole.boundaryNote}</span>
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* ---------- Section 5b: Rancangan 3 Paket Kapasitas ---------- */}
        <section
          id="paket"
          className="lp-plans-section"
          aria-labelledby="lp-plans-heading"
        >
          <div className="lp-container">
            <div className="lp-plans-header" data-reveal="">
              <div>
                <h2
                  id="lp-plans-heading"
                  className="lp-section-heading"
                  style={{ marginBottom: 10 }}
                >
                  Rancangan Paket Sesuai Skala Organisasi
                </h2>
                <p className="lp-modules-intro">
                  Bandingkan tiga kapasitas ruang kerja untuk tim kecil hingga
                  organisasi kampus berskala besar. Saat ini seluruh fitur MVP
                  dapat dipakai gratis tanpa kartu kredit selama tahap uji coba.
                </p>
              </div>

              <div className="lp-billing-toggle-wrap">
                <div
                  className="lp-billing-toggle"
                  role="group"
                  aria-label="Pilih periode simulasi biaya paket"
                >
                  <button
                    type="button"
                    aria-pressed={billingCycle === "monthly"}
                    className={`lp-billing-btn ${
                      billingCycle === "monthly" ? "active" : ""
                    }`}
                    onClick={() => setBillingCycle("monthly")}
                  >
                    Bulanan
                  </button>
                  <button
                    type="button"
                    aria-pressed={billingCycle === "yearly"}
                    className={`lp-billing-btn ${
                      billingCycle === "yearly" ? "active" : ""
                    }`}
                    onClick={() => setBillingCycle("yearly")}
                  >
                    <span>Tahunan</span>
                    <span className="lp-billing-save">Hemat 2 bln</span>
                  </button>
                </div>
                <span className="lp-plans-pilot-note">
                  Pratinjau skema paket · Akses pilot saat ini Rp0
                </span>
              </div>
            </div>

            <div className="lp-plans-grid" data-reveal="">
              {LANDING_PLANS.map((plan) => {
                const displayPrice =
                  billingCycle === "monthly"
                    ? plan.monthlyPrice
                    : plan.yearlyPrice;
                const priceUnit =
                  plan.id === "free"
                    ? "/ selamanya"
                    : billingCycle === "monthly"
                      ? "/ bulan"
                      : "/ tahun";

                return (
                  <div
                    key={plan.id}
                    className="lp-plan-slot"
                    onMouseMove={handlePlanMouseMove}
                    onMouseLeave={handlePlanMouseLeave}
                  >
                    <article
                      className={`lp-plan-card ${
                        plan.featured ? "featured" : ""
                      }`}
                    >
                      <span className="lp-plan-sheen" aria-hidden="true" />
                      <span className="lp-plan-corner tl" aria-hidden="true" />
                      <span className="lp-plan-corner tr" aria-hidden="true" />
                      <span className="lp-plan-corner bl" aria-hidden="true" />
                      <span className="lp-plan-corner br" aria-hidden="true" />

                      <div className="lp-plan-top">
                        <div className="lp-plan-name-row">
                          <h3 className="lp-plan-name">{plan.name}</h3>
                          {plan.badgeLabel ? (
                            <span className="lp-plan-featured-badge">
                              {plan.badgeLabel}
                            </span>
                          ) : (
                            <span className="lp-plan-cap-pill">
                              {plan.capacityLabel}
                            </span>
                          )}
                        </div>
                        {plan.badgeLabel ? (
                          <span className="lp-plan-cap-pill on-forest">
                            {plan.capacityLabel}
                          </span>
                        ) : null}
                        <p className="lp-plan-tagline">{plan.tagline}</p>
                      </div>

                      <div className="lp-plan-price-block">
                        <div className="lp-plan-price-row">
                          <span
                            key={`${plan.id}-${billingCycle}`}
                            className="lp-plan-price tabular-nums"
                          >
                            {displayPrice}
                          </span>
                          <span className="lp-plan-unit">{priceUnit}</span>
                        </div>
                        <span className="lp-plan-price-hint">
                          {plan.yearlyHint}
                        </span>
                      </div>

                      <ul className="lp-plan-features">
                        {plan.features.map((feat) => (
                          <li key={feat} className="lp-plan-feature-item">
                            <span className="lp-plan-check" aria-hidden="true">
                              <CheckIcon size={12} />
                            </span>
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="lp-plan-footer">
                        <Link
                          href={
                            isAuthenticated && plan.ctaHref === "/register"
                              ? "/"
                              : plan.ctaHref
                          }
                          className={
                            plan.featured
                              ? "lp-btn-sand lp-plan-cta"
                              : "lp-btn-outline lp-plan-cta"
                          }
                        >
                          <span>
                            {isAuthenticated && plan.ctaHref === "/register"
                              ? "Buka Dashboard"
                              : plan.ctaLabel}
                          </span>
                          <ArrowRightIcon size={14} />
                        </Link>
                      </div>
                    </article>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ---------- Section 5c: Concise First-Timer FAQ ---------- */}
        <section
          id="faq"
          className="lp-faq-section"
          aria-labelledby="lp-faq-heading"
        >
          <div className="lp-container lp-faq-grid" data-reveal="">
            <div>
              <h2
                id="lp-faq-heading"
                className="lp-section-heading"
                style={{ marginBottom: 10 }}
              >
                Pertanyaan Umum Pengurus
              </h2>
              <p className="lp-modules-intro">
                Ringkasan singkat mengenai cara kerja Mode Demo, integrasi tautan
                Google Drive, dan keamanan arsip organisasi.
              </p>
            </div>

            <div className="lp-faq-list">
              {LANDING_FAQS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="lp-faq-item">
                    <button
                      type="button"
                      className="lp-faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={`panel-${item.id}`}
                      onClick={() =>
                        setOpenFaqId((prev) =>
                          prev === item.id ? null : item.id
                        )
                      }
                    >
                      <span>{item.question}</span>
                      <ChevronDownIcon
                        size={17}
                        className={`lp-faq-chevron ${isOpen ? "open" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                    <div
                      id={`panel-${item.id}`}
                      className={`lp-faq-panel ${isOpen ? "open" : ""}`}
                      aria-hidden={!isOpen}
                    >
                      <div className="lp-faq-panel-inner">
                        <p className="lp-faq-answer">{item.answer}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* ---------- Section 6: Editorial Close & Footer ---------- */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-card">
            <div>
              <h2 className="lp-footer-cta-title">
                Siap Merapikan Program Kerja Periode Ini?
              </h2>
              <p className="lp-footer-cta-copy">
                Coba langsung simulasi ruang kerja HMIF &amp; Panitia Independen
                tanpa login, atau buat ruang kerja asli untuk organisasi Anda.
              </p>
              <div className="lp-hero-cta-row">
                <Link href="/demo" className="lp-btn-sand compact">
                  <span>Coba Demo Tanpa Login</span>
                  <ArrowRightIcon size={14} />
                </Link>
                <Link
                  href={isAuthenticated ? "/" : "/login"}
                  className="lp-btn-outline"
                  style={{ minHeight: 44, padding: "0 18px", fontSize: "0.8rem" }}
                >
                  {isAuthenticated ? "Buka Dashboard" : "Masuk Akun"}
                </Link>
              </div>
            </div>

            <div>
              <h3 className="lp-footer-col-title">Eksplorasi Demo</h3>
              <ul className="lp-footer-links">
                <li>
                  <Link href="/demo">Dashboard Demo</Link>
                </li>
                <li>
                  <Link href="/demo/kegiatan">Program &amp; Kegiatan</Link>
                </li>
                <li>
                  <Link href="/demo/dokumen">Cloud Document</Link>
                </li>
                <li>
                  <Link href="/demo/template">Template Administrasi</Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="lp-footer-col-title">Akses Akun</h3>
              <ul className="lp-footer-links">
                <li>
                  <Link href="/login">Masuk ke Ruang Kerja</Link>
                </li>
                <li>
                  <Link href="/register">Daftar Akun Baru</Link>
                </li>
                <li>
                  <Link href="/demo/pengaturan">Simulasi Pengaturan</Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="lp-footer-col-title">Ruang Lingkup</h3>
              <ul className="lp-footer-links">
                <li>
                  <a href="#fitur">Event Health &amp; Tugas</a>
                </li>
                <li>
                  <a href="#modul">Arsip Lintas Periode</a>
                </li>
                <li>
                  <a href="#peran">Kontrol Akses Peran</a>
                </li>
                <li>
                  <a href="#paket">Rancangan Paket</a>
                </li>
              </ul>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <span>
              <strong>OrganisasiKu</strong> · Platform Operasional Organisasi
              Mahasiswa &amp; Kepanitiaan Independen
            </span>
            <span>
              MVP Web SaaS · Multi-Workspace · Cloud Document Tautan Eksternal
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
