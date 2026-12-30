/** Privacy, data processing and terms, each in both languages. What they say must stay true of the extension, the native host and this site. */
import type { Section } from "./guides";
import { type Lang, ROOT } from "./site";

export const LEGAL_KEYS = ["privacy", "data", "terms"] as const;
export type LegalKey = (typeof LEGAL_KEYS)[number];

export interface Legal {
    slug: string;
    label: string;
    title: string;
    description: string;
    h1: string;
    lead: string;
    sections: readonly Section[];
}

/** The day the present text took effect. */
export const LEGAL_DATE: Record<Lang, string> = { id: "29 Desember 2026", en: "29 December 2026" };

export const LEGAL: Record<Lang, Record<LegalKey, Legal>> = {
    id: {
        privacy: {
            slug: "kebijakan-privasi",
            label: "Kebijakan privasi",
            title: "Kebijakan privasi Harbor, ekstensi dan situsnya",
            description:
                "Harbor nggak punya server dan nggak ngirim data ke pembuatnya. Ini yang dibaca ekstensinya, ke mana perginya, dan apa yang dicatat situs ini.",
            h1: "Kebijakan privasi",
            lead: "Pembuat Harbor nggak nerima data apa pun dari ekstensi ini. Halaman ini jelasin apa yang dibaca Harbor, ke mana dikirim, dan gimana cara ngehentiinnya.",
            sections: [
                {
                    h2: "Siapa yang bertanggung jawab",
                    p: [
                        "Harbor dibuat dan situs ini dikelola oleh Azvya Erstevan di Indonesia. Pertanyaan soal privasi bisa dikirim ke hi@azvya.dev.",
                    ],
                },
                {
                    h2: "Yang dibaca ekstensi",
                    p: [
                        'Tab di group "Agent", di situs yang udah lu izinin. Agent bisa baca teks dan strukturnya, ngambil screenshot, ngeklik, dan ngetik di sana. Harbor juga baca alamat dan judul tab itu. Group ini isinya tab yang dibuka agent dan tab yang lu serahin lewat "Hand this tab to agents".',
                        "Halaman di luar group itu nggak dibaca. Situs yang lu blokir nggak pernah dibaca.",
                        'Sebelum agent make situs yang baru di profil browser itu, Harbor nanya lu dulu di harness. Kalau harness lu nggak bisa nampilin pertanyaan Harbor, agent-nya sendiri yang nanya lu di sana. Nggak ada jendela yang kebuka di browser. Pilihannya "Allow until the browser closes", "Always allow", atau "Reject".',
                        "Nama dan folder tiap profil browser yang dipasangi Harbor, di Chrome atau Firefox, supaya agent bisa milih profil. Isi lain dari profil lu nggak dibaca.",
                        "File di komputer lu yang disebut agent waktu dia ngunggah sesuatu ke situs yang udah lu izinin. Kunci, file kata sandi, dan isi profil browser ditolak.",
                    ],
                },
                {
                    h2: "Alat di sidebar",
                    p: [
                        "Open Graph, Tech, Media, dan Browsers baru jalan setelah lu klik, dan yang mereka baca tetap di komputer lu.",
                        "Open Graph dan Tech baca halaman di tab yang lagi lu buka, dan baca lagi kalau lu pindah halaman waktu alatnya masih kebuka. Tech ngambil daftar teknologi dari GitHub waktu pertama dipakai dan sebulan sekali sesudahnya. Permintaan itu nggak nyebut halaman yang lagi lu lihat, tapi GitHub bisa lihat alamat IP lu.",
                        "Media cari video dan audio di tab itu. Kalau lu minta tabnya dipantau atau direkam, dia ngikutin permintaan tab itu sampai lu berhentiin, tabnya ditutup, atau sidebar-nya nggak dibuka selama lima menit.",
                        'Browsers ngebuka alamat tab lu, atau alamat yang lu ketik, di mesin browser di komputer lu sendiri. Kalau "Follow this tab" nyala, dia juga ngebuka halaman berikutnya di tab itu. Cookie, login, dan cache di sana terpisah dari browser lu dan disimpan di komputer lu sampai lu pilih "Clear logins and cache". Mesinnya diunduh dari npm dan server Playwright waktu pertama dipakai. Kalau lu pasang device-lab dan milih perangkat Apple asli, halamannya kebuka di mesin GitHub lewat akun GitHub lu.',
                    ],
                },
                {
                    h2: "Ke mana data itu pergi",
                    p: [
                        "Hasil tiap perintah cuma pergi ke agent lu, lewat native host di komputer lu sendiri. Harbor nggak punya server.",
                        "Harness lu bisa nerusin isi halaman itu ke penyedia model AI yang lu atur di sana. Sejak titik itu yang berlaku kebijakan harness dan penyedianya.",
                        'Harbor nggak pakai analytics, pelacak, atau iklan, ekstensinya nggak ngambil kode dari server mana pun, dan data lu nggak dijual. Perintah biasanya nggak ngejalanin kode tulisan agent. Satu-satunya yang bisa, `evaluate`, ngejalanin JavaScript kiriman agent lu di halaman. Dia mati sampai lu nyalain "Let agents run scripts" di sidebar, dan cuma jalan di situs yang udah lu izinin.',
                    ],
                },
                {
                    h2: "Yang disimpan di komputer lu",
                    p: [
                        "Penyimpanan ekstensi di tiap profil browser nyimpen situs yang selalu lu izinin dan daftar situs yang diblokir. Jawaban yang cuma berlaku sampai browser ditutup disimpan di penyimpanan sesi dan hilang waktu browser ditutup.",
                        "Native host nyimpen nama dan folder profil browser di folder data Harbor. Empat puluh aksi terakhir agent ada di memori sampai browser ditutup.",
                        "Hapus ekstensinya dan penyimpanannya ikut kehapus. Perintah `./host/install.sh --uninstall` ngehapus native host beserta nama profil yang tersimpan.",
                    ],
                },
                {
                    h2: "Penggunaan terbatas sesuai aturan Chrome Web Store",
                    p: [
                        "Penggunaan informasi yang diterima dari Google API akan mematuhi Chrome Web Store User Data Policy, termasuk persyaratan Limited Use. Data lu cuma dipakai buat ngasih agent lu sendiri akses ke tab dan situs yang udah lu izinin, dan buat nampilin hasil alat di menu ke lu.",
                    ],
                },
                {
                    h2: "Situs ini",
                    p: [
                        "Situs harbor.azvya.dev nggak pakai cookie, iklan, atau analytics.",
                        "Halamannya dikirim lewat Cloudflare, yang memproses alamat IP, jenis browser, dan alamat halaman buat nganterin halaman dan nahan serangan.",
                        "Formulir masukan di bagian bawah halaman depan dijalanin PingPolls. Formulirnya baru dimuat setelah lu pencet tombol Kirim masukan, dan sejak saat itu PingPolls nerima alamat IP sama jenis browser lu.",
                        "Tombol GitHub dan Ko-fi ngebuka situs mereka, dan di sana kebijakan mereka yang berlaku.",
                    ],
                },
                {
                    h2: "Formulir dan email",
                    p: [
                        "Formulir dari Harbor dibuat pakai PingPolls, yang nampung jawaban lu dan bisa ngolahnya pakai AI. Kalau ada email yang dikirim setelah formulir diisi, pengirimannya lewat Resend.",
                        "Mikrofon cuma dipakai kalau lu milih jawab pakai suara dan browser lu ngizinin.",
                        "Jawaban dan email lu dipakai buat ngebalas dan ngeberesin hal yang lu tanyain. Alamat lu nggak dimasukin ke daftar promosi.",
                        "Rincian pemrosesannya ada di halaman perjanjian pemrosesan data.",
                    ],
                },
                {
                    h2: "Hak lu",
                    p: [
                        "Lu bisa minta lihat, perbaiki, atau hapus data yang pernah lu kirim lewat formulir atau email. Tulis ke hi@azvya.dev dari alamat yang sama. Permintaan hapus diselesaikan paling lama 30 hari.",
                        "Buat data di komputer lu sendiri, lu nggak perlu minta ke siapa pun.",
                    ],
                },
                {
                    h2: "Kalau kebijakan ini berubah",
                    p: [
                        "Versi terbaru selalu ada di halaman ini beserta tanggalnya. Versi lamanya bisa dilihat di riwayat repositori GitHub.",
                    ],
                },
            ],
        },
        data: {
            slug: "pemrosesan-data",
            label: "Perjanjian pemrosesan data",
            title: "Perjanjian pemrosesan data Harbor",
            description:
                "Siapa memproses data apa di Harbor, peran tiap pihak, subprosesor yang dipakai, dan kewajiban pembuat Harbor atas data yang dikirim lewat formulir atau email.",
            h1: "Perjanjian pemrosesan data",
            lead: "Halaman ini buat lu yang butuh kepastian sebelum makai Harbor di kantor. Isinya peran tiap pihak, data yang diproses, dan janji pembuat Harbor atas data yang lu kirim ke dia.",
            sections: [
                {
                    h2: "Kapan perjanjian ini berlaku",
                    p: [
                        "Perjanjian ini berlaku waktu lu atau organisasi lu ngirim data pribadi ke pembuat Harbor, Azvya Erstevan, lewat formulir atau email. Contohnya masukan, pertanyaan, atau laporan masalah yang memuat data orang lain.",
                        "Data yang lewat di dalam ekstensi nggak pernah sampai ke pembuat Harbor, jadi dia bukan pengendali atau prosesor buat data itu.",
                    ],
                },
                {
                    h2: "Data di dalam ekstensi",
                    p: ["Semua pemrosesan di tabel ini terjadi di komputer lu dan di harness yang lu pilih."],
                    table: {
                        head: ["", "Diproses di", "Buat apa", "Disimpan"],
                        rows: [
                            [
                                'Isi, struktur, dan screenshot tab di group "Agent"',
                                "Harness lu",
                                "Baca dan ngerjain sesuatu di halaman",
                                "Nggak disimpan Harbor",
                            ],
                            [
                                "Alamat dan judul tab itu",
                                "Harness lu",
                                "Ngasih tahu agent dia lagi di halaman mana",
                                "Nggak disimpan Harbor",
                            ],
                            [
                                "Situs yang diizinin, ditolak, dan diblokir",
                                "Browser lu",
                                "Nentuin situs mana yang boleh dipakai agent",
                                "Izin selamanya dan blokir sampai lu hapus, sisanya sampai browser ditutup",
                            ],
                            [
                                "Daftar aksi agent",
                                "Browser lu",
                                "Aksi terakhir di sidebar",
                                "Sampai browser ditutup",
                            ],
                            [
                                "Nama profil browser",
                                "Komputer lu",
                                "Milih profil",
                                "Sampai native host dihapus",
                            ],
                        ],
                    },
                },
                {
                    h2: "Siapa berperan apa",
                    p: [
                        "Buat data di dalam ekstensi, lu atau organisasi lu yang nentuin apa yang diproses dan buat apa. Penyedia AI di belakang harness memprosesnya berdasarkan perjanjian lu dengan mereka, jadi perjanjian pemrosesan data buat bagian itu dibuat langsung dengan penyedianya.",
                        "Buat data tentang diri lu sendiri yang lu kirim lewat formulir atau email, pembuat Harbor adalah pengendali data.",
                        "Buat data orang lain yang dikirim organisasi lu, organisasi lu adalah pengendali data dan pembuat Harbor adalah prosesor yang bertindak atas nama organisasi lu.",
                    ],
                },
                {
                    h2: "Kewajiban pembuat Harbor",
                    p: ["Sebagai prosesor, pembuat Harbor terikat pada hal-hal ini."],
                    list: [
                        "Memproses data cuma buat jawab dan ngeberesin hal yang lu kirim, sesuai instruksi tertulis lu.",
                        "Ngerahasiain data. Yang punya akses cuma pembuat Harbor sendiri dan subprosesor di bawah.",
                        "Ngirim data lewat koneksi terenkripsi dan ngejaga akun penyimpannya.",
                        "Ngabarin lu tanpa ditunda, paling lambat 3 x 24 jam setelah tahu, kalau ada kebocoran yang nyangkut data lu.",
                        "Bantu lu jawab permintaan akses, perbaikan, dan penghapusan dari pemilik data.",
                        "Nggak makai data itu buat tujuan lain dan nggak ngejualnya.",
                    ],
                },
                {
                    h2: "Subprosesor",
                    p: [
                        "Layanan ini kepakai di situs dan formulir Harbor. Ekstensinya sendiri nggak terhubung ke satu pun dari mereka.",
                    ],
                    table: {
                        head: ["", "Buat apa", "Data"],
                        rows: [
                            [
                                "Cloudflare",
                                "Nganterin halaman situs ini",
                                "Alamat IP, jenis browser, alamat halaman",
                            ],
                            [
                                "PingPolls",
                                "Ngejalanin formulir, nampung jawabannya, dan bisa ngolahnya pakai AI",
                                "Jawaban lu dan data teknis seperti alamat IP",
                            ],
                            [
                                "Resend",
                                "Ngirim email setelah formulir diisi",
                                "Alamat email dan isi emailnya",
                            ],
                        ],
                    },
                },
                {
                    h2: "Perubahan subprosesor",
                    p: [
                        "Perubahan daftar ini diumumin di halaman ini sebelum berlaku. Kalau lu keberatan, kirim email dan minta data lu dihapus.",
                    ],
                },
                {
                    h2: "Pemrosesan di luar Indonesia",
                    p: [
                        "Sebagian subprosesor punya server di luar Indonesia. Jangan kirim data yang menurut aturan organisasi lu harus tetap di dalam negeri.",
                    ],
                },
                {
                    h2: "Berapa lama disimpan",
                    p: [
                        "Data disimpan sampai urusannya selesai, atau dihapus lebih cepat kalau lu minta. Penghapusan diselesaikan paling lama 30 hari setelah permintaan diterima, kecuali ada hukum yang mewajibkan penyimpanannya.",
                    ],
                },
                {
                    h2: "Pembuktian dan salinan bertanda tangan",
                    p: [
                        "Lu bisa minta penjelasan tertulis soal cara data lu diproses. Kalau organisasi lu butuh salinan perjanjian yang ditandatangani, kirim permintaannya ke hi@azvya.dev.",
                    ],
                },
            ],
        },
        terms: {
            slug: "ketentuan",
            label: "Ketentuan penggunaan",
            title: "Ketentuan penggunaan Harbor dan situsnya",
            description:
                "Aturan makai Harbor, dari lisensi MIT, tanggung jawab lu waktu agent ngeklik di browser, aturan penyedia AI, sampai dukungan sukarela lewat Ko-fi.",
            h1: "Ketentuan penggunaan",
            lead: "Harbor gratis dan open source. Dengan makai Harbor atau situs ini, lu setuju sama ketentuan di bawah.",
            sections: [
                {
                    h2: "Lisensi",
                    p: [
                        "Kode Harbor dirilis dengan lisensi MIT. Lu boleh makai, ngubah, dan nyebarin, termasuk buat kerjaan komersial, asal teks lisensinya ikut disertakan. Kalau halaman ini dan lisensi MIT beda soal kodenya, lisensi MIT yang berlaku.",
                    ],
                },
                {
                    h2: "Tanggung jawab lu",
                    p: [
                        "Agent ngeklik dan ngetik di browser lu dengan akun yang lagi login. AI bisa salah baca dan salah langkah, jadi perhatiin tabnya dan biarin approval di harness tetap nyala.",
                        "Masukin situs penting seperti bank dan email ke daftar situs yang diblokir sebelum mulai, dan pilih Reject buat situs yang nggak perlu dipakai agent. Jangan minta agent ngisi password atau data pembayaran.",
                        "Pakai Harbor cuma di akun dan situs yang memang boleh lu pakai. Ikuti aturan situs itu soal otomatisasi, dan jangan pakai Harbor buat nipu, ngirim spam, ngakalin batasan layanan, atau masuk ke akun orang lain.",
                    ],
                },
                {
                    h2: "Agent lu punya aturan sendiri",
                    p: [
                        "Harbor nggak nyediain model atau akun AI. Lu masang, login, dan bayar langsung ke penyedianya, dan pemakaian lu tunduk ke ketentuan mereka, termasuk soal kuota.",
                        "Harbor cuma ngasih agent itu akses ke browser lu dan nggak ngubah programnya. Jangan pakai Harbor buat bagi-bagi akun, ngejual akses, atau ngelewatin batas paket.",
                    ],
                },
                {
                    h2: "Tanpa jaminan",
                    p: [
                        "Harbor masih versi awal dan disediain apa adanya, tanpa jaminan apa pun. Sejauh diizinkan hukum, pembuatnya nggak bertanggung jawab atas data hilang, biaya pemakaian AI, transaksi yang keliru, atau kerugian lain dari pemakaian Harbor.",
                        "Ketentuan ini nggak ngurangin hak yang dijamin hukum buat lu sebagai konsumen.",
                    ],
                },
                {
                    h2: "Nama dan merek",
                    p: [
                        "Nama produk di situs ini milik pemiliknya masing-masing dan dipakai cuma buat nunjukin Harbor jalan bareng apa. Harbor nggak berafiliasi, disponsori, atau didukung resmi oleh mereka.",
                    ],
                },
                {
                    h2: "Dukungan lewat Ko-fi",
                    p: [
                        "Dukungan sifatnya sukarela dan diproses oleh Ko-fi. Semua fitur Harbor memang gratis, jadi dukungan nggak ngebeli fitur, prioritas, atau layanan tertentu.",
                    ],
                },
                {
                    h2: "Hukum, perubahan, dan kontak",
                    p: [
                        "Ketentuan ini tunduk pada hukum Indonesia. Versi terbaru ada di halaman ini beserta tanggalnya, dan riwayatnya ada di repositori GitHub. Pertanyaan bisa dikirim ke hi@azvya.dev.",
                    ],
                },
            ],
        },
    },
    en: {
        privacy: {
            slug: "privacy",
            label: "Privacy policy",
            title: "Privacy policy for the Harbor extension and website",
            description:
                "Harbor has no servers and sends nothing to its maker. What the extension reads, where that goes, how to stop it, and what this website processes.",
            h1: "Privacy policy",
            lead: "The maker of Harbor receives no data from the extension. This page explains what Harbor reads, where it goes and how to stop it.",
            sections: [
                {
                    h2: "Who is responsible",
                    p: [
                        "Harbor is made and this site is run by Azvya Erstevan in Indonesia. Questions about privacy can go to hi@azvya.dev.",
                    ],
                },
                {
                    h2: "What the extension reads",
                    p: [
                        'Tabs in the "Agent" group, on sites you allowed. Agents can read their text and structure, take screenshots, click and type there. Harbor also reads the address and title of those tabs. The group holds the tabs agents opened and the tabs you handed over with "Hand this tab to agents".',
                        "Pages outside that group are not read. Sites you block are never read.",
                        'Before an agent uses a site that is new in that browser profile, Harbor asks you in your harness. When your harness cannot show the question from Harbor, the agent asks you there itself. Nothing opens in the browser to ask. The choices are "Allow until the browser closes", "Always allow" and "Reject".',
                        "The name and folder of each browser profile that runs Harbor, in Chrome or Firefox, so agents can pick one. Nothing else in your profiles is read.",
                        "Files on your computer that an agent names when it uploads something to a site you allowed. Keys, password files and browser profiles are refused.",
                    ],
                },
                {
                    h2: "The tools in the sidebar",
                    p: [
                        "Open Graph, Tech, Media and Browsers only run after you click them, and what they read stays on your computer.",
                        "Open Graph and Tech read the page in your current tab, and again when you open another page while the tool is open. Tech fetches a list of technologies from GitHub on its first use and once a month after that. The request does not say which page you are looking at, but GitHub sees your IP address.",
                        "Media looks for video and audio in that tab. If you ask it to watch or record the tab, it follows the requests of that tab until you stop it, close the tab, or leave the sidebar closed for five minutes.",
                        'Browsers opens the address of your tab, or one you type, in a browser engine on your own computer. With "Follow this tab" on it also opens what that tab opens next. Cookies, logins and cache there are separate from your browser and stay on your computer until you choose "Clear logins and cache". The engines are downloaded from npm and the Playwright servers on the first use. If you have device-lab installed and pick a real Apple device, the page opens on a GitHub machine through your own GitHub account.',
                    ],
                },
                {
                    h2: "Where that data goes",
                    p: [
                        "The result of each command goes only to your agent, through the native host on your own computer. Harbor has no servers.",
                        "Your harness may pass that page content to the AI model provider you set up in it. From there on, the policies of the harness and that provider apply.",
                        'Harbor has no analytics, tracking or ads, the extension loads no code from any server, and your data is not sold. The regular commands never run code an agent wrote. The one that does, `evaluate`, runs JavaScript your own agent sends in the page. It is off until you turn on "Let agents run scripts" in the sidebar, and it works only on sites you allowed.',
                    ],
                },
                {
                    h2: "What is kept on your computer",
                    p: [
                        "The extension's storage in each browser profile holds the sites you always allow and the list of blocked sites. Answers that last until the browser closes are kept in session storage and are gone when the browser closes.",
                        "The native host keeps the names and folders of your browser profiles in Harbor's data folder. The last forty agent actions stay in memory until the browser closes.",
                        "Removing the extension deletes its storage. `./host/install.sh --uninstall` removes the native host and the saved profile names.",
                    ],
                },
                {
                    h2: "Limited Use",
                    p: [
                        "The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements. Your data is used only to let your own agent use the tabs and sites you allowed, and to show you what the tools in the menu found.",
                    ],
                },
                {
                    h2: "This website",
                    p: [
                        "harbor.azvya.dev uses no cookies, ads or analytics.",
                        "Its pages are delivered by Cloudflare, which processes the IP address, the kind of browser and the page asked for, to deliver the page and hold off attacks.",
                        "The feedback form near the bottom of the home page is run by PingPolls. It loads only after you press Send feedback, and from then on PingPolls receives your IP address and the kind of browser you use.",
                        "The GitHub and Ko-fi buttons open their own sites, where their policies apply.",
                    ],
                },
                {
                    h2: "Forms and email",
                    p: [
                        "Harbor's forms are made with PingPolls, which collects your answers and may process them with AI. If an email follows a form, it is sent through Resend.",
                        "The microphone is used only if you choose to answer by voice and your browser allows it.",
                        "Your answers and emails are used to reply and to solve what you asked about. Your address is not added to a marketing list.",
                        "The details are on the data processing agreement page.",
                    ],
                },
                {
                    h2: "Your rights",
                    p: [
                        "You can ask to see, correct or delete what you sent through a form or by email. Write to hi@azvya.dev from the same address. A request to delete is completed within 30 days.",
                        "For the data on your own computer you need to ask nobody.",
                    ],
                },
                {
                    h2: "When this policy changes",
                    p: [
                        "The current version is always on this page with its date. Earlier ones are in the history of the GitHub repository.",
                    ],
                },
            ],
        },
        data: {
            slug: "data-processing",
            label: "Data processing agreement",
            title: "Harbor's data processing agreement",
            description:
                "Who processes which data in Harbor, the role of each party, the subprocessors, and what its maker commits to for data sent by form or email.",
            h1: "Data processing agreement",
            lead: "This page is for anyone who needs certainty before using Harbor at work. It sets out the role of each party, the data involved, and what the maker of Harbor commits to for data you send.",
            sections: [
                {
                    h2: "When this agreement applies",
                    p: [
                        "It applies when you or your organisation send personal data to the maker of Harbor, Azvya Erstevan, through a form or by email. Examples are feedback, questions, or a problem report that contains data about other people.",
                        "Data inside the extension never reaches the maker of Harbor, who is therefore neither controller nor processor of it.",
                    ],
                },
                {
                    h2: "Data inside the extension",
                    p: ["Everything in this table happens on your computer and in the harness you chose."],
                    table: {
                        head: ["", "Processed in", "What for", "Kept"],
                        rows: [
                            [
                                'Contents, structure and screenshots of tabs in the "Agent" group',
                                "Your harness",
                                "Reading and acting on a page",
                                "Not kept by Harbor",
                            ],
                            [
                                "Address and title of those tabs",
                                "Your harness",
                                "Telling the agent which page it is on",
                                "Not kept by Harbor",
                            ],
                            [
                                "Allowed, rejected and blocked sites",
                                "Your browser",
                                "Deciding which sites an agent may use",
                                "Always allowed and blocked until you remove them, the rest until the browser closes",
                            ],
                            [
                                "List of agent actions",
                                "Your browser",
                                "Last actions in the sidebar",
                                "Until the browser closes",
                            ],
                            [
                                "Names of browser profiles",
                                "Your computer",
                                "Picking a profile",
                                "Until the native host is removed",
                            ],
                        ],
                    },
                },
                {
                    h2: "Who has which role",
                    p: [
                        "For data inside the extension, you or your organisation decide what is processed and why. The AI provider behind your harness processes it under your agreement with them, so a data processing agreement for that part is made with that provider directly.",
                        "For data about yourself that you send by form or email, the maker of Harbor is the controller.",
                        "For data about other people that your organisation sends, your organisation is the controller and the maker of Harbor is a processor acting on its behalf.",
                    ],
                },
                {
                    h2: "What the maker of Harbor commits to",
                    p: ["As a processor, the maker of Harbor is bound to the following."],
                    list: [
                        "Process the data only to answer and solve what you sent, on your written instructions.",
                        "Keep it confidential. Only the maker of Harbor and the subprocessors below have access.",
                        "Send it over encrypted connections and protect the accounts that hold it.",
                        "Tell you without delay, and within 72 hours of knowing, about a breach that concerns your data.",
                        "Help you answer requests for access, correction and deletion from the people concerned.",
                        "Not use the data for any other purpose and not sell it.",
                    ],
                },
                {
                    h2: "Subprocessors",
                    p: [
                        "These services are used by Harbor's website and forms. The extension itself connects to none of them.",
                    ],
                    table: {
                        head: ["", "What for", "Data"],
                        rows: [
                            [
                                "Cloudflare",
                                "Delivers the pages of this site",
                                "IP address, kind of browser, page address",
                            ],
                            [
                                "PingPolls",
                                "Runs the form, collects the answers and may process them with AI",
                                "Your answers and technical data such as the IP address",
                            ],
                            [
                                "Resend",
                                "Sends the email that follows a form",
                                "Email address and the text of the email",
                            ],
                        ],
                    },
                },
                {
                    h2: "Changes to the subprocessors",
                    p: [
                        "A change to this list is announced on this page before it takes effect. If you object, send an email and ask for your data to be deleted.",
                    ],
                },
                {
                    h2: "Processing outside Indonesia",
                    p: [
                        "Some subprocessors have servers outside Indonesia. Don't send data that your organisation's rules require to stay in one country.",
                    ],
                },
                {
                    h2: "How long it is kept",
                    p: [
                        "Data is kept until the matter is settled, or deleted sooner if you ask. Deletion is completed within 30 days of the request, unless the law requires it to be kept.",
                    ],
                },
                {
                    h2: "Evidence and signed copies",
                    p: [
                        "You can ask for a written explanation of how your data is processed. If your organisation needs a signed copy of this agreement, write to hi@azvya.dev.",
                    ],
                },
            ],
        },
        terms: {
            slug: "terms",
            label: "Terms of use",
            title: "Terms of use for Harbor and this website",
            description:
                "The rules for using Harbor, from the MIT license and your part when an agent clicks in your browser, to your AI provider's terms and support on Ko-fi.",
            h1: "Terms of use",
            lead: "Harbor is free and open source. By using Harbor or this site you agree to the terms below.",
            sections: [
                {
                    h2: "License",
                    p: [
                        "Harbor's code is released under the MIT license. You may use, change and share it, for commercial work too, as long as the license text goes with it. Where this page and the MIT license differ about the code, the MIT license applies.",
                    ],
                },
                {
                    h2: "Your part",
                    p: [
                        "Agents click and type in your browser with the accounts you are signed in to. An AI can misread a page and take a wrong step, so watch the tab and keep approvals on in your harness.",
                        "Put important sites such as your bank and mail on the list of blocked sites before you start, and choose Reject for sites an agent doesn't need. Don't ask an agent to enter passwords or payment details.",
                        "Use Harbor only with accounts and sites you are allowed to use. Follow each site's rules on automation, and don't use Harbor to deceive, send spam, get around the limits of a service or enter other people's accounts.",
                    ],
                },
                {
                    h2: "Your agent has its own terms",
                    p: [
                        "Harbor does not supply an AI model or account. You install it, sign in and pay the provider directly, and your use follows their terms, limits included.",
                        "Harbor only gives that agent access to your browser and does not change the program. Don't use Harbor to share accounts, sell access or get past the limits of a plan.",
                    ],
                },
                {
                    h2: "No warranty",
                    p: [
                        "Harbor is an early version and is provided as it is, without warranty of any kind. As far as the law allows, its maker is not liable for lost data, AI usage costs, mistaken transactions or other damage from using Harbor.",
                        "These terms do not reduce the rights the law guarantees you as a consumer.",
                    ],
                },
                {
                    h2: "Names and trademarks",
                    p: [
                        "Product names on this site belong to their owners and are used only to show what Harbor works with. Harbor is not affiliated with, sponsored by or endorsed by any of them.",
                    ],
                },
                {
                    h2: "Support on Ko-fi",
                    p: [
                        "Support is voluntary and handled by Ko-fi. Everything in Harbor is free, so support does not buy a feature, priority or a service.",
                    ],
                },
                {
                    h2: "Law, changes and contact",
                    p: [
                        "These terms are governed by the law of Indonesia. The current version is on this page with its date, and earlier ones are in the GitHub repository. Questions can go to hi@azvya.dev.",
                    ],
                },
            ],
        },
    },
};

export const legalPath = (lang: Lang, key: LegalKey): string => ROOT[lang] + LEGAL[lang][key].slug;
