import { ID_MORE } from "./id-more";
import { type Guide, INSTALL, SERVER, SOURCES } from "./types";

export const ID: readonly Guide[] = [
    {
        slug: "claude-code-di-chrome",
        label: "Claude Code di Chrome",
        title: "Cara pakai Claude Code di Chrome, resmi atau lewat Harbor",
        description:
            "Dua cara pakai Claude Code di Chrome, lewat ekstensi resminya atau lewat Harbor sebagai server MCP. Syarat, langkah pasang, soal izin, dan kapan pilih yang mana.",
        h1: "Cara pakai Claude Code di Chrome",
        lead: "Ada dua jalan, dan di dua-duanya lu tetap ngobrol di terminal. Ekstensi resmi dari Anthropic nyambungin Claude Code ke Chrome, sedangkan Harbor ngasih Claude Code satu set perintah tetap buat kerja di tab Chrome yang lu pakai tiap hari.",
        scene: "order",
        sections: [
            {
                h2: "Cara resmi, jalanin `claude --chrome`",
                p: [
                    "Claude Code punya integrasi Chrome bawaan. Lu pasang ekstensi Claude in Chrome dari Chrome Web Store, lalu mulai Claude Code dengan `claude --chrome`. Lu tetap ngobrol di terminal atau VS Code, dan Claude buka tab baru di Chrome.",
                    "Menurut dokumentasinya, cara ini butuh langganan langsung ke Anthropic (Pro, Max, Ultra, Team, atau Enterprise) dan login lewat `/login`. Kunci API nggak bisa dipakai buat bagian Chrome-nya.",
                ],
            },
            {
                h2: "Lewat Harbor, perintahnya tetap dari terminal",
                p: [
                    "Sampai versi 0.7, Harbor naruh chat Claude Code di side panel Chrome. Di versi 0.8 (18 Desember 2026) side panel itu dihapus. Sekarang Harbor adalah protokol buat agent kerja di browser asli lu, berupa daftar perintah tetap lewat MCP. Lu ngetik perintah di Claude Code seperti biasa, dan dia buka, baca, dan ngeklik tab di Chrome lu.",
                    "Harbor proyek independen dan nggak berafiliasi dengan Anthropic.",
                ],
                steps: [
                    "Pasang Claude Code, jalanin `claude` sekali, lalu login.",
                    "Clone Harbor dan jalanin `./host/install.sh`.",
                    "Buka `chrome://extensions`, nyalain Developer mode, klik Load unpacked, pilih folder `extension/`.",
                    "Daftarin server MCP Harbor ke Claude Code lewat perintah di bawah.",
                    'Buka menu Harbor di toolbar, nyalain "Let agents use this browser", lalu izinin akses situs yang diminta Chrome sekali itu.',
                ],
                code: `claude mcp add browser -- bun ${SERVER}`,
            },
            {
                h2: "Pilih yang mana",
                p: [
                    "Dua-duanya jalan di browser yang udah login, dan dua-duanya lu kendaliin dari terminal. Bedanya ada di syarat dan agent yang bisa makai.",
                ],
                table: {
                    head: ["", "Claude in Chrome", "Harbor"],
                    rows: [
                        [
                            "Tempat ngobrol",
                            "Terminal atau VS Code",
                            "Terminal, T3 Code, atau harness MCP lain",
                        ],
                        ["Pasang dari", "Chrome Web Store", "Source di GitHub"],
                        [
                            "Agent lain",
                            "Khusus Claude",
                            "Claude Code, Codex, OpenCode, T3 Code, dan klien MCP lain",
                        ],
                        ["Izin", "Per situs", 'Per situs, plus batas group "Agent" dan daftar blokir'],
                        ["Rekam GIF", "Ada", "Nggak ada"],
                        ["Windows", "Bisa, selain di WSL", "Belum bisa"],
                    ],
                },
            },
            {
                h2: "Soal izin di Harbor",
                p: [
                    "Sebelum agent pakai situs yang belum pernah dikasih di profil Chrome itu, Harbor nanya lu di harness dengan tiga pilihan, yaitu izinin sampai browser ditutup, selalu izinin, atau tolak. Kalau harness-nya nggak bisa nampilin pertanyaan itu, agent-nya sendiri yang nanya lu, dan kalau situsnya banyak, ditanyain sekaligus jadi satu checklist.",
                    'Klik dan ketikan dikirim sebagai mouse dan keyboard asli lewat debugger Chrome, jadi Chrome nampilin bar "started debugging this browser" selama agent kerja. Approval perintah terminal tetap diurus Claude Code sendiri.',
                ],
            },
        ],
        faq: [
            {
                q: "Side panel Harbor ke mana?",
                a: "Dihapus di versi 0.8. Harbor sekarang nggak punya chat di browser. Yang tersisa cuma menu di toolbar buat status, saklar, serah terima tab, jawaban per situs, daftar blokir, dan aksi terakhir.",
            },
            {
                q: "Apa Harbor bisa lihat akun Claude gw?",
                a: "Nggak. Harbor nggak ngejalanin Claude Code dan nggak nyimpen login apa pun. Claude Code yang manggil perintah Harbor lewat MCP.",
            },
            {
                q: "Bisa dua-duanya dipasang?",
                a: "Bisa. Keduanya ekstensi yang terpisah. Pakai salah satu aja buat satu tab, supaya nggak ada dua agent yang ngeklik halaman yang sama.",
            },
            {
                q: "Kuotanya kepakai dari mana?",
                a: "Dari akun Claude Code lu sendiri, karena yang mikir tetap Claude Code di terminal lu.",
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
            "MCP server itu program yang ngasih tool ke AI lewat standar yang sama. Contoh nyatanya di sini, AI yang bisa buka dan ngeklik tab di browser lu.",
        h1: "Apa itu MCP server",
        lead: "MCP server adalah program yang nyediain tool atau data buat aplikasi AI lewat standar terbuka bernama Model Context Protocol. Berkat standar itu, satu server bisa dipakai banyak aplikasi AI.",
        scene: "order",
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
                h2: "Contoh nyata, MCP server buat browser",
                p: [
                    "Harbor punya server MCP bernama `browser` dengan daftar perintah tetap, dari `tab_open` dan `read_page` sampai `click`, `type`, dan `run` yang bisa ngejalanin sampai 100 langkah dalam satu panggilan. Waktu lu minta agent ngecek sebuah halaman, urutannya kayak gini.",
                ],
                steps: [
                    "Agent milih tool `tab_open` dan nulis alamatnya.",
                    "Server MCP ngecek isiannya, lalu nerusin ke browser lewat native host di komputer lu. Ekstensinya ngecek sekali lagi waktu permintaan itu sampai.",
                    "Kalau situsnya belum pernah lu izinin di profil browser itu, Harbor nanya lu dulu di harness.",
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
        "command": ["bun", "${SERVER}"]
      }
    }
  }
}`,
            },
            {
                h2: "Yang perlu dicek sebelum masang",
                p: [
                    "Server MCP lokal jalan dengan hak akses akun lu, jadi perlakuin kayak program lain. Pasang dari sumber yang bisa lu percaya, baca tool apa aja yang dia kasih, dan biarin aplikasi AI lu nanya dulu sebelum ngejalanin hal yang penting.",
                    'Daftar tool yang tetap bikin pengecekan ini gampang. Di Harbor, 20 perintah biasanya nggak pernah ngejalanin kode tulisan agent, jadi yang bisa dilakuin agent ya yang tertulis di daftarnya. Pengecualiannya cuma `evaluate`, yang ngejalanin JavaScript di halaman. Dia mati dari awal dan baru jalan kalau lu nyalain "Let agents run scripts" di menu toolbar Harbor.',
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
            "Jenis ekstensi AI buat Chrome, yang perlu dicek sebelum dipasang, dan pilihan open source yang ngasih coding agent di komputer lu akses ke browser.",
        h1: "Cara milih ekstensi AI buat Chrome",
        lead: "Ekstensi AI beda-beda di tiga hal, yaitu siapa yang ngejalanin modelnya, halaman mana yang bisa dibaca, dan apa dia bisa ngeklik. Cek tiga itu dulu sebelum mencet pasang.",
        scene: "allow",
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
                    "Harbor masuk kelompok agent, dengan bentuk yang beda dari kebanyakan ekstensi AI. Sampai versi 0.7 dia punya side panel buat ngobrol, dan di versi 0.8 (18 Desember 2026) panel itu dihapus. Sekarang lu ngobrol di harness yang udah lu pakai, misalnya T3 Code, Claude Code di terminal, Codex, atau OpenCode, dan agentnya kerja di browser asli lu lewat daftar perintah tetap. Di browser cuma ada menu kecil di toolbar.",
                    'Agent cuma bisa lihat tab di group "Agent". Sebelum dia pakai situs baru, Harbor nanya lu dulu, dan situs yang lu blokir nggak pernah kebaca. Harbor nggak bawa model sendiri, nggak punya server, dan kodenya berlisensi MIT.',
                ],
            },
            {
                h2: "Kapan Harbor kurang cocok",
                p: [
                    "Kalau lu cuma butuh ringkasan artikel, atau pengin ngobrol langsung di dalam browser, ekstensi chat biasa lebih gampang. Harbor butuh coding agent yang udah jalan, dipasang dari source lewat terminal, butuh Bun, dan belum jalan di Windows.",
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
                a: "Ekstensi yang punya akses ke semua situs secara teknis bisa baca halaman yang dibuka. Harbor nyembunyiin isian password, kode OTP, dan nomor kartu dari agent waktu baca halaman, tapi screenshot tetap nampilin layar. Situs bank tetap sebaiknya dimasukin ke daftar blokir di menu Harbor.",
            },
            {
                q: "Apa bisa dipakai di Edge, Brave, atau Firefox?",
                a: "Bisa. Harbor jalan di Chrome 121 ke atas dan browser Chromium lain kayak Brave, Edge, Vivaldi, dan Chromium. Sejak versi 0.8 dia juga jalan di Firefox 140 ke atas sebagai add-on sementara.",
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
        lead: "Aman atau nggaknya tergantung apa yang bisa dia jangkau. Agent di browser lu kerja dengan akun yang lagi login, jadi batasi tab dan situsnya, blokir situs penting, dan perhatiin langkahnya.",
        scene: "allow",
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
                    "Sebelum agent pakai situs yang belum pernah dikasih di profil browser itu, Harbor nanya lu di harness. Pilihannya izinin sampai browser ditutup, selalu izinin, atau tolak, dan penolakan berlaku sampai browser ditutup. Misalnya agent mau ngisi pendaftaran di `oss.go.id`, dia nggak bisa buka situs itu sampai lu bilang iya.",
                    "Situs di daftar blokir nggak pernah ditanyain dan nggak bisa dilihat atau dibuka agent.",
                    'Agent cuma bisa ngirim perintah dari daftar yang tetap. 20 perintah biasanya nggak pernah ngejalanin kode yang ditulis agent, dan `evaluate`, yang ngejalanin JavaScript di halaman, mati kecuali lu nyalain "Let agents run scripts" di menu toolbar Harbor. Biarin mati waktu agent ngurus akun, duit, atau pendaftaran. Tiap perintah dicek dua kali, di server MCP dan di ekstensi.',
                    "Isi kolom password, kode OTP, dan nomor kartu disembunyiin waktu agent baca halaman.",
                    "Aksi terakhir kelihatan di menu Harbor di toolbar, dan satu saklar matiin semuanya.",
                ],
            },
            {
                h2: "Yang nggak bisa dijamin",
                p: [
                    "Harbor nandain teks halaman sebagai data, tapi nggak ada penanda yang bisa nahan semua percobaan prompt injection. Situs yang udah lu izinin tetap bisa berisi tulisan jahil. Screenshot nampilin apa pun yang ada di layar, termasuk isian yang disembunyiin dari teks halaman.",
                ],
            },
            {
                h2: "Yang perlu dilakuin sebelum mulai",
                p: ["Lakuin lima hal ini sebelum tugas pertama."],
                steps: [
                    "Masukin bank, email, dan panel admin ke daftar blokir di menu Harbor.",
                    "Bikin profil browser khusus buat kerjaan agent, dengan akun seperlunya.",
                    "Pilih Always allow cuma buat situs yang memang sering dipakai agent, dan tolak situs yang nggak ada hubungannya sama tugas.",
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
                a: "Iya, buat kerjaan yang nggak butuh login. Browser kosong nggak punya akun yang bisa disalahgunain. Kalau butuh login, profil browser khusus adalah jalan tengahnya.",
            },
            {
                q: "Gimana cara ngehentiin agent di tengah jalan?",
                a: 'Geser tabnya keluar dari group "Agent", atau matiin "Let agents use this browser" di menu Harbor di toolbar. Harbor langsung ngelepas tab itu.',
            },
            {
                q: "Kalau gw salah jawab Always allow?",
                a: "Buka menu Harbor di toolbar. Situs dan jawabannya ada di sana dan bisa diubah.",
            },
        ],
        sources: [SOURCES.owasp, SOURCES.readme],
        next: ["contoh-prompt-injection", "claude-code-di-chrome", "ekstensi-ai-chrome"],
    },
    {
        slug: "cara-pasang-ekstensi-chrome-manual",
        label: "Pasang ekstensi Chrome manual",
        title: "Cara pasang ekstensi Chrome manual lewat Load unpacked",
        description:
            "Langkah pasang ekstensi Chrome dari folder atau GitHub tanpa Chrome Web Store, cara memperbaruinya, versi Firefox-nya, dan solusi kalau Chrome nolak.",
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
                    "Harbor belum ada di Chrome Web Store, jadi dipasang dengan cara yang sama. Ambil kodenya, daftarin native host-nya, lalu pilih folder `extension/` di langkah Load unpacked. Bagian native host baru jalan di macOS dan Linux. Brave, Edge, Vivaldi, dan Chromium pakai langkah yang sama di halaman ekstensinya masing-masing.",
                ],
                code: INSTALL,
            },
            {
                h2: "Kalau pakai Firefox",
                p: [
                    "Harbor juga jalan di Firefox 140 ke atas sejak versi 0.8, dan dia belum ada di addons.mozilla.org. Jalanin `bun run firefox` di folder harbor, buka `about:debugging`, pilih This Firefox, klik Load Temporary Add-on, lalu pilih file `dist/firefox/manifest.json`.",
                    "Add-on sementara hilang tiap Firefox ditutup, jadi langkah ini perlu diulang setelah restart sampai Harbor ditandatangani di addons.mozilla.org.",
                ],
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
