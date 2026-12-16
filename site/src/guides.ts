/** Pages that answer one search each. A guide exists in one language, so it has no alternate. */
import { type Lang, ROOT } from "./site";

export interface Section {
    h2: string;
    p: readonly string[];
    steps?: readonly string[];
    list?: readonly string[];
    code?: string;
    table?: { head: readonly string[]; rows: readonly (readonly string[])[] };
}

export interface Guide {
    slug: string;
    /** Short name for links. */
    label: string;
    title: string;
    description: string;
    h1: string;
    lead: string;
    /** The demo scene shown under the lead. */
    scene: "ask" | "open" | "take";
    sections: readonly Section[];
    faq: readonly { q: string; a: string }[];
    sources?: readonly { name: string; url: string }[];
    /** Slugs to read next, in the same language. */
    next: readonly string[];
}

const SOURCES = {
    claude: {
        name: "Claude Code docs, Use Claude Code with Chrome",
        url: "https://code.claude.com/docs/en/chrome",
    },
    devtools: {
        name: "Chrome for Developers, auto-connect",
        url: "https://developer.chrome.com/docs/devtools/agents/use-cases/auto-connect",
    },
    playwright: {
        name: "Playwright MCP, Connecting to Browsers",
        url: "https://playwright.dev/mcp/configuration/browser-extension",
    },
    mcp: {
        name: "Model Context Protocol, introduction",
        url: "https://modelcontextprotocol.io/docs/getting-started/intro",
    },
    owasp: {
        name: "OWASP, LLM01 Prompt Injection",
        url: "https://genai.owasp.org/llmrisk/llm01-prompt-injection/",
    },
    unpacked: {
        name: "Chrome for Developers, Load an unpacked extension",
        url: "https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked",
    },
    distribute: {
        name: "Chrome for Developers, Distribute your extension",
        url: "https://developer.chrome.com/docs/extensions/how-to/distribute",
    },
    readme: { name: "Harbor README", url: "https://github.com/azvyae/harbor#readme" },
};

const INSTALL = `git clone https://github.com/azvyae/harbor
cd harbor
./host/install.sh`;

export const GUIDES: Record<Lang, readonly Guide[]> = {
    id: [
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
                        "Tiap aplikasi punya tempat pengaturannya sendiri, tapi isinya sama, yaitu nama server dan perintah buat ngejalaninnya. Ini contohnya di OpenCode, dalam file `opencode.json`.",
                    ],
                    code: `{
  "mcp": {
    "browser": {
      "type": "local",
      "command": ["bun", "/path/to/harbor/host/src/mcp-server.ts"]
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
                            [
                                "Bantu nulis",
                                "Muncul di kotak teks dan benerin tulisan",
                                "Email dan postingan",
                            ],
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
    ],
    en: [
        {
            slug: "claude-code-side-panel",
            label: "Claude Code in a side panel",
            title: "Use Claude Code in Chrome's side panel, two ways compared",
            description:
                "Run Claude Code beside any page in Chrome. How the official extension and Harbor's side panel differ, what each one needs, and how to set it up.",
            h1: "Use Claude Code in Chrome's side panel",
            lead: "Anthropic's own extension connects your terminal session to Chrome. Harbor moves the conversation itself into Chrome's side panel, next to the page you are working on.",
            scene: "ask",
            sections: [
                {
                    h2: "The official way, `claude --chrome`",
                    p: [
                        "Claude Code has a built-in Chrome integration. You install the Claude in Chrome extension from the Chrome Web Store and start Claude Code with `claude --chrome`. You keep talking in the terminal or VS Code while Claude works in new tabs.",
                        "According to its documentation this needs a direct Anthropic plan (Pro, Max, Ultra, Team or Enterprise) and a sign-in through `/login`. An API key does not work for the Chrome part.",
                    ],
                },
                {
                    h2: "With Harbor, the chat moves into the panel",
                    p: [
                        "Harbor runs the `claude` program you already installed, with your own sign-in. Conversations you started in the terminal appear in the panel and can be continued. Each message carries the address, title and selected text of the page you are on.",
                        "Harbor is an independent project and is not affiliated with Anthropic.",
                    ],
                    steps: [
                        "Install Claude Code, run `claude` once and sign in.",
                        "Clone Harbor and run `./host/install.sh`.",
                        "Open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick the `extension/` folder.",
                        "Open the side panel with Ctrl+Shift+Y, choose Claude Code, then a project.",
                        "Add the browser tools once with the command below, so Claude Code can read and click tabs.",
                    ],
                    code: "claude mcp add browser -- bun /path/to/harbor/host/src/mcp-server.ts",
                },
                {
                    h2: "Which one to pick",
                    p: [
                        "Both work in the browser you are signed in to. They differ in where you talk and what they need.",
                    ],
                    table: {
                        head: ["", "Claude in Chrome", "Harbor"],
                        rows: [
                            ["Where you talk", "Terminal or VS Code", "Chrome's side panel"],
                            ["Installed from", "Chrome Web Store", "Source on GitHub"],
                            [
                                "Other agents",
                                "Claude only",
                                "T3 Code, OpenCode, herdr, Amp, Claude Code and other MCP clients",
                            ],
                            ["Permission", "Per site", 'Once, limited by the "Agent" group and a block list'],
                            ["GIF recording", "Yes", "No"],
                            ["Windows", "Yes, except in WSL", "Not yet"],
                        ],
                    },
                },
                {
                    h2: "Approvals in Harbor",
                    p: [
                        "In the side panel, Claude Code skips anything that needs an approval, because the panel cannot show that question. You can allow file edits in Settings. For work that takes many shell commands, the terminal remains the better place.",
                    ],
                },
            ],
            faq: [
                {
                    q: "Can Harbor see my Claude account?",
                    a: "No. Harbor starts the `claude` program on your computer, and that program handles its own sign-in.",
                },
                {
                    q: "Can I install both?",
                    a: "Yes, they are separate extensions. Use one of them per tab, so two agents never click on the same page.",
                },
                {
                    q: "Whose usage does it count against?",
                    a: "Your own Claude Code account, the same as in the terminal.",
                },
            ],
            sources: [SOURCES.claude, SOURCES.readme],
            next: ["browser-mcp-with-your-real-chrome", "is-it-safe-to-let-ai-control-your-browser"],
        },
        {
            slug: "browser-mcp-with-your-real-chrome",
            label: "Browser MCP for your real Chrome",
            title: "Browser MCP servers that use your real Chrome, compared",
            description:
                "Playwright MCP, Chrome DevTools MCP and Harbor can all use the Chrome you are signed in to. What each lets an agent reach, and which fits your work.",
            h1: "Browser MCP servers that use your real Chrome",
            lead: "Three MCP servers can work in the Chrome you are already signed in to. They differ most in how much of that browser an agent can reach.",
            scene: "open",
            sections: [
                {
                    h2: "The short comparison",
                    p: ["Checked against each project's documentation in December 2026."],
                    table: {
                        head: ["", "Playwright MCP", "Chrome DevTools MCP", "Harbor"],
                        rows: [
                            [
                                "Connects through",
                                "Its extension, with `--extension`, or remote debugging",
                                "Remote debugging, with `--autoConnect`",
                                "Its extension and a native host",
                            ],
                            [
                                "Agent can reach",
                                "Your existing tabs",
                                "All data in the profile, open tabs and cookies included",
                                'Tabs in the "Agent" group',
                            ],
                            [
                                "Picks a profile",
                                "With `--profile-dir-name`",
                                "The running browser",
                                "By name, or pinned per project",
                            ],
                            ["Chat in the browser", "No", "No", "Yes, in the side panel"],
                            [
                                "Strongest at",
                                "Writing and running tests",
                                "Performance traces and debugging",
                                "Working beside you in signed-in tabs",
                            ],
                        ],
                    },
                },
                {
                    h2: "When to use Playwright MCP",
                    p: [
                        "Pick it for end-to-end tests and for work in a clean browser. It runs on Windows too. With its extension it reuses your signed-in sessions, and by default it attaches to the last used profile that has the extension.",
                    ],
                },
                {
                    h2: "When to use Chrome DevTools MCP",
                    p: [
                        "Pick it to find out why a page is slow or broken. Google's documentation says auto-connect needs Chrome 144 or newer, and that the agent then has access to all data in the profile. It sends usage statistics to Google unless you add `--no-usage-statistics`.",
                    ],
                },
                {
                    h2: "When to use Harbor",
                    p: [
                        'Pick it when you want to keep browsing while an agent works in a few tabs you chose. Everything outside the "Agent" tab group stays out of its sight, and sites on your block list cannot be opened at all. It has no tracing or network tools, and it runs on macOS and Linux only.',
                    ],
                    code: `[mcp_servers.browser]
command = "bun"
args = ["/path/to/harbor/host/src/mcp-server.ts"]`,
                },
            ],
            faq: [
                {
                    q: "Can I use more than one of them?",
                    a: "Yes. Give each its own name in your agent's MCP settings. One can serve your tests while another works in signed-in pages.",
                },
                {
                    q: "Why does Chrome show a debugging bar with Harbor?",
                    a: "Harbor clicks and types through Chrome's debugger, so sites receive real input. Chrome shows the bar for as long as that lasts.",
                },
                {
                    q: "Which agents work with Harbor's server?",
                    a: "Any MCP client that can start a local command, such as Codex, Claude Code, OpenCode and T3 Code.",
                },
            ],
            sources: [SOURCES.playwright, SOURCES.devtools, SOURCES.readme],
            next: ["ai-agent-chrome-profiles", "is-it-safe-to-let-ai-control-your-browser"],
        },
        {
            slug: "open-source-ai-side-panel",
            label: "Open source AI side panel",
            title: "An open source AI side panel for Chrome that uses your agent",
            description:
                "Harbor is an MIT-licensed side panel for Chrome. It brings no model of its own and talks to T3 Code, OpenCode, herdr, Amp or Claude Code on your computer.",
            h1: "An open source AI side panel for Chrome",
            lead: "Most AI side panels come with their own model, account and server. Harbor has none of those. It opens Chrome's side panel to the coding agent already running on your computer.",
            scene: "ask",
            sections: [
                {
                    h2: "What you can do in it",
                    p: ["The panel stays open beside any page and changes tabs with you."],
                    list: [
                        "Ask about the page you are on. Its address, title and your selection go along with each message.",
                        "Start a conversation in one of your projects, so the agent can change the code behind the page.",
                        "Continue a conversation you began in the terminal or another app.",
                        "Attach files by pasting, dropping or picking them.",
                        "Let the agent open tabs, read, click and type in a tab group you can see.",
                    ],
                },
                {
                    h2: "Which agents it talks to",
                    p: ["Each one is reached in the way its own project offers."],
                    table: {
                        head: ["", "Connection", "Before you start"],
                        rows: [
                            ["T3 Code", "Its MCP server, with a sign-in", "Run `t3 auth pairing create`"],
                            ["OpenCode", "`opencode serve`", "Run `opencode serve --port 4096`"],
                            ["herdr", "Its local socket", "Start `herdr`"],
                            ["Amp", "The `amp` command", "Run `amp login`"],
                            ["Claude Code", "The `claude` command", "Sign in to `claude`"],
                        ],
                    },
                },
                {
                    h2: "What open source gets you here",
                    p: [
                        "An extension that can read pages asks for a lot of trust. Harbor is plain JavaScript without a build step, so the files Chrome loads are the files in the repository. You can check that it contacts your harness and nothing else.",
                    ],
                },
                {
                    h2: "Where it falls short",
                    p: [
                        "It installs from source in a terminal and needs Bun. Windows isn't supported. If you only want page summaries and don't use a coding agent, a regular chat extension is less work.",
                    ],
                },
            ],
            faq: [
                {
                    q: "Can I use a local model?",
                    a: "Yes, through a harness that supports one. OpenCode can connect to models running on your own computer, and Harbor then talks to OpenCode.",
                },
                {
                    q: "Does it cost anything?",
                    a: "Harbor is free. The agent or model behind it may not be, and you pay its provider directly.",
                },
                {
                    q: "Does it work in Edge or Brave?",
                    a: "Harbor is made for and tried in Chrome. Other Chromium browsers are untested.",
                },
            ],
            sources: [SOURCES.readme],
            next: ["claude-code-side-panel", "browser-mcp-with-your-real-chrome"],
        },
        {
            slug: "is-it-safe-to-let-ai-control-your-browser",
            label: "Is AI browser control safe",
            title: "Is it safe to let AI control your browser? Risks and limits",
            description:
                "What can go wrong when an AI agent clicks in your signed-in browser, from prompt injection to wrong clicks, and the limits to set before you start.",
            h1: "Is it safe to let AI control your browser?",
            lead: "It depends on what the agent can reach. In your own browser it acts with the accounts you are signed in to, so limit its tabs, block the sites that matter and keep an eye on its steps.",
            scene: "take",
            sections: [
                {
                    h2: "What can go wrong",
                    p: ["These apply to every tool of this kind, Harbor included."],
                    list: [
                        "Prompt injection. A web page can contain text that tells the AI to do something else. OWASP ranks it first among the risks of applications built on language models.",
                        "Wrong steps. An AI can misread a page and press the wrong button.",
                        "Data leaving your computer. Whatever the agent reads may go to the provider of its model.",
                    ],
                },
                {
                    h2: "The limits Harbor sets",
                    p: ["Harbor starts from what an agent must not reach."],
                    list: [
                        'Agents see only tabs in the "Agent" group. Drag a tab out and the connection to it ends at once.',
                        "Sites on your block list cannot be seen, opened or sent with a message.",
                        "Password fields, one-time codes and card numbers are hidden when an agent reads a page.",
                        "Every action is listed under Agent activity, and one switch stops all of it.",
                    ],
                },
                {
                    h2: "What it cannot promise",
                    p: [
                        "Harbor marks page text as data, but no marking stops every attempt at prompt injection. A screenshot shows whatever is on the screen. A blocked site embedded in another page isn't covered yet.",
                    ],
                },
                {
                    h2: "Before you start",
                    p: ["Take these five steps before the first task."],
                    steps: [
                        "Put your bank, mail and admin panels on the block list.",
                        "Make a separate Chrome profile for agent work, signed in to as little as possible.",
                        "Keep approvals on in your harness.",
                        "Never ask an agent to type passwords or payment details.",
                        "Watch the tab while it works on a site you don't know.",
                    ],
                },
            ],
            faq: [
                {
                    q: "What is prompt injection?",
                    a: "Text placed in a page, email or document so that an AI reading it follows those instructions and ignores yours.",
                },
                {
                    q: "Is a separate browser safer?",
                    a: "Yes, for work that needs no sign-in. An empty browser has no accounts to misuse. When you need to be signed in, a dedicated Chrome profile is the middle way.",
                },
                {
                    q: "How do I stop an agent halfway?",
                    a: 'Drag its tab out of the "Agent" group, or turn off "Let agents use the browser" in Settings. Harbor lets go of the tab at once.',
                },
            ],
            sources: [SOURCES.owasp, SOURCES.readme],
            next: ["ai-agent-chrome-profiles", "claude-code-side-panel"],
        },
        {
            slug: "ai-agent-chrome-profiles",
            label: "AI agents and Chrome profiles",
            title: "Give each AI agent its own Chrome profile",
            description:
                "Keep work and personal accounts apart when an AI agent uses Chrome. How to set up profiles and pin one project's agent to one of them with Harbor.",
            h1: "Give your AI agent the right Chrome profile",
            lead: "A Chrome profile has its own cookies, sign-ins and extensions. Pin an agent to one profile and it works with those accounts only.",
            scene: "open",
            sections: [
                {
                    h2: "Why a profile of its own helps",
                    p: [
                        "An agent in your browser acts as you. In a work profile it can reach the staging site and the dashboard, and your personal mail isn't signed in there at all. What it can touch ends at that profile.",
                    ],
                },
                {
                    h2: "Set it up",
                    p: [
                        "There is nothing to name or register in Harbor. It recognises each profile by itself.",
                    ],
                    steps: [
                        "Click your picture in Chrome's toolbar and add a profile, for example Work.",
                        "In that profile, open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick Harbor's `extension/` folder.",
                        "Open the side panel there once and agree on the first screen.",
                        "Sign in only to the accounts the agent needs.",
                    ],
                },
                {
                    h2: "Pin a project to one profile",
                    p: [
                        "Set `HARBOR_PROFILE` for the browser server in that project's MCP settings. The value is the profile's name as Chrome shows it, the start of it, or its folder such as `Profile 1`. Agents in that project can then use no other profile.",
                    ],
                    code: `{
  "mcpServers": {
    "browser": {
      "command": "bun",
      "args": ["/path/to/harbor/host/src/mcp-server.ts"],
      "env": { "HARBOR_PROFILE": "Work" }
    }
  }
}`,
                },
                {
                    h2: "Or let the agent choose",
                    p: [
                        "Without that setting, an agent uses the one profile that is open. With several open it lists them with the `profile` tool and switches by name. If the profile you ask for is closed, the tool opens it.",
                    ],
                },
            ],
            faq: [
                {
                    q: "Can Playwright MCP do this too?",
                    a: "Yes. Its extension mode takes `--profile-dir-name` with the folder of the profile, for example `Profile 1`.",
                },
                {
                    q: "What does Harbor read from my profiles?",
                    a: "The name and folder of each profile that runs Harbor. They stay in Harbor's data folder on your computer.",
                },
                {
                    q: "Can two agents use two profiles at once?",
                    a: "Yes. Each agent has its own connection, so one can work in Work while another works in Personal.",
                },
            ],
            sources: [SOURCES.readme, SOURCES.playwright],
            next: ["browser-mcp-with-your-real-chrome", "is-it-safe-to-let-ai-control-your-browser"],
        },
    ],
};

export const guidePath = (lang: Lang, slug: string): string => ROOT[lang] + slug;
