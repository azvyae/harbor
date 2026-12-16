/** The pages to read: guides and legal documents. */
import { type Scene, scene } from "./demo";
import { GUIDES, type Guide, guidePath, type Section } from "./guides";
import { LEGAL, LEGAL_DATE, LEGAL_KEYS, type LegalKey, legalPath } from "./legal";
import { type Assets, code, document, questionData, questions } from "./shell";
import { escapeHtml, html, inline, type Lang, ORIGIN, ROOT } from "./site";

const items = (texts: readonly string[]) => texts.map((text) => `<li>${inline(text)}</li>`).join("\n");

function section(lang: Lang, { h2, p, steps, list, code: sample, table }: Section): string {
    const rows = table?.rows
        .map(
            ([first, ...rest]) =>
                `<tr><th scope="row">${inline(first)}</th>${rest.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`,
        )
        .join("\n");
    return `<section>
<h2>${inline(h2)}</h2>
${p.map((text) => `<p>${inline(text)}</p>`).join("\n")}
${steps ? `<ol>\n${items(steps)}\n</ol>` : ""}
${list ? `<ul>\n${items(list)}\n</ul>` : ""}
${sample ? code(lang, sample) : ""}
${
    table
        ? `<div class="table" tabindex="0" role="region" aria-label="${escapeHtml(h2.replaceAll("`", ""))}"><table>
<thead><tr>${table.head.map((cell) => (cell ? `<th scope="col">${inline(cell)}</th>` : "<td></td>")).join("")}</tr></thead>
<tbody>
${rows}
</tbody>
</table></div>`
        : ""
}
</section>`;
}

export function guidePage(lang: Lang, guide: Guide, assets: Assets): string {
    const path = guidePath(lang, guide.slug);
    const next = guide.next.map((slug) => {
        const found = GUIDES[lang].find((other) => other.slug === slug);
        if (!found) throw new Error(`${guide.slug}: no guide named ${slug}`);
        return `<li><a href="${guidePath(lang, slug)}">${escapeHtml(found.label)}</a></li>`;
    });
    const crumbs = {
        "@type": "BreadcrumbList",
        itemListElement: [
            { name: "Harbor", item: ORIGIN + ROOT[lang] },
            { name: guide.label, item: ORIGIN + path },
        ].map((item, i) => ({ "@type": "ListItem", position: i + 1, ...item })),
    };
    return document(assets, {
        lang,
        title: guide.title,
        description: guide.description,
        path,
        og: `${lang}-${guide.slug}`,
        data: [crumbs, questionData(guide.faq)],
        bodyClass: "read",
        main: `<article>
<header class="opening" id="main" tabindex="-1">
<h1>${escapeHtml(guide.h1)}</h1>
<p>${inline(guide.lead)}</p>
<p class="actions"><a class="button" href="${ROOT[lang]}#install">${html(lang, "hero.primary")}</a>
<a class="link" href="${ROOT[lang]}">${html(lang, "page.home")}</a></p>
</header>
<div class="shown">${scene(lang, guide.scene satisfies Scene)}</div>
<div class="text">
${guide.sections.map((part) => section(lang, part)).join("\n")}
<section class="faq">
<h2>${html(lang, "faq.title")}</h2>
${questions(guide.faq)}
</section>
</div>
</article>
<section class="ending">
<div>
<h2>${html(lang, "cta.title")}</h2>
<p>${html(lang, "cta.text")}</p>
<p><a class="button" href="${ROOT[lang]}#install">${html(lang, "hero.primary")}</a></p>
</div>
<div>
<h3>${html(lang, "page.next")}</h3>
<ul>
${next.join("\n")}
</ul>
${guide.sources ? `<h3>${html(lang, "page.sources")}</h3>\n<ul>\n${guide.sources.map(({ name, url }) => `<li><a href="${url}" rel="noopener">${escapeHtml(name)}</a></li>`).join("\n")}\n</ul>` : ""}
</div>
</section>`,
    });
}

export function legalPage(lang: Lang, key: LegalKey, assets: Assets): string {
    const page = LEGAL[lang][key];
    const paired = { id: legalPath("id", key), en: legalPath("en", key) };
    const others = LEGAL_KEYS.filter((other) => other !== key).map(
        (other) => `<li><a href="${legalPath(lang, other)}">${escapeHtml(LEGAL[lang][other].label)}</a></li>`,
    );
    return document(assets, {
        lang,
        title: page.title,
        description: page.description,
        path: paired[lang],
        paired,
        og: `${lang}-${page.slug}`,
        bodyClass: "read legal",
        main: `<article>
<header class="opening" id="main" tabindex="-1">
<h1>${escapeHtml(page.h1)}</h1>
<p>${inline(page.lead)}</p>
<p class="small">${html(lang, "page.updated")} ${LEGAL_DATE[lang]}</p>
</header>
<div class="text">
${page.sections.map((part) => section(lang, part)).join("\n")}
<section>
<h2>${html(lang, "page.other")}</h2>
<ul class="plain">
${others.join("\n")}
</ul>
</section>
</div>
</article>`,
    });
}
