import { ID_MORE } from "./id-more";
import { type Guide, INSTALL, SOURCES } from "./types";

export const ID: readonly Guide[] = [
    {
        slug: "claude-code-di-chrome",
        label: "Claude Code di Chrome",
        title: "Cara pakai Claude Code di Chrome lewat side panel",
        description:
            "Dua cara pakai Claude Code di Chrome, lewat ekstensi resminya atau lewat Harbor di side panel. Syarat, langkah pasang, dan kapan pilih yang mana.",
        h1: "Cara pakai Claude Code di Chrome",
        lead: "Ada dua jalan. Ekstensi resmi dari Anthropic nyambungin terminal lu ke Chrome, sedangkan Harbor naruh chat Claude Code langsung di side panel, di sebelah halaman yang lagi lu buka.",
        scene: "ask",
        sections: [
            {
                h2: "Cara resmi, jalanin `claude --chrome`",
                p: [
                    "Claude Code punya integrasi Chrome bawaan. Lu pasang ekstensi Claude in Chrome dari Chrome Web Store, lalu mulai Claude Code dengan `claude --chrome`. Lu tetap ngobrol di terminal atau VS Code, dan Claude buka tab baru di Chrome.",
                    "Menurut dokumentasinya, cara ini butuh langganan langsung ke Anthropic (Pro, Max, Ultra, Team, atau Enterprise) dan login lewat `/login`. Kunci API nggak bisa dipakai buat bagian Chrome-nya.",
                ],
            },
            {
                h2: "Lewat Harbor, chatnya pindah ke side panel",
                p: [
                    "Harbor ngejalanin program `claude` yang udah lu pasang, dengan login lu sendiri. Percakapan lama dari terminal muncul di panel dan bisa dilanjutin. Tiap pesan otomatis bawa alamat, judul, dan teks yang lu pilih dari halaman yang lagi dibuka.",
                    "Harbor proyek independen dan nggak berafiliasi dengan Anthropic.",
                ],
                steps: [
                    "Pasang Claude Code, jalanin `claude` sekali, lalu login.",
                    "Clone Harbor dan jalanin `./host/install.sh`.",
                    "Buka `chrome://extensions`, nyalain Developer mode, klik Load unpacked, pilih folder `extension/`.",
                    "Buka side panel dengan Ctrl+Shift+Y, pilih Claude Code, lalu pilih project.",
                    "Daftarin tool browsernya sekali lewat perintah di bawah, supaya Claude Code bisa baca dan ngeklik tab.",
                ],
                code: "claude mcp add browser -- bun /path/to/harbor/host/src/mcp-server.ts",
            },
            {
                h2: "Pilih yang mana",
                p: [
                    "Dua-duanya jalan di browser yang udah login. Bedanya ada di tempat ngobrol dan syaratnya.",
                ],
                table: {
                    head: ["", "Claude in Chrome", "Harbor"],
                    rows: [
                        ["Tempat ngobrol", "Terminal atau VS Code", "Side panel Chrome"],
                        ["Pasang dari", "Chrome Web Store", "Source di GitHub"],
                        [
                            "Agent lain",
                            "Khusus Claude",
                            "T3 Code, OpenCode, herdr, Amp, Claude Code, dan klien MCP lain",
                        ],
                        ["Izin", "Per situs", 'Satu kali, dengan batas group "Agent" dan daftar blokir'],
                        ["Rekam GIF", "Ada", "Nggak ada"],
                        ["Windows", "Bisa, selain di WSL", "Belum bisa"],
                    ],
                },
            },
            {
                h2: "Soal izin di Harbor",
                p: [
                    "Balasan Claude Code di side panel ngelewatin langkah yang butuh persetujuan, karena panel nggak bisa nampilin pertanyaan itu. Kalau mau agent boleh ngubah file, nyalain pilihannya di Settings. Buat kerjaan yang butuh banyak perintah terminal, terminal tetap tempat yang lebih pas.",
                ],
            },
        ],
        faq: [
            {
                q: "Apa Harbor bisa lihat akun Claude gw?",
                a: "Nggak. Harbor cuma ngejalanin program `claude` di komputer lu. Loginnya diurus program itu sendiri.",
            },
            {
                q: "Bisa dua-duanya dipasang?",
                a: "Bisa. Keduanya ekstensi yang terpisah. Pakai salah satu aja buat satu tab, supaya nggak ada dua agent yang ngeklik halaman yang sama.",
            },
            {
                q: "Kuotanya kepakai dari mana?",
                a: "Dari akun Claude Code lu sendiri, sama kayak waktu dipakai di terminal.",
            },
        ],
        sources: [SOURCES.claude, SOURCES.readme],
        next: ["apa-itu-mcp-server", "aman-nggak-ai-kontrol-browser"],
    },
    {
        slug: "apa-itu-mcp-server",
        label: "Apa itu MCP server",
        title: "Apa itu MCP server? Penjelasan dengan contoh browser",
        description:
            "MCP server itu program yang ngasih tool ke AI lewat standar yang sama. Contoh nyatanya di sini, AI yang bisa buka dan ngeklik tab Chrome.",
        h1: "Apa itu MCP server",
        lead: "MCP server adalah program yang nyediain tool atau data buat aplikasi AI lewat standar terbuka bernama Model Context Protocol. Berkat standar itu, satu server bisa dipakai banyak aplikasi AI.",
        scene: "open",
        sections: [
            {
                h2: "Kenapa MCP dibuat",
                p: [
                    "Model AI sendirian cuma bisa ngolah teks. Supaya bisa baca file, nanya database, atau buka halaman web, aplikasinya butuh tool. Sebelum ada standar, tiap aplikasi bikin sambungannya sendiri-sendiri.",
                    "Dokumentasi MCP ngibaratin standar ini kayak port USB-C. Aplikasi AI yang paham MCP bisa dicolok ke server MCP mana pun.",
                ],
            },
            {
                h2: "Bagian-bagiannya",
                p: ["Tiga istilah ini yang paling sering muncul."],
                list: [
                    "Klien MCP, aplikasi AI yang lu pakai, misalnya Claude Code, Codex, atau OpenCode.",
                    "Server MCP, program yang nyediain kemampuan tambahan. Bisa jalan di komputer lu atau di internet.",
                    "Tool, satu kemampuan yang punya nama dan isian, misalnya `tab_open` dengan alamat halaman.",
                ],
            },
            {
                h2: "Contoh nyata, MCP server buat Chrome",
                p: [
                    "Harbor punya server MCP bernama `browser`. Waktu lu minta agent ngecek sebuah halaman, urutannya kayak gini.",
                ],
                steps: [
                    "Agent milih tool `tab_open` dan nulis alamatnya.",
                    "Server MCP nerusin permintaan itu ke Chrome lewat native host di komputer lu.",
                    'Tabnya kebuka di group "Agent", lalu agent manggil `read_page` buat baca isinya.',
                    "Hasilnya balik ke agent sebagai teks, dan dia lanjut kerja dari situ.",
                ],
            },
            {
                h2: "Cara nambahin server MCP",
                p: [
                    "Tiap aplikasi punya tempat pengaturannya sendiri, tapi isinya sama, yaitu nama server dan perintah buat ngejalaninnya. Ini contohnya di OpenCode 2, dalam file `opencode.json`.",
                ],
                code: `{
  "mcp": {
    "servers": {
      "browser": {
        "type": "local",
        "command": ["bun", "/path/to/harbor/host/src/mcp-server.ts"]
      }
    }
  }
}`,
            },
            {
                h2: "Yang perlu dicek sebelum masang",
                p: [
                    "Server MCP lokal jalan dengan hak akses akun lu, jadi perlakuin kayak program lain. Pasang dari sumber yang bisa lu percaya, baca tool apa aja yang dia kasih, dan biarin aplikasi AI lu nanya dulu sebelum ngejalanin hal yang penting.",
                ],
            },
        ],
        faq: [
            {
                q: "Apa bedanya MCP sama API?",
                a: "API dibuat buat program dan bentuknya beda-beda. MCP ngebungkus kemampuan itu jadi tool dengan bentuk seragam, lengkap sama keterangan yang bisa dibaca model AI.",
            },
            {
                q: "Apa MCP cuma buat Claude?",
                a: "Nggak. MCP standar terbuka dan didukung banyak aplikasi, termasuk ChatGPT, Visual Studio Code, Cursor, Codex, dan OpenCode.",
            },
            {
                q: "Apa harus bisa ngoding?",
                a: "Buat makai server yang udah jadi, biasanya cukup nyalin beberapa baris pengaturan. Ngoding baru perlu kalau lu mau bikin server sendiri.",
            },
        ],
        sources: [SOURCES.mcp, SOURCES.readme],
        next: ["claude-code-di-chrome", "ekstensi-ai-chrome"],
    },
    {
        slug: "ekstensi-ai-chrome",
        label: "Ekstensi AI buat Chrome",
        title: "Ekstensi AI buat Chrome, cara milih dan yang open source",
        description:
            "Jenis ekstensi AI buat Chrome, yang perlu dicek sebelum dipasang, dan pilihan open source yang pakai coding agent di komputer lu sendiri.",
        h1: "Cara milih ekstensi AI buat Chrome",
        lead: "Ekstensi AI beda-beda di tiga hal, yaitu siapa yang ngejalanin modelnya, halaman mana yang bisa dibaca, dan apa dia bisa ngeklik. Cek tiga itu dulu sebelum mencet pasang.",
        scene: "ask",
        sections: [
            {
                h2: "Tiga jenis yang sering ketemu",
                p: ["Kebanyakan ekstensi AI masuk ke salah satu kelompok ini."],
                table: {
                    head: ["", "Yang dikerjain", "Cocok buat"],
                    rows: [
                        [
                            "Chat dan ringkas",
                            "Ngeringkas atau nerjemahin halaman yang dibuka",
                            "Baca artikel dan dokumen",
                        ],
                        ["Bantu nulis", "Muncul di kotak teks dan benerin tulisan", "Email dan postingan"],
                        [
                            "Agent",
                            "Buka tab, baca, ngeklik, dan ngisi formulir",
                            "Ngetes web dan kerjaan berulang",
                        ],
                    ],
                },
            },
            {
                h2: "Yang perlu dicek sebelum masang",
                p: ["Baca halaman tokonya dan kebijakan privasinya, lalu cari jawaban ini."],
                list: [
                    "Isi halaman dikirim ke server siapa. Kalau lewat server pembuat ekstensi, ada satu pihak lagi yang bisa baca.",
                    "Apa dia baca semua halaman atau cuma yang lu minta.",
                    "Apa ada cara cepat buat matiin aksesnya.",
                    "Apa bisa pakai akun AI yang udah lu bayar, atau harus langganan baru.",
                    "Apa kodenya terbuka, jadi klaimnya bisa diperiksa.",
                ],
            },
            {
                h2: "Posisi Harbor",
                p: [
                    "Harbor masuk kelompok agent. Dia nggak bawa model sendiri, tapi nyambung ke coding agent yang udah jalan di komputer lu, yaitu T3 Code, OpenCode, herdr, Amp, atau Claude Code.",
                    'Agent cuma bisa lihat tab di group "Agent", dan situs yang lu blokir nggak pernah kebaca. Kodenya berlisensi MIT.',
                ],
            },
            {
                h2: "Kapan Harbor kurang cocok",
                p: [
                    "Kalau lu cuma butuh ringkasan artikel dan belum pernah pakai coding agent, ekstensi chat biasa lebih gampang. Harbor dipasang dari source lewat terminal, butuh Bun, dan belum jalan di Windows.",
                ],
            },
        ],
        faq: [
            {
                q: "Apa ada ekstensi AI Chrome yang gratis?",
                a: "Ada. Harbor gratis dan open source, tapi agent di belakangnya bisa berbayar. OpenCode juga open source dan bisa disambungin ke model yang jalan di komputer sendiri.",
            },
            {
                q: "Apa ekstensi AI bisa baca password gw?",
                a: "Ekstensi yang punya akses ke semua situs secara teknis bisa baca halaman yang dibuka. Harbor nyembunyiin isian password, kode OTP, dan nomor kartu dari agent waktu baca halaman. Situs bank tetap sebaiknya dimasukin ke Blocked sites.",
            },
            {
                q: "Apa bisa dipakai di Edge atau Brave?",
                a: "Harbor dibuat dan dicoba di Chrome. Browser lain berbasis Chromium belum dites.",
            },
        ],
        sources: [SOURCES.readme],
        next: ["cara-pasang-ekstensi-chrome-manual", "aman-nggak-ai-kontrol-browser"],
    },
    {
        slug: "aman-nggak-ai-kontrol-browser",
        label: "Aman nggak AI kontrol browser",
        title: "Aman nggak ngasih AI kontrol browser? Risiko dan caranya",
        description:
            "Risiko waktu AI bisa ngeklik di browser lu, dari prompt injection sampai salah klik, dan pengaman yang bisa dipasang sebelum mulai.",
        h1: "Aman nggak ngasih AI kontrol browser?",
        lead: "Aman atau nggaknya tergantung apa yang bisa dia jangkau. Agent di browser lu kerja dengan akun yang lagi login, jadi batasi tabnya, blokir situs penting, dan perhatiin langkahnya.",
        scene: "take",
        sections: [
            {
                h2: "Risiko yang nyata",
                p: ["Tiga hal ini bisa kejadian di alat apa pun, termasuk Harbor."],
                list: [
                    "Prompt injection. Halaman web bisa nyelipin tulisan yang nyuruh AI ngelakuin hal lain. OWASP naruh ini di urutan pertama daftar risiko aplikasi berbasis model bahasa.",
                    "Salah langkah. AI bisa salah baca halaman dan mencet tombol yang keliru.",
                    "Data ikut terkirim. Isi halaman yang dibaca agent bisa diterusin ke penyedia modelnya.",
                ],
            },
            {
                h2: "Pengaman yang ada di Harbor",
                p: ["Harbor dibangun dari pertanyaan soal apa yang nggak boleh kejangkau."],
                list: [
                    'Agent cuma bisa lihat tab di group "Agent". Geser tabnya keluar dan akses ke sana langsung putus.',
                    "Situs di daftar Blocked sites nggak bisa dilihat, dibuka, atau dikirim bareng pesan.",
                    "Isi kolom password, kode OTP, dan nomor kartu disembunyiin waktu agent baca halaman.",
                    "Semua aksi tercatat di Agent activity, dan satu saklar matiin semuanya.",
                ],
            },
            {
                h2: "Yang nggak bisa dijamin",
                p: [
                    "Harbor nandain teks halaman sebagai data, tapi nggak ada penanda yang bisa nahan semua percobaan prompt injection. Screenshot tetap nampilin apa pun yang ada di layar. Situs terblokir yang ditempel di dalam halaman lain juga belum ikut keblokir.",
                ],
            },
            {
                h2: "Yang perlu dilakuin sebelum mulai",
                p: ["Lakuin lima hal ini sebelum tugas pertama."],
                steps: [
                    "Masukin bank, email, dan panel admin ke Blocked sites.",
                    "Bikin profil Chrome khusus buat kerjaan agent, dengan akun seperlunya.",
                    "Biarin approval di harness lu tetap nyala.",
                    "Jangan minta agent ngetik password atau data pembayaran.",
                    "Lihat tabnya waktu agent kerja di situs yang belum lu kenal.",
                ],
            },
        ],
        faq: [
            {
                q: "Apa itu prompt injection?",
                a: "Tulisan yang sengaja ditaruh di halaman, email, atau dokumen supaya AI yang membacanya nurut ke perintah di sana dan ngabaiin permintaan lu.",
            },
            {
                q: "Lebih aman pakai browser terpisah?",
                a: "Iya, buat kerjaan yang nggak butuh login. Browser kosong nggak punya akun yang bisa disalahgunain. Kalau butuh login, profil Chrome khusus adalah jalan tengahnya.",
            },
            {
                q: "Gimana cara ngehentiin agent di tengah jalan?",
                a: 'Geser tabnya keluar dari group "Agent", atau matiin "Let agents use the browser" di Settings. Harbor langsung ngelepas tab itu.',
            },
        ],
        sources: [SOURCES.owasp, SOURCES.readme],
        next: ["claude-code-di-chrome", "ekstensi-ai-chrome"],
    },
    {
        slug: "cara-pasang-ekstensi-chrome-manual",
        label: "Pasang ekstensi Chrome manual",
        title: "Cara pasang ekstensi Chrome manual lewat Load unpacked",
        description:
            "Langkah pasang ekstensi Chrome dari folder atau GitHub tanpa Chrome Web Store, cara memperbaruinya, dan solusi kalau Chrome nolak.",
        h1: "Cara pasang ekstensi Chrome secara manual",
        lead: "Buka `chrome://extensions`, nyalain Developer mode, klik Load unpacked, lalu pilih folder yang berisi file `manifest.json`. Ekstensinya langsung aktif.",
        scene: "open",
        sections: [
            {
                h2: "Langkah lengkapnya",
                p: ["Cara ini jalan di Windows, macOS, dan Linux."],
                steps: [
                    "Unduh kode ekstensinya. Kalau bentuknya zip, ekstrak dulu ke folder yang nggak bakal lu hapus.",
                    "Buka tab baru, ketik `chrome://extensions`, lalu tekan Enter.",
                    "Nyalain Developer mode di kanan atas.",
                    "Klik Load unpacked dan pilih folder yang langsung berisi `manifest.json`.",
                    "Klik ikon puzzle di toolbar, lalu sematkan ekstensinya supaya gampang dicari.",
                ],
            },
            {
                h2: "Contoh dengan Harbor",
                p: [
                    "Harbor dipasang dengan cara yang sama. Ambil kodenya, daftarin native host-nya, lalu pilih folder `extension/` di langkah Load unpacked. Bagian native host baru jalan di macOS dan Linux.",
                ],
                code: INSTALL,
            },
            {
                h2: "Cara memperbarui",
                p: [
                    "Ekstensi yang dipasang manual nggak diperbarui otomatis. Ganti isi foldernya dengan versi baru, misalnya lewat `git pull`, lalu klik tombol muat ulang di kartu ekstensi pada halaman `chrome://extensions`.",
                ],
            },
            {
                h2: "Kalau gagal",
                p: ["Ini penyebab yang paling sering."],
                table: {
                    head: ["", "Penyebab", "Solusi"],
                    rows: [
                        [
                            "Manifest file is missing",
                            "Folder yang dipilih salah",
                            "Pilih folder yang langsung berisi `manifest.json`",
                        ],
                        [
                            "Ekstensi hilang setelah restart",
                            "Foldernya pindah atau kehapus",
                            "Taruh di tempat tetap, lalu muat lagi",
                        ],
                        [
                            "Tombol Load unpacked nggak ada",
                            "Developer mode mati atau dikunci kantor",
                            "Nyalain, atau tanya admin kalau Chrome-nya dikelola kantor",
                        ],
                    ],
                },
            },
            {
                h2: "Aman nggak?",
                p: [
                    "Ekstensi dari luar Chrome Web Store nggak lewat pemeriksaan Google. Pasang cuma dari pembuat yang lu percaya, cek bagian `permissions` di `manifest.json`, dan hapus kalau udah nggak dipakai.",
                ],
            },
        ],
        faq: [
            {
                q: "Apa bisa pasang file .crx langsung?",
                a: "Chrome di Windows dan macOS nolak file .crx dari luar Chrome Web Store. Cara yang bisa diandelin adalah folder lewat Load unpacked.",
            },
            {
                q: "Apa ikut kepasang di semua profil Chrome?",
                a: "Nggak. Ekstensi dipasang per profil, jadi ulangi langkahnya di tiap profil yang butuh.",
            },
            {
                q: "Apa Developer mode harus nyala terus?",
                a: "Biarin nyala selama lu makai ekstensi yang dipasang manual. Chrome bisa matiin ekstensi itu kalau Developer mode dimatiin.",
            },
        ],
        sources: [SOURCES.unpacked, SOURCES.distribute, SOURCES.readme],
        next: ["ekstensi-ai-chrome", "claude-code-di-chrome"],
    },
    ...ID_MORE,
];
